import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router-dom";
import { constituenciesOfDistrict, REVIEW_LEVEL, REVIEW_REASONS } from "@emvs/shared";
import { pick } from "../text";
import { BackHome } from "../shell/BackHome";
import type {
  ApiErrorBody,
  ReviewDetail,
  ReviewItem,
  ReviewOutcome,
  ReviewReason,
} from "@emvs/shared";

type Queue = { level: number; items: ReviewItem[] };
type Summary = { level: number; counts: Record<string, number> };

const KINDS: { kind: string; label: string }[] = [
  { kind: "name", label: "reviewKindName" },
  { kind: "address", label: "reviewKindAddress" },
  { kind: "candidacy", label: "reviewKindCandidacy" },
  { kind: "update", label: "reviewKindUpdate" },
  { kind: "poll_text", label: "reviewKindPollText" },
];

async function messageOf(response: Response): Promise<string> {
  const body = (await response.json()) as ApiErrorBody;
  return document.documentElement.lang === "en" ? body.messageEn : body.messageZh;
}

function when(iso: string): string {
  const date = new Date(iso);
  const language = document.documentElement.lang === "en" ? "en-GB" : "zh-HK";
  return new Intl.DateTimeFormat(language, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Hong_Kong",
  }).format(date);
}

function kindLabel(kind: string): string {
  return kind === "address"
    ? "reviewKindAddress"
    : kind === "candidacy"
      ? "reviewKindCandidacy"
      : kind === "update"
        ? "reviewKindUpdate"
        : kind === "poll_text"
          ? "reviewKindPollText"
          : "reviewKindName";
}

export function ReviewQueuePage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void fetch("/api/v1/reviews/summary", { credentials: "include" }).then(async (response) => {
      if (response.status === 401) {
        navigate("/sign-in");
        return;
      }
      if (!response.ok) {
        setError(await messageOf(response));
        return;
      }
      setSummary((await response.json()) as Summary);
    });
  }, [navigate]);

  const total = summary ? KINDS.reduce((sum, item) => sum + (summary.counts[item.kind] ?? 0), 0) : 0;

  return (
    <>
      <BackHome />
      <header className="page-head">
        <h1>{t("deskReviews")}</h1>
        <p>{t("reviewHubLead")}</p>
      </header>
      {error ? <p className="form-error">{error}</p> : null}
      {summary ? (
        <>
          <p className="meta">
            {t("reviewLevelBanner", { level: summary.level })}
          </p>
          <div className="grid-list">
            {KINDS.map((item) => {
              const count = summary.counts[item.kind] ?? 0;
              const level = REVIEW_LEVEL[item.kind as keyof typeof REVIEW_LEVEL];
              const allowed = summary.level >= level;
              return (
                <article
                  className={`item-card review-card review-hub-card${allowed ? "" : " is-locked"}`}
                  key={item.kind}
                >
                  <div className="item-main">
                    <h2>
                      {t(item.label)}
                      {allowed && count > 0 ? <span className="review-count">{count}</span> : null}
                    </h2>
                    <p className="review-when">
                      {allowed
                        ? count > 0
                          ? t(`reviewKindLead.${item.kind}`)
                          : t("reviewHubNone")
                        : t("reviewLocked", { level })}
                    </p>
                  </div>
                  <div className="item-actions">
                    {allowed ? (
                      <Link className="link-blue" to={`/reviews/${item.kind}`}>
                        {count > 0 ? t("reviewHubOpen") : t("reviewHubLook")}
                      </Link>
                    ) : (
                      <span className="meta">{t("reviewLockedShort")}</span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      ) : null}
      {summary && total === 0 ? <p className="review-empty">{t("reviewEmpty")}</p> : null}
    </>
  );
}

export function ReviewKindPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { kind = "name" } = useParams();
  const [queue, setQueue] = useState<Queue | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void fetch("/api/v1/reviews", { credentials: "include" }).then(async (response) => {
      if (response.status === 401) {
        navigate("/sign-in");
        return;
      }
      if (response.status === 403) {
        setError(t("reviewNoPermission"));
        return;
      }
      if (!response.ok) {
        setError(await messageOf(response));
        return;
      }
      setQueue((await response.json()) as Queue);
    });
  }, [navigate, t]);

  const items = queue ? queue.items.filter((item) => item.kind === kind) : [];
  const allowedKinds = queue
    ? KINDS.filter((item) => queue.level >= REVIEW_LEVEL[item.kind as keyof typeof REVIEW_LEVEL])
    : [];
  const kindAllowed =
    queue !== null &&
    queue.level >= (REVIEW_LEVEL[kind as keyof typeof REVIEW_LEVEL] ?? Number.POSITIVE_INFINITY);

  return (
    <>
      <header className="page-head">
        <p className="page-back">
          <Link to="/reviews">{t("reviewBack")}</Link>
        </p>
        <h1>{t(kindLabel(kind))}</h1>
        <p>{t("reviewKindLead")}</p>
      </header>
      <nav className="review-tabs">
        {allowedKinds.map((item) => (
          <Link
            key={item.kind}
            className={item.kind === kind ? "review-tab is-current" : "review-tab"}
            to={`/reviews/${item.kind}`}
          >
            {t(item.label)}
          </Link>
        ))}
      </nav>
      {error ? <p className="form-error">{error}</p> : null}
      {queue && !kindAllowed ? <p className="form-error">{t("reviewNoPermission")}</p> : null}
      {queue && kindAllowed && items.length === 0 ? (
        <div className="card">
          <p className="review-empty">{t("reviewEmpty")}</p>
        </div>
      ) : null}
      {items.length > 0 ? (
        <div className="grid-list">
          {items.map((item) => (
            <article className="item-card review-card" key={`${item.kind}-${item.id}`}>
              <Link className="item-main" to={`/reviews/${item.kind}/${item.id}`}>
                <span className={`badge badge-${item.kind}`}>{t(kindLabel(item.kind))}</span>
                <h2>{item.nameZh || item.nameEn}</h2>
                <p>{document.documentElement.lang === "en" ? item.summaryEn : item.summaryZh}</p>
                <p className="review-when">
                  {t("reviewSubmittedAt")} · {when(item.submittedAt)}
                </p>
              </Link>
              <div className="item-actions">
                <Link className="btn-primary" to={`/reviews/${item.kind}/${item.id}`}>
                  {t("reviewOpen")}
                </Link>
              </div>
            </article>
          ))}
        </div>
      ) : null}
    </>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="review-row">
      <span className="review-label">{label}</span>
      <span className="review-value">{value}</span>
    </div>
  );
}

type AddressParts = {
  flat: string | null;
  floor: string | null;
  block: string | null;
  building: string | null;
  estate: string | null;
  street: string | null;
};

/** 按 FR-63 的分欄順序寫成一行為，中英文各自用得通的說法。 */
function formatAddress(district: string | null, parts: AddressParts): string {
  const english = document.documentElement.lang === "en";
  const bits: string[] = [];
  if (parts.street) bits.push(parts.street);
  if (parts.estate) bits.push(parts.estate);
  if (parts.building) bits.push(parts.building);
  if (parts.block) bits.push(english ? `Block ${parts.block}` : `${parts.block}座`);
  if (parts.floor) bits.push(english ? `${parts.floor}/F` : `${parts.floor}樓`);
  if (parts.flat) bits.push(english ? `Flat ${parts.flat}` : `${parts.flat}室`);
  return [district ?? "", ...bits].filter(Boolean).join(english ? ", " : " ");
}

function changeAddress(change: ReviewDetail["change"]): string {
  if (change.kind !== "address") return "";
  const district = document.documentElement.lang === "en" ? change.districtEn : change.districtZh;
  return formatAddress(district, change);
}

export function ReviewDetailPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { kind = "", id = "" } = useParams();
  const [detail, setDetail] = useState<ReviewDetail | null>(null);
  const [error, setError] = useState("");
  const [outcome, setOutcome] = useState<ReviewOutcome>("approved");
  const [reasons, setReasons] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [constituency, setConstituency] = useState("");
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    void fetch(`/api/v1/reviews/${kind}/${id}`, { credentials: "include" }).then(async (response) => {
      if (response.status === 401) {
        navigate("/sign-in");
        return;
      }
      if (!response.ok) {
        setError((await messageOf(response)) || t("reviewLoadFail"));
        return;
      }
      setDetail((await response.json()) as ReviewDetail);
    });
  }, [kind, id, navigate, t]);

  const choices: ReviewReason[] = useMemo(() => {
    if (!detail || outcome === "approved") return [];
    return REVIEW_REASONS.filter(
      (reason) => reason.kinds.includes(detail.kind) && reason.result === outcome,
    );
  }, [detail, outcome]);

  const needsNote = choices.some((reason) => reasons.includes(reason.code) && reason.needsNote);
  const districts = detail?.change.kind === "address" ? constituenciesOfDistrict(detail.change.districtCode) : [];

  const toggle = useCallback((code: string) => {
    setReasons((current) =>
      current.includes(code) ? current.filter((item) => item !== code) : [...current, code],
    );
  }, []);

  async function submit(): Promise<void> {
    const response = await fetch(`/api/v1/reviews/${kind}/${id}`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        confirm: true,
        action: outcome,
        reasons,
        note,
        constituencyCode: constituency,
      }),
    });
    setAsking(false);
    if (!response.ok) {
      setError(await messageOf(response));
      return;
    }
    setDone(true);
  }

  if (!detail) {
    return (
      <>
        <p className="page-back">
          <Link to="/reviews">{t("reviewBack")}</Link>
        </p>
        {error ? <p className="form-error">{error}</p> : null}
      </>
    );
  }

  const account = detail.account;

  function groupText(): string {
    const group = account.group;
    if (group.key === "general") return t("groupGeneral");
    if (group.key === "reviewer") return t(`groupReviewer${group.level ?? 1}`);
    const label =
      group.key === "chief_executive"
        ? t("groupChiefExecutive")
        : group.key === "legislative_council"
          ? t("groupLegislativeCouncil")
          : group.key === "government_official"
            ? t("groupGovernmentOfficial")
            : group.key === "district_councilor"
              ? t("groupDistrictCouncilor")
              : t("groupAdmin");
    const title = group.titleZh || group.titleEn;
    return title ? `${label} · ${title}` : label;
  }

  if (done || detail.status !== "pending") {
    const statusLabel =
      detail.status === "approved"
        ? t("reviewStatusApproved")
        : detail.status === "returned"
          ? t("reviewStatusReturned")
          : detail.status === "rejected"
            ? t("reviewStatusRejected")
            : t("reviewDone");
    return (
      <>
        <p className="page-back">
          <Link to="/reviews">{t("reviewBack")}</Link>
        </p>
        <div className="card review-done">
          <div className="review-result-head">
            <p className={`review-result-mark is-${detail.status}`}>✓</p>
            <div>
              <p className="eyebrow">{t(kindLabel(detail.kind))}</p>
              <h1>{statusLabel}</h1>
              <p className="review-result-lead">{t("reviewDoneLead")}</p>
            </div>
          </div>
          <dl className="review-facts">
            <div>
              <dt>{t("reviewApplicant")}</dt>
              <dd>{account.nameZh || account.nameEn}</dd>
            </div>
            <div>
              <dt>{t("reviewSubmittedAt")}</dt>
              <dd>{when(detail.submittedAt)}</dd>
            </div>
          </dl>
          <p className="review-result-next">{t("reviewNext")}</p>
          <Link className="btn-primary" to="/reviews">
            {t("reviewBack")}
          </Link>
        </div>
      </>
    );
  }

  return (
    <>
      <p className="page-back">
        <Link to="/reviews">{t("reviewBack")}</Link>
      </p>
      <header className="page-head">
        <h1>{t("reviewDetailTitle")}</h1>
        <p>
          {t(kindLabel(detail.kind))} · {when(detail.submittedAt)}
        </p>
      </header>
      {error ? <p className="form-error">{error}</p> : null}

      <div className="review-layout">
        <div className="review-side">
          <section className="card">
            <h2>{t("reviewAccountTitle")}</h2>
            <Row label={t("chineseName")} value={account.nameZh ?? "—"} />
            <Row label={t("englishName")} value={account.nameEn} />
            <Row label={t("hkid")} value={account.hkid} />
            <Row label={t("sex")} value={account.sex === "male" ? t("male") : t("female")} />
            <Row label={t("birthDate")} value={account.birthDate} />
            <Row label={t("phone")} value={account.phone ?? "—"} />
            <Row label={t("email")} value={account.email ?? "—"} />
            <Row
              label={t("district")}
              value={
                document.documentElement.lang === "en"
                  ? account.districtEn ?? "—"
                  : account.districtZh ?? "—"
              }
            />
            <Row label={t("reviewConstituency")} value={account.constituencyCode ?? "—"} />
            <Row label={t("reviewGroupLabel")} value={groupText()} />
            <Row
              label={t("reviewExpires")}
              value={account.expiresAt ? when(account.expiresAt) : "—"}
            />
          </section>

          <section className="card">
            <h2>{t("reviewChangeTitle")}</h2>
            {detail.change.kind === "name" ? (
              <>
                <Row label={t("reviewNow")} value={`${account.nameZh ?? "—"} / ${account.nameEn}`} />
                <Row
                  label={t("reviewAfter")}
                  value={`${detail.change.nameZh ?? "—"} / ${detail.change.nameEn}`}
                />
              </>
            ) : detail.change.kind === "candidacy" ? (
              <>
                <Row
                  label={t("reviewPoll")}
                  value={pick(
                    document.documentElement.lang,
                    detail.change.pollTitleZh,
                    detail.change.pollTitleEn,
                  )}
                />
                <Row
                  label={t("reviewRound")}
                  value={String(detail.change.round)}
                />
                <div className="review-manifesto">
                  <h3>{t("reviewManifestoZh")}</h3>
                  <p>{detail.change.manifestoZh}</p>
                  <h3>{t("reviewManifestoEn")}</h3>
                  <p>{detail.change.manifestoEn}</p>
                </div>
              </>
            ) : detail.change.kind === "update" ? (
              <>
                <Row label={t("reviewUpdateTitle")} value={detail.change.titleZh} />
                <Row label={t("reviewUpdateTitleEn")} value={detail.change.titleEn} />
                <Row
                  label={t("reviewDistrict")}
                  value={
                    detail.change.districtZh
                      ? pick(
                          document.documentElement.lang,
                          detail.change.districtZh,
                          detail.change.districtEn ?? "",
                        )
                      : t("reviewWholeTerritory")
                  }
                />
                <Row
                  label={t("reviewLinkedPoll")}
                  value={
                    detail.change.linkedPollTitleZh
                      ? pick(
                          document.documentElement.lang,
                          detail.change.linkedPollTitleZh,
                          detail.change.linkedPollTitleEn ?? "",
                        )
                      : t("reviewNoLinkedPoll")
                  }
                />
                <div className="review-manifesto">
                  <h3>{t("reviewBodyZh")}</h3>
                  <p>{detail.change.bodyZh}</p>
                  <h3>{t("reviewBodyEn")}</h3>
                  <p>{detail.change.bodyEn}</p>
                </div>
              </>
            ) : detail.change.kind === "poll_text" ? (
              <>
                <Row label={t("reviewUpdateTitle")} value={detail.change.titleZh} />
                <Row label={t("reviewUpdateTitleEn")} value={detail.change.titleEn} />
                <div className="review-manifesto">
                  <h3>{t("reviewBodyZh")}</h3>
                  <p>{detail.change.descriptionZh}</p>
                  <h3>{t("reviewBodyEn")}</h3>
                  <p>{detail.change.descriptionEn}</p>
                </div>
                <table className="audit-table">
                  <thead>
                    <tr>
                      <th>{t("reviewOptionNumber")}</th>
                      <th>{t("reviewOptionName")}</th>
                      <th>{t("reviewOptionSummary")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.change.options.map((option, index) => (
                      <tr key={`${option.nameEn}-${index}`}>
                        <td>{index + 1}</td>
                        <td>
                          {option.nameZh ?? "—"} / {option.nameEn}
                        </td>
                        <td>
                          {option.summaryZh}
                          <br />
                          {option.summaryEn}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            ) : (
              <>
                <Row
                  label={t("reviewNow")}
                  value={formatAddress(
                    document.documentElement.lang === "en" ? account.districtEn : account.districtZh,
                    account.address,
                  )}
                />
                <Row label={t("reviewAfter")} value={changeAddress(detail.change)} />
              </>
            )}
          </section>

          <section className="card">
            <h2>{t("reviewProofsTitle")}</h2>
            {detail.proofs.length === 0 ? (
              <p>{t("reviewNoProofs")}</p>
            ) : (
              <ul className="review-proofs">
                {detail.proofs.map((proof) => (
                  <li key={proof.id}>
                    <a href={`/api/v1/reviews/proofs/${proof.id}`} target="_blank" rel="noreferrer">
                      {proof.originalName}
                    </a>
                    <span className="review-bytes">{Math.round(proof.sizeBytes / 1024)} KB</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <section className="card review-panel">
          <h2>{t("reviewPanelTitle")}</h2>
          <div className="review-outcomes">
            {(["approved", "returned", "rejected"] as ReviewOutcome[]).map((value) => (
              <button
                key={value}
                type="button"
                className={outcome === value ? "review-outcome is-active" : "review-outcome"}
                onClick={() => {
                  setOutcome(value);
                  setReasons([]);
                }}
              >
                {value === "approved"
                  ? t("reviewApprove")
                  : value === "returned"
                    ? t("reviewReturn")
                    : t("reviewReject")}
              </button>
            ))}
          </div>

          {detail.change.kind === "address" && outcome === "approved" ? (
            <div className="review-field">
              <label htmlFor="constituency">{t("reviewConstituency")}</label>
              <select
                id="constituency"
                value={constituency}
                onChange={(event) => setConstituency(event.target.value)}
              >
                <option value="">—</option>
                {districts.map((item) => (
                  <option key={item.code} value={item.code}>
                    {document.documentElement.lang === "en"
                      ? `${item.en} (${item.code})`
                      : `${item.zh} ${item.code}`}
                  </option>
                ))}
              </select>
              <p className="review-hint">{t("reviewConstituencyHint")}</p>
            </div>
          ) : null}

          {outcome !== "approved" ? (
            <div className="review-field">
              <h3>{t("reviewReasonsTitle")}</h3>
              <p className="review-hint">{t("reviewReasonsHint")}</p>
              <ul className="review-reasons">
                {choices.map((reason) => (
                  <li key={reason.code}>
                    <label>
                      <input
                        type="checkbox"
                        checked={reasons.includes(reason.code)}
                        onChange={() => toggle(reason.code)}
                      />
                      <span className="review-code">{reason.code}</span>
                      <span>{document.documentElement.lang === "en" ? reason.en : reason.zh}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {outcome !== "approved" ? (
            <div className="review-field">
              <label htmlFor="note">{t("reviewNote")}</label>
              <textarea
                id="note"
                rows={3}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
              <p className="review-hint">{needsNote ? t("reviewNoteHint") : ""}</p>
            </div>
          ) : null}

          <button
            type="button"
            className="btn-primary review-submit"
            onClick={() => setAsking(true)}
            disabled={
              outcome === "approved"
                ? detail.change.kind === "address" && !constituency
                : reasons.length === 0 || (needsNote && !note.trim())
            }
          >
            {t("reviewSubmit")}
          </button>
        </section>
      </div>

      {asking ? (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal">
            <h2>{t("reviewConfirmTitle")}</h2>
            <p>{t("reviewConfirmLead")}</p>
            <p className="modal-warn">
              {account.nameZh || account.nameEn} ·{" "}
              {outcome === "approved"
                ? t("reviewApprove")
                : outcome === "returned"
                  ? t("reviewReturn")
                  : t("reviewReject")}
              {detail.change.kind === "address" && outcome === "approved" && constituency
                ? ` · ${constituency}`
                : ""}
            </p>
            <div className="modal-actions">
              <button type="button" className="btn-secondary" onClick={() => setAsking(false)}>
                {t("cancel")}
              </button>
              <button type="button" className="btn-primary" onClick={() => void submit()}>
                {t("reviewConfirmYes")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
