import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import type { ApiErrorBody, BallotOption, BallotPaper, BallotReceipt, MyChoice } from "@emvs/shared";
import { formatWhen, pick } from "../text";

function errorLine(language: string, body: ApiErrorBody): string {
  return pick(language, body.messageZh, body.messageEn);
}

function clockOf(seconds: number): string {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

function optionName(language: string, option: BallotOption): string {
  return pick(language, option.nameZh ?? option.nameEn, option.nameEn);
}

function ChosenList({ language, options }: { language: string; options: BallotOption[] }) {
  return (
    <ul className="chosen-list">
      {options.map((option) => (
        <li key={option.id}>
          <span className="ballot-no" aria-hidden="true">{option.number}</span>
          <span>{optionName(language, option)}</span>
        </li>
      ))}
    </ul>
  );
}

export function BallotPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const [params] = useSearchParams();
  /** The human check hands the ballot page a single-use ticket; without it the page is closed. */
  const ticket = params.get("ticket") ?? "";
  const [paper, setPaper] = useState<BallotPaper | null>(null);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [asking, setAsking] = useState(false);
  const [abandoning, setAbandoning] = useState(false);
  const [sending, setSending] = useState(false);
  const [receipt, setReceipt] = useState<BallotReceipt | null>(null);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);
  const reportedTimeout = useRef(false);

  useEffect(() => {
    if (!ticket) return;
    void fetch(`/api/v1/polls/${id}/ballot`, { credentials: "include" }).then(async (response) => {
      if (response.status === 401) {
        navigate("/sign-in");
        return;
      }
      const body = (await response.json()) as BallotPaper | ApiErrorBody;
      if (!response.ok) {
        setError(errorLine(language, body as ApiErrorBody));
        return;
      }
      const loaded = body as BallotPaper;
      setPaper(loaded);
      // FR-19：時限從第一次打開選票頁起算，刷新沿用伺服器記下的時間。
      if (loaded.votedAt) {
        setSecondsLeft(loaded.pageLimitMinutes * 60);
        return;
      }
      void fetch(`/api/v1/polls/${id}/page-open`, {
        method: "POST",
        credentials: "include",
      }).then(async (opened) => {
        const timing = opened.ok ? ((await opened.json()) as { remainingSeconds?: number }) : null;
        setSecondsLeft(timing?.remainingSeconds ?? loaded.pageLimitMinutes * 60);
      });
    });
  }, [id, navigate, language, ticket]);

  useEffect(() => {
    if (secondsLeft === null || secondsLeft <= 0 || receipt || paper?.votedAt) return;
    const timer = window.setTimeout(() => setSecondsLeft(secondsLeft - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [secondsLeft, receipt, paper?.votedAt]);

  // FR-19：逾時要如實告訴伺服器，第二次逾時之後這一場就不能再進。
  useEffect(() => {
    if (secondsLeft !== 0 || reportedTimeout.current || !ticket) return;
    reportedTimeout.current = true;
    void fetch(`/api/v1/polls/${id}/page-timeout`, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({}),
    });
  }, [secondsLeft, id, ticket]);

  function toggle(optionId: string): void {
    if (!paper) return;
    setPicked((current) => {
      if (current.includes(optionId)) return current.filter((item) => item !== optionId);
      if (paper.maxChoices === 1) return [optionId];
      if (current.length >= paper.maxChoices) return current;
      return [...current, optionId];
    });
  }

  async function submit(): Promise<void> {
    setSending(true);
    const response = await fetch(`/api/v1/polls/${id}/ballots`, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ optionIds: picked, ticket }),
    });
    const body = (await response.json()) as BallotReceipt | ApiErrorBody;
    setSending(false);
    setAsking(false);
    if (!response.ok) {
      const failure = body as ApiErrorBody;
      // A spent or missing ticket sends the voter back through the check.
      if (failure.code === "human_check_required") {
        navigate(`/polls/${id}/verify`, { replace: true });
        return;
      }
      setError(errorLine(language, failure));
      return;
    }
    setReceipt(body as BallotReceipt);
  }

  if (!ticket) return <Navigate to={`/polls/${id}/verify`} replace />;

  if (error) {
    return (
      <article className="card">
        <h1>{t("ballotTitle")}</h1>
        <p className="form-error">{error}</p>
        <p className="meta">
          <Link className="more" to={`/polls/${id}`}>{t("ballotBackToPoll")}</Link>
        </p>
      </article>
    );
  }

  if (!paper) return null;

  if (receipt) {
    return (
      <article className="card ballot-receipt">
        <p className="receipt-mark" aria-hidden="true">✓</p>
        <h1>{t("ballotDone")}</h1>
        <p>{t("ballotDoneLead")}</p>
        <p className="meta">{t("myChoiceAt")}: {formatWhen(language, receipt.submittedAt)}</p>
        <ChosenList language={language} options={receipt.options} />
        <p className="meta">{t("ballotReceipt")}: {receipt.receipt}</p>
        <p className="meta">
          <Link className="more" to={`/polls/${id}`}>{t("ballotBackToPoll")}</Link>
        </p>
      </article>
    );
  }

  if (paper.votedAt) {
    return (
      <article className="card">
        <h1>{t("ballotTitle")}</h1>
        <p>{t("ballotAlready")}</p>
        <p className="meta">{t("ballotAlreadyLead")}</p>
        <p className="meta">
          <Link className="more" to={`/polls/${id}/my-choice`}>{t("ballotViewChoice")}</Link>
        </p>
      </article>
    );
  }

  const expired = secondsLeft !== null && secondsLeft <= 0;
  const mustFill = paper.mustFill;
  // FR-68：必須選滿與允許空白票可以同時成立。此時選民仍可明確放棄其餘
  // 未選的項目，交出一張少於上限的選票；沒有按就不要放行。
  const canAbandonRest = mustFill && paper.allowBlank && picked.length >= 1 && picked.length < paper.maxChoices;
  const canSubmit = mustFill
    ? picked.length === paper.maxChoices
    : picked.length >= 1 || paper.allowBlank;
  const hint = !canSubmit
    ? mustFill
      ? canAbandonRest
        ? t("ballotAbandonHint", { left: paper.maxChoices - picked.length })
        : t("ballotNeedAll", { total: paper.maxChoices })
      : t("ballotNeedOne")
    : "";
  const chosenOptions = paper.options.filter((option) => picked.includes(option.id));
  const headLine = paper.allowBlank && !mustFill
    ? t("ballotHeadBlank", { total: paper.maxChoices })
    : t("ballotHead", { total: paper.maxChoices });

  return (
    <article className="card ballot-card">
      <header className="ballot-head">
        <div>
          <h1>{pick(language, paper.titleZh, paper.titleEn)}</h1>
          <p className="meta">{headLine}</p>
        </div>
        {secondsLeft !== null ? (
          <span className={expired ? "ballot-timer is-over" : "ballot-timer"} role="status">
            {expired ? t("ballotExpiredShort") : t("ballotTimeLeft", { time: clockOf(secondsLeft) })}
          </span>
        ) : null}
      </header>

      {expired ? (
        <p className="form-error">{t("ballotExpired")}</p>
      ) : (
        <p>{pick(language, paper.descriptionZh, paper.descriptionEn)}</p>
      )}

      <ul className="ballot-list">
        {paper.options.map((option) => {
          const chosen = picked.includes(option.id);
          return (
            <li key={option.id}>
              <button
                type="button"
                className={chosen ? "ballot-row is-chosen" : "ballot-row"}
                aria-pressed={chosen}
                disabled={expired}
                onClick={() => toggle(option.id)}
              >
                <span className="ballot-box" aria-hidden="true">{chosen ? "✓" : ""}</span>
                <span className="ballot-no" aria-hidden="true">{option.number}</span>
                <span className="ballot-person">
                  <strong>{optionName(language, option)}</strong>
                  <span className="ballot-summary">{pick(language, option.summaryZh, option.summaryEn)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="ballot-bar">
        <span className="ballot-count">{t("ballotCount", { picked: picked.length, total: paper.maxChoices })}</span>
        <span className="ballot-hint">{hint}</span>
        {canAbandonRest ? (
          <button
            type="button"
            className="btn-secondary"
            disabled={expired}
            onClick={() => {
              setAbandoning(true);
              setAsking(true);
            }}
          >
            {t("ballotAbandonRest")}
          </button>
        ) : null}
        <button
          type="button"
          className="btn-primary"
          disabled={!canSubmit || expired}
          onClick={() => {
            setAbandoning(false);
            setAsking(true);
          }}
        >
          {t("ballotConfirm")}
        </button>
      </div>

      {asking ? (
        <div className="modal-backdrop">
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="ballot-confirm-title">
            <h2 id="ballot-confirm-title">{t("ballotConfirmTitle")}</h2>
            {chosenOptions.length > 0 ? (
              <>
                <p>{t("ballotConfirmLead")}</p>
                <ChosenList language={language} options={chosenOptions} />
                {picked.length < paper.maxChoices ? (
                  <p className="meta">{t("ballotGiveUpLine")}</p>
                ) : null}
              </>
            ) : (
              <p>{t("ballotBlankLine")}</p>
            )}
            <p className="modal-warn">{t("ballotConfirmWarn")}</p>
            <div className="modal-actions">
              <button type="button" className="btn-secondary" onClick={() => setAsking(false)}>
                {t("ballotBack")}
              </button>
              <button type="button" className="btn-primary" disabled={sending} onClick={() => void submit()}>
                {abandoning ? t("ballotAbandonRest") : t("ballotSubmit")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </article>
  );
}

export function MyChoicePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const language = i18n.language;
  const [last4, setLast4] = useState("");
  const [error, setError] = useState("");
  const [choice, setChoice] = useState<MyChoice | null>(null);
  const [sending, setSending] = useState(false);

  async function read(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setSending(true);
    setError("");
    const response = await fetch(`/api/v1/polls/${id}/my-choice`, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ last4 }),
    });
    const body = (await response.json()) as MyChoice | ApiErrorBody;
    setSending(false);
    if (response.status === 401) {
      navigate("/sign-in");
      return;
    }
    if (!response.ok) {
      setError(errorLine(language, body as ApiErrorBody));
      return;
    }
    setChoice(body as MyChoice);
  }

  return (
    <article className="card">
      <p className="page-back">
        <Link to={`/polls/${id}`}>{t("ballotBackToPoll")}</Link>
      </p>
      <h1>{t("myChoice")}</h1>
      {choice ? (
        <>
          <p className="meta">{t("myChoiceAt")}: {formatWhen(language, choice.submittedAt)}</p>
          {choice.options.length > 0 ? (
            <ChosenList language={language} options={choice.options} />
          ) : (
            <p>{t("ballotBlankLine")}</p>
          )}
          <p className="meta">
            <Link className="more" to={`/polls/${id}`}>{t("ballotBackToPoll")}</Link>
          </p>
        </>
      ) : (
        <form className="choice-form" onSubmit={(event) => void read(event)}>
          <p>{t("myChoiceLead")}</p>
          <div className="form-group">
            <label htmlFor="last4">{t("myChoiceLast4")}</label>
            <input
              id="last4"
              className="last4-input"
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              value={last4}
              onChange={(event) => setLast4(event.target.value.replace(/\D/g, ""))}
            />
          </div>
          {error ? <p className="form-error choice-form-error">{error}</p> : null}
          <div className="choice-form-actions">
            <button className="btn-primary" type="submit" disabled={sending || last4.length !== 4}>
              {t("myChoiceSubmit")}
            </button>
          </div>
        </form>
      )}
    </article>
  );
}
