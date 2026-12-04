import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router-dom";
import { DISTRICTS } from "@emvs/shared";
import type {
  AdminElectionDetail,
  AdminElectionSummary,
  ApiErrorBody,
  ElectionAssignmentRole,
  ElectionCategory,
  ElectionDraft,
  ElectionStatus,
} from "@emvs/shared";

const CATEGORIES: ElectionCategory[] = [
  "chief_executive",
  "legislative_council",
  "district_council",
  "micro_poll",
];

/** 確認時可以賦予的功能組別，見 CFG-06。 */
const ASSIGNMENT_ROLES: ElectionAssignmentRole[] = [
  "reviewer",
  "chief_executive",
  "legislative_council",
  "government_official",
  "district_councilor",
];

const ROLE_LABEL: Record<ElectionAssignmentRole, string> = {
  reviewer: "groupReviewer",
  chief_executive: "groupChiefExecutive",
  legislative_council: "groupLegislativeCouncil",
  government_official: "groupGovernmentOfficial",
  district_councilor: "groupDistrictCouncilor",
};

/** 與 server/src/services/adminContent.ts 的 NEXT_STATUS 一致，見 FR-22。 */
const NEXT_STATUS: Record<string, ElectionStatus[]> = {
  draft: ["not_started"],
  not_started: ["voting"],
  voting: ["closed"],
  closed: ["ended"],
  // ended → confirmed 要走確認接口，見 CFG-06。
  ended: [],
  confirmed: [],
  cancelled: [],
};

/** 這一步在界面上叫什麼，動詞放前面更像操作。 */
const STATUS_ACTION: Record<string, string> = {
  not_started: "statusActionNotStarted",
  voting: "statusActionVoting",
  closed: "statusActionClosed",
  ended: "statusActionEnded",
  confirmed: "statusActionConfirmed",
};

type OptionRow = {
  id: string | null;
  nameZh: string;
  nameEn: string;
  summaryZh: string;
  summaryEn: string;
};

/** 面板裡的一行；數字轉成字符串方便綁定 select 與 input。 */
type AssignmentRow = {
  key: string;
  accountId: string;
  role: ElectionAssignmentRole;
  level: "1" | "2" | "3";
  titleZh: string;
  titleEn: string;
  districtCode: string;
  expiresAt: string;
};

function blankAssignmentRow(): AssignmentRow {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
    accountId: "",
    role: "reviewer",
    level: "1",
    titleZh: "",
    titleEn: "",
    districtCode: "",
    expiresAt: "",
  };
}

/** 與服務端同一套必填規則，先在界面上攔一次，見 CFG-06、FR-71。 */
function rowComplete(row: AssignmentRow): boolean {
  if (!row.accountId.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(row.expiresAt)) return false;
  if (row.role === "reviewer") return row.level === "1" || row.level === "2" || row.level === "3";
  if (row.role === "government_official") {
    return Boolean(row.titleZh.trim() && row.titleEn.trim());
  }
  if (row.role === "district_councilor") return Boolean(row.districtCode);
  return true;
}

async function messageOf(response: Response): Promise<string> {
  const body = (await response.json()) as ApiErrorBody;
  return document.documentElement.lang === "en" ? body.messageEn : body.messageZh;
}

function when(iso: string | null): string {
  if (!iso) return "—";
  const language = document.documentElement.lang === "en" ? "en-GB" : "zh-HK";
  return new Intl.DateTimeFormat(language, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Hong_Kong",
  }).format(new Date(iso));
}

/** `<input type="datetime-local">` 要 `YYYY-MM-DDTHH:mm`，按香港時間顯示。 */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(iso));
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${read("year")}-${read("month")}-${read("day")}T${read("hour")}:${read("minute")}`;
}

function fromLocalInput(value: string): string | null {
  if (!value) return null;
  // 輸入的是香港時間，轉成 UTC ISO 再送出去，見 T-11。
  const parsed = new Date(`${value}:00+08:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

type Draft = {
  category: ElectionCategory;
  districtCode: string;
  titleZh: string;
  titleEn: string;
  descriptionZh: string;
  descriptionEn: string;
  candidacyOpensAt: string;
  candidacyClosesAt: string;
  votingOpensAt: string;
  votingClosesAt: string;
  maxChoices: number;
  mustFill: boolean;
  allowBlank: boolean;
  randomOrder: boolean;
  pageLimitMinutes: number;
  showTotalsToVoters: boolean;
  requireIamBound: boolean;
  requireRegistrationCheck: boolean;
  requiresPhoto: boolean;
  allowListText: string;
  excludeListText: string;
  options: OptionRow[];
};

/** 名單以逗號、空白或頓號分隔；空字串表示不限。 */
function splitList(text: string): string[] {
  return text
    .split(/[,\s;，、]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

const BLANK: Draft = {
  category: "micro_poll",
  districtCode: "",
  titleZh: "",
  titleEn: "",
  descriptionZh: "",
  descriptionEn: "",
  candidacyOpensAt: "",
  candidacyClosesAt: "",
  votingOpensAt: "",
  votingClosesAt: "",
  maxChoices: 1,
  mustFill: true,
  allowBlank: false,
  randomOrder: false,
  pageLimitMinutes: 15,
  showTotalsToVoters: false,
  requireIamBound: false,
  requireRegistrationCheck: false,
  requiresPhoto: false,
  allowListText: "",
  excludeListText: "",
  options: [],
};

function draftOf(detail: AdminElectionDetail): Draft {
  return {
    category: detail.category,
    districtCode: detail.districtCode ?? "",
    titleZh: detail.titleZh,
    titleEn: detail.titleEn,
    descriptionZh: detail.descriptionZh,
    descriptionEn: detail.descriptionEn,
    candidacyOpensAt: toLocalInput(detail.candidacyOpensAt),
    candidacyClosesAt: toLocalInput(detail.candidacyClosesAt),
    votingOpensAt: toLocalInput(detail.votingOpensAt),
    votingClosesAt: toLocalInput(detail.votingClosesAt),
    maxChoices: detail.maxChoices,
    mustFill: detail.mustFill,
    allowBlank: detail.allowBlank,
    randomOrder: detail.randomOrder,
    pageLimitMinutes: detail.pageLimitMinutes,
    showTotalsToVoters: detail.showTotalsToVoters,
    requireIamBound: detail.requireIamBound,
    requireRegistrationCheck: detail.requireRegistrationCheck,
    requiresPhoto: detail.requiresPhoto,
    allowListText: detail.allowList.join(", "),
    excludeListText: detail.excludeList.join(", "),
    options: detail.options.map((option) => ({
      id: option.id,
      nameZh: option.nameZh ?? "",
      nameEn: option.nameEn,
      summaryZh: option.summaryZh,
      summaryEn: option.summaryEn,
    })),
  };
}

export function AdminElectionListPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language.startsWith("en") ? "en" : "zh-Hant";
  const navigate = useNavigate();
  const [items, setItems] = useState<AdminElectionSummary[] | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");

  useEffect(() => {
    void fetch("/api/v1/admin/elections", { credentials: "include" }).then(async (response) => {
      if (response.status === 401 || response.status === 403) {
        setError(t("adminOnly"));
        return;
      }
      if (!response.ok) {
        setError(await messageOf(response));
        return;
      }
      const body = (await response.json()) as { items: AdminElectionSummary[] };
      setItems(body.items);
    });
  }, [t]);

  const shown = (items ?? []).filter((item) => {
    const text = `${item.titleZh} ${item.titleEn}`.toLowerCase();
    const byQuery = !query.trim() || text.includes(query.trim().toLowerCase());
    const byStatus = status === "all" || item.status === status;
    return byQuery && byStatus;
  });
  const statuses = ["draft", "not_started", "voting", "closed", "ended", "confirmed", "cancelled"];

  return (
    <>
      <header className="page-head">
        <h1>{t("adminElectionsTitle")}</h1>
        <p>{t("adminElectionsLead")}</p>
      </header>
      <div className="list-toolbar">
        <button
          className="btn-primary"
          type="button"
          onClick={() => navigate("/admin/elections/new")}
        >
          {t("adminElectionNew")}
        </button>
        <input
          className="search-input"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("adminElectionSearch")}
          aria-label={t("adminElectionSearch")}
        />
        <select value={status} onChange={(event) => setStatus(event.target.value)} aria-label={t("adminElectionStatusFilter")}>
          <option value="all">{t("adminElectionStatusAll")}</option>
          {statuses.map((value) => (
            <option key={value} value={value}>{t(`status.${value}`)}</option>
          ))}
        </select>
        <span className="toolbar-count">
          {t("adminElectionShown", { shown: shown.length, total: items?.length ?? 0 })}
        </span>
      </div>
      {error ? <p className="form-error">{error}</p> : null}
      {items === null && !error ? <p className="muted">{t("loading")}</p> : null}
      {items && items.length === 0 ? <p className="muted">{t("adminElectionEmpty")}</p> : null}
      {items && items.length > 0 && shown.length === 0 ? (
        <p className="empty-note">{t("adminElectionNoMatch")}</p>
      ) : null}
      {shown.length > 0 ? (
        <div className="grid-list">
          {shown.map((item) => (
            <article key={item.id} className="item-card admin-card">
              <div className="item-main">
                <span className={`badge badge-${item.status}`}>
                  {t(`status.${item.status}`)}
                </span>
                <h2>{language === "en" ? item.titleEn : item.titleZh}</h2>
                <p className="muted">{t(`category.${item.category}`)}</p>
                <p className="muted">
                  {when(item.votingOpensAt)} — {when(item.votingClosesAt)}
                </p>
                <p className="muted">
                  {t("adminElectionCounts", {
                    options: item.optionCount,
                    ballots: item.ballotCount,
                  })}
                </p>
              </div>
              <div className="item-actions">
                <Link className="btn-secondary" to={`/admin/elections/${item.id}`}>
                  {t("adminElectionOpen")}
                </Link>
              </div>
            </article>
          ))}
        </div>
      ) : null}
    </>
  );
}

type Pending =
  | { kind: "save" }
  | { kind: "status"; status: ElectionStatus }
  | { kind: "confirm" }
  | { kind: "confirm_candidates" };

export function AdminElectionEditPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language.startsWith("en") ? "en" : "zh-Hant";
  const { id } = useParams();
  const navigate = useNavigate();
  const isNew = id === "new";
  const [detail, setDetail] = useState<AdminElectionDetail | null>(null);
  const [draft, setDraft] = useState<Draft>(BLANK);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignmentRows, setAssignmentRows] = useState<AssignmentRow[]>([]);

  const load = useCallback(async () => {
    if (isNew) return;
    const response = await fetch(`/api/v1/admin/elections/${id}`, { credentials: "include" });
    if (!response.ok) {
      setError(await messageOf(response));
      return;
    }
    const body = (await response.json()) as AdminElectionDetail;
    setDetail(body);
    setDraft(draftOf(body));
  }, [id, isNew]);

  useEffect(() => {
    void load();
  }, [load]);

  const locked = detail ? detail.status === "confirmed" || detail.status === "cancelled" : false;
  const hasBallots = (detail?.ballotCount ?? 0) > 0;
  const nextStatuses = detail ? NEXT_STATUS[detail.status] ?? [] : [];
  const totalOptions = draft.options.length;

  const canSave = useMemo(() => {
    if (locked) return false;
    if (!draft.titleZh.trim() || !draft.titleEn.trim()) return false;
    if (!draft.descriptionZh.trim() || !draft.descriptionEn.trim()) return false;
    if (!draft.votingOpensAt || !draft.votingClosesAt) return false;
    if (draft.maxChoices < 1 || draft.maxChoices > 20) return false;
    if (draft.pageLimitMinutes < 5 || draft.pageLimitMinutes > 120) return false;

    if (!hasBallots && totalOptions < 2) return false;
    return true;
  }, [draft, hasBallots, locked, totalOptions]);

  function set<K extends keyof Draft>(key: K, value: Draft[K]): void {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function setOption(index: number, key: keyof OptionRow, value: string): void {
    setDraft((current) => {
      const options = current.options.map((option, position) =>
        position === index ? { ...option, [key]: value } : option,
      );
      return { ...current, options };
    });
  }

  async function save(): Promise<void> {
    setBusy(true);
    setError("");
    const body: ElectionDraft = {
      confirm: true,
      category: draft.category,
      districtCode: draft.districtCode || null,
      titleZh: draft.titleZh.trim(),
      titleEn: draft.titleEn.trim(),
      descriptionZh: draft.descriptionZh.trim(),
      descriptionEn: draft.descriptionEn.trim(),
      candidacyOpensAt: fromLocalInput(draft.candidacyOpensAt),
      candidacyClosesAt: fromLocalInput(draft.candidacyClosesAt),
      votingOpensAt: fromLocalInput(draft.votingOpensAt) ?? "",
      votingClosesAt: fromLocalInput(draft.votingClosesAt) ?? "",
      maxChoices: draft.maxChoices,
      mustFill: draft.mustFill,
      allowBlank: draft.allowBlank,
      randomOrder: draft.randomOrder,
      pageLimitMinutes: draft.pageLimitMinutes,
      showTotalsToVoters: draft.showTotalsToVoters,
      requireIamBound: draft.requireIamBound,
      requireRegistrationCheck: draft.requireRegistrationCheck,
      requiresPhoto: draft.requiresPhoto,
      allowList: splitList(draft.allowListText),
      excludeList: splitList(draft.excludeListText),
      options: hasBallots
        ? undefined
        : draft.options.map((option) => ({
            id: option.id,
            nameZh: option.nameZh.trim() || null,
            nameEn: option.nameEn.trim(),
            summaryZh: option.summaryZh.trim(),
            summaryEn: option.summaryEn.trim(),
          })),
    };
    const response = await fetch(
      isNew ? "/api/v1/admin/elections" : `/api/v1/admin/elections/${id}`,
      {
        method: isNew ? "POST" : "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(body),
      },
    );
    setBusy(false);
    setPending(null);
    if (!response.ok) {
      setError(await messageOf(response));
      return;
    }
    setNotice(t("adminSaved"));
    if (isNew) {
      const saved = (await response.json()) as { id: string };
      navigate(`/admin/elections/${saved.id}`);
      return;
    }
    await load();
  }

  async function changeStatus(status: ElectionStatus): Promise<void> {
    setBusy(true);
    setError("");
    const response = await fetch(`/api/v1/admin/elections/${id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ confirm: true, status }),
    });
    setBusy(false);
    setPending(null);
    if (!response.ok) {
      setError(await messageOf(response));
      return;
    }
    setNotice(t("adminSaved"));
    await load();
  }

  async function confirmCandidateList(): Promise<void> {
    setBusy(true);
    setError("");
    const response = await fetch(`/api/v1/admin/elections/${id}/confirm-candidates`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ confirm: true }),
    });
    setBusy(false);
    setPending(null);
    if (!response.ok) {
      setError(await messageOf(response));
      return;
    }
    setNotice(t("adminCandidatesConfirmed"));
    await load();
  }

  function updateAssignment(index: number, patch: Partial<AssignmentRow>): void {
    setAssignmentRows((current) =>
      current.map((row, position) => (position === index ? { ...row, ...patch } : row)),
    );
  }

  function roleName(role: ElectionAssignmentRole, level: 1 | 2 | 3 | null): string {
    if (role === "reviewer" && level) return t(`groupReviewer${level}`);
    return t(ROLE_LABEL[role]);
  }

  function requestConfirm(): void {
    setError("");
    if (!assignmentRows.every(rowComplete)) {
      setError(t("adminElectionConfirmInvalid"));
      return;
    }
    setPending({ kind: "confirm" });
  }

  /** FR-62：確認後由單一事務寫入類別、狀態與操作記錄。 */
  async function confirmAssignments(): Promise<void> {
    setBusy(true);
    setError("");
    const body = {
      confirm: true,
      assignments: assignmentRows.map((row) => ({
        accountId: row.accountId.trim(),
        role: row.role,
        ...(row.role === "reviewer" ? { level: Number(row.level) as 1 | 2 | 3 } : {}),
        ...(row.role === "government_official"
          ? { titleZh: row.titleZh.trim(), titleEn: row.titleEn.trim() }
          : {}),
        ...(row.role === "district_councilor" ? { districtCode: row.districtCode } : {}),
        expiresAt: row.expiresAt,
      })),
    };
    const response = await fetch(`/api/v1/admin/elections/${id}/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(body),
    });
    setBusy(false);
    setPending(null);
    if (!response.ok) {
      setError(await messageOf(response));
      return;
    }
    setNotice(t("adminSaved"));
    setAssignOpen(false);
    setAssignmentRows([]);
    await load();
  }

  return (
    <>
      <p className="page-back">
        <Link to="/admin/elections">{t("adminBack")}</Link>
      </p>
      <header className="page-head">
        <h1>{isNew ? t("adminElectionNew") : t("adminElectionEdit")}</h1>
        {detail ? (
          <p>
            <span className={`badge badge-${detail.status}`}>{t(`status.${detail.status}`)}</span>{" "}
            {t("adminElectionCounts", {
              options: detail.optionCount,
              ballots: detail.ballotCount,
            })}
          </p>
        ) : null}
      </header>
      {error ? <p className="form-error">{error}</p> : null}
      {notice ? <p className="form-notice">{notice}</p> : null}
      {locked ? <p className="form-notice">{t("adminElectionLocked")}</p> : null}
      {hasBallots ? <p className="form-notice">{t("adminElectionHasBallots")}</p> : null}

      <form
        className="admin-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSave) setPending({ kind: "save" });
        }}
      >
        <section className="form-section">
          <h2 className="section-title">{t("adminElectionBasics")}</h2>
          <div className="grid-row">
            <div className="form-group">
              <label htmlFor="category">{t("adminElectionCategory")}</label>
              <select
                id="category"
                value={draft.category}
                disabled={locked}
                onChange={(event) => set("category", event.target.value as ElectionCategory)}
              >
                {CATEGORIES.map((category) => (
                  <option key={category} value={category}>
                    {t(`category.${category}`)}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label htmlFor="district">{t("adminElectionDistrict")}</label>
              <select
                id="district"
                value={draft.districtCode}
                disabled={locked}
                onChange={(event) => set("districtCode", event.target.value)}
              >
                <option value="">{t("adminElectionDistrictAny")}</option>
                {DISTRICTS.map((district) => (
                  <option key={district.code} value={district.code}>
                    {district.zh}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid-row">
            <div className="form-group">
              <label htmlFor="title-zh">{t("titleZh")}</label>
              <input
                id="title-zh"
                value={draft.titleZh}
                disabled={locked}
                onChange={(event) => set("titleZh", event.target.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="title-en">{t("titleEn")}</label>
              <input
                id="title-en"
                value={draft.titleEn}
                disabled={locked}
                onChange={(event) => set("titleEn", event.target.value)}
              />
            </div>
          </div>
          <div className="full-width">
            <div className="form-group">
              <label htmlFor="description-zh">{t("descriptionZh")}</label>
              <textarea
                id="description-zh"
                rows={3}
                value={draft.descriptionZh}
                disabled={locked}
                onChange={(event) => set("descriptionZh", event.target.value)}
              />
            </div>
          </div>
          <div className="full-width">
            <div className="form-group">
              <label htmlFor="description-en">{t("descriptionEn")}</label>
              <textarea
                id="description-en"
                rows={3}
                value={draft.descriptionEn}
                disabled={locked}
                onChange={(event) => set("descriptionEn", event.target.value)}
              />
            </div>
          </div>
        </section>

        <section className="form-section">
          <h2 className="section-title">{t("adminElectionPeriods")}</h2>
          <div className="grid-row">
            <div className="form-group">
              <label htmlFor="candidacy-opens">{t("adminElectionCandidacyOpens")}</label>
              <input
                id="candidacy-opens"
                type="datetime-local"
                value={draft.candidacyOpensAt}
                disabled={locked}
                onChange={(event) => set("candidacyOpensAt", event.target.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="candidacy-closes">{t("adminElectionCandidacyCloses")}</label>
              <input
                id="candidacy-closes"
                type="datetime-local"
                value={draft.candidacyClosesAt}
                disabled={locked}
                onChange={(event) => set("candidacyClosesAt", event.target.value)}
              />
            </div>
          </div>
          <div className="grid-row">
            <div className="form-group">
              <label htmlFor="voting-opens">{t("adminElectionVotingOpens")}</label>
              <input
                id="voting-opens"
                type="datetime-local"
                value={draft.votingOpensAt}
                disabled={locked}
                onChange={(event) => set("votingOpensAt", event.target.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="voting-closes">{t("adminElectionVotingCloses")}</label>
              <input
                id="voting-closes"
                type="datetime-local"
                value={draft.votingClosesAt}
                disabled={locked}
                onChange={(event) => set("votingClosesAt", event.target.value)}
              />
            </div>
          </div>
        </section>

        <section className="form-section">
          <h2 className="section-title">{t("adminElectionRules")}</h2>
          <div className="grid-row">
            <div className="form-group">
              <label htmlFor="max-choices">{t("adminElectionMaxChoices")}</label>
              <input
                id="max-choices"
                type="number"
                min={1}
                max={20}
                value={draft.maxChoices}
                disabled={locked}
                onChange={(event) => set("maxChoices", Number(event.target.value))}
              />
            </div>
            <div className="form-group">
              <label htmlFor="page-limit">{t("adminElectionPageLimit")}</label>
              <input
                id="page-limit"
                type="number"
                min={5}
                max={120}
                value={draft.pageLimitMinutes}
                disabled={locked}
                onChange={(event) => set("pageLimitMinutes", Number(event.target.value))}
              />
            </div>
          </div>
          <div className="checkbox-stack">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={draft.mustFill}
                disabled={locked}
                onChange={(event) => set("mustFill", event.target.checked)}
              />
              {t("adminElectionMustFill")}
            </label>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={draft.allowBlank}
                disabled={locked}
                onChange={(event) => set("allowBlank", event.target.checked)}
              />
              {t("adminElectionAllowBlank")}
            </label>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={draft.randomOrder}
                disabled={locked}
                onChange={(event) => set("randomOrder", event.target.checked)}
              />
              {t("adminElectionRandomOrder")}
            </label>
          </div>
          <div className="checkbox-stack">
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={draft.requireIamBound}
                disabled={locked}
                onChange={(event) => set("requireIamBound", event.target.checked)}
              />
              {t("adminElectionRequireIam")}
            </label>
            <label className="checkbox-label">
              <input
                type="checkbox"
                checked={draft.requireRegistrationCheck}
                disabled={locked}
                onChange={(event) => set("requireRegistrationCheck", event.target.checked)}
              />
              {t("adminElectionRequireCheck")}
            </label>
            <label className="checkbox-label" htmlFor="show-totals-to-voters">
              <input
                id="show-totals-to-voters"
                type="checkbox"
                checked={draft.showTotalsToVoters}
                disabled={locked}
                onChange={(event) => set("showTotalsToVoters", event.target.checked)}
              />
              {t("adminElectionShowTotals")}
            </label>
            <label className="checkbox-label" htmlFor="requires-photo">
              <input
                id="requires-photo"
                type="checkbox"
                checked={draft.requiresPhoto}
                disabled={locked}
                onChange={(event) => set("requiresPhoto", event.target.checked)}
              />
              {t("adminElectionRequiresPhoto")}
            </label>
          </div>
          <p className="muted">{t("adminElectionListHint")}</p>
          <div className="form-row">
            <div className="form-group">
              <label htmlFor="allow-list">{t("adminElectionAllowList")}</label>
              <input
                id="allow-list"
                value={draft.allowListText}
                disabled={locked}
                onChange={(event) => set("allowListText", event.target.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="exclude-list">{t("adminElectionExcludeList")}</label>
              <input
                id="exclude-list"
                value={draft.excludeListText}
                disabled={locked}
                onChange={(event) => set("excludeListText", event.target.value)}
              />
            </div>
          </div>
          {draft.mustFill && draft.allowBlank ? (
            <p className="muted">{t("adminElectionRuleBoth")}</p>
          ) : null}
        </section>

        <section className="form-section">
          <h2 className="section-title">{t("adminElectionOptions")}</h2>
          <p className="muted">{t("adminElectionOptionsLead")}</p>
          {draft.options.map((option, index) => (
            <div key={`${option.id ?? "new"}-${index}`} className="option-row">
              <div className="option-fields">
                <div className="form-group">
                  <label htmlFor={`option-zh-${index}`}>{t("optionNameZh")}</label>
                  <input
                    id={`option-zh-${index}`}
                    value={option.nameZh}
                    disabled={locked || hasBallots}
                    onChange={(event) => setOption(index, "nameZh", event.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor={`option-en-${index}`}>{t("optionNameEn")}</label>
                  <input
                    id={`option-en-${index}`}
                    value={option.nameEn}
                    disabled={locked || hasBallots}
                    onChange={(event) => setOption(index, "nameEn", event.target.value)}
                  />
                </div>
              </div>
              <div className="option-fields">
                <div className="form-group">
                  <label htmlFor={`option-summary-zh-${index}`}>{t("optionSummaryZh")}</label>
                  <input
                    id={`option-summary-zh-${index}`}
                    value={option.summaryZh}
                    disabled={locked || hasBallots}
                    onChange={(event) => setOption(index, "summaryZh", event.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor={`option-summary-en-${index}`}>{t("optionSummaryEn")}</label>
                  <input
                    id={`option-summary-en-${index}`}
                    value={option.summaryEn}
                    disabled={locked || hasBallots}
                    onChange={(event) => setOption(index, "summaryEn", event.target.value)}
                  />
                </div>
              </div>
              {!locked && !hasBallots ? (
                <button
                  className="btn-text"
                  type="button"
                  onClick={() =>
                    setDraft((current) => ({
                      ...current,
                      options: current.options.filter((_, position) => position !== index),
                    }))
                  }
                >
                  {t("adminOptionRemove")}
                </button>
              ) : null}
            </div>
          ))}
          {!locked && !hasBallots ? (
            <button
              className="btn-secondary"
              type="button"
              onClick={() =>
                setDraft((current) => ({
                  ...current,
                  options: [
                    ...current.options,
                    { id: null, nameZh: "", nameEn: "", summaryZh: "", summaryEn: "" },
                  ],
                }))
              }
            >
              {t("adminOptionAdd")}
            </button>
          ) : null}
        </section>

        {!locked ? (
          <div className="form-actions">
            <button className="btn-primary" type="submit" disabled={!canSave || busy}>
              {t("adminSave")}
            </button>
          </div>
        ) : null}
      </form>

      {nextStatuses.length > 0 || (!locked && detail) ? (
        <section className="admin-status">
          <h2 className="section-title">{t("adminElectionStatusTitle")}</h2>
          <p className="muted">
            {t("adminElectionStatusNow")}: {detail ? t(`status.${detail.status}`) : "—"}
          </p>
          <div className="row-actions">
            {detail?.status === "not_started" && detail.candidacyCount > 0 ? (
              <button
                className="btn-primary"
                type="button"
                disabled={busy}
                onClick={() => setPending({ kind: "confirm_candidates" })}
              >
                {t("adminCandidatesConfirm")}
              </button>
            ) : null}
            {nextStatuses.map((status) => (
              <button
                key={status}
                className="btn-primary"
                type="button"
                disabled={busy}
                onClick={() => setPending({ kind: "status", status })}
              >
                {t(STATUS_ACTION[status] ?? `status.${status}`)}
              </button>
            ))}
            {detail?.status === "ended" ? (
              <button
                className="btn-primary"
                type="button"
                disabled={busy}
                onClick={() => setAssignOpen((open) => !open)}
              >
                {t("adminElectionConfirmOpen")}
              </button>
            ) : null}
            {!locked ? (
              <button
                className="btn-secondary"
                type="button"
                disabled={busy}
                onClick={() => setPending({ kind: "status", status: "cancelled" })}
              >
                {t("statusActionCancelled")}
              </button>
            ) : null}
          </div>
          <p className="muted">{t("adminElectionStatusLead")}</p>
        </section>
      ) : null}

      {detail?.status === "ended" && assignOpen ? (
        <section className="admin-status">
          <h2 className="section-title">{t("adminElectionConfirmTitle")}</h2>
          <p className="muted">{t("adminElectionConfirmLead")}</p>
          {assignmentRows.length === 0 ? (
            <p className="muted">{t("adminElectionConfirmNoRows")}</p>
          ) : null}
          {assignmentRows.map((row, index) => (
            <div className="option-row" key={row.key}>
              <div className="option-fields">
                <div className="form-group">
                  <label htmlFor={`assign-account-${index}`}>
                    {t("adminElectionConfirmAccount")}
                  </label>
                  <input
                    id={`assign-account-${index}`}
                    value={row.accountId}
                    onChange={(event) =>
                      updateAssignment(index, { accountId: event.target.value })
                    }
                  />
                </div>
                <div className="form-group">
                  <label htmlFor={`assign-role-${index}`}>{t("adminElectionConfirmRole")}</label>
                  <select
                    id={`assign-role-${index}`}
                    value={row.role}
                    onChange={(event) =>
                      updateAssignment(index, {
                        role: event.target.value as ElectionAssignmentRole,
                      })
                    }
                  >
                    {ASSIGNMENT_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {t(ROLE_LABEL[role])}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              {row.role === "reviewer" ? (
                <div className="option-fields">
                  <div className="form-group">
                    <label htmlFor={`assign-level-${index}`}>
                      {t("adminElectionConfirmLevel")}
                    </label>
                    <select
                      id={`assign-level-${index}`}
                      value={row.level}
                      onChange={(event) =>
                        updateAssignment(index, {
                          level: event.target.value as "1" | "2" | "3",
                        })
                      }
                    >
                      <option value="1">{t("groupReviewer1")}</option>
                      <option value="2">{t("groupReviewer2")}</option>
                      <option value="3">{t("groupReviewer3")}</option>
                    </select>
                  </div>
                </div>
              ) : null}
              {row.role === "government_official" ? (
                <div className="option-fields">
                  <div className="form-group">
                    <label htmlFor={`assign-title-zh-${index}`}>
                      {t("adminElectionConfirmTitleZh")}
                    </label>
                    <input
                      id={`assign-title-zh-${index}`}
                      value={row.titleZh}
                      onChange={(event) =>
                        updateAssignment(index, { titleZh: event.target.value })
                      }
                    />
                  </div>
                  <div className="form-group">
                    <label htmlFor={`assign-title-en-${index}`}>
                      {t("adminElectionConfirmTitleEn")}
                    </label>
                    <input
                      id={`assign-title-en-${index}`}
                      value={row.titleEn}
                      onChange={(event) =>
                        updateAssignment(index, { titleEn: event.target.value })
                      }
                    />
                  </div>
                </div>
              ) : null}
              {row.role === "district_councilor" ? (
                <div className="option-fields">
                  <div className="form-group">
                    <label htmlFor={`assign-district-${index}`}>
                      {t("adminElectionConfirmDistrict")}
                    </label>
                    <select
                      id={`assign-district-${index}`}
                      value={row.districtCode}
                      onChange={(event) =>
                        updateAssignment(index, { districtCode: event.target.value })
                      }
                    >
                      <option value="">—</option>
                      {DISTRICTS.map((district) => (
                        <option key={district.code} value={district.code}>
                          {language === "en" ? district.en : district.zh}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : null}
              <div className="option-fields">
                <div className="form-group">
                  <label htmlFor={`assign-expiry-${index}`}>
                    {t("adminElectionConfirmExpiresAt")}
                  </label>
                  <input
                    id={`assign-expiry-${index}`}
                    type="date"
                    value={row.expiresAt}
                    onChange={(event) =>
                      updateAssignment(index, { expiresAt: event.target.value })
                    }
                  />
                </div>
              </div>
              <button
                className="btn-text"
                type="button"
                onClick={() =>
                  setAssignmentRows((current) =>
                    current.filter((_, position) => position !== index),
                  )
                }
              >
                {t("adminElectionConfirmRemove")}
              </button>
            </div>
          ))}
          <div className="row-actions">
            <button
              className="btn-secondary"
              type="button"
              onClick={() => setAssignmentRows((current) => [...current, blankAssignmentRow()])}
            >
              {t("adminElectionConfirmAdd")}
            </button>
            <button
              className="btn-primary"
              type="button"
              disabled={busy}
              onClick={requestConfirm}
            >
              {t("adminElectionConfirmSubmit")}
            </button>
            <button className="btn-secondary" type="button" onClick={() => setAssignOpen(false)}>
              {t("cancel")}
            </button>
          </div>
        </section>
      ) : null}

      {detail?.status === "confirmed" ? (
        <section className="admin-status">
          <h2 className="section-title">{t("adminElectionConfirmAssigned")}</h2>
          {detail.assignments.length === 0 ? (
            <p className="muted">{t("adminElectionConfirmEmpty")}</p>
          ) : (
            <table className="audit-table">
              <thead>
                <tr>
                  <th>{t("adminElectionConfirmColumnAccount")}</th>
                  <th>{t("adminElectionConfirmColumnRole")}</th>
                  <th>{t("adminElectionConfirmColumnTitle")}</th>
                  <th>{t("adminElectionConfirmColumnDistrict")}</th>
                  <th>{t("adminElectionConfirmColumnExpiry")}</th>
                </tr>
              </thead>
              <tbody>
                {detail.assignments.map((assignment) => (
                  <tr key={assignment.accountId}>
                    <td>
                      {(language === "en" ? assignment.nameEn : assignment.nameZh) ||
                        assignment.nameEn}
                      <span className="audit-kind">#{assignment.accountId}</span>
                    </td>
                    <td>{roleName(assignment.role, assignment.level)}</td>
                    <td>{(language === "en" ? assignment.titleEn : assignment.titleZh) || "—"}</td>
                    <td>
                      {(language === "en" ? assignment.districtEn : assignment.districtZh) || "—"}
                    </td>
                    <td>{assignment.expiresAt.slice(0, 10)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      ) : null}

      {pending ? (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal">
            <h2>{t("adminConfirmTitle")}</h2>
            <p>{t("adminConfirmLead")}</p>
            {pending.kind === "save" ? (
              <p className="modal-warn">{t("adminConfirmSave")}</p>
            ) : null}
            {pending.kind === "status" ? (
              <>
                <p className="modal-warn">{t(`status.${pending.status}`)}</p>
                {pending.status === "voting" ? (
                  <p className="modal-warn">{t("adminStatusVotingWarn")}</p>
                ) : null}
              </>
            ) : null}
            {pending.kind === "confirm_candidates" ? (
              <>
                <p>{t("adminCandidatesConfirmLead")}</p>
                <p className="modal-warn">{t("adminCandidatesConfirmWarn")}</p>
              </>
            ) : null}
            {pending.kind === "confirm" ? (
              <>
                <p>{t("adminElectionConfirmCheck")}</p>
                {assignmentRows.length === 0 ? (
                  <p className="modal-warn">{t("adminElectionConfirmNoRows")}</p>
                ) : (
                  <ul>
                    {assignmentRows.map((row) => (
                      <li key={row.key}>
                        #{row.accountId} · {roleName(row.role, Number(row.level) as 1 | 2 | 3)} ·{" "}
                        {row.expiresAt}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : null}
            <div className="modal-actions">
              <button className="btn-secondary" type="button" onClick={() => setPending(null)}>
                {t("cancel")}
              </button>
              <button
                className="btn-primary"
                type="button"
                disabled={busy}
                onClick={() => {
                  if (pending.kind === "save") void save();
                  else if (pending.kind === "confirm") void confirmAssignments();
                  else if (pending.kind === "confirm_candidates") void confirmCandidateList();
                  else void changeStatus(pending.status);
                }}
              >
                {t("adminConfirmYes")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
