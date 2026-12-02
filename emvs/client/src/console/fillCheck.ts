function setField(name: string, value: string): void {
  const field = document.querySelector<HTMLInputElement>(`[name="${name}"]`);
  if (!field) return;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
}

export function fillCheckContact(channel: "phone" | "email"): void {
  if (window.location.pathname !== "/check") {
    window.sessionStorage.setItem("emvs.fillCheck", channel);
    window.location.assign("/check");
    return;
  }
  if (channel === "phone") setField("phone", "92345678");
  else setField("email", "chan.updated@example.com");
}

export function applyStoredCheckFill(): void {
  const channel = window.sessionStorage.getItem("emvs.fillCheck");
  if (channel !== "phone" && channel !== "email") return;
  window.sessionStorage.removeItem("emvs.fillCheck");
  fillCheckContact(channel);
}
