import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../db/pool.js";
import { acceptCode, issueCode } from "./registration.js";
import { passwordError, type FieldError } from "./passwordPolicy.js";
import { hashSecret, randomToken, verifySecret } from "./secrets.js";

const TEST_HKID = "A123456(7)";
const LOCK_LIMIT = 3;
const LOCK_MINUTES = 30;

const VOTER_REJECT: FieldError = {
  code: "sign_in_rejected",
  messageZh: "香港身份證號碼或密碼不正確。",
  messageEn: "The identity card number or password is not correct.",
};
const ADMIN_REJECT: FieldError = {
  code: "sign_in_rejected",
  messageZh: "帳戶名稱或密碼不正確。",
  messageEn: "The account name or password is not correct.",
};
const NO_RESET: FieldError = {
  code: "reset_unavailable",
  messageZh: "沒有已驗證的手提電話或電郵，不能用這個方式重設。",
  messageEn: "This reset cannot be used without a verified mobile number or email address.",
};

export type SignInReject = FieldError & { attempts: number; remaining: number; lockedUntil?: string };

function wrongLine(kind: "voter" | "admin", attempts: number): SignInReject {
  const remaining = Math.max(LOCK_LIMIT - attempts, 0);
  const zh = kind === "voter" ? VOTER_REJECT.messageZh : ADMIN_REJECT.messageZh;
  const en = kind === "voter" ? VOTER_REJECT.messageEn : ADMIN_REJECT.messageEn;
  if (attempts <= 2) {
    return {
      code: "sign_in_rejected",
      messageZh: `${zh}已經連續錯誤 ${attempts} 次。再錯 ${remaining} 次，密碼登入頁會停用 30 分鐘。`,
      messageEn: `${en} ${attempts} failed attempts. ${remaining} more suspends password sign-in for 30 minutes.`,
      attempts,
      remaining,
    };
  }
  return { code: "sign_in_rejected", messageZh: zh, messageEn: en, attempts, remaining };
}

function hkClock(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Hong_Kong",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date(iso));
  const at = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${at("year")}-${at("month")}-${at("day")} ${at("hour")}:${at("minute")}`;
}

function lockedError(kind: "voter" | "admin", untilIso: string): SignInReject {
  const clock = hkClock(untilIso);
  return {
    code: "password_locked",
    messageZh:
      kind === "voter"
        ? `密碼登入頁正在停用，至 ${clock} 為止。已綁定智方便的帳戶仍可掃碼登入。`
        : `密碼登入頁正在停用，至 ${clock} 為止。`,
    messageEn:
      kind === "voter"
        ? `Password sign-in is suspended until ${clock}. Accounts linked to iAM Smart can still sign in by scanning.`
        : `Password sign-in is suspended until ${clock}.`,
    attempts: LOCK_LIMIT,
    remaining: 0,
    lockedUntil: untilIso,
  };
}

export type SignChannel = { channel: "phone" | "email"; hint: string };

type LockRow = RowDataPacket & {
  id: number;
  password_hash: string;
  password_failures: number;
  password_locked_until: Date | string | null;
  phone?: string;
  email?: string;
};

function normalizeHkid(value: string): string {
  return value.trim().toUpperCase().replace(/\s+/g, "");
}

function lockTime(value: Date | string | null): number | null {
  if (!value) return null;
  const time = value instanceof Date ? value.getTime() : Date.parse(String(value));
  return Number.isNaN(time) ? null : time;
}

function openFailures(row: LockRow): number {
  const time = lockTime(row.password_locked_until);
  if (time !== null && time <= Date.now()) return 0;
  return row.password_failures;
}

function maskPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return `******${digits.slice(-2)}`;
}

function maskEmail(email: string): string {
  const [name, domain] = email.split("@");
  return `${name.slice(0, 1)}**@${domain ?? ""}`;
}

function lockedNow(row: LockRow): boolean {
  const time = lockTime(row.password_locked_until);
  return time !== null && time > Date.now();
}

async function noteFailure(table: "accounts" | "administrators", id: number, failures: number): Promise<SignInReject> {
  const kind = table === "accounts" ? "voter" : "admin";
  const next = failures + 1;
  if (next >= LOCK_LIMIT) {
    await pool.query(
      `UPDATE ${table} SET password_failures = ?, password_locked_until = DATE_ADD(UTC_TIMESTAMP(), INTERVAL ${LOCK_MINUTES} MINUTE) WHERE id = ?`,
      [LOCK_LIMIT, id],
    );
    const [rows] = await pool.query<RowDataPacket[]>(`SELECT password_locked_until FROM ${table} WHERE id = ?`, [id]);
    const until = lockTime((rows[0]?.password_locked_until as Date | string | null) ?? null) ?? Date.now() + LOCK_MINUTES * 60_000;
    return lockedError(kind, new Date(until).toISOString());
  }
  await pool.query(`UPDATE ${table} SET password_failures = ? WHERE id = ?`, [next, id]);
  return wrongLine(kind, next);
}

async function clearFailure(table: "accounts" | "administrators", id: number): Promise<void> {
  await pool.query(`UPDATE ${table} SET password_failures = 0, password_locked_until = NULL WHERE id = ?`, [id]);
}

export async function signInVoter(hkidRaw: string, password: string, deviceToken: string | null): Promise<
  | { status: "signed_in"; accountId: number; trusted: boolean }
  | { status: "verify"; accountId: number; channels: SignChannel[] }
  | FieldError
> {
  const hkid = normalizeHkid(hkidRaw);
  const [rows] = await pool.query<LockRow[]>(
    `SELECT id, password_hash, password_failures, password_locked_until, phone, email
     FROM accounts
     WHERE hkid_key = ? OR (? = ? AND hkid_key IS NULL AND hkid = ?)
     ORDER BY id DESC LIMIT 1`,
    [hkid, hkid, TEST_HKID, TEST_HKID],
  );
  const row = rows[0];
  if (!row) return VOTER_REJECT;
  if (lockedNow(row)) return lockedError("voter", new Date(lockTime(row.password_locked_until) ?? Date.now()).toISOString());
  if (!row.password_hash || !(await verifySecret(password, row.password_hash))) return noteFailure("accounts", row.id, openFailures(row));
  await clearFailure("accounts", row.id);
  const channels = channelsOf(row);
  if (channels.length === 0 || (await deviceTrusted(row.id, deviceToken))) {
    return { status: "signed_in", accountId: row.id, trusted: true };
  }
  return { status: "verify", accountId: row.id, channels };
}

export type LockState = { locked: boolean; until: string | null };

/** Public lock state only; an unknown identity card and an unlocked account look the same to the caller. */
export async function lockStateOf(hkidRaw: string): Promise<LockState> {
  const hkid = normalizeHkid(hkidRaw);
  const [rows] = await pool.query<Array<RowDataPacket & { password_locked_until: Date | string | null }>>(
    `SELECT password_locked_until FROM accounts
     WHERE hkid_key = ? OR (? = ? AND hkid_key IS NULL AND hkid = ?)
     ORDER BY id DESC LIMIT 1`,
    [hkid, hkid, TEST_HKID, TEST_HKID],
  );
  const until = lockTime(rows[0]?.password_locked_until ?? null);
  if (until !== null && until > Date.now()) {
    return { locked: true, until: new Date(until).toISOString() };
  }
  return { locked: false, until: null };
}

export async function signInAdmin(accountName: string, password: string): Promise<{ adminId: number } | FieldError> {  const name = accountName.trim();
  const [rows] = await pool.query<LockRow[]>(
    `SELECT id, password_hash, password_failures, password_locked_until FROM administrators WHERE account_name = ?`,
    [name],
  );
  const row = rows[0];
  if (!row) return ADMIN_REJECT;
  if (lockedNow(row)) return lockedError("admin", new Date(lockTime(row.password_locked_until) ?? Date.now()).toISOString());
  if (!(await verifySecret(password, row.password_hash))) return noteFailure("administrators", row.id, openFailures(row));
  await clearFailure("administrators", row.id);
  return { adminId: row.id };
}

export function channelsOf(row: { phone?: string; email?: string }): SignChannel[] {
  const channels: SignChannel[] = [];
  if (row.phone) channels.push({ channel: "phone", hint: maskPhone(row.phone) });
  if (row.email) channels.push({ channel: "email", hint: maskEmail(row.email) });
  return channels;
}

export async function sendPendingCode(accountId: number, channel: "phone" | "email"): Promise<string | FieldError> {
  const target = await contactTarget(accountId, channel);
  if (!target) return NO_RESET;
  return issueCode(channel, target);
}

export async function trustBrowser(accountId: number): Promise<string> {
  const token = randomToken();
  await pool.query("INSERT INTO browser_trusts (account_id, token_hash) VALUES (?, ?)", [accountId, await hashSecret(token)]);
  return token;
}

export async function deviceTrusted(accountId: number, token: string | null): Promise<boolean> {
  if (!token) return false;
  const [rows] = await pool.query<RowDataPacket[]>("SELECT token_hash FROM browser_trusts WHERE account_id = ?", [accountId]);
  for (const row of rows) {
    if (await verifySecret(token, String(row.token_hash))) return true;
  }
  return false;
}

export async function beginReset(hkidRaw: string): Promise<{ accountId: number; channels: SignChannel[] } | FieldError> {
  const hkid = normalizeHkid(hkidRaw);
  const [rows] = await pool.query<LockRow[]>(
    `SELECT id, phone, email FROM accounts
     WHERE hkid_key = ? OR (? = ? AND hkid_key IS NULL AND hkid = ?)
     ORDER BY id DESC LIMIT 1`,
    [hkid, hkid, TEST_HKID, TEST_HKID],
  );
  const row = rows[0];
  const channels = row ? channelsOf(row) : [];
  if (!row || channels.length === 0) return NO_RESET;
  return { accountId: row.id, channels };
}

export async function finishReset(accountId: number, password: string, confirm: string): Promise<FieldError | null> {
  const invalid = passwordError(password, confirm);
  if (invalid) return invalid;
  await pool.query(
    "UPDATE accounts SET password_hash = ?, password_failures = 0, password_locked_until = NULL WHERE id = ?",
    [await hashSecret(password), accountId],
  );
  return null;
}

async function contactTarget(accountId: number, channel: "phone" | "email"): Promise<string | null> {
  const [rows] = await pool.query<RowDataPacket[]>("SELECT phone, email FROM accounts WHERE id = ?", [accountId]);
  const row = rows[0];
  if (!row) return null;
  const value = String(channel === "phone" ? row.phone : row.email);
  return value.trim() || null;
}

export async function confirmPendingCode(
  accountId: number,
  channel: "phone" | "email",
  code: string,
): Promise<true | FieldError> {
  const target = await contactTarget(accountId, channel);
  if (!target) return NO_RESET;
  const token = await acceptCode(channel, target, code);
  if (typeof token !== "string") return token;
  return true;
}

export async function ensureDefaultAdmin(accountName: string, password: string): Promise<void> {
  const [rows] = await pool.query<RowDataPacket[]>("SELECT id FROM administrators WHERE account_name = ?", [accountName]);
  if (rows.length > 0) return;
  const [result] = await pool.query<ResultSetHeader>(
    "INSERT INTO administrators (account_name, password_hash) VALUES (?, ?)",
    [accountName, await hashSecret(password)],
  );
  void result;
}
