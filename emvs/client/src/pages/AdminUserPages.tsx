import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  DISTRICTS,
  constituenciesOfDistrict,
  type AccountGroupKey,
  type AdminAccount,
  type AdminGroupInput,
  type AdminUserDetail,
  type AdminUserSummary,
} from "@emvs/shared";

const GROUP_LABEL: Record<AccountGroupKey, string> = {
  general: "groupGeneral",
  reviewer: "groupReviewer",
  district_councilor: "groupDistrictCouncilor",
  government_official: "groupGovernmentOfficial",
  legislative_council: "groupLegislativeCouncil",
  chief_executive: "groupChiefExecutive",
  admin: "groupAdmin",
};

async function messageOf(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { messageZh?: string };
    return body.messageZh ?? "";
  } catch {
    return "";
  }
}

function groupText(t: (key: string) => string, group: AdminUserSummary["group"]): string {
  const base =
    group.key === "reviewer" && group.level
      ? t(`groupReviewer${group.level}`)
      : group.titleZh ?? t(GROUP_LABEL[group.key]);
  return group.paused ? `${base} · ${t("groupPaused")}` : base;
}

export function AdminUserListPage() {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<AdminUserSummary[] | null>(null);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState("");

  async function load(text: string): Promise<void> {
    setError("");
    const response = await fetch(`/api/v1/admin/users?q=${encodeURIComponent(text)}`, {
      credentials: "include",
    });
    if (!response.ok) {
      setError(await messageOf(response));
      setItems([]);
      return;
    }
    const body = (await response.json()) as { items: AdminUserSummary[]; total: number };
    setItems(body.items);
    setTotal(body.total);
  }

  useEffect(() => {
    void load("");
  }, []);

  return (
    <>
      <header className="page-head">
        <h1>{t("adminUsersTitle")}</h1>
        <p>{t("adminUsersLead")}</p>
      </header>
      {error ? <p className="form-error">{error}</p> : null}
      <form
        className="admin-search"
        onSubmit={(event) => {
          event.preventDefault();
          void load(query);
        }}
      >
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={t("adminUsersSearchPlaceholder")}
          aria-label={t("adminUsersSearchPlaceholder")}
        />
        <button className="btn-secondary" type="submit">
          {t("adminUsersSearch")}
        </button>
      </form>
      {items === null ? <p className="muted">{t("loading")}</p> : null}
      {items && items.length === 0 ? <p className="muted">{t("adminUsersEmpty")}</p> : null}
      {items ? (
        <p className="result-count">
          {t("adminUsersShown", { shown: items.length, total })}
        </p>
      ) : null}
      <div className="grid-list">
        {(items ?? []).map((item) => (
          <article key={item.id} className="item-card admin-card">
            <div className="item-main">
              <p className="muted">{item.hkid}</p>
              <h2>{item.nameZh || item.nameEn}</h2>
              <p className="muted">
                {[item.districtZh ?? item.districtCode, groupText(t, item.group)]
                  .filter((part) => Boolean(part))
                  .join(" · ")}
              </p>
            </div>
            <div className="item-actions">
              <Link className="btn-secondary" to={`/admin/users/${item.id}`}>
                {t("adminUsersOpen")}
              </Link>
            </div>
          </article>
        ))}
      </div>
    </>
  );
}

export function AdminUserDetailPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<AdminUserDetail | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<"correct" | "group" | null>(null);

  const [form, setForm] = useState<AdminGroupInput | null>(null);
  const [correct, setCorrect] = useState<{
    nameZh: string;
    nameEn: string;
    noChineseName: boolean;
    sex: "male" | "female";
    birthDate: string;
    phone: string;
    email: string;
    districtCode: string;
    constituencyCode: string;
    address: {
      flat: string;
      floor: string;
      block: string;
      building: string;
      estate: string;
      street: string;
    };
  } | null>(null);

  function fill(value: AdminUserDetail): void {
    setDetail(value);
    setCorrect({
      nameZh: value.nameZh,
      nameEn: value.nameEn,
      noChineseName: value.noChineseName,
      sex: value.sex,
      birthDate: value.birthDate,
      phone: value.phone,
      email: value.email,
      districtCode: value.districtCode ?? "",
      constituencyCode: value.constituencyCode ?? "",
      address: {
        flat: value.address.flat ?? "",
        floor: value.address.floor ?? "",
        block: value.address.block ?? "",
        building: value.address.building ?? "",
        estate: value.address.estate ?? "",
        street: value.address.street ?? "",
      },
    });
    setForm({
      confirm: true,
      role: value.group.key,
      level: value.group.level as 1 | 2 | 3 | null,
      titleZh: value.group.titleZh,
      titleEn: value.group.titleEn,
      districtCode: value.districtCode,
      expiresAt: value.groupExpiresAt ? value.groupExpiresAt.slice(0, 10) : null,
    });
  }

  async function load(): Promise<void> {
    const response = await fetch(`/api/v1/admin/users/${id}`, { credentials: "include" });
    if (!response.ok) {
      setError(await messageOf(response));
      return;
    }
    fill((await response.json()) as AdminUserDetail);
  }

  useEffect(() => {
    void load();
  }, [id]);

  async function saveCorrection(): Promise<void> {
    if (!correct) return;
    setBusy(true);
    setError("");
    const response = await fetch(`/api/v1/admin/users/${id}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ confirm: true, ...correct }),
    });
    setBusy(false);
    setPending(null);
    if (!response.ok) {
      setError(await messageOf(response));
      return;
    }
    fill((await response.json()) as AdminUserDetail);
    setNotice(t("adminUserSaved"));
  }

  async function saveGroup(): Promise<void> {
    if (!form) return;
    setBusy(true);
    setError("");
    const response = await fetch(`/api/v1/admin/users/${id}/group`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(form),
    });
    setBusy(false);
    setPending(null);
    if (!response.ok) {
      setError(await messageOf(response));
      return;
    }
    fill((await response.json()) as AdminUserDetail);
    setNotice(t("adminUserGroupSaved"));
  }

  if (!detail || !correct || !form) {
    return (
      <>
        {error ? <p className="form-error">{error}</p> : <p className="muted">{t("loading")}</p>}
      </>
    );
  }

  const constituencies = constituenciesOfDistrict(correct.districtCode);
  const canSaveCorrection =
    correct.nameEn.trim().length > 0 &&
    (correct.noChineseName || correct.nameZh.trim().length > 0) &&
    correct.constituencyCode.length > 0;
  const groupNeedsTerm = form.role !== "reviewer" && form.role !== "general";
  const canSaveGroup =
    form.role === "general" ||
    (form.role === "reviewer"
      ? form.level !== null
      : Boolean(form.expiresAt) &&
        (form.role !== "government_official" || Boolean(form.titleZh && form.titleEn)) &&
        (form.role !== "district_councilor" || Boolean(form.districtCode)));

  return (
    <>
      <p className="page-back">
        <Link to="/admin/users">{t("adminUsersBack")}</Link>
      </p>
      <header className="page-head">
        <h1>{detail.nameZh || detail.nameEn}</h1>
        <p>
          {detail.hkid} · {detail.districtZh ?? detail.districtCode} ·{" "}
          {groupText(t, detail.group)}
          {detail.groupExpiresAt
            ? ` · ${t("adminUserUntil")} ${detail.groupExpiresAt.slice(0, 10)}`
            : ""}
        </p>
      </header>
      {error ? <p className="form-error">{error}</p> : null}
      {notice ? <p className="form-notice">{notice}</p> : null}

      <form
        className="admin-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSaveCorrection) setPending("correct");
        }}
      >
        <section className="form-section">
          <h2 className="section-title">{t("adminUserProfile")}</h2>
          <p className="muted">{t("adminUserProfileLead")}</p>
          <div className="grid-row">
            <div className="form-group">
              <label htmlFor="user-name-zh">{t("nameZh")}</label>
              <input
                id="user-name-zh"
                value={correct.nameZh}
                disabled={correct.noChineseName}
                onChange={(event) => setCorrect({ ...correct, nameZh: event.target.value })}
              />
            </div>
            <div className="form-group">
              <label htmlFor="user-name-en">{t("nameEn")}</label>
              <input
                id="user-name-en"
                value={correct.nameEn}
                onChange={(event) => setCorrect({ ...correct, nameEn: event.target.value })}
              />
            </div>
          </div>
          <label className="checkbox-line">
            <input
              type="checkbox"
              checked={correct.noChineseName}
              onChange={(event) => setCorrect({ ...correct, noChineseName: event.target.checked })}
            />
            {t("noChineseName")}
          </label>
          <div className="grid-row">
            <div className="form-group">
              <label htmlFor="user-sex">{t("sex")}</label>
              <select
                id="user-sex"
                value={correct.sex}
                onChange={(event) =>
                  setCorrect({ ...correct, sex: event.target.value as "male" | "female" })
                }
              >
                <option value="male">{t("male")}</option>
                <option value="female">{t("female")}</option>
              </select>
            </div>
            <div className="form-group">
              <label htmlFor="user-birth">{t("birthDate")}</label>
              <input
                id="user-birth"
                type="date"
                value={correct.birthDate}
                onChange={(event) => setCorrect({ ...correct, birthDate: event.target.value })}
              />
            </div>
          </div>
          <div className="grid-row">
            <div className="form-group">
              <label htmlFor="user-phone">{t("phone")}</label>
              <input
                id="user-phone"
                value={correct.phone}
                onChange={(event) => setCorrect({ ...correct, phone: event.target.value })}
              />
            </div>
            <div className="form-group">
              <label htmlFor="user-email">{t("email")}</label>
              <input
                id="user-email"
                value={correct.email}
                onChange={(event) => setCorrect({ ...correct, email: event.target.value })}
              />
            </div>
          </div>
          <div className="grid-row">
            <div className="form-group">
              <label htmlFor="user-district">{t("district")}</label>
              <select
                id="user-district"
                value={correct.districtCode}
                onChange={(event) =>
                  setCorrect({ ...correct, districtCode: event.target.value, constituencyCode: "" })
                }
              >
                {DISTRICTS.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.zh}
                  </option>
                ))}
              </select>
            </div>
            <div className="form-group">
              <label htmlFor="user-constituency">{t("constituency")}</label>
              <select
                id="user-constituency"
                value={correct.constituencyCode}
                onChange={(event) => setCorrect({ ...correct, constituencyCode: event.target.value })}
              >
                <option value="">{t("adminUserChoose")}</option>
                {constituencies.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.zh}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid-row grid-row-3">
            {(["flat", "floor", "block"] as const).map((key) => (
              <div className="form-group" key={key}>
                <label htmlFor={`user-${key}`}>{t(key)}</label>
                <input
                  id={`user-${key}`}
                  value={correct.address[key]}
                  onChange={(event) =>
                    setCorrect({ ...correct, address: { ...correct.address, [key]: event.target.value } })
                  }
                />
              </div>
            ))}
          </div>
          <div className="grid-row">
            <div className="form-group">
              <label htmlFor="user-building">{t("building")}</label>
              <input
                id="user-building"
                value={correct.address.building}
                onChange={(event) =>
                  setCorrect({ ...correct, address: { ...correct.address, building: event.target.value } })
                }
              />
            </div>
            <div className="form-group">
              <label htmlFor="user-street">{t("street")}</label>
              <input
                id="user-street"
                value={correct.address.street}
                onChange={(event) =>
                  setCorrect({ ...correct, address: { ...correct.address, street: event.target.value } })
                }
              />
            </div>
          </div>
          <p className="muted">{t("adminUserConstituencyHint")}</p>
          <div className="form-actions">
            <button className="btn-primary" type="submit" disabled={!canSaveCorrection || busy}>
              {t("adminSave")}
            </button>
          </div>
        </section>
      </form>

      <form
        className="admin-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSaveGroup) setPending("group");
        }}
      >
        <section className="form-section">
          <h2 className="section-title">{t("adminUserGroup")}</h2>
          <p className="muted">{t("adminUserGroupLead")}</p>
          <div className="grid-row">
            <div className="form-group">
              <label htmlFor="group-role">{t("adminUserGroupRole")}</label>
              <select
                id="group-role"
                value={form.role}
                onChange={(event) =>
                  setForm({ ...form, role: event.target.value as AdminGroupInput["role"] })
                }
              >
                {(
                  [
                    "general",
                    "reviewer",
                    "district_councilor",
                    "government_official",
                    "legislative_council",
                    "chief_executive",
                  ] as AccountGroupKey[]
                ).map((key) => (
                  <option key={key} value={key}>
                    {t(GROUP_LABEL[key])}
                  </option>
                ))}
              </select>
            </div>
            {form.role === "reviewer" ? (
              <div className="form-group">
                <label htmlFor="group-level">{t("adminUserLevel")}</label>
                <select
                  id="group-level"
                  value={form.level ?? ""}
                  onChange={(event) =>
                    setForm({ ...form, level: Number(event.target.value) as 1 | 2 | 3 })
                  }
                >
                  <option value="">{t("adminUserChoose")}</option>
                  <option value="1">{t("groupReviewer1")}</option>
                  <option value="2">{t("groupReviewer2")}</option>
                  <option value="3">{t("groupReviewer3")}</option>
                </select>
              </div>
            ) : null}
            {form.role === "district_councilor" ? (
              <div className="form-group">
                <label htmlFor="group-district">{t("district")}</label>
                <select
                  id="group-district"
                  value={form.districtCode ?? ""}
                  onChange={(event) => setForm({ ...form, districtCode: event.target.value })}
                >
                  <option value="">{t("adminUserChoose")}</option>
                  {DISTRICTS.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.zh}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>
          {form.role === "government_official" ? (
            <div className="grid-row">
              <div className="form-group">
                <label htmlFor="group-title-zh">{t("adminUserPostZh")}</label>
                <input
                  id="group-title-zh"
                  value={form.titleZh ?? ""}
                  onChange={(event) => setForm({ ...form, titleZh: event.target.value })}
                />
              </div>
              <div className="form-group">
                <label htmlFor="group-title-en">{t("adminUserPostEn")}</label>
                <input
                  id="group-title-en"
                  value={form.titleEn ?? ""}
                  onChange={(event) => setForm({ ...form, titleEn: event.target.value })}
                />
              </div>
            </div>
          ) : null}
          {groupNeedsTerm ? (
            <div className="grid-row">
              <div className="form-group">
                <label htmlFor="group-expiry">{t("adminUserExpiry")}</label>
                <input
                  id="group-expiry"
                  type="date"
                  value={form.expiresAt ?? ""}
                  onChange={(event) => setForm({ ...form, expiresAt: event.target.value })}
                />
              </div>
            </div>
          ) : null}
          <p className="muted">{t("adminUserGroupTermHint")}</p>
          <div className="form-actions">
            <button className="btn-primary" type="submit" disabled={!canSaveGroup || busy}>
              {t("adminUserApplyGroup")}
            </button>
          </div>
        </section>
      </form>

      {pending ? (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal">
            <h2>{t("adminConfirmTitle")}</h2>
            <p>{t("adminConfirmLead")}</p>
            <p className="modal-warn">
              {pending === "correct" ? t("adminUserConfirmCorrect") : t("adminUserConfirmGroup")}
            </p>
            <div className="modal-actions">
              <button className="btn-secondary" type="button" onClick={() => setPending(null)}>
                {t("cancel")}
              </button>
              <button
                className="btn-primary"
                type="button"
                disabled={busy}
                onClick={() => {
                  if (pending === "correct") void saveCorrection();
                  else void saveGroup();
                }}
              >
                {t("adminConfirmYes")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      <p className="muted">
        <button className="btn-secondary" type="button" onClick={() => navigate("/admin/users")}>
          {t("adminUsersBack")}
        </button>
      </p>
    </>
  );
}

export function AdminAccountsPage() {
  const { t } = useTranslation();
  const [items, setItems] = useState<AdminAccount[] | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [resetFor, setResetFor] = useState<AdminAccount | null>(null);
  const [resetPassword, setResetPassword] = useState("");

  async function load(): Promise<void> {
    const response = await fetch("/api/v1/admin/admins", { credentials: "include" });
    if (!response.ok) {
      setError(await messageOf(response));
      return;
    }
    const body = (await response.json()) as { items: AdminAccount[] };
    setItems(body.items);
  }

  useEffect(() => {
    void load();
  }, []);

  async function create(): Promise<void> {
    setBusy(true);
    setError("");
    const response = await fetch("/api/v1/admin/admins", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ confirm: true, accountName: name, password }),
    });
    setBusy(false);
    if (!response.ok) {
      setError(await messageOf(response));
      return;
    }
    setName("");
    setPassword("");
    setNotice(t("adminAccountCreatedNotice"));
    await load();
  }

  async function reset(): Promise<void> {
    if (!resetFor) return;
    setBusy(true);
    setError("");
    const response = await fetch(`/api/v1/admin/admins/${resetFor.id}/password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ confirm: true, password: resetPassword }),
    });
    setBusy(false);
    setResetFor(null);
    setResetPassword("");
    if (!response.ok) {
      setError(await messageOf(response));
      return;
    }
    setNotice(t("adminAccountReset"));
    await load();
  }

  return (
    <>
      <header className="page-head">
        <h1>{t("adminAccountsTitle")}</h1>
        <p>{t("adminAccountsLead")}</p>
      </header>
      {error ? <p className="form-error">{error}</p> : null}
      {notice ? <p className="form-notice">{notice}</p> : null}
      <p className="row-actions">
        <button className="btn-primary" type="button" onClick={() => setNewOpen((open) => !open)}>
          {newOpen ? t("cancel") : t("adminAccountNew")}
        </button>
      </p>

      <table className="audit-table">
        <thead>
          <tr>
            <th>{t("adminAccountName")}</th>
            <th>{t("adminAccountCreated")}</th>
            <th>{t("adminAccountLocked")}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {(items ?? []).map((item) => (
            <tr key={item.id}>
              <td>{item.accountName}</td>
              <td>{item.createdAt.slice(0, 10)}</td>
              <td>{item.lockedUntil ? item.lockedUntil.slice(0, 16).replace("T", " ") : "—"}</td>
              <td>
                <button className="btn-secondary" type="button" onClick={() => setResetFor(item)}>
                  {t("adminAccountResetAction")}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {newOpen ? (
      <form
        className="admin-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim().length >= 3 && password.length >= 8) void create();
        }}
      >
        <section className="form-section">
          <h2 className="section-title">{t("adminAccountNew")}</h2>
          <p className="muted">{t("adminAccountNewLead")}</p>
          <div className="grid-row">
            <div className="form-group">
              <label htmlFor="admin-name">{t("adminAccountName")}</label>
              <input
                id="admin-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="admin-password">{t("password")}</label>
              <input
                id="admin-password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
          </div>
          <p className="muted">{t("passwordRule")}</p>
          <div className="form-actions">
            <button className="btn-primary" type="submit" disabled={busy}>
              {t("adminAccountCreate")}
            </button>
          </div>
        </section>
      </form>
      ) : null}

      {resetFor ? (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal">
            <h2>{t("adminAccountResetTitle")}</h2>
            <p>
              {t("adminAccountResetLead")} {resetFor.accountName}
            </p>
            <div className="form-group">
              <label htmlFor="admin-reset-password">{t("password")}</label>
              <input
                id="admin-reset-password"
                type="password"
                value={resetPassword}
                onChange={(event) => setResetPassword(event.target.value)}
              />
            </div>
            <p className="muted">{t("passwordRule")}</p>
            <div className="modal-actions">
              <button className="btn-secondary" type="button" onClick={() => setResetFor(null)}>
                {t("cancel")}
              </button>
              <button
                className="btn-primary"
                type="button"
                disabled={busy || resetPassword.length < 8}
                onClick={() => void reset()}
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
