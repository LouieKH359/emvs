import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { pool } from "../db/pool.js";
import { passMatches } from "./registration.js";
import type { FieldError } from "./passwordPolicy.js";

type AccountRow = RowDataPacket & {
  name_zh: string | null;
  name_en: string;
  sex: "male" | "female";
  birth_date: Date | string;
  hkid: string;
  phone: string | null;
  email: string | null;
  district_code: string | null;
  flat: string | null;
  floor: string | null;
  block: string | null;
  building: string | null;
  estate: string | null;
  street: string | null;
};

function dateText(value: Date | string): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function iso(value: Date | string | null): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}

async function openCheck(): Promise<{ id: number; closesAt: string } | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, closes_at FROM registration_checks
     WHERE closes_at > UTC_TIMESTAMP() ORDER BY id DESC LIMIT 1`,
  );
  const row = rows[0];
  if (!row) return null;
  return { id: Number(row.id), closesAt: iso(row.closes_at as Date) ?? "" };
}

async function latestCheck(): Promise<{ id: number; closesAt: string; open: boolean } | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT id, closes_at, closes_at > UTC_TIMESTAMP() AS open_now FROM registration_checks ORDER BY id DESC LIMIT 1",
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: Number(row.id),
    closesAt: iso(row.closes_at as Date) ?? "",
    open: Number(row.open_now) === 1,
  };
}

export async function publishCheck(closesAt: Date): Promise<{ id: number; closesAt: string } | FieldError> {
  if (Number.isNaN(closesAt.getTime())) {
    return { code: "deadline_invalid", messageZh: "請填寫確認截止時間。", messageEn: "Enter a confirmation deadline." };
  }
  if (await openCheck()) {
    return { code: "check_open", messageZh: "已有尚未截止的核對。", messageEn: "A registration check is already open." };
  }
  const [result] = await pool.query<ResultSetHeader>(
    "INSERT INTO registration_checks (closes_at) VALUES (?)",
    [closesAt],
  );
  return { id: result.insertId, closesAt: closesAt.toISOString() };
}

export async function ensureOpenCheck(): Promise<{ id: number; closesAt: string }> {
  const current = await openCheck();
  if (current) return current;
  const closesAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000);
  const [result] = await pool.query<ResultSetHeader>(
    "INSERT INTO registration_checks (closes_at) VALUES (?)",
    [closesAt],
  );
  return { id: result.insertId, closesAt: closesAt.toISOString() };
}

export async function loadCheck(accountId: number) {
  const [accounts] = await pool.query<AccountRow[]>(
    `SELECT name_zh, name_en, sex, birth_date, hkid, phone, email, district_code,
            flat, floor, block, building, estate, street
     FROM accounts WHERE id = ?`,
    [accountId],
  );
  const account = accounts[0];
  if (!account) return null;
  const check = await latestCheck();
  let confirmedAt: string | null = null;
  if (check) {
    const [done] = await pool.query<RowDataPacket[]>(
      "SELECT confirmed_at FROM registration_confirmations WHERE check_id = ? AND account_id = ?",
      [check.id, accountId],
    );
    confirmedAt = iso((done[0]?.confirmed_at as Date | undefined) ?? null);
  }
  return {
    status: !check ? "none" : check.open ? "open" : "closed",
    closesAt: check?.closesAt ?? null,
    confirmedAt,
    account: {
      nameZh: account.name_zh,
      nameEn: account.name_en,
      sex: account.sex,
      birthDate: dateText(account.birth_date),
      hkid: account.hkid,
      phone: account.phone ?? "",
      email: account.email ?? "",
      districtCode: account.district_code,
      flat: account.flat,
      floor: account.floor,
      block: account.block,
      building: account.building,
      estate: account.estate,
      street: account.street,
    },
  };
}

export async function confirmCheck(
  accountId: number,
  input: { phone: string; email: string; phonePass: string; emailPass: string },
): Promise<{ confirmedAt: string } | FieldError> {
  const current = await openCheck();
  if (!current) {
    return { code: "check_closed", messageZh: "核對已經截止，不能再提交。", messageEn: "The registration check has closed." };
  }
  const [accounts] = await pool.query<RowDataPacket[]>(
    "SELECT phone, email FROM accounts WHERE id = ?",
    [accountId],
  );
  const account = accounts[0];
  if (!account) {
    return { code: "sign_in_required", messageZh: "請先登入。", messageEn: "Sign in first." };
  }
  const [done] = await pool.query<RowDataPacket[]>(
    "SELECT id FROM registration_confirmations WHERE check_id = ? AND account_id = ?",
    [current.id, accountId],
  );
  if (done[0]) {
    return { code: "check_confirmed", messageZh: "已確認這次核對。", messageEn: "This registration check is already confirmed." };
  }
  const phone = input.phone.trim();
  const email = input.email.trim();
  const phoneChanged = phone !== String(account.phone ?? "");
  const emailChanged = email !== String(account.email ?? "");
  if (phoneChanged && !(await passMatches(input.phonePass, "phone", phone))) {
    return { code: "verification_required", messageZh: "請先驗證更改後的手提電話。", messageEn: "Verify the new mobile number first." };
  }
  if (emailChanged && !(await passMatches(input.emailPass, "email", email))) {
    return { code: "verification_required", messageZh: "請先驗證更改後的電郵。", messageEn: "Verify the new email address first." };
  }
  // 驗證碼通過並保存的一刻才寫入對應的驗證時間，只寫被改的那一列。
  if (phoneChanged) {
    await pool.query(
      "UPDATE accounts SET phone = ?, phone_verified_at = UTC_TIMESTAMP() WHERE id = ?",
      [phone, accountId],
    );
  }
  if (emailChanged) {
    await pool.query(
      "UPDATE accounts SET email = ?, email_verified_at = UTC_TIMESTAMP() WHERE id = ?",
      [email, accountId],
    );
  }
  await pool.query(
    "INSERT INTO registration_confirmations (check_id, account_id) VALUES (?, ?)",
    [current.id, accountId],
  );
  return { confirmedAt: new Date().toISOString() };
}
