const PROOF = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="),
  (char) => char.charCodeAt(0),
);

function setField(name: string, value: string): void {
  const field = document.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`);
  if (!field) return;
  const prototype = field instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  setter?.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
}

function setProof(): void {
  const input = document.querySelector<HTMLInputElement>('input[name="proofs"]');
  if (!input) return;
  const file = new File([PROOF], "proof.png", { type: "image/png" });
  const transfer = new DataTransfer();
  transfer.items.add(file);
  input.files = transfer.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

export function fillNameChange(): void {
  if (window.location.pathname !== "/profile/name") {
    window.sessionStorage.setItem("emvs.fillChange", "name");
    window.location.assign("/profile/name");
    return;
  }
  setField("nameEn", "CHAN Tai Tung");
  setField("nameZh", "陳大同");
  setProof();
}

export function fillAddressChange(): void {
  if (window.location.pathname !== "/profile/address") {
    window.sessionStorage.setItem("emvs.fillChange", "address");
    window.location.assign("/profile/address");
    return;
  }
  setField("districtCode", "ST");
  setField("flat", "3");
  setField("floor", "15");
  setField("building", "沙田中心");
  setField("street", "沙田正街1號");
  setProof();
}

export function applyStoredChangeFill(): void {
  const kind = window.sessionStorage.getItem("emvs.fillChange");
  if (kind !== "name" && kind !== "address") return;
  window.sessionStorage.removeItem("emvs.fillChange");
  if (kind === "name") fillNameChange();
  else fillAddressChange();
}
