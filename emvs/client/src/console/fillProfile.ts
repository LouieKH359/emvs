function setField(name: string, value: string): void {
  const field = document.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`);
  if (!field) return;
  const prototype = field instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  setter?.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
}

export function scanCurrentCode(): void {
  const image = document.querySelector<HTMLImageElement>("[data-iam-url]");
  const url = image?.dataset.iamUrl;
  if (url) {
    window.open(url, "_blank");
    return;
  }
  window.location.assign("/iam-smart");
}

export function fillProfile(): void {
  if (window.location.pathname !== "/iam-smart/profile") {
    window.sessionStorage.setItem("emvs.fillProfile", "1");
    window.location.assign("/iam-smart/profile");
    return;
  }
  const suffix = String(Date.now()).slice(-7);
  setField("phone", `9${suffix}`);
  setField("email", `lee${suffix}@example.com`);
  setField("districtCode", "CW");
  setField("building", "Example Building");
  setField("street", "Queen's Road Central");
  setField("password", "Password1!");
  setField("passwordConfirm", "Password1!");
}

export function applyStoredProfileFill(): void {
  if (window.sessionStorage.getItem("emvs.fillProfile") === "1") {
    window.sessionStorage.removeItem("emvs.fillProfile");
    fillProfile();
  }
}
