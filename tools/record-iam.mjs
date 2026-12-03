// 智方便兩段：node tools/record-iam.mjs login|register   （HEADED=1 可看）
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const requireProfile = createRequire("C:/Users/louie/.dsh/profiles/desktop/node_modules/noop.js");
const requireLocal = createRequire(import.meta.url);
const { chromium } = requireProfile("playwright");
const { PNG } = requireLocal("pngjs");
const { GIFEncoder, quantize, applyPalette } = requireLocal("gifenc");

const arg = process.argv[2];
const mode = arg === "bindresult" ? "bindresult" : arg === "login" ? "login" : arg === "bind" ? "bind" : arg === "password" ? "password" : arg === "name" ? "name" : arg === "address" ? "address" : "register";
const outFile = mode === "password"
  ? resolve(import.meta.dirname, "../ppt/gif/08-password.gif")
  : mode === "name"
    ? resolve(import.meta.dirname, "../ppt/gif/09-name.gif")
    : mode === "address"
      ? resolve(import.meta.dirname, "../ppt/gif/09-address.gif")
      : mode === "bindresult"
        ? resolve(import.meta.dirname, "../ppt/gif/09-bind-result.gif")
      : resolve(import.meta.dirname, `../ppt/gif/08-iamsmart-${mode}.gif`);
mkdirSync(dirname(outFile), { recursive: true });

const frames = [];
let recording = false;
let promptAt = 0;
let clipStart = 0;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function openConsole(page) {
  const state = await page.evaluate(() => document.querySelector(".console-note")?.className ?? "none");
  if (state.includes("console-square")) await page.locator(".console-square-button").click();
  await sleep(220);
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
  await sleep(140);
}

async function type(page, selector, text, delay = 40) {
  await page.evaluate((target) => {
    document.querySelector(target)?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, selector);
  await sleep(520);
  const field = page.locator(selector).first();
  await field.click();
  await field.press("Control+A");
  await field.press("Delete");
  await field.pressSequentially(text, { delay });
}

const headed = process.env.HEADED === "1";
const browser = await chromium.launch({ channel: "chrome", headless: !headed, slowMo: headed ? 120 : 0 });
const context = await browser.newContext({
  viewport: { width: 1120, height: 630 },
  deviceScaleFactor: 1,
  locale: "zh-HK",
});
const page = await context.newPage();
await context.addInitScript(() => {
  document.addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    if (sessionStorage.getItem("hideDock") === "1") {
      style.textContent = ".console-note,.console-square-button{display:none!important}";
      document.head.appendChild(style);
    }
  });
});
let lastCode = "";
page.on("response", (response) => {
  if (response.url().includes("iam-smart/codes")) {
    response.json().then((body) => {
      if (body && body.code) {
        lastCode = body.code;
        console.log("ISSUE", response.request().postData(), "->", body.channel, body.code);
      }
    }).catch(() => {});
  }
  if (response.url().includes("iam-smart/codes") && response.ok()) {
    response.json().then((body) => {
      if (body && body.code) lastCode = body.code;
    }).catch(() => {});
  }
});
const cdp = await context.newCDPSession(page);
cdp.on("Page.screencastFrame", async (event) => {
  if (recording) frames.push({ at: Date.now(), data: Buffer.from(event.data, "base64") });
  await cdp.send("Page.screencastFrameAck", { sessionId: event.sessionId }).catch(() => {});
});

try {
  await page.goto("http://localhost:5173/sign-in", { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.setItem("emvs.language", "zh-Hant"));
  await page.reload({ waitUntil: "networkidle" });
  await openConsole(page);
  await sleep(500);

  await cdp.send("Page.startScreencast", { format: "png", maxWidth: 1120, maxHeight: 630, everyNthFrame: 1 });
  recording = mode !== "name" && mode !== "address" && mode !== "bindresult";
  await sleep(600);

  if (mode === "bindresult") {
    await clickConsole(page, "填入一般登入");
    await sleep(600);
    await page.locator("button[type=submit]").click();
    await sleep(900);
    const sendBtn = page.getByRole("button", { name: /發送/ }).first();
    if ((await sendBtn.count()) > 0) { await sendBtn.click(); await sleep(600); }
    await clickConsole(page, "填入驗證碼");
    await sleep(800);
    await page.locator("button[type=submit]").click();
    await page.waitForURL("**/ballots", { timeout: 9000 }).catch(() => {});
    await page.goto("http://localhost:5173/profile", { waitUntil: "networkidle" });
    await page.waitForSelector(".bind-state", { timeout: 12000 });
    await page.evaluate(() => { const d = document.querySelector(".console-note") ?? document.querySelector(".console-square-button"); if (d instanceof HTMLElement) d.style.display = "none"; });
    await page.evaluate(() => document.querySelector(".bind-state")?.scrollIntoView({ behavior: "smooth", block: "center" }));
    await sleep(600);
    // 這一段只要一動不動的「已綁定」，用截圖釘住尾段。
    clipStart = Date.now();
    recording = true;
    await sleep(700);
    recording = false;
    frames.push({ at: Date.now(), data: await page.screenshot({ type: "png" }) });
    await sleep(1100);
    frames.push({ at: Date.now(), data: await page.screenshot({ type: "png" }) });
    await sleep(1100);
    frames.push({ at: Date.now(), data: await page.screenshot({ type: "png" }) });
  } else if (mode === "name" || mode === "address") {
    // 登入那段不錄，只錄改名本身
    recording = false;
    await clickConsole(page, "填入一般登入");
    await sleep(650);
    await page.locator('button[type="submit"]').click();
    await sleep(1000);
    const send = page.getByRole("button", { name: /發送/ }).first();
    if ((await send.count()) > 0) {
      await send.click();
      await sleep(650);
    }
    await clickConsole(page, "填入驗證碼");
    await sleep(850);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL("**/ballots", { timeout: 9000 }).catch(() => {});
    await page.goto(`http://localhost:5173/profile/${mode}`, { waitUntil: "networkidle" });
    await page.waitForSelector(mode === "address" ? '[name="districtCode"]' : '[name="nameZh"]', { timeout: 12000 });
    await page.evaluate(() => {
      const dock = document.querySelector(".console-note") ?? document.querySelector(".console-square-button");
      if (dock instanceof HTMLElement) dock.style.display = "none";
    });
    await sleep(500);
    recording = true;
    await sleep(200);
    await page.evaluate(() => sessionStorage.setItem("hideDock", "1"));
    await page.addStyleTag({ content: ".console-note,.console-square-button{display:none!important}" });
    frames.length = 0;
    recording = true;
    await sleep(400);
    if (mode === "address") {
      await page.selectOption('[name="districtCode"]', "WC");
      await sleep(420);
      await type(page, '[name="flat"]', "8A", 70);
      await type(page, '[name="building"]', "Example Mansion", 32);
      await type(page, '[name="street"]', "18 Hennessy Road", 32);
    } else {
      await type(page, '[name="nameZh"]', "陳大民", 120);
      await type(page, '[name="nameEn"]', "CHAN Tai Man", 70);
    }
    await page.evaluate(() => document.querySelector('[name="proofs"]')?.scrollIntoView({ behavior: "smooth", block: "center" }));
    await sleep(520);
    await page.setInputFiles('[name="proofs"]', resolve(import.meta.dirname, "../.tmp/proof.png"));
    const attached = await page.locator('[name="proofs"]').evaluate((el) => el.files?.length ?? 0);
    if (attached !== 1) throw new Error(`proof not attached (${attached})`);
    await sleep(700);
    await page.getByRole("button", { name: /提交|送出|儲存|保存/ }).first().click();
    await sleep(650);
    if (mode === "address") {
      await page.waitForSelector(".register-done", { timeout: 8000 }).catch(() => {});
      await sleep(1100);
      await page.getByRole("link", { name: /回到個人資料|Back to profile/ }).click().catch(() => {});
      await sleep(1200);
    } else {
      await sleep(900);
    }
  } else if (mode === "password") {
    // 密碼登入：操作枱填一組可用帳戶 → 提交 → 首次登入要驗證碼 → 提交 → 表決列表
    await clickConsole(page, "填入一般登入");
    await sleep(700);
    await page.locator('button[type="submit"]').click();
    await sleep(1100);
    // 驗證碼頁要先按「發送驗證碼」，操作枱才會拿到碼。
    const send = page.getByRole("button", { name: /發送驗證碼|發送/ }).first();
    if ((await send.count()) > 0) {
      await send.click();
      await sleep(700);
    }
    await clickConsole(page, "填入驗證碼");
    await sleep(900);
    await page.locator('button[type="submit"]').click();
    await sleep(900);
    if (page.url().includes("verify")) {
      await clickConsole(page, "填入驗證碼");
      await sleep(700);
      await page.locator('button[type="submit"]').click();
    }
  } else {
  // 從普通登入點進智方便
  await page.locator('a[href*="iam-smart"]').first().click();
  await page.waitForSelector("img[data-iam-url]", { timeout: 12000 });
  // 二維碼比一屏高，先平滑往下滑一點，才看得完整。
  await page.evaluate(() => window.scrollBy({ top: 108, behavior: "smooth" }));
  await sleep(900);
  const confirmUrl = await page.getAttribute("img[data-iam-url]", "data-iam-url");

  // 操作枱模擬「掃描」
  await clickConsole(page, "掃描目前的二維碼");
  await sleep(900);

  // 綁定段：掃碼完成（二維碼已蓋上「已掃描」）才開錄；工具自己的確認框不入鏡。
  if (mode === "bind") {
    await page.evaluate(() => sessionStorage.setItem("hideDock", "1"));
    await page.addStyleTag({ content: ".console-note,.console-square-button{display:none!important}" });
    frames.length = 0;
    recording = true;
    await sleep(700);
  }

  // 在另一個分頁完成確認
  const confirm = await context.newPage();
  await confirm.goto(confirmUrl, { waitUntil: "networkidle" });
  await confirm.waitForSelector(".iam-choice", { timeout: 12000 });
  await sleep(500);
  const candidates = confirm.locator(".iam-choices .iam-choice");
  const count = await candidates.count();
  const wanted = mode === "login" ? "張俊傑" : mode === "bind" ? "林可兒" : "陳大文";
  if (wanted) { await confirm.locator(".iam-choice", { hasText: wanted }).first().click(); } else { await candidates.nth(count - 3).click(); }
  await sleep(400);
  await confirm.locator('button[type="submit"]').click();
  await sleep(900);
  await confirm.close();

  // 第一頁會顯示「已確認」再淡出
  if (mode !== "bind") {
    await page.waitForFunction(() => document.querySelector(".qr-wrap.is-done") !== null, { timeout: 15000 });
    await sleep(250);
    // 綠勾先錄到，接著停錄；轉場那一下是白頁，等表單畫好再開，GIF 就會停在綠勾上。
    recording = false;
    await sleep(600);
  } else {
    await page.waitForFunction(() => document.querySelector(".not-bound-box") !== null, { timeout: 15000 });
    await sleep(900);
    // 綁定段前面的登入與掃碼不要進 GIF，等提示框出現才開始錄。
  }

  page.on("response", (response) => { if (response.url().includes("iam-smart/profile")) response.text().then((body) => console.log("profile POST:", response.status(), body.slice(0, 160))); });
  page.on("response", (response) => {
    if (response.url().includes("verification-codes")) {
      const req = response.request().postData() ?? "";
      response.text().then((body) => console.log("VCODE", response.status(), req.slice(0, 120), "->", body.slice(0, 160)));
    }
  });
  if (mode === "bind") {
    await page.waitForSelector(".not-bound-box", { timeout: 15000 });
    promptAt = Date.now();
    await sleep(700);
    await page.locator(".not-bound-actions a.btn-primary").click();
    await page.waitForURL("**/iam-smart/bind**", { timeout: 10000 }).catch(() => {});
    await page.waitForSelector(".bind-password-only", { timeout: 6000 });
    await sleep(600);
    await type(page, 'input[type="password"]', "Password1!", 90);
    await sleep(450);
    await page.locator(".bind-actions button").click();
  } else if (mode === "register") {
    await page.waitForURL("**/iam-smart/profile", { timeout: 15000 });
    await page.waitForSelector('[name="phone"]', { timeout: 15000 });
    await sleep(450);
    recording = true;
    await sleep(300);
    await openConsole(page);
    await clickConsole(page, "填入後補資料");
    await sleep(450);
    // 操作枱的「填入後補資料」已經把電話與電郵填好，不必再打一次。
    await sleep(200);
    // 一次處理一個通道：發碼 →（操作枱）填碼 → 驗證。已發送的按鈕會變成「已發送」，所以每次取第一個還是「發送驗證碼」的。
    for (let index = 0; index < 2; index += 1) {
      const send = page.getByRole("button", { name: "發送驗證碼" }).nth(index);
      if ((await send.count()) === 0) break;
      await send.click();
      await sleep(380);
      if (index === 0) {
        await clickConsole(page, "填入驗證碼");
      } else if (lastCode) {
        // 補資料頁不會把電郵驗證碼丟到操作枱，這裡直接用剛收到的碼。
        await page.locator('[name="emailCode"]').first().fill(lastCode);
      }
      await sleep(350);
      const verify = page.locator("form button").filter({ hasText: /^驗證$/ }).first();
      if ((await verify.count()) > 0) {
        await verify.click();
        await sleep(600);
      }
    }
    await type(page, '[name="password"]', "Password1!", 80);
    await type(page, '[name="passwordConfirm"]', "Password1!", 45);
    await sleep(300);
    await page.locator('button[type="submit"]').click();
  }

  }

  console.log("before landing:", await page.evaluate(() => location.pathname), await page.evaluate(() => document.querySelector(".form-error")?.textContent ?? ""), await page.evaluate(() => { const b = document.querySelector('button[type="submit"]'); return b ? b.disabled : "no-button"; }) );
  if (mode !== "name" && mode !== "address") {
    if (mode !== "name" && mode !== "address") {
    await page.waitForURL("**/ballots", { timeout: 8000 }).catch(() => console.log("still at:", page.url()));
  }
  }
  await sleep(450);
  frames.push({ at: Date.now(), data: await page.screenshot({ type: "png" }) });
  await sleep(450);
  frames.push({ at: Date.now(), data: await page.screenshot({ type: "png" }) });
  await sleep(150);

  recording = false;
  await cdp.send("Page.stopScreencast").catch(() => {});
  console.log("landed:", page.url());
} finally {
  await browser.close();
}

if (!frames.length) throw new Error("no frames captured");
// 只保留真正開錄之後的幀，否則前面登入等待的時間會被算進片長。
const from = clipStart > 0 ? frames.findIndex((frame) => frame.at >= clipStart) : 0;
if (from > 0) frames.splice(0, from);
if (promptAt > 0) {
  const jumpFrom = frames[0].at + 900;
  const gap = promptAt - jumpFrom;
  for (let index = frames.length - 1; index >= 0; index -= 1) {
    if (frames[index].at > jumpFrom && frames[index].at < promptAt - 120) frames.splice(index, 1);
  }
  for (const frame of frames) if (frame.at >= promptAt) frame.at -= gap;
}
const cutSeconds = Number(process.env.CUT || 0);
if (cutSeconds > 0) {
  const limit = frames[0].at + cutSeconds * 1000;
  for (let index = frames.length - 1; index >= 0; index -= 1) {
    if (frames[index].at > limit) frames.splice(index, 1);
  }
}
const FPS = 10;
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
picked.forEach((frame, index) => { if (process.env.DUMP && index % 20 === 0) writeFileSync(resolve(import.meta.dirname, `f-${String(index).padStart(3, "0")}.png`), frame.data); });
for (const frame of picked) {
  const png = PNG.sync.read(frame.data);
  const rgba = new Uint8Array(png.data.buffer, png.data.byteOffset, png.data.length);
  const palette = quantize(rgba, 64, { format: "rgb565" });
  gif.writeFrame(applyPalette(rgba, palette, "rgb565"), 1120, 630, { palette, delay: Math.round(step) });
}
gif.finish();
const bytes = Buffer.from(gif.bytes());
writeFileSync(outFile, bytes);
console.log(JSON.stringify({ mode, frames: picked.length, seconds: Math.round((picked.length / FPS) * 10) / 10, bytes: bytes.length }));
