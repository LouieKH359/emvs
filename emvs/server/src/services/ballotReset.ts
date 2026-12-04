import type { RowDataPacket } from "mysql2";
import { maintenancePool } from "../db/pool.js";

/**
 * 清空一場選舉的選票、選擇、後四位嘗試與頁面開啟時間。
 *
 * 為甚麼用維護連線：日常應用帳戶對 ballots、ballot_choices 沒有 DELETE 權限，
 * 這是 NFR-02 的保證。只有管理員明確按下「開始投票」或把已截止場次改回投票中，
 * 才由這裡以維護連線清票；正式上架後這個動作仍只會由管理員觸發。
 */
export async function clearElectionVotes(electionId: string): Promise<number> {
  const connection = await maintenancePool.getConnection();
  try {
    await connection.beginTransaction();
    const [counted] = await connection.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM ballots WHERE election_id = ?",
      [electionId],
    );
    const removed = Number(counted[0]?.total ?? 0);
    await connection.query(
      "DELETE bc FROM ballot_choices bc JOIN ballots b ON b.id = bc.ballot_id WHERE b.election_id = ?",
      [electionId],
    );
    await connection.query("DELETE FROM ballots WHERE election_id = ?", [electionId]);
    await connection.query("DELETE FROM choice_attempts WHERE election_id = ?", [electionId]);
    await connection.query("DELETE FROM ballot_page_opens WHERE election_id = ?", [electionId]);
    await connection.commit();
    return removed;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
