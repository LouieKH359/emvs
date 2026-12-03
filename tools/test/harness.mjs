/**
 * 發佈測試與使用者測試共用的自動化底座。
 *
 * - 用 Playwright 連上已開好的無頭 Chrome（connectOverCDP），不自己 spawn 瀏覽器。
 * - 每個情境用獨立的 BrowserContext，cookie 互不影響。
 * - 設定資料優先用操作枱接口（/api/v1/console/*），避免人手點面板；
 *   帳戶、場次等也可以用真實接口建立。
 * - 直接連 MySQL 只用來核對結果與 NFR-02 的權限測試。
 *
 * 執行前：MySQL、接口（4000）、網頁（5173）與 CDP Chrome（9222）都要在。
 */
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { scrypt, randomBytes } from "node:crypto";
import { promisify } from "node:util";
import { chromium } from "playwright-core";
import dotenv from "../../emvs/node_modules/dotenv/lib/main.js";
import mysql from "../../emvs/node_modules/mysql2/promise.js";

const scryptAsync = promisify(scrypt);
const here = path.dirname(fileURLToPath(import.meta.url));
export const root = path.resolve(here, "../..");
export const BASE = process.env.EMVS_BASE ?? "http://127.0.0.1:5173";
export const CDP = process.env.EMVS_CDP ?? "http://127.0.0.1:9222";
export const shotsDir = path.join(root, ".tmp", "test-shots");
export const SEED_PASSWORD = "Console1!pass";
export const NEW_PASSWORD = "Test1!pass";

dotenv.config({ path: path.join(root, ".env"), override: false });

export const db = mysql.createPool({
  host: "127.0.0.1",
  port: Number(process.env.MYSQL_PORT ?? 3306),
  database: process.env.MYSQL_DATABASE ?? "emvs",
  user: "root",
  password: process.env.MYSQL_ROOT_PASSWORD ?? "",
  waitForConnections: true,
  connectionLimit: 5,
  timezone: "Z",
});

export async function closeDb() {
  await db.end();
}

export async function hashSecret(value) {
  const salt = randomBytes(16).toString("base64url");
  const derived = await scryptAsync(value, salt, 32);
  return `${salt}.${derived.toString("base64url")}`;
}

/** 與 emvs/shared/src/hkid.ts 同一個算式。 */
export function hkidCheckCharacter(prefix, digits) {
  const letters = prefix.toUpperCase();
  const body = (letters.length === 1 ? ` ${letters}` : letters) + digits;
  const weights = [9, 8, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index];
    const value = char === " " ? 36 : char >= "A" && char <= "Z" ? char.charCodeAt(0) - 55 : Number(char);
    sum += value * weights[index];
  }
  const remainder = sum % 11;
  if (remainder === 0) return "0";
  if (remainder === 1) return "A";
  return String(11 - remainder);
}

export function makeHkid(prefix, digits) {
  return `${prefix.toUpperCase()}${digits}(${hkidCheckCharacter(prefix, digits)})`;
}

export async function openBrowser() {
  return chromium.connectOverCDP(CDP);
}

/** 一個情境：獨立 context、一個 page、一組 api 呼叫。 */
export async function newSession(browser, options = {}) {
  const context = await browser.newContext({
    baseURL: BASE,
    locale: "zh-Hant",
    timezoneId: "Asia/Hong_Kong",
    viewport: { width: 1440, height: 1000 },
    ...options,
  });
  const page = await context.newPage();
  return new Session(context, page);
}

export class Session {
  constructor(context, page) {
    this.context = context;
    this.page = page;
  }

  async api(method, url, data, expected) {
    const response = await this.context.request.fetch(url, {
      method,
      data,
      headers: data === undefined ? undefined : { "Content-Type": "application/json" },
      failOnStatusCode: false,
    });
    const text = await response.text();
    let body = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    if (expected !== undefined && response.status() !== expected) {
      throw new Error(`${method} ${url} 期望 ${expected}，實際 ${response.status()}：${text.slice(0, 300)}`);
    }
    return { status: response.status(), body };
  }

  async goto(url, options = { waitUntil: "domcontentloaded" }) {
    await this.page.goto(url, options);
    await this.page.waitForTimeout(250);
    return this;
  }

  async bodyText() {
    return this.page.locator("body").innerText();
  }

  async shot(name) {
    fs.mkdirSync(shotsDir, { recursive: true });
    const file = path.join(shotsDir, `${name}.png`);
    await this.page.screenshot({ path: file, fullPage: false });
    return file;
  }

  async clickText(text, options = {}) {
    const locator = this.page.getByText(text, { exact: false }).first();
    await locator.waitFor({ state: "visible", timeout: options.timeout ?? 8000 });
    await locator.click();
    await this.page.waitForTimeout(options.wait ?? 300);
  }

  async close() {
    await this.context.close();
  }
}

export async function signOut(session) {
  await session.api("POST", "/api/v1/session/end", {}, 200);
}

/** 操作枱換身分：不需要密碼，管理員取資料庫第一個管理員。 */
export async function asRole(session, role) {
  const result = await session.api("POST", "/api/v1/console/sessions", { role, confirm: true }, 200);
  return result.body;
}

export async function asAdmin(session) {
  return asRole(session, "admin");
}

/** 一般帳戶用身份證＋密碼登入；第一次要收一次驗證碼。 */
export async function signIn(session, hkid, password) {
  const first = await session.api("POST", "/api/v1/password-sessions", { hkid, password });
  if (first.status !== 200) return first;
  if (first.body.status === "signed_in") return first;
  const channel = first.body.channels[0].channel;
  const issued = await session.api("POST", "/api/v1/password-sessions/codes", { channel }, 200);
  const verified = await session.api(
    "POST",
    "/api/v1/password-sessions/verify",
    { channel, code: issued.body.code },
    200,
  );
  return verified;
}

/** 用真實註冊接口建立一個資料齊備的帳戶，回傳已登入的 session。 */
export async function createAccount(browser, spec) {
  const session = await newSession(browser);
  const phone = spec.phone ?? `6${String(Math.floor(1000000 + Math.random() * 8999999))}`;
  const email = spec.email ?? `acct.${Date.now()}.${Math.floor(Math.random() * 1e6)}@example.test`;
  const phoneCode = await session.api("POST", "/api/v1/verification-codes", { channel: "phone", target: phone }, 200);
  const phonePass = await session.api(
    "POST",
    "/api/v1/verification-codes/check",
    { channel: "phone", target: phone, code: phoneCode.body.code },
    200,
  );
  const emailCode = await session.api("POST", "/api/v1/verification-codes", { channel: "email", target: email }, 200);
  const emailPass = await session.api(
    "POST",
    "/api/v1/verification-codes/check",
    { channel: "email", target: email, code: emailCode.body.code },
    200,
  );
  const body = {
    nameZh: spec.nameZh ?? "測試選民",
    nameEn: spec.nameEn ?? "TEST Voter",
    noChineseName: spec.noChineseName ?? false,
    hkid: spec.hkid,
    sex: spec.sex ?? "male",
    birthDate: spec.birthDate ?? "1990-01-01",
    phone,
    email,
    phonePass: phonePass.body.token,
    emailPass: emailPass.body.token,
    districtCode: spec.districtCode ?? "WC",
    flat: spec.flat ?? "5A",
    floor: spec.floor ?? "12",
    block: spec.block ?? "A",
    building: spec.building ?? "示例大廈",
    estate: spec.estate ?? "",
    street: spec.street ?? "示例街 1 號",
    password: spec.password ?? NEW_PASSWORD,
    passwordConfirm: spec.password ?? NEW_PASSWORD,
  };
  const created = await session.api("POST", "/api/v1/registrations", body);
  if (created.status !== 201) throw new Error(`建立帳戶失敗：${created.status} ${JSON.stringify(created.body)}`);
  return { session, accountId: String(created.body.id), hkid: spec.hkid, phone, email, password: body.password };
}

/** 在既有帳戶上直接補一個欄位（測試夾具，不經過介面）。 */
export async function patchAccount(accountId, fields) {
  const keys = Object.keys(fields);
  if (keys.length === 0) return;
  const sets = keys.map((key) => `${key} = ?`).join(", ");
  await db.query(`UPDATE accounts SET ${sets} WHERE id = ?`, [...keys.map((key) => fields[key]), accountId]);
}

export async function accountIdByHkid(hkid) {
  const [rows] = await db.query("SELECT id FROM accounts WHERE hkid_key = ? ORDER BY id DESC LIMIT 1", [hkid]);
  return rows[0] ? String(rows[0].id) : null;
}

/** 測試夾具：把住址由待審核改為已通過，不必走一次人手審核。 */
export async function approveAddress(accountId) {
  await patchAccount(accountId, { address_status: "approved" });
}

/** 管理員建立場次；時間都用 ISO 字串。 */
export async function createPoll(admin, spec) {
  const body = {
    confirm: true,
    category: spec.category ?? "district_council",
    titleZh: spec.titleZh ?? `測試場次 ${Date.now()}`,
    titleEn: spec.titleEn ?? `Test poll ${Date.now()}`,
    descriptionZh: spec.descriptionZh ?? "測試用場次。",
    descriptionEn: spec.descriptionEn ?? "A poll for testing.",
    candidacyOpensAt: spec.candidacyOpensAt ?? null,
    candidacyClosesAt: spec.candidacyClosesAt ?? null,
    votingOpensAt: spec.votingOpensAt,
    votingClosesAt: spec.votingClosesAt,
    maxChoices: spec.maxChoices ?? 1,
    mustFill: spec.mustFill ?? true,
    allowBlank: spec.allowBlank ?? false,
    randomOrder: spec.randomOrder ?? false,
    pageLimitMinutes: spec.pageLimitMinutes ?? 15,
    showTotalsToVoters: spec.showTotalsToVoters ?? false,
    requireIamBound: spec.requireIamBound ?? false,
    requireRegistrationCheck: spec.requireRegistrationCheck ?? false,
    allowList: spec.allowList ?? [],
    excludeList: spec.excludeList ?? [],
    options:
      spec.options ??
      [
        { nameZh: "選項甲", nameEn: "Option A", summaryZh: "甲的說法。", summaryEn: "Statement A." },
        { nameZh: "選項乙", nameEn: "Option B", summaryZh: "乙的說法。", summaryEn: "Statement B." },
      ],
  };
  const result = await admin.api("POST", "/api/v1/admin/elections", body, 201);
  return result.body.id;
}

export function iso(minutesFromNow) {
  return new Date(Date.now() + minutesFromNow * 60_000).toISOString();
}

export async function setPollStatus(admin, pollId, status) {
  return admin.api("POST", `/api/v1/admin/elections/${pollId}/status`, { confirm: true, status });
}

/** 把一場剛建好的場次推到「投票中」：先未開始，再投票中。 */
export async function openPoll(admin, pollId) {
  const first = await setPollStatus(admin, pollId, "not_started");
  if (first.status !== 200) throw new Error(`not_started 失敗：${first.status} ${JSON.stringify(first.body)}`);
  const second = await setPollStatus(admin, pollId, "voting");
  if (second.status !== 200) throw new Error(`voting 失敗：${second.status} ${JSON.stringify(second.body)}`);
}

export async function readPoll(session, pollId) {
  return session.api("GET", `/api/v1/polls/${pollId}`, undefined, 200);
}

export async function ballotPaper(session, pollId) {
  return session.api("GET", `/api/v1/polls/${pollId}/ballot`, undefined, 200);
}

export async function castBallot(session, pollId, optionIds, ticket) {
  return session.api("POST", `/api/v1/polls/${pollId}/ballots`, { optionIds, ticket });
}

/** 直接把人機驗證換成一張通行證（SIM-04 的操作枱替身接口）。 */
export async function humanTicket(session, pollId) {
  const challenge = await session.api("POST", "/api/v1/human-check/challenges", { pollId });
  const id = challenge.body.challengeId ?? challenge.body.id;
  const passed = await session.api("POST", `/api/v1/human-check/challenges/${id}/pass`, {});
  return passed.body.ticket;
}

export async function setRole(admin, accountId, role, extra = {}) {
  return admin.api("POST", `/api/v1/admin/users/${accountId}/group`, {
    confirm: true,
    group: { role, ...extra },
  });
}

export async function totals(session, pollId) {
  return session.api("GET", `/api/v1/polls/${pollId}/totals`);
}

export async function waitFor(fn, { timeout = 8000, interval = 200 } = {}) {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeout) {
    try {
      last = await fn();
      if (last) return last;
    } catch (error) {
      last = error;
    }
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
  throw new Error(`等待逾時：${last instanceof Error ? last.message : last}`);
}

/** 操作枱「資料」分區：把某一類場次直接寫成某個階段。 */
export async function preset(admin, category, stage, districtCode = null) {
  const result = await admin.api("POST", "/api/v1/console/presets", {
    confirm: true,
    category,
    stage,
    districtCode,
  });
  if (result.status !== 200) throw new Error(`預設 ${category}/${stage} 失敗：${result.status} ${JSON.stringify(result.body)}`);
  return String(result.body.pollId);
}

export async function globalReset(admin) {
  return admin.api("POST", "/api/v1/console/reset/global", { confirm: true });
}

export async function createNotice(admin, spec) {
  const body = {
    confirm: true,
    titleZh: spec.titleZh ?? `測試公告 ${Date.now()}`,
    titleEn: spec.titleEn ?? `Test notice ${Date.now()}`,
    bodyZh: spec.bodyZh ?? "測試公告正文。",
    bodyEn: spec.bodyEn ?? "Test notice body.",
  };
  const created = await admin.api("POST", "/api/v1/admin/notices", body, 201);
  return String(created.body.id);
}

export async function noticeStatus(admin, noticeId, status) {
  return admin.api("POST", `/api/v1/admin/notices/${noticeId}/status`, { confirm: true, status });
}

export async function publishResults(admin, pollId, publish = true) {
  return admin.api("POST", "/api/v1/console/publish-results", { confirm: true, pollId, publish });
}

export async function pollDisplay(admin, pollId, display) {
  return admin.api("POST", "/api/v1/console/poll-display", { confirm: true, pollId, display });
}

export async function sessionInfo(session) {
  return session.api("GET", "/api/v1/session", undefined, 200);
}

/** 用管理員身份在資料庫加一則已發布公告（夾具，不經介面）。 */
export async function seedAnnouncement(text) {
  const [result] = await db.query(
    "INSERT INTO announcements (title_zh, title_en, body_zh, body_en, status, published_at) VALUES (?, ?, ?, ?, 'published', UTC_TIMESTAMP())",
    [text.zh, text.en, `${text.zh}正文`, `${text.en} body`],
  );
  return String(result.insertId);
}

/** 已審核的社區近況（夾具，不經介面）。 */
export async function seedUpdate(text) {
  const [result] = await db.query(
    `INSERT INTO community_updates (title_zh, title_en, body_zh, body_en, district_zh, district_en, status, published_at)
     VALUES (?, ?, ?, ?, ?, ?, 'approved', UTC_TIMESTAMP())`,
    [text.zh, text.en, `${text.zh}正文`, `${text.en} body`, text.districtZh ?? "中西區", text.districtEn ?? "Central and Western"],
  );
  return String(result.insertId);
}

/**
 * 經註冊頁面填表，驗證碼由攔截回應取得，最後由人按提交。
 * 回傳 { hkid, phone, email, password }。
 */
export async function registerThroughUi(session, spec) {
  const page = session.page;
  await session.goto("/register");
  await page.fill("#name-en", spec.nameEn);
  if (!spec.noChineseName) await page.fill("#name-zh", spec.nameZh);
  else await page.getByLabel("身份證上沒有中文姓名").check();
  await page.fill('[name="hkidPrefix"]', spec.hkidPrefix);
  await page.fill('[name="hkidDigits"]', spec.hkidDigits);
  await page.fill('[name="hkidCheck"]', spec.hkidCheck);
  await page.locator(`input[name="sex"][value="${spec.sex ?? "male"}"]`).check();
  await page.fill("#birth-date", spec.birthDate ?? "1990-01-01");
  await page.fill("#phone", spec.phone);
  const phoneResponse = page.waitForResponse(
    (response) => response.url().endsWith("/api/v1/verification-codes") && response.request().method() === "POST",
  );
  await Promise.all([phoneResponse, page.getByRole("button", { name: "發送驗證碼" }).first().click()]);
  const phoneSent = await phoneResponse;
  if (!phoneSent.ok()) throw new Error(`電話驗證碼發送失敗：${phoneSent.status()} ${await phoneSent.text()}`);
  const phoneCode = (await phoneSent.json()).code;
  await page.waitForTimeout(600);
  await page.fill('[data-code="phone"]', phoneCode);
  await page.waitForTimeout(200);
  await page.locator("#phone-code").locator("xpath=following-sibling::button").click();
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: "已驗證" }).nth(0).waitFor({ timeout: 8000 });
  await page.fill("#email", spec.email);
  const emailResponse = page.waitForResponse(
    (response) => response.url().endsWith("/api/v1/verification-codes") && response.request().method() === "POST",
  );
  await Promise.all([emailResponse, page.getByRole("button", { name: "發送驗證碼" }).last().click()]);
  const emailSent = await emailResponse;
  if (!emailSent.ok()) throw new Error(`電郵驗證碼發送失敗：${emailSent.status()} ${await emailSent.text()}`);
  const emailCode = (await emailSent.json()).code;
  await page.waitForTimeout(600);
  await page.fill('[data-code="email"]', emailCode);
  await page.waitForTimeout(200);
  await page.locator("#email-code").locator("xpath=following-sibling::button").click();
  await page.waitForTimeout(600);
  await page.getByRole("button", { name: "已驗證" }).nth(1).waitFor({ timeout: 8000 });
  await page.selectOption("#district", spec.districtCode ?? "CW");
  await page.fill("#flat", spec.flat ?? "5A");
  await page.fill("#floor", spec.floor ?? "12");
  await page.fill("#block", spec.block ?? "A");
  await page.fill("#building", spec.building ?? "示例大廈");
  await page.fill("#street", spec.street ?? "示例街 1 號");
  await page.fill("#password", spec.password);
  await page.fill("#password-confirm", spec.passwordConfirm ?? spec.password);
  return { phoneCode, emailCode };
}


