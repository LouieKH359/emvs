import {
  asAdmin,
  signIn,
  createAccount,
  makeHkid,
  approveAddress,
  createPoll,
  setPollStatus,
  openPoll,
  readPoll,
  ballotPaper,
  castBallot,
  humanTicket,
  db,
  iso,
  waitFor,
} from "../harness.mjs";

/** 本檔只測 R30、R31、R33、R34、R35；前置資料用接口與 db 造，人按的步驟都在瀏覽器按。 */

const OPTIONS = [
  { nameZh: "選項甲", nameEn: "Option A", summaryZh: "甲的說明。", summaryEn: "Statement A." },
  { nameZh: "選項乙", nameEn: "Option B", summaryZh: "乙的說明。", summaryEn: "Statement B." },
  { nameZh: "選項丙", nameEn: "Option C", summaryZh: "丙的說明。", summaryEn: "Statement C." },
];

let hkidSeq = 0;

/** 每個帳戶一個不會撞的身份證號；R30 之後還要用同一批帳戶投幾場。 */
function nextHkid(prefix) {
  hkidSeq += 1;
  const digits = String((Date.now() + hkidSeq) % 1_000_000).padStart(6, "0");
  return makeHkid(prefix, digits);
}

/** 新帳戶預設住址待審核，要審批後才可投票。 */
async function newVoter(t, spec = {}) {
  const account = await createAccount(t.browser, {
    hkid: nextHkid(spec.prefix ?? "A"),
    nameZh: spec.nameZh ?? "測試選民",
    nameEn: spec.nameEn ?? "Test Voter",
    districtCode: spec.districtCode ?? "WC",
    ...spec,
  });
  await approveAddress(account.accountId);
  return account;
}

async function ballotCount(pollId, accountId = null) {
  const [rows] = await db.query(
    accountId
      ? "SELECT COUNT(*) AS n FROM ballots WHERE election_id = ? AND account_id = ?"
      : "SELECT COUNT(*) AS n FROM ballots WHERE election_id = ?",
    accountId ? [pollId, accountId] : [pollId],
  );
  return Number(rows[0]?.n ?? 0);
}

/** 由 DB 取回這一票實際記了哪些選項。 */
async function chosenNames(pollId, accountId) {
  const [rows] = await db.query(
    `SELECT o.name_zh
       FROM ballot_choices c
       JOIN ballots b ON b.id = c.ballot_id
       JOIN poll_options o ON o.id = c.option_id
      WHERE b.election_id = ? AND b.account_id = ?
      ORDER BY o.seq`,
    [pollId, accountId],
  );
  return rows.map((row) => row.name_zh);
}

async function electionRow(pollId) {
  const [rows] = await db.query(
    "SELECT status, text_review, district_code, page_limit_minutes FROM elections WHERE id = ?",
    [pollId],
  );
  return rows[0] ?? null;
}

/** 軟斷言：同一條 case 內收集多個產品缺陷，最後一次回報，不因第一個缺陷停下來。 */
function softChecks() {
  const failures = [];
  return {
    async run(label, fn) {
      try {
        await fn();
      } catch (error) {
        failures.push(`【${label}】${error.message}`);
      }
    },
    finish() {
      if (failures.length > 0) {
        throw new Error(`${failures.length} 項不符合規格：\n${failures.join("\n")}`);
      }
    },
  };
}

/** 直接開一張人機通行證再進選票頁，避開每場都按一次人機驗證。 */
async function openBallot(session, pollId) {
  const ticket = await humanTicket(session, pollId);
  await session.goto(`/polls/${pollId}/vote?ticket=${encodeURIComponent(ticket)}`);
  await session.page.getByRole("button", { name: /確認投票/ }).waitFor({ timeout: 8000 });
  return ticket;
}

async function submitBallot(session) {
  await session.page.getByRole("button", { name: "確認投票" }).click();
  await session.page.getByRole("button", { name: "確認提交" }).click();
  await session.page.getByText("已提交").waitFor({ timeout: 8000 });
}

/** 香港身份證的後四位不包含括號內的校驗字符，與後端 readMyChoice 的比對方式一致。 */
function lastFour(hkid) {
  return hkid.replace(/\(.*\)\s*$/, "").replace(/\D/g, "").slice(-4);
}

/** 把投票頁的假時鐘逐秒撥過 60 秒；一次過撥只會觸發第一個計時器，倒數會停住。 */
async function expireByClock(page) {
  for (let tick = 0; tick < 61; tick += 1) {
    await page.clock.runFor(1000);
  }
  await page.waitForTimeout(200);
}

export const cases = [
  {
    id: "R30",
    group: "voting",
    title: "人機失敗、改選、重複人選、必須選滿＋空白、少選與已投不能再改",
    async run(t) {
      const soft = softChecks();
      const admin = t.s;
      await asAdmin(admin);

      const single = await createPoll(admin, {
        category: "legislative_council",
        titleZh: "R30 單選場",
        titleEn: "R30 single choice",
        votingOpensAt: iso(-5),
        votingClosesAt: iso(60),
        maxChoices: 1,
        mustFill: true,
        allowBlank: false,
        options: OPTIONS.slice(0, 2),
      });
      await openPoll(admin, single);

      const voter = await newVoter(t, { nameZh: "R30 選民", nameEn: "R30 Voter" });
      const page = voter.session.page;

      // ── 人機驗證：先讓 /pass 回 500，確認留在驗證頁；解除攔截後再按一次。 ──
      const failHuman = async (route) => {
        await route.fulfill({
          status: 500,
          contentType: "application/json",
          body: JSON.stringify({ code: "human_check_failed", messageZh: "人機驗證失敗。", messageEn: "Human check failed." }),
        });
      };
      await page.route("**/human-check/challenges/*/pass", failHuman);
      await voter.session.goto(`/polls/${single}/verify`);
      t.check("R30 進入人機驗證頁", (await voter.session.bodyText()).includes("我不是機械人"));
      await page.locator("input.captcha-box").check();
      await page.getByRole("button", { name: "繼續投票" }).waitFor({ timeout: 6000 });
      await page.getByRole("button", { name: "繼續投票" }).click();
      await page.getByText("驗證未能完成").waitFor({ timeout: 6000 });
      t.check(
        "R30 人機失敗應留在驗證頁",
        new URL(page.url()).pathname === `/polls/${single}/verify`,
        page.url(),
      );

      await page.unroute("**/human-check/challenges/*/pass");
      await page.getByRole("button", { name: "繼續投票" }).click();
      await page.waitForURL(`**/polls/${single}/vote?ticket=*`, { timeout: 8000 });
      // 換頁後 React 還未掛載，先等選票內容出現再讀畫面。
      await page.getByRole("button", { name: /選項甲/ }).waitFor({ timeout: 8000 });
      t.check("R30 人機通過後進入選票", (await voter.session.bodyText()).includes("選項甲"));

      // ── 確認前改選：單選場先選甲，返回修改後改選乙。 ──
      await page.getByRole("button", { name: /選項甲/ }).click();
      await page.getByRole("button", { name: "確認投票" }).click();
      await page.getByRole("button", { name: "返回修改" }).click();
      await page.getByRole("button", { name: /選項乙/ }).click();
      await submitBallot(voter.session);
      t.check("R30 送出的收據有編號", (await voter.session.bodyText()).includes("收據編號"));
      const picked = await chosenNames(single, voter.accountId);
      t.check("R30 改選後只記乙", picked.length === 1 && picked[0] === "選項乙", picked.join("、"));

      // ── 多選場：同一個人不能佔兩個名額。 ──
      const multi = await createPoll(admin, {
        category: "legislative_council",
        titleZh: "R30 多選場",
        titleEn: "R30 multi choice",
        votingOpensAt: iso(-5),
        votingClosesAt: iso(60),
        maxChoices: 2,
        mustFill: true,
        allowBlank: false,
        options: OPTIONS,
      });
      await openPoll(admin, multi);
      const multiPaper = (await ballotPaper(voter.session, multi)).body;
      const multiIds = multiPaper.options.map((option) => option.id);
      const duplicateTicket = await humanTicket(voter.session, multi);
      const duplicate = await castBallot(voter.session, multi, [multiIds[0], multiIds[0]], duplicateTicket);
      t.check(
        "R30 接口拒絕同一人佔兩個名額",
        duplicate.status === 400 && duplicate.body?.code === "ballot_duplicate_choice",
        `${duplicate.status} ${duplicate.body?.code}`,
      );

      // ── FR-19：通行證在選票校驗失敗後仍可重用，不必重做人機驗證。 ──
      const retryPoll = await createPoll(admin, {
        category: "legislative_council",
        titleZh: "R30 通行證重試",
        titleEn: "R30 ticket retry",
        votingOpensAt: iso(-5),
        votingClosesAt: iso(60),
        maxChoices: 2,
        mustFill: true,
        allowBlank: false,
        options: OPTIONS.slice(0, 2),
      });
      const retryVoter = await newVoter(t, { nameZh: "R30 重試者", nameEn: "R30 Retry" });
      await openPoll(admin, retryPoll);
      const retryPaper = (await ballotPaper(retryVoter.session, retryPoll)).body;
      const retryIds = retryPaper.options.map((option) => option.id);
      const retryTicket = await humanTicket(retryVoter.session, retryPoll);
      const tooFew = await castBallot(retryVoter.session, retryPoll, [retryIds[0]], retryTicket);
      t.check(
        "R30 未選滿被拒",
        tooFew.status === 400 && tooFew.body?.code === "ballot_wrong_count",
        `${tooFew.status} ${tooFew.body?.code}`,
      );
      const retried = await castBallot(retryVoter.session, retryPoll, retryIds, retryTicket);
      t.check(
        "R30 校驗失敗後同一通行證仍可投",
        retried.status === 201,
        `${retried.status} ${retried.body?.code}`,
      );

      await openBallot(voter.session, multi);
      await page.getByRole("button", { name: /選項甲/ }).click();
      await page.getByRole("button", { name: /選項甲/ }).click();
      const stillChosen = await page.getByRole("button", { name: /選項甲/ }).getAttribute("aria-pressed");
      t.check("R30 再按同一人會取消，不能重複佔名額", stillChosen === "false", stillChosen);
      t.check(
        "R30 未選滿兩人時不能提交",
        await page.getByRole("button", { name: "確認投票" }).isDisabled(),
      );


      // ── FR-68：必須選滿又允許空白的場，以及「放棄其餘未選」按鈕。 ──
      await soft.run("必須選滿且允許空白的場次", async () => {
        const created = await admin.api("POST", "/api/v1/admin/elections", {
          confirm: true,
          category: "legislative_council",
          titleZh: "R30 必須選滿且允許空白",
          titleEn: "R30 must fill and blank",
          descriptionZh: "測試 FR-68。",
          descriptionEn: "FR-68 fixture.",
          votingOpensAt: iso(-5),
          votingClosesAt: iso(60),
          maxChoices: 2,
          mustFill: true,
          allowBlank: true,
          randomOrder: false,
          pageLimitMinutes: 15,
          options: OPTIONS,
        });
        if (created.status !== 201) {
          throw new Error(
            `產品缺陷：FR-68 要求「必須選滿且允許空白」可同時設定，接口卻回 ${created.status} ${created.body?.code ?? ""}`,
          );
        }
      });

      // 用 db 繞過接口限制，確認畫面上有沒有「放棄其餘未選」可按。
      const forced = await createPoll(admin, {
        category: "legislative_council",
        titleZh: "R30 放棄其餘",
        titleEn: "R30 give up rest",
        votingOpensAt: iso(-5),
        votingClosesAt: iso(60),
        maxChoices: 2,
        mustFill: true,
        allowBlank: false,
        options: OPTIONS,
      });
      await db.query("UPDATE elections SET allow_blank = 1 WHERE id = ?", [forced]);
      await openPoll(admin, forced);
      await openBallot(voter.session, forced);
      await page.getByRole("button", { name: /選項甲/ }).click();
      await soft.run("放棄其餘未選的按鈕", async () => {
        const giveUp = page.getByRole("button", { name: /放棄其餘/ });
        if ((await giveUp.count()) === 0) {
          throw new Error(
            "產品缺陷：畫面只顯示「其餘未選的，提交時視為放棄。」文字，沒有 FR-68 要求的「放棄其餘未選」按鈕，未選滿時無法提交。",
          );
        }
      });
      t.check(
        "R30 未選滿又沒有放棄按鈕時不能提交",
        await page.getByRole("button", { name: "確認投票" }).isDisabled(),
      );

      // ── 空白票：允許空白且不要求選滿時，不選人也可以提交，記為空白。 ──
      const blank = await createPoll(admin, {
        category: "legislative_council",
        titleZh: "R30 空白票場",
        titleEn: "R30 blank ballot",
        votingOpensAt: iso(-5),
        votingClosesAt: iso(60),
        maxChoices: 2,
        mustFill: false,
        allowBlank: true,
        options: OPTIONS,
      });
      await openPoll(admin, blank);
      await openBallot(voter.session, blank);
      await page.getByRole("button", { name: "確認投票" }).click();
      t.check("R30 空白票要先說明", (await voter.session.bodyText()).includes("空白票"));
      await page.getByRole("button", { name: "確認提交" }).click();
      await page.getByText("已提交").waitFor({ timeout: 8000 });
      t.check("R30 空白票已記錄", (await chosenNames(blank, voter.accountId)).length === 0);

      // ── 少選不等於空白：只可少選的場，選一人即可交，票上只記一人。 ──
      const short = await createPoll(admin, {
        category: "legislative_council",
        titleZh: "R30 少選場",
        titleEn: "R30 partial ballot",
        votingOpensAt: iso(-5),
        votingClosesAt: iso(60),
        maxChoices: 2,
        mustFill: false,
        allowBlank: false,
        options: OPTIONS,
      });
      await openPoll(admin, short);
      await openBallot(voter.session, short);
      await page.getByRole("button", { name: /選項甲/ }).click();
      t.check(
        "R30 少選時可以提交",
        !(await page.getByRole("button", { name: "確認投票" }).isDisabled()),
      );
      await page.getByRole("button", { name: "確認投票" }).click();
      const giveUpOnShort = await page.getByRole("button", { name: /放棄其餘/ }).count();
      t.check("R30 少選場沒有「放棄其餘」按鈕", giveUpOnShort === 0, String(giveUpOnShort));
      await page.getByRole("button", { name: "確認提交" }).click();
      await page.getByText("已提交").waitFor({ timeout: 8000 });
      const shortPicked = await chosenNames(short, voter.accountId);
      t.check(
        "R30 少選只記已選一人，不記空白",
        shortPicked.length === 1 && shortPicked[0] === "選項甲",
        shortPicked.join("、"),
      );

      // ── 已投的場再打開：規格要求說明已投過，不能改選。 ──
      await soft.run("已投票再進投票頁", async () => {
        await voter.session.goto(`/polls/${single}/verify`);
        const text = await voter.session.bodyText();
        if (!text.includes("你已經投過這一場")) {
          throw new Error(
            "產品缺陷：已投票的帳戶再進 /polls/:id/verify 仍看到人機驗證，而不是「你已經投過這一場。」；" +
              "投票頁因沒有 ticket 被導回驗證頁，使用者可再走一次人機流程。",
          );
        }
      });

      soft.finish();
    },
  },

  {
    id: "R31",
    group: "voting",
    title: "投票頁逾時兩次與登入閒置逾時",
    async run(t) {
      const soft = softChecks();
      const admin = t.s;
      await asAdmin(admin);

      const poll = await createPoll(admin, {
        category: "legislative_council",
        titleZh: "R31 逾時場",
        titleEn: "R31 timeout poll",
        votingOpensAt: iso(-5),
        votingClosesAt: iso(120),
        maxChoices: 1,
        mustFill: true,
        allowBlank: false,
        options: OPTIONS.slice(0, 2),
      });
      // 接口下限是 5 分鐘；測試用 db 縮到 1 分鐘，再配合假時鐘撥快，不真的等。
      await db.query("UPDATE elections SET page_limit_minutes = 1 WHERE id = ?", [poll]);
      await openPoll(admin, poll);

      const voter = await newVoter(t, { nameZh: "R31 選民", nameEn: "R31 Voter" });
      const page = voter.session.page;
      await page.clock.install();

      // 第一次逾時：未提交的選擇不保留，這場可以再投一次。
      const firstTicket = await humanTicket(voter.session, poll);
      await voter.session.goto(`/polls/${poll}/vote?ticket=${encodeURIComponent(firstTicket)}`);
      await page.getByRole("button", { name: "確認投票" }).waitFor({ timeout: 8000 });
      t.check("R31 投票頁有倒數", (await voter.session.bodyText()).includes("投票頁剩"));
      await expireByClock(page);
      t.check("R31 第一次逾時顯示已超時", (await voter.session.bodyText()).includes("投票頁已經超時"));
      t.check("R31 逾時後選項不能再按", await page.locator(".ballot-row").first().isDisabled());
      t.check("R31 逾時後未留下選票", (await ballotCount(poll)) === 0);
      const [pageOpens] = await db.query(
        "SELECT opened_at FROM ballot_page_opens WHERE election_id = ? AND account_id = ?",
        [poll, voter.accountId],
      );
      t.check("R31 伺服器記錄了第一次打開時間", pageOpens.length === 1, JSON.stringify(pageOpens));
      const openedAt = pageOpens[0]?.opened_at;
      const reopen = await voter.session.api("POST", `/api/v1/polls/${poll}/page-open`, {}, 200);
      const [pageOpensAgain] = await db.query(
        "SELECT opened_at FROM ballot_page_opens WHERE election_id = ? AND account_id = ?",
        [poll, voter.accountId],
      );
      t.check(
        "R31 刷新不會重新計時",
        new Date(pageOpensAgain[0]?.opened_at).getTime() === new Date(openedAt).getTime() &&
          Number(reopen.body?.remainingSeconds) <= 60,
        `${openedAt} -> ${pageOpensAgain[0]?.opened_at} / ${JSON.stringify(reopen.body)}`,
      );

      // 再次進入，逾時前仍可投；這是「可以再投一次」。
      const secondTicket = await humanTicket(voter.session, poll);
      await voter.session.goto(`/polls/${poll}/vote?ticket=${encodeURIComponent(secondTicket)}`);
      await page.getByRole("button", { name: "確認投票" }).waitFor({ timeout: 8000 });
      t.check("R31 第一次逾時後仍可再進場", (await voter.session.bodyText()).includes("選項甲"));
      await expireByClock(page);
      t.check("R31 第二次逾時顯示已超時", (await voter.session.bodyText()).includes("投票頁已經超時"));

      // 第二次逾時後，規格要求這場不能再投；伺服器目前沒有記錄逾時次數。
      await soft.run("第二次逾時後不能再投", async () => {
        const thirdTicket = await humanTicket(voter.session, poll);
        await voter.session.goto(`/polls/${poll}/vote?ticket=${encodeURIComponent(thirdTicket)}`);
        let canVoteAgain = false;
        try {
          await page.getByRole("button", { name: "確認投票" }).waitFor({ timeout: 8000 });
          canVoteAgain = true;
        } catch {
          // 等不到按鈕，再確認畫面有沒有明確說這場不能再投。
        }
        if (canVoteAgain) {
          throw new Error(
            "產品缺陷：第二次逾時後仍可重新進入投票頁並看到「確認投票」；" +
              "伺服器沒有保存投票頁逾時次數，第二次逾時沒有把這場鎖住。",
          );
        }
        const blocked = await voter.session.bodyText();
        if (!/已經投過|不能再投|已鎖定/.test(blocked)) {
          throw new Error(`頁面既沒有選票，也沒有說明這場不能再投：${blocked.slice(0, 160)}`);
        }
      });

      // ── 登入閒置 15 分鐘：14 分鐘還在，滿 15 分鐘要重新登入。 ──
      const idle = await t.extraSession();
      const signed = await signIn(idle, voter.hkid, voter.password);
      t.check("R31 另一工作階段登入", signed.status === 200, `${signed.status}`);
      await idle.goto("/profile");
      t.check("R31 登入後看到個人資料", (await idle.bodyText()).includes("個人資料"));

      const setLastSeen = async (value) => {
        const [rows] = await db.query("SELECT session_id, data FROM sessions");
        for (const row of rows) {
          let data;
          try {
            data = JSON.parse(row.data);
          } catch {
            continue;
          }
          if (String(data.accountId ?? "") !== String(voter.accountId)) continue;
          data.lastSeenAt = value;
          await db.query("UPDATE sessions SET data = ? WHERE session_id = ?", [JSON.stringify(data), row.session_id]);
        }
      };

      await setLastSeen(Date.now() - 14 * 60_000);
      await idle.goto("/ballots");
      t.check(
        "R31 閒置 14 分鐘仍在登入狀態",
        new URL(idle.page.url()).pathname !== "/sign-in",
        idle.page.url(),
      );

      await setLastSeen(Date.now() - 16 * 60_000);
      await idle.goto("/profile");
      await idle.page.waitForTimeout(500);
      const path = new URL(idle.page.url()).pathname;
      const text = await idle.bodyText();
      t.check(
        "R31 閒置滿 15 分鐘要重新登入",
        path === "/sign-in",
        `${path} ${text.slice(0, 80)}`,
      );

      soft.finish();
    },
  },

  {
    id: "R33",
    group: "voting",
    title: "查閲自己的選擇、後四位連錯三次鎖五分鐘、管理員看不到",
    async run(t) {
      const admin = t.s;
      await asAdmin(admin);

      const poll = await createPoll(admin, {
        category: "legislative_council",
        titleZh: "R33 查閲場",
        titleEn: "R33 my choice",
        votingOpensAt: iso(-5),
        votingClosesAt: iso(60),
        maxChoices: 1,
        mustFill: true,
        allowBlank: false,
        options: OPTIONS.slice(0, 2),
      });
      await openPoll(admin, poll);

      const voterA = await newVoter(t, { nameZh: "R33 選民甲", nameEn: "R33 Voter A" });

      const voterB = await newVoter(t, { nameZh: "R33 選民乙", nameEn: "R33 Voter B" });
      const paper = (await ballotPaper(voterA.session, poll)).body;
      const [optionA, optionB] = paper.options.map((option) => option.id);
      const ticketA = await humanTicket(voterA.session, poll);
      const castA = await castBallot(voterA.session, poll, [optionA], ticketA);
      t.check("R33 甲投票成功", castA.status === 201, `${castA.status}`);
      const ticketB = await humanTicket(voterB.session, poll);
      const castB = await castBallot(voterB.session, poll, [optionB], ticketB);
      t.check("R33 乙投票成功", castB.status === 201, `${castB.status}`);

      const last4 = lastFour(voterA.hkid);
      const wrong = last4 === "0000" ? "1111" : "0000";
      const page = voterA.session.page;

      await voterA.session.goto(`/polls/${poll}/my-choice`);
      await page.fill("#last4", last4);
      await page.getByRole("button", { name: "查看" }).click();
      await page.getByText("提交時間").waitFor({ timeout: 8000 });
      const own = await voterA.session.bodyText();
      t.check("R33 看到自己選的甲", own.includes("選項甲"), own.slice(0, 160));
      t.check("R33 看不到別人選的乙", !own.includes("選項乙"), own.slice(0, 160));

      // 成功後表單會收起；重新開一次，再連錯三次。
      await voterA.session.goto(`/polls/${poll}/my-choice`);
      // 連錯三次：前兩次只提示不正確，第三次鎖 5 分鐘。
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        await page.fill("#last4", wrong);
        await page.getByRole("button", { name: "查看" }).click();
        await page.getByText("後四位不正確").waitFor({ timeout: 6000 });
      }
      await page.fill("#last4", wrong);
      await page.getByRole("button", { name: "查看" }).click();
      await page.getByText("停用 5 分鐘").waitFor({ timeout: 6000 });
      t.check("R33 第三次錯誤鎖定", (await voterA.session.bodyText()).includes("停用 5 分鐘"));

      // 鎖定期內填對也不能看。
      await page.fill("#last4", last4);
      await page.getByRole("button", { name: "查看" }).click();
      await page.getByText("停用至").waitFor({ timeout: 6000 });
      t.check("R33 鎖定期內正確後四位也不能看", (await voterA.session.bodyText()).includes("停用至"));

      // 縮短鎖定期：把 locked_until 撥到過去，再填對一次。
      await db.query(
        "UPDATE choice_attempts SET locked_until = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE) WHERE account_id = ? AND election_id = ?",
        [voterA.accountId, poll],
      );
      await page.fill("#last4", last4);
      await page.getByRole("button", { name: "查看" }).click();
      await page.getByText("提交時間").waitFor({ timeout: 8000 });
      t.check("R33 鎖定期過後填對可查看", (await voterA.session.bodyText()).includes("選項甲"));
      const [attemptRows] = await db.query(
        "SELECT COUNT(*) AS n FROM choice_attempts WHERE account_id = ? AND election_id = ?",
        [voterA.accountId, poll],
      );
      t.check("R33 成功後錯誤次數清零", Number(attemptRows[0]?.n ?? 0) === 0);

      // 管理員打開這個用戶，不能看到他的選擇。
      const adminPage = (await t.extraSession());
      await asAdmin(adminPage);
      await adminPage.goto(`/admin/users/${voterA.accountId}`);
      const adminText = await adminPage.bodyText();
      t.check("R33 管理員打開用戶頁", adminText.includes("R33 選民甲"), adminText.slice(0, 120));
      t.check(
        "R33 管理員看不到選項名",
        !adminText.includes("選項甲") && !adminText.includes("選項乙"),
        adminText.slice(0, 300),
      );
      t.check("R33 管理員看不到收據", !adminText.includes("收據"), adminText.slice(0, 300));
    },
  },

  {
    id: "R34",
    group: "voting",
    title: "不夠資格的原因只向本人說明",
    async run(t) {
      const admin = t.s;
      await asAdmin(admin);

      // 立法會地方選區場限灣仔；接口建場後用 db 補上 district_code（管理員表單目前不設這欄）。
      const poll = await createPoll(admin, {
        category: "legislative_council",
        titleZh: "R34 地區場",
        titleEn: "R34 district poll",
        votingOpensAt: iso(-5),
        votingClosesAt: iso(60),
        maxChoices: 1,
        mustFill: true,
        allowBlank: false,
        options: OPTIONS.slice(0, 2),
      });
      await db.query("UPDATE elections SET district_code = 'WC' WHERE id = ?", [poll]);
      await openPoll(admin, poll);

      const outsider = await newVoter(t, {
        nameZh: "R34 東區選民",
        nameEn: "R34 Eastern Voter",
        districtCode: "E",
      });
      const ticket = await humanTicket(outsider.session, poll);
      await outsider.session.goto(`/polls/${poll}/vote?ticket=${encodeURIComponent(ticket)}`);
      // 投票頁載入時沒有預先擋不合資格的人，要按下提交才由接口說明原因。
      await outsider.session.page.getByRole("button", { name: /選項甲/ }).click();
      await outsider.session.page.getByRole("button", { name: "確認投票" }).click();
      await outsider.session.page.getByRole("button", { name: "確認提交" }).click();
      await outsider.session.page.getByText("只限所屬地區").waitFor({ timeout: 8000 });
      const outsiderText = await outsider.session.bodyText();
      t.check(
        "R34 本人看到不符合的地區",
        outsiderText.includes("這一場只限所屬地區的選民投票。"),
        outsiderText.slice(0, 200),
      );
      t.check("R34 沒有把選票給不合資格的人", !outsiderText.includes("已提交"), outsiderText.slice(0, 200));

      // 換一個合資格帳戶開同一場：看不到那句原因，正常拿到選票。
      const insider = await newVoter(t, {
        nameZh: "R34 灣仔選民",
        nameEn: "R34 Wan Chai Voter",
        districtCode: "WC",
      });
      const insiderTicket = await humanTicket(insider.session, poll);
      await insider.session.goto(`/polls/${poll}/vote?ticket=${encodeURIComponent(insiderTicket)}`);
      await insider.session.page.getByRole("button", { name: /選項甲/ }).waitFor({ timeout: 8000 });
      const insiderText = await insider.session.bodyText();
      t.check("R34 其他帳戶看不到原因", !insiderText.includes("只限所屬地區"), insiderText.slice(0, 200));
      t.check("R34 合資格帳戶看到選票", insiderText.includes("選項甲") && insiderText.includes("確認投票"));
    },
  },

  {
    id: "R35",
    group: "voting",
    title: "發布者與管理員改期、取消、提前開始、改標題",
    async run(t) {
      const soft = softChecks();
      const admin = t.s;
      await asAdmin(admin);

      // 發布者：灣仔區議員，建一場對外的微投票。
      const publisher = await newVoter(t, {
        nameZh: "R35 發布者",
        nameEn: "R35 Publisher",
      });
      // harness 的 setRole 把欄位包在 group 之下，與路由的扁平 groupBody 不符；這裡直接照接口格式送。
      const role = await admin.api("POST", `/api/v1/admin/users/${publisher.accountId}/group`, {
        confirm: true,
        role: "district_councilor",
        level: null,
        titleZh: null,
        titleEn: null,
        districtCode: "WC",
        expiresAt: "2027-12-31",
      });
      t.check("R35 賦予區議員發布者角色", role.status === 200, `${role.status} ${JSON.stringify(role.body)}`);

      const created = await publisher.session.api(
        "POST",
        "/api/v1/publisher/polls",
        {
          confirm: true,
          titleZh: "R35 發布者微投票",
          titleEn: "R35 publisher micro poll",
          descriptionZh: "測試發布者改動。",
          descriptionEn: "Publisher change fixture.",
          votingOpensAt: iso(-5),
          votingClosesAt: iso(60),
          districtCode: null,
          maxChoices: 1,
          mustFill: true,
          allowBlank: false,
          randomOrder: false,
          pageLimitMinutes: 15,
          options: OPTIONS.slice(0, 2).map((option) => ({ id: null, ...option })),
        },
        201,
      );
      const poll = String(created.body.id);
      const approved = await admin.api(
        "POST",
        `/api/v1/reviews/poll_text/${poll}`,
        { confirm: true, action: "approved", reasons: [], note: "" },
        200,
      );
      t.check("R35 審核通過微投票文字", approved.status === 200, `${approved.status}`);
      // 審核通過已把 draft 推到 not_started，這裡只再推到 voting；重設 not_started 會被狀態機拒絕。
      const opened = await setPollStatus(admin, poll, "voting");
      t.check("R35 微投票進入投票中", opened.status === 200, `${opened.status}`);

      // 發布者畫面應該有改期、取消、結束、提前開始等操作；目前一個都沒有。
      await publisher.session.goto("/publish");
      t.check("R35 發布者看到自己的微投票", (await publisher.session.bodyText()).includes("R35 發布者微投票"));
      await soft.run("發布者改動自己的微投票", async () => {
        const actions = await publisher.session.page
          .getByRole("button", { name: /改期|改截止|提前|結束|取消/ })
          .count();
        const apiProbe = await publisher.session.api("PUT", `/api/v1/publisher/polls/${poll}`, {
          confirm: true,
          votingOpensAt: iso(60),
        });
        if (actions === 0) {
          throw new Error(
            `產品缺陷：發布者頁面沒有改期、提前截止、結束或取消的按鈕；PUT /api/v1/publisher/polls/:id 回 ${apiProbe.status}，` +
              "R35 的發布者段落（改開始時間、截止後改回、已結束/已確認/已取消改期、提前結束、取消未確認場、對別場或法定選舉的拒絕）沒有實作。",
          );
        }
      });

      // 管理員提前開始一場開始時間未到的場：接口與畫面都不應擋。
      const early = await createPoll(admin, {
        category: "legislative_council",
        titleZh: "R35 未到開始時間",
        titleEn: "R35 early start",
        votingOpensAt: iso(60),
        votingClosesAt: iso(120),
        maxChoices: 1,
        mustFill: true,
        allowBlank: false,
        options: OPTIONS.slice(0, 2),
      });
      const notStarted = await setPollStatus(admin, early, "not_started");
      t.check("R35 場次推到未開始", notStarted.status === 200, `${notStarted.status}`);
      await admin.goto(`/admin/elections/${early}`);
      await admin.page.getByRole("button", { name: "開始投票" }).click();
      await admin.page.getByRole("button", { name: "確認" }).click();
      await waitFor(async () => (await electionRow(early))?.status === "voting", { timeout: 8000 });
      t.check("R35 管理員可提前開始", (await electionRow(early))?.status === "voting");
      t.check("R35 畫面顯示投票中", (await admin.bodyText()).includes("投票中"));

      // 管理員改別人已對外的標題：不進審核隊列，留下操作記錄。
      const beforeReview = await admin.api("GET", "/api/v1/reviews/summary", undefined, 200);
      const beforePending = Number(beforeReview.body?.counts?.poll_text ?? 0);
      await admin.goto(`/admin/elections/${poll}`);
      await admin.page.waitForFunction(() => {
        const input = document.querySelector("#title-zh");
        return input instanceof HTMLInputElement && input.value.length > 0;
      });
      await admin.page.fill("#title-zh", "R35 發布者微投票（管理員改題）");
      await admin.page.getByRole("button", { name: "儲存" }).click();
      await admin.page.getByRole("button", { name: "確認" }).click();
      // 等資料庫真的寫入，不倚賴會自動消失的提示文字。
      await waitFor(async () => {
        const current = await readPoll(admin, poll);
        return current.body?.titleZh?.includes("管理員改題");
      }, { timeout: 8000 });
      const updated = (await readPoll(admin, poll)).body;
      t.check("R35 標題已改", updated.titleZh.includes("管理員改題"), updated.titleZh);
      const afterEdit = await electionRow(poll);
      t.check("R35 已對外標題不進審核隊列", afterEdit?.text_review === "approved", afterEdit?.text_review);

      const summary = await admin.api("GET", "/api/v1/reviews/summary", undefined, 200);
      t.check(
        "R35 審核摘要沒有新增待審",
        Number(summary.body?.counts?.poll_text ?? 0) === beforePending,
        `${beforePending} -> ${JSON.stringify(summary.body)}`,
      );
      const [logs] = await db.query(
        "SELECT action, detail_zh FROM operation_logs WHERE target_kind = 'election' AND target_id = ? ORDER BY id DESC LIMIT 5",
        [poll],
      );
      t.check(
        "R35 修改留下 operation_logs（action=election.updated）",
        logs.some((row) => row.action === "election.updated" && String(row.detail_zh).includes("管理員改題")),
        JSON.stringify(logs),
      );

      // 管理員取消別人的微投票：票保留、場還在、不賦予類別。
      const voter = await newVoter(t, { nameZh: "R35 投票者", nameEn: "R35 Voter" });
      const paper = (await ballotPaper(voter.session, poll)).body;
      const voteTicket = await humanTicket(voter.session, poll);
      const cast = await castBallot(voter.session, poll, [paper.options[0].id], voteTicket);
      t.check("R35 取消前有一張票", cast.status === 201, `${cast.status}`);
      const beforeBallots = await ballotCount(poll);
      const [beforeRoles] = await db.query("SELECT COUNT(*) AS n FROM account_roles WHERE account_id = ?", [
        publisher.accountId,
      ]);

      await admin.goto(`/admin/elections/${poll}`);
      await admin.page.getByRole("button", { name: "取消這一場" }).click();
      await admin.page.getByRole("button", { name: "確認" }).click();
      // 確認彈窗本身也印著「已取消」，不能拿它當完成訊號；等資料庫真的轉狀態。
      await waitFor(async () => (await electionRow(poll))?.status === "cancelled", { timeout: 8000 });
      const afterCancel = await electionRow(poll);
      t.check("R35 場次已取消", afterCancel?.status === "cancelled", afterCancel?.status);
      t.check("R35 取消後票還在", (await ballotCount(poll)) === beforeBallots && beforeBallots === 1);
      t.check("R35 取消後場還在", afterCancel !== null);
      const [assignments] = await db.query("SELECT COUNT(*) AS n FROM election_assignments WHERE election_id = ?", [poll]);
      t.check("R35 取消不賦予類別", Number(assignments[0]?.n ?? 0) === 0);
      const [afterRoles] = await db.query("SELECT COUNT(*) AS n FROM account_roles WHERE account_id = ?", [
        publisher.accountId,
      ]);
      t.check("R35 取消不改發布者角色", Number(afterRoles[0]?.n ?? 0) === Number(beforeRoles[0]?.n ?? 0));

      soft.finish();
    },
  },
];

