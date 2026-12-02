type FillKind = "voter" | "wrong" | "admin";

function setField(name: string, value: string): void {
  const field = document.querySelector<HTMLInputElement>(`[name="${name}"]`);
  if (!field) return;
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  setter?.call(field, value);
  field.dispatchEvent(new Event("input", { bubbles: true }));
  field.dispatchEvent(new Event("change", { bubbles: true }));
}

function setHkid(prefix: string, digits: string, check: string): void {
  setField("hkidPrefix", prefix);
  setField("hkidDigits", digits);
  setField("hkidCheck", check);
}

export function fillSignIn(kind: FillKind): void {
  const path = kind === "admin" ? "/admin/sign-in" : "/sign-in";
  if (window.location.pathname !== path) {
    window.sessionStorage.setItem("emvs.fillSignIn", kind);
    window.location.assign(path);
    return;
  }
  if (kind === "admin") {
    setField("accountName", "admin");
    setField("password", "Admin123!");
    return;
  }
  setHkid("A", "123456", "7");
  setField("password", kind === "wrong" ? "Wrongpass1!" : "Password1!");
}

export function applyStoredSignInFill(): void {
  const kind = window.sessionStorage.getItem("emvs.fillSignIn");
  if (kind === "voter" || kind === "wrong" || kind === "admin") {
    window.sessionStorage.removeItem("emvs.fillSignIn");
    fillSignIn(kind);
  }
}
