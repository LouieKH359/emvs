import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type {
  AccountGroupKey,
  ApiErrorBody,
  ConsoleAccountState,
  ConsoleAddressInput,
  ConsoleCanVote,
  ConsoleCandidacy,
  ConsolePollVote,
  ConsoleRegistrationInput,
  ConsoleRoleInput,
  ConsoleState,
  ElectionStatus,
} from "@emvs/shared";
import { constituencyByCode, constituenciesOfDistrict, districtByCode } from "@emvs/shared";
import { maintenancePool, pool } from "../db/pool.js";

/** 分區一的寫入出錯時，路由照這裡的狀態碼與文字回應。 */
export type WriteFailure = { status: number; body: ApiErrorBody };

const NO_VOTE_NOW: ConsoleCanVote = {
  ok: true,
  reasonZh: "現在沒有進行中的投票",
  reasonEn: "There is no vote in progress now.",
};

const CAN_VOTE_NOW: ConsoleCanVote = {
  ok: true,
  reasonZh: "現在可以投票",
  reasonEn: "You can vote now.",
};

const SIGN_IN_FIRST: ConsoleCanVote = {
  ok: false,
  reasonZh: "請先登入",
  reasonEn: "Sign in first.",
};

const ADMIN_NO_VOTE: ConsoleCanVote = {
  ok: false,
  reasonZh: "系統管理員身分不能投票",
  reasonEn: "The administrator identity cannot vote.",
};

const REGISTRATION_UNCONFIRMED: ConsoleCanVote = {
  ok: false,
  reasonZh: "請先完成選民登記核對",
  reasonEn: "Confirm your voter registration check first.",
};

const ADDRESS_NOT_APPROVED: ConsoleCanVote = {
  ok: false,
  reasonZh: "住址尚未審核通過",
  reasonEn: "Your address has not been approved.",
};

type PollRow = RowDataPacket & {
  id: string;
  title_zh: string;
  status: ElectionStatus;
  category: string;
  district_code: string | null;
};

/** 正在投票的場次：與 services/ballots.ts 的 notOpenReason 用同一組條件。 */
async function livePolls(): Promise<PollRow[]> {
  const [rows] = await pool.query<PollRow[]>(
    `SELECT id, title_zh, status, category, district_code
       FROM elections
      WHERE status = 'voting'
        AND voting_opens_at <= UTC_TIMESTAMP()
        AND voting_closes_at >= UTC_TIMESTAMP()
      ORDER BY voting_closes_at, id`,
  );
  return rows;
}

/** 未登入或管理員：只有真的有場次正在投票時，才說不能投。 */
function canVoteWithoutAccount(live: PollRow[], admin: boolean): ConsoleCanVote {
  if (live.length === 0) return NO_VOTE_NOW;
  return admin ? ADMIN_NO_VOTE : SIGN_IN_FIRST;
}

/** 與 voterBarred() 同一個次序：先看登記核對，再看住址（只限按區的場次）。 */
function canVoteFor(
  live: PollRow[],
  registration: "none" | "pending" | "confirmed",
  addressStatus: "pending" | "approved" | "rejected",
): ConsoleCanVote {
  if (live.length === 0) return NO_VOTE_NOW;
  if (registration === "pending") return REGISTRATION_UNCONFIRMED;
  const byDistrict = live.some((poll) => poll.category === "district_council" || poll.district_code !== null);
  if (byDistrict && addressStatus !== "approved") return ADDRESS_NOT_APPROVED;
  return CAN_VOTE_NOW;
}

type AccountRow = RowDataPacket & {
  id: string | number;
  name_zh: string | null;
  name_en: string;
  hkid: string;
  address_status: "pending" | "approved" | "rejected";
  district_code: string | null;
  constituency_code: string | null;
  iam_bound: number;
  role_key: AccountGroupKey | null;
  level: number | null;
  title_zh: string | null;
  title_en: string | null;
  expires_at: Date | null;
};

/** 身分證號碼只露前五位與括號內一位，形如 A1234***(7)。 */
export function maskHkid(hkid: string): string {
  const text = hkid.trim();
  const match = /^(.+?)\((.+)\)$/.exec(text);
  const body = match ? match[1] : text;
  const check = match ? match[2] : "";
  const head = body.slice(0, 5);
  return check ? `${head}***(${check})` : `${head}***`;
}

function isoDate(value: Date | string | null): string | null {
  if (!value) return null;
  return new Date(value).toISOString().slice(0, 10);
}

/** 最新一條仍在開放中的登記核對與本帳戶的確認紀錄；與投票時的判斷一致（已截止的核對不再擋人）。 */
async function latestRegistration(accountId: number): Promise<{
  status: "none" | "pending" | "confirmed";
}> {
  const [checks] = await pool.query<RowDataPacket[]>(
    "SELECT id FROM registration_checks WHERE closes_at > UTC_TIMESTAMP() ORDER BY id DESC LIMIT 1",
  );
  const checkId = checks[0]?.id;
  if (checkId === undefined) return { status: "none" };
  const [done] = await pool.query<RowDataPacket[]>(
    "SELECT id FROM registration_confirmations WHERE check_id = ? AND account_id = ?",
    [checkId, accountId],
  );
  return { status: done[0] ? "confirmed" : "pending" };
}

async function latestCandidacy(accountId: number): Promise<ConsoleCandidacy | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT p.id AS poll_id, p.title_zh, c.status
       FROM candidacy_applications c
       JOIN elections p ON p.id = c.election_id
      WHERE c.account_id = ?
      ORDER BY c.id DESC
      LIMIT 1`,
    [accountId],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    pollId: String(row.poll_id),
    pollTitleZh: String(row.title_zh),
    status: row.status as ConsoleCandidacy["status"],
  };
}

async function votesOf(accountId: number): Promise<ConsolePollVote[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT p.id AS poll_id, p.title_zh, p.status, b.id AS ballot_id
       FROM elections p
       LEFT JOIN ballots b ON b.election_id = p.id AND b.account_id = ?
      WHERE p.status <> 'draft'
      ORDER BY p.voting_opens_at DESC, p.id DESC`,
    [accountId],
  );
  return rows.map((row) => ({
    pollId: String(row.poll_id),
    titleZh: String(row.title_zh),
    status: row.status as ElectionStatus,
    voted: row.ballot_id !== null,
  }));
}

async function readAccountState(accountId: number): Promise<ConsoleState> {
  const [rows] = await pool.query<AccountRow[]>(
    `SELECT a.id, a.name_zh, a.name_en, a.hkid, a.address_status, a.district_code,
            a.constituency_code, a.iam_bound,
            r.role_key, r.level, r.title_zh, r.title_en, r.expires_at
       FROM accounts a
       LEFT JOIN account_roles r ON r.account_id = a.id
      WHERE a.id = ?`,
    [accountId],
  );
  const row = rows[0];
  if (!row) {
    // 會話指向的帳戶已經不在，當作未登入。
    return {
      signedIn: false,
      kind: "none",
      account: null,
      admin: null,
      canVote: canVoteWithoutAccount(await livePolls(), false),
    };
  }

  const district = row.district_code ? districtByCode(row.district_code) : null;
  const constituency = row.constituency_code ? constituencyByCode(row.constituency_code) : null;
  const [registration, candidacy, votes, live] = await Promise.all([
    latestRegistration(accountId),
    latestCandidacy(accountId),
    votesOf(accountId),
    livePolls(),
  ]);
  const expiresAt = row.expires_at ? new Date(row.expires_at) : null;

  const account: ConsoleAccountState = {
    id: String(row.id),
    nameZh: row.name_zh,
    nameEn: row.name_en,
    hkid: row.hkid,
    hkidMasked: maskHkid(row.hkid),
    group: {
      key: row.role_key ?? "general",
      level: row.level === null ? null : Number(row.level),
      titleZh: row.title_zh,
      titleEn: row.title_en,
      paused: expiresAt !== null && expiresAt.getTime() <= Date.now(),
      expiresAt: isoDate(row.expires_at),
    },
    registration: registration.status,
    addressStatus: row.address_status,
    districtZh: district?.zh ?? null,
    constituencyZh: constituency?.zh ?? null,
    iamBound: row.iam_bound === 1,
    candidacy,
    votes,
  };

  return {
    signedIn: true,
    kind: "account",
    account,
    admin: null,
    canVote: canVoteFor(live, account.registration, account.addressStatus),
  };
}

async function readAdminState(adminId: number): Promise<ConsoleState> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT account_name FROM administrators WHERE id = ?",
    [adminId],
  );
  const row = rows[0];
  if (!row) {
    return {
      signedIn: false,
      kind: "none",
      account: null,
      admin: null,
      canVote: canVoteWithoutAccount(await livePolls(), false),
    };
  }
  return {
    signedIn: true,
    kind: "admin",
    account: null,
    admin: { accountName: String(row.account_name) },
    canVote: canVoteWithoutAccount(await livePolls(), true),
  };
}

export async function readConsoleState(
  accountId: number | undefined,
  adminId: number | undefined,
): Promise<ConsoleState> {
  if (adminId) return readAdminState(adminId);
  if (accountId) return readAccountState(accountId);
  return {
    signedIn: false,
    kind: "none",
    account: null,
    admin: null,
    canVote: canVoteWithoutAccount(await livePolls(), false),
  };
}

/** 五個寫入端點共用：操作記錄一律當成一般帳戶自己的動作。 */
async function logConsole(
  accountId: number,
  action: string,
  detailZh: string,
  detailEn: string,
): Promise<void> {
  await maintenancePool.query(
    `INSERT INTO operation_logs
       (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
     VALUES ('account', ?, ?, 'account', ?, ?, ?)`,
    [accountId, action, accountId, detailZh, detailEn],
  );
}

async function openCheckId(): Promise<number | null> {
  const [rows] = await maintenancePool.query<RowDataPacket[]>(
    "SELECT id FROM registration_checks WHERE closes_at > UTC_TIMESTAMP() ORDER BY id DESC LIMIT 1",
  );
  return rows[0] ? Number(rows[0].id) : null;
}

async function latestCheckId(): Promise<number | null> {
  const [rows] = await maintenancePool.query<RowDataPacket[]>(
    "SELECT id FROM registration_checks ORDER BY id DESC LIMIT 1",
  );
  return rows[0] ? Number(rows[0].id) : null;
}

/** 確保有一條未截止的核對；沒有的話開一條十四天的，與 auth/registrationCheck.ts 一致。 */
async function ensureOpenCheckId(): Promise<number> {
  const current = await openCheckId();
  if (current !== null) return current;
  const [result] = await maintenancePool.query<ResultSetHeader>(
    "INSERT INTO registration_checks (closes_at) VALUES (DATE_ADD(UTC_TIMESTAMP(), INTERVAL 14 DAY))",
  );
  return Number(result.insertId);
}

export async function setRegistration(
  accountId: number,
  status: ConsoleRegistrationInput["status"],
): Promise<WriteFailure | null> {
  if (status === "confirmed") {
    const checkId = await ensureOpenCheckId();
    // 已經確認過就不要再插一條，registration_confirmations 有 (check_id, account_id) 唯一鍵。
    await maintenancePool.query(
      "INSERT IGNORE INTO registration_confirmations (check_id, account_id) VALUES (?, ?)",
      [checkId, accountId],
    );
    await logConsole(
      accountId,
      "console_registration_set",
      "操作台：把選民登記核對改為已確認",
      "Console: set the voter registration check to confirmed",
    );
    return null;
  }

  if (status === "pending") {
    // 投票時看的是最新一條核對，不論它是否已經截止。
    const checkId = await latestCheckId();
    if (checkId !== null) {
      await maintenancePool.query(
        "DELETE FROM registration_confirmations WHERE check_id = ? AND account_id = ?",
        [checkId, accountId],
      );
    }
    await logConsole(
      accountId,
      "console_registration_set",
      "操作台：把選民登記核對改為未完成",
      "Console: set the voter registration check to pending",
    );
    return null;
  }

  await maintenancePool.query(
    "INSERT INTO registration_checks (closes_at) VALUES (DATE_ADD(UTC_TIMESTAMP(), INTERVAL 3 DAY))",
  );
  await logConsole(
    accountId,
    "console_registration_set",
    "操作台：開放一條三天後截止的選民登記核對",
    "Console: opened a voter registration check that closes in three days",
  );
  return null;
}

export async function setAddress(
  accountId: number,
  status: ConsoleAddressInput["status"],
): Promise<WriteFailure | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT district_code, constituency_code FROM accounts WHERE id = ?",
    [accountId],
  );
  const row = rows[0];
  if (!row) {
    return {
      status: 404,
      body: { code: "account_not_found", messageZh: "找不到這個帳戶。", messageEn: "That account was not found." },
    };
  }

  let constituencyCode: string | null = (row.constituency_code as string | null) ?? null;
  if (status === "approved" && !constituencyCode) {
    const districtCode = row.district_code as string | null;
    if (districtCode) {
      // 住址通過而地方選區留空時，取所屬區的第一個地方選區，見 FR-55。
      constituencyCode = constituenciesOfDistrict(districtCode)[0]?.code ?? null;
    }
  }

  await maintenancePool.query(
    "UPDATE accounts SET address_status = ?, constituency_code = ? WHERE id = ?",
    [status, constituencyCode, accountId],
  );
  const [labelZh, labelEn] =
    status === "approved"
      ? ["已通過", "approved"]
      : status === "rejected"
        ? ["已拒絕", "rejected"]
        : ["待審核", "pending"];
  await logConsole(
    accountId,
    "console_address_set",
    `操作台：把住址審核改為${labelZh}`,
    `Console: set the address review to ${labelEn}`,
  );
  return null;
}

/** 一個帳戶同時只有一個組別：整行換掉，見 FR-59、FR-71。 */
export async function setRole(
  accountId: number,
  input: ConsoleRoleInput,
): Promise<WriteFailure | null> {
  const { role } = input;
  let level: number | null = null;
  let titleZh = input.titleZh?.trim() || null;
  let titleEn = input.titleEn?.trim() || null;

  if (role === "reviewer") {
    if (input.level !== 1 && input.level !== 2 && input.level !== 3) {
      return {
        status: 400,
        body: { code: "review_level_required", messageZh: "請選擇審核級別。", messageEn: "Choose a reviewer level." },
      };
    }
    level = input.level;
  }

  if (role === "government_official" && !titleZh) {
    return {
      status: 400,
      body: { code: "title_required", messageZh: "政府官員要填職位。", messageEn: "A government official needs a post title." },
    };
  }
  if (role === "chief_executive" || role === "legislative_council") {
    titleZh = role === "chief_executive" ? "行政長官" : "立法會議員";
    titleEn = role === "chief_executive" ? "Chief Executive" : "Legislative Council member";
  }

  let expiresAt: string | null = null;
  if (input.expiresAt) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.expiresAt)) {
      return {
        status: 400,
        body: { code: "expiry_invalid", messageZh: "有效期格式不正確。", messageEn: "The expiry date is not valid." },
      };
    }
    expiresAt = `${input.expiresAt} 23:59:59`;
  }

  const connection = await maintenancePool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query("DELETE FROM account_roles WHERE account_id = ?", [accountId]);
    if (role !== "none") {
      await connection.query(
        `INSERT INTO account_roles (account_id, role_key, level, title_zh, title_en, expires_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [accountId, role, level, titleZh, titleEn, expiresAt],
      );
    }
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  await logConsole(
    accountId,
    "console_role_set",
    role === "none" ? "操作台：移除帳戶的功能組別" : `操作台：把帳戶組別改為 ${role}`,
    role === "none" ? "Console: removed the account group" : `Console: set the account group to ${role}`,
  );
  return null;
}

/** 只准解綁，見 FR-47。 */
export async function clearBinding(accountId: number): Promise<WriteFailure | null> {
  await maintenancePool.query("UPDATE accounts SET iam_bound = 0 WHERE id = ?", [accountId]);
  // iam_smart_challenges 只有 token，沒有帳戶欄，所以按「綁定用途、尚未掃描」清掉未完成的一步。
  await maintenancePool.query(
    "DELETE FROM iam_smart_challenges WHERE purpose = 'bind' AND status = 'waiting'",
  );
  await logConsole(
    accountId,
    "console_binding_cleared",
    "操作台：解除智方便綁定，並清掉未完成的綁定二維碼",
    "Console: cleared the iAM Smart binding and any unfinished binding code",
  );
  return null;
}

/** 清掉本帳戶在一場選舉的選票與選擇，見 TL-01；會影響 NFR-02 的校驗鏈。 */
export async function clearBallot(
  accountId: number,
  pollId: string,
): Promise<WriteFailure | null> {
  const [polls] = await pool.query<RowDataPacket[]>("SELECT id, title_zh FROM elections WHERE id = ?", [
    pollId,
  ]);
  const poll = polls[0];
  if (!poll) {
    return {
      status: 404,
      body: { code: "poll_not_found", messageZh: "找不到這一場。", messageEn: "That election was not found." },
    };
  }

  const connection = await maintenancePool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query(
      `DELETE bc FROM ballot_choices bc
         JOIN ballots b ON b.id = bc.ballot_id
        WHERE b.election_id = ? AND b.account_id = ?`,
      [pollId, accountId],
    );
    await connection.query("DELETE FROM ballots WHERE election_id = ? AND account_id = ?", [
      pollId,
      accountId,
    ]);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  await logConsole(
    accountId,
    "console_ballot_cleared",
    `操作台：清掉「${String(poll.title_zh)}」的投票紀錄`,
    `Console: cleared the ballot for "${String(poll.title_zh)}"`,
  );
  return null;
}
