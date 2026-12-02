import type { RowDataPacket } from "mysql2/promise";
import type { ApiErrorBody, ConsolePollDisplayResult, ConsolePublishResult, PollTotals } from "@emvs/shared";
import { maintenancePool, pool } from "../db/pool.js";
import { syncElectionStatus } from "../services/electionStatus.js";
import type { WriteFailure } from "./state.js";

/**
 * 合计与公布，见 TL-07。合计只算已提交的选票；未公布时只有管理员看得到。
 */

const pollNotFound: ApiErrorBody = {
  code: "poll_not_found",
  messageZh: "找不到這一場。",
  messageEn: "That election was not found.",
};

const resultsNotPublished: ApiErrorBody = {
  code: "results_not_published",
  messageZh: "結果尚未公布。",
  messageEn: "The results have not been published yet.",
};

const notClosed: ApiErrorBody = {
  code: "poll_not_closed",
  messageZh: "只有已截止、已結束或已確認的場次可以公布結果。",
  messageEn: "Only a closed, ended or confirmed election can publish its results.",
};

/** 管理員看得到未公布的合計；場次設定允許時，已投票的選民也看得到；其餘人要等公布，見 TL-07、FR-25。 */
export async function readTotals(
  pollId: string,
  admin: boolean,
  accountId?: number,
): Promise<WriteFailure | PollTotals> {
  await syncElectionStatus(pollId);
  const [polls] = await pool.query<RowDataPacket[]>(
    "SELECT id, results_published_at, results_display, show_totals_to_voters FROM elections WHERE id = ?",
    [pollId],
  );
  const poll = polls[0];
  if (!poll) return { status: 404, body: pollNotFound };

  const published = poll.results_published_at !== null;
  if (!published && !admin) {
    // FR-25：預設不向已投票的人顯示；只有該場開啟設定時才顯示。
    if (!accountId || !poll.show_totals_to_voters) return { status: 403, body: resultsNotPublished };
    const [mine] = await pool.query<RowDataPacket[]>(
      "SELECT id FROM ballots WHERE election_id = ? AND account_id = ? LIMIT 1",
      [pollId, accountId],
    );
    if (mine.length === 0) return { status: 403, body: resultsNotPublished };
  }

  const [options] = await pool.query<RowDataPacket[]>(
    `SELECT o.id, o.name_zh, o.name_en,
            (SELECT COUNT(*)
               FROM ballot_choices bc
               JOIN ballots b ON b.id = bc.ballot_id
              WHERE bc.option_id = o.id AND b.election_id = o.election_id) AS total
       FROM poll_options o
      WHERE o.election_id = ?
      ORDER BY o.seq, o.id`,
    [pollId],
  );
  const [counts] = await pool.query<RowDataPacket[]>(
    "SELECT COUNT(*) AS total FROM ballots WHERE election_id = ?",
    [pollId],
  );

  return {
    pollId: String(poll.id),
    published,
    display: poll.results_display === "percent" ? "percent" : "count",
    totalBallots: Number(counts[0]?.total ?? 0),
    options: options.map((row) => ({
      optionId: String(row.id),
      nameZh: row.name_zh === null ? null : String(row.name_zh),
      nameEn: String(row.name_en),
      count: Number(row.total ?? 0),
    })),
  };
}

/** 公布或撤回公布；只有已截止、已结束或已确认的场次可以公布。 */
export async function publishResults(
  adminId: number,
  pollId: string,
  publish: boolean,
): Promise<WriteFailure | ConsolePublishResult> {
  // 公布与记录同一次写入：记录写不进去，公布就不生效（FR-62）。
  const connection = await maintenancePool.getConnection();
  try {
    await connection.beginTransaction();
    const [polls] = await connection.query<RowDataPacket[]>(
      "SELECT id, status, title_zh, title_en FROM elections WHERE id = ? FOR UPDATE",
      [pollId],
    );
    const poll = polls[0];
    if (!poll) {
      await connection.rollback();
      return { status: 404, body: pollNotFound };
    }

    const status = String(poll.status);
    if (publish && status !== "closed" && status !== "ended" && status !== "confirmed") {
      await connection.rollback();
      return { status: 409, body: notClosed };
    }

    await connection.query(
      publish
        ? "UPDATE elections SET results_published_at = UTC_TIMESTAMP() WHERE id = ?"
        : "UPDATE elections SET results_published_at = NULL WHERE id = ?",
      [pollId],
    );
    await connection.query(
      `INSERT INTO operation_logs
         (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
       VALUES ('admin', ?, 'console_publish_results', 'election', ?, ?, ?)`,
      [
        adminId,
        pollId,
        publish
          ? `操作台：公布場次 #${String(poll.id)}『${String(poll.title_zh)}』的結果`
          : `操作台：撤回場次 #${String(poll.id)}『${String(poll.title_zh)}』的結果公布`,
        publish
          ? `Console: published the results of election #${String(poll.id)} "${String(poll.title_en)}"`
          : `Console: withdrew the published results of election #${String(poll.id)} "${String(poll.title_en)}"`,
      ],
    );

    const [after] = await connection.query<RowDataPacket[]>(
      "SELECT results_published_at FROM elections WHERE id = ?",
      [pollId],
    );
    const publishedAt = after[0]?.results_published_at ?? null;
    await connection.commit();
    return {
      ok: true,
      pollId: String(poll.id),
      published: publishedAt !== null,
      publishedAt: publishedAt ? new Date(publishedAt as Date).toISOString() : null,
    };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

/** 合计表对外显示票数还是百分比；只改显示方式，不动票数，见 TL-07。 */
export async function setDisplay(
  adminId: number,
  pollId: string,
  display: "count" | "percent",
): Promise<WriteFailure | ConsolePollDisplayResult> {
  const [polls] = await pool.query<RowDataPacket[]>(
    "SELECT id, title_zh, title_en FROM elections WHERE id = ?",
    [pollId],
  );
  const poll = polls[0];
  if (!poll) return { status: 404, body: pollNotFound };

  const connection = await maintenancePool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query("UPDATE elections SET results_display = ? WHERE id = ?", [
      display,
      pollId,
    ]);
    await connection.query(
      `INSERT INTO operation_logs
         (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
       VALUES ('admin', ?, 'console_poll_display', 'election', ?, ?, ?)`,
      [
        adminId,
        pollId,
        `操作台：把場次 #${String(poll.id)}『${String(poll.title_zh)}』的合計改為顯示${
          display === "percent" ? "百分比" : "票數"
        }`,
        `Console: set the totals of election #${String(poll.id)} "${String(poll.title_en)}" to show ${
          display === "percent" ? "percentages" : "vote counts"
        }`,
      ],
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  return { ok: true, pollId: String(poll.id), display };
}
