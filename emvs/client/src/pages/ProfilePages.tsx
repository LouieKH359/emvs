import { useCallback, useEffect, useState } from "react";
import { applyStoredChangeFill } from "../console/fillChanges";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router-dom";
import { CONSTITUENCIES, DISTRICTS } from "@emvs/shared";
import type { ApiErrorBody } from "@emvs/shared";
import { BackHome } from "../shell/BackHome";

type Address = {
  districtCode: string | null;
  constituencyCode?: string | null;
  flat: string | null;
  floor: string | null;
  block: string | null;
  building: string | null;
  estate: string | null;
  street: string | null;
  status: string;
};

type Profile = {
  nameZh: string | null;
  nameEn: string;
  sex: "male" | "female";
  birthDate: string;
  hkid: string;
  phone: string | null;
  email: string | null;
  iamBound: boolean;
  address: Address;
  pendingName: { nameZh: string | null; nameEn: string } | null;
  pendingAddress: Address | null;
};

function maskHkid(hkid: string): string {
  const match = /^([A-Z]{1,2})(\d{6})\(([0-9A])\)$/.exec(hkid);
  if (!match) return "••••••••";
  return `${match[1]}${"*".repeat(6)}(${match[3]})`;
}

async function readError(response: Response): Promise<string> {
  const body = (await response.json()) as ApiErrorBody;
  return document.documentElement.lang === "en" ? body.messageEn : body.messageZh;
}

function useProfile() {
  const navigate = useNavigate();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState("");

  const reload = useCallback(() => {
    void fetch("/api/v1/profile", { credentials: "include" }).then(async (response) => {
      if (response.status === 401) {
        navigate("/sign-in");
        return;
      }
      if (!response.ok) {
        setError(await readError(response));
        return;
      }
      setProfile((await response.json()) as Profile);
    });
  }, [navigate]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { profile, error, setError, reload };
}

function statusText(t: (key: string) => string, status: string): string {
  if (status === "approved") return t("statusApproved");
  if (status === "rejected") return t("statusRejected");
  return t("statusPending");
}

function AddressLines({ address, language }: { address: Address; language: boolean }) {
  const { t } = useTranslation();
  const district = DISTRICTS.find((item) => item.code === address.districtCode);
  const constituency = CONSTITUENCIES.find((item) => item.code === address.constituencyCode);
  const districtName = district ? (language ? district.en : district.zh) : (address.districtCode ?? "");
  const constituencyName = constituency ? (language ? constituency.en : constituency.zh) : null;
  const unit = language
    ? [
        address.flat ? `Flat ${address.flat}` : null,
        address.floor ? `${address.floor}/F` : null,
        address.block ? `Block ${address.block}` : null,
      ].filter(Boolean)
    : [
        address.block ? `${address.block}座` : null,
        address.floor ? `${address.floor}樓` : null,
        address.flat ? `${address.flat}室` : null,
      ].filter(Boolean);
  const place = language
    ? [address.building, address.estate, address.street]
    : [address.street, address.estate, address.building];

  return (
    <>
      <p className="address-district">
        {districtName}
        {constituencyName ? <span className="meta">（{t("constituency")}：{constituencyName}）</span> : null}
      </p>
      {place.filter((line): line is string => Boolean(line)).map((line) => (
        <p className="address-line" key={line}>{line}</p>
      ))}
      {unit.length > 0 ? <p className="address-line">{unit.join(" ")}</p> : null}
    </>
  );
}

export function ProfilePage() {
  const { t, i18n } = useTranslation();
  const { profile, error } = useProfile();
  const [shown, setShown] = useState(false);
  const language = i18n.language.startsWith("en");
  if (!profile) return error ? <p className="form-error">{error}</p> : null;
  return (
    <article className="card contact-card">
      <BackHome />
      <h1>{t("profile")}</h1>
      {error ? <p className="form-error">{error}</p> : null}
      <h2 className="section-title">{t("identity")}</h2>
      <dl className="profile-facts">
        <div><dt>{t("chineseName")}</dt><dd>{profile.nameZh || "—"}</dd></div>
        <div><dt>{t("englishName")}</dt><dd>{profile.nameEn}</dd></div>
        <div><dt>{t("sex")}</dt><dd>{profile.sex === "male" ? t("male") : t("female")}</dd></div>
        <div><dt>{t("birthDate")}</dt><dd>{profile.birthDate}</dd></div>
        <div>
          <dt>{t("hkid")}</dt>
          <dd>
            {shown ? profile.hkid : maskHkid(profile.hkid)}
            <button className="btn-secondary" type="button" onClick={() => setShown((value) => !value)}>
              {shown ? t("hideHkid") : t("showHkid")}
            </button>
          </dd>
        </div>
      </dl>
      {profile.pendingName ? <p className="status-line">{t("pendingNameLine")}</p> : null}
      <p><Link to="/profile/name">{t("changeName")}</Link></p>
      <h2 className="section-title">{t("contact")}</h2>
      <dl className="profile-facts">
        <div><dt>{t("phone")}</dt><dd>{profile.phone || "—"}</dd></div>
        <div><dt>{t("email")}</dt><dd>{profile.email || "—"}</dd></div>
      </dl>
      <h2 className="section-title">{t("addressGroup")}</h2>
      <AddressLines address={profile.address} language={language} />
      <p className="status-line">{statusText(t, profile.address.status)}</p>
      {profile.pendingAddress ? (
        <>
          <p className="status-line">{t("pendingAddressLine")}</p>
          <AddressLines address={profile.pendingAddress} language={language} />
        </>
      ) : null}
      <p><Link to="/profile/address">{t("changeAddress")}</Link></p>
      <h2 className="section-title">{t("bindIam")}</h2>
      {profile.iamBound ? <div className="bind-state"><span className="bind-state-mark">✓</span><div><strong>{t("iamBound")}</strong><p className="helper-text">{t("iamBoundLocked")}</p></div></div> : <p><Link className="btn-primary" to="/iam-smart?purpose=bind">{t("bindIam")}</Link></p>}
    </article>
  );
}

export function NameChangePage() {
  const { t } = useTranslation();
  const { profile, error, setError, reload } = useProfile();
  const [done, setDone] = useState(false);
  const [noChineseName, setNoChineseName] = useState(false);

  useEffect(() => {
    if (profile) applyStoredChangeFill();
  }, [profile]);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    data.set("noChineseName", noChineseName ? "true" : "false");
    const response = await fetch("/api/v1/profile/name", { method: "POST", credentials: "include", body: data });
    if (!response.ok) {
      setError(await readError(response));
      return;
    }
    setDone(true);
    reload();
  }

  if (!profile) return error ? <p className="form-error">{error}</p> : null;
  return (
    <article className="card contact-card name-change">
      <p className="page-back"><Link to="/profile">{t("backProfile")}</Link></p>
      <h1>{t("changeName")}</h1>
      {error ? <p className="form-error">{error}</p> : null}
      {done || profile.pendingName ? <p className="notice-wait">{t("submittedPending")}</p> : null}
      <p>{t("currentName")}：{profile.nameZh ? `${profile.nameZh} ${profile.nameEn}` : profile.nameEn}</p>
      <form className="register-form" onSubmit={(event) => void onSubmit(event)}>
        <label>
          {t("newEnglishName")}
          <input name="nameEn" autoComplete="name" />
        </label>
        <div className="name-zh-field">
          <label>
            {t("newChineseName")}
            <input name="nameZh" disabled={noChineseName} />
          </label>
          <label className="check-line">
            <input type="checkbox" checked={noChineseName} onChange={(event) => setNoChineseName(event.target.checked)} />
            <span>{t("noChineseName")}</span>
          </label>
        </div>
        <label className="proof-field">
          {t("proofFiles")}
          <input name="proofs" type="file" accept="application/pdf,image/jpeg,image/png" multiple required />
        </label>
        <span className="helper-text">{t("proofHint")}</span>
        <button className="btn-primary" type="submit" disabled={Boolean(profile.pendingName)}>{t("submitRegistration")}</button>
      </form>
    </article>
  );
}

export function AddressChangePage() {
  const { t, i18n } = useTranslation();
  const { profile, error, setError, reload } = useProfile();
  const [done, setDone] = useState(false);
  const language = i18n.language.startsWith("en");

  useEffect(() => {
    if (profile) applyStoredChangeFill();
  }, [profile]);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const response = await fetch("/api/v1/profile/address", {
      method: "POST",
      credentials: "include",
      body: new FormData(event.currentTarget),
    });
    if (!response.ok) {
      setError(await readError(response));
      return;
    }
    setDone(true);
    reload();
  }

  if (!profile) return error ? <p className="form-error">{error}</p> : null;
  return (
    <article className="card contact-card">
      <p className="page-back"><Link to="/profile">{t("backProfile")}</Link></p>
      <h1>{t("changeAddress")}</h1>
      {error ? <p className="form-error">{error}</p> : null}
      {done || profile.pendingAddress ? <p className="notice-wait">{t("submittedPending")}</p> : null}
      <form className="register-form" onSubmit={(event) => void onSubmit(event)}>
        <label>
          {t("district")}
          <select name="districtCode" defaultValue={profile.address.districtCode ?? ""}>
            <option value="">{t("districtChoose")}</option>
            {DISTRICTS.map((district) => (
              <option key={district.code} value={district.code}>{language ? district.en : district.zh}</option>
            ))}
          </select>
        </label>
        <label>
          {t("street")}
          <input name="street" defaultValue={profile.address.street ?? ""} placeholder={t("addressStreetHint")} />
        </label>
        <div className="grid-row">
          <label>{t("building")}<input name="building" defaultValue={profile.address.building ?? ""} placeholder={t("addressBuildingHint")} /></label>
          <label>{t("estate")} {t("optional")}<input name="estate" defaultValue={profile.address.estate ?? ""} placeholder={t("addressEstateHint")} /></label>
        </div>
        <div className="grid-row-3">
          <label>{t("block")}<input name="block" defaultValue={profile.address.block ?? ""} placeholder={t("addressBlockHint")} /></label>
          <label>{t("floor")}<input name="floor" defaultValue={profile.address.floor ?? ""} placeholder={t("addressFloorHint")} /></label>
          <label>{t("flat")}<input name="flat" defaultValue={profile.address.flat ?? ""} placeholder={t("addressFlatHint")} /></label>
        </div>
        <span className="helper-text">{t("addressEither")}</span>
        <span className="helper-text">{t("addressOrderHint")}</span>
        <label>
          {t("proofFiles")}
          <input name="proofs" type="file" accept="application/pdf,image/jpeg,image/png" multiple required />
        </label>
        <span className="helper-text">{t("proofHint")}</span>
        <button className="btn-primary" type="submit" disabled={Boolean(profile.pendingAddress)}>{t("submitRegistration")}</button>
      </form>
      {done ? (
        <div className="modal-backdrop">
          <div className="modal register-done">
            <h2>{t("addressDoneTitle")}</h2>
            <p>{t("addressDoneLead")}</p>
            <Link className="btn-primary" to="/profile">{t("addressDoneGo")}</Link>
          </div>
        </div>
      ) : null}
    </article>
  );
}
