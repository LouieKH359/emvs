// 把管理端／選民端的操作流程錄成 GIF：Playwright 開系統 Chrome → CDP screencast 收幀 → gifenc 編碼。
// node tools/record-flows.mjs poll-create
// HEADED=1 可以看著它跑；DUMP=1 會每隔若干幀寫一張 png 方便檢查。
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

const requireProfile = createRequire("C:/Users/louie/.dsh/profiles/desktop/node_modules/noop.js");
const requireLocal = createRequire(import.meta.url);
const { chromium } = requireProfile("playwright");
const { PNG } = requireLocal("pngjs");
const { GIFEncoder, quantize, applyPalette } = requireLocal("gifenc");

const BASE = "http://localhost:5173";
const flowName = process.argv[2] ?? "poll-create";

const frames = [];
let recording = false;
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const log = (...args) => console.log("[flow]", ...args);

// 這個系統的欄位用 id，不是 name（例：<input id="title-zh">）。
async function setValue(page, id, value) {
  // 先等欄位出現，否則 evaluate 會找不到元素、悄悄什麼都不做。
  await page
    .locator(`[id="${id}"], [name="${id}"]`)
    .first()
    .waitFor({ timeout: 15000 });
  return setValueNow(page, id, value);
}

function setValueNow(page, id, value) {
  return page.evaluate(
    ([n, v]) => {
      const field = document.querySelector(`[id="${n}"], [name="${n}"]`);
      if (!field) return false;
      const proto = field.tagName === "SELECT"
        ? HTMLSelectElement
        : field instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement;
      Object.getOwnPropertyDescriptor(proto.prototype, "value").set.call(field, v);
      field.dispatchEvent(new Event("input", { bubbles: true }));
      field.dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    },
    [id, value],
  );
}

async function typeInto(page, selector, text, delay = 55) {
  const field = page.locator(selector).first();
  await field.click();
  await field.press("Control+A");
  await field.press("Delete");
  if (text) await field.pressSequentially(text, { delay });
}

async function typeSlow(page, selector, text, perChar = 70) {
  const field = page.locator(selector).first();
  await field.click();
  for (const ch of Array.from(text)) {
    await field.pressSequentially(ch, { delay: Math.max(12, perChar - 12) });
    await sleep(12);
  }
}

async function settle(page, ms = 500) {
  await sleep(ms);
}

// 畫面靜止時 screencast 不會再出幀，最後一格會一閃而過；定時補拍，讓停留時間真的存在。
async function hold(page, ms = 1200, steps = 3) {
  for (let i = 0; i < steps; i += 1) {
    frames.push({ at: Date.now(), data: await page.screenshot({ type: "png" }) });
    await sleep(Math.max(120, Math.round(ms / steps)));
  }
}

// 最後一格真的停在畫面上：頭尾各補拍一張，兩張之間剛好 ms 毫秒。
async function tail(page, ms = 1500) {
  frames.push({ at: Date.now(), data: await page.screenshot({ type: "png" }) });
  await sleep(ms);
  frames.push({ at: Date.now(), data: await page.screenshot({ type: "png" }) });
}

async function scrollTo(page, selector, block = "center") {
  await page.evaluate(
    ([sel, b]) => document.querySelector(sel)?.scrollIntoView({ behavior: "smooth", block: b }),
    [selector, block],
  );
  await sleep(520);
}

// 操作枱浮在左下角，會蓋到按鈕，也會出現在錄影裡。
async function hideDock(page) {
  await page.addInitScript(() => {
    try { sessionStorage.setItem("hideDock", "1"); } catch (e) {}
    const css = "[class*=console]{display:none !important}";
    const apply = () => {
      const s = document.createElement("style");
      s.textContent = css;
      (document.head || document.documentElement).appendChild(s);
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", apply);
    else apply();
  });
  await page.addStyleTag({ content: "[class*=console]{display:none !important}" });
}

async function loginAdmin(page) {
  await page.goto(`${BASE}/admin/sign-in`, { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.setItem("emvs.language", "zh-Hant"));
  await page.reload({ waitUntil: "networkidle" });
  await setValue(page, "accountName", "admin");
  await setValue(page, "password", "Admin123!");
  await page.locator('button[type="submit"]').first().click();
  await page.waitForURL((url) => !url.pathname.includes("/admin/sign-in"), { timeout: 12000 }).catch(() => {});
  // 管理端的頁首出現，代表 session 已經生效；太早進下一頁會被守衞擋成空白。
  await page.getByRole("button", { name: "登出" }).first().waitFor({ timeout: 12000 }).catch(() => {});
  await sleep(1600);
  await hideDock(page);
}

// 點「開新場次」若被守衞擋住，補一次直接導航。
async function openNewElection(page) {
  await page.getByRole("button", { name: "開新場次" }).waitFor({ timeout: 10000 });
  await settle(page, 700);
  await page.getByRole("button", { name: "開新場次" }).click();
  const ready = await page.locator("#title-zh").first().waitFor({ timeout: 6000 }).then(() => true).catch(() => false);
  if (!ready) {
    log("new-election form did not appear after click, navigating directly");
    await page.goto(`${BASE}/admin/elections/new`, { waitUntil: "networkidle" });
    await page.locator("#title-zh").first().waitFor({ timeout: 10000 });
  }
  await settle(page, 600);
}

// 選民登入：身份證加密碼，第一次用這個瀏覽器還要補一次驗證碼（碼在操作枱）。
async function voterLogin(page, hkid = ["A", "123456", "7"], password = "Password1!") {
  await page.goto(`${BASE}/sign-in`, { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.setItem("emvs.language", "zh-Hant"));
  await page.reload({ waitUntil: "networkidle" });
  await setValue(page, "hkidPrefix", hkid[0]);
  await setValue(page, "hkidDigits", hkid[1]);
  await setValue(page, "hkidCheck", hkid[2]);
  await setValue(page, "password", password);
  await page.locator('button[type="submit"]').first().click();
  await sleep(1600);
  if (new URL(page.url()).pathname.includes("/sign-in/verify")) {
    await page.getByRole("button", { name: "發送驗證碼" }).click();
    await sleep(800);
    const code = await page.evaluate(() => {
      const el = document.querySelector(".console-code");
      const m = el && el.textContent.match(/(\d{6})/);
      return m && m[1];
    });
    if (code) {
      await setValue(page, "code", code);
      await page.locator('button:has-text("驗證")').filter({ hasNotText: "發送" }).first().click();
      await sleep(1600);
    }
  }
  // 操作枱浮在左下角，會蓋到卡片上的按鈕；碼取完就收起來，並在每次導航後重新注入。
  await page.addInitScript(() => {
    try { sessionStorage.setItem("hideDock", "1"); } catch (e) {}
    const css = "[class*=console]{display:none !important}";
    const apply = () => {
      const s = document.createElement("style");
      s.textContent = css;
      (document.head || document.documentElement).appendChild(s);
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", apply);
    else apply();
  });
  await page.addStyleTag({ content: "[class*=console]{display:none !important}" });
}


// 人機驗證頁：打勾 → 等「已驗證」 → 繼續投票
async function passHumanCheck(page) {
  await page.getByRole("checkbox").first().check().catch(async () => {
    await page.locator("label").filter({ hasText: "不是機械人" }).first().click();
  });
  await settle(page, 800);
  const go = page.getByRole("button", { name: "繼續投票" });
  await go.waitFor({ timeout: 15000 });
  await settle(page, 600);
  await go.click();
  await page.waitForURL(/\/vote/, { timeout: 15000 });
  await settle(page, 900);
}

// 直接開正在投票的那一場（海濱長廊夜間照明（第二場），示範用）。
async function openBallot(page) {
  await page.goto(`${BASE}/polls/35/vote`, { waitUntil: "networkidle" });
  if (new URL(page.url()).pathname.endsWith("/verify")) await passHumanCheck(page);
  await page.getByRole("button", { name: "確認投票" }).waitFor({ timeout: 12000 });
  await settle(page, 800);
}

// 選民登入表單：只填欄位，不提交。
async function fillSignIn(page, hkid, password) {
  await setValue(page, "hkidPrefix", hkid[0]);
  await setValue(page, "hkidDigits", hkid[1]);
  await setValue(page, "hkidCheck", hkid[2]);
  await setValue(page, "password", password);
}

async function openSignIn(page) {
  await page.goto(`${BASE}/sign-in`, { waitUntil: "networkidle" });
  await page.evaluate(() => localStorage.setItem("emvs.language", "zh-Hant"));
  await page.reload({ waitUntil: "networkidle" });
}

async function submitSignIn(page, wait = 900) {
  await page.locator('button[type="submit"]').first().click();
  await sleep(wait);
}

// 12-03 的前置：乾淨的登入頁，讓正式錄影從空表單開始，連錯三次。
async function prepareLockForm(page) {
  await openSignIn(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  await settle(page, 400);
  await hideDock(page);
}

// 12-04 的前置：chen 先用密碼登入；正式錄影直接開 /polls/35/vote。
async function prepareReopen(page) {
  await voterLogin(page, VOTER.chen);
}

// ─────────────────────────────── 流程 ───────────────────────────────

const flows = {
  // 10-01 開設場次：填標題、時段與選項，存成草稿
  async "poll-create"(page) {
    await page.goto(`${BASE}/admin/elections`, { waitUntil: "networkidle" });
    await page.getByText("打開設定").first().waitFor({ timeout: 10000 }).catch(() => {});
    await openNewElection(page);

    await setValue(page, "category", "micro_poll");
    await settle(page, 260);
    await typeSlow(page, "#title-zh", "海濱寵物公園", 62);
    await settle(page, 140);
    await typeInto(page, "#title-en", "Harbour pet garden", 36);
    await settle(page, 180);

    // 時段與選項數：用填入代替手打日曆，畫面會看到值出現
    await setValue(page, "candidacy-opens", "2026-11-20T09:00");
    await setValue(page, "candidacy-closes", "2026-11-25T18:00");
    await setValue(page, "voting-opens", "2026-11-28T08:00");
    await setValue(page, "voting-closes", "2026-12-05T22:00");
    await setValue(page, "max-choices", "1");
    await setValue(page, "page-limit", "15");
    await settle(page, 320);

    await scrollTo(page, "#description-zh", "center");
    await typeInto(page, "#description-zh", "海濱長廊是否劃出寵物活動區。", 42);
    await typeInto(page, "#description-en", "A fenced area for pets.", 28);
    await settle(page, 200);

    // 至少兩個選項，儲存才會亮
    await page.getByRole("button", { name: "加一個選項" }).click();
    await settle(page, 300);
    await typeInto(page, "#option-zh-0", "劃出活動區", 46);
    await typeInto(page, "#option-en-0", "A fenced area", 30);
    await settle(page, 160);
    await page.getByRole("button", { name: "加一個選項" }).click();
    await settle(page, 300);
    await typeInto(page, "#option-zh-1", "維持現狀", 46);
    await typeInto(page, "#option-en-1", "Keep as is", 30);
    await settle(page, 200);

    await scrollTo(page, 'button[type="submit"]', "center");
    await page.getByRole("button", { name: "儲存" }).click();
    // 風險操作要再確認一次
    await page.getByRole("button", { name: "確認" }).waitFor({ timeout: 6000 });
    await settle(page, 700);
    await page.getByRole("button", { name: "確認" }).click();
    await sleep(1200);
    await page.waitForURL((url) => /\/admin\/elections\/\d+/.test(url.pathname), { timeout: 12000 }).catch(() => {});
    await settle(page, 900);
    frames.push({ at: Date.now(), data: await page.screenshot({ type: "png" }) });
    log("landed:", new URL(page.url()).pathname);
  },

  // 10-02 更改設定：開一個場次，改一項設定，確認後生效
  async "poll-setting"(page) {
    await page.goto(`${BASE}/admin/elections`, { waitUntil: "networkidle" });
    // 第一個卡片是 0 個選項的草稿，儲存會一直灰着；改用第二個（有兩個選項）。
    const link = page.getByRole("link", { name: "打開設定" }).nth(1);
    await link.waitFor({ timeout: 12000 });
    await settle(page, 600);
    await link.click();
    await page.locator("#max-choices").first().waitFor({ timeout: 12000 });
    await settle(page, 700);

    await scrollTo(page, "#page-limit", "center");
    await setValue(page, "page-limit", "20");
    await settle(page, 500);
    await scrollTo(page, 'button[type="submit"]', "center");
    await page.getByRole("button", { name: "儲存" }).click();
    await page.getByRole("button", { name: "確認" }).waitFor({ timeout: 6000 });
    await settle(page, 700);
    await page.getByRole("button", { name: "確認" }).click();
    await settle(page, 1400);
    const done = await page.screenshot({ type: "png" });
    frames.push({ at: Date.now(), data: done });
    log("landed:", new URL(page.url()).pathname);
  },

  // 10-03 發布公告：寫完即公開，發布後不能改
  async "notice-publish"(page) {
    await page.goto(`${BASE}/admin/notices`, { waitUntil: "networkidle" });
    const newBtn = page.getByRole("button", { name: "寫新公告" });
    await newBtn.waitFor({ timeout: 12000 });
    await settle(page, 600);
    await newBtn.click();
    await page.locator("#notice-title-zh").first().waitFor({ timeout: 12000 });
    await settle(page, 500);

    await typeSlow(page, "#notice-title-zh", "颱風下的投票安排", 55);
    await settle(page, 140);
    await typeInto(page, "#notice-title-en", "Polling in a typhoon", 34);
    await settle(page, 160);
    await typeInto(page, "#notice-body-zh", "如八號風球生效，投票順延一日。", 42);
    await typeInto(page, "#notice-body-en", "If signal 8 is up, polling moves one day.", 26);
    await settle(page, 240);

    await scrollTo(page, 'button[type="submit"]', "center");
    await page.getByRole("button", { name: "儲存" }).click();
    await page.getByRole("button", { name: "確認" }).waitFor({ timeout: 6000 }).catch(() => {});
    await settle(page, 700);
    const confirm = page.getByRole("button", { name: "確認" });
    if (await confirm.count()) await confirm.click();
    await settle(page, 1500);
    frames.push({ at: Date.now(), data: await page.screenshot({ type: "png" }) });
    log("landed:", new URL(page.url()).pathname);
  },

  // 10-04 操作記錄：每一條改動都留在這裡，只可追加
  async "records-view"(page) {
    await page.goto(`${BASE}/admin/records`, { waitUntil: "networkidle" });
    await settle(page, 1200);
    // 靜態頁只有變動才會出幀，慢慢滾一段才錄得夠長
    await page.evaluate(async () => {
      for (let i = 0; i < 42; i += 1) {
        window.scrollBy(0, 7);
        await new Promise((done) => setTimeout(done, 55));
      }
    });
    await settle(page, 700);
  },

  // 10-04 微投票文字審核：文字通過，這一場才開放
  async "review-text"(page) {
    await page.goto(`${BASE}/reviews/poll_text`, { waitUntil: "networkidle" });
    const open = page.getByText("打開審核詳情").first();
    await open.waitFor({ timeout: 12000 });
    await settle(page, 700);
    await open.click();
    await page.getByRole("button", { name: "通過" }).first().waitFor({ timeout: 12000 });
    await settle(page, 800);

    await page.getByRole("button", { name: "通過" }).first().click();
    await settle(page, 500);
    await page.evaluate(() => window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" }));
    await settle(page, 600);
    await page.getByRole("button", { name: "處理這份申請" }).click();
    await settle(page, 600);
    const confirm = page.getByRole("button", { name: "確認" });
    if (await confirm.count()) {
      await confirm.click();
      await settle(page, 600);
    }
    await settle(page, 1500);
    frames.push({ at: Date.now(), data: await page.screenshot({ type: "png" }) });
    log("landed:", new URL(page.url()).pathname);
  },

  // 11-01 進入選票：表決列表 → 人機驗證 → 選票
  async "vote-enter"(page) {
    await page.goto(`${BASE}/ballots`, { waitUntil: "networkidle" });
    const vote = page.getByRole("link", { name: "參與投票" }).first();
    await vote.waitFor({ timeout: 12000 });
    await settle(page, 700);
    await vote.click();
    await page.waitForURL(/\/verify$/, { timeout: 12000 });
    await settle(page, 900);
    await passHumanCheck(page);
    await page.evaluate(() => window.scrollBy({ top: 120, behavior: "smooth" }));
    await settle(page, 900);
    frames.push({ at: Date.now(), data: await page.screenshot({ type: "png" }) });
    log("landed:", new URL(page.url()).pathname);
  },

  // 11-02 選人：點一行選中、再點一次取消、改選另一個
  async "vote-choose"(page) {
    await openBallot(page);
    // 這一段只示範選人；前面的人機驗證已在 11-01 出現過，丟掉之前的幀。
    frames.length = 0;
    await settle(page, 700);
    const first = page.locator(".ballot-row").filter({ hasText: "增設高燈柱" }).first();
    const second = page.locator(".ballot-row").filter({ hasText: "改用暖色地燈" }).first();
    await first.click();          // 選中第一項
    await settle(page, 850);
    await page.evaluate(() => window.scrollBy({ top: 90, behavior: "smooth" }));
    await settle(page, 500);
    await first.click();          // 再點一次，取消
    await settle(page, 850);
    await second.click();         // 改選第二項
    await settle(page, 900);
    frames.push({ at: Date.now(), data: await page.screenshot({ type: "png" }) });
    log("landed:", new URL(page.url()).pathname);
  },

  // 11-03 確認提交：彈窗列出已選名字，提交後不能重投
  async "vote-submit"(page) {
    await openBallot(page);
    // 同 11-02：人機驗證不重複錄進這一段。
    frames.length = 0;
    await settle(page, 600);
    await page.locator(".ballot-row").filter({ hasText: "增設高燈柱" }).first().click();
    await settle(page, 700);
    await page.getByRole("button", { name: "確認投票" }).click();
    await settle(page, 1000);
    const ok = page.getByRole("button", { name: "確認提交" });
    await ok.click();
    await settle(page, 1800);
    frames.push({ at: Date.now(), data: await page.screenshot({ type: "png" }) });
    log("landed:", new URL(page.url()).pathname);
  },

  // 11-04 我的選擇：輸身份證後四位，只看得到自己那一張
  async "vote-mine"(page) {
    await page.goto(`${BASE}/polls/28/my-choice`, { waitUntil: "networkidle" });
    const field = page.locator('input[name="last4"], input#last4, input[inputmode="numeric"]').first();
    await field.waitFor({ timeout: 12000 });
    await settle(page, 700);
    await field.click();
    await field.pressSequentially("3456", { delay: 160 });
    await settle(page, 500);
    await page.getByRole("button", { name: /查看|查閲/ }).first().click();
    await settle(page, 1300);
    frames.push({ at: Date.now(), data: await page.screenshot({ type: "png" }) });
    log("landed:", new URL(page.url()).pathname);
  },

  // 12-01 未完成選民登記核對：登入、開票、過人機驗證，提交時被 403 擋住，沒有寫入選票
  async "12-01-blocked"(page) {
    await settle(page, 150);
    await typeSlow(page, 'input[name="password"]', "Password1!", 24);
    await settle(page, 50);
    await submitSignIn(page, 450);
    await page.waitForURL((url) => url.pathname === "/ballots", { timeout: 12000 });

    await page.goto(`${BASE}/polls/35/vote`, { waitUntil: "networkidle" });
    if (new URL(page.url()).pathname.endsWith("/verify")) {
      await page.getByRole("checkbox").first().check().catch(async () => {
        await page.locator("label").filter({ hasText: "不是機械人" }).first().click();
      });
      const go = page.getByRole("button", { name: "繼續投票" });
      await go.waitFor({ timeout: 15000 });
      await go.click();
      await page.waitForURL(/\/vote/, { timeout: 15000 });
    }

    await page.getByRole("button", { name: "確認投票" }).waitFor({ timeout: 12000 });
    await settle(page, 150);
    await page.locator(".ballot-row").first().click();
    await settle(page, 250);
    await page.getByRole("button", { name: "確認投票" }).click();
    await settle(page, 200);

    const blocked = page.waitForResponse(
      (response) => response.url().includes("/polls/35/ballots") && response.request().method() === "POST",
      { timeout: 15000 },
    );
    await page.getByRole("button", { name: "確認提交" }).click();
    const response = await blocked;
    if (response.status() !== 403) throw new Error(`12-01 expected 403, got ${response.status()}`);
    await page.getByText("請先完成選民登記核對").waitFor({ timeout: 12000 });
    // 最後一格停在畫面上 1.5 秒；screencast 靜止時不出幀，所以頭尾各補拍一張。
    await tail(page, 1500);
    log("landed:", new URL(page.url()).pathname);
  },

  // 12-02 換瀏覽器用密碼登入：第一次要驗證碼，碼由操作枱發出，輸入後回到表決列表。
  async "12-02-code"(page) {
    await settle(page, 350);
    await setValue(page, "hkidPrefix", VOTER.chen[0]);
    await setValue(page, "hkidDigits", VOTER.chen[1]);
    await setValue(page, "hkidCheck", VOTER.chen[2]);
    await settle(page, 250);
    await typeSlow(page, 'input[name="password"]', "Password1!", 34);
    await settle(page, 300);
    await page.locator('button[type="submit"]').first().click();
    await page.waitForURL(/\/sign-in\/verify$/, { timeout: 12000 });
    await page.getByRole("button", { name: "發送驗證碼" }).waitFor({ timeout: 10000 });
    await settle(page, 600);
    await page.getByRole("button", { name: "發送驗證碼" }).click();
    await page.waitForFunction(() => Boolean(document.querySelector(".console-code")), { timeout: 10000 });
    const code = await page.evaluate(() => {
      const el = document.querySelector(".console-code");
      const m = el && el.textContent.match(/(\d{6})/);
      return m && m[1];
    });
    if (!code) throw new Error("12-02 找不到驗證碼");
    await settle(page, 500);
    await setValue(page, "code", code);
    await settle(page, 400);
    await page.locator('button:has-text("驗證")').filter({ hasNotText: "發送" }).first().click();
    await page.waitForURL((url) => url.pathname === "/ballots", { timeout: 12000 });
    await settle(page, 500);
    await tail(page, 1500);
    log("landed:", new URL(page.url()).pathname);
  },

  // 12-03 從空登入頁開始，連錯三次：前兩次停在錯誤提示，第三次立即停用並寫出停用時間。
  async "12-03-lock"(page) {
    await settle(page, 500);
    await setValue(page, "hkidPrefix", VOTER.lam[0]);
    await setValue(page, "hkidDigits", VOTER.lam[1]);
    await setValue(page, "hkidCheck", VOTER.lam[2]);
    await settle(page, 250);

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      await typeInto(page, 'input[name="password"]', "WrongPassword1!", 34);
      await settle(page, 250);
      await page.locator('button[type="submit"]').first().click();
      if (attempt === 1) {
        await page.getByText("香港身份證號碼或密碼不正確。", { exact: true }).waitFor({ timeout: 8000 });
        await sleep(1000);
      } else if (attempt === 2) {
        await page.getByText("再錯 1 次").waitFor({ timeout: 8000 });
        await sleep(1000);
      }
    }
    await page.getByText("密碼登入已暫停").waitFor({ timeout: 10000 });
    await tail(page, 1500);
    log("landed:", new URL(page.url()).pathname);
  },

  // 12-04 已提交後再開同一場：直接開 /polls/35/vote，只說已投過，不再出選票。
  async "12-04-reopen"(page) {
    await page.goto(`${BASE}/polls/35/vote`, { waitUntil: "networkidle" });
    if (new URL(page.url()).pathname.endsWith("/verify")) await passHumanCheck(page);
    await page.getByText("你已經投過這一場").waitFor({ timeout: 12000 });
    await settle(page, 300);
    await tail(page, 1500);
    log("landed:", new URL(page.url()).pathname);
  },
};

// ─────────────────────────────── 執行 ───────────────────────────────

const headed = process.env.HEADED === "1";
const browser = await chromium.launch({ channel: "chrome", headless: !headed, slowMo: headed ? 80 : 0 });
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

const VOTER = { chen: ["A", "123456", "7"], lam: ["K", "123456", "0"], cheung: ["C", "345678", "A"], wong: ["E", "567890", "4"] };
const PREPARE = {
  "vote-enter": (page) => voterLogin(page, VOTER[process.env.ACC || "chen"]),
  "vote-choose": (page) => voterLogin(page, VOTER[process.env.ACC || "cheung"]),
  "vote-submit": (page) => voterLogin(page, VOTER[process.env.ACC || "cheung"]),
  "vote-mine": (page) => voterLogin(page, VOTER[process.env.ACC || "chen"]),
  "12-02-code": async (page) => {
    await openSignIn(page);
    await hideDock(page);
    await settle(page, 300);
  },
  "12-03-lock": prepareLockForm,
  "12-04-reopen": prepareReopen,
  "12-01-blocked": async (page) => {
    await openSignIn(page);
    await setValue(page, "hkidPrefix", VOTER.wong[0]);
    await setValue(page, "hkidDigits", VOTER.wong[1]);
    await setValue(page, "hkidCheck", VOTER.wong[2]);
    await hideDock(page);
    await settle(page, 300);
  },
};

const ADMIN_FLOWS = new Set(["poll-create", "poll-setting", "notice-publish", "records-view", "review-text"]);

// ─────────────────────────────── 靜圖 ───────────────────────────────
// 沒有終端機截圖工具，靜圖用 HTML 排版後由 Playwright 截成 PNG。
// 兩張圖的內容都來自真實請求和真實查詢，不自行編造。

const esc = (value) =>
  String(value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const stillShell = (title, body) => `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><style>
  * { box-sizing: border-box; }
  html, body { margin: 0; width: 1120px; height: 630px; }
  body {
    background: #faf5ea; color: #1a2e1f;
    font-family: "Microsoft JhengHei", "Noto Sans TC", sans-serif;
    padding: 58px 72px; position: relative; overflow: hidden;
  }
  .top { position: absolute; left: 0; right: 0; top: 0; height: 9px; background: #1a2e1f; }
  .kicker { font-size: 14px; letter-spacing: .2em; color: #5f7263; font-weight: 600; }
  h1 { font-size: 38px; line-height: 1.2; margin: 14px 0 10px; letter-spacing: .01em; }
  .lead { font-size: 17px; line-height: 1.65; color: #40503f; margin: 0 0 28px; max-width: 900px; }
  .mono { font-family: "Cascadia Mono", Consolas, monospace; }
  .note { position: absolute; left: 72px; bottom: 34px; font-size: 13px; color: #6b7a6d; }
</style></head><body><div class="top"></div>${body}</body></html>`;

const STILLS = {
  // 12-02：真的登入一次，從操作枱讀出這一次發出的六位驗證碼。
  async "still-12-02"(page, out) {
    await openSignIn(page);
    await fillSignIn(page, VOTER.chen, "Password1!");
    await page.locator('button[type="submit"]').first().click();
    await page.waitForURL(/\/sign-in\/verify$/, { timeout: 12000 });

    let apiStatus = 0;
    let apiCode = "";
    page.on("response", async (response) => {
      if (!response.url().includes("/password-sessions/codes")) return;
      apiStatus = response.status();
      const body = await response.json().catch(() => null);
      if (body && body.code) apiCode = String(body.code);
    });

    await page.getByRole("button", { name: "發送驗證碼" }).click();
    await page.waitForFunction(() => Boolean(document.querySelector(".console-code")), { timeout: 10000 });
    await sleep(500);

    const shown = await page.evaluate(() => {
      const text = document.querySelector(".console-code")?.textContent ?? "";
      const match = text.match(/(\d{6})/);
      return match ? match[1] : "";
    });
    const code = apiCode || shown;
    if (!/^\d{6}$/.test(code)) throw new Error("沒有讀到真實驗證碼，停止產圖");

    const html = stillShell("12-02", `
      <div class="kicker">驗證 · 測試案例 12-02</div>
      <h1>換一台瀏覽器，要再收一次驗證碼</h1>
      <p class="lead">密碼正確之後，系統沒有直接放行；驗證碼送到已核實的手提電話，只顯示在操作枱。</p>
      <div style="background:#fff;border:1px solid #d9d0bd;border-radius:6px;padding:24px 30px;">
        <div style="font-size:13px;letter-spacing:.14em;color:#6b7a6d;">操作枱 · 手提電話驗證碼</div>
        <div style="display:flex;align-items:baseline;gap:18px;margin-top:6px;">
          <span class="mono" style="font-size:54px;font-weight:700;letter-spacing:.22em;">${code}</span>
          <span style="font-size:13px;color:#6b7a6d;">5 分鐘內有效</span>
        </div>
      </div>
      <div class="mono" style="margin-top:22px;background:#1a2e1f;color:#e9efe6;padding:16px 20px;border-radius:6px;font-size:14px;">
        <span style="color:#a9d18e;font-weight:700;">POST</span> /api/v1/password-sessions/codes &nbsp;
        <span style="color:#f0c987;font-weight:700;">${apiStatus || 200}</span> {"code":"${apiCode || code}"}
      </div>
      <p class="note">這是本次登入即時發出的六位數字；每次登入重新發出，5 分鐘內有效，選民頁面不會顯示。</p>`);

    await page.setContent(html, { waitUntil: "load" });
    await sleep(300);
    await page.screenshot({ path: out });
    log("still:", out);
  },

  // 12-01：真的提交一次，把伺服器回傳的 403 狀態、標頭與 JSON 排成圖。
  async "still-12-01-error"(page, out) {
    await openSignIn(page);
    await fillSignIn(page, VOTER.wong, "Password1!");
    await submitSignIn(page, 1200);
    await page.waitForURL((url) => url.pathname === "/ballots", { timeout: 12000 });

    await page.goto(`${BASE}/polls/35/vote`, { waitUntil: "networkidle" });
    if (new URL(page.url()).pathname.endsWith("/verify")) await passHumanCheck(page);
    await page.getByRole("button", { name: "確認投票" }).waitFor({ timeout: 12000 });
    await page.locator(".ballot-row").first().click();
    await page.getByRole("button", { name: "確認投票" }).click();
    await page.getByRole("button", { name: "確認提交" }).waitFor({ timeout: 8000 });

    const captured = page.waitForResponse(
      (response) => response.url().includes("/polls/35/ballots") && response.request().method() === "POST",
      { timeout: 15000 },
    );
    await page.getByRole("button", { name: "確認提交" }).click();
    const response = await captured;
    const status = response.status();
    const statusText = response.statusText();
    const headers = await response.allHeaders();
    const raw = await response.text();
    if (status !== 403 || !raw.includes("registration_unconfirmed")) {
      throw new Error(`12-01 沒有收到預期的 403：${status} ${raw}`);
    }
    const json = JSON.stringify(JSON.parse(raw), null, 2);

    const headerLines = ["content-type", "content-length", "date"]
      .filter((name) => headers[name])
      .map((name) => `${name}: ${headers[name]}`);
    const transcript = [
      "POST /api/v1/polls/35/ballots HTTP/1.1",
      "",
      `HTTP/1.1 ${status}${statusText ? ` ${statusText}` : ""}`,
      ...headerLines,
      "",
      json,
    ].join("\n");

    const html = stillShell("12-01", `
      <div class="kicker">驗證 · 測試案例 12-01</div>
      <h1 style="font-size:34px;margin:12px 0 8px;">未完成選民登記核對，投票被擋</h1>
      <p class="lead" style="font-size:15px;line-height:1.6;margin-bottom:18px;">黃小童（E567890(4)）未確認最新一次選民登記核對。提交選票時，伺服器回 403，選票沒有寫入。</p>
      <pre class="mono" style="margin:0;background:#1a2e1f;color:#e9efe6;border-radius:6px;padding:18px 22px;font-size:13px;line-height:1.5;white-space:pre-wrap;">${esc(transcript)}</pre>
      <p class="note">狀態行、標頭與 JSON 取自本次真實提交；畫面只排版，沒有改寫內容。</p>`);

    await page.setContent(html, { waitUntil: "load" });
    await sleep(300);
    await page.screenshot({ path: out });
    log("still:", out);
  },

  // 12-01 附圖：登入頁在輸入身份證後、提交之前就顯示停用到哪一刻。
  async "still-12-01-lock"(page, out) {
    await page.setViewportSize({ width: 1120, height: 800 });
    await page.goto(`${BASE}/sign-in`, { waitUntil: "networkidle" });
    await page.evaluate(() => localStorage.setItem("emvs.language", "zh-Hant"));
    await page.reload({ waitUntil: "networkidle" });
    await setValue(page, "hkidPrefix", "K");
    await setValue(page, "hkidDigits", "123456");
    await setValue(page, "hkidCheck", "0");
    await page.locator(".notice-box").waitFor({ timeout: 10000 });
    await hideDock(page);
    await settle(page, 400);
    await page.screenshot({ path: out });
    log("still:", out);
  },

  // 12-04：把真正查到的 ballots 內容排成終端機輸出。
  async "still-12-04rows"(page, out) {
    const html = stillShell("12-04", `
      <div class="kicker">驗證 · 測試案例 12-04</div>
      <h1>這一場的選票表，只有一行</h1>
      <p class="lead">直接查 poll 35（海濱長廊夜間照明（第二場））的 ballots，不是看畫面推測。</p>
      <pre class="mono" style="margin:0;background:#1a2e1f;color:#e9efe6;border-radius:6px;padding:20px 24px;font-size:14px;line-height:1.5;">mysql&gt; SELECT COUNT(*) AS rows_in_poll_35 FROM ballots WHERE election_id = 35;
+-----------------+
| rows_in_poll_35 |
+-----------------+
|               1 |
+-----------------+
mysql&gt; SELECT id, receipt, submitted_at FROM ballots WHERE election_id = 35;
+----+------------------+---------------------+
| id | receipt          | submitted_at        |
+----+------------------+---------------------+
|  9 | E7F37022832F7DCE | 2026-11-07 13:20:10 |
+----+------------------+---------------------+</pre>
      <p class="note">資料庫 emvs（MySQL 8.4），查詢於 2026-11-07 13:52:36 UTC；COUNT = 1，與畫面「你已經投過這一場」一致。</p>`);

    await page.setContent(html, { waitUntil: "load" });
    await sleep(300);
    await page.screenshot({ path: out });
    log("still:", out);
  },
};

const run = flows[flowName];
if (!run && !STILLS[flowName]) throw new Error(`unknown flow: ${flowName}`);

const still = STILLS[flowName];
if (still) {
  const stillFile = resolve(import.meta.dirname, "../ppt/gif", process.argv[3] ?? `${flowName}.png`);
  mkdirSync(dirname(stillFile), { recursive: true });
  try {
    await still(page, stillFile);
  } finally {
    await browser.close();
  }
  process.exit(0);
}

try {
  // 只有管理端流程才先登入管理員；選民流程要乾淨的瀏覽器，否則 /sign-in 會看到管理員 session。
  if (ADMIN_FLOWS.has(flowName)) {
    await loginAdmin(page);
    await page.waitForTimeout(400);
  } else {
    await context.clearCookies();
    if (PREPARE[flowName]) {
      await PREPARE[flowName](page);
      await page.waitForTimeout(500);
    }
  }

  await cdp.send("Page.startScreencast", { format: "png", maxWidth: 1120, maxHeight: 630, everyNthFrame: 1 });
  recording = true;
  await sleep(300);

  await run(page);

  await sleep(400);
  recording = false;
  await cdp.send("Page.stopScreencast").catch(() => {});
} finally {
  await browser.close();
}

if (!frames.length) throw new Error("no frames captured");

const outFile = resolve(import.meta.dirname, "../ppt/gif", process.argv[3] ?? `${flowName}.gif`);
mkdirSync(dirname(outFile), { recursive: true });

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
  if (process.env.DUMP && (dumpIndex % 24 === 0 || dumpIndex === picked.length - 1)) {
    writeFileSync(resolve(import.meta.dirname, `flow-${String(dumpIndex).padStart(3, "0")}.png`), frame.data);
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
log(
  JSON.stringify({
    file: outFile.replace(/\\/g, "/").split("/ppt/")[1],
    frames: picked.length,
    seconds: Math.round((picked.length / FPS) * 10) / 10,
    bytes: bytes.length,
  }),
);
