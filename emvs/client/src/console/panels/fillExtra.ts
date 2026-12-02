/**
 * 分區二「本頁」用的填值原語。
 *
 * 做法沿用 `fillRegistration.ts`、`fillProfile.ts` 等既有工具：按 `[name="..."]`
 * 找欄位，用原型上的 value setter 設值，再送出 `input` 與 `change`。
 * 這裡只動欄位，不按下提交、確認、通過、拒絕等按鈕（TL-01）。
 */

type FieldElement = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** 參選申請頁的兩個政綱 textarea 沒有 name，只能靠所在表單和次序定位。 */
const MANIFESTO_ROOT = ".candidacy-form";

function elementOf(name: string): FieldElement | null {
  return document.querySelector<FieldElement>(`[name="${name}"]`);
}

export function hasField(name: string): boolean {
  return elementOf(name) !== null;
}

/** 這幾個欄位之中，頁面上實際存在哪幾個。 */
export function presentFields(names: readonly string[]): string[] {
  return names.filter((name) => hasField(name));
}

/** 設一個欄位的值；找不到欄位就回 false。 */
export function setField(name: string, value: string): boolean {
  const field = elementOf(name);
  if (!field) return false;
  const prototype =
    field instanceof HTMLSelectElement
      ? HTMLSelectElement.prototype
      : field instanceof HTMLTextAreaElement
        ? HTMLTextAreaElement.prototype
        : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(prototype, "value")?.set?.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

/**
 * 勾選或取消一個 checkbox，用選擇器指定。
 * 受控的 checkbox 只認 click，直接改 checked 不會觸發 React 的 onChange。
 */
export function setToggle(selector: string, checked: boolean): boolean {
  const box = document.querySelector<HTMLInputElement>(selector);
  if (!box || box.type !== "checkbox") return false;
  if (box.checked !== checked) box.click();
  return true;
}

/** 選一個 radio；同組其他選項由瀏覽器自己取消。 */
export function setChoice(name: string, value: string): boolean {
  const option = document.querySelector<HTMLInputElement>(
    `input[type="radio"][name="${name}"][value="${value}"]`,
  );
  if (!option) return false;
  if (!option.checked) option.click();
  return true;
}

/** 把 `A123456(7)` 拆成登記頁的三個欄位；格式不對就回 null。 */
export function hkidParts(
  hkid: string,
): { prefix: string; digits: string; check: string } | null {
  const match = /^([A-Z]{1,2})(\d{6})\(([\dA])\)$/.exec(
    hkid.trim().toUpperCase(),
  );
  if (!match) return null;
  return { prefix: match[1], digits: match[2], check: match[3] };
}

export function fillHkid(hkid: string): boolean {
  const parts = hkidParts(hkid);
  if (!parts) return false;
  const wrote = [
    setField("hkidPrefix", parts.prefix),
    setField("hkidDigits", parts.digits),
    setField("hkidCheck", parts.check),
  ];
  return wrote.every(Boolean);
}

export function manifestoCount(): number {
  return document.querySelectorAll(`${MANIFESTO_ROOT} textarea`).length;
}

/** 第 index 個政綱 textarea（0 中文、1 英文）。 */
export function fillManifesto(index: number, value: string): boolean {
  const area = document.querySelectorAll<HTMLTextAreaElement>(
    `${MANIFESTO_ROOT} textarea`,
  )[index];
  if (!area) return false;
  Object.getOwnPropertyDescriptor(
    HTMLTextAreaElement.prototype,
    "value",
  )?.set?.call(area, value);
  area.dispatchEvent(new Event("input", { bubbles: true }));
  return true;
}
