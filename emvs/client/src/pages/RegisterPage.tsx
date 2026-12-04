import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { DISTRICTS } from "@emvs/shared";
import type { ApiErrorBody } from "@emvs/shared";
import { HkidFields, readHkid } from "./HkidFields";
import { applyStoredRegistrationFill } from "../console/fillRegistration";
import { publishCode } from "../console/shownCodes";

type Channel = "phone" | "email";

async function readError(response: Response): Promise<{ code: string; message: string }> {
  const body = (await response.json()) as ApiErrorBody;
  return {
    code: body.code,
    message: document.documentElement.lang === "en" ? body.messageEn : body.messageZh,
  };
}

/** 伺服器的錯誤碼對應到要標紅的欄位，讓本人一眼看到是哪一欄。 */
function fieldsFor(code: string): Element[] {
  const one = (selector: string) => Array.from(document.querySelectorAll(selector));
  switch (code) {
    case "hkid_registered":
    case "hkid_invalid":
      return one('[name="hkidDigits"]');
    case "english_name_required":
      return one("#name-en");
    case "chinese_name_required":
      return one("#name-zh");
    case "sex_invalid":
      return one('[name="sex"]');
    case "birth_date_invalid":
      return one("#birth-date");
    case "district_invalid":
      return one("#district");
    case "address_incomplete":
      return one("#building, #street");
    case "verification_required":
      return one("#phone-code, #email-code");
    case "password_mismatch":
    case "password_weak":
      return one("#password, #password-confirm");
    default:
      return [];
  }
}

export function RegisterPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [error, setError] = useState<{ code: string; message: string; seq: number } | null>(null);
  const errorRef = useRef<HTMLDivElement>(null);
  const errorSeq = useRef(0);
  const [phonePass, setPhonePass] = useState("");
  const [emailPass, setEmailPass] = useState("");
  const [noChineseName, setNoChineseName] = useState(false);
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const [registered, setRegistered] = useState(false);
  const [sent, setSent] = useState({ phone: false, email: false });
  const language = i18n.language.startsWith("en");
  const passwordChecks = passwordChecklist(password, passwordConfirm);

  useEffect(() => {
    applyStoredRegistrationFill();
  }, []);

  function showError(failure: { code: string; message: string }): void {
    errorSeq.current += 1;
    setError({ ...failure, seq: errorSeq.current });
  }

  useEffect(() => {
    if (!error) return;
    const marked = fieldsFor(error.code);
    for (const field of marked) field.setAttribute("aria-invalid", "true");
    errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    const timer = window.setTimeout(() => errorRef.current?.focus({ preventScroll: true }), 280);
    return () => {
      window.clearTimeout(timer);
      for (const field of marked) field.removeAttribute("aria-invalid");
    };
  }, [error]);



  async function sendCode(channel: Channel, target: string): Promise<void> {
    setError(null);
    const response = await fetch("/api/v1/verification-codes", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel, target }),
    });
    if (!response.ok) {
      showError(await readError(response));
      return;
    }
    const body = (await response.json()) as { code: string };
    publishCode(channel, body.code);
    setSent((current) => ({ ...current, [channel]: true }));
  }

  async function checkCode(channel: Channel, target: string, code: string): Promise<void> {
    setError(null);
    const response = await fetch("/api/v1/verification-codes/check", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel, target, code }),
    });
    if (!response.ok) {
      showError(await readError(response));
      return;
    }
    const body = (await response.json()) as { token: string };
    if (channel === "phone") setPhonePass(body.token);
    else setEmailPass(body.token);
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const response = await fetch("/api/v1/registrations", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        nameEn: String(data.get("nameEn") ?? ""),
        nameZh: String(data.get("nameZh") ?? ""),
        noChineseName: data.get("noChineseName") === "on",
        hkid: readHkid(data),
        sex: String(data.get("sex") ?? ""),
        birthDate: String(data.get("birthDate") ?? ""),
        phone: String(data.get("phone") ?? ""),
        email: String(data.get("email") ?? ""),
        phonePass,
        emailPass,
        districtCode: String(data.get("districtCode") ?? ""),
        flat: String(data.get("flat") ?? ""),
        floor: String(data.get("floor") ?? ""),
        block: String(data.get("block") ?? ""),
        building: String(data.get("building") ?? ""),
        estate: String(data.get("estate") ?? ""),
        street: String(data.get("street") ?? ""),
        password: String(data.get("password") ?? ""),
        passwordConfirm: String(data.get("passwordConfirm") ?? ""),
      }),
    });
    if (!response.ok) {
      showError(await readError(response));
      return;
    }
    setRegistered(true);
  }

  return (
    <article className="register-page">
      <p className="page-back"><Link to="/sign-in">{t("voterSignIn")}</Link></p>
      <h1>{t("registerTitle")}</h1>
      {error ? (
        <div className="form-error" role="alert" tabIndex={-1} ref={errorRef} key={error.seq}>
          <strong>{t("formErrorTitle")}</strong>
          <span>{error.message}</span>
        </div>
      ) : null}
      <form
        className="register-form"
        onInput={(event) => {
          if (event.target instanceof Element) event.target.removeAttribute("aria-invalid");
        }}
        onSubmit={(event) => void onSubmit(event)}
      >
        <section className="form-section">
          <h2 className="section-title">{t("identity")}</h2>
          <div className="grid-row">
            <div className="form-group">
              <label htmlFor="name-en">
                {t("englishName")}
                <span className="required-tag">*</span>
              </label>
              <input id="name-en" name="nameEn" autoComplete="name" placeholder="CHAN Tai Man" required />
            </div>
            <div className="form-group">
              <label htmlFor="name-zh">{t("chineseName")}</label>
              <input id="name-zh" name="nameZh" disabled={noChineseName} placeholder="陳大文" required={!noChineseName} />
              <label className="checkbox-label">
                <input
                  name="noChineseName"
                  type="checkbox"
                  checked={noChineseName}
                  onChange={(event) => setNoChineseName(event.target.checked)}
                />
                {t("noChineseName")}
              </label>
            </div>
          </div>
          <div className="full-width">
            <HkidFields checkDigit />
          </div>
          <div className="grid-row tight">
            <div className="form-group">
              <span className="field-label">
                {t("sex")}
                <span className="required-tag">*</span>
              </span>
              <div className="radio-group">
                <label className="radio-label">
                  <input name="sex" type="radio" value="male" required />
                  {t("male")}
                </label>
                <label className="radio-label">
                  <input name="sex" type="radio" value="female" required />
                  {t("female")}
                </label>
              </div>
            </div>
            <div className="form-group">
              <label htmlFor="birth-date">
                {t("birthDate")}
                <span className="required-tag">*</span>
              </label>
              <input id="birth-date" name="birthDate" type="date" required />
            </div>
          </div>
        </section>

        <section className="form-section">
          <h2 className="section-title">{t("contact")}</h2>
          <div className="grid-row">
            <div className="form-group">
              <label htmlFor="phone">
                {t("phone")}
                <span className="required-tag">*</span>
              </label>
              <div className="input-with-btn">
                <input id="phone" name="phone" autoComplete="tel" placeholder="91234567" required />
                <button
                  className={sent.phone ? "btn-secondary sent-btn" : "btn-secondary"}
                  type="button"
                  onClick={() => void sendCode("phone", valueOf("phone"))}
                >
                  {sent.phone ? t("codeSent") : t("sendCode")}
                </button>
              </div>
            </div>
            <div className="form-group">
              <label htmlFor="phone-code">
                {t("phoneCode")}
                <span className="required-tag">*</span>
              </label>
              <div className="input-with-btn">
                <input id="phone-code" name="phoneCode" data-code="phone" placeholder={t("code")} />
                <button
                  className={phonePass ? "btn-primary verified-btn" : "btn-secondary"}
                  type="button"
                  onClick={() => void checkCode("phone", valueOf("phone"), valueOf("phoneCode"))}
                >
                  {phonePass ? t("verified") : t("verify")}
                </button>
              </div>
            </div>
          </div>
          <div className="grid-row tight">
            <div className="form-group">
              <label htmlFor="email">
                {t("email")}
                <span className="required-tag">*</span>
              </label>
              <div className="input-with-btn">
                <input id="email" name="email" type="email" autoComplete="email" placeholder="name@example.com" required />
                <button
                  className={sent.email ? "btn-secondary sent-btn" : "btn-secondary"}
                  type="button"
                  onClick={() => void sendCode("email", valueOf("email"))}
                >
                  {sent.email ? t("codeSent") : t("sendCode")}
                </button>
              </div>
            </div>
            <div className="form-group">
              <label htmlFor="email-code">
                {t("emailCode")}
                <span className="required-tag">*</span>
              </label>
              <div className="input-with-btn">
                <input id="email-code" name="emailCode" data-code="email" placeholder={t("code")} />
                <button
                  className={emailPass ? "btn-primary verified-btn" : "btn-secondary"}
                  type="button"
                  onClick={() => void checkCode("email", valueOf("email"), valueOf("emailCode"))}
                >
                  {emailPass ? t("verified") : t("verify")}
                </button>
              </div>
            </div>
          </div>
        </section>

        <section className="form-section">
          <h2 className="section-title">{t("addressGroup")}</h2>
          <div className="full-width">
            <div className="form-group">
              <label htmlFor="district">
                {t("district")}
                <span className="required-tag">*</span>
              </label>
              <select id="district" name="districtCode" defaultValue="" required>
                <option value="">{t("districtChoose")}</option>
                {DISTRICTS.map((district) => (
                  <option key={district.code} value={district.code}>
                    {language ? district.en : district.zh}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid-row-3">
            <div className="form-group">
              <label htmlFor="flat">
                {t("flat")} <span className="helper-text">{t("optional")}</span>
              </label>
              <input id="flat" name="flat" />
            </div>
            <div className="form-group">
              <label htmlFor="floor">
                {t("floor")} <span className="helper-text">{t("optional")}</span>
              </label>
              <input id="floor" name="floor" />
            </div>
            <div className="form-group">
              <label htmlFor="block">
                {t("block")} <span className="helper-text">{t("optional")}</span>
              </label>
              <input id="block" name="block" />
            </div>
          </div>
          <div className="grid-row">
            <div className="form-group">
              <label htmlFor="building">{t("building")}</label>
              <input id="building" name="building" />
            </div>
            <div className="form-group">
              <label htmlFor="estate">
                {t("estate")} <span className="helper-text">{t("optional")}</span>
              </label>
              <input id="estate" name="estate" />
            </div>
          </div>
          <div className="full-width tight">
            <div className="form-group">
              <label htmlFor="street">{t("street")}</label>
              <input id="street" name="street" />
              <span className="helper-text">{t("addressEither")}</span>
            </div>
          </div>
        </section>

        <section className="form-section">
          <h2 className="section-title">{t("security")}</h2>
          <div className="grid-row">
            <div className="form-group">
              <label htmlFor="password">
                {t("setPassword")}
                <span className="required-tag">*</span>
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="new-password"
                required
                onInput={(event) => setPassword(event.currentTarget.value)}
              />
            </div>
            <div className="form-group">
              <label htmlFor="password-confirm">
                {t("confirmPassword")}
                <span className="required-tag">*</span>
              </label>
              <input
                id="password-confirm"
                name="passwordConfirm"
                type="password"
                autoComplete="new-password"
                required
                onInput={(event) => setPasswordConfirm(event.currentTarget.value)}
              />
            </div>
          </div>
          <ul className="password-rules">
            {passwordChecks.map((item) => (
              <li key={item.key} className={item.met ? "met" : undefined}>
                {t(item.key)}
              </li>
            ))}
          </ul>
        </section>

        <div className="submit-section">
          <button className="btn-primary" type="submit" disabled={passwordChecks.some((item) => !item.met)}>
            {t("submitRegistration")}
          </button>
        </div>
      </form>

      {registered ? (
        <div className="modal-backdrop">
          <div className="modal register-done">
            <h2>{t("registerDoneTitle")}</h2>
            <p>{t("registerDoneLead")}</p>
            <div className="modal-actions">
              <button className="btn-primary" type="button" onClick={() => navigate("/ballots")}>
                {t("registerDoneGo")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </article>
  );
}

function valueOf(name: string): string {
  const field = document.querySelector<HTMLInputElement>(`[name="${name}"]`);
  return field?.value ?? "";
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
