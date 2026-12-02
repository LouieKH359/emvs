import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type { ConsoleRole } from "@emvs/shared";
import { formatHkid, hkidCheckCharacter } from "@emvs/shared";
import { hashSecret } from "../auth/secrets.js";

/**
 * 操作台只会用自己的替身账户登入，不在一般选民页面出现，见 TL-01。
 * 全局重置会删掉这些账户再按同一套种子重建，所以种子只写在这里一份。
 */
export type RoleSeed = {
  /** 香港身份证号码的数字部分；前缀固定为 R。 */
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

/** 替身账户的完整身份证号码，也是识别这些账户的唯一依据。 */
export function seedHkid(seed: RoleSeed): string {
  const check = hkidCheckCharacter("R", seed.digits) ?? "0";
  return formatHkid("R", seed.digits, check);
}

/**
 * 找替身账户；没有就按种子建一个。同一组参数既给操作台换身分用，也给全局重置用，
 * 所以调用方传自己手上的连线，让重置的删除与重建在同一个事务里。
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

/** 一个账户同时只有一个组别，见 FR-59、FR-71：先删后插。 */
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
