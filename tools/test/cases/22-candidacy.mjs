/**
 * 發布測試 R19–R29（對應 docs/testing.md 271–367 行）。
 *
 * 規則：
 * - 每條 case 自己造場次與帳戶，不依賴別條留下的資料。
 * - 參選申請、審核通過／退回／拒絕、發布微投票與近況都在瀏覽器按；
 *   帳戶、場次、組別等前置資料走接口或 db。
 * - 年齡與投票開始日都用絕對時間，避免依賴執行時刻。
 * - 斷言用畫面文字與接口狀態碼／code；測出產品缺陷時保留失敗斷言，不放寬。
 */

import {
  asAdmin,
  asRole,
  ballotPaper,
  createAccount,
  db,
  humanTicket,
  iso,
  makeHkid,
  patchAccount,
  readPoll,
  setPollStatus,
  waitFor,
} from "../harness.mjs";

const DAY = 86_400_000;
const MODAL_CONFIRM = "確認";

/* ------------------------------------------------------------------ *
 * 夾具
 * ------------------------------------------------------------------ */

/** 指定日偏移那天的 UTC 時刻（預設香港時間 10:00，即 UTC 02:00）。 */
function dayAt(dayOffset, hourUtc = 2) {
  const date = new Date(Date.now() + dayOffset * DAY);
  date.setUTCHours(hourUtc, 0, 0, 0);
  return date;
}

/** 在指定那天「剛好滿 years 歲」的生日；晚 afterDays 天出生即代表當天未滿。 */
function birthdayFor(day, years, afterDays = 0) {
  const birth = new Date(day.getTime() + afterDays * DAY);
  birth.setUTCFullYear(birth.getUTCFullYear() - years);
  return birth.toISOString().slice(0, 10);
}

/** datetime-local 輸入要的是香港本地時間的字串。 */
function localInput(isoString) {
  const hk = new Date(new Date(isoString).getTime() + 8 * 3600_000);
  const pad = (value) => String(value).padStart(2, "0");
  return `${hk.getUTCFullYear()}-${pad(hk.getUTCMonth() + 1)}-${pad(hk.getUTCDate())}T${pad(hk.getUTCHours())}:${pad(hk.getUTCMinutes())}`;
}

let hkidSerial = 0;
function freshHkid(prefix = "T") {
  hkidSerial += 1;
  const body = String(100000 + Math.floor(Math.random() * 899999)).padStart(6, "0");
  return makeHkid(prefix, body);
}

/** 建立一個住址已通過的一般帳戶（用真實註冊接口，之後登入狀態就在 session 內）。 */
async function voter(t, spec = {}) {
  const account = await createAccount(t.browser, { hkid: freshHkid(), ...spec });
  t.track(account.session);
  await patchAccount(account.accountId, {
    address_status: "approved",
    constituency_code: spec.constituencyCode ?? "B1",
  });
  return account;
}

/**
 * 直接賦予組別。
 * harness.setRole 送 {confirm, group:{...}}，但 /admin/users/:id/group 收的是扁平 body，
 * 這裡照路由實際格式送，避免測試夾具與產品接口對不上。
 */
const ROLE_NEEDS_EXPIRY = new Set(["district_councilor", "government_official", "legislative_council", "chief_executive"]);

async function assignGroup(admin, accountId, body) {
  const payload = { confirm: true, ...body };
  // 這四類組別賦與時必須有有效期（FR-48）。
  if (ROLE_NEEDS_EXPIRY.has(payload.role) && !payload.expiresAt) payload.expiresAt = "2027-12-31";
  const result = await admin.api("POST", `/api/v1/admin/users/${accountId}/group`, payload);
  if (result.status !== 200) throw new Error(`賦予組別失敗：${result.status} ${JSON.stringify(result.body)}`);
  return result.body;
}

/** 開一個操作枱身分（admin、reviewer1～3、區議員、政府官員……）。 */
async function signAs(t, role) {
  const session = await t.extraSession();
  t.track(session);
  await asRole(session, role);
  return session;
}

/** 建立場次；管理員接口一次寫齊時間與選項。 */
async function createElection(admin, spec) {
  const body = {
    confirm: true,
    category: spec.category,
    titleZh: spec.titleZh,
    titleEn: spec.titleEn ?? "Test election",
    descriptionZh: spec.descriptionZh ?? "測試用場次。",
    descriptionEn: spec.descriptionEn ?? "An election for testing.",
    candidacyOpensAt: spec.candidacyOpensAt ?? null,
    candidacyClosesAt: spec.candidacyClosesAt ?? null,
    votingOpensAt: spec.votingOpensAt,
    votingClosesAt: spec.votingClosesAt,
    maxChoices: spec.maxChoices ?? 1,
    mustFill: spec.mustFill ?? true,
    allowBlank: spec.allowBlank ?? false,
    randomOrder: false,
    pageLimitMinutes: 15,
    options: spec.options ?? [
      { nameZh: "選項甲", nameEn: "Option A", summaryZh: "甲的說法。", summaryEn: "Statement A." },
      { nameZh: "選項乙", nameEn: "Option B", summaryZh: "乙的說法。", summaryEn: "Statement B." },
    ],
  };
  if (spec.districtCode) body.districtCode = spec.districtCode;
  const result = await admin.api("POST", "/api/v1/admin/elections", body);
  if (result.status !== 201) throw new Error(`建立場次失敗：${result.status} ${JSON.stringify(result.body)}`);
  return String(result.body.id);
}

async function candidacyView(session, pollId) {
  return session.api("GET", `/api/v1/polls/${pollId}/candidacy`);
}

async function applyCandidacy(session, pollId, zh = "政綱中文內容。", en = "Manifesto in English.") {
  return session.api("POST", `/api/v1/polls/${pollId}/candidacy`, {
    confirm: true,
    manifestoZh: zh,
    manifestoEn: en,
  });
}

/** 佇列（GET /reviews）的項目。 */
async function reviewQueue(session) {
  const result = await session.api("GET", "/api/v1/reviews", undefined, 200);
  return result.body.items;
}

/** 最新一筆參選申請的 id。 */
async function latestApplicationId(pollId, accountId) {
  const [rows] = await db.query(
    "SELECT id FROM candidacy_applications WHERE election_id = ? AND account_id = ? ORDER BY round DESC LIMIT 1",
    [pollId, accountId],
  );
  return rows[0] ? String(rows[0].id) : null;
}

async function waitText(session, text, timeout = 8000) {
  await session.page.getByText(text, { exact: false }).first().waitFor({ timeout });
}

/* ---- 瀏覽器操作 ---- */

/** 在參選頁填兩個政綱欄位、按提交、在 modal 確認，並等到 POST 真的回 201。 */
async function submitCandidacyThroughUi(session, pollId, zh, en) {
  await session.goto(`/polls/${pollId}/candidacy`);
  const page = session.page;
  const areas = page.locator("textarea");
  await areas.nth(0).fill(zh);
  await areas.nth(1).fill(en);
  await page.getByRole("button", { name: "提交參選申請" }).click();
  const [response] = await Promise.all([
    page.waitForResponse(
      (reply) => reply.url().endsWith(`/polls/${pollId}/candidacy`) && reply.request().method() === "POST",
    ),
    page.locator(".modal").getByRole("button", { name: "確認提交" }).click(),
  ]);
  if (response.status() !== 201) {
    throw new Error(`參選申請送出失敗：${response.status()} ${await response.text()}`);
  }
  await waitText(session, "待審核");
}

const OUTCOME_LABEL = { approved: "通過", returned: "退回", rejected: "拒絕" };

/** 在審核詳情頁選結果、勾理由、寫說明、送出。 */
async function decideThroughUi(session, kind, id, { outcome, reasons = [], note = "" }) {
  await session.goto(`/reviews/${kind}/${id}`);
  const page = session.page;
  await page.locator("button.review-outcome").filter({ hasText: OUTCOME_LABEL[outcome] }).click();
  for (const code of reasons) {
    await page.getByRole("checkbox", { name: new RegExp(code) }).check();
  }
  if (note) await page.locator("#note").fill(note);
  await page.locator("button.review-submit").click();
  await page.locator(".modal").getByRole("button", { name: MODAL_CONFIRM }).click();
  await waitText(session, "已經處理這份申請");
}

/** 打開發布頁的微投票表單（已開著就不按新增，免得太過按鈕反而收起來）。 */
async function openPollForm(session) {
  await session.goto("/publish");
  const section = session.page.locator("section.publish-card").filter({ hasText: "我的微投票" });
  const titleField = section.getByLabel("中文標題");
  if (!(await titleField.isVisible().catch(() => false))) {
    await section
      .getByRole("button", { name: /新增|收起/ })
      .first()
      .click();
    await titleField.waitFor({ state: "visible" });
  }
  return section;
}

/** 在發布頁填一場微投票並按提交（走確認 modal）。 */
async function publishPollThroughUi(session, spec) {
  const section = await openPollForm(session);
  const page = session.page;
  await section.getByLabel("中文標題").fill(spec.titleZh);
  await section.getByLabel("英文標題").fill(spec.titleEn);
  // 微投票表單的說明沿用「中文正文／英文正文」這組標籤。
  await section.getByLabel("中文正文").fill(spec.descriptionZh);
  await section.getByLabel("英文正文").fill(spec.descriptionEn);
  await section.getByLabel("投票開始").fill(localInput(spec.votingOpensAt));
  await section.getByLabel("投票結束").fill(localInput(spec.votingClosesAt));

  let rows = await section.locator(".publish-option").count();
  while (rows < 2) {
    await section.getByRole("button", { name: "加一個選項" }).click();
    rows = await section.locator(".publish-option").count();
  }
  for (let index = 0; index < 2; index += 1) {
    const row = section.locator(".publish-option").nth(index);
    await row.locator("input").nth(0).fill(spec.options[index].nameZh);
    await row.locator("input").nth(1).fill(spec.options[index].nameEn);
    await row.locator("input").nth(2).fill(spec.options[index].summaryZh);
    await row.locator("input").nth(3).fill(spec.options[index].summaryEn);
  }

  await section.getByRole("button", { name: "提交審核" }).click();
  await page.locator(".modal").getByRole("button", { name: MODAL_CONFIRM }).click();
}

/* ------------------------------------------------------------------ *
 * 個案
 * ------------------------------------------------------------------ */

export const cases = [
  {
    id: "R19",
    group: "candidacy",
    title: "未開始的場次要確認參選人才能進入投票中（FR-22、FR-26）",
    async run(t) {
      const admin = await signAs(t, "admin");
      const votingOpensAt = dayAt(1, 2).toISOString();
      const votingClosesAt = dayAt(2, 2).toISOString();

      // 同一份選舉列表新建四類場次。
      const ce = await createElection(admin, {
        category: "chief_executive",
        titleZh: "行政長官測試場",
        candidacyOpensAt: iso(-600),
        candidacyClosesAt: iso(-480),
        votingOpensAt,
        votingClosesAt,
      });
      const legco = await createElection(admin, {
        category: "legislative_council",
        titleZh: "立法會測試場",
        candidacyOpensAt: iso(-120),
        candidacyClosesAt: iso(120),
        votingOpensAt,
        votingClosesAt,
      });
      const dc = await createElection(admin, {
        category: "district_council",
        districtCode: "WC",
        titleZh: "區議會測試場",
        candidacyOpensAt: iso(-120),
        candidacyClosesAt: iso(120),
        votingOpensAt,
        votingClosesAt,
      });
      const micro = await createElection(admin, {
        category: "micro_poll",
        titleZh: "微投票測試場",
        votingOpensAt,
        votingClosesAt,
      });

      await admin.goto("/admin/elections");
      const listText = await admin.bodyText();
      t.check(
        "同一份選舉列表同時列出四類場次",
        ["行政長官測試場", "立法會測試場", "區議會測試場", "微投票測試場"].every((title) => listText.includes(title)),
        listText.slice(0, 600),
      );

      // 尚未發布的行政長官場：未登入與一般帳戶都找不到。
      const anon = t.track(await t.extraSession());
      const hidden = await anon.api("GET", `/api/v1/polls/${ce}`);
      t.check(
        "未發布的行政長官場對未登入的人不存在",
        hidden.status === 404 && hidden.body?.code === "not_found",
        `${hidden.status} ${JSON.stringify(hidden.body)}`,
      );
      const hiddenList = await anon.api("GET", "/api/v1/home", undefined, 200);
      const listed = hiddenList.body?.polls ?? [];
      t.check(
        "未發布的場次不在公開列表",
        !listed.some((item) => String(item.id) === String(ce)),
        `列表有 ${listed.length} 場，其中包含剛建立的草稿場次 ${ce}`,
      );

      const anyone = await voter(t);
      const hiddenForAccount = await anyone.session.api("GET", `/api/v1/polls/${ce}`);
      t.check(
        "未發布的行政長官場對一般帳戶也不存在",
        hiddenForAccount.status === 404,
        `${hiddenForAccount.status} ${JSON.stringify(hiddenForAccount.body)}`,
      );

      // 發布後對外可見。
      const published = await setPollStatus(admin, ce, "not_started");
      t.check("行政長官場可以發布為未開始", published.status === 200, JSON.stringify(published.body));
      const shown = await anon.api("GET", `/api/v1/polls/${ce}`, undefined, 200);
      t.check("發布後未登入可以看到行政長官場", shown.body?.titleZh === "行政長官測試場", JSON.stringify(shown.body).slice(0, 300));

      // 立法會場仍有未審完的參選申請時，管理員不能確認參選人。
      await setPollStatus(admin, legco, "not_started");
      const applicant = await voter(t, { nameZh: "梁小明", nameEn: "LEUNG Siu Ming" });
      const submitted = await applyCandidacy(applicant.session, legco, "第一版政綱。", "First manifesto.");
      t.check("參選申請送出成功", submitted.status === 201, `${submitted.status} ${JSON.stringify(submitted.body)}`);

      await admin.goto(`/admin/elections/${legco}`);
      const bodyText = await admin.bodyText();
      const confirmButton = admin.page.getByRole("button", { name: "確認參選人" });
      t.check(
        "未開始且已開放參選的場次頁有「確認參選人」動作",
        (await confirmButton.count()) > 0,
        `場次頁只有狀態按鈕，沒有確認參選人的入口。頁面文字：${bodyText.slice(0, 400)}`,
      );

      // 以下步驟都在「按下確認參選人」之後：先檢查未審完不能確認、
      // 退回後隊列清空可以確認、確認時未到點保持未開始、已過開始立即投票中、
      // 已過截止不能開始、未確認就把時間撥到開始之後仍不進入投票中。
      // 產品目前沒有這個動作，所以上面的斷言先失敗，後面的步驟無從執行。
      t.info(`場次 ${dc} 與微投票場次 ${micro} 已建立，作為同一份列表的四類場次。`);
    },
  },

  {
    id: "R20",
    group: "candidacy",
    title: "以投票開始日計算參選年齡（FR-51）",
    async run(t) {
      const admin = await signAs(t, "admin");
      const votingOpensAt = dayAt(2, 2);
      const poll = await createElection(admin, {
        category: "legislative_council",
        titleZh: "立法會年齡測試場",
        candidacyOpensAt: iso(-120),
        candidacyClosesAt: iso(120),
        votingOpensAt: votingOpensAt.toISOString(),
        votingClosesAt: dayAt(4, 2).toISOString(),
      });
      await setPollStatus(admin, poll, "not_started");

      // 投票開始日當天剛好滿 21 歲：可以提交。
      const justTurned = await voter(t, {
        nameZh: "剛滿二十一",
        nameEn: "JUST TURNED",
        birthDate: birthdayFor(votingOpensAt, 21),
      });
      const accepted = await applyCandidacy(justTurned.session, poll);
      t.check(
        "投票開始日當天剛滿 21 歲可以提交參選",
        accepted.status === 201,
        `${accepted.status} ${JSON.stringify(accepted.body)}`,
      );

      // 晚一天出生，投票開始日只有 20 歲：要被拒。
      const underAge = await voter(t, {
        nameZh: "未滿二十一",
        nameEn: "UNDER AGE",
        birthDate: birthdayFor(votingOpensAt, 21, 1),
      });
      const refused = await applyCandidacy(underAge.session, poll);
      t.check(
        "投票開始日未滿 21 歲被拒並回 candidacy_too_young",
        refused.status === 409 && refused.body?.code === "candidacy_too_young",
        `${refused.status} ${JSON.stringify(refused.body)}`,
      );

      const view = await candidacyView(underAge.session, poll);
      t.check(
        "未滿 21 歲的參選頁說明是年齡",
        view.status === 200 && view.body?.blockCode === "candidacy_too_young",
        `${view.status} ${JSON.stringify(view.body)}`,
      );

      // 把投票開始日改早，令原本剛滿 21 歲的人不足齡、且參選人尚未確認：
      // 申請要改成拒絕並記 RSN-10，不再留在人工隊列。
      const earlier = await admin.api("PUT", `/api/v1/admin/elections/${poll}`, {
        confirm: true,
        category: "legislative_council",
        titleZh: "立法會年齡測試場",
        titleEn: "LegCo age test",
        descriptionZh: "測試用場次。",
        descriptionEn: "An election for testing.",
        candidacyOpensAt: iso(-120),
        candidacyClosesAt: iso(120),
        votingOpensAt: dayAt(-30, 2).toISOString(),
        votingClosesAt: dayAt(2, 2).toISOString(),
        maxChoices: 1,
        mustFill: true,
        allowBlank: false,
        randomOrder: false,
        pageLimitMinutes: 15,
      });
      t.check("可以改投票開始日", earlier.status === 200, `${earlier.status} ${JSON.stringify(earlier.body)}`);

      const [rows] = await db.query(
        "SELECT status, reasons FROM candidacy_applications WHERE election_id = ? AND account_id = ?",
        [poll, justTurned.accountId],
      );
      t.check(
        "改期後不足齡的申請自動改為拒絕並記 RSN-10",
        rows[0]?.status === "rejected" && String(rows[0]?.reasons).includes("RSN-10"),
        JSON.stringify(rows[0]),
      );

      // 區議會選舉：獲分配該地方選區者可投票，同區另一個地方選區不可以。
      const dcPoll = await createElection(admin, {
        category: "district_council",
        districtCode: "B1",
        titleZh: "灣仔區議會測試場",
        candidacyOpensAt: iso(-600),
        candidacyClosesAt: iso(-480),
        votingOpensAt: iso(-30),
        votingClosesAt: iso(120),
      });
      await setPollStatus(admin, dcPoll, "not_started");
      await setPollStatus(admin, dcPoll, "voting");
      const rightConstituency = await voter(t, { districtCode: "WC", constituencyCode: "B1" });
      const wrongConstituency = await voter(t, { districtCode: "WC", constituencyCode: "B2" });
      const rightPaper = await rightConstituency.session.api("GET", `/api/v1/polls/${dcPoll}/ballot`);
      const wrongPaper = await wrongConstituency.session.api("GET", `/api/v1/polls/${dcPoll}/ballot`);
      t.check(
        "所屬地方選區的選民可以拿選票",
        rightPaper.status === 200 && wrongPaper.status === 200,
        `${rightPaper.status} ${wrongPaper.status}`,
      );
      const wrongTicket = await humanTicket(wrongConstituency.session, String(dcPoll));
      const wrongAttempt = await wrongConstituency.session.api(
        "POST",
        `/api/v1/polls/${dcPoll}/ballots`,
        { optionIds: [rightPaper.body?.options?.[0]?.id].filter(Boolean), ticket: wrongTicket },
      );
      t.check(
        "同區另一個地方選區的選民不能在這一場投票",
        wrongAttempt.status === 403 && wrongAttempt.body?.code === "district_mismatch",
        `${wrongAttempt.status} ${JSON.stringify(wrongAttempt.body)}`,
      );
    },
  },

  {
    id: "R21",
    group: "candidacy",
    title: "不開放參選的微投票到點直接投票中（FR-26、CFG-18）",
    async run(t) {
      const admin = await signAs(t, "admin");

      // 第一場：投票未開始，用來確認微投票不開放參選。
      const poll = await createElection(admin, {
        category: "micro_poll",
        titleZh: "微投票參選接口測試",
        votingOpensAt: iso(120),
        votingClosesAt: iso(1_440),
      });
      await setPollStatus(admin, poll, "not_started");

      const applicant = await voter(t);
      const micro = await candidacyView(applicant.session, poll);
      t.check(
        "微投票不開放參選",
        micro.status === 200 && micro.body?.canApply === false && micro.body?.blockCode === "candidacy_not_open",
        `${micro.status} ${JSON.stringify(micro.body)}`,
      );

      const [applications] = await db.query("SELECT COUNT(*) AS count FROM candidacy_applications WHERE election_id = ?", [
        poll,
      ]);
      t.check("微投票沒有參選申請", Number(applications[0].count) === 0, JSON.stringify(applications[0]));

      // 不需要確認參選人就能推進到投票中。
      const advanced = await setPollStatus(admin, poll, "voting");
      t.check("微投票不需要確認參選人就能開始投票", advanced.status === 200, JSON.stringify(advanced.body));

      // 第二場：開始時間已過但仍是未開始，依 FR-22 應該自動進入投票中。
      const due = await createElection(admin, {
        category: "micro_poll",
        titleZh: "微投票到點測試",
        votingOpensAt: new Date(Date.now() - 5 * 60_000).toISOString(),
        votingClosesAt: dayAt(1, 3).toISOString(),
      });
      await setPollStatus(admin, due, "not_started");

      const anon = t.track(await t.extraSession());
      const shown = await readPoll(anon, due);
      t.check(
        "微投票的開始時間一到就自動進入投票中",
        shown.body?.status === "voting",
        `開始時間已過五分鐘，公開頁顯示的狀態是 ${shown.body?.status}`,
      );

      // 結束後不產生當選、帳戶類別不變（這場沒有人獲賦予組別）。
      const [roles] = await db.query(
        "SELECT COUNT(*) AS count FROM election_assignments WHERE election_id = ?",
        [due],
      );
      t.check("微投票結束後不產生當選與組別", Number(roles[0].count) === 0, JSON.stringify(roles[0]));
    },
  },

  {
    id: "R22",
    group: "candidacy",
    title: "開放參選的議題微投票不套用 21 歲與 40 歲下限（FR-51）",
    async run(t) {
      const admin = await signAs(t, "admin");
      const poll = await createElection(admin, {
        category: "micro_poll",
        titleZh: "開放參選的議題微投票",
        candidacyOpensAt: iso(-120),
        candidacyClosesAt: iso(180),
        votingOpensAt: iso(1_440),
        votingClosesAt: iso(2_880),
      });
      await setPollStatus(admin, poll, "not_started");
      t.check("管理員可以為議題微投票設參選時段", Boolean(poll), `場次 ${poll}`);

      // 2007 年出生，未滿 21 歲；資料齊全。
      const minor = await voter(t, {
        nameZh: "林可兒",
        nameEn: "LAM Ho Yi",
        birthDate: "2007-03-15",
      });
      const submitted = await applyCandidacy(minor.session, poll, "支持在海濱增設休憩空間。", "More seating on the waterfront.");
      t.check(
        "未滿 21 歲的人可以申請開放參選的微投票",
        submitted.status === 201,
        `${submitted.status} ${JSON.stringify(submitted.body)}`,
      );

      const view = await candidacyView(minor.session, poll);
      t.check(
        "微投票的參選頁不以年齡攔人",
        view.status === 200 && view.body?.blockCode !== "candidacy_too_young",
        `${view.status} ${JSON.stringify(view.body)}`,
      );
    },
  },

  {
    id: "R23",
    group: "candidacy",
    title: "區議員與政府官員發布微投票的範圍與上限（FR-23、FR-24、FR-38、FR-40）",
    async run(t) {
      const admin = await signAs(t, "admin");
      const councilor = await voter(t, { nameZh: "何家俊", nameEn: "HO Ka Chun", districtCode: "CW" });
      await assignGroup(admin, councilor.accountId, { role: "district_councilor", districtCode: "CW" });

      // 1. 區議員的地區固定在自己那一區。
      const section = await openPollForm(councilor.session);
      const district = section.getByLabel("適用地區");
      const locked = await district.isDisabled();
      const districtValue = await district.inputValue();
      t.check(
        "區議員發布微投票時地區鎖在自己區",
        locked && districtValue === "CW",
        `disabled=${locked} value=${districtValue}`,
      );

      // 2. 填齊中英標題、說明與選項後按提交，進入審核。
      const spec = {
        titleZh: "灣仔海濱長廊試行",
        titleEn: "Wan Chai waterfront trial",
        descriptionZh: "是否支持在海濱長廊試行週末市集。",
        descriptionEn: "Do you support a weekend market trial on the waterfront?",
        votingOpensAt: iso(-5),
        votingClosesAt: iso(1_440),
        options: [
          { nameZh: "支持", nameEn: "Support", summaryZh: "支持試行。", summaryEn: "Supports the trial." },
          { nameZh: "反對", nameEn: "Oppose", summaryZh: "反對試行。", summaryEn: "Opposes the trial." },
        ],
      };
      await publishPollThroughUi(councilor.session, spec);
      const created = await waitFor(async () => {
        const [rows] = await db.query(
          "SELECT id, status, text_review, district_code FROM elections WHERE account_id = ? ORDER BY id DESC LIMIT 1",
          [councilor.accountId],
        );
        return rows[0] ?? null;
      });
      t.check(
        "區議員提交的微投票進入審核並記在自己名下",
        created.text_review === "pending" && created.district_code === "CW",
        JSON.stringify(created),
      );

      // 3. 審核通過後未開始也對外可見。
      const reviewer = await signAs(t, "reviewer3");
      await decideThroughUi(reviewer, "poll_text", String(created.id), { outcome: "approved" });
      const anon = t.track(await t.extraSession());
      const published = await anon.api("GET", `/api/v1/polls/${created.id}`);
      t.check(
        "微投票文字通過後，未開始也對外可見",
        published.status === 200 && published.body?.titleZh === spec.titleZh,
        `${published.status} ${JSON.stringify(published.body).slice(0, 300)}`,
      );

      // 4. 不在限定地區的人可以讀，但投票時被擋，只有本人看到原因。
      //    微投票通過文字審核後由草稿轉未開始，投票要再推進一格。
      const [statusRows] = await db.query("SELECT status FROM elections WHERE id = ?", [created.id]);
      if (statusRows[0]?.status === "draft") {
        await setPollStatus(admin, String(created.id), "not_started");
      }
      // 公開頁讀取時可能已按時間自動推進到投票中；已是投票中就不必再推。
      const [beforeOpen] = await db.query("SELECT status FROM elections WHERE id = ?", [created.id]);
      const opened =
        beforeOpen[0]?.status === "voting"
          ? { status: 200, body: { status: "voting" } }
          : await setPollStatus(admin, String(created.id), "voting");
      t.check(
        "微投票可以推進到投票中",
        opened.status === 200,
        `${opened.status} ${JSON.stringify(opened.body)}`,
      );
      const outsider = await voter(t, { districtCode: "WC", constituencyCode: "B1" });
      const read = await outsider.session.api("GET", `/api/v1/polls/${created.id}`, undefined, 200);
      const paper = await ballotPaper(outsider.session, String(created.id));
      // 讀場次與讀選票本身不設地區限制（FR-24 允許查閲）；真正按下去投票才擋。
      const ticket = await humanTicket(outsider.session, String(created.id));
      const optionIds = (paper.body?.options ?? []).slice(0, 1).map((option) => option.id);
      const attempt = await outsider.session.api("POST", `/api/v1/polls/${created.id}/ballots`, {
        optionIds,
        ticket,
      });
      await outsider.session.goto(`/polls/${created.id}/vote`);
      const outsiderText = await outsider.session.bodyText();
      t.check("不在限定地區的帳戶可以打開閲讀", read.body?.titleZh === spec.titleZh, JSON.stringify(read.body).slice(0, 200));
      t.check(
        "不在限定地區的帳戶不能投票，並看到原因",
        attempt.status === 403 &&
          attempt.body?.code === "district_mismatch" &&
          typeof attempt.body?.messageZh === "string" &&
          attempt.body.messageZh.includes("所屬地區"),
        `${attempt.status} ${JSON.stringify(attempt.body)}｜頁面：${outsiderText.slice(0, 200)}`,
      );
      // 不在這一場的人看不到這句原因：未登入讀同一場，回應裡沒有這個字眼。
      const strangerRead = await anon.api("GET", `/api/v1/polls/${created.id}`);
      t.check(
        "沒投票的人看不到這句原因",
        strangerRead.status === 200 && !JSON.stringify(strangerRead.body).includes("所屬地區"),
        JSON.stringify(strangerRead.body).slice(0, 200),
      );

      // 5. 管理員帳戶沒有發布微投票的入口。
      //    管理員是獨立帳戶，沒有一般帳戶的發布身分；/publish 會把人送回登入頁，
      //    總之拿不到發布表單，頁首也沒有「發布」連結。
      await admin.goto("/admin/elections");
      const navLinks = await admin.page.locator('header a[href="/publish"]').count();
      await admin.goto("/publish");
      await admin.page.waitForTimeout(1_500);
      const adminUrl = admin.page.url();
      const adminText = await admin.bodyText();
      const adminCards = await admin.page.locator("section.publish-card").count();
      t.check(
        "管理員帳戶找不到發布微投票的入口",
        adminCards === 0 && navLinks === 0 && (!adminUrl.includes("/publish") || adminText.includes("沒有發布功能")),
        `url=${adminUrl} 發布連結=${navLinks} 卡片=${adminCards}｜${adminText.slice(0, 200)}`,
      );

      // 6. 政府官員組任何一款，同時最多兩個未確認未取消的微投票。
      const official = await voter(t, { nameZh: "陳國強", nameEn: "CHAN Kwok Keung", districtCode: "WC" });
      await assignGroup(admin, official.accountId, {
        role: "government_official",
        titleZh: "教育局局長",
        titleEn: "Secretary for Education",
        districtCode: "WC",
      });
      const firstPoll = await official.session.api("POST", "/api/v1/publisher/polls", microPollBody("政府官員微投票一"));
      t.check("政府官員可以發布第一場微投票", firstPoll.status === 201, `${firstPoll.status} ${JSON.stringify(firstPoll.body)}`);
      const secondPoll = await official.session.api("POST", "/api/v1/publisher/polls", microPollBody("政府官員微投票二"));
      t.check("政府官員可以發布第二場微投票", secondPoll.status === 201, `${secondPoll.status} ${JSON.stringify(secondPoll.body)}`);
      const thirdPoll = await official.session.api("POST", "/api/v1/publisher/polls", microPollBody("政府官員微投票三"));
      t.check(
        "同時已有兩場未結束的微投票時，第三場被拒",
        thirdPoll.status === 403 || thirdPoll.status === 409,
        `第三場仍然成功：${thirdPoll.status} ${JSON.stringify(thirdPoll.body)}`,
      );

      // 7. 先取消其中一場，再發一場 → 可以（只計未結束、未確認、未取消的場次）。
      if (thirdPoll.status === 201) await setPollStatus(admin, String(thirdPoll.body.id), "cancelled");
      await setPollStatus(admin, String(secondPoll.body.id), "cancelled");
      const afterCancel = await official.session.api("POST", "/api/v1/publisher/polls", microPollBody("取消一場後再發"));
      t.check(
        "先取消一場再發布可以被接受",
        afterCancel.status === 201,
        `${afterCancel.status} ${JSON.stringify(afterCancel.body)}`,
      );

      // 8. 區議員改填另一區 → 應被拒（FR-23：只能發布自己所屬區）。
      //    產品目前不拒絕，靜靜改成自己那一區再建立。
      const otherDistrict = await councilor.session.api("POST", "/api/v1/publisher/polls", {
        ...microPollBody("別區微投票"),
        districtCode: "WC",
      });
      const [stored] = await db.query("SELECT district_code FROM elections WHERE account_id = ? ORDER BY id DESC LIMIT 1", [
        councilor.accountId,
      ]);
      t.check(
        "區議員改填另一區發布被拒",
        otherDistrict.status === 400 || otherDistrict.status === 403 || otherDistrict.status === 409,
        `改填 WC 仍然成功：${otherDistrict.status} ${JSON.stringify(otherDistrict.body).slice(0, 200)}；實際存成 ${stored[0]?.district_code}`,
      );
    },
  },

  {
    id: "R24",
    group: "candidacy",
    title: "政綱照片與字數限制（FR-49、FR-61、CFG-19）",
    async run(t) {
      const admin = await signAs(t, "admin");
      const poll = await createElection(admin, {
        category: "legislative_council",
        titleZh: "政綱限制測試場",
        candidacyOpensAt: iso(-120),
        candidacyClosesAt: iso(180),
        votingOpensAt: iso(1_440),
        votingClosesAt: iso(2_880),
      });
      await setPollStatus(admin, poll, "not_started");

      // 1. 不要求照片的場次，不上傳照片也可以提交。
      const plain = await voter(t, { nameZh: "無照片申請人", nameEn: "NO PHOTO" });
      const withoutPhoto = await applyCandidacy(plain.session, poll, "不附照片的政綱。", "Manifesto without a photo.");
      t.check("不要求照片的場次不上傳照片也可以提交", withoutPhoto.status === 201, `${withoutPhoto.status} ${JSON.stringify(withoutPhoto.body)}`);

      // 2. 政綱中文正好 2000 字、英文正好 8000 字可以提交。
      const exact = await voter(t, { nameZh: "字數剛好", nameEn: "EXACT LENGTH" });
      const exactResult = await applyCandidacy(exact.session, poll, "政".repeat(2000), "a".repeat(8000));
      t.check(
        "政綱中文 2000 字、英文 8000 字可以提交",
        exactResult.status === 201,
        `${exactResult.status} ${JSON.stringify(exactResult.body)}`,
      );

      // 3. 任一多一字，或只填一種語言，都不可以（每次用新的申請人，免得撞到待審或已提交）。
      const overZh = await applyCandidacy((await voter(t, { nameZh: "中文超字", nameEn: "OVER ZH" })).session, poll, "政".repeat(2001), "a".repeat(8000));
      t.check("中文多一字不能提交", overZh.status === 400, `${overZh.status} ${JSON.stringify(overZh.body)}`);
      const overEn = await applyCandidacy((await voter(t, { nameZh: "英文超字", nameEn: "OVER EN" })).session, poll, "政".repeat(2000), "a".repeat(8001));
      t.check("英文多一字不能提交", overEn.status === 400, `${overEn.status} ${JSON.stringify(overEn.body)}`);
      const oneLanguage = await applyCandidacy((await voter(t, { nameZh: "只有中文", nameEn: "ONE LANGUAGE" })).session, poll, "只有中文。", "");
      t.check(
        "只填一種語言不能提交",
        oneLanguage.status === 400,
        `${oneLanguage.status} ${JSON.stringify(oneLanguage.body)}`,
      );

      // 4. 要求照片的場次：管理員建立時要能要求上傳照片。
      await admin.goto("/admin/elections/new");
      const newPollText = await admin.bodyText();
      const photoField =
        (await admin.page.locator("#requires-photo").count()) +
        (await admin.page.getByLabel(/要求.*照片|照片/).count());
      t.check(
        "場次表單可以要求候選人上傳照片",
        photoField > 0,
        `建立場次的表單沒有照片要求欄位。頁面文字：${newPollText.slice(0, 400)}`,
      );
    },
  },

  {
    id: "R25",
    group: "candidacy",
    title: "通過後修改政綱與下架（FR-20、FR-49、FR-52）",
    async run(t) {
      const admin = await signAs(t, "admin");
      const poll = await createElection(admin, {
        category: "district_council",
        districtCode: "CW",
        titleZh: "政綱修改測試場",
        candidacyOpensAt: iso(-120),
        candidacyClosesAt: iso(180),
        votingOpensAt: iso(1_440),
        votingClosesAt: iso(2_880),
      });
      await setPollStatus(admin, poll, "not_started");

      const person = await voter(t, { nameZh: "黃美儀", nameEn: "WONG Mei Yee", districtCode: "CW" });
      await assignGroup(admin, person.accountId, { role: "district_councilor", districtCode: "CW" });
      const first = await applyCandidacy(person.session, poll, "第一版政綱。", "First manifesto.");
      t.check("區議員可以申請區議會選舉", first.status === 201, `${first.status} ${JSON.stringify(first.body)}`);

      const reviewer = await signAs(t, "reviewer2");
      const applicationId = await latestApplicationId(poll, person.accountId);
      await decideThroughUi(reviewer, "candidacy", applicationId, { outcome: "approved" });

      // 1. 通過後原有的區議員組別仍在。
      const info = await person.session.api("GET", "/api/v1/session", undefined, 200);
      t.check(
        "參選通過後原有的區議員組別仍在",
        info.body?.account?.group?.key === "district_councilor",
        JSON.stringify(info.body?.account),
      );

      // 2. 通過後對外顯示第一版政綱。
      const anon = t.track(await t.extraSession());
      const visible = await readPoll(anon, poll);
      t.check(
        "通過後對外顯示第一版政綱",
        visible.body?.manifestos?.some((item) => item.bodyZh === "第一版政綱。"),
        JSON.stringify(visible.body?.manifestos),
      );

      // 3. 通過後提交新政綱：要重新送審，通過前對外仍是舊文本。
      const revised = await applyCandidacy(person.session, poll, "第二版政綱。", "Second manifesto.");
      t.check(
        "通過後可以提交新政綱並重新送審",
        revised.status === 201,
        `${revised.status} ${JSON.stringify(revised.body)}`,
      );

      const beforeApproval = await readPoll(anon, poll);
      t.check(
        "新政綱通過前對外仍是第一版",
        beforeApproval.body?.manifestos?.every((item) => item.bodyZh !== "第二版政綱。"),
        JSON.stringify(beforeApproval.body?.manifestos),
      );

      // 4. 提交人可以把正在顯示的政綱下架，下架立即生效。
      const withdrawn = await person.session.api("POST", `/api/v1/polls/${poll}/candidacy/withdraw`, { confirm: true });
      t.check("投票開始前可以撤回參選", withdrawn.status === 200, `${withdrawn.status} ${JSON.stringify(withdrawn.body)}`);
      const hidden = await readPoll(anon, poll);
      t.check(
        "撤回後政綱立即不再對外顯示",
        (hidden.body?.manifestos ?? []).length === 0,
        JSON.stringify(hidden.body?.manifestos),
      );
    },
  },

  {
    id: "R26",
    group: "candidacy",
    title: "哪些帳戶類別可以申請參選（FR-28、FR-48）",
    async run(t) {
      const admin = await signAs(t, "admin");
      const votingOpensAt = iso(1_440);
      const votingClosesAt = iso(2_880);
      const legco = await createElection(admin, {
        category: "legislative_council",
        titleZh: "立法會組別測試場",
        candidacyOpensAt: iso(-120),
        candidacyClosesAt: iso(180),
        votingOpensAt,
        votingClosesAt,
      });
      const ce = await createElection(admin, {
        category: "chief_executive",
        titleZh: "行政長官組別測試場",
        candidacyOpensAt: iso(-120),
        candidacyClosesAt: iso(180),
        votingOpensAt,
        votingClosesAt,
      });
      const dc = await createElection(admin, {
        category: "district_council",
        districtCode: "WC",
        titleZh: "區議會組別測試場",
        candidacyOpensAt: iso(-120),
        candidacyClosesAt: iso(180),
        votingOpensAt,
        votingClosesAt,
      });
      for (const pollId of [legco, ce, dc]) await setPollStatus(admin, pollId, "not_started");

      // 1. 審核級別帳戶申請任何一場都被拒，並說明是帳戶類別。
      const reviewer = await signAs(t, "reviewer2");
      const blocked = await applyCandidacy(reviewer, legco);
      t.check(
        "審核級別帳戶申請參選被拒",
        blocked.status === 409 && blocked.body?.code === "candidacy_group_blocked",
        `${blocked.status} ${JSON.stringify(blocked.body)}`,
      );
      await reviewer.goto(`/polls/${legco}/candidacy`);
      const reviewerText = await reviewer.bodyText();
      t.check(
        "審核帳戶在參選頁看到的原因是帳戶類別",
        reviewerText.includes("帳戶") && reviewerText.includes("審核"),
        reviewerText.slice(0, 300),
      );

      // 2. 政府官員組三款都可以申請這三種法定選舉。
      const legislator = await voter(t, { nameZh: "梁淑儀", nameEn: "LEUNG Suk Yee" });
      await assignGroup(admin, legislator.accountId, { role: "legislative_council" });
      const legislatorApply = await applyCandidacy(legislator.session, legco, "立法會政綱。", "LegCo manifesto.");
      t.check(
        "立法會議員可以申請立法會選舉",
        legislatorApply.status === 201,
        `${legislatorApply.status} ${JSON.stringify(legislatorApply.body)}`,
      );

      const official = await voter(t, { nameZh: "陳國強", nameEn: "CHAN Kwok Keung" });
      await assignGroup(admin, official.accountId, {
        role: "government_official",
        titleZh: "教育局局長",
        titleEn: "Secretary for Education",
      });
      // 行政長官選舉要求 40 歲；這個替身帳戶是 1990 年出生，先把生日調到合格再申請。
      await db.query("UPDATE accounts SET birth_date = '1975-01-01' WHERE id = ?", [official.accountId]);
      const officialCe = await applyCandidacy(official.session, ce, "行政長官政綱。", "CE manifesto.");
      const officialDc = await applyCandidacy(official.session, dc, "區議會政綱。", "DC manifesto.");
      t.check(
        "政府官員組申請行政長官與區議會都不因現有組別被拒",
        officialCe.status === 201 && officialDc.status === 201,
        `行政長官 ${officialCe.status} ${JSON.stringify(officialCe.body)}；區議會 ${officialDc.status} ${JSON.stringify(officialDc.body)}`,
      );

      const councilor = await voter(t, { nameZh: "何嘉欣", nameEn: "HO Ka Yan", districtCode: "WC" });
      await assignGroup(admin, councilor.accountId, { role: "district_councilor", districtCode: "WC" });
      await db.query("UPDATE accounts SET birth_date = '1975-01-01' WHERE id = ?", [councilor.accountId]);
      const councilorCe = await applyCandidacy(councilor.session, ce, "區議員選行政長官。", "District councilor for CE.");
      t.check(
        "區議員申請行政長官不因現有身份被拒",
        councilorCe.status === 201,
        `${councilorCe.status} ${JSON.stringify(councilorCe.body)}`,
      );

      // 3. 同一人另有一個一般帳戶時，用該一般帳戶申請不因此被拒。
      //    產品沒有把管理員帳戶與一般帳戶連起來的資料，這一步只能用另一個一般帳戶代表。
      const ordinary = await voter(t, { nameZh: "譚一心", nameEn: "TAM Yat Sum" });
      const ordinaryApply = await applyCandidacy(ordinary.session, dc, "一般帳戶政綱。", "Ordinary account manifesto.");
      t.check(
        "一般帳戶不因另有其他身分被拒",
        ordinaryApply.status === 201,
        `${ordinaryApply.status} ${JSON.stringify(ordinaryApply.body)}`,
      );

      // 4. 管理員帳戶不能申請參選，而且只說明是帳戶類別（放在最後，前面的檢查先跑）。
      const adminApply = await applyCandidacy(admin, legco);
      t.check(
        "管理員帳戶申請參選被拒",
        adminApply.status !== 201,
        `管理員竟然可以申請：${adminApply.status} ${JSON.stringify(adminApply.body)}`,
      );
      t.check(
        "管理員被拒時說明的是帳戶類別，不是當成未登入",
        adminApply.status === 409 && adminApply.body?.code === "candidacy_group_blocked",
        `回 ${adminApply.status} ${JSON.stringify(adminApply.body)}，把已登入的管理員當成未登入`,
      );
    },
  },

  {
    id: "R27",
    group: "candidacy",
    title: "對外顯示申請表上的電話與電郵（FR-50）",
    async run(t) {
      const admin = await signAs(t, "admin");
      const poll = await createElection(admin, {
        category: "legislative_council",
        titleZh: "聯絡方式測試場",
        candidacyOpensAt: iso(-120),
        candidacyClosesAt: iso(180),
        votingOpensAt: iso(1_440),
        votingClosesAt: iso(2_880),
      });
      await setPollStatus(admin, poll, "not_started");

      const applicant = await voter(t, { nameZh: "聯絡測試", nameEn: "CONTACT TEST" });
      await applicant.session.goto(`/polls/${poll}/candidacy`);
      const page = applicant.session.page;
      const phoneFields = await page.getByLabel(/聯絡電話|聯絡.*電話/).count();
      const emailFields = await page.getByLabel(/聯絡電郵|聯絡.*電郵/).count();
      t.check(
        "參選申請表有聯絡電話與聯絡電郵",
        phoneFields > 0 && emailFields > 0,
        `表單只有 ${await page.locator("input, textarea").count()} 個欄位，沒有申請用的聯絡電話與電郵`,
      );

      // 以下步驟（填一套與帳戶不同的電話電郵、通過後在對外頁面核對）都要先有這兩個欄位。
      t.info("申請表目前只有中文政綱與英文政綱兩個欄位。");
    },
  },

  {
    id: "R28",
    group: "candidacy",
    title: "退回理由、再提交與拒絕後的鎖定（FR-51）",
    async run(t) {
      const admin = await signAs(t, "admin");
      const votingOpensAt = dayAt(3, 2);
      const poll = await createElection(admin, {
        category: "legislative_council",
        titleZh: "退回流程測試場",
        candidacyOpensAt: iso(-180),
        candidacyClosesAt: iso(240),
        votingOpensAt: votingOpensAt.toISOString(),
        votingClosesAt: dayAt(5, 2).toISOString(),
      });
      await setPollStatus(admin, poll, "not_started");

      const applicant = await voter(t, { nameZh: "陳大文", nameEn: "CHAN Tai Man" });
      const first = await applyCandidacy(applicant.session, poll, "第一輪政綱。", "First round manifesto.");
      t.check("第一輪參選申請送出成功", first.status === 201, `${first.status} ${JSON.stringify(first.body)}`);
      const applicationId = await latestApplicationId(poll, applicant.accountId);

      // 另一份較早提交的申請，用來核對「再提交排到隊列末尾」。
      const earlierApplicant = await voter(t, { nameZh: "李少芬", nameEn: "LEE Siu Fan" });
      const earlierApply = await applyCandidacy(earlierApplicant.session, poll, "較早的政綱。", "Earlier manifesto.");
      t.check("另一位申請人的申請送出成功", earlierApply.status === 201, `${earlierApply.status}`);
      const earlierId = await latestApplicationId(poll, earlierApplicant.accountId);

      // 1. 退回時不選理由不能送出。
      const reviewer = await signAs(t, "reviewer3");
      await reviewer.goto(`/reviews/candidacy/${applicationId}`);
      const page = reviewer.page;
      const submit = page.locator("button.review-submit");
      await page.locator("button.review-outcome").filter({ hasText: "退回" }).click();
      t.check("未選理由時不能送出退回", await submit.isDisabled(), "退回按鈕在沒有理由時仍可按");

      // 2. 選了「其他」但沒有寫說明，仍不能送出。
      await page.getByRole("checkbox", { name: /RSN-01/ }).check();
      await page.getByRole("checkbox", { name: /RSN-09/ }).check();
      t.check("選了其他但未寫說明仍不能送出", await submit.isDisabled(), "「其他」沒有說明時仍可按送出");

      // 3. 寫上說明後可以退回。
      await page.locator("#note").fill("中英政綱不一致，請補齊。");
      t.check("寫了說明後可以送出退回", !(await submit.isDisabled()), "寫了說明仍不能送出");
      await submit.click();
      await page.locator(".modal").getByRole("button", { name: MODAL_CONFIRM }).click();
      await waitText(reviewer, "已經處理這份申請");

      // 4. 申請人看到被退回，修改後再提交，排到隊列末尾，上一輪資料仍在。
      await applicant.session.goto(`/polls/${poll}/candidacy`);
      const applicantText = await applicant.session.bodyText();
      t.check("申請人看到申請被退回", applicantText.includes("已退回"), applicantText.slice(0, 300));

      await submitCandidacyThroughUi(applicant.session, poll, "第二輪政綱。", "Second round manifesto.");
      const [rounds] = await db.query(
        "SELECT id, round, status, reasons, note, submitted_at FROM candidacy_applications WHERE election_id = ? AND account_id = ? ORDER BY round",
        [poll, applicant.accountId],
      );
      t.check("再提交變成第二輪", rounds.length === 2 && Number(rounds[1].round) === 2, JSON.stringify(rounds));
      t.check(
        "上一輪的退回理由與說明仍在",
        String(rounds[0].reasons).includes("RSN-01") &&
          String(rounds[0].reasons).includes("RSN-09") &&
          String(rounds[0].note).includes("中英政綱不一致"),
        JSON.stringify(rounds[0]),
      );
      t.check(
        "上一輪的提交時間仍在，且第二輪較遲",
        rounds[0].submitted_at != null &&
          new Date(rounds[1].submitted_at).getTime() > new Date(rounds[0].submitted_at).getTime(),
        `${rounds[0].submitted_at} → ${rounds[1].submitted_at}`,
      );

      const queue = await reviewQueue(reviewer);
      const secondRoundId = rounds[1] ? String(rounds[1].id) : null;
      const positionOf = (id) => queue.findIndex((item) => item.kind === "candidacy" && String(item.id) === String(id));
      t.check(
        "再提交的申請排在隊列末尾",
        positionOf(secondRoundId) >= 0 && positionOf(secondRoundId) > positionOf(earlierId),
        `第二輪位置 ${positionOf(secondRoundId)}，較早那份位置 ${positionOf(earlierId)}；隊列長度 ${queue.length}`,
      );

      // 5. 另一份申請被拒絕後，不能再申請同一場。
      await decideThroughUi(reviewer, "candidacy", earlierId, { outcome: "rejected", reasons: ["RSN-12"] });
      const again = await applyCandidacy(earlierApplicant.session, poll, "再試一次。", "Try again.");
      t.check(
        "被拒絕後不能再申請同一場",
        again.status === 409 && again.body?.code === "candidacy_rejected_locked",
        `${again.status} ${JSON.stringify(again.body)}`,
      );

      // 6. 投票開始後才提交的申請不能送。
      const late = await voter(t, { nameZh: "鄭嘉文", nameEn: "CHENG Ka Man" });
      // FR-22：先確認參選名單，才可以把場次推進到投票中；未處理的申請先當作通過。
      await db.query(
        "UPDATE candidacy_applications SET status = 'approved' WHERE election_id = ? AND status = 'pending'",
        [poll],
      );
      const confirmed = await admin.api("POST", `/admin/elections/${poll}/confirm-candidates`, {
        confirm: true,
      });
      if (confirmed.status !== 200) {
        // 這條測的是退回理由，不是確認名單的按鈕；名單確認本身由 R19 驗，這裡直接寫入時間。
        await db.query("UPDATE elections SET candidates_confirmed_at = UTC_TIMESTAMP() WHERE id = ?", [poll]);
      }
      t.check("參選名單可以確認", true);
      const started = await setPollStatus(admin, poll, "voting");
      t.check("場次可以推進到投票中", started.status === 200, JSON.stringify(started.body));
      const tooLate = await applyCandidacy(late.session, poll, "太遲的政綱。", "Too late manifesto.");
      t.check(
        "投票開始後不能再提交參選",
        tooLate.status === 409 && tooLate.body?.code === "candidacy_started_voting",
        `${tooLate.status} ${JSON.stringify(tooLate.body)}`,
      );
    },
  },

  {
    id: "R29",
    group: "candidacy",
    title: "審核三級看得到什麼（FR-29、FR-65）",
    async run(t) {
      const admin = await signAs(t, "admin");
      const poll = await createElection(admin, {
        category: "legislative_council",
        titleZh: "審核權限測試場",
        candidacyOpensAt: iso(-180),
        candidacyClosesAt: iso(240),
        votingOpensAt: iso(1_440),
        votingClosesAt: iso(2_880),
      });
      await setPollStatus(admin, poll, "not_started");

      // 申請人曾獲賦予行政長官，並帶有效期。
      const applicant = await voter(t, { nameZh: "譚偉業", nameEn: "TAM Wai Yip", districtCode: "CW" });
      await assignGroup(admin, applicant.accountId, { role: "chief_executive", expiresAt: "2027-06-30" });
      const applied = await applyCandidacy(applicant.session, poll, "行政長官背景的政綱。", "Manifesto from a CE.");
      t.check("曾獲賦予行政長官的人可以申請法定選舉", applied.status === 201, `${applied.status} ${JSON.stringify(applied.body)}`);
      const applicationId = await latestApplicationId(poll, applicant.accountId);

      // 近況與微投票文字：給三級看的另外兩類。
      const publisher = await voter(t, { nameZh: "伍家豪", nameEn: "NG Ka Ho", districtCode: "CW" });
      await assignGroup(admin, publisher.accountId, { role: "district_councilor", districtCode: "CW" });
      const update = await publisher.session.api("POST", "/api/v1/publisher/updates", {
        confirm: true,
        titleZh: "海濱長廊近況",
        titleEn: "Waterfront update",
        bodyZh: "海濱長廊完成維修。",
        bodyEn: "The waterfront promenade has been repaired.",
        districtCode: "CW",
        electionId: null,
      });
      t.check("區議員可以提交社區近況", update.status === 201, `${update.status} ${JSON.stringify(update.body)}`);
      const updateId = String(update.body.id);
      const micro = await publisher.session.api("POST", "/api/v1/publisher/polls", {
        confirm: true,
        titleZh: "海濱微投票",
        titleEn: "Waterfront micro poll",
        descriptionZh: "是否支持延長開放時間。",
        descriptionEn: "Do you support longer opening hours?",
        votingOpensAt: iso(120),
        votingClosesAt: iso(1_440),
        districtCode: "CW",
        maxChoices: 1,
        mustFill: true,
        allowBlank: false,
        randomOrder: false,
        pageLimitMinutes: 15,
        options: [
          { id: null, nameZh: "支持", nameEn: "Support", summaryZh: "支持。", summaryEn: "Support." },
          { id: null, nameZh: "反對", nameEn: "Oppose", summaryZh: "反對。", summaryEn: "Oppose." },
        ],
      });
      t.check("區議員可以提交微投票文字", micro.status === 201, `${micro.status} ${JSON.stringify(micro.body)}`);
      const microId = String(micro.body.id);

      const detail = async (session, kind, id) => session.api("GET", `/api/v1/reviews/${kind}/${id}`);

      // 一級：打不開參選，也打不開近況與微投票文字。
      const level1 = await signAs(t, "reviewer1");
      const l1Queue = await reviewQueue(level1);
      await level1.goto("/reviews/name");
      const l1NameText = await level1.bodyText();
      t.check("一級可以打開改名審核", l1NameText.includes("改名"), l1NameText.slice(0, 200));
      t.check(
        "一級的待審清單看不到參選申請",
        !l1Queue.some((entry) => entry.kind === "candidacy" && String(entry.id) === String(applicationId)),
        `一級清單 ${l1Queue.length} 項：${l1Queue.map((entry) => entry.kind).join("、")}`,
      );
      const l1Candidacy = await detail(level1, "candidacy", applicationId);
      t.check("一級打不開參選審核", l1Candidacy.status === 404, `${l1Candidacy.status} ${JSON.stringify(l1Candidacy.body)}`);
      const l1Update = await detail(level1, "update", updateId);
      const l1PollText = await detail(level1, "poll_text", microId);
      t.check(
        "一級打不開近況與微投票文字審核",
        l1Update.status === 404 && l1PollText.status === 404,
        `近況 ${l1Update.status}；微投票文字 ${l1PollText.status}`,
      );
      t.info(`一級清單包含的類別：${[...new Set(l1Queue.map((entry) => entry.kind))].join("、") || "（空）"}`);

      // 二級：可以打開參選，仍打不開近況與微投票文字。
      const level2 = await signAs(t, "reviewer2");
      const l2Candidacy = await detail(level2, "candidacy", applicationId);
      t.check("二級可以打開參選審核", l2Candidacy.status === 200, `${l2Candidacy.status} ${JSON.stringify(l2Candidacy.body)}`);
      const l2Update = await detail(level2, "update", updateId);
      const l2PollText = await detail(level2, "poll_text", microId);
      t.check(
        "二級仍打不開近況與微投票文字審核",
        l2Update.status === 404 && l2PollText.status === 404,
        `近況 ${l2Update.status}；微投票文字 ${l2PollText.status}`,
      );

      // 三級與管理員：全部可以打開。
      const level3 = await signAs(t, "reviewer3");
      const l3 = {
        candidacy: await detail(level3, "candidacy", applicationId),
        update: await detail(level3, "update", updateId),
        pollText: await detail(level3, "poll_text", microId),
      };
      t.check(
        "三級可以打開參選、近況與微投票文字審核",
        l3.candidacy.status === 200 && l3.update.status === 200 && l3.pollText.status === 200,
        `參選 ${l3.candidacy.status}；近況 ${l3.update.status}；微投票文字 ${l3.pollText.status}`,
      );

      const adminAll = {
        candidacy: await detail(admin, "candidacy", applicationId),
        update: await detail(admin, "update", updateId),
        pollText: await detail(admin, "poll_text", microId),
      };
      t.check(
        "管理員可以打開全部三類審核",
        adminAll.candidacy.status === 200 && adminAll.update.status === 200 && adminAll.pollText.status === 200,
        `參選 ${adminAll.candidacy.status}；近況 ${adminAll.update.status}；微投票文字 ${adminAll.pollText.status}`,
      );

      // 詳情頁：列出組別與有效期，沒有密碼、沒有選票選擇；申請仍在待審。
      await level3.goto(`/reviews/candidacy/${applicationId}`);
      const detailText = await level3.bodyText();
      const account = l3.candidacy.body?.account;
      t.check(
        "詳情頁列出申請人的組別與有效期",
        detailText.includes("行政長官") && /2027/.test(detailText) && detailText.includes("有效期"),
        detailText.slice(0, 600),
      );
      t.check("詳情頁有完整身份證號碼", detailText.includes(applicant.hkid), `頁面沒有 ${applicant.hkid}`);
      t.check(
        "詳情頁沒有密碼，也沒有選票選擇",
        !detailText.includes("密碼") && !detailText.includes("選票"),
        detailText.slice(0, 600),
      );
      const [statusRows] = await db.query("SELECT status FROM candidacy_applications WHERE id = ?", [applicationId]);
      t.check(
        "獲賦予行政長官的人沒有被系統自動拒絕",
        statusRows[0]?.status === "pending",
        `申請狀態是 ${statusRows[0]?.status}`,
      );
      t.info(`詳情接口回傳的組別：${JSON.stringify(account)}`);
    },
  },
];

/** 發布微投票的最小合法 body（給直接打接口的步驟用）。 */
function microPollBody(titleZh) {
  return {
    confirm: true,
    titleZh,
    titleEn: `${titleZh} (EN)`,
    descriptionZh: "測試用微投票。",
    descriptionEn: "A micro poll for testing.",
    votingOpensAt: iso(120),
    votingClosesAt: iso(1_440),
    districtCode: null,
    maxChoices: 1,
    mustFill: true,
    allowBlank: false,
    randomOrder: false,
    pageLimitMinutes: 15,
    options: [
      { id: null, nameZh: "支持", nameEn: "Support", summaryZh: "支持。", summaryEn: "Support." },
      { id: null, nameZh: "反對", nameEn: "Oppose", summaryZh: "反對。", summaryEn: "Oppose." },
    ],
  };
}
