import type { RowDataPacket } from "mysql2/promise";
import type { AdminRecord } from "@emvs/shared";
import { pool } from "../db/pool.js";

const PAGE = 40;

type RecordRow = RowDataPacket & {
  id: string;
  actor_kind: "admin" | "account";
  actor_id: string;
  action: string;
  target_kind: string | null;
  target_id: string | null;
  detail_zh: string | null;
  detail_en: string | null;
  created_at: Date;
  actor_name_zh: string | null;
  actor_name_en: string | null;
};

export async function listRecords(page: number): Promise<{ items: AdminRecord[]; total: number }> {
  const offset = Math.max(0, page) * PAGE;
  const [rows] = await pool.query<RecordRow[]>(
    `SELECT l.id, l.actor_kind, l.actor_id, l.action, l.target_kind, l.target_id,
            l.detail_zh, l.detail_en, l.created_at,
            a.name_zh AS actor_name_zh, a.name_en AS actor_name_en
       FROM operation_logs l
       LEFT JOIN accounts a ON l.actor_kind = 'account' AND a.id = l.actor_id
      ORDER BY l.id DESC
      LIMIT ? OFFSET ?`,
    [PAGE, offset],
  );
  const [counts] = await pool.query<RowDataPacket[]>("SELECT COUNT(*) AS total FROM operation_logs");
  const items = rows.map((row) => ({
    id: String(row.id),
    actorKind: row.actor_kind,
    actorId: String(row.actor_id),
    // 管理員帳戶在 administrators 表，名稱另外一次查回來，見 attachAdminNames()。
    actorNameZh: row.actor_name_zh,
    actorNameEn: row.actor_name_en,
    action: row.action,
    targetKind: row.target_kind,
    targetId: row.target_id ? String(row.target_id) : null,
    detailZh: row.detail_zh,
    detailEn: row.detail_en,
    createdAt: row.created_at.toISOString(),
  }));
  await attachAdminNames(items);
  return { items, total: Number(counts[0]?.total ?? 0) };
}

async function attachAdminNames(items: AdminRecord[]): Promise<void> {
  const missing = [
    ...new Set(items.filter((item) => item.actorKind === "admin" && !item.actorNameEn).map((item) => item.actorId)),
  ];
  if (missing.length === 0) return;
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, account_name FROM administrators WHERE id IN (${missing.map(() => "?").join(",")})`,
    missing,
  );
  const names = new Map(rows.map((row) => [String(row.id), String(row.account_name)]));
  for (const item of items) {
    if (item.actorKind === "admin" && !item.actorNameEn) {
      item.actorNameEn = names.get(item.actorId) ?? null;
    }
  }
}
