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
 * 操作台分区三的三级重置，见 TL-06。
 * 应用账户没有删改选票与记录的权限（NFR-02），所以这里一律用维护账户，每个动作一个事务。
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

/** mysql2 会把数组展开成逗号分隔的清单，空清单就直接跳过，不要拼出 IN ()。 */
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

/** 清掉指向被删对象的操作记录；各种对象的编号各自编号，所以要按类别分别删，不能混成一个清单。 */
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
 * 清掉一场的全部内容：选票与选择、选项、政纲、参选申请、挂在这一场的社区近况，
 * 以及指向这些对象的评议与操作记录。场次本身由调用方删或保留。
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
  // choice_attempts 有指向场次的外键，不先删就删不了场次。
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

/** 全局重置要按外键次序清掉这些表；场次与外键指向它的表必须排在它前面。 */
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
 * 所有场次、选票、记录回到最初；替身账户删掉再按模型重建，系统管理员（administrators 表）
 * 与 .env 配置都不动。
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
      "操作台：全局重置資料",
      "Console: reset all data",
    );
    return { ok: true, polls, accounts };
  });
}

/** 清空一场：连场次、选项、政纲、参选申请一起删，只留全局记录以外的东西。 */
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
      `操作台：清空場次 #${poll.id}『${poll.titleZh}』`,
      `Console: cleared election #${poll.id} "${poll.titleEn}"`,
    );
    return null;
  });
}

/** 只清一场的票：场次与选项不动，票与选择一起删。 */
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
      `操作台：清空場次 #${poll.id}『${poll.titleZh}』的選票`,
      `Console: cleared the ballots of election #${poll.id} "${poll.titleEn}"`,
    );
    return { ok: true, pollId: poll.id, removed };
  });
}
