import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router-dom";
import type {
  AdminNoticeDetail,
  AdminNoticeSummary,
  ApiErrorBody,
  NoticeDraft,
} from "@emvs/shared";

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

export function AdminNoticeListPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.language.startsWith("en") ? "en" : "zh-Hant";
  const navigate = useNavigate();
  const [items, setItems] = useState<AdminNoticeSummary[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    void fetch("/api/v1/admin/notices", { credentials: "include" }).then(async (response) => {
      if (response.status === 401 || response.status === 403) {
        setError(t("adminOnly"));
        return;
      }
      if (!response.ok) {
        setError(await messageOf(response));
        return;
      }
      const body = (await response.json()) as { items: AdminNoticeSummary[] };
      setItems(body.items);
    });
  }, [t]);

  return (
    <>
      <header className="page-head">
        <h1>{t("adminNoticesTitle")}</h1>
        <p>{t("adminNoticesLead")}</p>
      </header>
      <p className="row-actions">
        <button className="btn-primary" type="button" onClick={() => navigate("/admin/notices/new")}>
          {t("adminNoticeNew")}
        </button>
      </p>
      {error ? <p className="form-error">{error}</p> : null}
      {items === null && !error ? <p className="muted">{t("loading")}</p> : null}
      {items && items.length === 0 ? <p className="muted">{t("adminNoticeEmpty")}</p> : null}
      {items && items.length > 0 ? (
        <div className="grid-list">
          {items.map((item) => (
            <article key={item.id} className="item-card admin-card">
              <div className="item-main">
                <span className={`badge badge-${item.status}`}>
                  {t(`noticeStatus.${item.status}`)}
                </span>
                <h2>{language === "en" ? item.titleEn : item.titleZh}</h2>
                <p className="muted">
                  {t("adminNoticePublishedAt")} {when(item.publishedAt)}
                </p>
              </div>
              <div className="item-actions">
                <Link className="btn-secondary" to={`/admin/notices/${item.id}`}>
                  {t("adminNoticeOpen")}
                </Link>
              </div>
            </article>
          ))}
        </div>
      ) : null}
    </>
  );
}

type Pending = { kind: "save" } | { kind: "status"; published: boolean };

export function AdminNoticeEditPage() {
  const { t } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const isNew = id === "new";
  const [detail, setDetail] = useState<AdminNoticeDetail | null>(null);
  const [draft, setDraft] = useState({ titleZh: "", titleEn: "", bodyZh: "", bodyEn: "" });
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);

  const load = useCallback(async () => {
    if (isNew) return;
    const response = await fetch(`/api/v1/admin/notices/${id}`, { credentials: "include" });
    if (!response.ok) {
      setError(await messageOf(response));
      return;
    }
    const body = (await response.json()) as AdminNoticeDetail;
    setDetail(body);
    setDraft({
      titleZh: body.titleZh,
      titleEn: body.titleEn,
      bodyZh: body.bodyZh,
      bodyEn: body.bodyEn,
    });
  }, [id, isNew]);

  useEffect(() => {
    void load();
  }, [load]);

  const locked = detail?.status === "published";

  async function save(): Promise<void> {
    setBusy(true);
    setError("");
    const payload: NoticeDraft = {
      confirm: true,
      titleZh: draft.titleZh.trim(),
      titleEn: draft.titleEn.trim(),
      bodyZh: draft.bodyZh.trim(),
      bodyEn: draft.bodyEn.trim(),
    };
    const response = await fetch(isNew ? "/api/v1/admin/notices" : `/api/v1/admin/notices/${id}`, {
      method: isNew ? "POST" : "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify(payload),
    });
    setBusy(false);
    setPending(null);
    if (!response.ok) {
      setError(await messageOf(response));
      return;
    }
    setNotice(t("adminSaved"));
    if (isNew) {
      const saved = (await response.json()) as { id: string };
      navigate(`/admin/notices/${saved.id}`);
      return;
    }
    await load();
  }

  async function changeStatus(published: boolean): Promise<void> {
    setBusy(true);
    setError("");
    const response = await fetch(`/api/v1/admin/notices/${id}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ confirm: true, status: published ? "published" : "withdrawn" }),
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

  const canSave =
    !locked &&
    draft.titleZh.trim().length > 0 &&
    draft.titleEn.trim().length > 0 &&
    draft.bodyZh.trim().length > 0 &&
    draft.bodyEn.trim().length > 0;

  return (
    <>
      <p className="page-back">
        <Link to="/admin/notices">{t("adminBack")}</Link>
      </p>
      <header className="page-head">
        <h1>{isNew ? t("adminNoticeNew") : t("adminNoticeEdit")}</h1>
        {detail ? (
          <p>
            <span className={`badge badge-${detail.status}`}>
              {t(`noticeStatus.${detail.status}`)}
            </span>{" "}
            {t("adminNoticePublishedAt")} {when(detail.publishedAt)}
          </p>
        ) : null}
      </header>
      {error ? <p className="form-error">{error}</p> : null}
      {notice ? <p className="form-notice">{notice}</p> : null}
      {locked ? <p className="form-notice">{t("adminNoticeLocked")}</p> : null}

      <form
        className="admin-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSave) setPending({ kind: "save" });
        }}
      >
        <section className="form-section">
          <div className="grid-row">
            <div className="form-group">
              <label htmlFor="notice-title-zh">{t("titleZh")}</label>
              <input
                id="notice-title-zh"
                value={draft.titleZh}
                disabled={locked}
                onChange={(event) => setDraft({ ...draft, titleZh: event.target.value })}
              />
            </div>
            <div className="form-group">
              <label htmlFor="notice-title-en">{t("titleEn")}</label>
              <input
                id="notice-title-en"
                value={draft.titleEn}
                disabled={locked}
                onChange={(event) => setDraft({ ...draft, titleEn: event.target.value })}
              />
            </div>
          </div>
          <div className="full-width">
            <div className="form-group">
              <label htmlFor="notice-body-zh">{t("bodyZh")}</label>
              <textarea
                id="notice-body-zh"
                rows={6}
                value={draft.bodyZh}
                disabled={locked}
                onChange={(event) => setDraft({ ...draft, bodyZh: event.target.value })}
              />
            </div>
          </div>
          <div className="full-width">
            <div className="form-group">
              <label htmlFor="notice-body-en">{t("bodyEn")}</label>
              <textarea
                id="notice-body-en"
                rows={6}
                value={draft.bodyEn}
                disabled={locked}
                onChange={(event) => setDraft({ ...draft, bodyEn: event.target.value })}
              />
            </div>
          </div>
        </section>

        {!locked ? (
          <div className="form-actions">
            <button className="btn-primary" type="submit" disabled={!canSave || busy}>
              {t("adminSave")}
            </button>
          </div>
        ) : null}
      </form>

      {detail && !isNew ? (
        <section className="admin-status">
          <h2 className="section-title">{t("adminNoticeStatusTitle")}</h2>
          <p className="muted">{t("adminNoticeStatusLead")}</p>
          <div className="row-actions">
            {detail.status !== "published" ? (
              <button
                className="btn-primary"
                type="button"
                disabled={busy}
                onClick={() => setPending({ kind: "status", published: true })}
              >
                {t("adminNoticePublish")}
              </button>
            ) : (
              <button
                className="btn-secondary"
                type="button"
                disabled={busy}
                onClick={() => setPending({ kind: "status", published: false })}
              >
                {t("adminNoticeWithdraw")}
              </button>
            )}
          </div>
        </section>
      ) : null}

      {pending ? (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal">
            <h2>{t("adminConfirmTitle")}</h2>
            <p>{t("adminConfirmLead")}</p>
            <p className="modal-warn">
              {pending.kind === "save"
                ? t("adminConfirmSave")
                : pending.published
                  ? t("adminNoticePublish")
                  : t("adminNoticeWithdraw")}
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
                  if (pending.kind === "save") void save();
                  else void changeStatus(pending.published);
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
