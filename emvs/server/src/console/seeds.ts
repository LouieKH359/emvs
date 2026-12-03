import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type { ConsoleRole } from "@emvs/shared";
import { formatHkid, hkidCheckCharacter } from "@emvs/shared";
import { hashSecret } from "../auth/secrets.js";

/**
 * 操作枱只會用自己的替身帳戶登入，不在一般選民頁面出現，見 TL-01。
 * 全局重置會刪掉這些帳戶再按同一套種子重建，所以種子只寫在這裡一份。
 */
export type RoleSeed = {
  /** 香港身份證號碼的數字部分；前綴固定為 R。 */
  digits: string;
  nameZh: string;
  nameEn: string;
  district: string;
  role:
    | null
    | {
        key: "reviewer" | "chief_executive" | "legislative_council" | "government_official" | "district_councilor";
        level: number | null;
        titleZh: string | null;
        titleEn: string | null;
      };
};

export const SEED_PASSWORD = "Console1!pass";

export const ROLE_SEEDS: Record<Exclude<ConsoleRole, "admin" | "signed_out">, RoleSeed> = {
  general: {
    digits: "100001",
    nameZh: "陳一心",
    nameEn: "CHAN Yat Sum",
    district: "WC",
    role: null,
  },
  reviewer1: {
    digits: "100002",
    nameZh: "張文朗",
    nameEn: "CHEUNG Man Long",
    district: "WC",
    role: { key: "reviewer", level: 1, titleZh: null, titleEn: null },
  },
  reviewer2: {
    digits: "100003",
    nameZh: "李美玲",
    nameEn: "LEE Mei Ling",
    district: "WC",
    role: { key: "reviewer", level: 2, titleZh: null, titleEn: null },
  },
  reviewer3: {
    digits: "100004",
    nameZh: "黃志強",
    nameEn: "WONG Chi Keung",
    district: "WC",
    role: { key: "reviewer", level: 3, titleZh: null, titleEn: null },
  },
  district_councilor: {
    digits: "100005",
    nameZh: "何嘉欣",
    nameEn: "HO Ka Yan",
    district: "WC",
    role: { key: "district_councilor", level: null, titleZh: null, titleEn: null },
  },
  government_official: {
    digits: "100006",
    nameZh: "陳國強",
    nameEn: "CHAN Kwok Keung",
    district: "WC",
    role: {
      key: "government_official",
      level: null,
      titleZh: "教育局局長",
      titleEn: "Secretary for Education",
    },
  },
  legislative_council: {
    digits: "100007",
    nameZh: "梁淑儀",
    nameEn: "LEUNG Suk Yee",
    district: "WC",
    role: { key: "legislative_council", level: null, titleZh: null, titleEn: null },
  },
  chief_executive: {
    digits: "100008",
    nameZh: "譚偉業",
    nameEn: "TAM Wai Yip",
    district: "WC",
    role: { key: "chief_executive", level: null, titleZh: null, titleEn: null },
  },
};

/** 替身帳戶的完整身份證號碼，也是識別這些帳戶的唯一依據。 */
export function seedHkid(seed: RoleSeed): string {
  const check = hkidCheckCharacter("R", seed.digits) ?? "0";
  return formatHkid("R", seed.digits, check);
}

/**
 * 找替身帳戶；沒有就按種子建一個。同一組參數既給操作枱換身分用，也給全局重置用，
 * 所以調用方傳自己手上的連線，讓重置的刪除與重建在同一個事務裡。
 */
export async function standInAccount(connection: PoolConnection, seed: RoleSeed): Promise<number> {
  const hkid = seedHkid(seed);
  const email = `console.${seed.digits}@example.test`;
  const [rows] = await connection.query<RowDataPacket[]>(
    "SELECT id FROM accounts WHERE hkid_key = ?",
    [hkid],
  );
  if (rows.length > 0) return Number(rows[0].id);
  const passwordHash = await hashSecret(SEED_PASSWORD);
  const [result] = await connection.query<ResultSetHeader>(
    `INSERT INTO accounts
       (name_zh, name_en, no_chinese_name, hkid, hkid_key, sex, birth_date, phone, email,
        password_hash, district_code, flat, floor, block, building, estate, street, address_status,
        phone_verified_at, email_verified_at)
     VALUES (?, ?, 0, ?, ?, 'male', '1975-01-01', ?, ?, ?, ?, '5A', '12', 'A', '示例大廈', '', '示例街 1 號', 'approved',
             UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
    [seed.nameZh, seed.nameEn, hkid, hkid, "60000000", email, passwordHash, seed.district],
  );
  return Number(result.insertId);
}

/** 一個帳戶同時只有一個組別，見 FR-59、FR-71：先刪後插。 */
export async function ensureSeedRole(
  connection: PoolConnection,
  accountId: number,
  seed: RoleSeed,
): Promise<void> {
  await connection.query("DELETE FROM account_roles WHERE account_id = ?", [accountId]);
  if (!seed.role) return;
  await connection.query(
    `INSERT INTO account_roles (account_id, role_key, level, title_zh, title_en, expires_at)
     VALUES (?, ?, ?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 YEAR))`,
    [accountId, seed.role.key, seed.role.level, seed.role.titleZh, seed.role.titleEn],
  );
}
