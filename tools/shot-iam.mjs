import { createRequire } from "node:module";
import { resolve } from "node:path";

const requireProfile = createRequire("C:/Users/louie/.dsh/profiles/desktop/node_modules/noop.js");
const { chromium } = requireProfile("playwright");

const out = resolve(import.meta.dirname, "../.tmp/iam-scanned.png");
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage({ viewport: { width: 1120, height: 700 }, locale: "zh-HK" });
await page.goto("http://localhost:5173/iam-smart", { waitUntil: "networkidle" });
await page.evaluate(() => localStorage.setItem("emvs.language", "zh-Hant"));
await page.reload({ waitUntil: "networkidle" });
await sleep(600);

if ((await page.locator(".console-square-button").count()) > 0) {
  await page.locator(".console-square-button").click();
  await sleep(300);
}
await page.evaluate(() => {
  const target = Array.from(document.querySelectorAll(".console-load")).find((item) =>
    (item.textContent ?? "").includes("掃描目前的二維碼"),
  );
  target?.click();
});
await sleep(2200);
await page.screenshot({ path: out });
console.log("saved", out);
await browser.close();
