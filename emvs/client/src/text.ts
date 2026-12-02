export function pick(language: string, zh: string, en: string): string {
  return language.startsWith("en") ? en : zh;
}

export function formatWhen(language: string, value: string | null): string {
  if (!value) return "";
  return new Intl.DateTimeFormat(language.startsWith("en") ? "en-HK" : "zh-HK", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Hong_Kong",
  }).format(new Date(value));
}
