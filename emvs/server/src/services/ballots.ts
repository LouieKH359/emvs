import { createHash, randomBytes, randomInt } from "node:crypto";
import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type {
  ApiErrorBody,
  BallotOption,
  BallotPaper,
  BallotReceipt,
  MyChoice,
} from "@emvs/shared";
import { pool } from "../db/pool.js";
import { syncElectionStatus } from "./electionStatus.js";

/** Last-four check: three wrong tries suspend the page for five minutes (FR-57). */
const LAST4_LIMIT = 3;
const LAST4_MINUTES = 5;

type PollRow = RowDataPacket & {
  id: number;
  category: "district_council" | "micro_poll";
  district_code: string | null;
  title_zh: string;
  title_en: string;
  description_zh: string;
  description_en: string;
  status: "draft" | "not_started" | "voting" | "closed" | "ended" | "confirmed" | "cancelled";
  voting_opens_at: Date;
  voting_closes_at: Date;
  max_choices: number;
  must_fill: number;
  allow_blank: number;
  random_order: number;
  page_limit_minutes: number;
  require_iam_bound: number;
  require_registration_check: number;
  allow_list_json: string | null;
  exclude_list_json: string | null;
};

type OptionRow = RowDataPacket & {
  id: number;
  seq: number;
  name_zh: string | null;
  name_en: string;
  summary_zh: string;
  summary_en: string;
};

type BallotRow = RowDataPacket & {
  id: number;
  receipt: string;
  submitted_at: Date;
};

type AttemptRow = RowDataPacket & {
  fails: number;
  locked_until: Date | null;
};

export type Failure = { ok: false; status: number; body: ApiErrorBody };
export type Success<T> = { ok: true; value: T };

function fail(status: number, code: string, messageZh: string, messageEn: string): Failure {
  return { ok: false, status, body: { code, messageZh, messageEn } };
}

function iso(value: Date): string {
  return new Date(value).toISOString();
}

function optionOf(row: OptionRow): BallotOption {
  return {
    id: String(row.id),
    number: row.seq,
    nameZh: row.name_zh,
    nameEn: row.name_en,
    summaryZh: row.summary_zh,
    summaryEn: row.summary_en,
  };
}

function hkClock(value: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Hong_Kong",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
}

async function loadPoll(pollId: string): Promise<PollRow | null> {
  // FR-22：先按時間把狀態推進到投票中或已截止，再看這場能不能投。
  await syncElectionStatus(pollId);
  const [rows] = await pool.query<PollRow[]>(
    `SELECT id, category, district_code, title_zh, title_en, description_zh, description_en, status,
            voting_opens_at, voting_closes_at,
            max_choices, must_fill, allow_blank, random_order, page_limit_minutes,
            require_iam_bound, require_registration_check, allow_list_json, exclude_list_json
     FROM elections WHERE id = ?`,
    [pollId],
  );
  return rows[0] ?? null;
}

async function loadOptions(pollId: string): Promise<BallotOption[]> {
  const [rows] = await pool.query<OptionRow[]>(
    `SELECT id, seq, name_zh, name_en, summary_zh, summary_en
     FROM poll_options WHERE election_id = ? ORDER BY seq, id`,
    [pollId],
  );
  return rows.map(optionOf);
}

/** FR-45：場次設定為次序隨機時，每次取票都重新洗牌。 */
function shuffled(options: BallotOption[]): BallotOption[] {
  const copy = [...options];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swap = randomInt(index + 1);
    [copy[index], copy[swap]] = [copy[swap], copy[index]];
  }
  return copy;
}

function orderedOptions(options: BallotOption[], randomOrder: boolean): BallotOption[] {
  return randomOrder ? shuffled(options) : options;
}

/** Says which published condition stopped this account, in the order the checks run. */
function notOpenReason(poll: PollRow, now: Date): Failure | null {
  if (poll.status === "cancelled") {
    return fail(409, "poll_cancelled", "這一場已經取消。", "This election was cancelled.");
  }
  if (poll.status === "draft") {
    return fail(404, "not_found", "找不到此項目。", "This item was not found.");
  }
  if (poll.status === "not_started" || now < new Date(poll.voting_opens_at)) {
    return fail(409, "poll_not_started", "這一場還未開始投票。", "Voting has not started in this election.");
  }
  if (poll.status === "voting") {
    if (now > new Date(poll.voting_closes_at)) {
      return fail(409, "poll_closed", "這一場已經截止。", "Voting has closed in this election.");
    }
    return null;
  }
  return fail(409, "poll_closed", "這一場已經截止。", "Voting has closed in this election.");
}

/** The voter must have confirmed the latest open registration check, match the area when one is set, and hold an approved address for district-based polls. */
type VoterRow = RowDataPacket & {
  address_status: "pending" | "approved" | "rejected";
  district_code: string;
  constituency_code: string | null;
  check_id: number | null;
  confirmed_id: number | null;
  phone_verified_at: Date | null;
  email_verified_at: Date | null;
  password_hash: string | null;
  iam_bound: number;
};

/** 名單以 JSON 陣列存字串；空名單表示不限。 */
function listOf(value: string | null): string[] {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? parsed.map((item) => String(item)) : [];
  } catch {
    return [];
  }
}

async function voterBarred(accountId: number, poll: PollRow, withDistrict = false): Promise<Failure | null> {
  const [rows] = await pool.query<VoterRow[]>(
    `SELECT a.address_status, a.district_code, a.constituency_code,
            a.phone_verified_at, a.email_verified_at, a.password_hash, a.iam_bound,
            latest.id AS check_id, confirmation.id AS confirmed_id
     FROM accounts a
     LEFT JOIN registration_checks latest
       ON latest.id = (
            SELECT id FROM registration_checks
            WHERE closes_at > UTC_TIMESTAMP()
            ORDER BY id DESC LIMIT 1
          )
     LEFT JOIN registration_confirmations confirmation
       ON confirmation.check_id = latest.id AND confirmation.account_id = a.id
     WHERE a.id = ?`,
    [accountId],
  );
  const row = rows[0];
  if (!row) return fail(403, "sign_in_required", "請先登入。", "Sign in first.");
  // FR-46：名冊帶入的帳戶要先補上密碼，才算把資料補齊。
  if (!row.password_hash) {
    return fail(
      403,
      "profile_incomplete",
      "請先補上聯絡資料，才可以投票。",
      "Complete your contact details before voting.",
    );
  }
  // FR-23：場次可以要求先綁定智方便。
  if (poll.require_iam_bound && !row.iam_bound) {
    return fail(
      403,
      "iam_not_bound",
      "這一場只限已綁定智方便的選民投票。",
      "Only voters with a bound iAM Smart account may vote in this election.",
    );
  }
  const accountKey = String(accountId);
  if (listOf(poll.exclude_list_json).includes(accountKey)) {
    return fail(403, "excluded", "你的帳戶不在這一場的可投票名單內。", "Your account is not eligible to vote in this election.");
  }
  const allowList = listOf(poll.allow_list_json);
  if (allowList.length > 0 && !allowList.includes(accountKey)) {
    return fail(403, "not_on_allow_list", "你的帳戶不在這一場的可投票名單內。", "Your account is not on the list of voters for this election.");
  }
  // FR-23：場次可以要求已完成最近一次選民登記核對。
  if (poll.require_registration_check && row.confirmed_id === null) {
    return fail(
      403,
      "registration_check_required",
      "這一場要求先完成選民登記核對。",
      "This election requires a completed voter registration check.",
    );
  }
  if (row.check_id !== null && row.confirmed_id === null) {
    return fail(
      403,
      "registration_unconfirmed",
      "請先完成選民登記核對，才可以投票。",
      "Your registration must be confirmed before you can vote.",
    );
  }
  // 章程：住址未審核通過，不能在按區或地方選區決定資格的場次投票。
  const byDistrict = poll.category === "district_council" || poll.district_code !== null;
  if (byDistrict && row.address_status !== "approved") {
    return fail(
      403,
      "address_not_approved",
      "你的住址尚未審核通過，未能在這一場投票。",
      "Your address has not been approved, so you cannot vote in this election.",
    );
  }
  // 章程：按區或地方選區劃分的場次，只有該區的選民可以投票。
  // 場次只存一個代碼，可能填 18 區之一，也可能填地方選區；選民的兩項都要對得上其一。
  const wanted = poll.district_code;
  if (withDistrict && byDistrict && wanted !== null && row.district_code !== wanted && row.constituency_code !== wanted) {
    return fail(
      403,
      "district_mismatch",
      "這一場只限所屬地區的選民投票。",
      "Only voters in that district or constituency can vote in this election.",
    );
  }
  // FR-46：兩項聯絡資料都必須已驗證，才可以投票。
  if (row.phone_verified_at === null || row.email_verified_at === null) {
    return fail(
      403,
      "contact_unverified",
      "請先完成手提電話和電郵驗證，才可以投票。",
      "Verify your phone and email before voting.",
    );
  }
  return null;
}

/** FR-19：同一人在同一場逾時兩次之後，這一場不再讓他進入選票頁。 */
async function timeoutLocked(accountId: number, pollId: string): Promise<Failure | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT timeouts FROM page_timeouts WHERE election_id = ? AND account_id = ?",
    [pollId, accountId],
  );
  const count = Number(rows[0]?.timeouts ?? 0);
  return count >= 2
    ? fail(
        403,
        "page_timeout_locked",
        "這一場的選票頁已經逾時兩次，不能再投。",
        "The ballot page has timed out twice, so voting is closed for this account.",
      )
    : null;
}

export async function notePageTimeout(accountId: number, pollId: string): Promise<number> {
  await pool.query(
    `INSERT INTO page_timeouts (election_id, account_id, timeouts) VALUES (?, ?, 1)
     ON DUPLICATE KEY UPDATE timeouts = timeouts + 1`,
    [pollId, accountId],
  );
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT timeouts FROM page_timeouts WHERE election_id = ? AND account_id = ?",
    [pollId, accountId],
  );
  return Number(rows[0]?.timeouts ?? 0);
}

/** FR-19：選票頁第一次打開的時間，刷新不重新計時。 */
export async function recordPageOpen(
  accountId: number,
  pollId: string,
): Promise<{ remainingSeconds: number }> {
  await pool.query(
    `INSERT IGNORE INTO ballot_page_opens (election_id, account_id, opened_at)
     SELECT id, ?, UTC_TIMESTAMP() FROM elections WHERE id = ? AND status = 'voting'`,
    [accountId, pollId],
  );
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT o.opened_at, e.page_limit_minutes
       FROM ballot_page_opens o JOIN elections e ON e.id = o.election_id
      WHERE o.election_id = ? AND o.account_id = ?`,
    [pollId, accountId],
  );
  const opened = rows[0]?.opened_at as Date | undefined;
  const minutes = Number(rows[0]?.page_limit_minutes ?? 15);
  if (!opened) return { remainingSeconds: minutes * 60 };
  const used = Math.floor((Date.now() - new Date(opened).getTime()) / 1000);
  return { remainingSeconds: Math.max(0, minutes * 60 - used) };
}

async function pageExpired(
  accountId: number,
  pollId: string,
  limitMinutes: number,
): Promise<boolean> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT opened_at FROM ballot_page_opens WHERE election_id = ? AND account_id = ?",
    [pollId, accountId],
  );
  const opened = rows[0]?.opened_at as Date | undefined;
  if (!opened) return false;
  const used = Date.now() - new Date(opened).getTime();
  return used > limitMinutes * 60_000;
}

export async function readBallotPaper(
  accountId: number,
  pollId: string,
): Promise<Success<BallotPaper> | Failure> {
  const poll = await loadPoll(pollId);
  if (!poll) return fail(404, "not_found", "找不到此項目。", "This item was not found.");

  const [ballots] = await pool.query<BallotRow[]>(
    "SELECT id, receipt, submitted_at FROM ballots WHERE election_id = ? AND account_id = ?",
    [pollId, accountId],
  );
  const ballot = ballots[0];
  if (!ballot) {
    const barred = await voterBarred(accountId, poll);
    if (barred) return barred;
    const locked = await timeoutLocked(accountId, pollId);
    if (locked) return locked;
  }

  const stopped = notOpenReason(poll, new Date());
  if (stopped && !ballot) return stopped;

  return {
    ok: true,
    value: {
      pollId: String(poll.id),
      titleZh: poll.title_zh,
      titleEn: poll.title_en,
      descriptionZh: poll.description_zh,
      descriptionEn: poll.description_en,
      maxChoices: poll.max_choices,
      mustFill: poll.must_fill === 1,
      allowBlank: poll.allow_blank === 1,
      pageLimitMinutes: poll.page_limit_minutes,
      options: orderedOptions(await loadOptions(pollId), poll.random_order === 1),
      votedAt: ballot ? iso(ballot.submitted_at) : null,
    },
  };
}

// 校驗值的組成照 NFR-02：這場選舉、所選項、本張票的一段隨機數、上一張的校驗值。
// 刻意不含帳戶，避免有人拿帳戶去反推某一張票是誰投的。
function checkValueOf(
  prev: string | null,
  pollId: string,
  optionIds: string[],
  nonce: string,
): string {
  const parts = [prev ?? "", pollId, [...optionIds].sort().join(","), nonce];
  return createHash("sha256").update(parts.join("|")).digest("hex");
}

export async function castBallot(
  accountId: number,
  pollId: string,
  optionIds: string[],
): Promise<Success<BallotReceipt> | Failure> {
  const poll = await loadPoll(pollId);
  if (!poll) return fail(404, "not_found", "找不到此項目。", "This item was not found.");

  const stopped = notOpenReason(poll, new Date());
  if (stopped) return stopped;

  const locked = await timeoutLocked(accountId, pollId);
  if (locked) return locked;

  if (await pageExpired(accountId, pollId, poll.page_limit_minutes)) {
    return fail(
      403,
      "page_time_expired",
      "這一頁已經超過時限，請返回表決列表重新開始。",
      "This ballot page has timed out. Return to the list and start again.",
    );
  }

  const barred = await voterBarred(accountId, poll, true);
  if (barred) return barred;

  const options = await loadOptions(pollId);
  const known = new Set(options.map((option) => option.id));
  const unique = [...new Set(optionIds)];
  if (unique.length !== optionIds.length) {
    return fail(400, "ballot_duplicate_choice", "同一位人士只能選一次。", "Each person can be chosen once.");
  }
  for (const id of unique) {
    if (!known.has(id)) {
      return fail(400, "ballot_unknown_choice", "選票上有不屬於這一場的選項。", "The ballot contains a choice that is not in this election.");
    }
  }

  const maxChoices = poll.max_choices;
  const mustFill = poll.must_fill === 1;
  const allowBlank = poll.allow_blank === 1;
  if (unique.length === 0) {
    if (mustFill || !allowBlank) {
      return fail(400, "ballot_nothing_chosen", "這一場不能投空白票，請至少選一人。", "This election does not allow a blank ballot. Choose at least one person.");
    }
  } else if (mustFill && unique.length !== maxChoices) {
    return fail(400, "ballot_wrong_count", `這一場要選 ${maxChoices} 人。`, `Choose ${maxChoices} people in this election.`);
  } else if (unique.length > maxChoices) {
    return fail(400, "ballot_wrong_count", `這一場最多選 ${maxChoices} 人。`, `Choose at most ${maxChoices} people in this election.`);
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    // 選票表只可插入（NFR-02），所以鎖的是場次那一行：同一場的提交會排隊，
    // 校驗值鏈因此不會分叉，而應用帳戶仍然改不了選票。
    await connection.query<RowDataPacket[]>("SELECT id FROM elections WHERE id = ? FOR UPDATE", [pollId]);
    const [existing] = await connection.query<RowDataPacket[]>(
      "SELECT id FROM ballots WHERE election_id = ? AND account_id = ?",
      [pollId, accountId],
    );
    if (existing.length > 0) {
      await connection.rollback();
      return fail(409, "already_voted", "你已經投過這一場，不能重投。", "You have already voted in this election.");
    }
    const [previous] = await connection.query<RowDataPacket[]>(
      "SELECT check_value FROM ballots WHERE election_id = ? ORDER BY id DESC LIMIT 1",
      [pollId],
    );
    const prev = previous[0] ? String(previous[0].check_value) : null;
    const nonce = randomBytes(16).toString("hex");
    const check = checkValueOf(prev, pollId, unique, nonce);
    const receipt = randomBytes(8).toString("hex").toUpperCase();

    const [inserted] = await connection.query<ResultSetHeader>(
      `INSERT INTO ballots (election_id, account_id, receipt, submitted_at, prev_check, check_value, nonce)
       VALUES (?, ?, ?, UTC_TIMESTAMP(), ?, ?, ?)`,
      [pollId, accountId, receipt, prev, check, nonce],
    );
    for (const optionId of unique) {
      await connection.query("INSERT INTO ballot_choices (ballot_id, option_id) VALUES (?, ?)", [
        inserted.insertId,
        optionId,
      ]);
    }
    const [saved] = await connection.query<BallotRow[]>(
      "SELECT id, receipt, submitted_at FROM ballots WHERE id = ?",
      [inserted.insertId],
    );
    await connection.commit();
    const row = saved[0];
    if (!row) return fail(500, "ballot_not_saved", "未能記錄選票。", "The ballot was not recorded.");
    return {
      ok: true,
      value: {
        receipt: row.receipt,
        submittedAt: iso(row.submitted_at),
        options: options.filter((option) => unique.includes(option.id)),
      },
    };
  } catch (error) {
    await connection.rollback();
    const code = (error as { code?: string }).code;
    if (code === "ER_DUP_ENTRY") {
      return fail(409, "already_voted", "你已經投過這一場，不能重投。", "You have already voted in this election.");
    }
    throw error;
  } finally {
    connection.release();
  }
}

export async function readMyChoice(
  accountId: number,
  pollId: string,
  last4: string,
): Promise<Success<MyChoice> | Failure> {
  const poll = await loadPoll(pollId);
  if (!poll) return fail(404, "not_found", "找不到此項目。", "This item was not found.");

  const [attempts] = await pool.query<AttemptRow[]>(
    "SELECT fails, locked_until FROM choice_attempts WHERE account_id = ? AND election_id = ?",
    [accountId, pollId],
  );
  const attempt = attempts[0];
  if (attempt?.locked_until && new Date(attempt.locked_until) > new Date()) {
    return fail(
      403,
      "last4_locked",
      `後四位已經連續錯三次，停用至 ${hkClock(attempt.locked_until)} 為止。`,
      `Four digits were wrong three times in a row. This page is suspended until ${hkClock(attempt.locked_until)}.`,
    );
  }

  const [accounts] = await pool.query<RowDataPacket[]>("SELECT hkid FROM accounts WHERE id = ?", [accountId]);
  const hkid = accounts[0] ? String(accounts[0].hkid) : "";
  // The stored value is formatted as A123456(7); the check character is not a digit the voter types.
  const digits = hkid.replace(/\(.*\)\s*$/, "").replace(/\D/g, "");
  const matches = last4.replace(/\D/g, "").length === 4 && digits.endsWith(last4.replace(/\D/g, ""));
  if (!matches) {
    const fails = (attempt?.fails ?? 0) + 1;
    if (fails >= LAST4_LIMIT) {
      await pool.query(
        `INSERT INTO choice_attempts (account_id, election_id, fails, locked_until)
         VALUES (?, ?, 0, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE))
         ON DUPLICATE KEY UPDATE fails = 0, locked_until = DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? MINUTE)`,
        [accountId, pollId, LAST4_MINUTES, LAST4_MINUTES],
      );
      return fail(
        403,
        "last4_locked",
        `後四位連續錯三次，停用 ${LAST4_MINUTES} 分鐘。請稍後再試。`,
        `Four digits were wrong three times in a row. Try again in ${LAST4_MINUTES} minutes.`,
      );
    }
    await pool.query(
      `INSERT INTO choice_attempts (account_id, election_id, fails) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE fails = ?`,
      [accountId, pollId, fails, fails],
    );
    return fail(400, "last4_wrong", "後四位不正確。", "The last four digits are not correct.");
  }

  if (attempt) {
    await pool.query("DELETE FROM choice_attempts WHERE account_id = ? AND election_id = ?", [accountId, pollId]);
  }

  const [ballots] = await pool.query<BallotRow[]>(
    "SELECT id, receipt, submitted_at FROM ballots WHERE election_id = ? AND account_id = ?",
    [pollId, accountId],
  );
  const ballot = ballots[0];
  if (!ballot) {
    return fail(404, "no_ballot", "你在這一場沒有選票。", "You have no ballot in this election.");
  }
  const [chosen] = await pool.query<RowDataPacket[]>(
    `SELECT o.id, o.seq, o.name_zh, o.name_en, o.summary_zh, o.summary_en
     FROM ballot_choices c
     INNER JOIN poll_options o ON o.id = c.option_id
     WHERE c.ballot_id = ? ORDER BY o.seq, o.id`,
    [ballot.id],
  );
  return {
    ok: true,
    value: {
      submittedAt: iso(ballot.submitted_at),
      options: (chosen as OptionRow[]).map(optionOf),
    },
  };
}
