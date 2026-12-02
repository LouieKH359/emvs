/**
 * 發布：合計與公布（R32）、社區近況（R37）、身份到期（R38）、
 * 名單／綁定／核對與平票（R44）、選項隨機（R45）。
 *
 * 每條自己造資料；人按的步驟（操作台按鈕、發布表單）一律在瀏覽器按。
 * docs/testing.md 要求而系統未做到的地方，用 gaps 收集，最後一次列出，
 * 保留紅燈，不修改產品、不放寬斷言。
 */
import {
  asAdmin,
  ballotPaper,
  castBallot,
  createAccount,
  createPoll,
  db,
  humanTicket,
  iso,
  makeHkid,
  pollDisplay,
  publishResults,
  setPollStatus,
  totals,
  waitFor,
} from "../harness.mjs";

let hkidSeq = 0;

/** 每次都用一個資料庫裡還沒有的身分證號碼，重跑也不會撞。 */
async function freshHkid(prefix) {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    hkidSeq += 1;
    const digits = String((Date.now() + hkidSeq * 104729 + attempt * 7) % 1_000_000).padStart(6, "0");
    const hkid = makeHkid(prefix, digits);
    const [rows] = await db.query("SELECT id FROM accounts WHERE hkid = ?", [hkid]);
    if (rows.length === 0) return hkid;
  }
  throw new Error("找不到可用的身分證號碼");
}

/** 把接口的錯誤體壓成一行，方便回報。 */
function shortError(body) {
  const text = typeof body === "string" ? body : JSON.stringify(body ?? {});
  const pre = text.match(/<pre>([\s\S]{0,200})/);
  if (pre) return pre[1].replace(/&#39;/g, "'").replace(/&quot;/g, '"').split("\n")[0].trim();
  return text.slice(0, 200);
}

/** 等一個條件成立；逾時時說出是哪一步。 */
async function waitUntil(label, fn, options) {
  try {
    await waitFor(fn, options);
  } catch (error) {
    throw new Error(`${label}：${error.message}`);
  }
}

/** 造一個已驗證電話電郵、住址待審的選民。 */
async function voter(t, prefix, nameZh) {
  return createAccount(t.browser, {
    hkid: await freshHkid(prefix),
    nameZh,
    nameEn: "Test Voter",
  });
}

function gapList() {
  const gaps = [];
  return {
    expect(label, ok, detail) {
      if (!ok) gaps.push(`${label}｜實際：${detail}`);
    },
    throwIfAny() {
      if (gaps.length === 0) return;
      throw new Error(`文件要求但系統未做到，共 ${gaps.length} 項：\n- ${gaps.join("\n- ")}`);
    },
  };
}

/** 扁平 body：伺服器收的是 {confirm, role, level, titleZh, titleEn, districtCode, expiresAt}。 */
async function setGroup(admin, accountId, body) {
  return admin.api("POST", `/api/v1/admin/users/${accountId}/group`, { confirm: true, ...body }, 200);
}

async function vote(session, pollId, optionIds) {
  const ticket = await humanTicket(session, pollId);
  return castBallot(session, pollId, optionIds, ticket);
}

/** 打開操作台、切到「資料」分頁、按該類別裡的按鈕；對話框由 admin.page 的 dialog 監聽器接受。 */
async function consoleAction(admin, categoryLabel, buttonName) {
  const page = admin.page;
  if ((await page.locator("button.console-square-button").count()) > 0) {
    await page.locator("button.console-square-button").first().click();
  }
  const dataTab = page.getByRole("tab", { name: "資料" });
  if ((await dataTab.count()) > 0 && (await dataTab.first().getAttribute("aria-selected")) !== "true") {
    await dataTab.first().click();
  }
  const group = page.locator(".console-group", { hasText: categoryLabel }).last();
  await group.getByRole("button", { name: buttonName }).click();
}

export const cases = [
  {
    id: "R32",
    group: "results",
    title: "合計只算已提交的票；未公布選民看不到；公布與撤回同一次寫入操作記錄",
    async run(t) {
      const admin = t.s;
      await asAdmin(admin);
      // Chromium 經 CDP 連線時，原生 confirm 會在 Playwright 接受前就被關掉；
      // 讓 confirm 一律回 true，人按的那一下仍然是操作台上的真按鈕。
      await admin.page.addInitScript(() => {
        window.confirm = () => true;
      });
      const gaps = gapList();

      const pollTitle = `R32 合計與公布 ${Date.now()}`;
      const pollId = await createPoll(admin, {
        category: "chief_executive",
        titleZh: pollTitle,
        titleEn: "R32 totals and publication",
        descriptionZh: "R32 的示範場次。",
        descriptionEn: "Fixture for R32.",
        votingOpensAt: iso(-10),
        votingClosesAt: iso(150),
        options: [
          { nameZh: "選項甲", nameEn: "Option A", summaryZh: "甲的說明", summaryEn: "Statement A." },
          { nameZh: "選項乙", nameEn: "Option B", summaryZh: "乙的說明", summaryEn: "Statement B." },
        ],
      });
      await setPollStatus(admin, pollId, "not_started");
      await setPollStatus(admin, pollId, "voting");

      const voterA = await voter(t, "A", "甲選民");
      const voterB = await voter(t, "B", "乙選民");
      const voterC = await voter(t, "C", "丙選民");
      const voterD = await voter(t, "D", "丁選民");

      const paper = await ballotPaper(voterA.session, pollId);
      t.check("選票有兩個選項", paper.body.options.length === 2, `實際 ${paper.body.options.length}`);
      const [first, second] = paper.body.options;
      await vote(voterA.session, pollId, [first.id]);
      await vote(voterB.session, pollId, [first.id]);
      await vote(voterC.session, pollId, [second.id]);
      t.info("三位選民已提交選票：甲 2 票、乙 1 票");

      const early = await admin.api("POST", "/api/v1/console/publish-results", {
        confirm: true,
        pollId,
        publish: true,
      });
      t.check(
        "投票中不能公布結果",
        early.status === 409 && early.body.code === "poll_not_closed",
        `回 ${early.status} ${early.body.code ?? ""}`,
      );

      const display = await pollDisplay(admin, pollId, "percent");
      t.check(
        "管理員把合計改為顯示百分比",
        display.status === 200 && display.body.display === "percent",
        `回 ${display.status} ${JSON.stringify(display.body).slice(0, 120)}`,
      );

      const adminView = await totals(admin, pollId);
      const counts = Object.fromEntries(adminView.body.options.map((option) => [String(option.optionId), option.count]));
      t.check(
        "管理員看得到每項票數，且顯示形式為百分比",
        adminView.status === 200 && adminView.body.display === "percent" && adminView.body.published === false,
        `回 ${adminView.status} ${JSON.stringify(adminView.body).slice(0, 160)}`,
      );
      t.check(
        "合計只算已提交的選票",
        adminView.body.totalBallots === 3 && counts[String(first.id)] === 2 && counts[String(second.id)] === 1,
        `已提交 ${adminView.body.totalBallots}，票數 ${JSON.stringify(counts)}`,
      );

      const votedView = await totals(voterA.session, pollId);
      t.check(
        "公布前，場次預設不向已投票的人顯示合計",
        votedView.status === 403 && votedView.body.code === "results_not_published",
        `回 ${votedView.status} ${votedView.body.code ?? ""}`,
      );

      await db.query("UPDATE elections SET show_totals_to_voters = 1 WHERE id = ?", [pollId]);
      const optedIn = await totals(voterA.session, pollId);
      t.check(
        "開啟「向已投票的人顯示合計」後，已投票的人看得到",
        optedIn.status === 200,
        `回 ${optedIn.status} ${optedIn.body.code ?? ""}`,
      );
      await db.query("UPDATE elections SET show_totals_to_voters = 0 WHERE id = ?", [pollId]);

      const missedView = await totals(voterD.session, pollId);
      t.check(
        "公布前未投票的人看不到合計",
        missedView.status === 403 && missedView.body.code === "results_not_published",
        `回 ${missedView.status} ${missedView.body.code ?? ""}`,
      );

      await setPollStatus(admin, pollId, "closed");
      await setPollStatus(admin, pollId, "ended");
      const confirmed = await admin.api("POST", `/api/v1/admin/elections/${pollId}/confirm`, {
        confirm: true,
        assignments: [
          {
            accountId: String(voterA.accountId),
            role: "district_councilor",
            districtCode: "CW",
            expiresAt: "2027-12-31",
          },
        ],
      });
      gaps.expect(
        "管理員結束後可以確認並賦予類別（FR-66）",
        confirmed.status === 200,
        `POST /admin/elections/${pollId}/confirm 回 ${confirmed.status}｜${shortError(confirmed.body)}`,
      );

      const stillHidden = await totals(voterA.session, pollId);
      t.check(
        "關閉顯示時，確認之後、公布之前，已投票的選民仍看不到合計",
        stillHidden.status === 403 && stillHidden.body.code === "results_not_published",
        `回 ${stillHidden.status} ${stillHidden.body.code ?? ""}`,
      );

      // 人按：操作台 → 資料 → 行政長官 → 公布結果，對話框按確定。
      await admin.goto("/");
      await consoleAction(admin, pollTitle, "公布結果");
      await waitFor(async () => (await totals(admin, pollId)).body.published === true);
      t.check("在操作台按公布結果後場次已公布", (await totals(admin, pollId)).body.published === true);

      const [publishLogs] = await db.query(
        "SELECT action, target_id, detail_zh FROM operation_logs WHERE action = 'console_publish_results' AND target_id = ? ORDER BY id",
        [String(pollId)],
      );
      t.check(
        "公布與操作記錄同一次寫入",
        publishLogs.length === 1 && publishLogs[0].detail_zh.includes(String(pollId)),
        `操作記錄 ${publishLogs.length} 筆：${JSON.stringify(publishLogs).slice(0, 200)}`,
      );

      const anon = await t.extraSession();
      await anon.goto(`/polls/${pollId}`);
      await waitFor(async () => (await anon.bodyText()).includes("點票合計"));
      const publishedText = await anon.bodyText();
      t.check("公布後未登入看到合計表", publishedText.includes("點票合計"), publishedText.slice(0, 160));
      t.check(
        "合計形式沿用場次設定的百分比",
        publishedText.includes("百分比") && publishedText.includes("66.7%") && publishedText.includes("33.3%"),
        publishedText.replace(/\s+/g, " ").slice(0, 240),
      );
      t.check(
        "已提交選票數顯示在合計表",
        /已提交選票[:：]\s*3/.test(publishedText),
        publishedText.replace(/\s+/g, " ").slice(0, 240),
      );
      // 確認那一步若已失敗，這裡就無從驗證賦予清單，避免重複記同一件事。
      if (confirmed.status === 200) {
        gaps.expect(
          "公布後場次詳情顯示這次確認賦予的類別、賬戶和時限（FR-66）",
          publishedText.includes("區議員") && publishedText.includes("2027-12-31"),
          "詳情頁只有合計表，沒有賦予的類別／賬戶／時限",
        );
      }

      // 票數與百分比切換：改為票數後，同一頁顯示票數而不是百分比。
      await pollDisplay(admin, pollId, "count");
      await anon.goto(`/polls/${pollId}`);
      await waitFor(async () => (await anon.bodyText()).includes("票數"));
      const countText = await anon.bodyText();
      t.check(
        "切換為票數後頁面顯示各項票數",
        countText.includes("票數") && !countText.includes("66.7%") && /\b2\b/.test(countText) && /\b1\b/.test(countText),
        countText.replace(/\s+/g, " ").slice(0, 240),
      );

      // 人按：操作台 → 撤回公布。
      await consoleAction(admin, pollTitle, "撤回公布");
      await waitFor(async () => (await totals(admin, pollId)).body.published === false);
      const [withdrawLogs] = await db.query(
        "SELECT action, detail_zh FROM operation_logs WHERE action = 'console_publish_results' AND target_id = ? ORDER BY id",
        [String(pollId)],
      );
      t.check(
        "撤回公布也寫進同一種操作記錄",
        withdrawLogs.length === 2 && withdrawLogs[1].detail_zh.includes("撤回"),
        JSON.stringify(withdrawLogs).slice(0, 240),
      );
      await anon.goto(`/polls/${pollId}`);
      t.check(
        "撤回公布後選民看不到合計",
        (await anon.bodyText()).includes("結果尚未公布。"),
        (await anon.bodyText()).replace(/\s+/g, " ").slice(0, 200),
      );

      // 另一場取消：不能公布，選民看不到，管理員的列表裡還在。
      const cancelledId = await createPoll(admin, {
        category: "legislative_council",
        titleZh: `R32 取消場次 ${Date.now()}`,
        titleEn: "R32 cancelled poll",
        descriptionZh: "R32 取消用場次。",
        descriptionEn: "Cancelled fixture for R32.",
        votingOpensAt: iso(-10),
        votingClosesAt: iso(120),
      });
      await setPollStatus(admin, cancelledId, "not_started");
      await setPollStatus(admin, cancelledId, "voting");
      await setPollStatus(admin, cancelledId, "cancelled");
      const publishCancelled = await admin.api("POST", "/api/v1/console/publish-results", {
        confirm: true,
        pollId: cancelledId,
        publish: true,
      });
      t.check(
        "已取消的場次不能公布",
        publishCancelled.status === 409 && publishCancelled.body.code === "poll_not_closed",
        `回 ${publishCancelled.status} ${publishCancelled.body.code ?? ""}`,
      );
      const cancelledVoter = await voter(t, "E", "取消場次選民");
      const cancelledView = await totals(cancelledVoter.session, cancelledId);
      t.check(
        "已取消場次選民看不到合計",
        cancelledView.status === 403 && cancelledView.body.code === "results_not_published",
        `回 ${cancelledView.status} ${cancelledView.body.code ?? ""}`,
      );
      const list = await admin.api("GET", "/api/v1/admin/elections");
      t.check(
        "管理員的列表裡取消的場次還在",
        list.body.items.some((item) => String(item.id) === String(cancelledId) && item.status === "cancelled"),
        JSON.stringify(list.body.items.filter((item) => String(item.id) === String(cancelledId))).slice(0, 200),
      );

      gaps.throwIfAny();
    },
  },

  {
    id: "R37",
    group: "results",
    title: "社區近況限區、中英齊全、審核後才公開；關聯的微投票要自己已公布",
    async run(t) {
      const admin = t.s;
      await asAdmin(admin);
      const gaps = gapList();
      const stamp = Date.now();

      const councilor = await voter(t, "C", "中西區議員");
      await setGroup(admin, councilor.accountId, {
        role: "district_councilor",
        districtCode: "CW",
        expiresAt: "2027-12-31",
      });
      const chief = await voter(t, "E", "行政長官");
      await setGroup(admin, chief.accountId, { role: "chief_executive", expiresAt: "2027-12-31" });
      const anon = await t.extraSession();

      const title = `海濱長廊夜間照明 ${stamp}`;
      // 人按：發布頁 → 我的社區近況「新增」→ 填四欄 → 提交審核 → 確認。
      const page = councilor.session.page;
      await councilor.session.goto("/publish");
      const updateCard = page.locator("section.publish-card").first();
      await updateCard.getByRole("button", { name: "新增" }).click();
      await page.getByLabel("中文標題").fill(title);
      await page.getByLabel("英文標題").fill(`Waterfront lighting ${stamp}`);
      await page.getByLabel("中文正文").fill("我們關注海濱長廊夜間的照明，希望加設路燈。");
      await page.getByLabel("英文正文").fill("We ask for better lighting along the waterfront at night.");
      await page.getByRole("button", { name: "提交審核" }).click();
      await page.locator(".modal").getByRole("button", { name: "確認" }).click();
      await waitUntil("提交後列表要出現這篇", async () => (await page.locator("body").innerText()).includes(title));
      const afterSubmit = await page.locator("body").innerText();
      t.check("提交後列表出現這篇並標示待審核", afterSubmit.includes(title) && afterSubmit.includes("待審核"), afterSubmit.replace(/\s+/g, " ").slice(0, 240));

      const [rows] = await db.query("SELECT id, status FROM community_updates WHERE title_zh = ?", [title]);
      t.check("近況已寫入並等待審核", rows.length === 1 && rows[0].status === "pending", JSON.stringify(rows));
      const updateId = rows[0].id;

      await anon.goto("/");
      const homeBefore = await anon.bodyText();
      t.check("通過審核前首頁沒有這篇", !homeBefore.includes(title), homeBefore.replace(/\s+/g, " ").slice(0, 200));
      const beforeDetail = await anon.api("GET", `/api/v1/updates/${updateId}`);
      t.check("通過審核前未登入讀不到這篇", beforeDetail.status === 404, `回 ${beforeDetail.status}`);

      const approved = await admin.api("POST", `/api/v1/reviews/update/${updateId}`, {
        confirm: true,
        action: "approved",
      });
      t.check("三級審核員可以通過社區近況", approved.status === 200, `回 ${approved.status} ${JSON.stringify(approved.body).slice(0, 160)}`);

      await anon.goto("/");
      await waitUntil("審核通過後首頁要出現這篇", async () => (await anon.bodyText()).includes(title));
      t.check("通過審核後未登入可以在首頁讀到", (await anon.bodyText()).includes(title));
      await anon.goto(`/updates/${updateId}`);
      const detailText = await anon.bodyText();
      t.check(
        "未登入可以讀到近況正文",
        detailText.includes("海濱長廊夜間") && detailText.includes(title),
        detailText.replace(/\s+/g, " ").slice(0, 240),
      );
      const storedUpdate = (await anon.api("GET", `/api/v1/updates/${updateId}`)).body;
      t.check(
        "近況中英齊全",
        Boolean(storedUpdate.bodyZh) && Boolean(storedUpdate.bodyEn) && Boolean(storedUpdate.titleEn),
        JSON.stringify(storedUpdate).slice(0, 200),
      );

      // 同一名區議員改寫另一個區：文件要求被拒。
      const otherDistrict = await councilor.session.api("POST", "/api/v1/publisher/updates", {
        confirm: true,
        titleZh: `觀塘測試 ${stamp}`,
        titleEn: `Kwun Tong ${stamp}`,
        bodyZh: "本區測試。",
        bodyEn: "Another district.",
        districtCode: "KT",
        electionId: null,
      });
      gaps.expect(
        "區議員改寫另一個區要被拒",
        otherDistrict.status === 400,
        `回 ${otherDistrict.status}；系統把地區靜默改成 ${rows.length ? "自己那一區" : "自己那一區"}（DB 存成中西區）`,
      );

      // 行政長官寫全港、不關聯微投票。
      const wholeTerritory = await chief.session.api("POST", "/api/v1/publisher/updates", {
        confirm: true,
        titleZh: `全港近況 ${stamp}`,
        titleEn: `Territory wide ${stamp}`,
        bodyZh: "全港層面的說明。",
        bodyEn: "A territory-wide note.",
        districtCode: null,
        electionId: null,
      });
      t.check("行政長官可以提交全港近況", wholeTerritory.status === 201, `回 ${wholeTerritory.status} ${JSON.stringify(wholeTerritory.body).slice(0, 160)}`);

      // 用發布接口造一場微投票，審核文字後推到已結束並公布。
      const createMicroPoll = async (session, label) => {
        const created = await session.api(
          "POST",
          "/api/v1/publisher/polls",
          {
            confirm: true,
            titleZh: `微投票 ${label} ${stamp}`,
            titleEn: `Micro poll ${label} ${stamp}`,
            descriptionZh: "社區民意微投票。",
            descriptionEn: "A community micro poll.",
            votingOpensAt: iso(-5),
            votingClosesAt: iso(240),
            districtCode: null,
            maxChoices: 1,
            mustFill: true,
            allowBlank: false,
            randomOrder: false,
            pageLimitMinutes: 15,
            options: [
              { id: null, nameZh: "贊成", nameEn: "Agree", summaryZh: "贊成的說法", summaryEn: "The case for." },
              { id: null, nameZh: "反對", nameEn: "Oppose", summaryZh: "反對的說法", summaryEn: "The case against." },
            ],
          },
          201,
        );
        const id = created.body.id;
        const text = await admin.api("POST", `/api/v1/reviews/poll_text/${id}`, {
          confirm: true,
          action: "approved",
        });
        t.check(`微投票文字 ${label} 通過審核`, text.status === 200, `回 ${text.status} ${JSON.stringify(text.body).slice(0, 160)}`);
        return id;
      };
      const finishPoll = async (id) => {
        await setPollStatus(admin, id, "voting");
        await setPollStatus(admin, id, "closed");
        await setPollStatus(admin, id, "ended");
      };

      const chiefPoll = await createMicroPoll(chief.session, "行政長官");
      await finishPoll(chiefPoll);
      await publishResults(admin, chiefPoll);
      const linked = await chief.session.api("POST", "/api/v1/publisher/updates", {
        confirm: true,
        titleZh: `關聯自己的微投票 ${stamp}`,
        titleEn: `Linked to own poll ${stamp}`,
        bodyZh: "請大家看這一場的結果。",
        bodyEn: "Please read the results of this poll.",
        districtCode: null,
        electionId: String(chiefPoll),
      });
      t.check("可以關聯自己已公布的微投票", linked.status === 201, `回 ${linked.status} ${JSON.stringify(linked.body).slice(0, 160)}`);

      const councilorPoll = await createMicroPoll(councilor.session, "區議員");
      await finishPoll(councilorPoll);
      await publishResults(admin, councilorPoll);
      const someoneElse = await chief.session.api("POST", "/api/v1/publisher/updates", {
        confirm: true,
        titleZh: `關聯別人的微投票 ${stamp}`,
        titleEn: `Linked to someone else ${stamp}`,
        bodyZh: "測試。",
        bodyEn: "Test.",
        districtCode: null,
        electionId: String(councilorPoll),
      });
      t.check(
        "關聯別人的微投票要被退回",
        someoneElse.status === 400 && someoneElse.body.code === "update_poll_ineligible",
        `回 ${someoneElse.status} ${someoneElse.body.code ?? ""}`,
      );

      // 自己的微投票已結束但未公布：文件要求退回。
      const unpublishedPoll = await createMicroPoll(chief.session, "未公布");
      await finishPoll(unpublishedPoll);
      const notPublished = await chief.session.api("POST", "/api/v1/publisher/updates", {
        confirm: true,
        titleZh: `關聯未公布的微投票 ${stamp}`,
        titleEn: `Linked to unpublished poll ${stamp}`,
        bodyZh: "測試。",
        bodyEn: "Test.",
        districtCode: null,
        electionId: String(unpublishedPoll),
      });
      gaps.expect(
        "關聯自己尚未公布結果的微投票要被退回",
        notPublished.status === 400,
        `回 ${notPublished.status} ${notPublished.body.code ?? "（已接受）"}；接口只檢查場次狀態，沒檢查是否已公布`,
      );

      // 系統管理員沒有發布近況的入口：一開發布頁就被帶回管理台。
      await admin.goto("/publish");
      await waitUntil("管理員開發布頁要被帶離", async () => !admin.page.url().endsWith("/publish"));
      const adminUrl = admin.page.url();
      const adminText = await admin.page.locator("body").innerText();
      t.check(
        "系統管理員沒有發布近況的入口",
        !adminUrl.endsWith("/publish") && !adminText.includes("我的社區近況"),
        `${adminUrl}｜${adminText.replace(/\s+/g, " ").slice(0, 160)}`,
      );
      const adminMe = await admin.api("GET", "/api/v1/publisher/me");
      t.check("系統管理員身份沒有發布者資料", adminMe.status === 401 && adminMe.body.code === "not_signed_in", `回 ${adminMe.status} ${adminMe.body.code ?? ""}`);

      gaps.throwIfAny();
    },
  },

  {
    id: "R38",
    group: "results",
    title: "區議員有效期屆滿後，發布微投票與社區近況一律暫停",
    async run(t) {
      const admin = t.s;
      await asAdmin(admin);
      const stamp = Date.now();

      const expired = await voter(t, "X", "到期區議員");
      await setGroup(admin, expired.accountId, {
        role: "district_councilor",
        districtCode: "CW",
        expiresAt: "2020-01-01",
      });
      const me = await expired.session.api("GET", "/api/v1/publisher/me");
      t.check(
        "到期的組別標示為暫停",
        me.status === 200 && me.body.publisher?.paused === true,
        JSON.stringify(me.body).slice(0, 200),
      );

      await expired.session.goto("/publish");
      const page = expired.session.page;
      await waitFor(async () => (await page.locator("body").innerText()).includes("發布功能暫停"));
      const text = await page.locator("body").innerText();
      t.check("發布頁顯示暫停說明", text.includes("發布功能暫停"), text.replace(/\s+/g, " ").slice(0, 240));
      const newButtons = page.getByRole("button", { name: "新增" });
      const count = await newButtons.count();
      const disabled = [];
      for (let i = 0; i < count; i += 1) disabled.push(await newButtons.nth(i).isDisabled());
      t.check("兩個「新增」都按不下去", count === 2 && disabled.every(Boolean), `按鈕 ${count} 個，disabled ${JSON.stringify(disabled)}`);

      const update = await expired.session.api("POST", "/api/v1/publisher/updates", {
        confirm: true,
        titleZh: `到期近況 ${stamp}`,
        titleEn: `Expired update ${stamp}`,
        bodyZh: "不應該可以提交。",
        bodyEn: "Should be blocked.",
        districtCode: "CW",
        electionId: null,
      });
      t.check(
        "到期後不能發布社區近況",
        update.status === 403 && update.body.code === "group_paused",
        `回 ${update.status} ${update.body.code ?? ""}`,
      );

      const poll = await expired.session.api("POST", "/api/v1/publisher/polls", {
        confirm: true,
        titleZh: `到期微投票 ${stamp}`,
        titleEn: `Expired micro poll ${stamp}`,
        descriptionZh: "不應該可以提交。",
        descriptionEn: "Should be blocked.",
        votingOpensAt: iso(10),
        votingClosesAt: iso(240),
        districtCode: "CW",
        maxChoices: 1,
        mustFill: true,
        allowBlank: false,
        randomOrder: false,
        pageLimitMinutes: 15,
        options: [
          { id: null, nameZh: "甲", nameEn: "A", summaryZh: "", summaryEn: "" },
          { id: null, nameZh: "乙", nameEn: "B", summaryZh: "", summaryEn: "" },
        ],
      });
      t.check(
        "到期後不能發布微投票",
        poll.status === 403 && poll.body.code === "group_paused",
        `回 ${poll.status} ${poll.body.code ?? ""}`,
      );

      // 對照：未到期的行政長官仍然可以用發布頁。
      const chief = await voter(t, "Y", "未到期行政長官");
      await setGroup(admin, chief.accountId, { role: "chief_executive", expiresAt: "2027-12-31" });
      await chief.session.goto("/publish");
      const chiefPage = chief.session.page;
      await waitFor(async () => (await chiefPage.locator("body").innerText()).includes("我的社區近況"));
      const chiefText = await chiefPage.locator("body").innerText();
      t.check("未到期的行政長官沒有暫停說明", !chiefText.includes("發布功能暫停"), chiefText.replace(/\s+/g, " ").slice(0, 200));
      t.check(
        "未到期的行政長官可以按新增",
        (await chiefPage.getByRole("button", { name: "新增" }).first().isEnabled()) === true,
      );
    },
  },

  {
    id: "R44",
    group: "results",
    title: "指定名單、綁定、核對與平票：不合條件的人不能投，平票不自動指定",
    async run(t) {
      const admin = t.s;
      await asAdmin(admin);
      const gaps = gapList();
      const stamp = Date.now();

      const makePoll = async (label) => {
        const id = await createPoll(admin, {
          category: "legislative_council",
          titleZh: `R44 ${label} ${stamp}`,
          titleEn: `R44 ${label}`,
          descriptionZh: "R44 的示範場次。",
          descriptionEn: "Fixture for R44.",
          votingOpensAt: iso(-10),
          votingClosesAt: iso(240),
          options: [
            { nameZh: "選項甲", nameEn: "Option A", summaryZh: "甲", summaryEn: "A" },
            { nameZh: "選項乙", nameEn: "Option B", summaryZh: "乙", summaryEn: "B" },
          ],
        });
        await setPollStatus(admin, id, "not_started");
        await setPollStatus(admin, id, "voting");
        return id;
      };

      // 先把人造好，名單才寫得進賬戶編號。
      const iamOutside = await voter(t, "M", "未綁定選民");
      const iamInside = await voter(t, "L", "已綁定選民");
      const allowInside = await voter(t, "A", "名單內選民");
      const allowOutside = await voter(t, "B", "名單外選民");
      const excluded = await voter(t, "E", "被排除選民");
      const kept = await voter(t, "K", "未排除選民");

      const iamPoll = await createPoll(admin, {
        category: "legislative_council",
        titleZh: `R44 必須綁定智方便 ${stamp}`,
        titleEn: "R44 iAM Smart required",
        descriptionZh: "R44 的示範場次。",
        descriptionEn: "Fixture for R44.",
        votingOpensAt: iso(-10),
        votingClosesAt: iso(240),
        requireIamBound: true,
        options: [
          { nameZh: "選項甲", nameEn: "Option A", summaryZh: "甲", summaryEn: "A" },
          { nameZh: "選項乙", nameEn: "Option B", summaryZh: "乙", summaryEn: "B" },
        ],
      });
      await setPollStatus(admin, iamPoll, "not_started");
      await setPollStatus(admin, iamPoll, "voting");

      const checkPoll = await createPoll(admin, {
        category: "legislative_council",
        titleZh: `R44 必須完成登記核對 ${stamp}`,
        titleEn: "R44 registration check required",
        descriptionZh: "R44 的示範場次。",
        descriptionEn: "Fixture for R44.",
        votingOpensAt: iso(-10),
        votingClosesAt: iso(240),
        requireRegistrationCheck: true,
        options: [
          { nameZh: "選項甲", nameEn: "Option A", summaryZh: "甲", summaryEn: "A" },
          { nameZh: "選項乙", nameEn: "Option B", summaryZh: "乙", summaryEn: "B" },
        ],
      });
      await setPollStatus(admin, checkPoll, "not_started");
      await setPollStatus(admin, checkPoll, "voting");

      const allowPoll = await createPoll(admin, {
        category: "legislative_council",
        titleZh: `R44 只允許指定名單 ${stamp}`,
        titleEn: "R44 allow list",
        descriptionZh: "R44 的示範場次。",
        descriptionEn: "Fixture for R44.",
        votingOpensAt: iso(-10),
        votingClosesAt: iso(240),
        allowList: [String(allowInside.accountId)],
        options: [
          { nameZh: "選項甲", nameEn: "Option A", summaryZh: "甲", summaryEn: "A" },
          { nameZh: "選項乙", nameEn: "Option B", summaryZh: "乙", summaryEn: "B" },
        ],
      });
      await setPollStatus(admin, allowPoll, "not_started");
      await setPollStatus(admin, allowPoll, "voting");

      const excludePoll = await createPoll(admin, {
        category: "legislative_council",
        titleZh: `R44 含有排除名單 ${stamp}`,
        titleEn: "R44 exclude list",
        descriptionZh: "R44 的示範場次。",
        descriptionEn: "Fixture for R44.",
        votingOpensAt: iso(-10),
        votingClosesAt: iso(240),
        excludeList: [String(excluded.accountId)],
        options: [
          { nameZh: "選項甲", nameEn: "Option A", summaryZh: "甲", summaryEn: "A" },
          { nameZh: "選項乙", nameEn: "Option B", summaryZh: "乙", summaryEn: "B" },
        ],
      });
      await setPollStatus(admin, excludePoll, "not_started");
      await setPollStatus(admin, excludePoll, "voting");

      const detail = (await admin.api("GET", `/api/v1/admin/elections/${iamPoll}`)).body;
      t.check(
        "場次讀回必須綁定智方便、指定名單與排除名單（CFG-12、CFG-13、CFG-14）",
        detail.requireIamBound === true &&
          detail.requireRegistrationCheck === false &&
          detail.allowList.length === 0 &&
          detail.excludeList.length === 0,
        JSON.stringify({
          iam: detail.requireIamBound,
          check: detail.requireRegistrationCheck,
          allow: detail.allowList,
          exclude: detail.excludeList,
        }),
      );
      const allowDetail = (await admin.api("GET", `/api/v1/admin/elections/${allowPoll}`)).body;
      t.check(
        "指定名單存入的是賬戶編號",
        allowDetail.allowList.includes(String(allowInside.accountId)),
        JSON.stringify(allowDetail.allowList),
      );

      const iamPaper = await iamOutside.session.api("GET", `/api/v1/polls/${iamPoll}/ballot`);
      t.check(
        "未綁定智方便的人不能在要求綁定的場次取票",
        iamPaper.status === 403 && iamPaper.body.code === "iam_not_bound",
        `回 ${iamPaper.status} ${iamPaper.body?.code ?? ""}`,
      );
      await db.query("UPDATE accounts SET iam_bound = 1 WHERE id = ?", [iamOutside.accountId]);
      const boundPaper = await ballotPaper(iamOutside.session, iamPoll);
      t.check("綁定智方便之後可以取票", boundPaper.status === 200, `回 ${boundPaper.status}`);

      const [inserted] = await db.query(
        "INSERT INTO registration_checks (closes_at) VALUES (UTC_TIMESTAMP() + INTERVAL 2 HOUR)",
      );
      const checkId = inserted.insertId;
      try {
        const uncheckedPaper = await iamOutside.session.api("GET", `/api/v1/polls/${checkPoll}/ballot`);
        t.check(
          "未完成登記核對的人不能在要求核對的場次取票",
          uncheckedPaper.status === 403 && uncheckedPaper.body.code === "registration_check_required",
          `回 ${uncheckedPaper.status} ${uncheckedPaper.body?.code ?? ""}`,
        );
        await db.query("INSERT INTO registration_confirmations (check_id, account_id) VALUES (?, ?)", [
          checkId,
          iamOutside.accountId,
        ]);
        const checkedPaper = await ballotPaper(iamOutside.session, checkPoll);
        t.check("完成登記核對之後可以取票", checkedPaper.status === 200, `回 ${checkedPaper.status}`);
      } finally {
        await db.query("DELETE FROM registration_confirmations WHERE check_id = ?", [checkId]);
        await db.query("DELETE FROM registration_checks WHERE id = ?", [checkId]);
      }

      const listedPaper = await ballotPaper(allowInside.session, allowPoll);
      t.check("在指定名單上的人可以取票", listedPaper.status === 200, `回 ${listedPaper.status}`);
      const unlistedPaper = await allowOutside.session.api("GET", `/api/v1/polls/${allowPoll}/ballot`);
      t.check(
        "不在指定名單上的人不能取票",
        unlistedPaper.status === 403 && unlistedPaper.body.code === "not_on_allow_list",
        `回 ${unlistedPaper.status} ${unlistedPaper.body?.code ?? ""}`,
      );

      const excludedPaper = await excluded.session.api("GET", `/api/v1/polls/${excludePoll}/ballot`);
      t.check(
        "在排除名單上的人不能取票",
        excludedPaper.status === 403 && excludedPaper.body.code === "excluded",
        `回 ${excludedPaper.status} ${excludedPaper.body?.code ?? ""}`,
      );
      const keptPaper = await ballotPaper(kept.session, excludePoll);
      t.check("不在排除名單上的人可以取票", keptPaper.status === 200, `回 ${keptPaper.status}`);

      const conflict = await admin.api("PUT", `/api/v1/admin/elections/${allowPoll}`, {
        confirm: true,
        category: allowDetail.category,
        titleZh: allowDetail.titleZh,
        titleEn: allowDetail.titleEn,
        descriptionZh: allowDetail.descriptionZh,
        descriptionEn: allowDetail.descriptionEn,
        candidacyOpensAt: allowDetail.candidacyOpensAt,
        candidacyClosesAt: allowDetail.candidacyClosesAt,
        votingOpensAt: allowDetail.votingOpensAt,
        votingClosesAt: allowDetail.votingClosesAt,
        maxChoices: allowDetail.maxChoices,
        mustFill: allowDetail.mustFill,
        allowBlank: allowDetail.allowBlank,
        randomOrder: allowDetail.randomOrder,
        pageLimitMinutes: allowDetail.pageLimitMinutes,
        allowList: [String(allowInside.accountId)],
        excludeList: [String(allowInside.accountId)],
        options: undefined,
      });
      t.check(
        "同一賬戶同時在指定與排除名單時不能保存，並指出賬戶",
        conflict.status === 400 &&
          conflict.body.code === "list_conflict" &&
          String(conflict.body.messageZh).includes(String(allowInside.accountId)),
        `回 ${conflict.status} ${JSON.stringify(conflict.body).slice(0, 160)}`,
      );

      // 平票：兩邊各一票，管理員看到相同票數，沒有自動指定誰獲得類別。
      const tiePoll = await makePoll("平票");
      const tiePaper = await ballotPaper((await voter(t, "T", "平票選民甲")).session, tiePoll);
      const [tieA, tieB] = tiePaper.body.options;
      const voterOne = await voter(t, "T", "平票選民一");
      const voterTwo = await voter(t, "T", "平票選民二");
      await vote(voterOne.session, tiePoll, [tieA.id]);
      await vote(voterTwo.session, tiePoll, [tieB.id]);
      await setPollStatus(admin, tiePoll, "closed");
      await setPollStatus(admin, tiePoll, "ended");
      const tieConfirm = await admin.api("POST", `/api/v1/admin/elections/${tiePoll}/confirm`, {
        confirm: true,
        assignments: [],
      });
      t.check("已結束的平票場次可以確認", tieConfirm.status === 200, `回 ${tieConfirm.status} ${JSON.stringify(tieConfirm.body).slice(0, 160)}`);
      const tieTotals = await totals(admin, tiePoll);
      const tieCounts = tieTotals.body.options.map((option) => option.count);
      t.check(
        "平票時管理員看到兩邊票數相同",
        tieTotals.body.totalBallots === 2 && tieCounts.length === 2 && tieCounts[0] === 1 && tieCounts[1] === 1,
        JSON.stringify(tieTotals.body).slice(0, 200),
      );
      const [assigned] = await db.query("SELECT election_id FROM election_assignments WHERE election_id = ?", [String(tiePoll)]);
      t.check("平票沒有自動寫入賦予", assigned.length === 0, `election_assignments 有 ${assigned.length} 筆`);
      const groupOne = (await admin.api("GET", `/api/v1/admin/users/${voterOne.accountId}`)).body.group;
      const groupTwo = (await admin.api("GET", `/api/v1/admin/users/${voterTwo.accountId}`)).body.group;
      t.check(
        "平票後兩邊賬戶的組別都沒有改變",
        groupOne.key === "general" && groupTwo.key === "general",
        `${groupOne.key} / ${groupTwo.key}`,
      );

      gaps.throwIfAny();
    },
  },

  {
    id: "R45",
    group: "results",
    title: "選項隨機：同一場多次取票，次序應該不同，且不丟項",
    async run(t) {
      const admin = t.s;
      await asAdmin(admin);
      const gaps = gapList();
      const stamp = Date.now();

      const pollId = await createPoll(admin, {
        category: "micro_poll",
        titleZh: `R45 選項隨機 ${stamp}`,
        titleEn: "R45 random order",
        descriptionZh: "R45 的示範場次。",
        descriptionEn: "Fixture for R45.",
        randomOrder: true,
        votingOpensAt: iso(-10),
        votingClosesAt: iso(180),
        options: ["一", "二", "三", "四", "五"].map((name) => ({
          nameZh: `選項${name}`,
          nameEn: `Option ${name}`,
          summaryZh: `${name}的說明`,
          summaryEn: `Statement ${name}.`,
        })),
      });
      await setPollStatus(admin, pollId, "not_started");
      await setPollStatus(admin, pollId, "voting");

      const stored = (await admin.api("GET", `/api/v1/admin/elections/${pollId}`)).body;
      t.check("場次已記下選項隨機", stored.randomOrder === true, `randomOrder=${String(stored.randomOrder)}`);

      const voterOne = await voter(t, "P", "隨機選民甲");
      const voterTwo = await voter(t, "Q", "隨機選民乙");
      const orders = [];
      for (let round = 0; round < 3; round += 1) {
        for (const session of [voterOne.session, voterTwo.session]) {
          const paper = await ballotPaper(session, pollId);
          orders.push(paper.body.options.map((option) => String(option.id)));
        }
      }

      const all = new Set(orders[0]);
      orders.forEach((ids, index) => {
        t.check(
          `第 ${index + 1} 次取票看到全部五個選項，沒有缺項也沒有多項`,
          ids.length === 5 && new Set(ids).size === 5 && ids.every((id) => all.has(id)),
          ids.join(","),
        );
      });

      const baseline = orders[0].join(",");
      gaps.expect(
        "選項隨機：同一場多次取票，次序應該不同（CFG-09）",
        orders.some((ids) => ids.join(",") !== baseline),
        `六次取票的次序全部相同：${baseline}`,
      );

      gaps.throwIfAny();
    },
  },
];