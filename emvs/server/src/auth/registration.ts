import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { DISTRICTS, districtByCode, isHkidAcceptable, normalizeHkid, TEST_HKID } from "@emvs/shared";
import { pool } from "../db/pool.js";
import { hashSecret, randomToken, sixDigitCode, verifySecret } from "./secrets.js";
import { passwordError } from "./passwordPolicy.js";
export { passwordError };

const TEST_SEX = "male";

export type RegistrationInput = {
  nameZh: string;
  nameEn: string;
  noChineseName: boolean;
  hkid: string;
  sex: "male" | "female";
  birthDate: string;
  phone: string;
  email: string;
  phonePass: string;
  emailPass: string;
  districtCode: string;
  flat: string;
  floor: string;
  block: string;
  building: string;
  estate: string;
  street: string;
  password: string;
  passwordConfirm: string;
};

export type FieldError = {
  code: string;
  messageZh: string;
  messageEn: string;
};

function blankToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export async function issueCode(channel: "phone" | "email", target: string): Promise<string | FieldError> {
  const normalized = target.trim();
  if (channel === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    return { code: "email_invalid", messageZh: "電郵格式不正確。", messageEn: "The email address is not valid." };
  }
  if (channel === "phone" && !/^[0-9+\-\s]{8,20}$/.test(normalized)) {
    return { code: "phone_invalid", messageZh: "手提電話格式不正確。", messageEn: "The mobile number is not valid." };
  }
  const code = sixDigitCode();
  const codeHash = await hashSecret(code);
  await pool.query(
    `INSERT INTO verification_codes (channel, target, code_hash, expires_at) VALUES (?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 10 MINUTE))`,
    [channel, normalized, codeHash],
  );
  return code;
}

export async function acceptCode(
  channel: "phone" | "email",
  target: string,
  code: string,
): Promise<string | FieldError> {
  const normalized = target.trim();
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, code_hash FROM verification_codes
     WHERE channel = ? AND target = ? AND consumed = 0 AND expires_at > UTC_TIMESTAMP()
     ORDER BY id DESC LIMIT 1`,
    [channel, normalized],
  );
  const row = rows[0];
  if (!row || !(await verifySecret(code.trim(), String(row.code_hash)))) {
    return { code: "code_invalid", messageZh: "驗證碼不正確或已失效。", messageEn: "The code is incorrect or has expired." };
  }
  await pool.query("UPDATE verification_codes SET consumed = 1 WHERE id = ?", [row.id]);
  const token = randomToken();
  await pool.query(
    `INSERT INTO verification_passes (token, channel, target, expires_at) VALUES (?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 30 MINUTE))`,
    [token, channel, normalized],
  );
  return token;
}

export async function passMatches(token: string, channel: "phone" | "email", target: string): Promise<boolean> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT token FROM verification_passes WHERE token = ? AND channel = ? AND target = ? AND expires_at > UTC_TIMESTAMP()`,
    [token, channel, target.trim()],
  );
  return rows.length > 0;
}

export function validateRegistration(input: RegistrationInput): FieldError | null {
  const hkid = normalizeHkid(input.hkid);
  if (!isHkidAcceptable(hkid)) {
    return { code: "hkid_invalid", messageZh: "香港身份證號碼不正確。", messageEn: "The identity card number is not correct." };
  }
  if (hkid === TEST_HKID && (input.sex !== TEST_SEX || input.birthDate !== "2000-01-01")) {
    return { code: "particulars_invalid", messageZh: "資料無效。", messageEn: "The particulars are not valid." };
  }
  if (!input.nameEn.trim()) {
    return { code: "english_name_required", messageZh: "請填寫英文姓名。", messageEn: "Enter an English name." };
  }
  if (!input.noChineseName && !input.nameZh.trim()) {
    return { code: "chinese_name_required", messageZh: "請填寫中文姓名，或聲明身份證上沒有中文姓名。", messageEn: "Enter a Chinese name, or say the identity card has none." };
  }
  if (input.sex !== "male" && input.sex !== "female") {
    return { code: "sex_invalid", messageZh: "性別只可選擇男或女。", messageEn: "Sex is male or female." };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.birthDate)) {
    return { code: "birth_date_invalid", messageZh: "請填寫出生日期。", messageEn: "Enter a date of birth." };
  }
  if (!districtByCode(input.districtCode)) {
    return { code: "district_invalid", messageZh: "請選擇所屬區。", messageEn: "Choose a district." };
  }
  if (!input.building.trim() && !input.street.trim()) {
    return { code: "address_incomplete", messageZh: "大廈名稱和門牌號數及街道名稱至少填一項。", messageEn: "Enter a building or a street." };
  }
  return passwordError(input.password, input.passwordConfirm);
}

export async function registerAccount(input: RegistrationInput): Promise<{ id: number; nameZh: string | null; nameEn: string } | FieldError> {
  const invalid = validateRegistration(input);
  if (invalid) return invalid;
  const phoneOk = await passMatches(input.phonePass, "phone", input.phone);
  const emailOk = await passMatches(input.emailPass, "email", input.email);
  if (!phoneOk || !emailOk) {
    return { code: "verification_required", messageZh: "請先完成手提電話和電郵驗證。", messageEn: "Verify the mobile number and email address first." };
  }
  const hkid = normalizeHkid(input.hkid);
  const hkidKey = hkid === TEST_HKID ? null : hkid;
  try {
    const [result] = await pool.query<ResultSetHeader>(
      `INSERT INTO accounts
        (name_zh, name_en, no_chinese_name, hkid, hkid_key, sex, birth_date, phone, email, password_hash,
         district_code, flat, floor, block, building, estate, street, address_status,
         phone_verified_at, email_verified_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
      [
        input.noChineseName ? null : input.nameZh.trim(),
        input.nameEn.trim(),
        input.noChineseName ? 1 : 0,
        hkid,
        hkidKey,
        input.sex,
        input.birthDate,
        input.phone.trim(),
        input.email.trim(),
        await hashSecret(input.password),
        input.districtCode,
        blankToNull(input.flat),
        blankToNull(input.floor),
        blankToNull(input.block),
        blankToNull(input.building),
        blankToNull(input.estate),
        blankToNull(input.street),
      ],
    );
    return { id: result.insertId, nameZh: input.noChineseName ? null : input.nameZh.trim(), nameEn: input.nameEn.trim() };
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code === "ER_DUP_ENTRY") {
      return { code: "hkid_registered", messageZh: "該號碼已經註冊。", messageEn: "This number is already registered." };
    }
    throw error;
  }
}

export const districtCodes = DISTRICTS.map((district) => district.code);
