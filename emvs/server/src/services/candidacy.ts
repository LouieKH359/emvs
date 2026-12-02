import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ResultSetHeader, RowDataPacket } from "mysql2";
import type { ApiErrorBody, CandidacyRound, CandidacyView, PollCategory } from "@emvs/shared";
import { randomToken } from "../auth/secrets.js";
import { pool } from "../db/pool.js";

type Failure = { ok: false; status: number; body: ApiErrorBody };
type Success<T> = { ok: true; value: T };
export type CandidacyResult<T> = Success<T> | Failure;

/** FR-51：行政长官 40 岁，立法会与区议会 21 岁，按投票开始日计算。 */
const MIN_AGE: Partial<Record<PollCategory, number>> = {
  chief_executive: 40,
  legislative_council: 21,
  district_council: 21,
};

type PollRow = RowDataPacket & {
  id: string;
  category: PollCategory;
  title_zh: string;
  title_en: string;
  status: string;
  candidacy_opens_at: Date | null;
  candidacy_closes_at: Date | null;
  voting_opens_at: Date | null;
  requires_photo: number | null;
};

type RoundRow = RowDataPacket & {
  id: string;
  round: number;
  status: CandidacyRound["status"];
  manifesto_zh: string;
  manifesto_en: string;
  contact_phone: string | null;
  contact_email: string | null;
  photo_width: number | null;
  photo_height: number | null;
  submitted_at: Date;
  decided_at: Date | null;
  reasons: string | null;
  note: string | null;
};

/** 參選照片的存法沿用個人資料證明檔案：記憶體收檔、檢查後寫入 data 目錄。 */
export type CandidacyPhoto = {
  buffer: Buffer;
  originalName: string;
  mediaType: string;
  sizeBytes: number;
};

const PHOTO_MAX_BYTES = 2 * 1024 * 1024;
const PHOTO_MIN_WIDTH = 600;
const PHOTO_MIN_HEIGHT = 800;
const PHOTO_TYPES = ["image/jpeg", "image/png"];
const photoDirectory = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../data/candidacy-photos");

function iso(value: Date | string | null): string | null {
  if (!value) return null;
  return (value instanceof Date ? value : new Date(value)).toISOString();
}

function roundOf(row: RoundRow): CandidacyRound {
  return {
    id: String(row.id),
    round: Number(row.round),
    status: row.status,
    manifestoZh: String(row.manifesto_zh),
    manifestoEn: String(row.manifesto_en),
    contactPhone: row.contact_phone ? String(row.contact_phone) : null,
    contactEmail: row.contact_email ? String(row.contact_email) : null,
    photoWidth: row.photo_width === null ? null : Number(row.photo_width),
    photoHeight: row.photo_height === null ? null : Number(row.photo_height),
    submittedAt: iso(row.submitted_at) ?? new Date().toISOString(),
    decidedAt: iso(row.decided_at),
    reasons: row.reasons ? String(row.reasons).split(",").filter(Boolean) : [],
    note: row.note ? String(row.note) : null,
  };
}

export const blockMessages: Record<string, ApiErrorBody> = {
  candidacy_not_open: {
    code: "candidacy_not_open",
    messageZh: "這一場沒有開放參選。",
    messageEn: "This poll is not open for candidacy.",
  },
  candidacy_not_yet: {
    code: "candidacy_not_yet",
    messageZh: "這一場的參選時段還未開始。",
    messageEn: "The candidacy period for this poll has not started.",
  },
  candidacy_closed: {
    code: "candidacy_closed",
    messageZh: "這一場的參選時段已經結束。",
    messageEn: "The candidacy period for this poll has closed.",
  },
  candidacy_started_voting: {
    code: "candidacy_started_voting",
    messageZh: "這一場已經開始投票，不能再提交或重新提交參選申請。",
    messageEn: "Voting has started, so no further candidacy application can be submitted.",
  },
  candidacy_pending: {
    code: "candidacy_pending",
    messageZh: "你這一場的申請正在等待審核。",
    messageEn: "Your application for this poll is waiting for review.",
  },
  candidacy_approved: {
    code: "candidacy_approved",
    messageZh: "你已經獲准在這一場參選。",
    messageEn: "You are already an approved candidate for this poll.",
  },
  candidacy_rejected_locked: {
    code: "candidacy_rejected_locked",
    messageZh: "你這一場的申請已被拒絕，不能再申請。",
    messageEn: "Your application for this poll was rejected and cannot be submitted again.",
  },
  candidacy_group_blocked: {
    code: "candidacy_group_blocked",
    messageZh: "帶審核級別的帳戶不能申請參選，見 FR-48。",
    messageEn: "An account with a review level cannot apply for candidacy.",
  },
  candidacy_too_young: {
    code: "candidacy_too_young",
    messageZh: "按這一場的投票開始日，你未滿這一類選舉的最低年齡。",
    messageEn: "You are below the minimum age for this election on its voting start date.",
  },
  candidacy_empty_manifesto: {
    code: "candidacy_empty_manifesto",
    messageZh: "中英文政綱都要填寫。",
    messageEn: "Write the manifesto in both languages.",
  },
  candidacy_too_long: {
    code: "candidacy_too_long",
    messageZh: "政綱超過長度上限（中文 2000 字、英文 8000 字）。",
    messageEn: "The manifesto is too long (2000 Chinese characters, 8000 English characters).",
  },
  candidacy_photo_required: {
    code: "candidacy_photo_required",
    messageZh: "這一場要求參選照片，請上傳一張 JPEG 或 PNG。",
    messageEn: "This poll requires a candidacy photo. Upload a JPEG or PNG image.",
  },
  candidacy_photo_invalid: {
    code: "candidacy_photo_invalid",
    messageZh: "參選照片須為 JPEG 或 PNG，不超過 2 MB，寬至少 600、高至少 800。",
    messageEn: "The candidacy photo must be JPEG or PNG, at most 2 MB, and at least 600 wide and 800 high.",
  },
  candidacy_contact_invalid: {
    code: "candidacy_contact_invalid",
    messageZh: "聯絡電話或電郵格式不正確。",
    messageEn: "The contact phone or email is not valid.",
  },
  candidacy_nothing_to_withdraw: {
    code: "candidacy_nothing_to_withdraw",
    messageZh: "你這一場沒有可以撤回的參選。",
    messageEn: "There is no approved candidacy to withdraw for this poll.",
  },
  profile_incomplete: {
    code: "profile_incomplete",
    messageZh: "請先補上聯絡資料，才可以申請參選。",
    messageEn: "Complete your contact details before applying for candidacy.",
  },
  address_not_approved: {
    code: "address_not_approved",
    messageZh: "你的住址尚未審核通過，未能在這一場申請參選。",
    messageEn: "Your address has not been approved, so you cannot apply for candidacy in this poll.",
  },
  district_mismatch: {
    code: "district_mismatch",
    messageZh: "這一場只限所屬地區的選民申請參選。",
    messageEn: "Only residents of that district can apply for candidacy in this poll.",
  },
  candidacy_cannot_withdraw: {
    code: "candidacy_cannot_withdraw",
    messageZh: "這一場已經開始投票，不能再撤回。",
    messageEn: "Voting has started, so the candidacy can no longer be withdrawn.",
  },
};

function fail(code: keyof typeof blockMessages, status = 409): Failure {
  return { ok: false, status, body: blockMessages[code] };
}

function pngSize(buffer: Buffer): { width: number; height: number } | null {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (buffer.length < 24 || !buffer.subarray(0, 8).equals(signature)) return null;
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
}

function jpegSize(buffer: Buffer): { width: number; height: number } | null {
  if (buffer.length < 4 || buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < buffer.length) {
    if (buffer[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = buffer[offset + 1];
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    // 沒有長度欄位的標記：SOI、EOI、TEM 與 RST。
    if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2;
      continue;
    }
    const length = buffer.readUInt16BE(offset + 2);
    if (length < 2 || offset + 2 + length > buffer.length) return null;
    // SOF0 至 SOF15，不含 DHT、JPG 與 DAC。
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc
    ) {
      return { width: buffer.readUInt16BE(offset + 7), height: buffer.readUInt16BE(offset + 5) };
    }
    offset += 2 + length;
  }
  return null;
}

function photoSize(buffer: Buffer, mediaType: string): { width: number; height: number } | null {
  if (mediaType === "image/png") return pngSize(buffer);
  if (mediaType === "image/jpeg") return jpegSize(buffer);
  return null;
}

/** 回傳問題代號；照片合格就回 null。 */
function photoProblem(photo: CandidacyPhoto | null): keyof typeof blockMessages | null {
  if (!photo) return null;
  if (!PHOTO_TYPES.includes(photo.mediaType)) return "candidacy_photo_invalid";
  if (photo.sizeBytes <= 0 || photo.sizeBytes > PHOTO_MAX_BYTES) return "candidacy_photo_invalid";
  const size = photoSize(photo.buffer, photo.mediaType);
  if (!size || size.width < PHOTO_MIN_WIDTH || size.height < PHOTO_MIN_HEIGHT) {
    return "candidacy_photo_invalid";
  }
  return null;
}

async function keepPhoto(photo: CandidacyPhoto): Promise<string> {
  await mkdir(photoDirectory, { recursive: true });
  const extension = photo.mediaType === "image/png" ? "png" : "jpg";
  const storedName = `${randomToken()}.${extension}`;
  await writeFile(path.join(photoDirectory, storedName), photo.buffer);
  return storedName;
}

async function pollOf(pollId: string): Promise<PollRow | null> {
  const [rows] = await pool.query<PollRow[]>(
    `SELECT id, category, title_zh, title_en, status, candidacy_opens_at, candidacy_closes_at, voting_opens_at,
            requires_photo
       FROM elections WHERE id = ?`,
    [pollId],
  );
  return rows[0] ?? null;
}

async function roundsOf(pollId: string, accountId: number): Promise<RoundRow[]> {
  const [rows] = await pool.query<RoundRow[]>(
    `SELECT id, round, status, manifesto_zh, manifesto_en, contact_phone, contact_email,
            photo_width, photo_height, submitted_at, decided_at, reasons, note
       FROM candidacy_applications WHERE election_id = ? AND account_id = ? ORDER BY round`,
    [pollId, accountId],
  );
  return rows;
}

/** 审核级别不能参选，见 FR-48。系统管理员在路由层已经被挡住。 */
async function hasReviewLevel(accountId: number): Promise<boolean> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT role_key, level, expires_at FROM account_roles WHERE account_id = ?",
    [accountId],
  );
  const row = rows[0];
  if (!row) return false;
  if (row.expires_at && new Date(row.expires_at).getTime() <= Date.now()) return false;
  return row.role_key === "reviewer";
}

function ageOn(birthDate: string | Date, onDate: Date): number {
  // mysql2 默認把 DATE 讀成 JS Date；先轉回 YYYY-MM-DD，否則 slice 會得到
  // 「Sun Jun 02」這種字串，Date 解析失敗，年齡永遠算不出來。
  const day = birthDate instanceof Date ? birthDate.toISOString().slice(0, 10) : String(birthDate).slice(0, 10);
  const birth = new Date(`${day}T00:00:00.000Z`);
  let age = onDate.getUTCFullYear() - birth.getUTCFullYear();
  const monthDiff = onDate.getUTCMonth() - birth.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && onDate.getUTCDate() < birth.getUTCDate())) age -= 1;
  return age;
}

export async function readCandidacy(accountId: number, pollId: string): Promise<CandidacyResult<CandidacyView>> {
  const poll = await pollOf(pollId);
  if (!poll) {
    return {
      ok: false,
      status: 404,
      body: { code: "not_found", messageZh: "找不到這一場。", messageEn: "This poll was not found." },
    };
  }
  const rounds = await roundsOf(pollId, accountId);
  const latest = rounds.length > 0 ? roundOf(rounds[rounds.length - 1]) : null;
  const now = new Date();
  const opens = poll.candidacy_opens_at ? new Date(poll.candidacy_opens_at) : null;
  const closes = poll.candidacy_closes_at ? new Date(poll.candidacy_closes_at) : null;
  const votingStarts = poll.voting_opens_at ? new Date(poll.voting_opens_at) : null;
  const votingStarted =
    ["voting", "closed", "ended", "confirmed", "cancelled"].includes(String(poll.status)) ||
    (votingStarts !== null && now.getTime() >= votingStarts.getTime());

  let blockCode: string | null = null;
  if (latest?.status === "pending") blockCode = "candidacy_pending";
  else if (latest?.status === "rejected") blockCode = "candidacy_rejected_locked";
  else if (votingStarted) blockCode = "candidacy_started_voting";
  // FR-20：已通過的人可以在投票開始前修改政綱，重新送審，不必先撤回。
  else if (latest?.status === "approved") {
    if (await hasReviewLevel(accountId)) blockCode = "candidacy_group_blocked";
  } else if (!opens || !closes) blockCode = "candidacy_not_open";
  else if (now.getTime() < opens.getTime()) blockCode = "candidacy_not_yet";
  else if (now.getTime() > closes.getTime()) blockCode = "candidacy_closed";
  else if (await hasReviewLevel(accountId)) blockCode = "candidacy_group_blocked";
  else {
    // FR-46 與 FR-55：資料未補齊、住址未核實，或不住在這一場的地區，都不能參選。
    const [applicants] = await pool.query<RowDataPacket[]>(
      `SELECT birth_date, password_hash, address_status, district_code, constituency_code
         FROM accounts WHERE id = ?`,
      [accountId],
    );
    const applicant = applicants[0] as
      | { birth_date: Date; password_hash: string | null; address_status: string; district_code: string; constituency_code: string | null }
      | undefined;
    if (!applicant || !applicant.password_hash) {
      blockCode = "profile_incomplete";
    } else {
      const byDistrict = poll.category === "district_council";
      if (byDistrict && applicant.address_status !== "approved") {
        blockCode = "address_not_approved";
      } else if (MIN_AGE[poll.category] !== undefined && votingStarts) {
        if (
          applicant.birth_date &&
          ageOn(applicant.birth_date, votingStarts) < (MIN_AGE[poll.category] ?? 0)
        ) {
          blockCode = "candidacy_too_young";
        }
      }
    }
  }

  return {
    ok: true,
    value: {
      pollId: String(poll.id),
      titleZh: String(poll.title_zh),
      titleEn: String(poll.title_en),
      category: poll.category,
      opensAt: iso(poll.candidacy_opens_at),
      closesAt: iso(poll.candidacy_closes_at),
      votingStarted,
      requiresPhoto: Boolean(poll.requires_photo),
      canApply: blockCode === null,
      blockCode,
      nextRound: (latest?.round ?? 0) + 1,
      latest,
      rounds: rounds.map(roundOf),
    },
  };
}

function characterCount(value: string): number {
  return Array.from(value).length;
}

function emailLooksValid(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export async function submitCandidacy(
  accountId: number,
  pollId: string,
  input: {
    manifestoZh: string;
    manifestoEn: string;
    contactPhone?: string;
    contactEmail?: string;
    photo?: CandidacyPhoto | null;
    confirm: boolean;
  },
  session: { accountId?: number; adminId?: number },
): Promise<CandidacyResult<{ round: number; id: string }>> {
  if (!input.confirm) {
    return {
      ok: false,
      status: 400,
      body: {
        code: "confirmation_required",
        messageZh: "請再確認一次才提交。",
        messageEn: "Confirm once more before submitting.",
      },
    };
  }
  const manifestoZh = input.manifestoZh.trim();
  const manifestoEn = input.manifestoEn.trim();
  if (!manifestoZh || !manifestoEn) return fail("candidacy_empty_manifesto", 400);
  if (characterCount(manifestoZh) > 2000 || characterCount(manifestoEn) > 8000) {
    return fail("candidacy_too_long", 400);
  }
  const contactPhone = (input.contactPhone ?? "").trim();
  const contactEmail = (input.contactEmail ?? "").trim();
  if (
    contactPhone.length > 32 ||
    contactEmail.length > 200 ||
    (contactEmail.length > 0 && !emailLooksValid(contactEmail))
  ) {
    return fail("candidacy_contact_invalid", 400);
  }

  const current = await readCandidacy(accountId, pollId);
  if (!current.ok) return current;
  if (!current.value.canApply) return fail(current.value.blockCode as keyof typeof blockMessages);

  const photo = input.photo ?? null;
  if (!photo && current.value.requiresPhoto) return fail("candidacy_photo_required", 400);
  const problem = photoProblem(photo);
  if (problem) return fail(problem, 400);

  // FR-50：申請表上的聯絡方式與帳戶分開，留空就存空，不把帳戶的電話電郵抄進來。
  const storedPhone = contactPhone || null;
  const storedEmail = contactEmail || null;
  const storedPhotoName = photo ? await keepPhoto(photo) : null;
  const dimensions = photo ? photoSize(photo.buffer, photo.mediaType) : null;

  const round = current.value.nextRound;
  const [result] = await pool.query<ResultSetHeader>(
    `INSERT INTO candidacy_applications
       (election_id, account_id, round, status, manifesto_zh, manifesto_en, contact_phone, contact_email,
        photo_stored_name, photo_original_name, photo_media_type, photo_size_bytes, photo_width, photo_height)
     VALUES (?, ?, ?, 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      pollId,
      accountId,
      round,
      manifestoZh,
      manifestoEn,
      storedPhone || null,
      storedEmail || null,
      storedPhotoName,
      photo ? path.basename(photo.originalName).slice(0, 200) : null,
      photo?.mediaType ?? null,
      photo?.sizeBytes ?? null,
      dimensions?.width ?? null,
      dimensions?.height ?? null,
    ],
  );
  await pool.query(
    `INSERT INTO operation_logs (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
     VALUES (?, ?, 'candidacy.submitted', 'candidacy', ?, ?, ?)`,
    [
      session.adminId ? "admin" : "account",
      session.adminId ?? accountId,
      String(result.insertId),
      `參選申請 #${result.insertId}（第 ${round} 輪）已提交`,
      `Candidacy application #${result.insertId} (round ${round}) submitted`,
    ],
  );
  return { ok: true, value: { round, id: String(result.insertId) } };
}

export async function withdrawCandidacy(
  accountId: number,
  pollId: string,
  input: { confirm: boolean },
  session: { accountId?: number; adminId?: number },
): Promise<CandidacyResult<{ withdrawn: true }>> {
  if (!input.confirm) {
    return {
      ok: false,
      status: 400,
      body: {
        code: "confirmation_required",
        messageZh: "請再確認一次才撤回。",
        messageEn: "Confirm once more before withdrawing.",
      },
    };
  }
  const current = await readCandidacy(accountId, pollId);
  if (!current.ok) return current;
  if (current.value.votingStarted) return fail("candidacy_cannot_withdraw");

  // FR-52：下架的是正在顯示的那一輪，即使之後又交了一份待審核的修改。
  const [approvedRows] = await pool.query<RowDataPacket[]>(
    `SELECT id, option_id, manifesto_id FROM candidacy_applications
      WHERE election_id = ? AND account_id = ? AND status = 'approved'
      ORDER BY round DESC LIMIT 1`,
    [pollId, accountId],
  );
  const approved = approvedRows[0] as
    | { id: string; option_id: string | null; manifesto_id: string | null }
    | undefined;
  if (!approved) return fail("candidacy_nothing_to_withdraw");

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query<RowDataPacket[]>(
      "SELECT option_id, manifesto_id FROM candidacy_applications WHERE id = ? FOR UPDATE",
      [approved.id],
    );
    await connection.query(
      "UPDATE candidacy_applications SET status = 'withdrawn', decided_at = UTC_TIMESTAMP() WHERE id = ?",
      [approved.id],
    );
    // 一併結束之後才交、仍在待審核的修改，否則撤回後還留著一份申請。
    await connection.query(
      `UPDATE candidacy_applications SET status = 'withdrawn', decided_at = UTC_TIMESTAMP()
        WHERE election_id = ? AND account_id = ? AND status = 'pending'`,
      [pollId, accountId],
    );
    const optionId = rows[0]?.option_id ?? approved.option_id;
    const manifestoId = rows[0]?.manifesto_id ?? approved.manifesto_id;
    if (optionId) {
      await connection.query("DELETE FROM poll_options WHERE id = ?", [optionId]);
    }
    if (manifestoId) {
      await connection.query("UPDATE manifestos SET withdrawn = 1 WHERE id = ?", [manifestoId]);
    }
    await connection.query(
      `INSERT INTO operation_logs (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
       VALUES (?, ?, 'candidacy.withdrawn', 'candidacy', ?, ?, ?)`,
      [
        session.adminId ? "admin" : "account",
        session.adminId ?? accountId,
        approved.id,
        `參選申請 #${approved.id} 已撤回`,
        `Candidacy application #${approved.id} withdrawn`,
      ],
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
  return { ok: true, value: { withdrawn: true } };
}
