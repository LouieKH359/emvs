import type { RowDataPacket, ResultSetHeader } from "mysql2/promise";
import {
  constituencyByCode,
  constituenciesOfDistrict,
  districtByCode,
  type AccountGroup,
  type AccountGroupKey,
  type AdminAccount,
  type AdminGroupInput,
  type AdminUserCorrection,
  type AdminUserDetail,
  type AdminUserSummary,
  type ApiErrorBody,
} from "@emvs/shared";
import { pool } from "../db/pool.js";
import { hashSecret } from "../auth/secrets.js";
import { passwordError } from "../auth/passwordPolicy.js";

export type Failure = { ok: false; status: number; body: ApiErrorBody };
export type Success<T> = { ok: true; value: T };

const fail = (status: number, code: string, messageZh: string, messageEn: string): Failure => ({
  ok: false,
  status,
  body: { code, messageZh, messageEn },
});

const notFound = fail(404, "user_not_found", "找不到這個帳戶。", "That account was not found.");

const ACCOUNT_COLUMNS = `a.id, a.name_zh, a.name_en, a.no_chinese_name, a.hkid, a.sex, a.birth_date,
  a.phone, a.email, a.district_code, a.flat, a.floor, a.block, a.building, a.estate, a.street,
  a.address_status, a.constituency_code, a.created_at,
  r.role_key, r.level, r.title_zh, r.title_en, r.expires_at`;

type Row = RowDataPacket & {
  id: string;
  name_zh: string | null;
  name_en: string;
  no_chinese_name: number;
  hkid: string;
  sex: "male" | "female";
  birth_date: Date | string;
  phone: string;
  email: string;
  district_code: string;
  flat: string | null;
  floor: string | null;
  block: string | null;
  building: string | null;
  estate: string | null;
  street: string | null;
  address_status: "pending" | "approved" | "rejected";
  constituency_code: string | null;
  created_at: Date;
  role_key: AccountGroupKey | null;
  level: number | null;
  title_zh: string | null;
  title_en: string | null;
  expires_at: Date | null;
};

/** 到期未續期的組別，頁頭會標「已暫停」，見 FR-71。 */
function groupOf(row: Row): AccountGroup {
  if (!row.role_key) {
    return { key: "general", level: null, titleZh: null, titleEn: null, paused: false };
  }
  const expiresAt = row.expires_at ? new Date(row.expires_at).getTime() : null;
  return {
    key: row.role_key,
    level: row.level === null ? null : Number(row.level),
    titleZh: row.title_zh,
    titleEn: row.title_en,
    paused: expiresAt !== null && expiresAt <= Date.now(),
  };
}

function isoDate(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  return date.toISOString().slice(0, 10);
}

function blankToNull(value: string | null | undefined): string | null {
  const text = (value ?? "").trim();
  return text === "" ? null : text;
}

function summaryOf(row: Row): AdminUserSummary {
  const district = districtByCode(row.district_code);
  return {
    id: String(row.id),
    nameZh: row.name_zh ?? "",
    nameEn: row.name_en,
    noChineseName: row.no_chinese_name === 1,
    hkid: row.hkid,
    districtCode: row.district_code,
    districtZh: district?.zh ?? null,
    districtEn: district?.en ?? null,
    group: groupOf(row),
  };
}

function detailOf(row: Row): AdminUserDetail {
  const constituency = row.constituency_code ? constituencyByCode(row.constituency_code) : null;
  return {
    ...summaryOf(row),
    sex: row.sex,
    birthDate: isoDate(row.birth_date),
    phone: row.phone,
    email: row.email,
    address: {
      flat: row.flat,
      floor: row.floor,
      block: row.block,
      building: row.building,
      estate: row.estate,
      street: row.street,
    },
    addressStatus: row.address_status,
    constituencyCode: row.constituency_code,
    constituencyZh: constituency?.zh ?? null,
    constituencyEn: constituency?.en ?? null,
    groupExpiresAt: row.expires_at ? new Date(row.expires_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

async function readRow(id: string): Promise<Row | null> {
  const [rows] = await pool.query<Row[]>(
    `SELECT ${ACCOUNT_COLUMNS} FROM accounts a
       LEFT JOIN account_roles r ON r.account_id = a.id
      WHERE a.id = ?`,
    [id],
  );
  return rows[0] ?? null;
}

/** 按完整身份證號碼，或姓名中的文字找帳戶，見 FR-54。 */
export async function listUsers(
  query: string,
): Promise<{ items: AdminUserSummary[]; total: number }> {
  const text = query.trim();
  const [counts] = await pool.query<RowDataPacket[]>(
    text === ""
      ? "SELECT COUNT(*) AS total FROM accounts"
      : "SELECT COUNT(*) AS total FROM accounts WHERE hkid = ? OR name_zh LIKE ? OR name_en LIKE ?",
    text === "" ? [] : [text, `%${text}%`, `%${text}%`],
  );
  const total = Number((counts[0] as { total: number }).total);
  if (text === "") {
    const [rows] = await pool.query<Row[]>(
      `SELECT ${ACCOUNT_COLUMNS} FROM accounts a
         LEFT JOIN account_roles r ON r.account_id = a.id
        ORDER BY a.id DESC LIMIT 40`,
    );
    return { items: rows.map(summaryOf), total };
  }
  const like = `%${text}%`;
  const [rows] = await pool.query<Row[]>(
    `SELECT ${ACCOUNT_COLUMNS} FROM accounts a
       LEFT JOIN account_roles r ON r.account_id = a.id
      WHERE a.hkid = ? OR a.name_zh LIKE ? OR a.name_en LIKE ?
      ORDER BY a.id DESC LIMIT 40`,
    [text, like, like],
  );
  return { items: rows.map(summaryOf), total };
}

export async function readUser(id: string): Promise<Success<AdminUserDetail> | Failure> {
  const row = await readRow(id);
  if (!row) return notFound;
  return { ok: true, value: detailOf(row) };
}

/** 管理員糾正資料，立即生效；改住址或所屬區時要一併指定該區的地方選區，見 FR-54、FR-55。 */
export async function correctUser(
  id: string,
  input: AdminUserCorrection,
  actorId: number,
): Promise<Success<AdminUserDetail> | Failure> {
  const row = await readRow(id);
  if (!row) return notFound;

  const district = districtByCode(input.districtCode);
  if (!district) {
    return fail(400, "district_invalid", "請選擇所屬區。", "Choose a district.");
  }
  const constituency = constituencyByCode(input.constituencyCode);
  if (!constituency || constituency.districtCode !== input.districtCode) {
    return fail(
      400,
      "constituency_required",
      "改住址或所屬區時，要同時指定該區之內的地方選區。",
      "When the address or district changes, choose a constituency inside that district.",
    );
  }
  if (!input.nameEn.trim() || (!input.noChineseName && !input.nameZh.trim())) {
    return fail(400, "name_required", "請填姓名。", "Fill in the name.");
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.birthDate)) {
    return fail(400, "birth_date_invalid", "出生日期格式不正確。", "The date of birth is not valid.");
  }

  const before = detailOf(row);
  await pool.query(
    `UPDATE accounts SET
       name_zh = ?, name_en = ?, no_chinese_name = ?, sex = ?, birth_date = ?,
       phone = ?, email = ?, district_code = ?, flat = ?, floor = ?, block = ?,
       building = ?, estate = ?, street = ?, constituency_code = ?, address_status = 'approved'
     WHERE id = ?`,
    [
      input.noChineseName ? null : input.nameZh.trim(),
      input.nameEn.trim(),
      input.noChineseName ? 1 : 0,
      input.sex,
      input.birthDate,
      input.phone.trim(),
      input.email.trim(),
      input.districtCode,
      blankToNull(input.address.flat),
      blankToNull(input.address.floor),
      blankToNull(input.address.block),
      blankToNull(input.address.building),
      blankToNull(input.address.estate),
      blankToNull(input.address.street),
      input.constituencyCode,
      id,
    ],
  );
  const after = await readRow(id);
  await log(actorId, "user.corrected", "account", id, `糾正帳戶 #${id} 的資料`, `Corrected account #${id}`);
  return { ok: true, value: detailOf(after ?? row) };
}

const GROUP_KEYS: AccountGroupKey[] = [
  "general",
  "reviewer",
  "district_councilor",
  "government_official",
  "legislative_council",
  "chief_executive",
  "admin",
];

/** 一個帳戶同一時間只有一個組別；賦予或調級時整行換掉，見 FR-59、FR-71。 */
export async function setGroup(
  id: string,
  input: AdminGroupInput,
  actorId: number,
): Promise<Success<AdminUserDetail> | Failure> {
  const row = await readRow(id);
  if (!row) return notFound;
  if (!GROUP_KEYS.includes(input.role) || input.role === "admin") {
    return fail(400, "group_invalid", "這個組別不能賦予一般帳戶。", "That group cannot be given to an account.");
  }

  if (input.role === "general") {
    await pool.query("DELETE FROM account_roles WHERE account_id = ?", [id]);
    await log(actorId, "user.group", "account", id, `移除帳戶 #${id} 的功能組別`, `Removed the group from account #${id}`);
    const after = await readRow(id);
    return { ok: true, value: detailOf(after ?? row) };
  }

  if (input.role === "reviewer") {
    if (!input.level || input.level < 1 || input.level > 3) {
      return fail(400, "review_level_required", "請選擇審核級別。", "Choose a reviewer level.");
    }
  }

  let titleZh = blankToNull(input.titleZh);
  let titleEn = blankToNull(input.titleEn);
  if (input.role === "chief_executive" || input.role === "legislative_council") {
    titleZh = input.role === "chief_executive" ? "行政長官" : "立法會議員";
    titleEn = input.role === "chief_executive" ? "Chief Executive" : "Legislative Council member";
  }
  if (input.role === "government_official" && (!titleZh || !titleEn)) {
    return fail(400, "title_required", "政府官員要填職位。", "A government official needs a post title.");
  }

  const needsTerm = input.role !== "reviewer";
  let expiresAt: string | null = null;
  if (needsTerm) {
    if (!input.expiresAt || !/^\d{4}-\d{2}-\d{2}$/.test(input.expiresAt)) {
      return fail(400, "expiry_required", "這個組別要設定有效期。", "This group needs an expiry date.");
    }
    expiresAt = `${input.expiresAt} 23:59:59`;
  }

  if (input.role === "district_councilor") {
    if (!input.districtCode || !districtByCode(input.districtCode)) {
      return fail(400, "district_required", "區議員要指定所屬區。", "A district councilor needs a district.");
    }
  }

  await pool.query("DELETE FROM account_roles WHERE account_id = ?", [id]);
  await pool.query<ResultSetHeader>(
    `INSERT INTO account_roles (account_id, role_key, level, title_zh, title_en, district_code, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      id,
      input.role,
      input.role === "reviewer" ? input.level : null,
      titleZh,
      titleEn,
      input.role === "district_councilor" ? input.districtCode : null,
      expiresAt,
    ],
  );
  await log(
    actorId,
    "user.group",
    "account",
    id,
    `帳戶 #${id} 的組別改為 ${input.role}`,
    `Set account #${id} to group ${input.role}`,
  );
  const after = await readRow(id);
  return { ok: true, value: detailOf(after ?? row) };
}

/** 系統管理員帳戶清單，見 FR-28。 */
export async function listAdmins(): Promise<AdminAccount[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT id, account_name, created_at, password_locked_until FROM administrators ORDER BY id",
  );
  return rows.map((row) => ({
    id: String(row.id),
    accountName: String(row.account_name),
    createdAt: new Date(row.created_at as Date).toISOString(),
    lockedUntil: row.password_locked_until ? new Date(row.password_locked_until as Date).toISOString() : null,
  }));
}

export async function createAdmin(input: {
  accountName: string;
  password: string;
}, actorId: number): Promise<Success<AdminAccount[]> | Failure> {
  const name = input.accountName.trim();
  if (name.length < 3) {
    return fail(400, "admin_name_short", "帳戶名稱至少三個字符。", "Use at least three characters for the account name.");
  }
  const weak = passwordError(input.password, input.password);
  if (weak) return { ok: false, status: 400, body: weak };

  const [existing] = await pool.query<RowDataPacket[]>(
    "SELECT id FROM administrators WHERE account_name = ?",
    [name],
  );
  if (existing.length > 0) {
    return fail(409, "admin_name_taken", "這個帳戶名稱已經有人使用。", "That account name is already taken.");
  }
  await pool.query<ResultSetHeader>(
    "INSERT INTO administrators (account_name, password_hash) VALUES (?, ?)",
    [name, await hashSecret(input.password)],
  );
  await log(actorId, "admin.created", "administrator", null, `建立管理員 ${name}`, `Created administrator ${name}`);
  return { ok: true, value: await listAdmins() };
}

/** 重設另一名管理員的密碼；記錄不保存密碼，見 RSK-19。 */
export async function resetAdminPassword(
  id: string,
  password: string,
  actorId: number,
): Promise<Success<AdminAccount[]> | Failure> {
  if (String(actorId) === id) {
    return fail(400, "admin_self_reset", "不能在這裡重設自己的密碼。", "You cannot reset your own password here.");
  }
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT id, account_name FROM administrators WHERE id = ?",
    [id],
  );
  if (rows.length === 0) {
    return fail(404, "admin_not_found", "找不到這個管理員。", "That administrator was not found.");
  }
  const weak = passwordError(password, password);
  if (weak) return { ok: false, status: 400, body: weak };

  await pool.query(
    `UPDATE administrators
        SET password_hash = ?, password_failures = 0, password_locked_until = NULL
      WHERE id = ?`,
    [await hashSecret(password), id],
  );
  const name = String(rows[0].account_name);
  await log(actorId, "admin.password", "administrator", id, `重設管理員 ${name} 的密碼`, `Reset the password of ${name}`);
  return { ok: true, value: await listAdmins() };
}

async function log(
  actorId: number,
  action: string,
  targetKind: string,
  targetId: string | null,
  detailZh: string,
  detailEn: string,
): Promise<void> {
  await pool.query(
    `INSERT INTO operation_logs (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
     VALUES ('admin', ?, ?, ?, ?, ?, ?)`,
    [actorId, action, targetKind, targetId, detailZh, detailEn],
  );
}

export { constituenciesOfDistrict };
