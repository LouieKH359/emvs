import { openBrowser, newSession, closeDb, makeHkid } from "./harness.mjs";

const browser = await openBrowser();
const s = await newSession(browser);
const p = s.page;
const digits = "712345";
const hkid = makeHkid("Y", digits);
await s.goto("/register");
await p.fill("#name-en", "UI Register");
await p.fill("#name-zh", "介面註冊");
await p.fill('[name="hkidPrefix"]', "Y");
await p.fill('[name="hkidDigits"]', digits);
await p.fill('[name="hkidCheck"]', hkid.slice(-2, -1));
await p.locator('input[name="sex"][value="male"]').check();
await p.fill("#birth-date", "1990-01-01");
await p.fill("#phone", "51234567");
console.log("phone value:", await p.inputValue("#phone"));
const buttons = await p.locator("button").evaluateAll((nodes) =>
  nodes.map((n) => ({ text: n.textContent.trim(), disabled: n.disabled })),
);
console.log(buttons.filter((b) => b.text.includes("發送") || b.text.includes("驗證")));
const errors = await p.locator("text=/格式|不正確|請輸入/").allTextContents();
console.log("errors:", errors);
await s.close();
await browser.close();
await closeDb();
