/**
 * 發布測試 13–18：個人資料、住址、登記核對、審核期間的投票資格、改名遮蔽、證明檔案。
 *
 * 每一條都自己造帳戶與場次；人手的步驟在瀏覽器按，前置資料用接口或 db。
 */
import fs from "node:fs";
import path from "node:path";
import {
  root,
  asAdmin,
  castBallot,
  createAccount,
  createPoll,
  db,
  humanTicket,
  iso,
  makeHkid,
  openPoll,
  patchAccount,
  preset,
  setPollStatus,
  signIn,
} from "../harness.mjs";

const tmpDir = path.join(root, ".tmp", "proofs");

/** 造一個小檔案，模擬真上傳。 */
function proofFile(name, buffer) {
  fs.mkdirSync(tmpDir, { recursive: true });
  const file = path.join(tmpDir, name);
  fs.writeFileSync(file, buffer);
  return file;
}

function pdfBytes(extra = "") {
  return Buffer.from(`%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n${extra}%%EOF\n`, "latin1");
}

const PNG_1PX = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);

/** 1×1 JPEG：SOI、JFIF、EOI 齊全。 */
const JPEG_1PX = Buffer.from(
  "/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAACf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AKp//2Q==",
  "base64",
);

function randomHkid(prefix = "Z") {
  return makeHkid(prefix, String(Math.floor(100000 + Math.random() * 899999)));
}

/** 身份證六個數字的最後四位，用來查自己的選票。 */
function lastFourOf(hkid) {
  const digits = hkid.replace(/\D/g, "");
  return digits.slice(0, 6).slice(-4);
}

async function newAdmin(t) {
  const admin = await t.extraSession();
  await asAdmin(admin);
  return admin;
}

/**
 * 授予組別。harness.setRole 把欄位包在 group 之下，與路由收的扁平 groupBody 不符，
 * 這裡照接口格式直接送，避免前置資料靜靜地沒生效。
 */
async function assignGroup(admin, accountId, body) {
  const result = await admin.api("POST", `/api/v1/admin/users/${accountId}/group`, { confirm: true, ...body });
  if (result.status !== 200) throw new Error(`授予組別失敗：${result.status} ${JSON.stringify(result.body)}`);
  return result.body;
}

/** 按表單的提交鈕，等接口回應，回傳狀態與內容。 */
async function submitAndWait(s, urlPart) {
  const [response] = await Promise.all([
    s.page.waitForResponse((item) => item.url().includes(urlPart) && item.request().method() === "POST", { timeout: 20000 }),
    s.page.locator('form button[type="submit"]').last().click(),
  ]);
  let body = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  return { status: response.status(), body };
}

/** 人機驗證：勾選、等計時、按繼續，然後停在選票頁。 */
async function passHumanCheck(s, pollId) {
  await s.goto(`/polls/${pollId}`);
  await s.clickText("參與投票");
  await s.page.waitForURL(/\/polls\/[^/]+\/verify/, { timeout: 10000 });
  const box = s.page.locator(".captcha-row input[type=checkbox]");
  await box.waitFor({ state: "visible", timeout: 10000 });
  await box.check();
  const go = s.page.getByRole("button", { name: "繼續投票" });
  await go.waitFor({ state: "visible", timeout: 8000 });
  await go.click();
  await s.page.waitForURL(/\/polls\/[^/]+\/vote/, { timeout: 12000 });
  await s.page.waitForTimeout(400);
}

/** 在選票頁選一項、確認、提交。 */
async function castThroughUi(s, optionText = "選項甲") {
  const option = s.page.getByRole("button", { name: optionText });
  await option.waitFor({ state: "visible", timeout: 10000 });
  await option.click();
  await s.page.getByRole("button", { name: "確認投票", exact: true }).click();
  await s.page.getByRole("button", { name: "確認提交", exact: true }).click();
  await s.page.waitForTimeout(900);
}

export const cases = [
  {
    id: "R13",
    group: "profile",
    title: "未補齊的帳戶按投票或參選都被帶回補資料",
    async run(t) {
      const admin = await newAdmin(t);
      // 一場正在投票的區議會場次，讓「參與投票」真的出現。
      const votingPoll = await preset(admin, "district_council", "voting", "WC");
      // 另一場參選中、未開始投票的場次，讓「參選申請」本身可以進入。
      const candidacyPoll = await createPoll(admin, {
        candidacyOpensAt: iso(-30),
        candidacyClosesAt: iso(120),
        votingOpensAt: iso(180),
        votingClosesAt: iso(240),
      });
      await setPollStatus(admin, candidacyPoll, "not_started");

      // 發布 07 留下的帳戶：名冊有電話、電郵、住址和所屬區，住址已按名冊核實，
      // 但密碼未設定，所以 FR-46 的資料尚未補齊。
      const account = await createAccount(t.browser, { hkid: randomHkid("Z") });
      await patchAccount(account.accountId, { password_hash: "", address_status: "approved" });
      const [fixture] = await db.query(
        "SELECT phone, email, district_code, building, street, password_hash, address_status FROM accounts WHERE id = ?",
        [account.accountId],
      );
      t.check(
        "前置帳戶只缺密碼",
        Boolean(fixture[0].phone) &&
          Boolean(fixture[0].email) &&
          Boolean(fixture[0].district_code) &&
          Boolean(fixture[0].building) &&
          fixture[0].password_hash === "" &&
          fixture[0].address_status === "approved",
        JSON.stringify(fixture[0]),
      );
      const s = account.session;

      await s.goto(`/polls/${votingPoll}`);
      const pollText = await s.bodyText();
      t.check("投票中的場次有投票入口", pollText.includes("參與投票"));
      await s.clickText("參與投票");
      await s.page.waitForTimeout(800);
      const afterVote = await s.bodyText();
      const voteUrl = s.page.url();
      const voteBack = afterVote.includes("補上聯絡資料");

      await s.goto(`/polls/${candidacyPoll}`);
      t.check("參選中的場次有參選入口", (await s.bodyText()).includes("參選申請"));
      await s.clickText("參選申請");
      await s.page.waitForTimeout(800);
      const afterApply = await s.bodyText();
      const applyUrl = s.page.url();
      const forms = await s.page.locator("textarea").count();
      const applyBack = afterApply.includes("補上聯絡資料") && forms === 0;

      // 兩次都要回到補資料；分開寫成一條，失敗時一次看到兩邊的實況。
      t.check(
        "按投票和參選都被帶回補資料",
        voteBack && applyBack,
        `投票後 ${voteUrl}${voteBack ? "（已帶回）" : `（沒有人補資料，畫面：${afterVote.replace(/\s+/g, " ").slice(0, 60)}）`}；` +
          `參選後 ${applyUrl}${applyBack ? "（已帶回）" : `（仍顯示 ${forms} 個政綱欄，畫面：${afterApply.replace(/\s+/g, " ").slice(0, 60)}）`}`,
      );
    },
  },

  {
    id: "R14",
    group: "profile",
    title: "住址只填大廈可以提交，全部留空不能提交，通過後分行顯示",
    async run(t) {
      const admin = await newAdmin(t);
      const account = await createAccount(t.browser, { hkid: randomHkid("Z") });
      const s = account.session;
      const proof = proofFile(`r14-${Date.now()}.pdf`, pdfBytes());

      await s.goto("/profile/address");
      const maps = await s.page.locator("iframe, canvas, .map, [class*='district-map']").count();
      t.check("住址頁沒有地圖", maps === 0, `找到 ${maps} 個地圖元素`);
      t.check("住址頁沒有地圖字樣", !(await s.bodyText()).includes("地圖"));

      // 表單會預填現有住址；先清空，才測「大廈與街道都留空」。
      for (const field of ["flat", "floor", "block", "building", "estate", "street"]) {
        await s.page.fill(`input[name=${field}]`, "");
      }
      await s.page.selectOption("select[name=districtCode]", "CW");
      await s.page.setInputFiles("input[name=proofs]", [proof]);
      const empty = await submitAndWait(s, "/api/v1/profile/address");
      t.check(
        "大廈和街道都留空不能提交",
        empty.status === 400 && empty.body?.code === "address_incomplete",
        `${empty.status} ${JSON.stringify(empty.body)}`,
      );
      t.check(
        "畫面說明住址未填",
        (await s.bodyText()).includes("大廈名稱和門牌號數及街道名稱至少填一項"),
      );

      // 室、樓、座、屋苑留空，只填大廈名稱和中西區。
      await s.page.selectOption("select[name=districtCode]", "CW");
      await s.page.fill("input[name=building]", "測試大廈");
      t.check("室樓座屋苑保持留空", (await s.page.inputValue("input[name=flat]")) === "");
      await s.page.setInputFiles("input[name=proofs]", [proof]);
      const created = await submitAndWait(s, "/api/v1/profile/address");
      t.check(
        "只填大廈名稱和中西區可以提交",
        created.status === 201 && Boolean(created.body?.id),
        `${created.status} ${JSON.stringify(created.body)}`,
      );

      await s.goto("/profile");
      let text = await s.bodyText();
      t.check("個人資料顯示等待審核", text.includes("已提交的住址正在等待審核"));
      t.check("住址狀態是等待審核", text.includes("等待審核"));

      // 審核人通過，指定中西區的地方選區。
      const [rows] = await db.query(
        "SELECT id FROM address_changes WHERE account_id = ? AND status = 'pending' ORDER BY id DESC LIMIT 1",
        [account.accountId],
      );
      t.check("只有一份待審核的住址申請", rows.length === 1);
      const approved = await admin.api(
        "POST",
        `/api/v1/reviews/address/${rows[0].id}`,
        { confirm: true, action: "approved", reasons: [], note: "", constituencyCode: "A1" },
        200,
      );
      t.check("審核人通過住址", Boolean(approved.body));

      await s.goto("/profile");
      text = await s.bodyText();
      t.check("通過後住址已生效", text.includes("已生效"));
      t.check("通過後不再顯示待審核住址", !text.includes("已提交的住址正在等待審核"));
      // 取出「住址資料」之後、下一個標題之前的每一行。
      const lines = await s.page.evaluate(() => {
        const head = [...document.querySelectorAll("h2")].find((item) => item.textContent?.includes("住址資料"));
        const out = [];
        for (let node = head?.nextElementSibling; node && node.tagName !== "H2"; node = node.nextElementSibling) {
          if (node.tagName === "P") out.push(node.textContent?.trim() ?? "");
        }
        return out;
      });
      t.check(
        "住址按區、大廈分行顯示",
        lines.length >= 2 && lines[0].startsWith("中西區") && lines[1] === "測試大廈",
        JSON.stringify(lines),
      );
      t.check("住址只有大廈一行，沒有併成一串", lines.filter((line) => line === "測試大廈").length === 1);
    },
  },

  {
    id: "R15",
    group: "profile",
    title: "核對頁只顯示身份資料，確認記下核對，改電話即時生效，截止後不能提交",
    async run(t) {
      const admin = await newAdmin(t);
      const account = await createAccount(t.browser, { hkid: randomHkid("Z") });
      const s = account.session;

      const opened = await admin.api("POST", "/api/v1/registration-checks", { closesAt: iso(120) }, 201);
      t.check("管理員開放登記核對", Boolean(opened.body));

      await s.goto("/check");
      let text = await s.bodyText();
      t.check("核對頁顯示身份證號碼", text.includes(account.hkid));
      t.check("核對頁顯示性別", text.includes("性別"));
      t.check(
        "姓名不能改",
        (await s.page.locator("input[name=nameZh], input[name=nameEn], #name-zh, #name-en").count()) === 0,
      );
      t.check(
        "性別和出生日期不能改",
        (await s.page.locator("select[name=sex], input[name=sex], #birth-date, input[name=birthDate]").count()) === 0,
      );

      // 不改住址，直接按確認。
      await s.page.getByRole("button", { name: "確認", exact: true }).click();
      await s.page.waitForTimeout(700);
      text = await s.bodyText();
      t.check("確認後畫面顯示已確認", text.includes("已確認這次核對"));

      const [confirmed] = await db.query(
        "SELECT COUNT(*) AS total FROM registration_confirmations WHERE account_id = ?",
        [account.accountId],
      );
      t.check("資料庫記下這次核對", Number(confirmed[0].total) === 1, JSON.stringify(confirmed[0]));
      const [pending] = await db.query(
        `SELECT (SELECT COUNT(*) FROM name_changes WHERE account_id = ? AND status = 'pending')
              + (SELECT COUNT(*) FROM address_changes WHERE account_id = ? AND status = 'pending') AS total`,
        [account.accountId, account.accountId],
      );
      t.check("待審核裡沒有這次核對", Number(pending[0].total) === 0, JSON.stringify(pending[0]));

      // 換一個新的核對期，改電話：驗證碼即時生效，不進審核。
      const [checks] = await db.query(
        "SELECT id FROM registration_checks ORDER BY id DESC LIMIT 1",
      );
      await db.query("UPDATE registration_checks SET closes_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE) WHERE id = ?", [checks[0].id]);
      await admin.api("POST", "/api/v1/registration-checks", { closesAt: iso(120) }, 201);

      const newPhone = `6${String(Math.floor(1000000 + Math.random() * 8999999))}`;
      await s.goto("/check");
      t.check("新核對期可以再提交", !(await s.bodyText()).includes("已確認這次核對"));
      await s.page.fill("input[name=phone]", newPhone);
      const codeWait = s.page.waitForResponse(
        (item) => item.url().endsWith("/api/v1/verification-codes") && item.request().method() === "POST",
        { timeout: 15000 },
      );
      await s.page.getByRole("button", { name: "發送驗證碼" }).first().click();
      const issued = await (await codeWait).json();
      t.check("操作枱出示驗證碼", Boolean(issued?.code), JSON.stringify(issued));
      await s.page.fill('[data-code="phone"]', String(issued.code));
      await s.page.getByRole("button", { name: "驗證", exact: true }).first().click();
      await s.page.waitForTimeout(700);
      t.check("電話驗證通過", (await s.bodyText()).includes("已驗證"));
      await s.page.getByRole("button", { name: "確認", exact: true }).click();
      await s.page.waitForTimeout(800);
      t.check("改電話後可以確認", (await s.bodyText()).includes("已確認這次核對"));

      await s.goto("/profile");
      t.check("個人資料顯示新電話", (await s.bodyText()).includes(newPhone));
      const [phoneRow] = await db.query(
        "SELECT phone, phone_verified_at FROM accounts WHERE id = ?",
        [account.accountId],
      );
      t.check("新電話即時生效", phoneRow[0].phone === newPhone, String(phoneRow[0].phone));
      t.check("新電話已驗證", phoneRow[0].phone_verified_at !== null);
      const [stillPending] = await db.query(
        `SELECT (SELECT COUNT(*) FROM name_changes WHERE account_id = ? AND status = 'pending')
              + (SELECT COUNT(*) FROM address_changes WHERE account_id = ? AND status = 'pending') AS total`,
        [account.accountId, account.accountId],
      );
      t.check("改電話不進待審核", Number(stillPending[0].total) === 0);

      // 截止之後再打開：只能看，不能再提交。
      await db.query("UPDATE registration_checks SET closes_at = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE) WHERE closes_at > UTC_TIMESTAMP()");
      await admin.api("POST", "/api/v1/registration-checks", { closesAt: iso(-5) }, 201);
      await s.goto("/check");
      text = await s.bodyText();
      t.check("截止後畫面說明不能再提交", text.includes("核對已經截止，不能再提交"));
      t.check(
        "截止後沒有確認按鈕",
        (await s.page.getByRole("button", { name: "確認", exact: true }).count()) === 0,
      );
      const late = await s.api("POST", "/api/v1/registration-check/confirmations", {
        phone: account.phone,
        email: account.email,
        phonePass: "",
        emailPass: "",
      });
      t.check("截止後接口拒絕提交", late.status === 400 && late.body?.code === "check_closed", `${late.status} ${JSON.stringify(late.body)}`);
    },
  },

  {
    id: "R16",
    group: "profile",
    title: "改住址待審核時不能投按區的場次、也不能參選，審核要選對區內選區",
    async run(t) {
      const admin = await newAdmin(t);
      const account = await createAccount(t.browser, { hkid: randomHkid("Z") });
      const s = account.session;
      const proof = proofFile(`r16-${Date.now()}.pdf`, pdfBytes());

      // 微投票：不限地區，電話電郵住址都已填，應該可以投。
      const micro = await createPoll(admin, {
        category: "micro_poll",
        titleZh: "社區微投票（測試）",
        votingOpensAt: iso(-5),
        votingClosesAt: iso(120),
      });
      await openPoll(admin, micro);

      // 按 18 區劃分的場次。
      const byDistrict = await createPoll(admin, {
        category: "district_council",
        titleZh: "中西區區議會（測試）",
        votingOpensAt: iso(-5),
        votingClosesAt: iso(120),
      });
      await db.query("UPDATE elections SET district_code = 'CW' WHERE id = ?", [byDistrict]);
      await openPoll(admin, byDistrict);

      // 按地方選區劃分的場次。
      const byConstituency = await createPoll(admin, {
        category: "legislative_council",
        titleZh: "地方選區（測試）",
        votingOpensAt: iso(-5),
        votingClosesAt: iso(120),
      });
      await db.query("UPDATE elections SET district_code = 'A1' WHERE id = ?", [byConstituency]);
      await openPoll(admin, byConstituency);

      // 提交新的區（中西區）與一份合格證明。
      await s.goto("/profile/address");
      await s.page.selectOption("select[name=districtCode]", "CW");
      await s.page.fill("input[name=flat]", "8B");
      await s.page.fill("input[name=building]", "新大廈");
      await s.page.setInputFiles("input[name=proofs]", [proof]);
      const submitted = await submitAndWait(s, "/api/v1/profile/address");
      t.check("提交新住址", submitted.status === 201, `${submitted.status} ${JSON.stringify(submitted.body)}`);

      await s.goto("/profile");
      const text = await s.bodyText();
      t.check("個人資料顯示等待審核", text.includes("已提交的住址正在等待審核") && text.includes("等待審核"));
      t.check("審核期間仍顯示原住址", text.includes("灣仔區"));
      const [accountRow] = await db.query(
        "SELECT district_code, constituency_code, address_status FROM accounts WHERE id = ?",
        [account.accountId],
      );
      t.check(
        "審核期間還沒有地方選區",
        accountRow[0].constituency_code === null && accountRow[0].address_status === "pending",
        JSON.stringify(accountRow[0]),
      );

      // 不限地區的微投票：可以投票。
      await passHumanCheck(s, micro);
      t.check("微投票載入選票", (await s.bodyText()).includes("確認投票"));
      await castThroughUi(s);
      t.check("微投票可以投票", (await s.bodyText()).includes("已提交"), (await s.bodyText()).slice(0, 200));

      // 按區的場次：住址未通過，不能投票。
      const blockedDistrict = await castBallot(s, byDistrict, [], await humanTicket(s, byDistrict));
      t.check(
        "住址待審核不能投 18 區場次",
        blockedDistrict.status === 403 && blockedDistrict.body?.code === "address_not_approved",
        `${blockedDistrict.status} ${JSON.stringify(blockedDistrict.body)}`,
      );
      const blockedConstituency = await castBallot(s, byConstituency, [], await humanTicket(s, byConstituency));
      t.check(
        "住址待審核不能投地方選區場次",
        blockedConstituency.status === 403 && blockedConstituency.body?.code === "address_not_approved",
        `${blockedConstituency.status} ${JSON.stringify(blockedConstituency.body)}`,
      );

      // 人也真的走一次：按「參與投票」後，驗證頁先查資格，選票頁未開就說明不能投。
      await s.goto(`/polls/${byDistrict}`);
      await s.clickText("參與投票");
      await s.page.waitForURL(/\/polls\/[^/]+\/verify/, { timeout: 10000 });
      await s.page.waitForFunction(
        () => (document.body?.innerText ?? "").includes("你的住址尚未審核通過"),
        null,
        { timeout: 15000 },
      ).catch(() => undefined);
      const refusedText = await s.bodyText();
      t.check(
        "按區場次在畫面被拒絕並說明原因",
        refusedText.includes("你的住址尚未審核通過"),
        `網址 ${s.page.url()}，畫面：${refusedText.replace(/\s+/g, " ").slice(0, 160)}`,
      );

      // 參選：參選期內的場次，住址待審核也應被擋。
      const candidacyPoll = await createPoll(admin, {
        candidacyOpensAt: iso(-30),
        candidacyClosesAt: iso(120),
        votingOpensAt: iso(180),
        votingClosesAt: iso(240),
      });
      await db.query("UPDATE elections SET district_code = 'CW' WHERE id = ?", [candidacyPoll]);
      await setPollStatus(admin, candidacyPoll, "not_started");
      await s.goto(`/polls/${candidacyPoll}`);
      await s.clickText("參選申請");
      await s.page.waitForTimeout(800);
      const candidacyText = await s.bodyText();
      const manifestos = await s.page.locator("textarea").count();
      t.check(
        "住址待審核不能申請參選",
        (candidacyText.includes("補上聯絡資料") || candidacyText.includes("住址尚未審核")) && manifestos === 0,
        `網址 ${s.page.url()}，畫面：${candidacyText.replace(/\s+/g, " ").slice(0, 160)}`,
      );

      // 審核人：只能選該區的地方選區。
      const [changeRows] = await db.query(
        "SELECT id FROM address_changes WHERE account_id = ? AND status = 'pending' ORDER BY id DESC LIMIT 1",
        [account.accountId],
      );
      const changeId = changeRows[0].id;
      const reviewerAccount = await createAccount(t.browser, { hkid: randomHkid("Z") });
      await assignGroup(admin, reviewerAccount.accountId, { role: "reviewer", level: 3, expiresAt: "2030-12-31" });
      const reviewerSession = await t.extraSession();
      await signIn(reviewerSession, reviewerAccount.hkid, reviewerAccount.password);

      await reviewerSession.goto(`/reviews/address/${changeId}`);
      const select = reviewerSession.page.locator("#constituency");
      await select.waitFor({ state: "visible", timeout: 15000 });
      t.check("審核詳情顯示新住址", (await reviewerSession.bodyText()).includes("新大廈"));
      const options = await select.locator("option").evaluateAll((nodes) =>
        nodes.map((node) => node.value).filter(Boolean),
      );
      t.check(
        "選區下拉只有該區的選區",
        options.length === 2 && options.every((code) => code === "A1" || code === "A2"),
        JSON.stringify(options),
      );

      const wrong = await reviewerSession.page.evaluate(
        async (id) => {
          const response = await fetch(`/api/v1/reviews/address/${id}`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            credentials: "include",
            body: JSON.stringify({ confirm: true, action: "approved", reasons: [], note: "", constituencyCode: "B1" }),
          });
          return { status: response.status, body: await response.json() };
        },
        changeId,
      );
      t.check(
        "不屬該區的選區不能通過",
        wrong.status === 400 && wrong.body?.code === "constituency_required",
        `${wrong.status} ${JSON.stringify(wrong.body)}`,
      );

      // 人按：選該區的地方選區，再按處理、再確認。
      await reviewerSession.goto(`/reviews/address/${changeId}`);
      await select.waitFor({ state: "visible", timeout: 15000 });
      await select.selectOption("A1");
      await reviewerSession.page.getByRole("button", { name: "處理這份申請" }).click();
      const dialog = reviewerSession.page.getByRole("dialog");
      await dialog.waitFor({ state: "visible", timeout: 8000 });
      await dialog.getByRole("button", { name: "確認", exact: true }).click();
      await reviewerSession.page.waitForTimeout(900);
      t.check("人確認後審核完成", (await reviewerSession.bodyText()).includes("已經處理這份申請"));

      await s.goto("/profile");
      const afterText = await s.bodyText();
      t.check("新區生效", afterText.includes("中西區") && afterText.includes("已生效"));
      const [after] = await db.query(
        "SELECT district_code, constituency_code, address_status FROM accounts WHERE id = ?",
        [account.accountId],
      );
      t.check(
        "新區、地址和選區生效",
        after[0].district_code === "CW" && after[0].constituency_code === "A1" && after[0].address_status === "approved",
        JSON.stringify(after[0]),
      );
    },
  },

  {
    id: "R17",
    group: "profile",
    title: "改名通過前仍顯示原名，性別和出生日期不能改，展開身份證不代替後四位",
    async run(t) {
      const admin = await newAdmin(t);
      const account = await createAccount(t.browser, { hkid: randomHkid("Z"), nameZh: "原來選民", nameEn: "ORIGINAL Voter" });
      const s = account.session;
      const proof = proofFile(`r17-${Date.now()}.png`, PNG_1PX);
      const digits = account.hkid.replace(/\D/g, "");

      await s.goto("/profile");
      let text = await s.bodyText();
      t.check("身份證點擊前不是完整號碼", text.includes("******") && !text.includes(digits.slice(0, 6)));
      t.check(
        "個人資料沒有改性別的欄",
        (await s.page.locator("select[name=sex], input[name=sex]").count()) === 0,
      );
      t.check(
        "個人資料沒有改出生日期的欄",
        (await s.page.locator("#birth-date, input[name=birthDate], input[type=date]").count()) === 0,
      );

      await s.clickText("顯示號碼");
      text = await s.bodyText();
      t.check("按顯示號碼看到完整號碼", text.includes(account.hkid), account.hkid);
      await s.clickText("隱藏號碼");
      t.check("再按隱藏號碼蓋回", (await s.bodyText()).includes("******"));

      await s.goto("/profile/name");
      t.check(
        "改名頁也不能改性別和出生日期",
        (await s.page.locator("select[name=sex], #birth-date, input[name=birthDate]").count()) === 0,
      );
      await s.page.fill("input[name=nameEn]", "CHAN Tai Man");
      await s.page.fill("input[name=nameZh]", "陳大文");
      await s.page.setInputFiles("input[name=proofs]", [proof]);
      const created = await submitAndWait(s, "/api/v1/profile/name");
      t.check("提交改名", created.status === 201, `${created.status} ${JSON.stringify(created.body)}`);

      await s.goto("/profile");
      text = await s.bodyText();
      t.check("通過前仍顯示原名", text.includes("原來選民"));
      t.check("通過前不顯示新名", !text.includes("陳大文"));
      t.check("個人資料說明改名待審核", text.includes("已提交的姓名正在等待審核"));

      // 查自己的選票：要後四位，展開身份證不代替。
      // 用不限地區的微投票做查閲前置，避免住址待審核擋住投票。
      const poll = await createPoll(admin, {
        category: "micro_poll",
        titleZh: "我的選擇（測試）",
        votingOpensAt: iso(-5),
        votingClosesAt: iso(120),
      });
      await openPoll(admin, poll);
      const paper = await s.api("GET", `/api/v1/polls/${poll}/ballot`, undefined, 200);
      const optionId = paper.body.options[0].id;
      const voted = await castBallot(s, poll, [optionId], await humanTicket(s, poll));
      t.check("先投票作為查閲前置", voted.status === 201, `${voted.status} ${JSON.stringify(voted.body)}`);

      await s.goto("/profile");
      await s.clickText("顯示號碼");
      t.check("查閲前身份證已展開", (await s.bodyText()).includes(account.hkid));

      await s.goto(`/polls/${poll}/my-choice`);
      text = await s.bodyText();
      t.check("查閲選票仍要後四位", text.includes("後四位"));
      t.check(
        "後四位欄最多四位",
        (await s.page.getAttribute("#last4", "maxlength")) === "4",
        String(await s.page.getAttribute("#last4", "maxlength")),
      );
      await s.page.fill("#last4", "0000");
      await s.page.getByRole("button", { name: "查看", exact: true }).click();
      await s.page.waitForTimeout(700);
      t.check("後四位錯不能查看", (await s.bodyText()).includes("後四位不正確"), (await s.bodyText()).slice(0, 160));

      await s.page.fill("#last4", lastFourOf(account.hkid));
      await s.page.getByRole("button", { name: "查看", exact: true }).click();
      await s.page.waitForTimeout(800);
      t.check("後四位正確才看到選擇", (await s.bodyText()).includes("選項甲"));
    },
  },

  {
    id: "R18",
    group: "profile",
    title: "證明檔案擋掉過大、過多和有打開密碼的 PDF，合格的三個可以進審核",
    async run(t) {
      const account = await createAccount(t.browser, { hkid: randomHkid("Z") });
      const s = account.session;
      const stamp = Date.now();

      const big = proofFile(`r18-big-${stamp}.pdf`, Buffer.concat([pdfBytes(), Buffer.alloc(5 * 1024 * 1024, 0x20)]));
      const encrypted = proofFile(`r18-locked-${stamp}.pdf`, pdfBytes("/Encrypt 1 0 R\n"));
      const four = [1, 2, 3, 4].map((index) => proofFile(`r18-four-${stamp}-${index}.pdf`, pdfBytes()));
      const jpeg = proofFile(`r18-${stamp}.jpg`, JPEG_1PX);
      const png = proofFile(`r18-${stamp}.png`, PNG_1PX);
      const plain = proofFile(`r18-${stamp}.pdf`, pdfBytes());

      await s.goto("/profile/name");
      await s.page.fill("input[name=nameEn]", "PROOF Tester");
      await s.page.fill("input[name=nameZh]", "證明測試");

      const cases = [
        { label: "超過 5 MB 的 PDF 不接受", files: [big], code: "proof_invalid" },
        { label: "第四個檔案不接受", files: four, code: "proof_invalid" },
        { label: "有打開密碼的 PDF 不接受", files: [encrypted], code: "proof_invalid" },
      ];
      for (const item of cases) {
        await s.page.setInputFiles("input[name=proofs]", item.files);
        const result = await submitAndWait(s, "/api/v1/profile/name");
        t.check(item.label, result.status === 400 && result.body?.code === item.code, `${result.status} ${JSON.stringify(result.body)}`);
        t.check(`${item.label}：畫面有說明`, (await s.bodyText()).includes("證明檔案須為 PDF"), (await s.bodyText()).slice(0, 160));
      }

      await s.page.setInputFiles("input[name=proofs]", [jpeg, png, plain]);
      const accepted = await submitAndWait(s, "/api/v1/profile/name");
      t.check("三個合格檔案可以提交", accepted.status === 201, `${accepted.status} ${JSON.stringify(accepted.body)}`);
      await s.goto("/profile");
      t.check("合格證明進入審核", (await s.bodyText()).includes("已提交的姓名正在等待審核"));

      const [rows] = await db.query(
        "SELECT media_type, size_bytes FROM proof_files WHERE owner_kind = 'name' AND owner_id = (SELECT id FROM name_changes WHERE account_id = ? ORDER BY id DESC LIMIT 1) ORDER BY id",
        [account.accountId],
      );
      t.check(
        "三個檔案都記下類型",
        rows.length === 3 &&
          rows.some((row) => row.media_type === "image/jpeg") &&
          rows.some((row) => row.media_type === "image/png") &&
          rows.some((row) => row.media_type === "application/pdf"),
        JSON.stringify(rows),
      );
    },
  },
];
