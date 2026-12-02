import { useTranslation } from "react-i18next";

export function AccessibilityPage() {
  const { t } = useTranslation();

  return (
    <article className="card">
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
