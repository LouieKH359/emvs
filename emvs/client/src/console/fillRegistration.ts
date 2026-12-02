import { currentCodes } from "./shownCodes";
import { hkidCheckCharacter } from "@emvs/shared";

type FillKind = "valid" | "bad-test" | "duplicate";

function setField(name: string, value: string): void {
  const field = document.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`);
  if (!field) return;
  const prototype = field instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  setter?.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
}

function setHkid(prefix: string, digits: string, check: string): void {
  setField("hkidPrefix", prefix);
  setField("hkidDigits", digits);
  setField("hkidCheck", check);
}

function checkSex(value: "male" | "female"): void {
  const input = document.querySelector<HTMLInputElement>(`input[name="sex"][value="${value}"]`);
  if (input) input.checked = true;
}

export function fillRegistration(kind: FillKind): void {
  if (window.location.pathname !== "/register") {
    window.sessionStorage.setItem("emvs.fillRegistration", kind);
    window.location.assign("/register");
    return;
  }
  const stamp = String(Date.now());
  const suffix = stamp.slice(-6);
  if (kind === "valid") {
    setField("nameEn", "LEE SIU LING");
    setField("nameZh", "李小玲");
    setHkid("Z", suffix, hkidCheckCharacter("Z", suffix) ?? "0");
    setField("birthDate", "1990-04-18");
    checkSex("female");
  } else if (kind === "bad-test") {
    setField("nameEn", "CHAN TAI MAN");
    setField("nameZh", "陳大文");
    setHkid("A", "123456", "7");
    setField("birthDate", "1999-01-01");
    checkSex("male");
  } else {
    setField("nameEn", "LEE SIU LING");
    setField("nameZh", "李小玲");
    setHkid("B", "234567", "1");
    setField("birthDate", "1975-06-15");
    checkSex("female");
  }
  setField("phone", `9${stamp.slice(-7)}`);
  setField("email", `lee${suffix}@example.com`);
  setField("districtCode", "CW");
  setField("building", "Example Building");
  setField("street", "Queen's Road Central");
  setField("password", "Password1!");
  setField("passwordConfirm", "Password1!");
}

export function fillShownCode(): void {
  const codes = currentCodes();
  for (const item of codes) setField(`${item.channel}Code`, item.code);
  // 密碼登入的「輸入驗證碼」頁只有一格 name="code"，這裡一併填。
  const latest = codes[codes.length - 1];
  const single = document.querySelector<HTMLInputElement>('[name="code"]');
  if (latest && single) {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
    setter?.call(single, latest.code);
    single.dispatchEvent(new Event("input", { bubbles: true }));
  }
}

export function applyStoredRegistrationFill(): void {
  const kind = window.sessionStorage.getItem("emvs.fillRegistration");
  if (kind === "valid" || kind === "bad-test" || kind === "duplicate") {
    window.sessionStorage.removeItem("emvs.fillRegistration");
    fillRegistration(kind);
  }
}
