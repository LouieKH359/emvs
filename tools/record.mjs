// 把浏览器页面录成 GIF：Playwright 开系统 Chrome → CDP screencast 收帧 → gifenc 编码。
// node tools/record.mjs register        （HEADED=1 可以看着它跑）
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const requireProfile = createRequire("C:/Users/louie/.dsh/profiles/desktop/node_modules/noop.js");
const requireLocal = createRequire(import.meta.url);
const { chromium } = requireProfile("playwright");
const { PNG } = requireLocal("pngjs");
const { GIFEncoder, quantize, applyPalette } = requireLocal("gifenc");

const clip = process.argv[2] ?? "register";
const outFile = resolve(import.meta.dirname, "../ppt/gif", `08-${clip}.gif`);
mkdirSync(dirname(outFile), { recursive: true });

const frames = [];
let recording = false;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function openConsole(page) {
  const state = await page.evaluate(() => document.querySelector(".console-note")?.className ?? "none");
  if (state.includes("console-square")) await page.locator(".console-square-button").click();
  await sleep(200);
  await page.evaluate(() => {
    const panel = document.querySelector(".console-note");
    if (panel) panel.style.visibility = "hidden";
  });
}

async function clickConsole(page, text) {
  const hit = await page.evaluate((label) => {
    const target = Array.from(document.querySelectorAll(".console-load")).find((item) =>
      (item.textContent ?? "").includes(label),
    );
    if (!target) return false;
    target.click();
    return true;
  }, text);
  if (!hit) throw new Error(`console button not found: ${text}`);
  await sleep(110);
}

async function clearAndType(page, selector, text, delay = 40, skipScroll = false) {
  // 只有这一格不在可读范围时才滑动：同一区块的几个字段不会各滑一次。
  if (!skipScroll) {
    const needsScroll = await page.evaluate((target) => {
      const field = document.querySelector(target);
      if (!field) return false;
      const box = field.getBoundingClientRect();
      return box.top < 96 || box.bottom > window.innerHeight - 48;
    }, selector);
    if (needsScroll) {
      await page.evaluate((target) => {
        document.querySelector(target)?.scrollIntoView({ behavior: "smooth", block: "center" });
      }, selector);
      await sleep(340);
    }
  }
  const field = page.locator(selector).first();
  await field.click();
  await field.press("Control+A");
  await field.press("Delete");
  if (text) await field.pressSequentially(text, { delay: Math.max(12, Math.round(delay * 0.5)) });
}

const headed = process.env.HEADED === "1";
const browser = await chromium.launch({ channel: "chrome", headless: !headed, slowMo: headed ? 120 : 0 });
const context = await browser.newContext({
  viewport: { width: 1120, height: 630 },
  deviceScaleFactor: 1,
  locale: "zh-HK",
});
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
cdp.on("Page.screencastFrame", async (event) => {
  if (recording) frames.push({ at: Date.now(), data: Buffer.from(event.data, "base64") });
  await cdp.send("Page.screencastFrameAck", { sessionId: event.sessionId }).catch(() => {});
});

try {
  await page.goto("http://localhost:5173/register", { waitUntil: "networkidle" });
  await page.evaluate(() => {
    try {
      localStorage.setItem("emvs.language", "zh-Hant");
    } catch {}
  });
  await page.reload({ waitUntil: "networkidle" });

  // 取一組合法的身份證號碼，然後把表單清空，之後全部按順序重打。
  await openConsole(page);
  await clickConsole(page, "填入註冊資料");
  await sleep(400);
  const hkid = await page.evaluate(() => ({
    prefix: document.querySelector("[name=hkidPrefix]").value,
    digits: document.querySelector("[name=hkidDigits]").value,
    check: document.querySelector("[name=hkidCheck]").value,
  }));
  await page.evaluate(() => {
    document.querySelectorAll("form input").forEach((input) => {
      if (input.type === "radio" || input.type === "checkbox") return;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(input, "");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const select = document.querySelector('select[name="districtCode"]');
    if (select) {
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(select, "");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
    window.scrollTo({ top: 0 });
  });
  await sleep(700);

  await cdp.send("Page.startScreencast", { format: "png", maxWidth: 1120, maxHeight: 630, everyNthFrame: 1 });
  recording = true;
  await sleep(350);

  // 1 姓名
  await clearAndType(page, "#name-en", "LEE SIU LING", 38);
  await clearAndType(page, "#name-zh", "李小玲", 55);
  // 2 身份證
  await clearAndType(page, '[name="hkidPrefix"]', hkid.prefix, 55);
  await clearAndType(page, '[name="hkidDigits"]', hkid.digits, 80);
  await clearAndType(page, '[name="hkidCheck"]', hkid.check, 100);
  // 3 性別與出生日期
  await page.locator('input[name="sex"][value="female"]').check();
  await clearAndType(page, "#birth-date", "18041990", 45);
  await sleep(150);

  // 4 電話與驗證碼（順序在表上，不來回捲）
  await clearAndType(page, "#phone", "91234567", 45);
  await page.locator("form button", { hasText: "發送驗證碼" }).first().click();
  await sleep(300);
  await clickConsole(page, "填入驗證碼");
  await sleep(220);
  await page.locator("form button").filter({ hasText: /^驗證$/ }).first().click();
  await sleep(420);

  // 5 電郵與驗證碼
  await clearAndType(page, "#email", "lee.siuling@example.com", 32);
  await page.locator("form button", { hasText: "發送驗證碼" }).first().click();
  await sleep(300);
  await clickConsole(page, "填入驗證碼");
  await sleep(220);
  await page.locator("form button").filter({ hasText: /^驗證$/ }).first().click();
  await sleep(420);

  // 6 住址
  // 住址這一區要先平滑滑下去，不能直接跳。
  await page.evaluate(() => {
    document.querySelector("#district")?.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  await sleep(460);
  await page.selectOption("#district", "CW");
  await clearAndType(page, "#building", "Example Building", 32);
  await clearAndType(page, "#street", "Queen's Road Central", 32);
  await sleep(200);

  // 7 密碼
  await clearAndType(page, "#password", "Password1!", 85);
  await clearAndType(page, "#password-confirm", "Password1!", 45, true);
  await sleep(260);

  // 8 提交，停在目標頁
  await page.locator('button[type="submit"]').click();
  // 註冊成功的二次彈窗：停一秒再按「進入主頁」。
  await page.locator(".register-done").waitFor({ state: "visible", timeout: 12000 });
  await sleep(1000);
  await page.locator(".register-done .btn-primary").click();
  await page.waitForURL("**/ballots", { timeout: 12000 }).catch(() => {});
  await sleep(700);
  // screencast 只在画面变化时送帧，落地页不动会缺尾帧，这里补拍两张。
  frames.push({ at: Date.now(), data: await page.screenshot({ type: "png" }) });
  await sleep(700);
  frames.push({ at: Date.now(), data: await page.screenshot({ type: "png" }) });
  await sleep(200);

  recording = false;
  await cdp.send("Page.stopScreencast").catch(() => {});
  console.log(
    "after submit:",
    JSON.stringify(
      await page.evaluate(() => ({
        url: location.pathname,
        error: document.querySelector(".form-error")?.textContent ?? null,
      })),
    ),
  );
} finally {
  await browser.close();
}

if (!frames.length) throw new Error("no frames captured");

const FPS = 12;
const step = 1000 / FPS;
const first = frames[0].at;
const last = frames[frames.length - 1].at;
const total = Math.max(1, Math.round((last - first) / step) + 1);
const picked = [];
let cursor = 0;
for (let index = 0; index < total; index += 1) {
  const target = first + index * step;
  while (cursor + 1 < frames.length && frames[cursor + 1].at <= target) cursor += 1;
  picked.push(frames[cursor]);
}

const gif = GIFEncoder();
let dumpIndex = 0;
for (const frame of picked) {
  if (process.env.DUMP && (dumpIndex % 22 === 0 || dumpIndex === picked.length - 1)) {
    writeFileSync(resolve(import.meta.dirname, `frame-${String(dumpIndex).padStart(3, "0")}.png`), frame.data);
  }
  dumpIndex += 1;
  const png = PNG.sync.read(frame.data);
  const rgba = new Uint8Array(png.data.buffer, png.data.byteOffset, png.data.length);
  const palette = quantize(rgba, 128, { format: "rgb565" });
  gif.writeFrame(applyPalette(rgba, palette, "rgb565"), 1120, 630, { palette, delay: Math.round(step) });
}
gif.finish();
const bytes = Buffer.from(gif.bytes());
writeFileSync(outFile, bytes);
console.log(JSON.stringify({ frames: picked.length, seconds: Math.round((picked.length / FPS) * 10) / 10, bytes: bytes.length }));
