import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router-dom";

/** How long the check spins before it reports the result. */
const CHECK_MS = 1100;

/** `idle` is the untouched checkbox, `checking` is the spinner, `ready` is verified. */
type Stage = "idle" | "checking" | "ready";

type ChallengeBody = { challengeId?: string };
type TicketBody = { ticket?: string; expiresAt?: string };

export function HumanCheckPage() {
  const { id } = useParams();
  const pollId = id ?? "";
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const [stage, setStage] = useState<Stage>("idle");
  const [challengeId, setChallengeId] = useState("");
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [alreadyVoted, setAlreadyVoted] = useState(false);
  const [blocked, setBlocked] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  /** FR-19／FR-68：已經投過的人不必再做一次人機驗證，先看自己投過沒有。 */
  useEffect(() => {
    let live = true;
    async function look(): Promise<void> {
      try {
        const response = await fetch(`/api/v1/polls/${pollId}/ballot`, {
          headers: { Accept: "application/json" },
        });
        if (response.status === 403) {
          const body = (await response.json().catch(() => ({}))) as {
            code?: string;
            messageZh?: string;
            messageEn?: string;
          };
          if (live && body.code === "profile_incomplete") {
            navigate("/iam-smart/profile");
            return;
          }
          // 資格不符的人不該先做一次人機驗證；直接把原因寫在這一頁。
          if (live && body.code) {
            setBlocked(i18n.language === "en" ? (body.messageEn ?? t("ballotBlocked")) : (body.messageZh ?? t("ballotBlocked")));
          }
          return;
        }
        if (!response.ok) return;
        const body = (await response.json()) as { votedAt?: string | null };
        if (live && body.votedAt) setAlreadyVoted(true);
      } catch {
        // 未登入或这一场还没开放时照常显示验证，由后面的页面说明原因。
      }
    }
    void look();
    return () => {
      live = false;
    };
  }, [pollId]);

  /** A challenge is fetched once on arrival and again only when the old one is spent. */
  const requestChallenge = useCallback(async (): Promise<string> => {
    try {
      const response = await fetch("/api/v1/human-check/challenges", { method: "POST" });
      if (!response.ok) return "";
      const body = (await response.json()) as ChallengeBody;
      const value = body.challengeId ?? "";
      if (value) setChallengeId(value);
      return value;
    } catch {
      return "";
    }
  }, []);

  useEffect(() => {
    if (!blocked) void requestChallenge();
  }, [requestChallenge, blocked]);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  function tick(): void {
    if (stage !== "idle" || busy) return;
    setFailed(false);
    setStage("checking");
    timer.current = window.setTimeout(() => setStage("ready"), CHECK_MS);
  }

  async function handInChallenge(challenge: string): Promise<string> {
    try {
      const response = await fetch(
        `/api/v1/human-check/challenges/${encodeURIComponent(challenge)}/pass`,
        { method: "POST" },
      );
      if (!response.ok) return "";
      const body = (await response.json()) as TicketBody;
      return body.ticket ?? "";
    } catch {
      return "";
    }
  }

  /** One ticket, one ballot: the ticket travels in the query string to the ballot page. */
  async function continueToBallot(): Promise<void> {
    if (busy) return;
    setBusy(true);
    setFailed(false);
    const challenge = challengeId || (await requestChallenge());
    const ticket = challenge ? await handInChallenge(challenge) : "";
    setBusy(false);
    if (!ticket) {
      // The challenge is spent on the server side too; the next press asks for a new one.
      setChallengeId("");
      setFailed(true);
      return;
    }
    navigate(`/polls/${pollId}/vote?ticket=${encodeURIComponent(ticket)}`);
  }

  const checked = stage !== "idle";

  if (blocked) {
    return (
      <article className="card humancheck-card">
        <p className="page-back">
          <Link to={`/polls/${pollId}`}>{t("ballotBackToPoll")}</Link>
        </p>
        <h1>{t("humanCheckBlockedTitle")}</h1>
        <p className="form-error">{blocked}</p>
      </article>
    );
  }

  if (alreadyVoted) {
    return (
      <article className="card humancheck-card">
        <p className="page-back">
          <Link to={`/polls/${pollId}`}>{t("ballotBackToPoll")}</Link>
        </p>
        <h1>{t("ballotAlready")}</h1>
        <p className="muted">{t("ballotAlreadyLead")}</p>
        <p>
          <Link className="btn-primary" to={`/polls/${pollId}/choice`}>
            {t("ballotMyChoice")}
          </Link>
        </p>
      </article>
    );
  }

  return (
    <article className="card humancheck-card">
      <p className="page-back">
        <Link to={`/polls/${pollId}`}>{t("ballotBackToPoll")}</Link>
      </p>
      <h1>{t("humanCheckTitle")}</h1>
      <p className="muted">{t("humanCheckLead")}</p>

      <div className="captcha-widget">
        <label className="captcha-row">
          <input
            className="captcha-box"
            type="checkbox"
            checked={checked}
            disabled={stage !== "idle"}
            onChange={tick}
          />
          <span className="captcha-label" aria-live="polite">
            {stage === "idle" ? t("humanCheckNotRobot") : null}
            {stage === "checking" ? (
              <>
                <span className="captcha-spinner" aria-hidden="true" />
                {t("humanCheckChecking")}
              </>
            ) : null}
            {stage === "ready" ? (
              <>
                <span className="captcha-tick" aria-hidden="true">
                  ✓
                </span>
                {t("humanCheckVerified")}
              </>
            ) : null}
          </span>
          <span className="captcha-shield" aria-hidden="true">
            ✓
          </span>
        </label>
      </div>

      {failed ? <p className="form-error">{t("humanCheckFailed")}</p> : null}

      {stage === "ready" ? (
        <div className="humancheck-actions">
          <button
            className="btn-primary"
            type="button"
            disabled={busy}
            onClick={() => void continueToBallot()}
          >
            {busy ? t("loading") : t("humanCheckContinue")}
          </button>
        </div>
      ) : null}
    </article>
  );
}
