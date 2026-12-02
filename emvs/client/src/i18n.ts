import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import en from "./locales/en.json";
import zhHant from "./locales/zh-Hant.json";

const storageKey = "emvs.language";
const stored = window.localStorage.getItem(storageKey);
const initialLanguage = stored === "en" || stored === "zh-Hant" ? stored : "zh-Hant";

void i18n.use(initReactI18next).init({
  resources: {
    "zh-Hant": { translation: zhHant },
    en: { translation: en },
  },
  lng: initialLanguage,
  fallbackLng: "zh-Hant",
  interpolation: { escapeValue: false },
});

i18n.on("languageChanged", (language) => {
  window.localStorage.setItem(storageKey, language);
  document.documentElement.lang = language === "en" ? "en" : "zh-Hant";
  document.title =
    language === "en"
      ? "Election Management and Voting System"
      : "電子選舉管理與投票系統";
});

document.documentElement.lang = initialLanguage === "en" ? "en" : "zh-Hant";
document.title =
  initialLanguage === "en"
    ? "Election Management and Voting System"
    : "電子選舉管理與投票系統";

export { i18n };
