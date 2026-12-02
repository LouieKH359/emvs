import { chromium } from "playwright-core";

const browser = await chromium.connectOverCDP("http://127.0.0.1:9222");
const context = browser.contexts()[0] ?? (await browser.newContext());
const page = await context.newPage();
await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded" });
await page.waitForTimeout(1500);
console.log("title:", await page.title());
console.log("body:", (await page.locator("body").innerText()).slice(0, 400));
await page.close();
await browser.close();
