import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import type { ApiErrorBody } from "@emvs/shared";
import { HkidFields, readHkid } from "./HkidFields";
import { applyStoredSignInFill } from "../console/fillSignIn";
import { publishCode } from "../console/shownCodes";

type Channel = { channel: "phone" | "email"; hint: string };

async function readError(response: Response): Promise<{ code: string; message: string; lockedUntil?: string }> {
  const body = (await response.json()) as ApiErrorBody & { lockedUntil?: string };
  return {
    code: body.code,
    message: document.documentElement.lang === "en" ? body.messageEn : body.messageZh,
    lockedUntil: body.lockedUntil,
  };
}

function hkDateTime(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(iso));
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${read("year")}-${read("month")}-${read("day")} ${read("hour")}:${read("minute")}`;
}

export function SignInPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [locked, setLocked] = useState(false);
  const [lockedUntil, setLockedUntil] = useState<string | null>(null);
  const [lockNotice, setLockNotice] = useState("");
  const isLocked = locked || lockedUntil !== null;

  useEffect(() => {
    applyStoredSignInFill();
    void fetch("/api/v1/session", { credentials: "include" })
      .then((response) => response.json())
      .then((body: { account: { kind: string } | null }) => {
        if (body.account?.kind === "admin") navigate("/");
        else if (body.account) navigate("/ballots");
      });
  }, [navigate]);

  useEffect(() => {
    if (!lockedUntil) return;
    const remaining = new Date(lockedUntil).getTime() - Date.now();
    const unlock = (): void => {
      setLockedUntil(null);
      setLocked(false);
      setError("");
      setLockNotice("");
    };
    if (remaining <= 0) {
      unlock();
      return;
    }
    // 停用時限一到就恢復表單，不必重新載入。
    const timer = window.setTimeout(unlock, remaining + 1000);
    return () => window.clearTimeout(timer);
  }, [lockedUntil]);

  async function checkLock(hkid: string): Promise<void> {
    const response = await fetch("/api/v1/password-sessions/lock", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hkid }),
    });
    if (!response.ok) return;
    const body = (await response.json()) as { locked: boolean; until: string | null };
    if (body.locked && body.until) {
      setLockedUntil(body.until);
      setLockNotice(t("passwordLockedUntil", { time: hkDateTime(body.until) }));
      return;
    }
    setLockedUntil(null);
    setLocked(false);
    setLockNotice("");
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const response = await fetch("/api/v1/password-sessions", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hkid: readHkid(data), password: String(data.get("password") ?? "") }),
    });
    if (!response.ok) {
      const body = await readError(response);
      setLocked(body.code === "password_locked");
      if (body.lockedUntil) {
        setLockedUntil(body.lockedUntil);
        setLockNotice(t("passwordLockedUntil", { time: hkDateTime(body.lockedUntil) }));
      }
      setError(body.message);
      return;
    }
    const body = (await response.json()) as { status: string };
    navigate(body.status === "verify" ? "/sign-in/verify" : "/ballots");
  }

  return (
    <article className="card login-card">
      <h1>{t("signInTitle")}</h1>
      {isLocked ? <p className="notice-box">{lockedUntil ? lockNotice : error}</p> : null}
      {!isLocked && error ? <p className="form-error">{error}</p> : null}
      <form className="login-form" onSubmit={(event) => void onSubmit(event)}>
        <HkidFields onComplete={(hkid) => void checkLock(hkid)} />
        <label>
          {t("password")}
          <input name="password" type="password" autoComplete="current-password" disabled={isLocked} />
        </label>
        <p className="links-row">
          <Link to="/reset-password">{t("forgotPassword")}</Link>
        </p>
        <button className="btn-primary" type="submit" disabled={isLocked}>
          {t("signIn")}
        </button>
      </form>
      <div className="entry-boxes">
        <Link className="entry-box" to="/iam-smart">{t("iamTitle")}</Link>
        <Link className="entry-box" to="/register">{t("registerNav")}</Link>
      </div>
    </article>
  );
}

export function VerifySignInPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [channels, setChannels] = useState<Channel[]>([]);
  const [channel, setChannel] = useState<"phone" | "email">("phone");
  const [error, setError] = useState("");

  useEffect(() => {
    void fetch("/api/v1/password-sessions/pending", { credentials: "include" })
      .then((response) => response.json())
      .then((body: { channels: Channel[] }) => {
        setChannels(body.channels);
        if (body.channels[0]) setChannel(body.channels[0].channel);
      });
  }, []);

  async function send(): Promise<void> {
    setError("");
    const response = await fetch("/api/v1/password-sessions/codes", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel }),
    });
    if (!response.ok) {
      setError((await readError(response)).message);
      return;
    }
    const body = (await response.json()) as { code: string };
    publishCode(channel, body.code);
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const response = await fetch("/api/v1/password-sessions/verify", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel, code: String(data.get("code") ?? "") }),
    });
    if (!response.ok) {
      setError((await readError(response)).message);
      return;
    }
    navigate("/ballots");
  }

  return (
    <article className="card login-card verify-card">
      <p className="page-back">
        <Link to="/sign-in">{t("voterSignIn")}</Link>
      </p>
      <h1>{t("verifyTitle")}</h1>
      <p>{t("verifyLead")}</p>
      {error ? <p className="form-error">{error}</p> : null}
      <form className="login-form verify-form" onSubmit={(event) => void onSubmit(event)}>
        <div className="verify-choices">
          {channels.map((item) => (
            <label key={item.channel} className={channel === item.channel ? "verify-choice current" : "verify-choice"}>
              <input
                type="radio"
                name="channel"
                checked={channel === item.channel}
                onChange={() => setChannel(item.channel)}
              />
              <strong>{item.channel === "phone" ? t("verifiedPhone") : t("verifiedEmail")}</strong>
              <span>{item.hint}</span>
            </label>
          ))}
        </div>
        <button className="btn-secondary" type="button" onClick={() => void send()}>
          {t("sendCode")}
        </button>
        <label>
          {t("code")}
          <input name="code" data-code={channel} autoComplete="one-time-code" />
        </label>
        <button className="btn-primary" type="submit">{t("verify")}</button>
      </form>
    </article>
  );
}

export function ResetPasswordPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [channels, setChannels] = useState<Channel[] | null>(null);
  const [channel, setChannel] = useState<"phone" | "email">("phone");
  const [verified, setVerified] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [error, setError] = useState("");
  const checks = passwordChecklist(password, passwordConfirm);

  async function findAccount(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const response = await fetch("/api/v1/password-resets", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ hkid: readHkid(data) }),
    });
    if (!response.ok) {
      setError((await readError(response)).message);
      setChannels([]);
      return;
    }
    const body = (await response.json()) as { channels: Channel[] };
    setError("");
    setChannels(body.channels);
    if (body.channels[0]) setChannel(body.channels[0].channel);
  }

  async function send(): Promise<void> {
    setError("");
    const response = await fetch("/api/v1/password-sessions/codes", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel }),
    });
    if (!response.ok) {
      setError((await readError(response)).message);
      return;
    }
    const body = (await response.json()) as { code: string };
    publishCode(channel, body.code);
  }

  async function checkCode(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const response = await fetch("/api/v1/password-resets/verify", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel, code: String(data.get("code") ?? "") }),
    });
    if (!response.ok) {
      setError((await readError(response)).message);
      return;
    }
    setVerified(true);
    setError("");
  }

  async function save(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const response = await fetch("/api/v1/password-resets/complete", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password, passwordConfirm }),
    });
    if (!response.ok) {
      setError((await readError(response)).message);
      return;
    }
    navigate("/sign-in");
  }

  return (
    <article className="card login-card login-card-wide">
      <p className="page-back">
        <Link to="/sign-in">{t("voterSignIn")}</Link>
      </p>
      <h1>{t("resetTitle")}</h1>
      <p>{t("resetLead")}</p>
      {error ? <p className="form-error">{error}</p> : null}
      <form className="login-form" onSubmit={(event) => void findAccount(event)}>
        <HkidFields />
        <button className="btn-primary" type="submit">
          {t("next")}
        </button>
      </form>
      {channels && channels.length === 0 ? <p className="notice-box">{t("resetUnavailable")}</p> : null}
      {channels && channels.length > 0 && !verified ? (
        <form className="login-form" onSubmit={(event) => void checkCode(event)}>
          <div className="radio-group">
            {channels.map((item) => (
              <label key={item.channel} className="radio-label">
                <input type="radio" name="channel" checked={channel === item.channel} onChange={() => setChannel(item.channel)} />
                {item.channel === "phone" ? t("verifiedPhone") : t("verifiedEmail")} ({item.hint})
              </label>
            ))}
          </div>
          <button className="btn-secondary" type="button" onClick={() => void send()}>
            {t("sendCode")}
          </button>
          <label>
            {t("code")}
            <span className="input-with-btn">
              <input name="code" data-code={channel} />
              <button className="btn-secondary" type="submit">
                {t("verify")}
              </button>
            </span>
          </label>
        </form>
      ) : null}
      {verified ? (
        <form className="login-form" onSubmit={(event) => void save(event)}>
          <div className="grid-row">
            <label>
              {t("setPassword")}
              <input name="password" type="password" autoComplete="new-password" onInput={(event) => setPassword(event.currentTarget.value)} />
            </label>
            <label>
              {t("confirmPassword")}
              <input name="passwordConfirm" type="password" autoComplete="new-password" onInput={(event) => setPasswordConfirm(event.currentTarget.value)} />
            </label>
          </div>
          <ul className="password-rules">
            {checks.map((item) => (
              <li key={item.key} className={item.met ? "met" : undefined}>
                {t(item.key)}
              </li>
            ))}
          </ul>
          <button className="btn-primary" type="submit" disabled={checks.some((item) => !item.met)}>
            {t("resetSubmit")}
          </button>
        </form>
      ) : null}
    </article>
  );
}

export function AdminSignInPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [locked, setLocked] = useState(false);

  useEffect(() => {
    applyStoredSignInFill();
  }, []);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const response = await fetch("/api/v1/admin-sessions", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        accountName: String(data.get("accountName") ?? ""),
        password: String(data.get("password") ?? ""),
      }),
    });
    if (!response.ok) {
      const body = await readError(response);
      setLocked(body.code === "password_locked");
      setError(body.message);
      return;
    }
    navigate("/");
  }

  return (
    <article className="card login-card">
      <p className="page-back">
        <Link to="/">{t("backHome")}</Link>
      </p>
      <h1>{t("adminSignIn")}</h1>
      {locked ? <p className="notice-box">{error}</p> : null}
      {!locked && error ? <p className="form-error">{error}</p> : null}
      <form className="login-form" onSubmit={(event) => void onSubmit(event)}>
        <label>
          {t("accountName")}
          <input name="accountName" autoComplete="username" disabled={locked} />
        </label>
        <label>
          {t("password")}
          <input name="password" type="password" autoComplete="current-password" disabled={locked} />
        </label>
        <button className="btn-primary" type="submit" disabled={locked}>
          {t("signIn")}
        </button>
      </form>
      <div className="links-row">
        <Link to="/sign-in">{t("voterSignIn")}</Link>
      </div>
    </article>
  );
}

export function DeskPage({ titleKey }: { titleKey: string }) {
  const { t } = useTranslation();
  return (
    <article className="card">
      <h1>{t(titleKey)}</h1>
    </article>
  );
}

function passwordChecklist(password: string, confirm: string): Array<{ key: string; met: boolean }> {
  return [
    { key: "ruleLength", met: password.length >= 8 },
    { key: "ruleUpper", met: /[A-Z]/.test(password) },
    { key: "ruleLower", met: /[a-z]/.test(password) },
    { key: "ruleDigit", met: /\d/.test(password) },
    { key: "ruleSpecial", met: /[^A-Za-z0-9]/.test(password) },
    { key: "ruleMatch", met: password.length > 0 && password === confirm },
  ];
}
