import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { DISTRICTS } from "@emvs/shared";
import type { ApiErrorBody } from "@emvs/shared";
import { applyStoredCheckFill } from "../console/fillCheck";
import { publishCode } from "../console/shownCodes";
import { formatWhen } from "../text";

type Address = {
  districtCode: string | null;
  flat: string | null;
  floor: string | null;
  block: string | null;
  building: string | null;
  estate: string | null;
  street: string | null;
};

type CheckBody = {
  status: "none" | "open" | "closed";
  closesAt: string | null;
  confirmedAt: string | null;
  account: {
    nameZh: string | null;
    nameEn: string;
    sex: "male" | "female";
    birthDate: string;
    hkid: string;
    phone: string;
    email: string;
  } & Address;
};

async function readError(response: Response): Promise<string> {
  const body = (await response.json()) as ApiErrorBody;
  return document.documentElement.lang === "en" ? body.messageEn : body.messageZh;
}

function linesOf(address: Address, _language: boolean): string[] {
  const district = DISTRICTS.find((item) => item.code === address.districtCode);
  const street = [address.street, address.estate, address.building].filter(Boolean).join(" ");
  const unit = [
    address.block ? `${address.block}座` : null,
    address.floor ? `${address.floor}樓` : null,
    address.flat ? `${address.flat}室` : null,
  ]
    .filter(Boolean)
    .join(" ");
  return [district?.zh ?? address.districtCode, street, unit].filter(
    (line): line is string => Boolean(line),
  );
}

export function CheckPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [body, setBody] = useState<CheckBody | null>(null);
  const [error, setError] = useState("");
  const [phonePass, setPhonePass] = useState("");
  const [emailPass, setEmailPass] = useState("");
  const language = i18n.language.startsWith("en");

  useEffect(() => {
    void fetch("/api/v1/registration-check", { credentials: "include" }).then(async (response) => {
      if (response.status === 401) {
        navigate("/sign-in");
        return;
      }
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      setBody((await response.json()) as CheckBody);
    });
  }, [navigate]);

  useEffect(() => {
    if (body?.status === "open" && !body.confirmedAt) applyStoredCheckFill();
  }, [body]);

  async function verify(channel: "phone" | "email"): Promise<void> {
    const target = (document.querySelector<HTMLInputElement>(`[name="${channel}"]`)?.value ?? "").trim();
    const code = (document.querySelector<HTMLInputElement>(`[name="${channel}Code"]`)?.value ?? "").trim();
    const response = await fetch("/api/v1/verification-codes/check", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel, target, code }),
    });
    if (!response.ok) {
      setError(await readError(response));
      return;
    }
    const saved = (await response.json()) as { token: string };
    if (channel === "phone") setPhonePass(saved.token);
    else setEmailPass(saved.token);
    setError("");
  }

  async function send(channel: "phone" | "email"): Promise<void> {
    const target = (document.querySelector<HTMLInputElement>(`[name="${channel}"]`)?.value ?? "").trim();
    const response = await fetch("/api/v1/verification-codes", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel, target }),
    });
    if (!response.ok) {
      setError(await readError(response));
      return;
    }
    const issued = (await response.json()) as { code: string };
    publishCode(channel, issued.code);
    setError("");
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const response = await fetch("/api/v1/registration-check/confirmations", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        phone: String(data.get("phone") ?? ""),
        email: String(data.get("email") ?? ""),
        phonePass,
        emailPass,
      }),
    });
    if (!response.ok) {
      setError(await readError(response));
      return;
    }
    const saved = (await response.json()) as { confirmedAt: string };
    setBody((current) => current ? { ...current, confirmedAt: saved.confirmedAt } : current);
    setError("");
  }

  if (!body) return error ? <p className="form-error">{error}</p> : null;
  const locked = body.status !== "open" || Boolean(body.confirmedAt);
  return (
    <article className="card contact-card">
      <p className="page-back">
        <Link to="/">{t("backHome")}</Link>
      </p>
      <h1>{t("checkTitle")}</h1>
      {body.status === "none" ? <p>{t("noCheck")}</p> : null}
      {body.status === "closed" ? <p className="notice-box">{t("checkClosed")}</p> : null}
      {body.confirmedAt ? <p className="notice-wait">{t("checkConfirmed")}</p> : null}
      {body.closesAt && body.status !== "none" ? <p>{t("checkDeadline")}：{formatWhen(i18n.language, body.closesAt)}</p> : null}
      {error ? <p className="form-error">{error}</p> : null}
      {body.status === "none" ? null : (
        <>
          <h2 className="section-title">{t("identity")}</h2>
          <dl className="profile-facts">
            <div><dt>{t("chineseName")}</dt><dd>{body.account.nameZh || "—"}</dd></div>
            <div><dt>{t("englishName")}</dt><dd>{body.account.nameEn}</dd></div>
            <div><dt>{t("sex")}</dt><dd>{body.account.sex === "male" ? t("male") : t("female")}</dd></div>
            <div><dt>{t("birthDate")}</dt><dd>{body.account.birthDate}</dd></div>
            <div><dt>{t("hkid")}</dt><dd>{body.account.hkid}</dd></div>
          </dl>
          <h2 className="section-title">{t("contact")}</h2>
          {locked ? (
            <dl className="profile-facts">
              <div><dt>{t("phone")}</dt><dd>{body.account.phone}</dd></div>
              <div><dt>{t("email")}</dt><dd>{body.account.email}</dd></div>
              <div className="fact-wide">
                <dt>{t("addressGroup")}</dt>
                <dd>{linesOf(body.account, language).join("，")}</dd>
              </div>
            </dl>
          ) : (
            <>
              <form className="register-form" onSubmit={(event) => void onSubmit(event)}>
                <label>
                  {t("phone")}
                  <span className="input-with-btn">
                    <input name="phone" defaultValue={body.account.phone} />
                    <button className="btn-secondary" type="button" onClick={() => void send("phone")}>{t("sendCode")}</button>
                  </span>
                </label>
                <label>
                  {t("phoneCode")}
                  <span className="input-with-btn">
                    <input name="phoneCode" data-code="phone" />
                    <button className="btn-secondary" type="button" onClick={() => void verify("phone")}>{phonePass ? t("verified") : t("verify")}</button>
                  </span>
                </label>
                <label>
                  {t("email")}
                  <span className="input-with-btn">
                    <input name="email" type="email" defaultValue={body.account.email} />
                    <button className="btn-secondary" type="button" onClick={() => void send("email")}>{t("sendCode")}</button>
                  </span>
                </label>
                <label>
                  {t("emailCode")}
                  <span className="input-with-btn">
                    <input name="emailCode" data-code="email" />
                    <button className="btn-secondary" type="button" onClick={() => void verify("email")}>{emailPass ? t("verified") : t("verify")}</button>
                  </span>
                </label>
                <h2 className="section-title">{t("addressGroup")}</h2>
                <p>{linesOf(body.account, language).join("，")}</p>
                <p><Link to="/profile/address">{t("changeAddress")}</Link></p>
                <button className="btn-primary" type="submit">{t("confirmCheck")}</button>
              </form>
            </>
          )}
        </>
      )}
    </article>
  );
}

export function PublishCheckPage() {
  const { t } = useTranslation();
  const [error, setError] = useState("");
  const [closesAt, setClosesAt] = useState("");

  async function onSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get("closesAt") ?? "");
    const response = await fetch("/api/v1/registration-checks", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ closesAt: new Date(value).toISOString() }),
    });
    if (!response.ok) {
      setError(await readError(response));
      return;
    }
    const saved = (await response.json()) as { closesAt: string };
    setClosesAt(saved.closesAt);
    setError("");
  }

  return (
    <article className="card contact-card">
      <p className="page-back">
        <Link to="/">{t("backHome")}</Link>
      </p>
      <h1>{t("checkTitle")}</h1>
      <p>{t("publishCheckLead")}</p>
      {error ? <p className="form-error">{error}</p> : null}
      {closesAt ? <p className="notice-wait">{t("checkOpened")}</p> : null}
      <form className="register-form" onSubmit={(event) => void onSubmit(event)}>
        <label>
          {t("checkDeadline")}
          <input name="closesAt" type="datetime-local" required />
        </label>
        <button className="btn-primary" type="submit">{t("publishCheck")}</button>
      </form>
    </article>
  );
}
