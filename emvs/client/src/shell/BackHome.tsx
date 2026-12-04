import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

export function BackHome() {
  const { t } = useTranslation();
  return (
    <p className="page-back">
      <Link to="/">← {t("backHome")}</Link>
    </p>
  );
}
