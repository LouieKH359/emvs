import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type { ApiErrorBody, PublisherPollDraft, PublisherPollView } from "@emvs/shared";
import { districtByCode } from "@emvs/shared";
import { pool } from "../db/pool.js";
import { pausedBody, readPublisher } from "./publishers.js";

type Failure = { ok: false; status: number; body: ApiErrorBody };
type Success<T> = { ok: true; value: T };

const notPublisher: ApiErrorBody = {
  code: "not_publisher",
  messageZh: "只有行政長官、立法會議員、政府官員和區議員可以發布社區民意微投票。",
  messageEn: "Only the Chief Executive, legislators, officials and district councilors can publish a micro-poll.",
};

const textRequired: ApiErrorBody = {
  code: "poll_text_required",
  messageZh: "標題、說明與每個選項都要中英文都填。",
  messageEn: "Fill in both languages for the title, the description and every option.",
};

const optionsTooFew: ApiErrorBody = {
  code: "poll_options_too_few",
  messageZh: "至少要兩個選項。",
  messageEn: "A micro-poll needs at least two options.",
};

const timeInvalid: ApiErrorBody = {
  code: "poll_time_invalid",
  messageZh: "投票結束時間要晚於開始時間。",
  messageEn: "The voting period must end after it starts.",
};

const settingInvalid: ApiErrorBody = {
  code: "poll_setting_invalid",
  messageZh: "每張選票最多選的人數要在 1 至 20 之間，進入選票頁的時限要在 5 至 120 分鐘之間。",
  messageEn: "Choices per ballot must be 1 to 20, and the ballot page limit must be 5 to 120 minutes.",
};

const districtInvalid: ApiErrorBody = {
  code: "district_invalid",
  messageZh: "所選的地區不正確。",
  messageEn: "The selected district is not valid.",
};

type Row = RowDataPacket & {
  id: string;
  title_zh: string;
  title_en: string;
  status: PublisherPollView["status"];
  text_review: PublisherPollView["textReview"];
  text_reasons: string | null;
  text_note: string | null;
  created_at: Date;
  candidacy_opens_at: Date | null;
  candidacy_closes_at: Date | null;
  voting_opens_at: Date | null;
  voting_closes_at: Date | null;
};

function viewOf(row: Row): PublisherPollView {
  return {
    id: String(row.id),
    titleZh: row.title_zh,
    titleEn: row.title_en,
    status: row.status,
    textReview: row.text_review,
    reasons: row.text_reasons,
    note: row.text_note,
    submittedAt: new Date(row.created_at).toISOString(),
    candidacyOpensAt: row.candidacy_opens_at ? new Date(row.candidacy_opens_at).toISOString() : null,
    candidacyClosesAt: row.candidacy_closes_at ? new Date(row.candidacy_closes_at).toISOString() : null,
    votingOpensAt: row.voting_opens_at ? new Date(row.voting_opens_at).toISOString() : null,
    votingClosesAt: row.voting_closes_at ? new Date(row.voting_closes_at).toISOString() : null,
  };
}

function sqlTime(value: string): string {
  const date = new Date(value);
  const pad = (part: number) => String(part).padStart(2, "0");
  return (
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
    `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`
  );
}

/** 自己发布过的微投票与文字审核结果，见 FR-69。 */
export async function closeMyPoll(
  accountId: string,
  pollId: string,
  action: "cancel" | "end",
): Promise<Success<{ status: string }> | Failure> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, status FROM elections
      WHERE id = ? AND account_id = ? AND category = 'micro_poll'`,
    [pollId, accountId],
  );
  const row = rows[0];
  if (!row) {
    return {
      ok: false,
      status: 404,
      body: { code: "not_found", messageZh: "找不到這場微投票。", messageEn: "That micro-poll was not found." },
    };
  }
  const from = String(row.status);
  const allowed = action === "cancel" ? ["draft", "not_started", "voting", "closed"] : ["voting", "closed"];
  if (!allowed.includes(from)) {
    return {
      ok: false,
      status: 409,
      body: {
        code: "poll_status_blocked",
        messageZh: action === "cancel" ? "這一場已經開始，不能取消。" : "只有投票中或已截止的場次可以結束。",
        messageEn:
          action === "cancel"
            ? "This poll has already started and cannot be cancelled."
            : "Only a poll that is voting or closed can be ended.",
      },
    };
  }
  const next = action === "cancel" ? "cancelled" : "ended";
  await pool.query("UPDATE elections SET status = ? WHERE id = ?", [next, pollId]);
  await pool.query(
    `INSERT INTO operation_logs (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
     VALUES ('account', ?, 'poll.publisher_status', 'election', ?, ?, ?)`,
    [
      accountId,
      pollId,
      `發布者把微投票 #${pollId} 改為 ${next}`,
      `Publisher set micro-poll #${pollId} to ${next}`,
    ],
  );
  return { ok: true, value: { status: next } };
}

/**
 * FR-69：發布者可以改自己微投票的時段。開始之前可以改參選與投票時段；
 * 投票開始之後只可以延後截止時間；已截止而改到未來，回到投票中。
 */
export async function rescheduleMyPoll(
  accountId: number,
  pollId: string,
  input: {
    candidacyOpensAt: string | null;
    candidacyClosesAt: string | null;
    votingOpensAt: string;
    votingClosesAt: string;
  },
): Promise<Success<{ status: string }> | Failure> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, status, candidacy_opens_at, candidacy_closes_at, voting_opens_at, voting_closes_at
       FROM elections WHERE id = ? AND account_id = ? AND category = 'micro_poll'`,
    [pollId, accountId],
  );
  const row = rows[0];
  if (!row) {
    return {
      ok: false,
      status: 404,
      body: { code: "not_found", messageZh: "找不到這場微投票。", messageEn: "That micro-poll was not found." },
    };
  }
  const status = String(row.status);
  if (status === "cancelled" || status === "confirmed") {
    return {
      ok: false,
      status: 409,
      body: {
        code: "poll_status_blocked",
        messageZh: "這一場已經結束，不能再改。",
        messageEn: "This poll has already finished.",
      },
    };
  }
  const opens = new Date(input.votingOpensAt).getTime();
  const closes = new Date(input.votingClosesAt).getTime();
  if (!Number.isFinite(opens) || !Number.isFinite(closes) || opens >= closes) {
    return {
      ok: false,
      status: 400,
      body: {
        code: "poll_time_invalid",
        messageZh: "投票開始時間必須早於截止時間。",
        messageEn: "Voting must open before it closes.",
      },
    };
  }
  const oldOpens = new Date(row.voting_opens_at as Date).getTime();
  const oldCloses = new Date(row.voting_closes_at as Date).getTime();
  const started = status === "voting" || status === "closed";
  if (started) {
    if (Math.abs(opens - oldOpens) > 1000 || closes <= oldCloses) {
      return {
        ok: false,
        status: 409,
        body: {
          code: "poll_schedule_locked",
          messageZh: "投票已經開始，只可以延後截止時間。",
          messageEn: "Voting has started; only the closing time can be extended.",
        },
      };
    }
    const nextStatus = closes > Date.now() ? "voting" : "closed";
    await pool.query(
      "UPDATE elections SET voting_closes_at = ?, status = ? WHERE id = ?",
      [input.votingClosesAt, nextStatus, pollId],
    );
    await pool.query(
      `INSERT INTO operation_logs (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
       VALUES ('account', ?, 'poll.publisher_reschedule', 'election', ?, ?, ?)`,
      [accountId, pollId, `發布者把微投票 #${pollId} 的截止時間延後`, `Publisher extended micro-poll #${pollId}`],
    );
    return { ok: true, value: { status: nextStatus } };
  }
  const candidacyOpens = input.candidacyOpensAt ? new Date(input.candidacyOpensAt).getTime() : null;
  const candidacyCloses = input.candidacyClosesAt ? new Date(input.candidacyClosesAt).getTime() : null;
  if ((candidacyOpens === null) !== (candidacyCloses === null)) {
    return {
      ok: false,
      status: 400,
      body: {
        code: "poll_time_invalid",
        messageZh: "參選時段要同時填開始與截止。",
        messageEn: "Fill both the start and end of the candidacy period.",
      },
    };
  }
  if (candidacyOpens !== null && candidacyCloses !== null && candidacyOpens >= candidacyCloses) {
    return {
      ok: false,
      status: 400,
      body: {
        code: "poll_time_invalid",
        messageZh: "參選開始時間必須早於截止時間。",
        messageEn: "Candidacy must open before it closes.",
      },
    };
  }
  await pool.query(
    `UPDATE elections
        SET candidacy_opens_at = ?, candidacy_closes_at = ?, voting_opens_at = ?, voting_closes_at = ?
      WHERE id = ?`,
    [input.candidacyOpensAt, input.candidacyClosesAt, input.votingOpensAt, input.votingClosesAt, pollId],
  );
  let nextStatus = status;
  if (status === "not_started" && opens <= Date.now() && closes > Date.now()) {
    await pool.query("UPDATE elections SET status = 'voting' WHERE id = ?", [pollId]);
    nextStatus = "voting";
  }
  await pool.query(
    `INSERT INTO operation_logs (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
     VALUES ('account', ?, 'poll.publisher_reschedule', 'election', ?, ?, ?)`,
    [accountId, pollId, `發布者改了微投票 #${pollId} 的時段`, `Publisher changed the schedule of micro-poll #${pollId}`],
  );
  return { ok: true, value: { status: nextStatus } };
}

export async function listMyPolls(accountId: string): Promise<PublisherPollView[]> {
  const [rows] = await pool.query<Row[]>(
    `SELECT id, title_zh, title_en, status, text_review, text_reasons, text_note,
            created_at, candidacy_opens_at, candidacy_closes_at, voting_opens_at, voting_closes_at
       FROM elections
      WHERE account_id = ? AND category = 'micro_poll'
      ORDER BY id DESC`,
    [accountId],
  );
  return rows.map(viewOf);
}

/**
 * 发布者开一场社区民意微投票。文字先送三级审核；
 * 通过后这一场才由草稿进入未开始，见 FR-40。
 */
export async function createMicroPoll(
  accountId: string,
  input: PublisherPollDraft,
): Promise<Success<PublisherPollView> | Failure> {
  const publisher = await readPublisher(accountId);
  if (!publisher) return { ok: false, status: 403, body: notPublisher };
  if (publisher.paused) return { ok: false, status: 403, body: pausedBody };

  const titleZh = input.titleZh.trim();
  const titleEn = input.titleEn.trim();
  const descriptionZh = input.descriptionZh.trim();
  const descriptionEn = input.descriptionEn.trim();
  if (!titleZh || !titleEn || !descriptionZh || !descriptionEn) {
    return { ok: false, status: 400, body: textRequired };
  }

  const options = input.options
    .map((option) => ({
      nameZh: option.nameZh?.trim() ?? "",
      nameEn: option.nameEn.trim(),
      summaryZh: option.summaryZh.trim(),
      summaryEn: option.summaryEn.trim(),
    }))
    .filter((option) => option.nameEn || option.summaryZh || option.summaryEn);
  if (options.length < 2) return { ok: false, status: 400, body: optionsTooFew };
  if (
    options.some(
      (option) => !option.nameEn || !option.summaryZh || !option.summaryEn,
    ) ||
    (options.some((option) => option.nameZh) &&
      options.some((option) => !option.nameZh))
  ) {
    return { ok: false, status: 400, body: textRequired };
  }

  const opens = new Date(input.votingOpensAt);
  const closes = new Date(input.votingClosesAt);
  if (!Number.isFinite(opens.getTime()) || !Number.isFinite(closes.getTime())) {
    return { ok: false, status: 400, body: timeInvalid };
  }
  if (closes.getTime() <= opens.getTime()) return { ok: false, status: 400, body: timeInvalid };
  if (
    !Number.isInteger(input.maxChoices) ||
    input.maxChoices < 1 ||
    input.maxChoices > 20 ||
    !Number.isInteger(input.pageLimitMinutes) ||
    input.pageLimitMinutes < 5 ||
    input.pageLimitMinutes > 120 ||
    (input.mustFill && input.allowBlank)
  ) {
    return { ok: false, status: 400, body: settingInvalid };
  }

  const districtCode =
    publisher.group === "district_councilor" ? publisher.districtCode : (input.districtCode ?? null);
  // FR-23：區議員只能在自己所屬區發布，改填別區要拒絕，不能靜靜改寫。
  if (
    publisher.group === "district_councilor" &&
    input.districtCode &&
    input.districtCode !== publisher.districtCode
  ) {
    return { ok: false, status: 400, body: districtInvalid };
  }
  const district = districtCode ? districtByCode(districtCode) : undefined;
  if (districtCode && !district) return { ok: false, status: 400, body: districtInvalid };

  // FR-23：同一賬戶同時最多兩場未確認、未取消的微投票。
  const [active] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM elections
      WHERE account_id = ? AND category = 'micro_poll'
        AND status NOT IN ('cancelled', 'confirmed')`,
    [accountId],
  );
  if (Number(active[0]?.total ?? 0) >= 2) {
    return {
      ok: false,
      status: 409,
      body: {
        code: "poll_limit_reached",
        messageZh: "同一個帳戶同時最多兩場未結束的微投票，請先結束或取消一場。",
        messageEn: "An account can have at most two unfinished micro-polls at a time.",
      },
    };
  }

  const [result] = await pool.query<ResultSetHeader>(
    `INSERT INTO elections
       (category, title_zh, title_en, description_zh, description_en, status,
        candidacy_opens_at, candidacy_closes_at, voting_opens_at, voting_closes_at,
        max_choices, must_fill, allow_blank, random_order, page_limit_minutes,
        account_id, text_review, district_code)
     VALUES ('micro_poll', ?, ?, ?, ?, 'draft', NULL, NULL, ?, ?,
             ?, ?, ?, ?, ?, ?, 'pending', ?)`,
    [
      titleZh,
      titleEn,
      descriptionZh,
      descriptionEn,
      sqlTime(input.votingOpensAt),
      sqlTime(input.votingClosesAt),
      input.maxChoices,
      input.mustFill ? 1 : 0,
      input.allowBlank ? 1 : 0,
      input.randomOrder ? 1 : 0,
      input.pageLimitMinutes,
      accountId,
      districtCode,
    ],
  );

  for (let index = 0; index < options.length; index += 1) {
    const option = options[index];
    await pool.query(
      `INSERT INTO poll_options (election_id, seq, name_zh, name_en, summary_zh, summary_en)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [String(result.insertId), index + 1, option.nameZh || null, option.nameEn, option.summaryZh, option.summaryEn],
    );
  }

  await pool.query(
    `INSERT INTO operation_logs (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
     VALUES ('account', ?, 'poll_text.submitted', 'election', ?, ?, ?)`,
    [
      accountId,
      String(result.insertId),
      `提交微投票「${titleZh}」的文字`,
      `Micro-poll text "${titleEn}" submitted`,
    ],
  );

  const [rows] = await pool.query<Row[]>(
    `SELECT id, title_zh, title_en, status, text_review, text_reasons, text_note,
            created_at, candidacy_opens_at, candidacy_closes_at, voting_opens_at, voting_closes_at
       FROM elections WHERE id = ?`,
    [String(result.insertId)],
  );
  return { ok: true, value: viewOf(rows[0]) };
}
