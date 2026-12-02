import { openBrowser, newSession, closeDb, registerThroughUi, makeHkid } from "./harness.mjs";

const browser = await openBrowser();
const session = await newSession(browser);
const page = session.page;
const digits = "712345";
const hkid = makeHkid("Y", digits);
const spec = {
  nameEn: "UI Register",
  nameZh: "介面註冊",
  hkidPrefix: "Y",
  hkidDigits: digits,
  hkidCheck: hkid.slice(-2, -1),
  phone: "51234567",
  email: "ui.debug@example.test",
  password: "Test1!pass",
  districtCode: "CW",
};
page.on("response", async (response) => {
  if (response.url().includes("verification-codes")) {
    console.log("RESP", response.status(), response.url(), await response.text().catch(() => ""));
  }
});
try {
  await registerThroughUi(session, spec);
  console.log("registerThroughUi ok");
} catch (error) {
  console.log("registerThroughUi failed:", error.message);
  const phone = await page.inputValue("#phone");
  const code = await page.inputValue('[data-code="phone"]');
  const buttons = await page.locator("button").evaluateAll((nodes) => nodes.map((n) => n.textContent.trim()));
  console.log({ phone, code, buttons });
  await session.shot("debug-register");
}
await session.close();
await browser.close();
await closeDb();

