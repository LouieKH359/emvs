import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { DISTRICTS } from "@emvs/shared";
import type { ApiErrorBody } from "@emvs/shared";
import { applyStoredProfileFill } from "../console/fillProfile";
import { publishCode } from "../console/shownCodes";

type Person = {
  id: string;
  nameZh: string | null;
  nameEn: string;
  sex: "male" | "female";
  birthDate: string;
  hkid: string;
};

type BindPreview = {
  person: { nameZh: string | null; nameEn: string; hkid: string };
  account: { phone: string | null; email: string | null };
};

type ProfileResponse = {
  phone: string | null;
  email: string | null;
  address: {
    districtCode: string | null;
    flat: string | null;
    floor: string | null;
    block: string | null;
    building: string | null;
    estate: string | null;
    street: string | null;
  };
};

async function readError(response: Response): Promise<string> {
  const body = (await response.json()) as ApiErrorBody;
  return document.documentElement.lang === "en" ? body.messageEn : body.messageZh;
}

export function IamSmartPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const purpose = params.get("purpose") === "bind" ? "bind" : "sign_in";
  const [image, setImage] = useState("");
  const [token, setToken] = useState("");
  const [confirmUrl, setConfirmUrl] = useState("");
  const [phase, setPhase] = useState<"waiting" | "scanned" | "incomplete" | "notBound">("waiting");
  const [notice, setNotice] = useState("");
  const [done, setDone] = useState(false);

  useEffect(() => {
    const returnPath = window.sessionStorage.getItem("emvs.iamReturn") || "/sign-in";
    void fetch("/api/v1/iam-smart/challenges", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ returnPath: purpose === "bind" ? "/profile" : returnPath, pageOrigin: window.location.origin, purpose }),
    })
      .then((response) => response.json())
      .then((body: { image: string; token: string; confirmUrl: string }) => {
        setImage(body.image);
        setToken(body.token);
        setConfirmUrl(body.confirmUrl);
      });
  }, [purpose]);

  function refresh(): void {
    setPhase("waiting");
    setNotice("");
    setImage("");
    const returnPath = window.sessionStorage.getItem("emvs.iamReturn") || "/sign-in";
    void fetch("/api/v1/iam-smart/challenges", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ returnPath: purpose === "bind" ? "/profile" : returnPath, pageOrigin: window.location.origin, purpose }),
    })
      .then((response) => response.json())
      .then((body: { image: string; token: string; confirmUrl: string }) => {
        setImage(body.image);
        setToken(body.token);
        setConfirmUrl(body.confirmUrl);
      });
  }

  useEffect(() => {
    if (!token) return;
    const timer = window.setInterval(() => {
      void fetch(`/api/v1/iam-smart/challenges/${token}`, { credentials: "include" })
        .then((response) => (response.ok ? response.json() : null))
        .then((body: { status: string; needsProfile: boolean; returnPath: string } | null) => {
          if (!body) return;
          if (body.status === "scanned") setPhase("scanned");
          if (body.status === "incomplete") setPhase("incomplete");
          if (body.status === "not_bound") setPhase("notBound");
          if (body.status === "cancelled") navigate(body.returnPath || "/sign-in");
          if (body.status === "bound" || body.status === "signed_in") {
            setPhase("scanned");
            setDone(true);
            // 讓「已完成」的畫面停留一下，再用淡出接到下一頁。
            window.setTimeout(() => {
              document.body.classList.add("page-leave");
              window.setTimeout(() => {
                if (body.status === "bound") navigate("/profile");
                else navigate(body.needsProfile ? "/iam-smart/profile" : "/ballots");
                document.body.classList.remove("page-leave");
              }, 420);
            }, 700);
          }
        });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [navigate, t, token]);

  return (
    <article className="card login-card qr-card">
      <p className="page-back"><Link to={purpose === "bind" ? "/profile" : "/sign-in"}>{purpose === "bind" ? t("backProfile") : t("voterSignIn")}</Link></p>
      <h1>{purpose === "bind" ? t("bindIam") : t("iamTitle")}</h1>
      <p>{t("iamLead")}</p>
      {phase === "notBound" ? (
        <div className="iam-status not-bound-box">
          <p className="not-bound-title">{t("iamNotBoundTitle")}</p>
          <p>{t("iamNotBoundLead")}</p>
          <div className="not-bound-actions">
            <Link className="btn-secondary" to={purpose === "bind" ? "/profile" : "/sign-in"}>
              {t("iamGoBack")}
            </Link>
            <Link className="btn-primary" to={`/iam-smart/bind?token=${encodeURIComponent(token)}`}>
              {t("iamBindNow")}
            </Link>
          </div>
        </div>
      ) : null}
      {phase === "incomplete" ? <p className="iam-status error">{t("iamIncomplete")}</p> : null}
      {notice ? <p className="notice-box">{notice}</p> : null}
      {phase === "incomplete" ? (
        <button className="btn-secondary iam-refresh" type="button" onClick={() => refresh()}>
          {t("refreshCode")}
        </button>
      ) : null}
      {image && phase !== "notBound" ? (
        <div className={done ? "qr-wrap is-done" : phase === "scanned" ? "qr-wrap is-scanned" : "qr-wrap"}>
          <img className="iam-qr" src={image} alt={t("iamTitle")} data-iam-url={confirmUrl} />
          <div className="qr-veil" aria-hidden="true" />
          <div className="qr-note">
            <span className="qr-ring" aria-hidden="true" />
            <span className="qr-note-text">
              {done ? t("iamDoneNote") : t("iamScannedNote")}
            </span>
          </div>
        </div>
      ) : null}
    </article>
  );
}

export function IamConfirmPage() {
  const { t, i18n } = useTranslation();
  const [params] = useSearchParams();
  const [people, setPeople] = useState<Person[]>([]);
  const [selected, setSelected] = useState<Person | null>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [bindOffer, setBindOffer] = useState(false);
  const [bindPreview, setBindPreview] = useState<BindPreview | null>(null);
  const [bindPassword, setBindPassword] = useState("");
  const [bindBusy, setBindBusy] = useState(false);
  const [bindNotice, setBindNotice] = useState("");
  const token = params.get("token") ?? "";
  const language = i18n.language.startsWith("en");

  useEffect(() => {
    void fetch("/api/v1/iam-smart/scans", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });
    void fetch("/api/v1/iam-smart/people")
      .then((response) => response.json())
      .then((body: { people: Person[] }) => setPeople(body.people));
  }, [token]);

  async function choose(choice: string): Promise<void> {
    setError("");
    setBindNotice("");
    const response = await fetch("/api/v1/iam-smart/confirmations", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, choice }),
    });
    const body = (await response.json()) as { status?: string; returnPath?: string; needsProfile?: boolean; messageZh?: string; messageEn?: string };
    if (!response.ok) {
      setError(language ? body.messageEn ?? "" : body.messageZh ?? "");
      return;
    }
    if (body.status === "bind_offer") {
      // FR-46：已註冊但未綁定。先問本人是否綁定，這裡不登入，也不建立帳戶。
      setBindOffer(true);
      setBindPreview(null);
      setBindPassword("");
      return;
    }
    if (body.status === "cancel") {
      setDone(t("iamCancelled"));
      setSelected(null);
      return;
    }
    if (body.status === "incomplete") {
      window.close();
      return;
    }
    if (body.status === "signed_in" || body.status === "bound") {
      setDone(t("iamDone"));
      setSelected(null);
    }
  }

  async function openBind(): Promise<void> {
    setError("");
    setBindBusy(true);
    const response = await fetch(`/api/v1/iam-smart/bindings/${encodeURIComponent(token)}`);
    setBindBusy(false);
    if (!response.ok) {
      setError(await readError(response));
      return;
    }
    setBindPreview((await response.json()) as BindPreview);
  }

  async function submitBind(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    setError("");
    setBindBusy(true);
    const response = await fetch("/api/v1/iam-smart/bindings", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, password: bindPassword, confirm: true }),
    });
    setBindBusy(false);
    if (!response.ok) {
      setError(await readError(response));
      return;
    }
    setBindOffer(false);
    setDone(t("iamDone"));
  }

  function declineBind(): void {
    setBindOffer(false);
    setBindPreview(null);
    setBindPassword("");
    setSelected(null);
    setBindNotice(t("iamBindOfferDeclined"));
  }

  return (
    <div className="iam-standalone">
      <main>
        <h1>{t("iamConfirmTitle")}</h1>
        {done ? <p>{done}</p> : null}
        {error ? <p className="form-error">{error}</p> : null}
        {bindNotice ? <p className="notice-box">{bindNotice}</p> : null}
        {bindOffer ? (
          <section className="iam-status not-bound-box">
            <p>{t("iamBindOfferQuestion")}</p>
            <p className="muted">{t("iamBindOfferLead")}</p>
            {bindPreview ? (
              <form className="login-form" onSubmit={(event) => void submitBind(event)}>
                <p className="muted">
                  {bindPreview.person.hkid} · {bindPreview.person.nameZh ?? bindPreview.person.nameEn}
                </p>
                <label>
                  {t("password")}
                  <input
                    type="password"
                    value={bindPassword}
                    onChange={(event) => setBindPassword(event.target.value)}
                    autoComplete="current-password"
                  />
                </label>
                <p className="muted">{t("iamBindPasswordHint")}</p>
                <div className="bind-actions">
                  <button className="btn-secondary" type="button" onClick={declineBind}>{t("iamBindOfferDecline")}</button>
                  <button className="btn-primary" type="submit" disabled={!bindPassword || bindBusy}>{t("iamBindSubmit")}</button>
                </div>
              </form>
            ) : (
              <div className="bind-actions">
                <button className="btn-secondary" type="button" onClick={declineBind}>{t("iamBindOfferDecline")}</button>
                <button className="btn-primary" type="button" disabled={bindBusy} onClick={() => void openBind()}>{t("iamBindOfferConfirm")}</button>
              </div>
            )}
          </section>
        ) : null}
        {done || bindOffer ? null : (
          <>
            <div className="iam-choices">
              {people.map((person) => (
                <button key={person.id} type="button" className={selected?.id === person.id ? "iam-choice current" : "iam-choice"} onClick={() => setSelected(person)}>
                  <strong>{person.nameZh ? `${person.nameZh} ${person.nameEn}` : person.nameEn}</strong>
                  <span>{person.hkid}</span>
                </button>
              ))}
              <button type="button" className="iam-choice" onClick={() => void choose("incomplete")}>{t("iamIncompleteChoice")}</button>
              <button type="button" className="iam-choice" onClick={() => void choose("cancel")}>{t("cancel")}</button>
            </div>
            {selected ? (
              <form
                className="login-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  void choose(selected.id);
                }}
              >
                <p className="iam-locked">{t("iamLocked")}</p>
                <label>
                  {t("englishName")}
                  <input value={selected.nameEn} readOnly />
                </label>
                <label>
                  {t("chineseName")}
                  <input value={selected.nameZh ?? ""} readOnly />
                </label>
                <label>
                  {t("hkid")}
                  <input value={selected.hkid} readOnly />
                </label>
                <label>
                  {t("sex")}
                  <input value={selected.sex === "male" ? t("male") : t("female")} readOnly />
                </label>
                <label>
                  {t("birthDate")}
                  <input value={selected.birthDate} readOnly />
                </label>
                <button className="btn-primary" type="submit">{t("confirmIdentity")}</button>
              </form>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}

export function IamProfilePage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [profile, setProfile] = useState<ProfileResponse | null>(null);
  const [error, setError] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [phonePass, setPhonePass] = useState("");
  const [emailPass, setEmailPass] = useState("");
  const [password, setPassword] = useState("");
  const [passwordConfirm, setPasswordConfirm] = useState("");
  const language = i18n.language.startsWith("en");

  useEffect(() => {
    void fetch("/api/v1/profile", { credentials: "include" })
      .then(async (response) => {
        if (!response.ok) {
          setError(await readError(response));
          return;
        }
        const body = (await response.json()) as ProfileResponse;
        setProfile(body);
        setPhone(body.phone ?? "");
        setEmail(body.email ?? "");
      })
      .catch(() => setError(t("iamProfileLoadFailed")));
  }, [t]);

  // 名冊資料填進表單後才讓操作台代填，否則會填在未掛上的欄位。
  useEffect(() => {
    if (profile) applyStoredProfileFill();
  }, [profile]);

  const phoneChanged = phone.trim() !== (profile?.phone ?? "").trim();
  const emailChanged = email.trim() !== (profile?.email ?? "").trim();

  async function send(channel: "phone" | "email"): Promise<void> {
    const target = channel === "phone" ? phone.trim() : email.trim();
    const response = await fetch("/api/v1/iam-smart/codes", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel, target }),
    });
    if (!response.ok) {
      setError(await readError(response));
      return;
    }
    const body = (await response.json()) as { code: string };
    publishCode(channel, body.code);
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const response = await fetch("/api/v1/iam-smart/profile", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        phone,
        email,
        // 名冊帶入且已核實的電話、電郵，未改動就不用再收驗證碼。
        phonePass: phoneChanged ? phonePass : "",
        emailPass: emailChanged ? emailPass : "",
        districtCode: String(data.get("districtCode") ?? ""),
        flat: String(data.get("flat") ?? ""),
        floor: String(data.get("floor") ?? ""),
        block: String(data.get("block") ?? ""),
        building: String(data.get("building") ?? ""),
        estate: String(data.get("estate") ?? ""),
        street: String(data.get("street") ?? ""),
        password,
        passwordConfirm,
      }),
    });
    if (!response.ok) {
      setError(await readError(response));
      return;
    }
    navigate("/ballots");
  }

  const checks = [
    { key: "ruleLength", met: password.length >= 8 },
    { key: "ruleUpper", met: /[A-Z]/.test(password) },
    { key: "ruleLower", met: /[a-z]/.test(password) },
    { key: "ruleDigit", met: /\d/.test(password) },
    { key: "ruleSpecial", met: /[^A-Za-z0-9]/.test(password) },
    { key: "ruleMatch", met: password.length > 0 && password === passwordConfirm },
  ];

  if (!profile) {
    return (
      <article className="card contact-card">
        <h1>{t("profileTitle")}</h1>
        {error ? <p className="form-error">{error}</p> : null}
      </article>
    );
  }

  return (
    <article className="card contact-card">
      <h1>{t("profileTitle")}</h1>
      <p>{t("profileLead")}</p>
      {error ? <p className="form-error">{error}</p> : null}
      <form className="register-form" onSubmit={(event) => void onSubmit(event)}>
        <section>
          <h2 className="section-title">{t("contact")}</h2>
          <p className="helper-text">{t("iamVerifiedSource")}</p>
          <div className="stack-fields">
            <label>
              {t("phone")}
              <span className="input-with-btn">
                <input name="phone" value={phone} onChange={(event) => setPhone(event.target.value)} autoComplete="tel" />
                {phoneChanged ? (
                  <button className="btn-secondary" type="button" onClick={() => void send("phone")}>{t("sendCode")}</button>
                ) : null}
              </span>
            </label>
            {phoneChanged ? (
              <label>
                {t("phoneCode")}
                <span className="input-with-btn">
                  <input name="phoneCode" data-code="phone" />
                  <button className={phonePass ? "btn-primary verified-btn" : "btn-secondary"} type="button" onClick={() => void check("phone")}>{phonePass ? t("verified") : t("verify")}</button>
                </span>
              </label>
            ) : null}
            <label>
              {t("email")}
              <span className="input-with-btn">
                <input name="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" />
                {emailChanged ? (
                  <button className="btn-secondary" type="button" onClick={() => void send("email")}>{t("sendCode")}</button>
                ) : null}
              </span>
            </label>
            {emailChanged ? (
              <label>
                {t("emailCode")}
                <span className="input-with-btn">
                  <input name="emailCode" data-code="email" />
                  <button className={emailPass ? "btn-primary verified-btn" : "btn-secondary"} type="button" onClick={() => void check("email")}>{emailPass ? t("verified") : t("verify")}</button>
                </span>
              </label>
            ) : null}
          </div>
        </section>
        <section>
          <h2 className="section-title">{t("addressGroup")}</h2>
          <label>
            {t("district")}
            <select name="districtCode" defaultValue={profile.address.districtCode ?? ""}>
              <option value="">{t("districtChoose")}</option>
              {DISTRICTS.map((district) => (
                <option key={district.code} value={district.code}>{language ? district.en : district.zh}</option>
              ))}
            </select>
          </label>
          <div className="grid-row">
            <label>{t("building")}<input name="building" defaultValue={profile.address.building ?? ""} /></label>
            <label>{t("street")}<input name="street" defaultValue={profile.address.street ?? ""} /></label>
          </div>
          <div className="grid-row-3">
            <label>{t("flat")}<input name="flat" defaultValue={profile.address.flat ?? ""} /></label>
            <label>{t("floor")}<input name="floor" defaultValue={profile.address.floor ?? ""} /></label>
            <label>{t("block")}<input name="block" defaultValue={profile.address.block ?? ""} /></label>
          </div>
          <label>{t("estate")}<input name="estate" defaultValue={profile.address.estate ?? ""} /></label>
          <span className="helper-text">{t("addressEither")}</span>
        </section>
        <section>
          <h2 className="section-title">{t("security")}</h2>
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
              <li key={item.key} className={item.met ? "met" : undefined}>{t(item.key)}</li>
            ))}
          </ul>
        </section>
        <div className="profile-actions">
          <button className="btn-secondary" type="button" onClick={() => navigate("/ballots")}>{t("skipProfile")}</button>
          <button className="btn-primary" type="submit" disabled={checks.some((item) => !item.met)}>{t("iamProfileContinue")}</button>
        </div>
      </form>
    </article>
  );

  async function check(channel: "phone" | "email"): Promise<void> {
    const target = channel === "phone" ? phone.trim() : email.trim();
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
    const body = (await response.json()) as { token: string };
    if (channel === "phone") setPhonePass(body.token);
    else setEmailPass(body.token);
    setError("");
  }
}
