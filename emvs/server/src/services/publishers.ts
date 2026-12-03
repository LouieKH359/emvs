import type { RowDataPacket } from "mysql2/promise";
import { pool } from "../db/pool.js";

export type Publisher = {
  accountId: string;
  group: "chief_executive" | "legislative_council" | "government_official" | "district_councilor";
  /** 區議員的所屬區固定不變，其餘三類可以不限，見 FR-38。 */
  districtCode: string | null;
  paused: boolean;
};

type Row = RowDataPacket & {
  id: string;
  role_key: string | null;
  expires_at: Date | null;
  district_code: string | null;
};

/**
 * 可以發佈微投票、社區近況和特別公告的帳戶，見 FR-23、FR-67。
 * 審核級別、一般帳戶與系統管理員都不在內。
 */
export async function readPublisher(accountId: string): Promise<Publisher | null> {
  const [rows] = await pool.query<Row[]>(
    `SELECT a.id, r.role_key, r.expires_at,
            COALESCE(r.district_code, a.district_code) AS district_code
       FROM accounts a
       LEFT JOIN account_roles r ON r.account_id = a.id
      WHERE a.id = ?`,
    [accountId],
  );
  const row = rows[0];
  if (!row || !row.role_key) return null;
  if (
    row.role_key !== "chief_executive" &&
    row.role_key !== "legislative_council" &&
    row.role_key !== "government_official" &&
    row.role_key !== "district_councilor"
  ) {
    return null;
  }
  const paused = row.expires_at !== null && new Date(row.expires_at).getTime() <= Date.now();
  return {
    accountId: String(row.id),
    group: row.role_key,
    districtCode: row.district_code,
    paused,
  };
}

export const pausedBody = {
  code: "group_paused",
  messageZh: "這個組別的有效期已經屆滿，發布功能暫停，等管理員續期或移除。",
  messageEn: "This group has expired, so publishing is paused until an administrator renews or removes it.",
};
