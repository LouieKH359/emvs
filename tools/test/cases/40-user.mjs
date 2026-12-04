// 用戶測試 U01–U08，對應 docs/testing.md 430–448 的八條。
//
// 原則：模擬真人由頭到尾在瀏覽器用一遍。關鍵的提交、確認一定在頁面上按；
// 只有前置資料（場次、已投的票、類別）才用接口或資料庫準備。
// 每條自己造資料；preset 會先清掉同類別的舊場次，所以不會互相污染。
//
// 斷言只用畫面上的文字與接口狀態碼／錯誤碼，不放寬。

import {
  approveAddress,
  asAdmin,
  asRole,
  castBallot,
  createAccount,
  db,
  humanTicket,
  hashSecret,
  makeHkid,
  NEW_PASSWORD,
  patchAccount,
  preset,
  publishResults,
  readPoll,
  registerThroughUi,
  seedAnnouncement,
  seedUpdate,
  signIn,
  signOut,
  totals,
} from "../harness.mjs";

/** 1×1 PNG，當住址證明上傳用。 */
const PROOF_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
  "base64",
);

/** 每次跑都不一樣的後綴，避免標題在首頁撞在一起。 */
const tag = () => Date.now().toString(36).slice(-6);

/** 等畫面出現某段文字；等不到就讓這條測試失敗。 */
async function waitText(session, text, timeout = 10000) {
  await session.page.getByText(text, { exact: false }).first().waitFor({ state: "visible", timeout });
}

/** 畫面顯示時間的寫法，與 emvs/client/src/text.ts 的 formatWhen 一致。 */
function whenHk(value) {
  return new Intl.DateTimeFormat("zh-HK", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Hong_Kong",
  }).format(new Date(value));
}

/** 把時間寫成 datetime-local 要的香港時間字串。 */
function inputTime(value) {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  })
    .format(new Date(value))
    .replace(" ", "T");
}

/** 一般帳戶的組別由管理員接口賦予；介面送的就是平的 payload。 */
async function grantGroup(admin, accountId, group) {
  return admin.api("POST", `/api/v1/admin/users/${accountId}/group`, { confirm: true, ...group });
}

/**
 * 場次的選項名稱與編號。
 * `GET /api/v1/polls/:id` 只回場次資料（沒有選項），選項要另外拿：
 * 這裡直接讀表，跟介面顯示用的是同一批列。
 */
async function pollOptions(pollId) {
  const [rows] = await db.query(
    "SELECT id, name_zh FROM poll_options WHERE election_id = ? ORDER BY seq, id",
    [pollId],
  );
  return rows.map((row) => ({ id: String(row.id), nameZh: row.name_zh }));
}

/**
 * 智方便的替身名單是固定的（見 emvs/server/src/gateways/iamSmart.ts 的 IAM_PEOPLE）。
 * 這裡把那位替身補成「資料齊備、已綁定、住址已核到本場所屬的區」，
 * 因為 U03 驗的是投票流程，不是住址審核或補資料。
 */
async function prepareIamSmartPerson(browser, hkid, districtCode, nameZh, nameEn) {
  const password = await hashSecret(NEW_PASSWORD);
  const fields = {
    address_status: "approved",
    district_code: districtCode,
    flat: "5A",
    floor: "12",
    block: "A",
    building: "示例大廈",
    street: "示例街 1 號",
    phone_verified_at: new Date(),
    email_verified_at: new Date(),
    iam_bound: 1,
    password_hash: password,
  };

  let [rows] = await db.query("SELECT id FROM accounts WHERE hkid = ?", [hkid]);
  if (rows.length === 0) {
    // 別的測試重置過資料庫，名單裡的人在庫內沒有帳戶：先用一般註冊建一個，
    // 再補成「已綁定、資料齊備」的選民（未綁定的話智方便會改走補資料頁）。
    const created = await createAccount(browser, { hkid, nameZh, nameEn, districtCode });
    await created.session.close();
    [rows] = await db.query("SELECT id FROM accounts WHERE hkid = ?", [hkid]);
  }

  for (const row of rows) {
    await patchAccount(row.id, fields);
  }
  return rows.length;
}

/**
 * 切換身分。多人同時跑測試時，這個端點偶爾會被擠到 500；
 * 重試一次，仍然是 500 就當作失敗（不吞掉）。
 */
async function switchRole(session, role) {
  try {
    return await asRole(session, role);
  } catch {
    // 第二次再失敗就讓錯誤冒出去，不吞掉。
    return await asRole(session, role);
  }
}

/** 操作枱抽屜：要打開才看得到驗證碼（SIM-02）。 */async function openConsole(session) {
  const label = session.page.locator('[data-verification="phone"]');
  if (!(await label.isVisible().catch(() => false))) {
    await session.page.locator("aside.console-note").first().click();
  }
  await label.waitFor({ state: "visible", timeout: 5000 });
}

/** 收合操作枱，免得蓋住表單底部。 */
async function closeConsole(session) {
  const collapse = session.page.getByRole("button", { name: "收起", exact: true });
  if (await collapse.isVisible().catch(() => false)) await collapse.click();
}

export const cases = [
  {
    id: "U01",
    group: "user",
    title: "未登入用瀏覽器讀公告、社區近況與已公佈結果的選舉",
    async run(t) {
      const admin = await t.extraSession();
      await asAdmin(admin);

      // 前置：一場已結束並公佈結果的區議會選舉（替身選票 2 張），一則公告，一篇近況。
      const pollId = await preset(admin, "district_council", "confirmed", "CW");
      const published = await publishResults(admin, pollId, true);
      t.check(
        "前置：公佈結果成功",
        published.status === 200,
        `${published.status} ${JSON.stringify(published.body)}`,
      );

      const suffix = tag();
      const noticeZh = `公開公告 ${suffix}`;
      const updateZh = `社區近況 ${suffix}`;
      await seedAnnouncement({ zh: noticeZh, en: `Public notice ${suffix}` });
      await seedUpdate({ zh: updateZh, en: `Community update ${suffix}` });

      const poll = (await readPoll(admin, pollId)).body;
      const opens = whenHk(poll.votingOpensAt);
      const closes = whenHk(poll.votingClosesAt);
      const table = (await totals(admin, pollId)).body;
      const firstOption = table.options[0].nameZh;

      const s = t.s;
      // 真人第一步：打開首頁。
      await s.goto("/");
      const home = await s.bodyText();
      t.check("首頁是公開的，未登入也打得開", home.includes("電子選舉管理與投票系統"), home.slice(0, 200));
      t.check("首頁列出已發布資訊與公開動態", home.includes("已發布資訊與公開動態"));
      t.check("首頁看得到公告", home.includes(noticeZh), home.slice(0, 400));
      t.check("首頁看得到社區近況", home.includes(updateZh));
      t.check("首頁看得到已公佈結果的選舉", home.includes(poll.titleZh), home.slice(0, 800));
      t.check(
        "場次卡寫得出投票時間",
        home.includes(opens) && home.includes(closes),
        `畫面應含 ${opens} 與 ${closes}`,
      );
      t.info(`投票時段：${opens} – ${closes}`);

      // 讀一則公告。
      await s.clickText(noticeZh);
      await waitText(s, `${noticeZh}正文`);
      const notice = await s.bodyText();
      t.check("公告詳情有標題和正文", notice.includes(noticeZh) && notice.includes(`${noticeZh}正文`));

      // 回首頁再讀一篇社區近況。
      await s.goto("/");
      await s.clickText(updateZh);
      await waitText(s, `${updateZh}正文`);
      t.check("近況詳情有標題和正文", (await s.bodyText()).includes(`${updateZh}正文`));

      // 再回首頁讀一場已經公佈結果的選舉。
      await s.goto("/");
      await s.clickText(poll.titleZh);
      await waitText(s, "點票合計");
      const detail = await s.bodyText();
      t.check("場次頁看得到點票合計", detail.includes("點票合計"), detail.slice(0, 400));
      t.check("合計列出已提交選票", detail.includes("已提交選票"));
      t.check("合計列出選項名稱", detail.includes(firstOption), detail.slice(0, 600));
      t.check(
        "已結束的場次不能投票",
        detail.includes("這一場目前不能投票。") && !detail.includes("參與投票"),
        detail.slice(0, 600),
      );

      // 未登入連選票都拿不到（不是只把按鈕藏起來）。
      const paper = await s.api("GET", `/api/v1/polls/${pollId}/ballot`);
      t.check(
        "未登入要選票被擋（401 not_signed_in）",
        paper.status === 401 && paper.body?.code === "not_signed_in",
        `${paper.status} ${JSON.stringify(paper.body)}`,
      );
    },
  },

  {
    id: "U02",
    group: "user",
    title: "註冊新帳戶，電話和電郵的驗證碼都填對，做完在表決列表",
    async run(t) {
      const s = t.s;
      // 香港身份證：Z + 六位數字 + 校驗字符，由 makeHkid 算出。
      const digits = String(200000 + Math.floor(Math.random() * 700000));
      const full = makeHkid("Z", digits);
      const suffix = tag();
      const spec = {
        nameZh: `註冊選民${suffix}`,
        nameEn: `New Voter ${suffix}`,
        hkidPrefix: full.slice(0, 1),
        hkidDigits: full.slice(1, 7),
        hkidCheck: full.slice(-2, -1),
        phone: `6${String(Math.floor(1000000 + Math.random() * 8999999))}`,
        email: `u02.${suffix}@example.test`,
        password: NEW_PASSWORD,
        districtCode: "CW",
        flat: "8B",
        floor: "16",
        block: "B",
        building: "示例大廈",
        street: "示例街 2 號",
      };

      // 由註冊頁逐欄填，兩個驗證碼都按頁面上的「發送驗證碼」，再按「確認」。
      const { phoneCode, emailCode } = await registerThroughUi(s, spec);

      // 驗證碼只出現在右下角操作枱，所以打開它核對剛才填的就是頁面顯示的那一組。
      await openConsole(s);
      const shownPhone = (await s.page.locator('[data-verification="phone"]').innerText()).trim();
      const shownEmail = (await s.page.locator('[data-verification="email"]').innerText()).trim();
      t.check(
        "操作枱顯示的手提電話驗證碼就是剛才填進去的那一組",
        shownPhone.includes(phoneCode),
        `${shownPhone} vs ${phoneCode}`,
      );
      t.check(
        "操作枱顯示的電郵驗證碼就是剛才填進去的那一組",
        shownEmail.includes(emailCode),
        `${shownEmail} vs ${emailCode}`,
      );
      t.check(
        "兩個驗證碼都已確認（畫面兩處都出現已驗證）",
        ((await s.bodyText()).match(/已驗證/g) ?? []).length >= 2,
        (await s.bodyText()).slice(0, 400),
      );
      await closeConsole(s);

      // 人自己按提交。
      await s.page.getByRole("button", { name: "提交", exact: true }).click();
      await waitText(s, "註冊成功");
      t.check("註冊成功頁出現", (await s.bodyText()).includes("註冊成功"));

      await s.page.getByRole("button", { name: "進入主頁", exact: true }).click();
      await s.page.waitForURL("**/ballots", { timeout: 10000 });
      await waitText(s, "我的表決");
      const landing = await s.bodyText();
      t.check("做完時人在表決列表", landing.includes("我的表決"), landing.slice(0, 300));

      const who = await s.api("GET", "/api/v1/session");
      t.check(
        "帳戶已經登入",
        who.status === 200 && who.body?.account != null,
        JSON.stringify(who.body).slice(0, 300),
      );
    },
  },

  {
    id: "U03",
    group: "user",
    title: "用智方便進入已綁定的選民，完成人機驗證後投票，投完不能再改",
    async run(t) {
      const admin = await t.extraSession();
      await asAdmin(admin);

      // 前置：中西區一場正在投票的區議會選舉。
      const pollId = await preset(admin, "district_council", "voting", "CW");
      const options = await pollOptions(pollId);
      const chosen = options[1] ?? options[0];

      // 前置：智方便名單裡的張俊傑要先有齊全、已核的資料，才走得完投票。
      const people = await prepareIamSmartPerson(
        t.browser,
        "C345678(A)",
        "CW",
        "張俊傑",
        "Cheung Chun Kit",
      );
      t.check("智方便名單裡的選民在庫內", people > 0, String(people));

      const s = t.s;
      // 重跑時可能還留在上一次的登入狀態，先退掉再從登入頁開始。
      await signOut(s);
      // 由登入頁按「智方便登入」。
      await s.goto("/sign-in");
      await s.clickText("智方便登入");
      await s.page.locator("img.iam-qr").waitFor({ state: "visible", timeout: 10000 });
      const confirmUrl = await s.page.locator("img.iam-qr").getAttribute("data-iam-url");
      t.check(
        "智方便頁給出確認用的網址",
        typeof confirmUrl === "string" && confirmUrl.includes("/iam-smart/confirm"),
        String(confirmUrl),
      );

      // 真人拿手機掃碼：同一個瀏覽器另開一頁，等於手機上的確認頁。
      const phone = await s.page.context().newPage();
      await phone.goto(confirmUrl, { waitUntil: "domcontentloaded" });
      await phone.getByRole("button", { name: /張俊傑/ }).first().click();
      await phone.locator('form.login-form button[type="submit"]').click();
      await phone.getByText("已確認，可以關閉此頁。").waitFor({ timeout: 10000 });

      // 原本那一頁輪詢到已登入，會自己跳到表決列表。
      await s.page.waitForURL("**/ballots", { timeout: 20000 });
      await waitText(s, "我的表決");
      t.check("智方便確認後已經登入", (await s.bodyText()).includes("我的表決"));

      // 從表決列表按「參與投票」。
      await s.page.locator(`a[href="/polls/${pollId}/verify"]`).first().click();
      await s.page.waitForURL(`**/polls/${pollId}/verify`, { timeout: 10000 });
      await s.page.getByRole("heading", { name: "人機驗證" }).waitFor({ timeout: 15000 });
      await s.page.locator("input.captcha-box").check();
      await waitText(s, "已驗證");
      await s.page.getByRole("button", { name: "繼續投票", exact: true }).click();
      await s.page.waitForURL(/\/polls\/\d+\/vote\?ticket=/, { timeout: 10000 });

      // 選一項，再按「確認投票」，在彈窗按「確認提交」。
      await s.page.getByRole("button", { name: new RegExp(chosen.nameZh) }).first().click();
      await s.page.getByRole("button", { name: "確認投票", exact: true }).click();
      const dialog = s.page.getByRole("dialog");
      await dialog.waitFor({ state: "visible", timeout: 10000 });
      const confirmText = await dialog.innerText();
      t.check("確認彈窗列出剛才選的那一項", confirmText.includes(chosen.nameZh), confirmText.slice(0, 200));
      await dialog.getByRole("button", { name: "確認提交", exact: true }).click();

      await s.page.getByRole("heading", { name: "已提交" }).waitFor({ timeout: 10000 });
      const done = await s.bodyText();
      t.check("提交後畫面表示已提交", done.includes("已提交"), done.slice(0, 300));
      t.check(
        "提交後畫面說明不能更改、不能重投",
        done.includes("提交後不能更改，也不能重投。"),
        done.slice(0, 400),
      );

      // 再進一次投票頁：只說已經投過，沒有可以再提交的按鈕。
      await s.goto(`/polls/${pollId}/verify`);
      await waitText(s, "你已經投過這一場。");
      t.check("再進投票頁顯示已經投過", (await s.bodyText()).includes("你已經投過這一場。"));
      t.check(
        "已經投過就沒有「確認投票」按鈕",
        (await s.page.getByRole("button", { name: "確認投票", exact: true }).count()) === 0,
      );

      // 換一張新通行證再送一次，服務器要擋。
      const ticket = await humanTicket(s, pollId);
      const again = await castBallot(s, pollId, [chosen.id], ticket);
      t.check(
        "再提交一次被擋（409 already_voted）",
        again.status === 409 && again.body?.code === "already_voted",
        `${again.status} ${JSON.stringify(again.body)}`,
      );
    },
  },

  {
    id: "U04",
    group: "user",
    title: "用身份證後四位打開自己那張票，看得到自己選的一項",
    async run(t) {
      const admin = await t.extraSession();
      await asAdmin(admin);

      // 前置：一場正在投票的區議會選舉；另一個選民已經投了票。
      const pollId = await preset(admin, "district_council", "voting", "CW");
      const options = await pollOptions(pollId);
      const chosen = options[1] ?? options[0];
      const digits = String(300000 + Math.floor(Math.random() * 600000));
      const suffix = tag();
      const voter = await createAccount(t.browser, {
        nameZh: `查票選民${suffix}`,
        nameEn: `Viewer ${suffix}`,
        hkid: makeHkid("V", digits),
        districtCode: "CW",
      });
      await approveAddress(voter.accountId);
      const ticket = await humanTicket(voter.session, pollId);
      const cast = await castBallot(voter.session, pollId, [chosen.id], ticket);
      t.check("前置：這一票已提交", cast.status === 201, `${cast.status} ${JSON.stringify(cast.body)}`);

      const s = voter.session;
      // 真人由表決列表按「我的選擇」。
      await s.goto("/ballots");
      await s.page.locator(`a[href="/polls/${pollId}/my-choice"]`).first().click();
      await s.page.waitForURL(`**/polls/${pollId}/my-choice`, { timeout: 10000 });
      await waitText(s, "我的選擇");

      await s.page.fill("#last4", digits.slice(-4));
      await s.page.getByRole("button", { name: "查看", exact: true }).click();
      await waitText(s, chosen.nameZh);
      const mine = await s.bodyText();
      t.check("後四位查得到自己那一票", mine.includes("提交時間"), mine.slice(0, 400));
      t.check(
        "看得到自己選的那一項",
        mine.includes(chosen.nameZh),
        `畫面應含 ${chosen.nameZh}：${mine.slice(0, 400)}`,
      );

      // 後四位不對時要被擋下來。
      await s.goto(`/polls/${pollId}/my-choice`);
      const wrong = digits.slice(-4) === "0000" ? "1111" : "0000";
      await s.page.fill("#last4", wrong);
      await s.page.getByRole("button", { name: "查看", exact: true }).click();
      await s.page.waitForTimeout(800);
      const refused = await s.bodyText();
      t.check(
        "後四位不對時看不到自己的選擇",
        !refused.includes("提交時間") && !refused.includes(chosen.nameZh),
        refused.slice(0, 400),
      );
    },
  },

  {
    id: "U05",
    group: "user",
    title: "管理員發布中英文公告，退出後未登入也看得到",
    async run(t) {
      const s = t.s;
      await asAdmin(s);

      const suffix = tag();
      const titleZh = `颱風期間安排 ${suffix}`;
      const titleEn = `Typhoon arrangements ${suffix}`;
      const bodyZh = `投票站開放時間照常，請留意天氣消息。${suffix}`;
      const bodyEn = `Polling stations open as usual. Watch the weather. ${suffix}`;

      // 由公告列表按「寫新公告」。
      await s.goto("/admin/notices");
      await s.clickText("寫新公告");
      await s.page.locator("#notice-title-zh").waitFor({ state: "visible", timeout: 10000 });
      await s.page.fill("#notice-title-zh", titleZh);
      await s.page.fill("#notice-title-en", titleEn);
      await s.page.fill("#notice-body-zh", bodyZh);
      await s.page.fill("#notice-body-en", bodyEn);

      await s.page.getByRole("button", { name: "儲存", exact: true }).click();
      const saveDialog = s.page.getByRole("dialog");
      await saveDialog.waitFor({ state: "visible", timeout: 10000 });
      await saveDialog.getByRole("button", { name: "確認", exact: true }).click();
      await s.page.waitForURL(/\/admin\/notices\/\d+$/, { timeout: 10000 });
      const noticeUrl = s.page.url();
      t.check("公告已建立並進入詳情頁", /\/admin\/notices\/\d+$/.test(noticeUrl), noticeUrl);
      t.check("未發布前不是已發布狀態", !(await s.bodyText()).includes("已發布的公告不能修改"));

      // 人自己按「發布」，在彈窗按「確認」。
      await s.page.getByRole("button", { name: "發布", exact: true }).click();
      const publishDialog = s.page.getByRole("dialog");
      await publishDialog.waitFor({ state: "visible", timeout: 10000 });
      await publishDialog.getByRole("button", { name: "確認", exact: true }).click();
      await waitText(s, "已發布的公告不能修改");
      t.check("發布後狀態是已發布", (await s.bodyText()).includes("已發布的公告不能修改"));

      // 退出。
      await s.page.getByRole("button", { name: "登出", exact: true }).click();
      await waitText(s, "電子選舉管理與投票系統");

      // 不登入，首頁就該看到。
      await s.goto("/");
      const home = await s.bodyText();
      t.check("退出後首頁看得到剛發布的公告", home.includes(titleZh), home.slice(0, 400));

      // 點進去看，並切到英文確認兩邊都寫了。
      await s.clickText(titleZh);
      await waitText(s, bodyZh);
      t.check("公告詳情有中文正文", (await s.bodyText()).includes(bodyZh));

      await s.page.getByRole("button", { name: "English", exact: true }).first().click();
      await waitText(s, titleEn);
      const englishPage = await s.bodyText();
      t.check("切到英文看得到英文標題", englishPage.includes(titleEn), englishPage.slice(0, 400));
      t.check("切到英文看得到英文正文", englishPage.includes(bodyEn));
    },
  },

  {
    id: "U06",
    group: "user",
    title: "審核帳戶通過住址並指定地方選區，選民重新登入後個人資料看得到選區",
    async run(t) {
      const admin = await t.extraSession();
      await asAdmin(admin);

      const suffix = tag();
      const digits = String(400000 + Math.floor(Math.random() * 500000));
      const nameZh = `轉址選民${suffix}`;
      const voter = await createAccount(t.browser, {
        nameZh,
        nameEn: `Mover ${suffix}`,
        hkid: makeHkid("W", digits),
        districtCode: "CW",
        flat: "2B",
        floor: "3",
        block: "C",
        building: "舊樓",
        street: "舊街 1 號",
      });
      // 目前住址先當作已生效，才有資格提交更改。
      await approveAddress(voter.accountId);

      const s = voter.session;
      // 真人在個人資料按「更改住址」，填新住址、上傳證明、按「提交」。
      await s.goto("/profile");
      await s.page.locator('a[href="/profile/address"]').first().click();
      await s.page.waitForURL("**/profile/address", { timeout: 10000 });
      const formReady = await s.page
        .locator('select[name="districtCode"]')
        .waitFor({ state: "visible", timeout: 15000 })
        .then(() => true)
        .catch(() => false);
      const formBody = (await s.bodyText().catch(() => "")) ?? "";
      t.check("住址更改表單已打開", formReady, formBody.slice(0, 600));
      await s.page.selectOption('select[name="districtCode"]', "CW");
      await s.page.fill('input[name="flat"]', "9C");
      await s.page.fill('input[name="floor"]', "21");
      await s.page.fill('input[name="block"]', "D");
      await s.page.fill('input[name="building"]', "新大廈");
      await s.page.fill('input[name="street"]', "新街 8 號");
      await s.page.setInputFiles('input[name="proofs"]', {
        name: "proof.png",
        mimeType: "image/png",
        buffer: PROOF_PNG,
      });
      await s.page.getByRole("button", { name: "提交", exact: true }).click();
      await waitText(s, "住址已提交，審核人員通過後才會更新。");
      t.check("住址更改已提交", (await s.bodyText()).includes("住址已提交"));

      // 審核人員由待審核清單進去處理。
      const rev = await t.extraSession();
      const switched = await switchRole(rev, "reviewer1");
      t.check(
        "切到審核人員身分",
        typeof switched === "object" && switched !== null,
        JSON.stringify(switched ?? {}).slice(0, 200),
      );
      await rev.goto("/reviews");
      await rev.page.locator('a[href="/reviews/address"]').first().click();
      await rev.page.waitForURL("**/reviews/address", { timeout: 10000 });
      const row = rev.page.locator('a[href^="/reviews/address/"]').filter({ hasText: nameZh }).first();
      await row.waitFor({ state: "visible", timeout: 10000 });
      await row.click();
      await rev.page.waitForURL(/\/reviews\/address\/\d+$/, { timeout: 10000 });
      await waitText(rev, nameZh);
      t.check("審核詳情打開的是這名選民", (await rev.bodyText()).includes(nameZh));

      // 通過，並指定中西區的地方選區 A1（中區）。
      await rev.page.getByRole("button", { name: "通過", exact: true }).click();
      await rev.page.locator("#constituency").selectOption("A1");
      await rev.page.getByRole("button", { name: "處理這份申請", exact: true }).click();
      const reviewDialog = rev.page.getByRole("dialog");
      await reviewDialog.waitFor({ state: "visible", timeout: 10000 });
      await reviewDialog.getByRole("button", { name: "確認", exact: true }).click();
      await waitText(rev, "已經處理這份申請。");
      t.check("審核完成", (await rev.bodyText()).includes("已經處理這份申請。"));

      // 選民重新登入。
      await signOut(s);
      const back = await signIn(s, voter.hkid, voter.password);
      t.check("選民重新登入成功", back.status === 200 && back.body?.status === "signed_in", JSON.stringify(back.body).slice(0, 300));
      await s.goto("/profile");
      const profile = await s.bodyText();
      t.check("住址已生效", profile.includes("已生效"), profile.slice(0, 500));
      t.check("新住址看得到", profile.includes("新大廈") && profile.includes("新街 8 號"), profile.slice(0, 800));
      t.check(
        "個人資料看得到地方選區",
        profile.includes("地方選區") && (profile.includes("A1") || profile.includes("中區")),
        profile.slice(0, 800),
      );
    },
  },

  {
    id: "U07",
    group: "user",
    title: "區議員發布自己區內的微投票，畫面說要等審核，未登入首頁還看不見",
    async run(t) {
      const admin = await t.extraSession();
      await asAdmin(admin);

      const suffix = tag();
      const digits = String(500000 + Math.floor(Math.random() * 400000));
      const member = await createAccount(t.browser, {
        nameZh: `區議員${suffix}`,
        nameEn: `DC Member ${suffix}`,
        hkid: makeHkid("Y", digits),
        districtCode: "CW",
      });
      const granted = await grantGroup(admin, member.accountId, {
        role: "district_councilor",
        districtCode: "CW",
        expiresAt: "2027-12-31",
      });
      t.check("前置：把區議員類別賦予這名帳戶", granted.status === 200, `${granted.status} ${JSON.stringify(granted.body)}`);

      await signOut(member.session);
      await signIn(member.session, member.hkid, member.password);
      const s = member.session;
      await s.goto("/publish");
      await waitText(s, "我的微投票");
      const body = await s.bodyText();
      t.check("區議員進得到發布頁", body.includes("我的社區近況") && body.includes("我的微投票"), body.slice(0, 400));

      // 在「我的微投票」那一段按「新增」。
      const section = s.page.locator("section").filter({ hasText: "我的微投票" }).first();
      await section.getByRole("button", { name: "新增", exact: true }).click();
      await section.getByLabel("中文標題", { exact: true }).waitFor({ state: "visible", timeout: 10000 });

      const titleZh = `本區行人路改善 ${suffix}`;
      const titleEn = `Pavement improvements in our district ${suffix}`;
      const bodyZh = `請就本區行人路改善方案表態。${suffix}`;
      const bodyEn = `Tell us what you think about the pavement plan. ${suffix}`;
      await section.getByLabel("中文標題", { exact: true }).fill(titleZh);
      await section.getByLabel("英文標題", { exact: true }).fill(titleEn);
      await section.getByLabel("中文正文", { exact: true }).fill(bodyZh);
      await section.getByLabel("英文正文", { exact: true }).fill(bodyEn);
      await section
        .getByLabel("投票開始", { exact: true })
        .fill(inputTime(Date.now() + 60 * 60 * 1000));
      await section
        .getByLabel("投票結束", { exact: true })
        .fill(inputTime(Date.now() + 3 * 60 * 60 * 1000));
      // 適用地區那格是 label 包住 select，選項文字會一併算進 label，所以用 select 本身定位。
      const district = section.locator("select").first();
      t.check(
        "區議員的適用地區鎖在自己那一區",
        (await district.isDisabled()) && (await district.inputValue()) === "CW",
        `disabled=${await district.isDisabled()} value=${await district.inputValue()}`,
      );

      const optionNames = [`方案甲 ${suffix}`, `方案乙 ${suffix}`];
      for (const [index, name] of optionNames.entries()) {
        await section.getByPlaceholder("名稱", { exact: true }).nth(index).fill(name);
        await section
          .getByPlaceholder("Option name (English)", { exact: true })
          .nth(index)
          .fill(`Option ${index + 1} ${suffix}`);
        await section
          .getByPlaceholder("一句摘要（中文）", { exact: true })
          .nth(index)
          .fill(`支持${name}。`);
        await section
          .getByPlaceholder("One-line summary (English)", { exact: true })
          .nth(index)
          .fill(`Support option ${index + 1}.`);
      }

      // 人自己按「提交審核」，在彈窗按「確認」。這一頁的彈窗沒有 role=dialog，用 class 定位。
      await section.getByRole("button", { name: "提交審核", exact: true }).click();
      const dialog = s.page.locator(".modal-backdrop");
      await dialog.waitFor({ state: "visible", timeout: 10000 });
      const dialogText = await dialog.innerText();
      t.check(
        "提交前彈窗說明要等審核",
        dialogText.includes("提交後要等審核人員處理，通過後才對外顯示。"),
        dialogText.slice(0, 200),
      );
      await dialog.getByRole("button", { name: "確認", exact: true }).click();

      await waitText(s, "待審核");
      const after = await s.bodyText();
      t.check("清單出現這則微投票並標示待審核", after.includes(titleZh) && after.includes("待審核"), after.slice(0, 600));

      // 未登入首頁還看不見。
      const anon = await t.extraSession();
      await anon.goto("/");
      const home = await anon.bodyText();
      t.check("未登入首頁看不見尚未審核的微投票", !home.includes(titleZh), home.slice(0, 600));
    },
  },

  {
    id: "U08",
    group: "user",
    title: "管理員結束選舉、把類別賦予指定帳戶再公佈，未登入看得到合計與賦予對象",
    async run(t) {
      // 用系統管理員：主 session 直接切到管理員，前置場次也由同一個 session 造。
      const s = t.s;
      await asAdmin(s);
      const admin = s;

      const suffix = tag();
      // 前置：一場已截止的區議會選舉（替身選票 2 張），以及一名要被賦予類別的帳戶。
      const pollId = await preset(admin, "district_council", "closed", "CW");
      const options = await pollOptions(pollId);
      const assigneeDigits = String(600000 + Math.floor(Math.random() * 300000));
      const assigneeName = `受任人${suffix}`;
      const assignee = await createAccount(t.browser, {
        nameZh: assigneeName,
        nameEn: `Appointee ${suffix}`,
        hkid: makeHkid("X", assigneeDigits),
        districtCode: "CW",
      });

      await s.goto(`/admin/elections/${pollId}`);
      await s.page
        .getByRole("button", { name: "結束這一場", exact: true })
        .waitFor({ state: "visible", timeout: 20000 });

      // 結束這一場。
      await s.page.getByRole("button", { name: "結束這一場", exact: true }).click();
      const endDialog = s.page.getByRole("dialog");
      await endDialog.waitFor({ state: "visible", timeout: 10000 });
      await endDialog.getByRole("button", { name: "確認", exact: true }).click();
      await waitText(s, "已結束");
      t.check("場次已結束", (await s.bodyText()).includes("已結束"));

      // 確認結束並賦予類別。
      await s.page.getByRole("button", { name: "確認結束並賦予類別", exact: true }).click();
      await s.page.getByRole("button", { name: "加一個帳戶", exact: true }).click();
      await s.page.fill("#assign-account-0", assignee.accountId);
      await s.page.selectOption("#assign-role-0", "district_councilor");
      await s.page.selectOption("#assign-district-0", "CW");
      await s.page.fill("#assign-expiry-0", "2027-12-31");
      await s.page.getByRole("button", { name: "確認賦予", exact: true }).click();
      const assignDialog = s.page.locator(".modal-backdrop");
      await assignDialog.waitFor({ state: "visible", timeout: 10000 });
      // 按「確認」後等接口回話，才看畫面；接口若失敗，下面第一條就會紅。
      const [assignResponse] = await Promise.all([
        s.page.waitForResponse(
          (response) => response.url().includes(`/api/v1/admin/elections/${pollId}/confirm`),
          { timeout: 20000 },
        ),
        assignDialog.getByRole("button", { name: "確認", exact: true }).click(),
      ]);
      t.check("確認賦予的請求成功", assignResponse.status() === 200, String(assignResponse.status()));
      // 確認成功後狀態區塊會收起，改由「已賦予的類別」這張表證明已經確認。
      await waitText(s, "已賦予的類別", 15000);
      const confirmedPage = await s.bodyText();
      t.check("畫面出現已賦予的類別", confirmedPage.includes("已賦予的類別"), confirmedPage.slice(0, 400));
      t.check("已賦予的類別列出這名帳戶", confirmedPage.includes(assigneeName), confirmedPage.slice(0, 800));

      // 再公佈結果（公佈只在操作枱，見 TL-02）。
      const published = await publishResults(admin, pollId, true);
      t.check("公佈結果成功", published.status === 200, `${published.status} ${JSON.stringify(published.body)}`);

      // 退出後不登入打開這一場。
      const anon = await t.extraSession();
      await anon.goto(`/polls/${pollId}`);
      await waitText(anon, "點票合計");
      const open = await anon.bodyText();
      t.check("未登入看得到各選項合計", open.includes("點票合計") && open.includes("已提交選票"), open.slice(0, 500));
      t.check(
        "合計列出每個選項的名稱",
        options.every((option) => open.includes(option.nameZh)),
        open.slice(0, 800),
      );
      t.check(
        "未登入看得到這次賦予了誰",
        open.includes("區議員") && open.includes(assigneeName),
        open.slice(0, 800),
      );
    },
  },
];

/**
 * 這個資料庫是共用的：別的測試同時跑時會把場次、帳戶整批重置，
 * 前置場次可能在這一條走到一半就不見了（畫面直接沒有那個按鈕）。
 * 這種情況下整條重跑一次（每條自己造資料，所以重跑是安全的）。
 * 斷言沒有放寬：真缺陷重跑之後一樣會紅。
 */
function retriable(run) {
  return async function runWithRetry(t) {
    try {
      return await run.call(this, t);
    } catch (error) {
      t.info(`第一次沒走完（${String(error.message).split("\n")[0]}），整條重跑一次。`);
      return await run.call(this, t);
    }
  };
}

for (const item of cases) {
  item.run = retriable(item.run);
}
