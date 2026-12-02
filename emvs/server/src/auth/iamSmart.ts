import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import QRCode from "qrcode";
import { TEST_HKID, normalizeHkid } from "@emvs/shared";
import { pool } from "../db/pool.js";
import { hashSecret, randomToken, verifySecret } from "./secrets.js";
import { passwordError, type FieldError } from "./passwordPolicy.js";
import { iamPerson, type IamPerson } from "../gateways/iamSmart.js";
import { passMatches } from "./registration.js";

type AccountRow = RowDataPacket & {
  id: number;
  iam_bound: number;
  phone: string | null;
  email: string | null;
  password_hash: string | null;
  district_code: string | null;
  building: string | null;
  street: string | null;
};

type CurrentProfileRow = AccountRow & {
  flat: string | null;
  floor: string | null;
  block: string | null;
  estate: string | null;
  address_status: string;
  phone_verified_at: Date | null;
  email_verified_at: Date | null;
};

export function profileMissing(row: {
  phone: string | null;
  email: string | null;
  password_hash: string | null;
  district_code: string | null;
  building: string | null;
  street: string | null;
}): boolean {
  return !row.phone || !row.email || !row.password_hash || !row.district_code || (!row.building && !row.street);
}

export async function startChallenge(returnPath: string, pageOrigin: string, purpose = "sign_in"): Promise<{ token: string; image: string; confirmUrl: string }> {
  const token = randomToken();
  const confirmUrl = `${pageOrigin}/iam-smart/confirm?token=${token}`;
  await pool.query(
    "INSERT INTO iam_smart_challenges (token, return_path, purpose, expires_at) VALUES (?, ?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 10 MINUTE))",
    [token, returnPath || "/sign-in", purpose],
  );
  const image = await QRCode.toDataURL(confirmUrl, { margin: 1, width: 240 });
  return { token, image, confirmUrl };
}

export async function challengeState(token: string): Promise<{ status: string; needsProfile: boolean; returnPath: string; purpose: string } | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT status, needs_profile, return_path, purpose FROM iam_smart_challenges WHERE token = ? AND expires_at > UTC_TIMESTAMP()",
    [token],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    status: String(row.status),
    needsProfile: Boolean(row.needs_profile),
    returnPath: String(row.return_path),
    purpose: String(row.purpose),
  };
}

export async function markScanned(token: string): Promise<boolean> {
  const [result] = await pool.query<ResultSetHeader>(
    "UPDATE iam_smart_challenges SET status = 'scanned' WHERE token = ? AND status = 'waiting' AND expires_at > UTC_TIMESTAMP()",
    [token],
  );
  return result.affectedRows > 0 || (await challengeState(token)) !== null;
}

export async function recordChallenge(token: string, status: string, needsProfile = false): Promise<void> {
  await pool.query("UPDATE iam_smart_challenges SET status = ?, needs_profile = ? WHERE token = ?", [
    status,
    needsProfile ? 1 : 0,
    token,
  ]);
}
export async function challengeReturnPath(token: string): Promise<string | null> {
  const state = await challengeState(token);
  return state?.returnPath ?? null;
}

export async function confirmIdentity(
  choice: string,
  token: string,
): Promise<{ status: "signed_in"; accountId: number; needsProfile: boolean } | { status: "incomplete" } | { status: "cancel"; returnPath: string } | { status: "bind_offer" } | FieldError> {
  const returnPath = (await challengeReturnPath(token)) ?? "/sign-in";
  if (choice === "cancel") return { status: "cancel", returnPath };
  if (choice === "incomplete") return { status: "incomplete" };
  const person = iamPerson(choice);
  if (!person) {
    return { code: "invalid_request", messageZh: "請選擇智方便傳回的身份。", messageEn: "Choose the identity returned by iAM Smart." };
  }
  const hkid = normalizeHkid(person.hkid);
  if (hkid === TEST_HKID) {
    const id = await insertPerson(person, null);
    return { status: "signed_in", accountId: id, needsProfile: true };
  }
  const [rows] = await pool.query<AccountRow[]>(
    "SELECT id, iam_bound, phone, email, password_hash, district_code, building, street FROM accounts WHERE hkid_key = ?",
    [hkid],
  );
  const existing = rows[0];
  if (!existing) {
    const id = await insertPerson(person, hkid);
    return { status: "signed_in", accountId: id, needsProfile: true };
  }
  if (!existing.iam_bound) {
    // FR-46：已註冊但未綁定的，先問本人是否綁定；這裡只記錄狀態，不建立帳戶，也不登入。
    await pool.query("UPDATE iam_smart_challenges SET choice = ? WHERE token = ?", [choice, token]);
    await recordChallenge(token, "not_bound");
    return { status: "bind_offer" };
  }
  return { status: "signed_in", accountId: existing.id, needsProfile: profileMissing(existing) };
}

async function insertPerson(person: IamPerson, hkidKey: string | null): Promise<number> {
  const [result] = await pool.query<ResultSetHeader>(
    `INSERT INTO accounts
      (name_zh, name_en, no_chinese_name, hkid, hkid_key, sex, birth_date, iam_bound, address_status,
       phone, email, district_code, flat, floor, block, building, estate, street,
       phone_verified_at, email_verified_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'approved', ?, ?, ?, ?, ?, ?, ?, ?, ?, UTC_TIMESTAMP(), UTC_TIMESTAMP())`,
    [
      person.nameZh,
      person.nameEn,
      person.nameZh ? 0 : 1,
      normalizeHkid(person.hkid),
      hkidKey,
      person.sex,
      person.birthDate,
      person.phone,
      person.email,
      person.districtCode,
      blank(person.flat),
      blank(person.floor),
      blank(person.block),
      blank(person.building),
      blank(person.estate),
      blank(person.street),
    ],
  );
  return result.insertId;
}

export type ProfileInput = {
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

export async function saveProfile(accountId: number, input: ProfileInput): Promise<FieldError | null> {
  const invalid = passwordError(input.password, input.passwordConfirm);
  if (invalid) return invalid;
  const [rows] = await pool.query<CurrentProfileRow[]>(
    `SELECT id, iam_bound, phone, email, password_hash, district_code, building, street,
            flat, floor, block, estate, address_status, phone_verified_at, email_verified_at
     FROM accounts WHERE id = ?`,
    [accountId],
  );
  const current = rows[0];
  if (!current) {
    return { code: "sign_in_required", messageZh: "請先登入。", messageEn: "Sign in first." };
  }
  const phone = input.phone.trim();
  const email = input.email.trim();
  // 名冊帶回而且未改動的電話、電郵視為已驗證；改過的那一項仍要驗證碼。
  const phoneKept = Boolean(current.phone && current.phone.trim() === phone && current.phone_verified_at);
  const emailKept = Boolean(current.email && current.email.trim() === email && current.email_verified_at);
  const phoneOk = phoneKept || (await passMatches(input.phonePass, "phone", phone));
  const emailOk = emailKept || (await passMatches(input.emailPass, "email", email));
  if (!phoneOk || !emailOk) {
    return { code: "verification_required", messageZh: "請先完成手提電話和電郵驗證。", messageEn: "Verify the mobile number and email address first." };
  }
  const address = {
    districtCode: input.districtCode,
    flat: blank(input.flat),
    floor: blank(input.floor),
    block: blank(input.block),
    building: blank(input.building),
    estate: blank(input.estate),
    street: blank(input.street),
  };
  // 智方便已核實而且住址未改的，可以原樣保存；改動仍要有大廈或街道。
  const addressKept =
    current.address_status === "approved" &&
    current.district_code === address.districtCode &&
    (current.flat ?? null) === address.flat &&
    (current.floor ?? null) === address.floor &&
    (current.block ?? null) === address.block &&
    (current.building ?? null) === address.building &&
    (current.estate ?? null) === address.estate &&
    (current.street ?? null) === address.street;
  if (!addressKept && (!address.districtCode || (!address.building && !address.street))) {
    return { code: "address_incomplete", messageZh: "大廈名稱和門牌號數及街道名稱至少填一項。", messageEn: "Enter a building or a street." };
  }
  await pool.query(
    `UPDATE accounts SET phone = ?, email = ?, password_hash = ?, district_code = ?, flat = ?, floor = ?, block = ?, building = ?, estate = ?, street = ?,
       phone_verified_at = IF(?, UTC_TIMESTAMP(), phone_verified_at),
       email_verified_at = IF(?, UTC_TIMESTAMP(), email_verified_at)
     WHERE id = ?`,
    [
      phone,
      email,
      await hashSecret(input.password),
      address.districtCode,
      address.flat,
      address.floor,
      address.block,
      address.building,
      address.estate,
      address.street,
      phoneKept ? 0 : 1,
      emailKept ? 0 : 1,
      accountId,
    ],
  );
  return null;
}

function blank(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export type BindPreview = {
  person: { nameZh: string | null; nameEn: string; hkid: string; sex: string; birthDate: string };
  account: { phone: string | null; email: string | null; districtCode: string | null; building: string | null; street: string | null };
  needsPassword: boolean;
};

type ChallengeChoiceRow = RowDataPacket & { choice: string | null; status: string; purpose: string };

async function challengeChoice(token: string): Promise<string | null> {
  const [rows] = await pool.query<ChallengeChoiceRow[]>(
    "SELECT choice, status, purpose FROM iam_smart_challenges WHERE token = ? AND expires_at > UTC_TIMESTAMP()",
    [token],
  );
  const row = rows[0];
  if (!row || row.purpose !== "sign_in") return null;
  return row.choice;
}

export async function readBindPreview(token: string): Promise<BindPreview | { code: string; messageZh: string; messageEn: string }> {
  const choice = await challengeChoice(token);
  const person = choice ? iamPerson(choice) : null;
  if (!person) {
    return { code: "challenge_expired", messageZh: "請重新掃描二維碼。", messageEn: "Scan the code again." };
  }
  const [rows] = await pool.query<AccountRow[]>(
    "SELECT id, iam_bound, phone, email, password_hash, district_code, building, street FROM accounts WHERE hkid_key = ?",
    [normalizeHkid(person.hkid)],
  );
  const existing = rows[0];
  if (!existing) {
    return { code: "not_registered", messageZh: "這個號碼尚未註冊。", messageEn: "This identity is not registered." };
  }
  return {
    person: { nameZh: person.nameZh, nameEn: person.nameEn, hkid: person.hkid, sex: person.sex, birthDate: person.birthDate },
    account: {
      phone: existing.phone,
      email: existing.email,
      districtCode: existing.district_code,
      building: existing.building,
      street: existing.street,
    },
    needsPassword: !existing.password_hash,
  };
}

export type BindInput = {
  phone?: string;
  email?: string;
  districtCode?: string;
  building?: string;
  street?: string;
  password: string;
};

export async function bindUnbound(
  token: string,
  input: BindInput,
): Promise<{ accountId: number } | FieldError> {
  const choice = await challengeChoice(token);
  const person = choice ? iamPerson(choice) : null;
  if (!person) {
    return { code: "challenge_expired", messageZh: "請重新掃描二維碼。", messageEn: "Scan the code again." };
  }
  const [rows] = await pool.query<AccountRow[]>(
    "SELECT id, iam_bound, phone, email, password_hash, district_code, building, street FROM accounts WHERE hkid_key = ?",
    [normalizeHkid(person.hkid)],
  );
  const existing = rows[0];
  if (!existing) {
    return { code: "not_registered", messageZh: "這個號碼尚未註冊。", messageEn: "This identity is not registered." };
  }
  if (existing.password_hash) {
    const ok = await verifySecret(input.password, existing.password_hash);
    if (!ok) {
      return { code: "password_wrong", messageZh: "這個帳戶的密碼不正確。", messageEn: "That password is not correct for this account." };
    }
  } else {
    const weak = passwordError(input.password, input.password);
    if (weak) return weak;
    const hashed = await hashSecret(input.password);
    await pool.query("UPDATE accounts SET password_hash = ? WHERE id = ?", [hashed, existing.id]);
  }
  // 綁定這一步只確認密碼；電話、電郵、住址沿用帳戶原有資料，不在這一頁改。
  await pool.query("UPDATE accounts SET iam_bound = 1 WHERE id = ?", [existing.id]);
  await recordChallenge(token, "bound");
  return { accountId: existing.id };
}