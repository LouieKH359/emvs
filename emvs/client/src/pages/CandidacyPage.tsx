import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useParams } from "react-router-dom";
import { reasonByCode, type CandidacyRound, type CandidacyView } from "@emvs/shared";
import { formatWhen, pick } from "../text";
import "./candidacy.css";

const STATUS_LABEL: Record<CandidacyRound["status"], string> = {
  pending: "candidacyStatusPending",
  returned: "candidacyStatusReturned",
  rejected: "candidacyStatusRejected",
  approved: "candidacyStatusApproved",
  withdrawn: "candidacyStatusWithdrawn",
};

export function CandidacyPage() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const [view, setView] = useState<CandidacyView | null>(null);
  const [manifestoZh, setManifestoZh] = useState("");
  const [manifestoEn, setManifestoEn] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load(): Promise<void> {
    const response = await fetch(`/api/v1/polls/${id}/candidacy`);
    if (response.status === 401) {
      window.location.assign("/sign-in");
      return;
    }
    if (response.status === 403) {
      const refusal = (await response.json().catch(() => ({}))) as { code?: string };
      if (refusal.code === "profile_incomplete") {
        window.location.assign("/iam-smart/profile");
        return;
      }
    }
    const body = (await response.json()) as CandidacyView;
    if (body.blockCode === "profile_incomplete") {
      window.location.assign("/iam-smart/profile");
      return;
    }
    setView(body);
    setManifestoZh(body.latest?.manifestoZh ?? "");
    setManifestoEn(body.latest?.manifestoEn ?? "");
    setContactPhone(body.latest?.contactPhone ?? "");
    setContactEmail(body.latest?.contactEmail ?? "");
  }

  useEffect(() => {
    void load();
  }, [id]);

  async function submit(): Promise<void> {
    setBusy(true);
    setError(null);
    let response: Response;
    if (photo) {
      const form = new FormData();
      form.append("manifestoZh", manifestoZh);
      form.append("manifestoEn", manifestoEn);
      form.append("contactPhone", contactPhone);
      form.append("contactEmail", contactEmail);
      form.append("confirm", "true");
      form.append("photo", photo);
      response = await fetch(`/api/v1/polls/${id}/candidacy`, { method: "POST", body: form });
    } else {
      response = await fetch(`/api/v1/polls/${id}/candidacy`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ manifestoZh, manifestoEn, contactPhone, contactEmail, confirm: true }),
      });
    }
    setBusy(false);
    setConfirming(false);
    if (!response.ok) {
      const body = (await response.json()) as { messageZh?: string; messageEn?: string };
      setError(pick(i18n.language, body.messageZh ?? "", body.messageEn ?? ""));
      return;
    }
    await load();
  }

  async function withdraw(): Promise<void> {
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/v1/polls/${id}/candidacy/withdraw`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirm: true }),
    });
    setBusy(false);
    setWithdrawing(false);
    if (!response.ok) {
      const body = (await response.json()) as { messageZh?: string; messageEn?: string };
      setError(pick(i18n.language, body.messageZh ?? "", body.messageEn ?? ""));
      return;
    }
    await load();
  }

  if (!view) return <p>{t("candidacyLoading")}</p>;

  const reasonText = (code: string): string => {
    const reason = reasonByCode(code);
    return reason ? pick(i18n.language, reason.zh, reason.en) : code;
  };

  const title = pick(i18n.language, view.titleZh, view.titleEn);
  const latest = view.latest;
  const canWrite = view.canApply;

  return (
    <article className="card candidacy-card">
      <p className="page-back">
        <Link to={`/polls/${view.pollId}`}>{t("ballotBackToPoll")}</Link>
      </p>
      <h1>{t("candidacyTitle")}</h1>
      <p className="meta">{title}</p>
      <p className="meta">
        {t("candidacy")}: {formatWhen(i18n.language, view.opensAt)} –{" "}
        {formatWhen(i18n.language, view.closesAt)}
      </p>

      {latest ? (
        <p className="candidacy-status">
          {t(STATUS_LABEL[latest.status])} · {formatWhen(i18n.language, latest.submittedAt)}
          {latest.reasons.length > 0 ? (
            <span className="candidacy-reasons">
              {latest.reasons.map((code) => (
                <span key={code}>{reasonText(code)}</span>
              ))}
            </span>
          ) : null}
          {latest.note ? <span className="candidacy-note">{latest.note}</span> : null}
        </p>
      ) : null}

      {view.blockCode && view.latest?.status !== "pending" && view.latest?.status !== "approved" ? (
        <p className="form-note">{t(`candidacyBlock.${view.blockCode}`)}</p>
      ) : null}

      {view.latest?.status === "approved" && !view.votingStarted ? (
        <div className="candidacy-actions">
          {withdrawing ? (
            <>
              <p className="form-note">{t("candidacyWithdrawConfirm")}</p>
              <button className="btn-secondary" type="button" disabled={busy} onClick={() => void withdraw()}>
                {t("candidacyWithdrawYes")}
              </button>
              <button className="btn-quiet" type="button" onClick={() => setWithdrawing(false)}>
                {t("cancel")}
              </button>
            </>
          ) : (
            <button className="btn-secondary" type="button" onClick={() => setWithdrawing(true)}>
              {t("candidacyWithdraw")}
            </button>
          )}
        </div>
      ) : null}

      {canWrite ? (
        <form
          className="candidacy-form"
          onSubmit={(event) => {
            event.preventDefault();
            setConfirming(true);
          }}
        >
          <label>
            {t("candidacyManifestoZh")}
            <textarea
              rows={8}
              maxLength={2000}
              value={manifestoZh}
              onChange={(event) => setManifestoZh(event.target.value)}
              placeholder={t("candidacyManifestoZhHint")}
            />
          </label>
          <label>
            {t("candidacyManifestoEn")}
            <textarea
              rows={8}
              maxLength={8000}
              value={manifestoEn}
              onChange={(event) => setManifestoEn(event.target.value)}
              placeholder={t("candidacyManifestoEnHint")}
            />
          </label>
          <label htmlFor="candidacy-contact-phone">
            {t("candidacyContactPhone")}
            <input
              id="candidacy-contact-phone"
              type="tel"
              maxLength={32}
              value={contactPhone}
              onChange={(event) => setContactPhone(event.target.value)}
            />
          </label>
          <label htmlFor="candidacy-contact-email">
            {t("candidacyContactEmail")}
            <input
              id="candidacy-contact-email"
              type="email"
              maxLength={200}
              value={contactEmail}
              onChange={(event) => setContactEmail(event.target.value)}
            />
          </label>
          {view.requiresPhoto ? (
            <label htmlFor="candidacy-photo">
              {t("candidacyPhoto")}
              <input
                id="candidacy-photo"
                type="file"
                accept="image/jpeg,image/png"
                onChange={(event) => setPhoto(event.target.files?.[0] ?? null)}
              />
              <span className="form-note">{t("candidacyPhotoHint")}</span>
            </label>
          ) : null}
          {error ? <p className="form-error">{error}</p> : null}
          <p className="form-note">{t("candidacySubmitNote")}</p>
          <button
            className="btn-primary"
            type="submit"
            disabled={
              busy || !manifestoZh.trim() || !manifestoEn.trim() || (view.requiresPhoto && !photo)
            }
          >
            {t("candidacySubmit")}
          </button>
        </form>
      ) : null}

      {view.rounds.length > 1 ? (
        <section className="candidacy-history">
          <h2>{t("candidacyHistory")}</h2>
          <ul>
            {view.rounds.map((round) => (
              <li key={round.id}>
                {t("candidacyRound", { round: round.round })} · {t(STATUS_LABEL[round.status])} ·{" "}
                {formatWhen(i18n.language, round.submittedAt)}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {confirming ? (
        <div className="modal-backdrop" role="presentation">
          <div className="modal" role="dialog" aria-modal="true">
            <h2>{t("candidacyConfirmTitle")}</h2>
            <p>{t("candidacyConfirmLead")}</p>
            <p className="modal-warn">{t("candidacyConfirmWarn")}</p>
            <div className="modal-actions">
              <button className="btn-quiet" type="button" onClick={() => setConfirming(false)}>
                {t("cancel")}
              </button>
              <button className="btn-primary" type="button" disabled={busy} onClick={() => void submit()}>
                {t("candidacyConfirmYes")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </article>
  );
}
