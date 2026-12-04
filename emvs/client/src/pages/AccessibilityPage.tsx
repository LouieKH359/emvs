import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

export function AccessibilityPage() {
  const { t } = useTranslation();

  return (
    <article className="card">
      <p className="page-back">
        <Link to="/">{t("backHome")}</Link>
      </p>
      <h1>{t("accessibility")}</h1>
      <div className="note">
        <p>{t("accessibilityIntro")}</p>
        <p>{t("accessibilityKeyboard")}</p>
        <p>{t("accessibilityStatus")}</p>
        <p>{t("accessibilityContrast")}</p>
        <p>{t("accessibilityLimit")}</p>
      </div>
    </article>
  );
}
