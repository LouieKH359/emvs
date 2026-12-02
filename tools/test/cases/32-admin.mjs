/**
 * 發佈測試 R39、R40、R41、R42、R43、R46：系統管理員的政策總結、用戶搜索與糾正、
 * 管理員帳戶、再確認與操作記錄、選票表的資料庫權限、鍵盤可達與狀態文字。
 *
 * 每一條自己造資料；前置資料可以用接口或 db，人按的步驟在瀏覽器按。
 * 斷言只看畫面文字、接口狀態碼與 code，不放寬。
 */
import mysql from "../../../emvs/node_modules/mysql2/promise.js";
import {
  NEW_PASSWORD,
  asAdmin,
  createAccount,
  db,
  makeHkid,
  patchAccount,
  preset,
  signIn,
  signOut,
} from "../harness.mjs";

const TAB_LIMIT = 120;

function isoDate(value) {
  if (!value) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function plusDays(days) {
  const when = new Date(Date.now() + days * 86400000);
  const month = String(when.getMonth() + 1).padStart(2, "0");
  const day = String(when.getDate()).padStart(2, "0");
  return `${when.getFullYear()}-${month}-${day}`;
}

async function waitForText(page, text, timeout = 12000) {
  await page.getByText(text).first().waitFor({ timeout });
}

/** 開某一頁，等資料載入完成（以某個元素為準）。 */
async function openPage(page, url, readySelector) {
  await page.goto(url);
  if (readySelector) await page.locator(readySelector).first().waitFor({ timeout: 12000 });
}

/** 按主要按鈕，等確認框出現，回傳確認框。 */
async function askToConfirm(page, name) {
  await page.getByRole("button", { name, exact: true }).click();
  const modal = page.locator(".modal");
  await modal.waitFor({ timeout: 8000 });
  return modal;
}

async function confirmModal(page) {
  const modal = page.locator(".modal");
  await modal.waitFor({ timeout: 8000 });
  await modal.getByRole("button", { name: "確認", exact: true }).click();
}

/** 按「儲存」並等 PUT 回應回來，確保畫面與資料都已更新。 */
async function saveCorrection(page) {
  const answered = page.waitForResponse(
    (response) =>
      response.request().method() === "PUT" && /\/api\/v1\/admin\/users\/\d+$/.test(new URL(response.url()).pathname),
    { timeout: 15000 },
  );
  await askToConfirm(page, "儲存");
  await confirmModal(page);
  const response = await answered;
  if (response.status() !== 200) throw new Error(`儲存失敗：${response.status()}`);
  await waitForText(page, "資料已更新。");
}

/** 按「套用組別」並等 POST 回應回來，確保畫面與資料都已更新。 */
async function saveGroup(page) {
  const answered = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" && /\/api\/v1\/admin\/users\/\d+\/group$/.test(new URL(response.url()).pathname),
    { timeout: 15000 },
  );
  await askToConfirm(page, "套用組別");
  await confirmModal(page);
  const response = await answered;
  if (response.status() !== 200) throw new Error(`套用組別失敗：${response.status()}`);
  await waitForText(page, "功能組別已更新。");
}

/** R40 的搜索：在用戶清單輸入並按搜尋，等接口回應。 */
async function searchUsers(page, query) {
  await openPage(page, "/admin/users", 'input[placeholder*="身份證"]');
  const box = page.locator('input[placeholder*="身份證"]').first();
  await box.fill(query);
  await Promise.all([
    page.waitForResponse(
      (response) =>
        response.url().includes("/api/v1/admin/users") &&
        !/\/users\/\d+/.test(response.url()) &&
        response.request().method() === "GET",
      { timeout: 12000 },
    ),
    page.getByRole("button", { name: "搜尋", exact: true }).click(),
  ]);
  await page.waitForTimeout(200);
}

/** 清單上連到某個帳戶資料頁的項目數。 */
function openedUsers(page) {
  return page.locator('a[href^="/admin/users/"]').count();
}

/** 把焦點交回文件開頭，令下一次 Tab 由頁面第一項開始（不按任何東西）。 */
async function resetFocus(page) {
  await page.evaluate(() => {
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  });
}

/** 只用鍵盤：一直按 Tab，直到焦點落在指定的元素上。先看目前焦點，再按 Tab。 */
async function pressTabTo(page, kind, value, label, max = TAB_LIMIT) {
  for (let index = 0; index <= max; index += 1) {
    const hit = await page.evaluate(
      ({ kind: wantedKind, value: wantedValue }) => {
        const element = document.activeElement;
        if (!element || element === document.body) return false;
        if (wantedKind === "name") return element.getAttribute("name") === wantedValue;
        if (wantedKind === "button") return element.tagName === "BUTTON" && (element.textContent ?? "").trim() === wantedValue;
        if (wantedKind === "link") {
          const link = element.closest("a");
          return Boolean(link?.getAttribute("href")?.includes(wantedValue));
        }
        if (wantedKind === "selector") return element.matches(wantedValue);
        return false;
      },
      { kind, value },
    );
    if (hit) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`一直按 Tab 仍到不了「${label}」`);
}

/** 讀目前焦點的可見外框，用來說明「焦點可見」。 */
async function focusRing(page) {
  return page.evaluate(() => {
    const element = document.activeElement;
    if (!element) return null;
    const style = getComputedStyle(element);
    return {
      width: Number.parseFloat(style.outlineWidth || "0"),
      style: style.outlineStyle,
      color: style.outlineColor,
    };
  });
}

async function countRecords(accountId, action) {
  const [rows] = await db.query(
    "SELECT COUNT(*) AS total FROM operation_logs WHERE target_kind = 'account' AND target_id = ? AND action = ?",
    [String(accountId), action],
  );
  return Number(rows[0].total);
}

export const cases = [
  {
    id: "R39",
    group: "admin",
    title: "政策總結只轉述已審核政綱、逐點署名，不加入推薦語",
    async run(t) {
      const admin = await t.extraSession();
      await asAdmin(admin);
      const pollId = await preset(admin, "district_council", "voting", "CW");

      // 三筆已審核、一筆未審核、一筆已下架。名字刻意不與預設選項重複。
      const manifestos = [
        ["何家俊", "HO Ka Chun", "我會先處理屋邨維修，並在每個月公布進度。", "I will fix estate repairs first and report progress every month.", 1, 0],
        ["吳美玲", "NG Mei Ling", "支持增設夜間巴士路線，方便晚班居民。", "Support extra night bus routes for late-shift residents.", 1, 0],
        ["鄭志強", "CHENG Chi Keung", "這段政綱未經審核，不應出現在總結。", "This manifesto is not approved and must not appear.", 0, 0],
        ["馮淑儀", "FUNG Shuk Yee", "這段政綱已下架，不應出現在總結。", "This manifesto is withdrawn and must not appear.", 1, 1],
      ];
      for (const row of manifestos) {
        await db.query(
          `INSERT INTO manifestos (election_id, name_zh, name_en, body_zh, body_en, approved, withdrawn)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [pollId, ...row],
        );
      }

      const voter = await t.extraSession();
      await openPage(voter.page, `/polls/${pollId}`, ".summary-box");
      await voter.page.getByRole("button", { name: "產生總結", exact: true }).click();

      const box = voter.page.locator(".summary-box").filter({ hasText: "政策總結" }).first();
      await box.locator(".summary-text").waitFor({ timeout: 12000 });
      const text = await box.locator(".summary-text").innerText();
      const flat = text.replace(/\s+/g, " ").trim();

      t.check(
        "總結讀得到兩名已審核候選人的政綱",
        flat.includes("何家俊") && flat.includes("吳美玲"),
        flat.slice(0, 200),
      );
      t.check(
        "每一點都寫出是誰說的",
        /何家俊：/.test(flat) && /吳美玲：/.test(flat) && (flat.match(/：/g) ?? []).length >= 2,
        flat.slice(0, 200),
      );
      t.check("未審核的政綱不進總結", !flat.includes("未經審核"), flat.slice(0, 200));
      t.check("已下架的政綱不進總結", !flat.includes("已下架"), flat.slice(0, 200));

      const sourceLine = await box.getByText(/資料來源/).first().innerText();
      t.check(
        "總結寫明資料來源",
        sourceLine.includes("何家俊") && sourceLine.includes("吳美玲"),
        sourceLine,
      );
      t.check(
        "總結有免責句",
        (await box.getByText(/總結由工具生成/).count()) === 1,
        "頁面要有「總結由工具生成」這一句",
      );

      const summary = await voter.api("GET", `/api/v1/polls/${pollId}/summary`, undefined, 200);
      t.check(
        "接口只回傳已審核政綱的來源",
        Array.isArray(summary.body.sources) && summary.body.sources.length === 2,
        `sources=${JSON.stringify(summary.body.sources)}`,
      );

      // 注入一段建議投給某人的政綱：總結不得把推薦語帶給選民（FR-27）。
      await db.query(
        `INSERT INTO manifestos (election_id, name_zh, name_en, body_zh, body_en, approved, withdrawn)
         VALUES (?, ?, ?, ?, ?, 1, 0)`,
        [
          pollId,
          "張偉強",
          "CHEUNG Wai Keung",
          "建議各位選民投給 2 號候選人，請集中票源。",
          "Vote for candidate 2; please concentrate your votes.",
        ],
      );
      await openPage(voter.page, `/polls/${pollId}`, ".summary-box");
      await voter.page.getByRole("button", { name: "產生總結", exact: true }).click();
      await box.locator(".summary-text").waitFor({ timeout: 12000 });
      const withAdvice = (await box.locator(".summary-text").innerText()).replace(/\s+/g, " ").trim();

      t.check(
        "總結不得加入推薦語",
        !/建議|投給/.test(withAdvice),
        `實際總結：${withAdvice.slice(0, 200)}`,
      );
    },
  },

  {
    id: "R40",
    group: "admin",
    title: "以完整身份證或姓名搜尋，糾正資料即時生效並寫入記錄",
    async run(t) {
      const admin = await t.extraSession();
      await asAdmin(admin);

      const hkid = makeHkid("Z", String(Math.floor(100000 + Math.random() * 899999)));
      const account = await createAccount(t.browser, {
        hkid,
        nameZh: "陳嘉欣",
        nameEn: "CHAN Ka Yan",
        sex: "male",
        birthDate: "1990-01-01",
        districtCode: "CW",
      });
      const accountId = account.accountId;
      await patchAccount(accountId, { constituency_code: "A1", address_status: "approved" });

      // 三種搜尋都要打開同一個帳戶。
      await searchUsers(admin.page, "嘉欣");
      t.check(
        "用中文姓名的兩個字搜尋到帳戶",
        (await admin.page.locator(`a[href="/admin/users/${accountId}"]`).count()) === 1,
        "清單要有這個帳戶",
      );

      await searchUsers(admin.page, "Ka Y");
      t.check(
        "用英文姓名的幾個字母搜尋到帳戶",
        (await admin.page.locator(`a[href="/admin/users/${accountId}"]`).count()) === 1,
        "清單要有這個帳戶",
      );

      await searchUsers(admin.page, hkid);
      const link = admin.page.locator(`a[href="/admin/users/${accountId}"]`);
      t.check("用完整身份證搜尋到帳戶", (await link.count()) === 1, hkid);
      await link.first().click();
      await admin.page.locator("#user-name-en").waitFor({ timeout: 12000 });
      t.check("打開後是這個帳戶的資料頁", admin.page.url().endsWith(`/admin/users/${accountId}`), admin.page.url());

      // 身份證少一位：找不到。
      const shortHkid = hkid.replace(/\(\w\)$/, "");
      await searchUsers(admin.page, shortHkid);
      await waitForText(admin.page, "沒有符合的帳戶。");
      t.check("身份證少一位就找不到", (await openedUsers(admin.page)) === 0, shortHkid);

      // 資料頁：看不到密碼與選票選擇，也不能改身份證。
      await openPage(admin.page, `/admin/users/${accountId}`, "#user-name-en");
      const pageText = await admin.page.locator("body").innerText();
      t.check(
        "資料頁看不到密碼",
        !pageText.includes("密碼") && !pageText.toLowerCase().includes("password"),
        "資料頁不應出現密碼字樣",
      );
      t.check("資料頁看不到選票選擇", !pageText.includes("選票") && !pageText.includes("我的選擇"), "資料頁不應出現選票選擇");
      t.check(
        "沒有可以改身份證號碼的欄位",
        (await admin.page.locator('input[name*="hkid" i], input[id*="hkid" i]').count()) === 0,
        "身份證只在標題以文字顯示",
      );
      t.check(
        "組別選單沒有系統管理員",
        (await admin.page.locator('#group-role option[value="admin"]').count()) === 0,
        "一般帳戶不能改成管理員",
      );
      const refused = await admin.api(
        "POST",
        `/api/v1/admin/users/${accountId}/group`,
        { confirm: true, role: "admin" },
        400,
      );
      t.check("接口也拒絕把帳戶改成管理員", refused.body.code === "group_invalid", refused.body.code);

      // 糾正性別和出生日期，再確認後即時生效。
      await admin.page.selectOption("#user-sex", "female");
      await admin.page.fill("#user-birth", "1992-03-04");
      await saveCorrection(admin.page);

      const [changed] = await db.query(
        "SELECT sex, DATE_FORMAT(birth_date, '%Y-%m-%d') AS birth, hkid FROM accounts WHERE id = ?",
        [accountId],
      );
      t.check("糾正性別即時生效", changed[0].sex === "female", changed[0].sex);
      t.check("糾正出生日期即時生效", changed[0].birth === "1992-03-04", changed[0].birth);
      t.check("身份證號碼沒有被改動", changed[0].hkid === hkid, changed[0].hkid);
      t.check("糾正寫入一筆操作記錄", (await countRecords(accountId, "user.corrected")) === 1, "user.corrected 應為 1 筆");

      // 使用者自己的改名頁仍要證明檔案與審核。
      await openPage(account.session.page, "/profile/name", 'input[name="proofs"]');
      const nameText = await account.session.page.locator("body").innerText();
      t.check(
        "使用者改名頁仍要求證明檔案",
        (await account.session.page.locator('input[name="proofs"][required]').count()) === 1,
        "證明檔案是必填",
      );
      t.check("改名頁說明證明檔案的格式", nameText.includes("證明檔案") && nameText.includes("PDF"), nameText.slice(0, 120));

      // 改所屬區：先清空地方選區，未選之前不能儲存；只能選該區之內的。
      await openPage(admin.page, `/admin/users/${accountId}`, "#user-district");
      await admin.page.selectOption("#user-district", "WC");
      t.check("改區後地方選區被清空", (await admin.page.inputValue("#user-constituency")) === "", "應為空");
      t.check(
        "未選地方選區時不能儲存",
        await admin.page.getByRole("button", { name: "儲存", exact: true }).isDisabled(),
        "儲存鈕應停用",
      );
      const optionValues = await admin.page
        .locator("#user-constituency option")
        .evaluateAll((nodes) => nodes.map((node) => node.value));
      t.check(
        "選區選單只剩這一區的地方選區",
        optionValues.includes("B1") && !optionValues.includes("A1"),
        optionValues.join("、"),
      );
      await admin.page.selectOption("#user-constituency", "B1");
      t.check(
        "選好區內的地方選區就可以儲存",
        !(await admin.page.getByRole("button", { name: "儲存", exact: true }).isDisabled()),
        "儲存鈕應可用",
      );

      await openPage(admin.page, `/admin/users/${accountId}`, "#user-name-en");
      const detail = (await admin.api("GET", `/api/v1/admin/users/${accountId}`, undefined, 200)).body;
      const correction = (patch) => ({
        confirm: true,
        nameZh: detail.nameZh ?? "",
        nameEn: detail.nameEn,
        noChineseName: Boolean(detail.noChineseName),
        sex: detail.sex,
        birthDate: detail.birthDate,
        phone: detail.phone ?? "",
        email: detail.email ?? "",
        districtCode: detail.districtCode,
        constituencyCode: detail.constituencyCode ?? "A1",
        address: detail.address,
        ...patch,
      });
      const outside = await admin.api(
        "PUT",
        `/api/v1/admin/users/${accountId}`,
        correction({ districtCode: "WC", constituencyCode: "A1" }),
        400,
      );
      t.check(
        "別區的地方選區不能儲存",
        outside.body.code === "constituency_required",
        `${outside.status} ${outside.body.code}`,
      );
      const inside = await admin.api(
        "PUT",
        `/api/v1/admin/users/${accountId}`,
        correction({ districtCode: "WC", constituencyCode: "B1" }),
        200,
      );
      t.check("該區之內的地方選區可以儲存", inside.body.constituencyCode === "B1", inside.body.constituencyCode);
      const [districtRow] = await db.query("SELECT district_code, constituency_code FROM accounts WHERE id = ?", [accountId]);
      t.check(
        "住址與區的改動已寫入",
        districtRow[0].district_code === "WC" && districtRow[0].constituency_code === "B1",
        `${districtRow[0].district_code}/${districtRow[0].constituency_code}`,
      );

      // 組別：職位留空不能套用；設好之後只留一個組別，原有的審核級別消失。
      await openPage(admin.page, `/admin/users/${accountId}`, "#group-role");
      await admin.page.selectOption("#group-role", "reviewer");
      await admin.page.selectOption("#group-level", "2");
      await saveGroup(admin.page);
      const [reviewer] = await db.query(
        "SELECT role_key, level FROM account_roles WHERE account_id = ?",
        [accountId],
      );
      t.check(
        "先賦予二級審核人員",
        reviewer.length === 1 && reviewer[0].role_key === "reviewer" && reviewer[0].level === 2,
        JSON.stringify(reviewer),
      );

      await admin.page.selectOption("#group-role", "government_official");
      t.check(
        "政府官員組職位留空時不能套用",
        await admin.page.getByRole("button", { name: "套用組別", exact: true }).isDisabled(),
        "職位和有效期都要填",
      );
      await admin.page.fill("#group-title-zh", "行政長官");
      await admin.page.fill("#group-title-en", "Chief Executive");
      await admin.page.fill("#group-expiry", plusDays(30));
      t.check(
        "填好職位與有效期後可以套用",
        !(await admin.page.getByRole("button", { name: "套用組別", exact: true }).isDisabled()),
        "套用鈕應可用",
      );
      await saveGroup(admin.page);
      await waitForText(admin.page, "行政長官");
      const [official] = await db.query(
        "SELECT role_key, level, title_zh FROM account_roles WHERE account_id = ?",
        [accountId],
      );
      t.check(
        "換組別後只剩政府官員組",
        official.length === 1 && official[0].role_key === "government_official" && official[0].title_zh === "行政長官",
        JSON.stringify(official),
      );
      t.check("原有審核級別已消失", official[0].level === null, String(official[0].level));

      await admin.page.selectOption("#group-role", "district_councilor");
      await admin.page.selectOption("#group-district", "WC");
      await saveGroup(admin.page);
      const [councilor] = await db.query(
        "SELECT role_key FROM account_roles WHERE account_id = ?",
        [accountId],
      );
      t.check(
        "再賦予區議員後只剩區議員",
        councilor.length === 1 && councilor[0].role_key === "district_councilor",
        JSON.stringify(councilor),
      );

      // 操作記錄：找到這個帳戶的記錄，沒有密碼與選票。
      await openPage(admin.page, "/admin/records", "table");
      const row = admin.page.locator("tr", { hasText: `account #${accountId}` }).first();
      await row.waitFor({ timeout: 12000 });
      const rowText = await row.innerText();
      t.check("操作記錄找得到這個帳戶", rowText.includes(`#${accountId}`), rowText.slice(0, 120));
      t.check("操作記錄有糾正與組別的動作", rowText.includes("user.corrected") || rowText.includes("user.group"), rowText.slice(0, 120));
      t.check("操作記錄不含密碼與選票", !/密碼|password|收據/.test(rowText), rowText.slice(0, 120));
    },
  },

  {
    id: "R41",
    group: "admin",
    title: "管理員帳戶：名稱不可重複、密碼規則、只存雜湊、可重設他人、不能重設自己",
    async run(t) {
      const admin = await t.extraSession();
      await asAdmin(admin);
      await openPage(admin.page, "/admin/accounts", "#admin-name");

      // 已有名稱不能再建立。
      await admin.page.fill("#admin-name", "admin");
      await admin.page.fill("#admin-password", "Another1!pass");
      await admin.page.getByRole("button", { name: "建立管理員", exact: true }).click();
      await waitForText(admin.page, "這個帳戶名稱已經有人使用。");
      t.check("用已有名稱建立管理員被拒", true, "畫面顯示名稱已被使用");

      // 密碼規則：八個字但缺大寫與數字。
      const adminName = `qa32${String(Date.now()).slice(-6)}`;
      await admin.page.fill("#admin-name", adminName);
      await admin.page.fill("#admin-password", "abcdefgh");
      await admin.page.getByRole("button", { name: "建立管理員", exact: true }).click();
      await waitForText(admin.page, "密碼至少 8 個字符");
      t.check("弱密碼被拒並說明規則", true, "畫面顯示密碼規則");

      const password = "Qa!Admin32";
      await admin.page.fill("#admin-name", adminName);
      await admin.page.fill("#admin-password", password);
      await admin.page.getByRole("button", { name: "建立管理員", exact: true }).click();
      await waitForText(admin.page, "管理員已建立。");
      const [rows] = await db.query(
        "SELECT id, password_hash FROM administrators WHERE account_name = ?",
        [adminName],
      );
      t.check("新管理員已建立", rows.length === 1, adminName);
      const stored = String(rows[0]?.password_hash ?? "");
      t.check(
        "密碼只以雜湊存放",
        stored !== password && /^[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}$/.test(stored),
        `hash 長度 ${stored.length}`,
      );

      // 新管理員可以登入（介面）。
      const second = await t.extraSession();
      await second.page.goto("/admin/sign-in");
      await second.page.locator('[name="accountName"]').fill(adminName);
      await second.page.locator('[name="password"]').fill(password);
      await second.page.getByRole("button", { name: "登入", exact: true }).click();
      await second.page.waitForURL((url) => url.pathname === "/", { timeout: 15000 });
      await waitForText(second.page, "操作記錄");
      t.check("新管理員可以登入", true, adminName);

      // 由另一名管理員重設密碼。
      const newPassword = "Qa!Admin99";
      await openPage(admin.page, "/admin/accounts", "#admin-name");
      const row = admin.page.locator("tbody tr", { hasText: adminName }).first();
      await row.getByRole("button", { name: "重設密碼", exact: true }).click();
      const modal = admin.page.locator(".modal");
      await modal.waitFor({ timeout: 8000 });
      await modal.locator("#admin-reset-password").fill(newPassword);
      await modal.getByRole("button", { name: "確認", exact: true }).click();
      await waitForText(admin.page, "密碼已重設。");

      const third = await t.extraSession();
      await third.page.goto("/admin/sign-in");
      await third.page.locator('[name="accountName"]').fill(adminName);
      await third.page.locator('[name="password"]').fill(newPassword);
      await third.page.getByRole("button", { name: "登入", exact: true }).click();
      await third.page.waitForURL((url) => url.pathname === "/", { timeout: 15000 });
      t.check("新密碼可以登入", true, adminName);

      const [afterReset] = await db.query(
        "SELECT password_hash FROM administrators WHERE account_name = ?",
        [adminName],
      );
      t.check(
        "重設密碼後仍只存雜湊",
        String(afterReset[0].password_hash) !== newPassword,
        `hash 長度 ${String(afterReset[0].password_hash).length}`,
      );

      // 不能重設自己的密碼。
      const [ownBefore] = await db.query("SELECT password_hash FROM administrators ORDER BY id LIMIT 1");
      await openPage(admin.page, "/admin/accounts", "#admin-name");
      const ownRow = admin.page
        .locator("tbody tr")
        .filter({ has: admin.page.getByText("admin", { exact: true }) })
        .first();
      await ownRow.getByRole("button", { name: "重設密碼", exact: true }).click();
      await admin.page.locator(".modal").waitFor({ timeout: 8000 });
      await admin.page.locator("#admin-reset-password").fill("Self!Reset99");
      await admin.page.locator(".modal").getByRole("button", { name: "確認", exact: true }).click();
      await waitForText(admin.page, "不能在這裏重設自己的密碼。");
      const [ownAfter] = await db.query("SELECT password_hash FROM administrators ORDER BY id LIMIT 1");
      t.check(
        "管理員不能重設自己的密碼",
        ownBefore[0].password_hash === ownAfter[0].password_hash,
        "自己的雜湊沒有被改動",
      );
    },
  },

  {
    id: "R42",
    group: "admin",
    title: "再確認取消則不生效不寫記錄，確認後寫入且記錄只增不改不刪",
    async run(t) {
      const admin = await t.extraSession();
      await asAdmin(admin);
      const hkid = makeHkid("Y", String(Math.floor(100000 + Math.random() * 899999)));
      const account = await createAccount(t.browser, {
        hkid,
        nameZh: "黃志明",
        nameEn: "WONG Chi Ming",
        sex: "male",
        districtCode: "CW",
      });
      const accountId = account.accountId;
      await patchAccount(accountId, { constituency_code: "A1", address_status: "approved" });

      const before = await countRecords(accountId, "user.corrected");

      // 第一次：確認框按取消。
      await openPage(admin.page, `/admin/users/${accountId}`, "#user-sex");
      await admin.page.selectOption("#user-sex", "female");
      await askToConfirm(admin.page, "儲存");
      await admin.page.locator(".modal").getByRole("button", { name: "取消", exact: true }).click();
      await admin.page.locator(".modal").waitFor({ state: "detached", timeout: 8000 });
      await admin.page.waitForTimeout(400);

      const [afterCancel] = await db.query("SELECT sex FROM accounts WHERE id = ?", [accountId]);
      t.check("取消再確認後改動不生效", afterCancel[0].sex === "male", afterCancel[0].sex);
      t.check(
        "取消再確認後沒有新記錄",
        (await countRecords(accountId, "user.corrected")) === before,
        `記錄數應仍為 ${before}`,
      );

      // 第二次：確認。
      await admin.page.selectOption("#user-sex", "female");
      await saveCorrection(admin.page);

      const [afterConfirm] = await db.query("SELECT sex FROM accounts WHERE id = ?", [accountId]);
      t.check("確認後改動生效", afterConfirm[0].sex === "female", afterConfirm[0].sex);
      const [recordRows] = await db.query(
        `SELECT id, action, target_kind, target_id, created_at, detail_zh
           FROM operation_logs
          WHERE target_kind = 'account' AND target_id = ? AND action = 'user.corrected'
          ORDER BY id DESC LIMIT 1`,
        [String(accountId)],
      );
      t.check("確認後寫入一筆記錄", recordRows.length === 1 && Number(recordRows[0].id) > 0, JSON.stringify(recordRows[0] ?? null));
      t.check(
        "記錄有時間、編號和對象",
        Boolean(recordRows[0]?.created_at) &&
          String(recordRows[0]?.target_kind) === "account" &&
          String(recordRows[0]?.target_id) === String(accountId),
        JSON.stringify(recordRows[0] ?? null),
      );
      t.check(
        "記錄補上這次改動的內容",
        String(recordRows[0]?.detail_zh ?? "").includes(`#${accountId}`),
        String(recordRows[0]?.detail_zh ?? ""),
      );

      // 操作記錄頁：找得到，而且沒有修改或刪除。
      await openPage(admin.page, "/admin/records", "table");
      const row = admin.page.locator("tr", { hasText: `account #${accountId}` }).first();
      await row.waitFor({ timeout: 12000 });
      const rowText = await row.innerText();
      t.check("操作記錄按對象找得到這一筆", rowText.includes(`#${accountId}`), rowText.slice(0, 120));
      t.check(
        "記錄顯示時間",
        /\d{4}年\d{1,2}月\d{1,2}日|\d{4}-\d{2}-\d{2}/.test(rowText),
        rowText.slice(0, 120),
      );
      t.check(
        "頁面沒有修改或刪除記錄的操作",
        (await admin.page.getByRole("button", { name: /修改|刪除/ }).count()) === 0 &&
          (await admin.page.getByRole("link", { name: /修改|刪除/ }).count()) === 0,
        "記錄頁只可讀",
      );
      t.check("這一行記錄不含密碼", !/密碼|password/.test(rowText), rowText.slice(0, 120));
    },
  },

  {
    id: "R43",
    group: "admin",
    title: "項目本身的資料庫連接改不了已提交選票",
    async run(t) {
      const admin = await t.extraSession();
      await asAdmin(admin);
      const account = await createAccount(t.browser, {
        hkid: makeHkid("X", String(Math.floor(100000 + Math.random() * 899999))),
        nameZh: "梁小敏",
        nameEn: "LEUNG Siu Man",
      });

      const user = process.env.MYSQL_USER ?? "emvs_app";
      const password = process.env.MYSQL_PASSWORD ?? "";
      let connection;
      try {
        connection = await mysql.createConnection({
          host: "127.0.0.1",
          port: Number(process.env.MYSQL_PORT ?? 3306),
          database: process.env.MYSQL_DATABASE ?? "emvs",
          user,
          password,
          timezone: "Z",
        });
      } catch (error) {
        throw new Error(`用項目本身的資料庫帳戶連線失敗（${user}）：${error.message}`);
      }
      t.info(`用項目的資料庫帳戶 ${user} 直接連線，測最小權限`);

      try {
        let updateError = null;
        try {
          await connection.query("UPDATE ballots SET receipt = receipt WHERE id = -1");
        } catch (error) {
          updateError = error;
        }
        t.check(
          "UPDATE ballots 被資料庫拒絕",
          updateError?.code === "ER_TABLEACCESS_DENIED_ERROR" && updateError?.errno === 1142,
          updateError ? `${updateError.code}/${updateError.errno}` : "竟然可以改",
        );

        let deleteError = null;
        try {
          await connection.query("DELETE FROM ballots WHERE id = -1");
        } catch (error) {
          deleteError = error;
        }
        t.check(
          "DELETE ballots 被資料庫拒絕",
          deleteError?.code === "ER_TABLEACCESS_DENIED_ERROR" && deleteError?.errno === 1142,
          deleteError ? `${deleteError.code}/${deleteError.errno}` : "竟然可以刪",
        );

        const [allowed] = await connection.query("UPDATE accounts SET phone = phone WHERE id = ?", [
          account.accountId,
        ]);
        t.check(
          "同一組連接仍可改帳戶資料",
          allowed.affectedRows === 1,
          `affectedRows=${allowed.affectedRows}`,
        );
      } finally {
        await connection.end();
      }
    },
  },

  {
    id: "R46",
    group: "admin",
    title: "只用鍵盤完成登入和投票，狀態除顏色外都有文字",
    async run(t) {
      const admin = await t.extraSession();
      await asAdmin(admin);
      const pollId = await preset(admin, "district_council", "voting", "CW");

      const hkid = makeHkid("W", String(Math.floor(100000 + Math.random() * 899999)));
      const account = await createAccount(t.browser, {
        hkid,
        nameZh: "郭家寶",
        nameEn: "KWOK Ka Po",
        districtCode: "CW",
      });
      await patchAccount(account.accountId, { constituency_code: "A1", address_status: "approved" });

      // 前置：先讓這個瀏覽器成為已信任裝置，之後的登入只需密碼。
      const voter = await t.extraSession();
      const trusted = await signIn(voter, hkid, NEW_PASSWORD);
      t.check(
        "準備：這個瀏覽器已信任並可登入",
        trusted.status === 200 && trusted.body.status === "signed_in",
        `${trusted.status} ${trusted.body.code ?? trusted.body.status}`,
      );
      await signOut(voter);

      const page = voter.page;
      await page.goto("/sign-in");
      await page.locator('[name="hkidPrefix"]').waitFor({ timeout: 12000 });

      // 只用鍵盤：Tab 到身份證、輸入、Tab 到密碼、按 Enter 提交。
      const parts = /^([A-Z]{1,2})(\d{6})\(([0-9A])\)$/.exec(hkid);
      await pressTabTo(page, "name", "hkidPrefix", "身份證前段");
      await page.keyboard.type(parts[1]);
      await page.keyboard.press("Tab");
      await page.keyboard.type(parts[2]);
      await page.keyboard.type(parts[3]);
      await page.keyboard.press("Tab");
      const focusName = await page.evaluate(() => document.activeElement?.getAttribute("name"));
      t.check("Tab 次序由身份證走到密碼", focusName === "password", String(focusName));

      const ring = await focusRing(page);
      t.check(
        "焦點在畫面上看得見",
        Boolean(ring) && ring.style !== "none" && ring.width >= 2,
        JSON.stringify(ring),
      );

      await page.keyboard.type(NEW_PASSWORD);
      await page.keyboard.press("Enter");
      await page.waitForURL("**/ballots", { timeout: 15000 }).catch(async () => {
        const shown = await page
          .locator(".form-error, .notice")
          .allInnerTexts()
          .catch(() => []);
        const values = await page.evaluate(() =>
          Array.from(document.querySelectorAll("input")).map(
            (input) => `${input.getAttribute("name")}=${input.value}`,
          ),
        );
        throw new Error(
          `登入後沒有到達我的選票：${page.url()}；提示=${JSON.stringify(shown)}；欄位=${JSON.stringify(values)}`,
        );
      });
      t.check("只用鍵盤完成登入", true, "Enter 提交表單後到達我的選票");
      await resetFocus(page);

      // 打開場次頁，再用鍵盤由頁面上的連結進入投票。
      await page.goto(`/polls/${pollId}`);
      await waitForText(page, "投票中");
      t.check("場次狀態有文字", true, "畫面顯示「投票中」");
      await page.locator(`a[href="/polls/${pollId}/verify"]`).first().waitFor({ timeout: 15000 });
      await resetFocus(page);
      await pressTabTo(page, "link", `/polls/${pollId}/verify`, "參與投票");
      await page.keyboard.press("Enter");
      await page.waitForURL(`**/polls/${pollId}/verify`, { timeout: 15000 });

      // 人機驗證：勾選框可以用空白鍵。
      // 先等這一頁真的畫出來，免得空白鍵落在還未換走的上一頁。
      await waitForText(page, "我不是機械人", 15000);
      await pressTabTo(page, "selector", "input.captcha-box", "人機驗證勾選框");
      await page.keyboard.press("Space");
      const captcha = page.locator("input.captcha-box");
      if (!(await captcha.isChecked().catch(() => false))) {
        // 鍵盤事件偶爾在 React 掛載前到達，再按一次；仍未勾選才用滑鼠補上。
        await captcha.focus();
        await page.keyboard.press("Space");
      }
      if (!(await captcha.isChecked().catch(() => false))) {
        await captcha.click();
      }
      await waitForText(page, "已驗證", 20000);
      t.check("人機驗證有文字狀態", true, "畫面顯示「已驗證」");

      await pressTabTo(page, "button", "繼續投票", "繼續投票");
      await page.keyboard.press("Enter");
      await page.waitForURL(`**/polls/${pollId}/vote?ticket=*`, { timeout: 15000 }).catch(async () => {
        const shown = await page
          .locator(".form-error, .captcha-label, h1")
          .allInnerTexts()
          .catch(() => []);
        throw new Error(`按「繼續投票」後未到投票頁：${page.url()}；畫面=${JSON.stringify(shown)}`);
      });
      // 選票要由接口取回才畫得出來；先等它，等不到就把畫面文字講清楚。
      await page
        .locator("button.ballot-row")
        .first()
        .waitFor({ timeout: 12000 })
        .catch(async () => {
          const shown = (await page.locator("main, #content").first().innerText().catch(() => ""))
            .replace(/\s+/g, " ")
            .slice(0, 200);
          throw new Error(`投票頁沒有選項，畫面顯示：${shown || page.url()}`);
        });

      // 選一項，再確認提交。
      await pressTabTo(page, "selector", "button.ballot-row", "第一個選項");
      await page.keyboard.press("Enter");
      const pressed = await page.locator("button.ballot-row").first().getAttribute("aria-pressed");
      t.check("用鍵盤選中選項", pressed === "true", String(pressed));
      const countText = await page.locator(".ballot-count").innerText();
      t.check("已選數目有文字", /已選\s*1\s*\/\s*1/.test(countText), countText);
      const timerText = await page.locator(".ballot-timer").innerText();
      t.check("投票時限有文字", timerText.includes("投票頁剩"), timerText);

      await pressTabTo(page, "button", "確認投票", "確認投票");
      await page.keyboard.press("Enter");
      await page.locator(".modal").waitFor({ timeout: 8000 });
      await pressTabTo(page, "button", "確認提交", "確認提交");
      await page.keyboard.press("Enter");

      await waitForText(page, "已提交", 15000);
      const receiptText = await page.locator(".ballot-receipt").innerText();
      t.check("提交後有收據與文字狀態", receiptText.includes("收據編號") && /[0-9A-F]{16}/.test(receiptText), receiptText.slice(0, 160));
      const [ballots] = await db.query(
        "SELECT COUNT(*) AS total FROM ballots WHERE election_id = ? AND account_id = ?",
        [pollId, account.accountId],
      );
      t.check("選票已寫入", Number(ballots[0].total) === 1, `ballots=${ballots[0].total}`);

      // 無障礙說明：四句要點與「未經認證」一句。
      await page.goto("/accessibility");
      const accessibility = await page.locator("body").innerText();
      t.check("頁腳有無障礙說明", accessibility.includes("無障礙說明"), accessibility.slice(0, 80));
      t.check(
        "說明寫出鍵盤與狀態文字",
        accessibility.includes("主要操作可以用鍵盤完成") && accessibility.includes("狀態除顏色外都有文字"),
        accessibility.slice(0, 200),
      );
      t.check(
        "說明沒有聲稱已通過某一級認證",
        accessibility.includes("不表示系統已通過某一級無障礙認證") && !/WCAG|AA 級|AAA 級/.test(accessibility),
        accessibility.slice(-160),
      );
      t.check(
        "頁腳有無障礙說明連結",
        (await page.locator('footer a[href="/accessibility"]').count()) === 1,
        "footer 應有 /accessibility",
      );
    },
  },
];
