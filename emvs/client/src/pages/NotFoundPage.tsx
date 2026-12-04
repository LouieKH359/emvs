import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

export function NotFoundPage() {
  const { t } = useTranslation();
  return (
    <article className="card not-found">
      <p className="eyebrow">404</p>
      <h1>{t("notFoundTitle")}</h1>
      <p className="lead">{t("notFoundLead")}</p>
      <p className="row-actions">
        <Link className="btn-primary" to="/">
          {t("notFoundHome")}
        </Link>
        <Link className="btn-secondary" to="/announcements">
          {t("notices")}
        </Link>
        <Link className="btn-secondary" to="/check">
          {t("checkTitle")}
        </Link>
      </p>
    </article>
  );
}
