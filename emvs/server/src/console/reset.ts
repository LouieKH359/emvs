import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import type {
  ApiErrorBody,
  ConsoleGlobalResetResult,
  ConsoleVotesClearedResult,
} from "@emvs/shared";
import { maintenancePool } from "../db/pool.js";
import { ROLE_SEEDS, ensureSeedRole, seedHkid, standInAccount } from "./seeds.js";
import type { WriteFailure } from "./state.js";

/**
 * 操作枱分區三的三級重置，見 TL-06。
 * 應用帳戶沒有刪改選票與記錄的權限（NFR-02），所以這裡一律用維護帳戶，每個動作一個事務。
 */

const pollNotFound: ApiErrorBody = {
  code: "poll_not_found",
  messageZh: "找不到這一場。",
  messageEn: "That election was not found.",
};

type PollTitle = { id: string; titleZh: string; titleEn: string };

async function inTransaction<T>(run: (connection: PoolConnection) => Promise<T>): Promise<T> {
  const connection = await maintenancePool.getConnection();
  try {
    await connection.beginTransaction();
    const value = await run(connection);
    await connection.commit();
    return value;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

/** mysql2 會把數組展開成逗號分隔的清單，空清單就直接跳過，不要拼出 IN ()。 */
async function deleteWhere(
  connection: PoolConnection,
  sql: string,
  ids: (string | number)[],
): Promise<void> {
  if (ids.length === 0) return;
  await connection.query(sql, [ids]);
}

async function lockPoll(connection: PoolConnection, pollId: string): Promise<PollTitle | null> {
  const [rows] = await connection.query<RowDataPacket[]>(
    "SELECT id, title_zh, title_en FROM elections WHERE id = ? FOR UPDATE",
    [pollId],
  );
  const row = rows[0];
  if (!row) return null;
  return { id: String(row.id), titleZh: String(row.title_zh), titleEn: String(row.title_en) };
}

type LogKind = "election" | "candidacy" | "notice" | "manifesto";

/** 清掉指向被刪對象的操作記錄；各種對象的編號各自編號，所以要按類別分別刪，不能混成一個清單。 */
async function deleteLogsFor(
  connection: PoolConnection,
  kind: LogKind,
  ids: (string | number)[],
): Promise<void> {
  if (ids.length === 0) return;
  await connection.query("DELETE FROM operation_logs WHERE target_kind = ? AND target_id IN (?)", [
    kind,
    ids,
  ]);
}

async function logReset(
  connection: PoolConnection,
  adminId: number,
  action: string,
  targetKind: string,
  targetId: string | null,
  detailZh: string,
  detailEn: string,
): Promise<void> {
  await connection.query(
    `INSERT INTO operation_logs
       (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
     VALUES ('admin', ?, ?, ?, ?, ?, ?)`,
    [adminId, action, targetKind, targetId, detailZh, detailEn],
  );
}

async function idsOf(
  connection: PoolConnection,
  sql: string,
  pollId: string,
): Promise<number[]> {
  const [rows] = await connection.query<RowDataPacket[]>(sql, [pollId]);
  return rows.map((row) => Number(row.id));
}

/**
 * 清掉一場的全部內容：選票與選擇、選項、政綱、參選申請、掛在這一場的社區近況，
 * 以及指向這些對象的評議與操作記錄。場次本身由調用方刪或保留。
 */
export async function clearPollContents(
  connection: PoolConnection,
  pollId: string,
): Promise<void> {
  const candidacyIds = await idsOf(
    connection,
    "SELECT id FROM candidacy_applications WHERE election_id = ?",
    pollId,
  );
  const manifestoIds = await idsOf(
    connection,
    "SELECT id FROM manifestos WHERE election_id = ?",
    pollId,
  );
  const updateIds = await idsOf(
    connection,
    "SELECT id FROM community_updates WHERE election_id = ?",
    pollId,
  );

  await connection.query(
    `DELETE bc FROM ballot_choices bc
       JOIN ballots b ON b.id = bc.ballot_id
      WHERE b.election_id = ?`,
    [pollId],
  );
  await connection.query("DELETE FROM ballots WHERE election_id = ?", [pollId]);
  // choice_attempts 有指向場次的外鍵，不先刪就刪不了場次。
  await connection.query("DELETE FROM choice_attempts WHERE election_id = ?", [pollId]);
  await connection.query("DELETE FROM poll_options WHERE election_id = ?", [pollId]);
  await connection.query("DELETE FROM manifestos WHERE election_id = ?", [pollId]);
  await connection.query("DELETE FROM candidacy_applications WHERE election_id = ?", [pollId]);
  await connection.query("DELETE FROM community_updates WHERE election_id = ?", [pollId]);

  await deleteWhere(
    connection,
    "DELETE FROM review_actions WHERE item_kind = 'candidacy' AND item_id IN (?)",
    candidacyIds,
  );
  await deleteWhere(
    connection,
    "DELETE FROM review_actions WHERE item_kind = 'update' AND item_id IN (?)",
    updateIds,
  );
  await connection.query("DELETE FROM review_actions WHERE item_kind = 'poll_text' AND item_id = ?", [
    pollId,
  ]);

  await deleteLogsFor(connection, "election", [pollId]);
  await deleteLogsFor(connection, "candidacy", candidacyIds);
  await deleteLogsFor(connection, "notice", updateIds);
  await deleteLogsFor(connection, "manifesto", manifestoIds);
}

/** 全局重置要按外鍵次序清掉這些表；場次與外鍵指向它的表必須排在它前面。 */
const GLOBAL_TABLES = [
  "ballot_choices",
  "ballots",
  "choice_attempts",
  "poll_options",
  "manifestos",
  "candidacy_applications",
  "community_updates",
  "elections",
  "announcements",
  "registration_confirmations",
  "registration_checks",
  "name_changes",
  "address_changes",
  "proof_files",
  "review_actions",
  "iam_smart_challenges",
  "operation_logs",
] as const;

/**
 * 所有場次、選票、記錄回到最初；替身帳戶刪掉再按模型重建，系統管理員（administrators 表）
 * 與 .env 配置都不動。
 */
export async function resetGlobal(adminId: number): Promise<ConsoleGlobalResetResult> {
  return inTransaction(async (connection) => {
    const [pollRows] = await connection.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM elections",
    );
    const polls = Number(pollRows[0]?.total ?? 0);

    for (const table of GLOBAL_TABLES) {
      await connection.query(`DELETE FROM ${table}`);
    }

    const seedHkids = Object.values(ROLE_SEEDS).map(seedHkid);
    const [seedRows] = await connection.query<RowDataPacket[]>(
      "SELECT id FROM accounts WHERE hkid_key IN (?)",
      [seedHkids],
    );
    const seedIds = seedRows.map((row) => Number(row.id));
    await deleteWhere(connection, "DELETE FROM browser_trusts WHERE account_id IN (?)", seedIds);
    await deleteWhere(connection, "DELETE FROM accounts WHERE id IN (?)", seedIds);

    let accounts = 0;
    for (const seed of Object.values(ROLE_SEEDS)) {
      const accountId = await standInAccount(connection, seed);
      await ensureSeedRole(connection, accountId, seed);
      accounts += 1;
    }

    await logReset(
      connection,
      adminId,
      "console_reset_global",
      "system",
      null,
      "操作枱：全局重置資料",
      "Console: reset all data",
    );
    return { ok: true, polls, accounts };
  });
}

/** 清空一場：連場次、選項、政綱、參選申請一起刪，只留全局記錄以外的東西。 */
export async function resetPoll(adminId: number, pollId: string): Promise<WriteFailure | null> {
  return inTransaction(async (connection) => {
    const poll = await lockPoll(connection, pollId);
    if (!poll) return { status: 404, body: pollNotFound };
    await clearPollContents(connection, pollId);
    await connection.query("DELETE FROM elections WHERE id = ?", [pollId]);
    await logReset(
      connection,
      adminId,
      "console_reset_poll",
      "election",
      null,
      `操作枱：清空場次 #${poll.id}『${poll.titleZh}』`,
      `Console: cleared election #${poll.id} "${poll.titleEn}"`,
    );
    return null;
  });
}

/** 只清一場的票：場次與選項不動，票與選擇一起刪。 */
export async function clearVotes(
  adminId: number,
  pollId: string,
): Promise<WriteFailure | ConsoleVotesClearedResult> {
  return inTransaction(async (connection) => {
    const poll = await lockPoll(connection, pollId);
    if (!poll) return { status: 404, body: pollNotFound };
    const [countRows] = await connection.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM ballots WHERE election_id = ?",
      [pollId],
    );
    const removed = Number(countRows[0]?.total ?? 0);
    await connection.query(
      `DELETE bc FROM ballot_choices bc
         JOIN ballots b ON b.id = bc.ballot_id
        WHERE b.election_id = ?`,
      [pollId],
    );
    await connection.query("DELETE FROM ballots WHERE election_id = ?", [pollId]);
    await logReset(
      connection,
      adminId,
      "console_clear_votes",
      "election",
      poll.id,
      `操作枱：清空場次 #${poll.id}『${poll.titleZh}』的選票`,
      `Console: cleared the ballots of election #${poll.id} "${poll.titleEn}"`,
    );
    return { ok: true, pollId: poll.id, removed };
  });
}
