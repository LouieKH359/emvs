import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import { districtByCode, normalizeHkid } from "@emvs/shared";
import { pool } from "../db/pool.js";
import { iamPerson } from "../gateways/iamSmart.js";
import type { FieldError } from "./passwordPolicy.js";

type ProfileRow = RowDataPacket & {
  name_zh: string | null;
  name_en: string;
  sex: "male" | "female";
  birth_date: Date | string;
  hkid: string;
  phone: string | null;
  email: string | null;
  iam_bound: number;
  district_code: string | null;
  constituency_code: string | null;
  flat: string | null;
  floor: string | null;
  block: string | null;
  building: string | null;
  estate: string | null;
  street: string | null;
  address_status: "pending" | "approved" | "rejected";
};

export type ProofRecord = {
  originalName: string;
  storedName: string;
  mediaType: string;
  sizeBytes: number;
};

function dateText(value: Date | string): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return String(value).slice(0, 10);
}

function addressOf(row: {
  district_code: string | null;
  constituency_code?: string | null;
  flat: string | null;
  floor: string | null;
  block: string | null;
  building: string | null;
  estate: string | null;
  street: string | null;
  status: string;
}) {
  return {
    districtCode: row.district_code,
    constituencyCode: row.constituency_code ?? null,
    flat: row.flat,
    floor: row.floor,
    block: row.block,
    building: row.building,
    estate: row.estate,
    street: row.street,
    status: row.status,
  };
}

export async function loadProfile(accountId: number) {
  const [rows] = await pool.query<ProfileRow[]>(
    `SELECT name_zh, name_en, sex, birth_date, hkid, phone, email, iam_bound, district_code,
            constituency_code, flat, floor, block, building, estate, street, address_status
     FROM accounts WHERE id = ?`,
    [accountId],
  );
  const row = rows[0];
  if (!row) return null;
  const [nameRows] = await pool.query<RowDataPacket[]>(
    `SELECT name_zh, name_en, no_chinese_name, status FROM name_changes
     WHERE account_id = ? AND status = 'pending' ORDER BY id DESC LIMIT 1`,
    [accountId],
  );
  const [addressRows] = await pool.query<RowDataPacket[]>(
    `SELECT district_code, flat, floor, block, building, estate, street, status FROM address_changes
     WHERE account_id = ? AND status = 'pending' ORDER BY id DESC LIMIT 1`,
    [accountId],
  );
  const pendingName = nameRows[0];
  const pendingAddress = addressRows[0];
  return {
    nameZh: row.name_zh,
    nameEn: row.name_en,
    sex: row.sex,
    birthDate: dateText(row.birth_date),
    hkid: row.hkid,
    phone: row.phone,
    email: row.email,
    iamBound: Boolean(row.iam_bound),
    address: addressOf({ ...row, status: row.address_status }),
    pendingName: pendingName
      ? {
          nameZh: pendingName.name_zh as string | null,
          nameEn: String(pendingName.name_en),
          noChineseName: Boolean(pendingName.no_chinese_name),
          status: "pending",
        }
      : null,
    pendingAddress: pendingAddress ? addressOf({ ...pendingAddress, status: "pending" } as ProfileRow & { status: string }) : null,
  };
}

async function pending(table: "name_changes" | "address_changes", accountId: number): Promise<boolean> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id FROM ${table} WHERE account_id = ? AND status = 'pending' LIMIT 1`,
    [accountId],
  );
  return Boolean(rows[0]);
}

export async function saveNameChange(
  accountId: number,
  input: { nameZh: string; nameEn: string; noChineseName: boolean },
  proofs: ProofRecord[],
): Promise<{ id: number } | FieldError> {
  if (!input.nameEn.trim()) {
    return { code: "english_name_required", messageZh: "請填寫英文姓名。", messageEn: "Enter an English name." };
  }
  if (!input.noChineseName && !input.nameZh.trim()) {
    return { code: "chinese_name_required", messageZh: "請填寫中文姓名，或聲明身份證上沒有中文姓名。", messageEn: "Enter a Chinese name, or say the identity card has none." };
  }
  if (proofs.length < 1 || proofs.length > 3) {
    return { code: "proof_count", messageZh: "請上傳一至三個證明檔案。", messageEn: "Upload one to three proof files." };
  }
  if (await pending("name_changes", accountId)) {
    return { code: "name_pending", messageZh: "已有等待審核的改名。", messageEn: "A name change is already waiting for review." };
  }
  const [result] = await pool.query<ResultSetHeader>(
    `INSERT INTO name_changes (account_id, name_zh, name_en, no_chinese_name) VALUES (?, ?, ?, ?)`,
    [accountId, input.noChineseName ? null : input.nameZh.trim(), input.nameEn.trim(), input.noChineseName ? 1 : 0],
  );
  await storeProofs("name", result.insertId, proofs);
  return { id: result.insertId };
}

export async function saveAddressChange(
  accountId: number,
  input: { districtCode: string; flat: string; floor: string; block: string; building: string; estate: string; street: string },
  proofs: ProofRecord[],
): Promise<{ id: number } | FieldError> {
  if (!districtByCode(input.districtCode)) {
    return { code: "district_invalid", messageZh: "請選擇所屬區。", messageEn: "Choose a district." };
  }
  if (!input.building.trim() && !input.street.trim()) {
    return { code: "address_incomplete", messageZh: "大廈名稱和門牌號數及街道名稱至少填一項。", messageEn: "Enter a building or a street." };
  }
  if (proofs.length < 1 || proofs.length > 3) {
    return { code: "proof_count", messageZh: "請上傳一至三個證明檔案。", messageEn: "Upload one to three proof files." };
  }
  if (await pending("address_changes", accountId)) {
    return { code: "address_pending", messageZh: "已有等待審核的住址更改。", messageEn: "An address change is already waiting for review." };
  }
  const blank = (value: string) => value.trim() || null;
  const [result] = await pool.query<ResultSetHeader>(
    `INSERT INTO address_changes
      (account_id, district_code, flat, floor, block, building, estate, street)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [accountId, input.districtCode, blank(input.flat), blank(input.floor), blank(input.block), blank(input.building), blank(input.estate), blank(input.street)],
  );
  await storeProofs("address", result.insertId, proofs);
  return { id: result.insertId };
}

async function storeProofs(kind: "name" | "address", ownerId: number, proofs: ProofRecord[]): Promise<void> {
  for (const proof of proofs) {
    await pool.query(
      `INSERT INTO proof_files (owner_kind, owner_id, original_name, stored_name, media_type, size_bytes)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [kind, ownerId, proof.originalName, proof.storedName, proof.mediaType, proof.sizeBytes],
    );
  }
}

export async function bindIdentity(
  accountId: number,
  choice: string,
): Promise<{ status: "bound" } | FieldError> {
  const person = iamPerson(choice);
  if (!person) {
    return { code: "invalid_request", messageZh: "請選擇智方便傳回的身份。", messageEn: "Choose the identity returned by iAM Smart." };
  }
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT id, hkid, iam_bound FROM accounts WHERE id = ?",
    [accountId],
  );
  const account = rows[0];
  if (!account) {
    return { code: "sign_in_required", messageZh: "請先登入。", messageEn: "Sign in first." };
  }
  if (normalizeHkid(person.hkid) !== normalizeHkid(String(account.hkid))) {
    return {
      code: "iam_mismatch",
      messageZh: "智方便傳回的身份證號碼與本賬戶不同，沒有綁定。",
      messageEn: "The identity card number from iAM Smart does not match this account. Nothing was linked.",
    };
  }
  const [taken] = await pool.query<RowDataPacket[]>(
    "SELECT id FROM accounts WHERE hkid = ? AND iam_bound = 1 AND id <> ? LIMIT 1",
    [normalizeHkid(person.hkid), accountId],
  );
  if (taken[0]) {
    return {
      code: "iam_taken",
      messageZh: "此智方便身份已經綁定其他賬戶，沒有綁定。",
      messageEn: "This iAM Smart identity is already linked to another account. Nothing was linked.",
    };
  }
  await pool.query("UPDATE accounts SET iam_bound = 1 WHERE id = ?", [accountId]);
  return { status: "bound" };
}
