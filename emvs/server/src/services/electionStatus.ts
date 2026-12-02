import { pool } from "../db/pool.js";

/**
 * FR-22：投票開始時間一到，狀態轉為投票中；截止時間一到，轉為已截止。
 * 法定場次要先確認參選人名單；未確認的留在未開始，由管理頁提示，不自動開票。
 * 只推進資料庫狀態，不改任何選票或設定。
 */
export async function syncElectionStatus(id: string): Promise<void> {
  await pool.query(
    `UPDATE elections
        SET status = 'voting'
      WHERE id = ? AND status = 'not_started'
        AND voting_opens_at <= UTC_TIMESTAMP() AND voting_closes_at > UTC_TIMESTAMP()
        AND (category = 'micro_poll' OR candidates_confirmed_at IS NOT NULL)`,
    [id],
  );
  await pool.query(
    `UPDATE elections
        SET status = 'closed'
      WHERE id = ? AND status = 'voting' AND voting_closes_at <= UTC_TIMESTAMP()`,
    [id],
  );
}
