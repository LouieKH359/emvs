import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type { ApiErrorBody } from "@emvs/shared";

type Preview = {
  person: { nameZh: string | null; nameEn: string; hkid: string; sex: "male" | "female"; birthDate: string };
  account: { phone: string | null; email: string | null };
  needsPassword: boolean;
};

async function readError(response: Response): Promise<string> {
  const body = (await response.json()) as ApiErrorBody;
  return document.documentElement.lang === "en" ? body.messageEn : body.messageZh;
}

export function IamBindPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get("token") ?? "";
  const [preview, setPreview] = useState<Preview | null>(null);
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void fetch(`/api/v1/iam-smart/bindings/${encodeURIComponent(token)}`)
      .then((response) => (response.ok ? response.json() : Promise.reject(response)))
      .then((body: Preview) => setPreview(body))
      .catch(() => setError(t("iamBindExpired")));
  }, [t, token]);

  async function submit(): Promise<void> {
    setBusy(true);
    setError("");
    const response = await fetch("/api/v1/iam-smart/bindings", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, password, confirm: true }),
    });
    setBusy(false);
    if (!response.ok) {
      setError(await readError(response));
      return;
    }
    document.body.classList.add("page-leave");
    window.setTimeout(() => {
      navigate("/profile");
      document.body.classList.remove("page-leave");
    }, 320);
  }

  const canSubmit = Boolean(password) && !busy;

  return (
    <article className="card login-card iam-bind-card">
      <p className="page-back"><Link to="/sign-in">{t("iamGoBack")}</Link></p>
      <h1>{t("iamBindTitle")}</h1>
      <p>{t("iamBindLead")}</p>

      {preview ? (
        <section className="form-section bind-password-only">
          <p className="muted bind-hkid-line">
            {preview.person.hkid} · {preview.person.nameZh ?? preview.person.nameEn}
          </p>
          <label className="bind-password-label">
            {t("bindPassword")}
            <input
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              type="password"
              autoComplete="current-password"
              autoFocus
            />
          </label>
          <p className="muted">{t("iamBindPasswordHint")}</p>
        </section>
      ) : null}

      {error ? <p className="form-error">{error}</p> : null}

      <div className="bind-actions">
        <button className="btn-primary" type="button" disabled={!canSubmit} onClick={() => void submit()}>
          {t("iamBindSubmit")}
        </button>
      </div>
    </article>
  );
}
