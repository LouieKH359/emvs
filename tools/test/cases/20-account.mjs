/**
 * 發布 05、07、08、09、10、11、12：帳戶、智方便、密碼登入與停用。
 *
 * 每條 case 由 run.mjs 開一個新的瀏覽器情境；計時、截圖與收尾由 runner 負責。
 * 這裡只用 harness.mjs 已有的匯出，不另寫一套登入或資料庫連線。
 */
import {
  accountIdByHkid,
  asAdmin,
  createAccount,
  db,
  hashSecret,
  makeHkid,
  NEW_PASSWORD,
  patchAccount,
  preset,
  registerThroughUi,
  signIn,
  signOut,
} from "../harness.mjs";

/** 智方便名冊上的六個人；姓名與證號要和 gateway/iamSmart.ts 的 IAM_PEOPLE 一致。 */
const SMITH = {
  hkid: "D456789(8)",
  nameZh: null,
  nameEn: "John Smith",
  sex: "male",
  birthDate: "1990-04-18",
  phone: "64567890",
  email: "john.smith@example.test",
  districtCode: "YTM",
  flat: "3",
  floor: "8",
  block: "D",
  building: "示例大廈",
  street: "示例街 4 號",
};

const CHAN = {
  hkid: "A123456(7)",
  nameZh: "陳大文",
  nameEn: "CHAN Tai Man",
  sex: "male",
  birthDate: "2000-01-01",
  phone: "61234567",
  email: "chan.taiman@example.test",
  districtCode: "WC",
  flat: "5A",
  floor: "12",
  block: "A",
  building: "示例大廈",
  street: "示例街 1 號",
};

const LEE = {
  hkid: "B234567(1)",
  nameZh: "李小玲",
  nameEn: "LEE Siu Ling",
  sex: "female",
  birthDate: "1975-06-15",
  phone: "62345678",
  email: "lee.siu.ling@example.test",
  districtCode: "CW",
  flat: "8B",
  floor: "3",
  block: "B",
  building: "示例大廈",
  street: "示例街 2 號",
};

const CHEUNG = {
  hkid: "C345678(A)",
  nameZh: "張俊傑",
  nameEn: "CHEUNG Chun Kit",
  sex: "male",
  birthDate: "1988-11-02",
  phone: "63456789",
  email: "cheung.chun.kit@example.test",
  districtCode: "KT",
  flat: "12",
  floor: "20",
  block: "C",
  building: "示例大廈",
  street: "示例街 3 號",
};

const WONG = {
  hkid: "E567890(4)",
  nameZh: "黃小童",
  nameEn: "WONG Siu Tung",
  sex: "female",
  birthDate: "2012-09-01",
  phone: "65678901",
  email: "wong.siu.tung@example.test",
  districtCode: "ST",
  flat: "7",
  floor: "15",
  block: "E",
  building: "示例大廈",
  street: "示例街 5 號",
};

const LAM = {
  hkid: "K123456(0)",
  nameZh: "林可兒",
  nameEn: "LAM Ho Yee",
  sex: "female",
  birthDate: "2007-02-14",
  phone: "66789012",
  email: "lam.ho.yee@example.test",
  districtCode: "IS",
  flat: "2",
  floor: "1",
  block: "F",
  building: "示例大廈",
  street: "示例街 6 號",
};

/* ------------------------------------------------------------------ */
/* 小工具                                                              */
/* ------------------------------------------------------------------ */

function splitHkid(hkid) {
  const match = /^([A-Z]{1,2})(\d{6})\(([0-9A])\)$/.exec(hkid);
  if (!match) throw new Error(`身份證號碼格式不對：${hkid}`);
  return { prefix: match[1], digits: match[2], check: match[3] };
}

async function fillHkid(page, hkid) {
  const parts = splitHkid(hkid);
  await page.locator('input[name="hkidPrefix"]').fill(parts.prefix);
  await page.locator('input[name="hkidDigits"]').fill(parts.digits);
  await page.locator('input[name="hkidCheck"]').fill(parts.check);
}

async function waitText(session, text, timeout = 15000) {
  await session.page.getByText(text, { exact: false }).first().waitFor({ state: "visible", timeout });
}

async function waitUrl(session, pattern, timeout = 20000) {
  await session.page.waitForURL(pattern, { timeout });
}

async function waitError(page, timeout = 12000) {
  const box = page.locator(".form-error").first();
  await box.waitFor({ state: "visible", timeout });
  return (await box.innerText()).trim();
}

async function waitNotice(page, timeout = 12000) {
  const box = page.locator(".notice-box").first();
  await box.waitFor({ state: "visible", timeout });
  return (await box.innerText()).trim();
}

function pathOf(session) {
  return new URL(session.page.url()).pathname;
}

/**
 * 讀目前登入的帳戶。
 *
 * 頁面登入後，session cookie 可能還沒同步到 context.request；先用頁面的
 * cookie 問一次，頁面不在應用程式上時才退回 API 請求。
 */
async function sessionAccount(session) {
  try {
    const viaPage = await session.page.evaluate(async () => {
      const response = await fetch("/api/v1/session", { credentials: "include" });
      if (!response.ok) return null;
      const body = await response.json();
      return body.account ?? null;
    });
    if (viaPage !== undefined) return viaPage;
  } catch {
    /* 頁面未載入，改用 API */
  }
  const result = await session.api("GET", "/api/v1/session");
  return result.body?.account ?? null;
}

/**
 * 由頁面自己呼叫登出。
 *
 * Playwright 的 context.request 有時看不到頁面剛剛設定的 session cookie，
 * 直接 signOut 會清到另一個空會話，頁面仍然登入。先照規格用 harness 的
 * signOut，再以頁面的 cookie 補一次，確保測試說「已登出」時真的登出了。
 */
async function endSession(session, label = "") {
  await signOut(session).catch(() => {});
  try {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const left = await sessionAccount(session);
      if (left) {
        await session.page.evaluate(async () => {
          await fetch("/api/v1/session/end", {
            method: "POST",
            credentials: "include",
            headers: { "Content-Type": "application/json" },
            body: "{}",
          });
        });
      }
      // 場次頁的背景請求有時會在登出後才落地，等一拍再確認。
      await session.page.waitForTimeout(500);
      if ((await sessionAccount(session)) === null) return;
    }
    console.log(`[endSession ${label}] 重試三次仍看到帳戶`);
  } catch {
    /* 頁面未載入時，signOut 已經處理 */
  }
}

/** 等名冊載入：六個人是 button.iam-choice，之後才是「驗證未完成」和「取消」。 */
async function qrOnPage(session) {
  const qr = session.page.locator("img.iam-qr");
  await qr.waitFor({ state: "visible", timeout: 20000 });
  const confirmUrl = await qr.getAttribute("data-iam-url");
  if (!confirmUrl) throw new Error("二維碼沒有提供確認網址");
  const phone = await session.page.context().newPage();
  await phone.goto(confirmUrl);
  await phone.locator("button.iam-choice").nth(5).waitFor({ state: "visible", timeout: 20000 });
  return { phone, confirmUrl, qr };
}

async function openQr(session, { fromSignIn = false } = {}) {
  if (fromSignIn) {
    await session.goto("/sign-in");
    await session.page.getByRole("link", { name: "智方便登入" }).click();
    await waitUrl(session, "**/iam-smart");
  } else {
    await session.goto("/iam-smart");
  }
  return qrOnPage(session);
}

async function pickPerson(phone, name) {
  await phone.getByRole("button", { name: new RegExp(name) }).first().click();
  await phone.locator('form.login-form button[type="submit"]').waitFor({ state: "visible" });
}

async function submitConfirm(phone) {
  const pending = phone.waitForResponse(
    (response) =>
      response.url().endsWith("/api/v1/iam-smart/confirmations") &&
      response.request().method() === "POST",
  );
  await phone.locator('form.login-form button[type="submit"]').click();
  const response = await pending;
  return { status: response.status(), body: await response.json() };
}

async function confirmPerson(phone, name) {
  await pickPerson(phone, name);
  return submitConfirm(phone);
}

/** 先攔下回應，再執行動作；回傳伺服器發出的驗證碼。 */
async function interceptCode(page, suffix, trigger) {
  const pending = page.waitForResponse(
    (response) => response.url().endsWith(suffix) && response.request().method() === "POST",
  );
  try {
    await trigger();
  } catch (error) {
    await pending.catch(() => undefined);
    throw error;
  }
  const response = await pending;
  if (!response.ok()) throw new Error(`驗證碼請求失敗：${response.status()} ${await response.text()}`);
  return (await response.json()).code;
}

async function countByHkid(hkid) {
  const [rows] = await db.query("SELECT COUNT(*) AS n FROM accounts WHERE hkid = ?", [hkid]);
  return Number(rows[0].n);
}

async function accountFields(id) {
  const [rows] = await db.query(
    "SELECT id, name_zh, no_chinese_name, iam_bound, password_failures, password_locked_until FROM accounts WHERE id = ?",
    [id],
  );
  return rows[0];
}

function randomDigits() {
  return String(100000 + Math.floor(Math.random() * 899999));
}

function randomPhone() {
  return `6${String(1000000 + Math.floor(Math.random() * 8999999)).slice(0, 7)}`;
}

function randomEmail(tag) {
  return `${tag}.${Date.now()}.${Math.floor(Math.random() * 1e6)}@example.test`;
}

/**
 * 把名冊人士的帳戶整理成已知狀態：沒有就經真實註冊接口建立，有就補齊欄位。
 * 這樣同一條測試在空資料庫和跑過幾次的資料庫上都成立。
 */
async function preparePerson(t, spec, { bound = false, password = NEW_PASSWORD } = {}) {
  let id = await accountIdByHkid(spec.hkid);
  if (!id) {
    const created = await createAccount(t.browser, {
      hkid: spec.hkid,
      nameZh: spec.nameZh,
      nameEn: spec.nameEn,
      sex: spec.sex,
      birthDate: spec.birthDate,
      phone: spec.phone,
      email: spec.email,
      districtCode: spec.districtCode,
      flat: spec.flat,
      floor: spec.floor,
      block: spec.block,
      building: spec.building,
      estate: spec.estate ?? "",
      street: spec.street,
      password,
    });
    id = created.accountId;
    await created.session.close();
  }
  await patchAccount(id, {
    name_zh: spec.nameZh,
    name_en: spec.nameEn,
    sex: spec.sex,
    birth_date: spec.birthDate,
    phone: spec.phone,
    email: spec.email,
    district_code: spec.districtCode,
    flat: spec.flat,
    floor: spec.floor,
    block: spec.block,
    building: spec.building,
    estate: spec.estate ?? null,
    street: spec.street,
    address_status: "approved",
    password_hash: await hashSecret(password),
    iam_bound: bound ? 1 : 0,
    password_failures: 0,
    password_locked_until: null,
  });
  await db.query(
    "UPDATE accounts SET phone_verified_at = UTC_TIMESTAMP(), email_verified_at = UTC_TIMESTAMP() WHERE id = ?",
    [id],
  );
  return id;
}

/** 找一個已綁定智方便的測試身份；沒有就造一個，供「已綁在別處」使用。 */
async function ensureBoundTestAccount(t) {
  const [rows] = await db.query(
    "SELECT id FROM accounts WHERE hkid = ? AND iam_bound = 1 LIMIT 1",
    [CHAN.hkid],
  );
  if (rows[0]) return String(rows[0].id);
  const created = await createAccount(t.browser, {
    hkid: CHAN.hkid,
    nameZh: "已綁定測試",
    nameEn: "BOUND Test",
    phone: randomPhone(),
    email: randomEmail("bound"),
  });
  await patchAccount(created.accountId, { iam_bound: 1 });
  await created.session.close();
  return created.accountId;
}

/* ------------------------------------------------------------------ */
/* 發布 05                                                             */
/* ------------------------------------------------------------------ */

const R05 = {
  id: "R05",
  group: "account",
  title: "發布05：沒有中文姓名的名冊人士可以繼續",
  async run(t) {
    await endSession(t.s);

    // 名冊上的 John Smith 沒有中文姓名。若資料庫已有人用過這個號碼但未綁定，
    // 先讓它成為已綁定，否則確認頁會停在「是否綁定」而測不到登入。
    const smithId = await accountIdByHkid(SMITH.hkid);
    if (smithId) await patchAccount(smithId, { iam_bound: 1 });

    const { phone } = await openQr(t.s);
    await pickPerson(phone, "John Smith");

    const inputs = phone.locator("form.login-form input");
    await inputs.nth(4).waitFor({ state: "visible" });
    t.check("確認頁有五項唯讀資料", (await inputs.count()) === 5, `實際 ${await inputs.count()} 項`);
    t.check("中文姓名為空", (await inputs.nth(1).inputValue()) === "", await inputs.nth(1).inputValue());
    t.check(
      "身份證號碼是 John Smith 的",
      (await inputs.nth(2).inputValue()) === SMITH.hkid,
      await inputs.nth(2).inputValue(),
    );

    const editable = [];
    for (let index = 0; index < 5; index += 1) editable.push(await inputs.nth(index).isEditable());
    t.check(
      "身份證、英文姓名、性別、出生日期、中文姓名都不能改",
      editable.every((value) => value === false),
      editable.join(","),
    );

    const confirmed = await submitConfirm(phone);
    t.check("確認頁接受沒有中文姓名的名冊人士", confirmed.status === 200 && confirmed.body.status === "signed_in", JSON.stringify(confirmed));
    await phone.getByText("已確認，可以關閉此頁。").waitFor({ state: "visible", timeout: 15000 });

    await t.s.page.waitForURL(/\/ballots$|\/iam-smart\/profile$/, { timeout: 25000 });
    if (pathOf(t.s) === "/iam-smart/profile") {
      await waitText(t.s, "補上聯絡資料");
      await t.s.page.locator('input[name="password"]').fill(NEW_PASSWORD);
      await t.s.page.locator('input[name="passwordConfirm"]').fill(NEW_PASSWORD);
      await t.s.page.getByRole("button", { name: "繼續" }).click();
      await waitUrl(t.s, "**/ballots");
    }

    const who = await sessionAccount(t.s);
    t.check("掃碼後已登入", Boolean(who?.id), JSON.stringify(who));
    const row = await accountFields(who.id);
    t.check(
      "名冊帳戶沒有中文姓名，且已記下身份證上沒有中文姓名",
      row.name_zh === null && row.no_chinese_name === 1,
      JSON.stringify(row),
    );

    await t.s.goto("/profile");
    await waitText(t.s, "個人資料");
    const fact = t.s.page.locator("dl.profile-facts div").filter({ hasText: "中文姓名" }).first();
    await fact.waitFor({ state: "visible" });
    t.check("個人資料的中文姓名顯示為空", (await fact.locator("dd").innerText()).trim() === "—", await fact.innerText());

    // 發布 05 的「身份證上沒有中文姓名」聲明在註冊頁：勾選後中文姓名欄停用，
    // 不填中文姓名也可以完成註冊。
    const s2 = await t.extraSession();
    const hkid = makeHkid("Z", randomDigits());
    const parts = splitHkid(hkid);
    await registerThroughUi(s2, {
      hkidPrefix: parts.prefix,
      hkidDigits: parts.digits,
      hkidCheck: parts.check,
      nameEn: "NO CHINESE Name",
      nameZh: "",
      noChineseName: true,
      phone: randomPhone(),
      email: randomEmail("nochinese"),
      password: "Reg1!pass",
    });
    t.check("已勾選身份證上沒有中文姓名", await s2.page.getByLabel("身份證上沒有中文姓名").isChecked());
    t.check("勾選後中文姓名欄停用", await s2.page.locator("#name-zh").isDisabled());
    await s2.page.getByRole("button", { name: "提交", exact: true }).click();
    await waitText(s2, "註冊成功");
    const [registered] = await db.query(
      "SELECT name_zh, no_chinese_name FROM accounts WHERE hkid_key = ?",
      [hkid],
    );
    t.check(
      "不填中文姓名也可以完成註冊",
      registered[0]?.name_zh === null && registered[0]?.no_chinese_name === 1,
      JSON.stringify(registered[0]),
    );
  },
};

/* ------------------------------------------------------------------ */
/* 發布 07                                                             */
/* ------------------------------------------------------------------ */

const R07 = {
  id: "R07",
  group: "account",
  title: "發布07：名冊帶入的資料、補密碼與再次掃碼",
  async run(t) {
    await endSession(t.s);
    await t.s.page.context().clearCookies();

    const admin = await t.extraSession();
    await asAdmin(admin);
    const pollId = await preset(admin, "district_council", "voting", "WC");

    const { phone } = await openQr(t.s, { fromSignIn: true });
    const confirmed = await confirmPerson(phone, "陳大文");
    t.check(
      "陳大文第一次掃碼直接登入",
      confirmed.status === 200 && confirmed.body.status === "signed_in" && confirmed.body.needsProfile === true,
      JSON.stringify(confirmed),
    );
    await phone.getByText("已確認，可以關閉此頁。").waitFor({ state: "visible", timeout: 15000 });
    await t.s.page.bringToFront();
    await waitUrl(t.s, "**/iam-smart/profile", 35000);
    await waitText(t.s, "補上聯絡資料");

    const page = t.s.page;
    await page.locator('select[name="districtCode"]').waitFor({ state: "visible" });
    t.check("電話已按名冊預填", (await page.locator('input[name="phone"]').inputValue()) === CHAN.phone, await page.locator('input[name="phone"]').inputValue());
    t.check("電郵已按名冊預填", (await page.locator('input[name="email"]').inputValue()) === CHAN.email, await page.locator('input[name="email"]').inputValue());
    t.check("所屬區已按名冊預填", (await page.locator('select[name="districtCode"]').inputValue()) === "WC", await page.locator('select[name="districtCode"]').inputValue());
    t.check("大廈已按名冊預填", (await page.locator('input[name="building"]').inputValue()) === CHAN.building);
    t.check("街道已按名冊預填", (await page.locator('input[name="street"]').inputValue()) === CHAN.street);
    t.check("單位已按名冊預填", (await page.locator('input[name="flat"]').inputValue()) === "5A");
    t.check("樓層已按名冊預填", (await page.locator('input[name="floor"]').inputValue()) === "12");
    t.check("座數已按名冊預填", (await page.locator('input[name="block"]').inputValue()) === "A");

    // 更改一位電話號碼之後，原本名冊的核實不再適用，要重新收驗證碼。
    await page.locator('input[name="phone"]').fill("61234568");
    await page.locator('input[name="phoneCode"]').waitFor({ state: "visible" });
    t.check("改電話後出現驗證碼欄", await page.locator('[data-code="phone"]').isVisible());
    t.check("改電話後可以發送驗證碼", await page.getByRole("button", { name: "發送驗證碼" }).first().isVisible());

    // 密碼先不填：照樣可以離開這一頁，稍後投票時再被帶回來。
    await page.getByRole("button", { name: "稍後填寫" }).click();
    await waitUrl(t.s, "**/ballots");

    const voteLink = page.locator(`a[href="/polls/${pollId}/verify"]`).first();
    await voteLink.waitFor({ state: "visible", timeout: 15000 });
    // 表決列表載入後會再重繪一次，等它穩定再按，避免按到被抽換的節點。
    await page.waitForTimeout(800);
    try {
      await voteLink.click({ timeout: 8000 });
    } catch {
      await page.goto(`/polls/${pollId}/verify`);
    }
    await t.s.page.bringToFront();
    await waitUrl(t.s, "**/iam-smart/profile", 35000);
    await waitText(t.s, "補上聯絡資料");

    await page.locator('input[name="phone"]').fill("61234568");
    const code = await interceptCode(page, "/api/v1/iam-smart/codes", () =>
      page.getByRole("button", { name: "發送驗證碼" }).first().click(),
    );
    await page.locator('input[data-code="phone"]').fill(code);
    await page.getByRole("button", { name: "驗證", exact: true }).first().click();
    await waitText(t.s, "已驗證");

    await page.locator('input[name="password"]').fill(NEW_PASSWORD);
    await page.locator('input[name="passwordConfirm"]').fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "繼續" }).click();
    await waitUrl(t.s, "**/ballots");

    const first = await sessionAccount(t.s);
    t.check("補完資料後已登入", Boolean(first?.id), JSON.stringify(first));

    // 補上密碼之後，同一個帳戶可以用身份證號碼和密碼登入。
    await endSession(t.s);
    await t.s.goto("/sign-in");
    await fillHkid(page, CHAN.hkid);
    await page.locator('input[name="password"]').fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "登入", exact: true }).click();
    await waitUrl(t.s, "**/sign-in/verify");
    await page.locator('input[name="channel"]').first().waitFor({ state: "visible", timeout: 15000 });
    const loginCode = await interceptCode(page, "/api/v1/password-sessions/codes", () =>
      page.getByRole("button", { name: "發送驗證碼" }).click(),
    );
    await page.locator('input[name="code"]').fill(loginCode);
    await page.getByRole("button", { name: "驗證", exact: true }).click();
    await waitUrl(t.s, "**/ballots");
    const byPassword = await sessionAccount(t.s);
    t.check(
      "補密碼後可用身份證號碼和密碼登入",
      byPassword?.id === first.id,
      `期望 ${first.id}，實際 ${byPassword?.id}`,
    );

    // 再掃一次陳大文並確認：測試身份每次掃碼都建立新帳戶。
    await endSession(t.s);
    const before = await countByHkid(CHAN.hkid);
    await t.s.goto("/iam-smart");
    const { phone: again } = await qrOnPage(t.s);
    await confirmPerson(again, "陳大文");
    await again.getByText("已確認，可以關閉此頁。").waitFor({ state: "visible", timeout: 15000 });
    await t.s.page.bringToFront();
    await waitUrl(t.s, "**/iam-smart/profile", 35000);
    const second = await sessionAccount(t.s);
    t.check("再掃一次會建立另一個帳戶", Boolean(second?.id) && second.id !== first.id, `第一次 ${first.id}，第二次 ${second?.id}`);
    t.check("帳戶數目加一", (await countByHkid(CHAN.hkid)) === before + 1, `${before} → ${await countByHkid(CHAN.hkid)}`);

    // 自行註冊的帳戶也可以再綁定智方便（林可兒）。
    const lamId = await preparePerson(t, LAM, { bound: false });
    const lam = await t.extraSession();
    const lamLogin = await signIn(lam, LAM.hkid, NEW_PASSWORD);
    t.check("自行註冊的帳戶可以先登入", lamLogin.status === 200, JSON.stringify(lamLogin));
    await lam.goto("/profile");
    const bindLink = lam.page.getByRole("link", { name: "綁定智方便" });
    await bindLink.waitFor({ state: "visible", timeout: 15000 });
    await bindLink.click();
    await waitUrl(lam, /\/iam-smart(\?|$)/);
    const { phone: lamPhone } = await qrOnPage(lam);
    const lamConfirmed = await confirmPerson(lamPhone, "林可兒");
    t.check("已登入帳戶可以綁定智方便", lamConfirmed.status === 200 && lamConfirmed.body.status === "bound", JSON.stringify(lamConfirmed));
    await waitUrl(lam, "**/profile");
    await waitText(lam, "已綁定智方便");
    t.check("綁定後資料庫標記為已綁定", (await accountFields(lamId)).iam_bound === 1);
  },
};

/* ------------------------------------------------------------------ */
/* 發布 08                                                             */
/* ------------------------------------------------------------------ */

const R08 = {
  id: "R08",
  group: "account",
  title: "發布08：已綁定、未綁定、未完成與取消",
  async run(t) {
    await endSession(t.s);
    const leeId = await preparePerson(t, LEE, { bound: true });
    const wongId = await preparePerson(t, WONG, { bound: false });

    // 1. 李小玲已綁定：掃碼後直接進入原帳戶。
    const leeBefore = await countByHkid(LEE.hkid);
    const { phone: leePhone } = await openQr(t.s, { fromSignIn: true });
    await confirmPerson(leePhone, "李小玲");
    await waitUrl(t.s, "**/ballots");
    const leeWho = await sessionAccount(t.s);
    t.check("已綁定人士掃碼進入原帳戶", leeWho?.id === leeId, `期望 ${leeId}，實際 ${leeWho?.id}`);
    t.check("已綁定人士不會另開帳戶", (await countByHkid(LEE.hkid)) === leeBefore);

    // 2. 黃小童已註冊但未綁定：先問本人，按不確認就留在原頁。
    await endSession(t.s);
    const wongBefore = await countByHkid(WONG.hkid);
    const { phone: offerPhone } = await openQr(t.s);
    const offer = await confirmPerson(offerPhone, "黃小童");
    t.check("未綁定帳戶先問是否綁定", offer.status === 200 && offer.body.status === "bind_offer", JSON.stringify(offer));
    await offerPhone.getByText("此身份已經註冊，是否把智方便綁定到該帳戶？").waitFor({ state: "visible" });
    await offerPhone.getByRole("button", { name: "不綁定", exact: true }).click();
    await offerPhone.getByText("已選擇不綁定。你可以重新選擇身份，或取消。").waitFor({ state: "visible" });
    await t.s.page.waitForTimeout(1500);
    t.check("不確認時留在原頁", pathOf(t.s) === "/iam-smart", pathOf(t.s));
    const declined = await sessionAccount(t.s);
    t.check("不確認時沒有登入", declined === null, `${JSON.stringify(declined)} 在 ${pathOf(t.s)}`);
    t.check("不確認時沒有另開帳戶", (await countByHkid(WONG.hkid)) === wongBefore);
    t.check("不確認時仍未綁定", (await accountFields(wongId)).iam_bound === 0);

    // 3. 同一頁再選黃小童，按確認綁定並輸入密碼，成功後進入該帳戶。
    await offerPhone.getByRole("button", { name: /黃小童/ }).first().click();
    await submitConfirm(offerPhone);
    await offerPhone.getByRole("button", { name: "確認綁定", exact: true }).click();
    const bindPassword = offerPhone.locator('form.login-form input[type="password"]');
    await bindPassword.waitFor({ state: "visible", timeout: 15000 });
    await bindPassword.fill(NEW_PASSWORD);
    await offerPhone.getByRole("button", { name: "完成綁定", exact: true }).click();
    await offerPhone.getByText("已確認，可以關閉此頁。").waitFor({ state: "visible", timeout: 15000 });
    await waitUrl(t.s, "**/profile");
    await waitText(t.s, "已綁定智方便");
    t.check("確認綁定後進入原帳戶", (await sessionAccount(t.s))?.id === wongId, `期望 ${wongId}`);
    t.check("確認綁定後資料庫標記為已綁定", (await accountFields(wongId)).iam_bound === 1);

    // 4. 驗證未完成：不登入，可以刷新二維碼再掃。
    await endSession(t.s);
    await t.s.goto("/iam-smart");
    const { phone: incompletePhone } = await qrOnPage(t.s);
    await incompletePhone.getByRole("button", { name: "驗證未完成", exact: true }).click();
    await waitText(t.s, "智方便驗證未完成，請再試一次。");
    t.check("驗證未完成不登入", (await sessionAccount(t.s)) === null);
    const oldQr = await t.s.page.locator("img.iam-qr").getAttribute("data-iam-url");
    await t.s.page.getByRole("button", { name: "刷新二維碼" }).click();
    await t.s.page.waitForFunction(
      (old) => document.querySelector("img.iam-qr")?.getAttribute("data-iam-url") !== old,
      oldQr,
      { timeout: 15000 },
    );

    // 5. 取消：回到打開二維碼之前的頁面，不登入。用新的瀏覽器情境，
    // 避免前一段的掃碼輪詢在登出後把舊會話寫回去。
    const cancelSession = await t.extraSession();
    const { phone: cancelPhone } = await openQr(cancelSession, { fromSignIn: true });
    const cancelled = cancelPhone.waitForResponse(
      (response) =>
        response.url().endsWith("/api/v1/iam-smart/confirmations") &&
        response.request().method() === "POST",
    );
    await cancelPhone.getByRole("button", { name: "取消", exact: true }).click();
    await cancelled;
    await waitUrl(cancelSession, "**/sign-in");
    t.check("取消後回到原頁", pathOf(cancelSession) === "/sign-in", pathOf(cancelSession));
    t.check("取消後沒有登入", (await sessionAccount(cancelSession)) === null);
  },
};

/* ------------------------------------------------------------------ */
/* 發布 09                                                             */
/* ------------------------------------------------------------------ */

const R09 = {
  id: "R09",
  group: "account",
  title: "發布09：已登入帳戶綁定智方便與拒絕原因",
  async run(t) {
    await endSession(t.s);
    const lamId = await preparePerson(t, LAM, { bound: false });

    const lam = await t.extraSession();
    const login = await signIn(lam, LAM.hkid, NEW_PASSWORD);
    t.check("林可兒可以用密碼登入", login.status === 200, JSON.stringify(login));
    await lam.goto("/profile");
    const bindLink = lam.page.getByRole("link", { name: "綁定智方便" });
    await bindLink.waitFor({ state: "visible", timeout: 15000 });
    await bindLink.click();
    await waitUrl(lam, /\/iam-smart(\?|$)/);

    const { phone } = await qrOnPage(lam);
    const bound = await confirmPerson(phone, "林可兒");
    t.check("相同身份證可以綁定", bound.status === 200 && bound.body.status === "bound", JSON.stringify(bound));
    await waitUrl(lam, "**/profile");
    await waitText(lam, "已綁定智方便");
    t.check("綁定成功後沒有解除", (await lam.page.getByText("解除綁定").count()) === 0);
    t.check("資料庫標記為已綁定", (await accountFields(lamId)).iam_bound === 1);

    // 不同號碼：智方便傳回張俊傑，但本帳戶是林可兒。
    await lam.goto("/iam-smart?purpose=bind");
    const { phone: mismatchPhone } = await qrOnPage(lam);
    const mismatch = await confirmPerson(mismatchPhone, "張俊傑");
    const mismatchError = await waitError(mismatchPhone);
    t.check("不同身份證不能綁定", mismatch.status === 400, JSON.stringify(mismatch));
    t.check(
      "不同身份證會說明原因",
      mismatchError.includes("智方便傳回的身份證號碼與本帳戶不同，沒有綁定。"),
      mismatchError,
    );

    // 已綁在別處：新開一個 A123456(7) 帳戶，智方便傳回陳大文。
    // 測試號碼 A123456(7) 的校驗位不符合真實註冊規則，先用正常號碼註冊，
    // 再把帳戶改成測試號碼；這和智方便名冊建立帳戶的效果相同。
    const boundTestId = await ensureBoundTestAccount(t);
    const taken = await createAccount(t.browser, {
      hkid: makeHkid("Z", randomDigits()),
      nameZh: "後到測試",
      nameEn: "LATE Test",
      phone: randomPhone(),
      email: randomEmail("late"),
    });
    await patchAccount(taken.accountId, { hkid: CHAN.hkid, hkid_key: null, iam_bound: 0 });
    try {
      await taken.session.goto("/iam-smart?purpose=bind");
      const { phone: takenPhone } = await qrOnPage(taken.session);
      const takenResult = await confirmPerson(takenPhone, "陳大文");
      const takenError = await waitError(takenPhone);
      t.check("已綁在別處不能綁定", takenResult.status === 400, JSON.stringify(takenResult));
      t.check(
        "已綁在別處會說明原因",
        takenError.includes("此智方便身份已經綁定其他帳戶，沒有綁定。"),
        takenError,
      );
      t.check(
        "被拒絕的帳戶維持未綁定",
        (await accountFields(taken.accountId)).iam_bound === 0,
        taken.accountId,
      );
      t.check("原本已綁定的帳戶不受影響", (await accountFields(boundTestId)).iam_bound === 1);
    } finally {
      await taken.session.close();
    }
  },
};

/* ------------------------------------------------------------------ */
/* 發布 10                                                             */
/* ------------------------------------------------------------------ */

const R10 = {
  id: "R10",
  group: "account",
  title: "發布10：一般帳戶與管理員的登入方式不同",
  async run(t) {
    await endSession(t.s);
    const hkid = makeHkid("Z", randomDigits());
    const account = await createAccount(t.browser, {
      hkid,
      nameZh: "登入測試",
      nameEn: "SIGNIN Test",
      phone: randomPhone(),
      email: randomEmail("signin"),
    });
    await account.session.close();

    // 先用 API 登入一次，讓這一個瀏覽器成為已受信任；之後再由頁面走一次。
    const first = await signIn(t.s, hkid, NEW_PASSWORD);
    t.check("一般帳戶用身份證和密碼登入", first.status === 200 && first.body.status === "signed_in", JSON.stringify(first));
    await endSession(t.s);

    await t.s.goto("/sign-in");
    const page = t.s.page;
    await fillHkid(page, hkid);
    await page.locator('input[name="password"]').fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "登入", exact: true }).click();
    await waitUrl(t.s, "**/ballots");
    t.check("同一頁的身份證欄只收身份證", pathOf(t.s) === "/ballots", pathOf(t.s));
    t.check("一般登入頁沒有電話欄", (await page.locator('input[name="phone"]').count()) === 0);
    t.check("一般登入頁沒有電郵欄", (await page.locator('input[name="email"]').count()) === 0);

    const byPhone = await t.s.api("POST", "/api/v1/password-sessions", {
      hkid: account.phone,
      password: NEW_PASSWORD,
    });
    t.check(
      "電話號碼不能當身份證登入",
      byPhone.status === 400 && byPhone.body?.code === "sign_in_rejected",
      `${byPhone.status} ${JSON.stringify(byPhone.body)}`,
    );
    const byEmail = await t.s.api("POST", "/api/v1/password-sessions", {
      hkid: account.email,
      password: NEW_PASSWORD,
    });
    t.check(
      "電郵不能當身份證登入",
      byEmail.status === 400 && byEmail.body?.code === "sign_in_rejected",
      `${byEmail.status} ${JSON.stringify(byEmail.body)}`,
    );

    await t.s.goto("/admin/sign-in");
    await t.s.page.getByRole("heading", { name: "系統管理員登入" }).waitFor({ state: "visible" });
    t.check("管理員登入只有帳戶名稱和密碼兩欄", (await t.s.page.locator("form.login-form input").count()) === 2);
    t.check("管理員登入沒有身份證欄", (await t.s.page.locator('input[name="hkidPrefix"]').count()) === 0);
    t.check("管理員登入沒有驗證碼", (await t.s.page.getByText("驗證碼").count()) === 0);
    t.check("管理員登入沒有發送驗證碼", (await t.s.page.getByText("發送驗證碼").count()) === 0);
    t.check("管理員登入沒有忘記密碼", (await t.s.page.getByText("忘記密碼").count()) === 0);
  },
};

/* ------------------------------------------------------------------ */
/* 發布 11                                                             */
/* ------------------------------------------------------------------ */

const R11 = {
  id: "R11",
  group: "account",
  title: "發布11：新瀏覽器第一次用密碼登入要收驗證碼",
  async run(t) {
    await endSession(t.s, "R11-開始");
    const hkid = makeHkid("Z", randomDigits());
    const account = await createAccount(t.browser, {
      hkid,
      nameZh: "驗證測試",
      nameEn: "VERIFY Test",
      phone: randomPhone(),
      email: randomEmail("verify"),
    });
    await endSession(account.session, "R11-建立後");
    await account.session.close();

    const page = t.s.page;
    await t.s.goto("/sign-in");
    await fillHkid(page, hkid);
    await page.locator('input[name="password"]').fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "登入", exact: true }).click();

    // 這個瀏覽器沒有受信任紀錄，密碼通過後要先選收碼方式。
    await waitUrl(t.s, "**/sign-in/verify");
    const channels = page.locator('input[name="channel"]');
    // 競態問題：waitForURL 只代表路由換了，頻道清單是非同步載入的；一定要等
    // 第一個 radio 出現才數，否則會在 0 個 radio 的瞬間失敗。
    await channels.first().waitFor({ state: "visible", timeout: 15000 });
    t.check("新瀏覽器可以選電話或電郵收碼", (await channels.count()) === 2, `實際 ${await channels.count()} 個`);

    const code = await interceptCode(page, "/api/v1/password-sessions/codes", () =>
      page.getByRole("button", { name: "發送驗證碼" }).click(),
    );
    await page.locator('input[name="code"]').fill(code);
    await page.getByRole("button", { name: "驗證", exact: true }).click();
    await waitUrl(t.s, "**/ballots");
    t.check("輸入驗證碼後完成登入", pathOf(t.s) === "/ballots", pathOf(t.s));

    // 同一個瀏覽器再做一次：裝置已受信任，只需密碼。
    await endSession(t.s, "R11-登入後");
    await t.s.goto("/sign-in");
    await fillHkid(page, hkid);
    await page.locator('input[name="password"]').fill(NEW_PASSWORD);
    await page.getByRole("button", { name: "登入", exact: true }).click();
    await waitUrl(t.s, "**/ballots");
    t.check("同一瀏覽器再登入不需驗證碼", !t.s.page.url().includes("/sign-in/verify"), t.s.page.url());
  },
};

/* ------------------------------------------------------------------ */
/* 發布 12                                                             */
/* ------------------------------------------------------------------ */

const R12 = {
  id: "R12",
  group: "account",
  title: "發布12：密碼錯誤、停用、智方便與重設",
  async run(t) {
    await endSession(t.s);
    const leeId = await preparePerson(t, LEE, { bound: true });
    const page = t.s.page;

    // 第一次錯：分段提示。
    await t.s.goto("/sign-in");
    await fillHkid(page, LEE.hkid);
    await page.locator('input[name="password"]').fill("Wrong!pass1");
    await page.getByRole("button", { name: "登入", exact: true }).click();
    const firstError = await waitError(page);
    t.check(
      "第一次錯誤提示已錯一次、還會再錯兩次",
      firstError.includes("已經連續錯誤 1 次") && firstError.includes("再錯 2 次"),
      firstError,
    );

    // 第二次錯：再錯一次就停用。
    await page.locator('input[name="password"]').fill("Wrong!pass2");
    await page.getByRole("button", { name: "登入", exact: true }).click();
    // 第一次的錯誤提示仍然可見，不能只等 .form-error 出現，要等文字換成第二次。
    await waitText(t.s, "已經連續錯誤 2 次");
    const secondError = (await page.locator(".form-error").first().innerText()).trim();
    t.check(
      "第二次錯誤提示再錯一次就停用",
      secondError.includes("已經連續錯誤 2 次") && secondError.includes("再錯 1 次"),
      secondError,
    );
    t.check("錯兩次仍未停用", (await accountFields(leeId)).password_failures === 2);

    // 已錯兩次時改用智方便：成功，但錯誤次數不加一。
    await endSession(t.s);
    const { phone: iamPhone } = await openQr(t.s);
    await confirmPerson(iamPhone, "李小玲");
    await waitUrl(t.s, "**/ballots");
    t.check("錯兩次時智方便仍可登入", (await sessionAccount(t.s))?.id === leeId);
    const afterIam = await accountFields(leeId);
    t.check(
      "智方便登入不增加錯誤次數",
      afterIam.password_failures === 2 && afterIam.password_locked_until === null,
      JSON.stringify(afterIam),
    );

    // 第三次錯：這一頁停用 30 分鐘。輸入完整身份證時會先顯示停用提示，
    // 所以要看這次提交的回應，不能只等頁面上的提示框。
    await endSession(t.s);
    await t.s.goto("/sign-in");
    await fillHkid(page, LEE.hkid);
    await page.locator('input[name="password"]').fill("Wrong!pass3");
    const lockPending = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/v1/password-sessions") &&
        response.request().method() === "POST",
    );
    await page.getByRole("button", { name: "登入", exact: true }).click();
    const lockResponse = await lockPending;
    const lockBody = await lockResponse.json();
    t.check(
      "第三次錯誤後停用",
      lockResponse.status() === 403 && lockBody.code === "password_locked",
      `${lockResponse.status()} ${JSON.stringify(lockBody)}`,
    );
    await page.waitForTimeout(300);
    const lockNotice = await waitNotice(page);
    t.check("停用提示說明智方便仍可登入", lockNotice.includes("已綁定智方便的帳戶仍可掃碼登入"), lockNotice);
    t.check("已經留在登入頁", pathOf(t.s) === "/sign-in", pathOf(t.s));

    const lockedRow = await accountFields(leeId);
    const lockedUntil = new Date(lockedRow.password_locked_until);
    const minutes = (lockedUntil.getTime() - Date.now()) / 60000;
    t.check("錯誤次數記為三次", lockedRow.password_failures === 3, String(lockedRow.password_failures));
    t.check("停用大約 30 分鐘", minutes > 25 && minutes <= 31, `${minutes.toFixed(1)} 分鐘`);

    // 停用期間即使輸入正確密碼也不進入，表單鎖上。
    await t.s.goto("/sign-in");
    await fillHkid(page, LEE.hkid);
    const duringLock = await waitNotice(page);
    t.check(
      "停用期間正確密碼也不進入",
      duringLock.includes("密碼登入已停用（暫停），至"),
      duringLock,
    );
    t.check("停用期間密碼欄不能用", await page.locator('input[name="password"]').isDisabled());
    t.check("停用期間仍在登入頁", pathOf(t.s) === "/sign-in", pathOf(t.s));

    const probe = await t.extraSession();
    const lockedAttempt = await probe.api("POST", "/api/v1/password-sessions", {
      hkid: LEE.hkid,
      password: NEW_PASSWORD,
    });
    t.check(
      "停用期間介面與接口一致",
      lockedAttempt.status === 403 && lockedAttempt.body?.code === "password_locked",
      `${lockedAttempt.status} ${JSON.stringify(lockedAttempt.body)}`,
    );

    // 停用只限密碼登入頁；智方便仍可直接登入。
    await endSession(t.s);
    const { phone: lockedIamPhone } = await openQr(t.s);
    await confirmPerson(lockedIamPhone, "李小玲");
    await waitUrl(t.s, "**/ballots");
    t.check("停用期間智方便仍可登入", (await sessionAccount(t.s))?.id === leeId);
    t.check(
      "智方便登入不清零錯誤次數",
      (await accountFields(leeId)).password_failures === 3,
      String((await accountFields(leeId)).password_failures),
    );

    // 登出之後，原會話不能再打開要登入的頁。
    await endSession(t.s);
    await t.s.goto("/profile");
    await waitUrl(t.s, "**/sign-in");
    t.check("登出後舊會話要重新登入", pathOf(t.s) === "/sign-in", pathOf(t.s));
    t.check("登出後沒有帳戶", (await sessionAccount(t.s)) === null);

    // 管理員頁：三次之後停用，沒有忘記密碼。
    const consoleAdmin = await t.extraSession();
    await asAdmin(consoleAdmin);
    const adminName = `qa20${Date.now().toString(36)}`;
    await consoleAdmin.api(
      "POST",
      "/api/v1/admin/admins",
      { confirm: true, accountName: adminName, password: "Admin!Pass20" },
      201,
    );
    const adminPage = await t.extraSession();
    await adminPage.goto("/admin/sign-in");
    for (const [index, password] of ["AdminWrong1!", "AdminWrong2!"].entries()) {
      await adminPage.page.locator('input[name="accountName"]').fill(adminName);
      await adminPage.page.locator('input[name="password"]').fill(password);
      await adminPage.page.getByRole("button", { name: "登入", exact: true }).click();
      await waitText(adminPage, `已經連續錯誤 ${index + 1} 次`);
    }
    await adminPage.page.locator('input[name="password"]').fill("AdminWrong3!");
    await adminPage.page.getByRole("button", { name: "登入", exact: true }).click();
    const adminNotice = await waitNotice(adminPage.page);
    t.check("管理員三次後停用", adminNotice.includes("密碼登入頁正在停用，至"), adminNotice);
    t.check("管理員停用提示不提智方便", !adminNotice.includes("智方便"), adminNotice);
    t.check("管理員頁沒有忘記密碼", (await adminPage.page.getByText("忘記密碼").count()) === 0);
    t.check("管理員頁沒有重設密碼", (await adminPage.page.getByText("重設密碼").count()) === 0);

    const adminProbe = await t.extraSession();
    const adminLocked = await adminProbe.api("POST", "/api/v1/admin-sessions", {
      accountName: adminName,
      password: "Admin!Pass20",
    });
    t.check(
      "管理員停用期間正確密碼也不進入",
      adminLocked.status === 403 && adminLocked.body?.code === "password_locked",
      `${adminLocked.status} ${JSON.stringify(adminLocked.body)}`,
    );
    const [adminRows] = await db.query(
      "SELECT password_failures FROM administrators WHERE account_name = ?",
      [adminName],
    );
    t.check("管理員錯誤次數記為三次", Number(adminRows[0]?.password_failures) === 3, String(adminRows[0]?.password_failures));

    // 忘記密碼：沒有已驗證電話或電郵的帳戶不能用這個方式重設。
    const noContact = await createAccount(t.browser, {
      hkid: makeHkid("Z", randomDigits()),
      nameZh: "無聯絡測試",
      nameEn: "NO CONTACT Test",
      phone: randomPhone(),
      email: randomEmail("nocontact"),
    });
    await patchAccount(noContact.accountId, { phone: null, email: null });
    await noContact.session.close();
    const resetNoContact = await t.extraSession();
    await resetNoContact.goto("/reset-password");
    await fillHkid(resetNoContact.page, noContact.hkid);
    await resetNoContact.page.getByRole("button", { name: "下一步" }).click();
    await waitText(resetNoContact, "沒有已驗證的手提電話或電郵，不能用這個方式重設。");

    // 有已驗證電話的帳戶：用身份證找出電話，收驗證碼後設定新密碼。
    const resetAccount = await createAccount(t.browser, {
      hkid: makeHkid("Z", randomDigits()),
      nameZh: "重設測試",
      nameEn: "RESET Test",
      phone: randomPhone(),
      email: randomEmail("reset"),
    });
    await resetAccount.session.close();
    const reset = await t.extraSession();
    await reset.goto("/reset-password");
    await fillHkid(reset.page, resetAccount.hkid);
    await reset.page.getByRole("button", { name: "下一步" }).click();
    await reset.page.locator('input[name="channel"]').first().waitFor({ state: "visible", timeout: 15000 });
    const resetCode = await interceptCode(reset.page, "/api/v1/password-sessions/codes", () =>
      reset.page.getByRole("button", { name: "發送驗證碼" }).click(),
    );
    await reset.page.locator('input[name="code"]').fill(resetCode);
    await reset.page.getByRole("button", { name: "驗證", exact: true }).click();
    await reset.page.locator('input[name="password"]').waitFor({ state: "visible" });
    await reset.page.locator('input[name="password"]').fill("Reset1!pass");
    await reset.page.locator('input[name="passwordConfirm"]').fill("Reset1!pass");
    await reset.page.getByRole("button", { name: "確認重設密碼" }).click();
    await waitUrl(reset, "**/sign-in");
    const afterReset = await t.extraSession();
    const resetLogin = await signIn(afterReset, resetAccount.hkid, "Reset1!pass");
    t.check("重設後可以用新密碼登入", resetLogin.status === 200 && resetLogin.body.status === "signed_in", JSON.stringify(resetLogin));

    // 停用時間自然結束後，輸入一次正確密碼，次數才從零再計。
    await db.query(
      "UPDATE accounts SET password_locked_until = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE) WHERE id = ?",
      [leeId],
    );
    const unlocked = await t.extraSession();
    const unlockLogin = await signIn(unlocked, LEE.hkid, NEW_PASSWORD);
    t.check("停用時間結束後可以再用密碼登入", unlockLogin.status === 200, JSON.stringify(unlockLogin));
    const afterUnlock = await accountFields(leeId);
    t.check(
      "成功登入後錯誤次數清零、停用解除",
      afterUnlock.password_failures === 0 && afterUnlock.password_locked_until === null,
      JSON.stringify(afterUnlock),
    );
  },
};

export const cases = [R05, R07, R08, R09, R10, R11, R12];
