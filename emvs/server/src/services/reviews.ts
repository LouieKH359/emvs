import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type {
  AccountGroup,
  AccountGroupKey,
  ApiErrorBody,
  ReviewAccount,
  ReviewCounts,
  ReviewDetail,
  ReviewItem,
  ReviewKind,
  ReviewProof,
  ReviewReason,
  ReviewOutcome,
} from "@emvs/shared";
import { constituencyByCode, constituenciesOfDistrict, districtByCode, REVIEW_LEVEL, reasonByCode } from "@emvs/shared";
import { pool } from "../db/pool.js";
import { notifyReviewDecision } from "./messages.js";

/** 審核人員能處理到哪一級；系統管理員按 FR-28 直接審全部，當三級用。 */
export async function reviewerLevel(session: {
  adminId?: number;
  accountId?: number;
}): Promise<number> {
  if (session.adminId) return 3;
  if (!session.accountId) return 0;
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT role_key, level, expires_at FROM account_roles WHERE account_id = ?",
    [session.accountId],
  );
  const row = rows[0];
  if (!row || row.role_key !== "reviewer" || row.level === null) return 0;
  if (row.expires_at && new Date(row.expires_at as string | Date).getTime() <= Date.now()) return 0;
  return Number(row.level);
}

function iso(value: Date | string): string {
  return new Date(value).toISOString();
}

function groupOf(row: RowDataPacket): AccountGroup {
  if (!row.role_key) {
    return { key: "general", level: null, titleZh: null, titleEn: null, paused: false };
  }
  const expiresAt = row.expires_at ? new Date(row.expires_at as string | Date).getTime() : null;
  return {
    key: row.role_key as AccountGroupKey,
    level: row.level === null || row.level === undefined ? null : Number(row.level),
    titleZh: (row.title_zh as string | null) ?? null,
    titleEn: (row.title_en as string | null) ?? null,
    paused: expiresAt !== null && expiresAt <= Date.now(),
  };
}

const ACCOUNT_COLUMNS = `a.id, a.name_zh, a.name_en, a.hkid, a.sex, a.birth_date, a.phone, a.email,
       a.district_code, a.flat, a.floor, a.block, a.building, a.estate, a.street,
       a.constituency_code, r.role_key, r.level, r.title_zh, r.title_en, r.expires_at`;

function accountOf(row: RowDataPacket): ReviewAccount {
  const district = row.district_code ? districtByCode(String(row.district_code)) : null;
  return {
    id: String(row.id),
    nameZh: (row.name_zh as string | null) ?? null,
    nameEn: String(row.name_en),
    hkid: String(row.hkid),
    sex: row.sex as "male" | "female",
    birthDate: new Date(row.birth_date as string | Date).toISOString().slice(0, 10),
    phone: (row.phone as string | null) ?? null,
    email: (row.email as string | null) ?? null,
    districtCode: (row.district_code as string | null) ?? null,
    districtZh: district?.zh ?? null,
    districtEn: district?.en ?? null,
    constituencyCode: (row.constituency_code as string | null) ?? null,
    address: {
      flat: (row.flat as string | null) || null,
      floor: (row.floor as string | null) || null,
      block: (row.block as string | null) || null,
      building: (row.building as string | null) || null,
      estate: (row.estate as string | null) || null,
      street: (row.street as string | null) || null,
    },
    group: groupOf(row),
    expiresAt: row.expires_at ? new Date(row.expires_at as string | Date).toISOString() : null,
  };
}

/** 隊列裡的一行摘要，只寫這個人交了什麼，不寫完整身份資料。 */
type QueueRow = RowDataPacket & {
  id: number;
  account_id: number;
  created_at: Date;
  name_zh: string | null;
  name_en: string;
  detail_zh: string | null;
  detail_en: string | null;
};

export async function listReviews(level: number): Promise<ReviewItem[]> {
  const items: ReviewItem[] = [];
  if (level >= REVIEW_LEVEL.name) {
    const [names] = await pool.query<QueueRow[]>(
      `SELECT c.id, c.account_id, c.created_at, a.name_zh, a.name_en,
              c.name_zh AS detail_zh, c.name_en AS detail_en
         FROM name_changes c INNER JOIN accounts a ON a.id = c.account_id
        WHERE c.status = 'pending' ORDER BY c.created_at`,
    );
    items.push(...names.map((row) => itemOf("name", row)));
  }
  if (level >= REVIEW_LEVEL.address) {
    const [addresses] = await pool.query<QueueRow[]>(
      `SELECT c.id, c.account_id, c.created_at, a.name_zh, a.name_en,
              c.district_code AS detail_zh, c.district_code AS detail_en
         FROM address_changes c INNER JOIN accounts a ON a.id = c.account_id
        WHERE c.status = 'pending' ORDER BY c.created_at`,
    );
    items.push(...addresses.map((row) => itemOf("address", row)));
  }
  if (level >= REVIEW_LEVEL.candidacy) {
    const [candidacies] = await pool.query<QueueRow[]>(
      `SELECT c.id, c.account_id, c.submitted_at AS created_at, a.name_zh, a.name_en,
              e.title_zh AS detail_zh, e.title_en AS detail_en
         FROM candidacy_applications c
         INNER JOIN accounts a ON a.id = c.account_id
         INNER JOIN elections e ON e.id = c.election_id
        WHERE c.status = 'pending' ORDER BY c.submitted_at`,
    );
    items.push(...candidacies.map((row) => itemOf("candidacy", row)));
  }
  if (level >= REVIEW_LEVEL.update) {
    const [updates] = await pool.query<QueueRow[]>(
      `SELECT u.id, u.account_id, u.created_at, a.name_zh, a.name_en,
              u.title_zh AS detail_zh, u.title_en AS detail_en
         FROM community_updates u INNER JOIN accounts a ON a.id = u.account_id
        WHERE u.status = 'pending' ORDER BY u.created_at`,
    );
    items.push(...updates.map((row) => itemOf("update", row)));
  }
  if (level >= REVIEW_LEVEL.poll_text) {
    const [polls] = await pool.query<QueueRow[]>(
      `SELECT e.id, e.account_id, e.created_at, a.name_zh, a.name_en,
              e.title_zh AS detail_zh, e.title_en AS detail_en
         FROM elections e INNER JOIN accounts a ON a.id = e.account_id
        WHERE e.text_review = 'pending' AND e.category = 'micro_poll'
        ORDER BY e.created_at`,
    );
    items.push(...polls.map((row) => itemOf("poll_text", row)));
  }
  return items.sort((left, right) => left.submittedAt.localeCompare(right.submittedAt));
}

export async function countReviews(level: number): Promise<ReviewCounts> {
  const counts: ReviewCounts = { name: 0, address: 0, candidacy: 0, update: 0, poll_text: 0 };
  if (level >= REVIEW_LEVEL.name) {
    const [names] = await pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM name_changes WHERE status = 'pending'",
    );
    counts.name = Number(names[0]?.total ?? 0);
  }
  if (level >= REVIEW_LEVEL.address) {
    const [addresses] = await pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM address_changes WHERE status = 'pending'",
    );
    counts.address = Number(addresses[0]?.total ?? 0);
  }
  if (level >= REVIEW_LEVEL.candidacy) {
    const [candidacies] = await pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM candidacy_applications WHERE status = 'pending'",
    );
    counts.candidacy = Number(candidacies[0]?.total ?? 0);
  }
  if (level >= REVIEW_LEVEL.update) {
    const [updates] = await pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM community_updates WHERE status = 'pending'",
    );
    counts.update = Number(updates[0]?.total ?? 0);
  }
  if (level >= REVIEW_LEVEL.poll_text) {
    const [polls] = await pool.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM elections WHERE text_review = 'pending' AND category = 'micro_poll'",
    );
    counts.poll_text = Number(polls[0]?.total ?? 0);
  }
  return counts;
}

function itemOf(kind: ReviewKind, row: QueueRow): ReviewItem {
  const district = kind === "address" && row.detail_zh ? districtByCode(String(row.detail_zh)) : null;
  const summary =
    kind === "address"
      ? {
          summaryZh: district ? `更改住址（${district.zh}）` : "更改住址",
          summaryEn: district ? `Address change (${district.en})` : "Address change",
        }
      : kind === "candidacy"
        ? {
            summaryZh: `參選申請（${row.detail_zh ?? ""}）`,
            summaryEn: `Candidacy (${row.detail_en ?? ""})`,
          }
        : kind === "update"
          ? {
              summaryZh: `社區近況（${row.detail_zh ?? ""}）`,
              summaryEn: `Community update (${row.detail_en ?? ""})`,
            }
          : kind === "poll_text"
            ? {
                summaryZh: `微投票文字（${row.detail_zh ?? ""}）`,
                summaryEn: `Micro-poll text (${row.detail_en ?? ""})`,
              }
            : { summaryZh: "更改姓名", summaryEn: "Name change" };
  return {
    kind,
    id: String(row.id),
    accountId: String(row.account_id),
    level: REVIEW_LEVEL[kind],
    nameZh: (row.name_zh as string | null) ?? null,
    nameEn: String(row.name_en),
    summaryZh: summary.summaryZh,
    summaryEn: summary.summaryEn,
    submittedAt: iso(row.created_at),
  };
}

export type DecisionResult =
  | { ok: true }
  | { ok: false; status: number; body: ApiErrorBody };

const notAllowed: ApiErrorBody = {
  code: "review_not_allowed",
  messageZh: "你沒有處理這一類申請的權限。",
  messageEn: "You cannot handle this kind of application.",
};

const notFound: ApiErrorBody = {
  code: "not_found",
  messageZh: "找不到這份申請。",
  messageEn: "This application was not found.",
};

export async function readReview(
  kind: string,
  id: string,
  level: number,
): Promise<ReviewDetail | null> {
  const parsedKind = kind as ReviewKind;
  if (!(parsedKind in REVIEW_LEVEL)) return null;
  if (level < REVIEW_LEVEL[parsedKind]) return null;
  if (parsedKind === "name") {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT c.id AS item_id, c.account_id, c.status, c.created_at, c.name_zh AS new_zh, c.name_en AS new_en,
              c.no_chinese_name, ${ACCOUNT_COLUMNS}
         FROM name_changes c
         INNER JOIN accounts a ON a.id = c.account_id
         LEFT JOIN account_roles r ON r.account_id = a.id
        WHERE c.id = ?`,
      [id],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      kind: "name",
      id: String(row.item_id),
      level: REVIEW_LEVEL.name,
      status: row.status,
      submittedAt: iso(row.created_at),
      account: accountOf(row),
      change: {
        kind: "name",
        nameZh: (row.new_zh as string | null) ?? null,
        nameEn: String(row.new_en),
        noChineseName: Boolean(row.no_chinese_name),
      },
      proofs: await proofsOf("name", id),
    };
  }
  if (parsedKind === "address") {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT c.id AS item_id, c.account_id, c.status, c.created_at, c.district_code AS new_district,
              c.flat AS new_flat, c.floor AS new_floor, c.block AS new_block,
              c.building AS new_building, c.estate AS new_estate, c.street AS new_street,
              ${ACCOUNT_COLUMNS}
         FROM address_changes c
         INNER JOIN accounts a ON a.id = c.account_id
         LEFT JOIN account_roles r ON r.account_id = a.id
        WHERE c.id = ?`,
      [id],
    );
    const row = rows[0];
    if (!row) return null;
    const district = districtByCode(String(row.new_district));
    return {
      kind: "address",
      id: String(row.item_id),
      level: REVIEW_LEVEL.address,
      status: row.status,
      submittedAt: iso(row.created_at),
      account: accountOf(row),
      change: {
        kind: "address",
        districtCode: String(row.new_district),
        districtZh: district?.zh ?? null,
        districtEn: district?.en ?? null,
        flat: (row.new_flat as string | null) ?? null,
        floor: (row.new_floor as string | null) ?? null,
        block: (row.new_block as string | null) ?? null,
        building: (row.new_building as string | null) ?? null,
        estate: (row.new_estate as string | null) ?? null,
        street: (row.new_street as string | null) ?? null,
      },
      proofs: await proofsOf("address", id),
    };
  }
  if (parsedKind === "candidacy") {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT c.id AS item_id, c.account_id, c.status, c.submitted_at, c.round, c.manifesto_zh, c.manifesto_en,
              e.title_zh AS poll_zh, e.title_en AS poll_en, ${ACCOUNT_COLUMNS}
         FROM candidacy_applications c
         INNER JOIN accounts a ON a.id = c.account_id
         INNER JOIN elections e ON e.id = c.election_id
         LEFT JOIN account_roles r ON r.account_id = a.id
        WHERE c.id = ?`,
      [id],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      kind: "candidacy",
      id: String(row.item_id),
      level: REVIEW_LEVEL.candidacy,
      status: row.status,
      submittedAt: iso(row.submitted_at),
      account: accountOf(row),
      change: {
        kind: "candidacy",
        pollTitleZh: String(row.poll_zh),
        pollTitleEn: String(row.poll_en),
        manifestoZh: String(row.manifesto_zh),
        manifestoEn: String(row.manifesto_en),
        round: Number(row.round),
      },
      proofs: [],
    };
  }
  if (parsedKind === "update") {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT u.id AS item_id, u.account_id, u.status, u.created_at,
              u.title_zh AS item_title_zh, u.title_en AS item_title_en,
              u.body_zh, u.body_en, u.district_zh, u.district_en,
              e.title_zh AS poll_zh, e.title_en AS poll_en, ${ACCOUNT_COLUMNS}
         FROM community_updates u
         INNER JOIN accounts a ON a.id = u.account_id
         LEFT JOIN account_roles r ON r.account_id = a.id
         LEFT JOIN elections e ON e.id = u.election_id
        WHERE u.id = ?`,
      [id],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      kind: "update",
      id: String(row.item_id),
      level: REVIEW_LEVEL.update,
      status: row.status,
      submittedAt: iso(row.created_at),
      account: accountOf(row),
      change: {
        kind: "update",
        titleZh: String(row.item_title_zh),
        titleEn: String(row.item_title_en),
        bodyZh: String(row.body_zh),
        bodyEn: String(row.body_en),
        districtZh: (row.district_zh as string | null) ?? null,
        districtEn: (row.district_en as string | null) ?? null,
        linkedPollTitleZh: (row.poll_zh as string | null) ?? null,
        linkedPollTitleEn: (row.poll_en as string | null) ?? null,
      },
      proofs: [],
    };
  }
  if (parsedKind === "poll_text") {
    const [rows] = await pool.query<RowDataPacket[]>(
      `SELECT e.id AS item_id, e.account_id, e.created_at, e.title_zh AS item_title_zh,
              e.title_en AS item_title_en, e.description_zh, e.description_en, e.text_review, ${ACCOUNT_COLUMNS}
         FROM elections e
         INNER JOIN accounts a ON a.id = e.account_id
         LEFT JOIN account_roles r ON r.account_id = a.id
        WHERE e.id = ?`,
      [id],
    );
    const row = rows[0];
    if (!row) return null;
    const [options] = await pool.query<RowDataPacket[]>(
      `SELECT name_zh, name_en, summary_zh, summary_en FROM poll_options
        WHERE election_id = ? ORDER BY seq`,
      [id],
    );
    return {
      kind: "poll_text",
      id: String(row.item_id),
      level: REVIEW_LEVEL.poll_text,
      status: row.text_review as ReviewDetail["status"],
      submittedAt: iso(row.created_at),
      account: accountOf(row),
      change: {
        kind: "poll_text",
        titleZh: String(row.item_title_zh),
        titleEn: String(row.item_title_en),
        descriptionZh: String(row.description_zh),
        descriptionEn: String(row.description_en),
        options: options.map((option) => ({
          nameZh: (option.name_zh as string | null) ?? null,
          nameEn: String(option.name_en),
          summaryZh: String(option.summary_zh),
          summaryEn: String(option.summary_en),
        })),
      },
      proofs: [],
    };
  }
  return null;
}

async function proofsOf(kind: "name" | "address", id: string): Promise<ReviewProof[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT id, original_name, media_type, size_bytes FROM proof_files
      WHERE owner_kind = ? AND owner_id = ? ORDER BY id`,
    [kind, id],
  );
  return rows.map((row) => ({
    id: String(row.id),
    originalName: String(row.original_name),
    mediaType: String(row.media_type),
    sizeBytes: Number(row.size_bytes),
  }));
}

/** 理由必須屬於這一類申請，且與結果是退回還是拒絕相符。 */
function checkReasons(kind: ReviewKind, result: Exclude<ReviewOutcome, "approved">, codes: string[]): ReviewReason[] | null {
  if (codes.length === 0) return null;
  const chosen: ReviewReason[] = [];
  for (const code of codes) {
    const reason = reasonByCode(code);
    if (!reason) return null;
    if (!reason.kinds.includes(kind) || reason.result !== result) return null;
    chosen.push(reason);
  }
  return chosen;
}

export async function decideReview(
  kind: string,
  id: string,
  input: {
    action: ReviewOutcome;
    reasons: string[];
    note: string;
    constituencyCode: string;
  },
  session: { adminId?: number; accountId?: number },
  level: number,
): Promise<DecisionResult> {
  const parsedKind = kind as ReviewKind;
  if (!(parsedKind in REVIEW_LEVEL)) return { ok: false, status: 404, body: notFound };
  if (level < REVIEW_LEVEL[parsedKind]) return { ok: false, status: 403, body: notAllowed };
  if (parsedKind === "candidacy") return decideCandidacy(id, input, session, level);
  if (parsedKind === "update") return decideUpdate(id, input, session, level);
  if (parsedKind === "poll_text") return decidePollText(id, input, session, level);
  if (parsedKind !== "name" && parsedKind !== "address") {
    return { ok: false, status: 404, body: notFound };
  }
  if (level < REVIEW_LEVEL[parsedKind]) return { ok: false, status: 403, body: notAllowed };

  const table = parsedKind === "name" ? "name_changes" : "address_changes";
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query<RowDataPacket[]>(
      `SELECT account_id, status${
        parsedKind === "address" ? ", district_code" : ", NULL AS district_code"
      } FROM ${table} WHERE id = ? FOR UPDATE`,
      [id],
    );
    const row = rows[0];
    if (!row) {
      await connection.rollback();
      return { ok: false, status: 404, body: notFound };
    }
    if (row.status !== "pending") {
      await connection.rollback();
      return {
        ok: false,
        status: 409,
        body: {
          code: "review_already_handled",
          messageZh: "這份申請已經處理過。",
          messageEn: "This application has already been handled.",
        },
      };
    }
    const accountId = Number(row.account_id);

    if (input.action === "approved") {
      if (parsedKind === "name") {
        const [changes] = await connection.query<RowDataPacket[]>(
          "SELECT name_zh, name_en, no_chinese_name FROM name_changes WHERE id = ?",
          [id],
        );
        await connection.query(
          "UPDATE accounts SET name_zh = ?, name_en = ?, no_chinese_name = ? WHERE id = ?",
          [changes[0].name_zh, changes[0].name_en, changes[0].no_chinese_name, accountId],
        );
      } else {
        const constituency = constituencyByCode(input.constituencyCode);
        if (!constituency || constituency.districtCode !== String(row.district_code)) {
          await connection.rollback();
          return {
            ok: false,
            status: 400,
            body: {
              code: "constituency_required",
              messageZh: "通過住址時，須從該區的地方選區中指定一個。",
              messageEn: "Approve an address only by choosing a constituency in that district.",
            },
          };
        }
        const [changes] = await connection.query<RowDataPacket[]>(
          `SELECT district_code, flat, floor, block, building, estate, street
             FROM address_changes WHERE id = ?`,
          [id],
        );
        await connection.query(
          `UPDATE accounts SET district_code = ?, flat = ?, floor = ?, block = ?, building = ?,
                  estate = ?, street = ?, address_status = 'approved', constituency_code = ?
            WHERE id = ?`,
          [
            changes[0].district_code,
            changes[0].flat,
            changes[0].floor,
            changes[0].block,
            changes[0].building,
            changes[0].estate,
            changes[0].street,
            constituency.code,
            accountId,
          ],
        );
      }
      await connection.query(`UPDATE ${table} SET status = 'approved' WHERE id = ?`, [id]);
    } else {
      const chosen = checkReasons(parsedKind, input.action, input.reasons);
      if (!chosen) {
        await connection.rollback();
        return {
          ok: false,
          status: 400,
          body: {
            code: "review_reason_required",
            messageZh: "退回或拒絕時，須選至少一個適用於這一類的理由。",
            messageEn: "Choose at least one reason that fits this kind of application.",
          },
        };
      }
      if (chosen.some((reason) => reason.needsNote) && !input.note.trim()) {
        await connection.rollback();
        return {
          ok: false,
          status: 400,
          body: {
            code: "review_note_required",
            messageZh: "選了「其他」時，須另寫一段文字。",
            messageEn: "Write a note when you choose the “Other” reason.",
          },
        };
      }
      await connection.query(`UPDATE ${table} SET status = ? WHERE id = ?`, [input.action, id]);
    }

    await connection.query(
      `INSERT INTO review_actions
        (item_kind, item_id, account_id, result, reasons, note, constituency_code, actor_kind, actor_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        parsedKind,
        id,
        accountId,
        input.action,
        input.reasons.join(",") || null,
        input.note.trim() || null,
        input.action === "approved" && parsedKind === "address" ? input.constituencyCode : null,
        session.adminId ? "admin" : "account",
        session.adminId ?? session.accountId ?? 0,
      ],
    );
    await connection.query(
      `INSERT INTO operation_logs (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        session.adminId ? "admin" : "account",
        session.adminId ?? session.accountId ?? 0,
        `review.${input.action}`,
        parsedKind,
        id,
        `${parsedKind === "name" ? "改名" : "住址"}申請 #${id}：${input.action === "approved" ? "通過" : input.action === "returned" ? "退回" : "拒絕"}`,
        `${parsedKind === "name" ? "Name" : "Address"} application #${id}: ${input.action}`,
      ],
    );
    await notifyReviewDecision(
      connection,
      parsedKind,
      accountId,
      input.action,
      input.reasons,
      input.note,
    );
    await connection.commit();
    return { ok: true };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

/** 通過住址時可選的地方選區，只列這個帳戶這次申報的那個區。 */
export function constituenciesFor(districtCode: string) {
  return constituenciesOfDistrict(districtCode);
}

/** 參選申請的審核：通過就寫進候選名單與政綱，退回或拒絕只改狀態，見 FR-20、FR-26、FR-51。 */
async function decideCandidacy(
  id: string,
  input: { action: ReviewOutcome; reasons: string[]; note: string },
  session: { adminId?: number; accountId?: number },
  level: number,
): Promise<DecisionResult> {
  if (level < REVIEW_LEVEL.candidacy) return { ok: false, status: 403, body: notAllowed };
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query<RowDataPacket[]>(
      `SELECT c.account_id, c.election_id, c.status, c.manifesto_zh, c.manifesto_en, c.round,
              a.name_zh, a.name_en
         FROM candidacy_applications c INNER JOIN accounts a ON a.id = c.account_id
        WHERE c.id = ? FOR UPDATE`,
      [id],
    );
    const row = rows[0];
    if (!row) {
      await connection.rollback();
      return { ok: false, status: 404, body: notFound };
    }
    if (row.status !== "pending") {
      await connection.rollback();
      return {
        ok: false,
        status: 409,
        body: {
          code: "review_already_handled",
          messageZh: "這份申請已經處理過。",
          messageEn: "This application has already been handled.",
        },
      };
    }
    const accountId = Number(row.account_id);
    const electionId = String(row.election_id);
    const nameZh = (row.name_zh as string | null) ?? null;
    const nameEn = String(row.name_en);

    if (input.action === "approved") {
      const summaryZh = String(row.manifesto_zh).slice(0, 120);
      const summaryEn = String(row.manifesto_en).slice(0, 120);
      // FR-20：通過後再交的修改，沿用同一個候選選項，只換上新的政綱文本，
      // 免得同一人在候選名單出現兩次。舊的一輪由新版本接替。
      const [previousRows] = await connection.query<RowDataPacket[]>(
        `SELECT id, option_id, manifesto_id FROM candidacy_applications
          WHERE election_id = ? AND account_id = ? AND status = 'approved' AND id <> ?
          ORDER BY round DESC LIMIT 1 FOR UPDATE`,
        [electionId, accountId, id],
      );
      const previous = previousRows[0];
      let optionId: number;
      let manifestoId: number;
      if (previous?.option_id && previous?.manifesto_id) {
        optionId = Number(previous.option_id);
        manifestoId = Number(previous.manifesto_id);
        await connection.query(
          `UPDATE poll_options SET name_zh = ?, name_en = ?, summary_zh = ?, summary_en = ? WHERE id = ?`,
          [nameZh, nameEn, summaryZh, summaryEn, optionId],
        );
        await connection.query(
          `UPDATE manifestos
              SET name_zh = ?, name_en = ?, body_zh = ?, body_en = ?, approved = 1, withdrawn = 0
            WHERE id = ?`,
          [nameZh ?? nameEn, nameEn, row.manifesto_zh, row.manifesto_en, manifestoId],
        );
        // 保留舊一輪原本的審核時間，只把它標為已被新版本接替。
        await connection.query(`UPDATE candidacy_applications SET status = 'withdrawn' WHERE id = ?`, [
          previous.id,
        ]);
      } else {
        const [seqRows] = await connection.query<RowDataPacket[]>(
          "SELECT COALESCE(MAX(seq), 0) + 1 AS next_seq FROM poll_options WHERE election_id = ?",
          [electionId],
        );
        const [optionResult] = await connection.query<ResultSetHeader>(
          `INSERT INTO poll_options (election_id, seq, name_zh, name_en, summary_zh, summary_en, account_id)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [electionId, seqRows[0].next_seq, nameZh, nameEn, summaryZh, summaryEn, accountId],
        );
        const [manifestoResult] = await connection.query<ResultSetHeader>(
          `INSERT INTO manifestos (election_id, name_zh, name_en, body_zh, body_en, approved, withdrawn)
           VALUES (?, ?, ?, ?, ?, 1, 0)`,
          [electionId, nameZh ?? nameEn, nameEn, row.manifesto_zh, row.manifesto_en],
        );
        optionId = Number(optionResult.insertId);
        manifestoId = Number(manifestoResult.insertId);
      }
      await connection.query(
        `UPDATE candidacy_applications
            SET status = 'approved', decided_at = UTC_TIMESTAMP(), option_id = ?, manifesto_id = ?,
                decider_kind = ?, decider_id = ?
          WHERE id = ?`,
        [
          optionId,
          manifestoId,
          session.adminId ? "admin" : "account",
          session.adminId ?? session.accountId ?? 0,
          id,
        ],
      );
    } else {
      const chosen = checkReasons("candidacy", input.action, input.reasons);
      if (!chosen) {
        await connection.rollback();
        return {
          ok: false,
          status: 400,
          body: {
            code: "review_reason_required",
            messageZh: "退回或拒絕時，須選至少一個適用於參選的理由。",
            messageEn: "Choose at least one reason that fits a candidacy application.",
          },
        };
      }
      if (chosen.some((reason) => reason.needsNote) && !input.note.trim()) {
        await connection.rollback();
        return {
          ok: false,
          status: 400,
          body: {
            code: "review_note_required",
            messageZh: "選了「其他」時，須另寫一段文字。",
            messageEn: "Write a note when you choose the “Other” reason.",
          },
        };
      }
      await connection.query(
        `UPDATE candidacy_applications
            SET status = ?, decided_at = UTC_TIMESTAMP(), reasons = ?, note = ?,
                decider_kind = ?, decider_id = ?
          WHERE id = ?`,
        [
          input.action,
          input.reasons.join(",") || null,
          input.note.trim() || null,
          session.adminId ? "admin" : "account",
          session.adminId ?? session.accountId ?? 0,
          id,
        ],
      );
    }

    await connection.query(
      `INSERT INTO review_actions
        (item_kind, item_id, account_id, result, reasons, note, constituency_code, actor_kind, actor_id)
       VALUES ('candidacy', ?, ?, ?, ?, ?, NULL, ?, ?)`,
      [
        id,
        accountId,
        input.action,
        input.reasons.join(",") || null,
        input.note.trim() || null,
        session.adminId ? "admin" : "account",
        session.adminId ?? session.accountId ?? 0,
      ],
    );
    await connection.query(
      `INSERT INTO operation_logs (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
       VALUES (?, ?, ?, 'candidacy', ?, ?, ?)`,
      [
        session.adminId ? "admin" : "account",
        session.adminId ?? session.accountId ?? 0,
        `review.${input.action}`,
        id,
        `參選申請 #${id}：${input.action === "approved" ? "通過" : input.action === "returned" ? "退回" : "拒絕"}`,
        `Candidacy application #${id}: ${input.action}`,
      ],
    );
    await notifyReviewDecision(
      connection,
      "candidacy",
      Number(accountId),
      input.action,
      input.reasons,
      input.note,
    );
    await connection.commit();
    return { ok: true };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

const reasonRequiredBody: ApiErrorBody = {
  code: "review_reason_required",
  messageZh: "退回或拒絕時，須選至少一個適用於這一類的理由。",
  messageEn: "Choose at least one reason that fits this kind of application.",
};

const noteRequiredBody: ApiErrorBody = {
  code: "review_note_required",
  messageZh: "選了「其他」的，要另寫說明。",
  messageEn: "When you pick “Other”, write an explanation as well.",
};

const alreadyHandled: ApiErrorBody = {
  code: "review_already_handled",
  messageZh: "這份申請已經處理過了。",
  messageEn: "This application has already been handled.",
};

async function decideUpdate(
  id: string,
  input: { action: ReviewOutcome; reasons: string[]; note: string; constituencyCode: string },
  session: { adminId?: number; accountId?: number },
  level: number,
): Promise<DecisionResult> {
  if (level < REVIEW_LEVEL.update) return { ok: false, status: 403, body: notAllowed };
  let reasons: string[] = [];
  if (input.action !== "approved") {
    const checked = checkReasons("update", input.action, input.reasons);
    if (!checked) return { ok: false, status: 400, body: reasonRequiredBody };
    if (checked.some((reason) => reason.needsNote) && !input.note.trim()) {
      return { ok: false, status: 400, body: noteRequiredBody };
    }
    reasons = checked.map((reason) => reason.code);
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query<RowDataPacket[]>(
      "SELECT account_id, status FROM community_updates WHERE id = ? FOR UPDATE",
      [id],
    );
    const row = rows[0];
    if (!row) {
      await connection.rollback();
      return { ok: false, status: 404, body: notFound };
    }
    if (row.status !== "pending") {
      await connection.rollback();
      return { ok: false, status: 409, body: alreadyHandled };
    }

    const accountId = String(row.account_id);
    await connection.query(
      `UPDATE community_updates
          SET status = ?, decided_at = UTC_TIMESTAMP(), reasons = ?, note = ?,
              decider_kind = ?, decider_id = ?,
              published_at = ${input.action === "approved" ? "UTC_TIMESTAMP()" : "NULL"}
        WHERE id = ?`,
      [
        input.action,
        reasons.join(",") || null,
        input.note.trim() || null,
        session.adminId ? "admin" : "account",
        session.adminId ?? session.accountId ?? 0,
        id,
      ],
    );

    await connection.query(
      `INSERT INTO review_actions
        (item_kind, item_id, account_id, result, reasons, note, constituency_code, actor_kind, actor_id)
       VALUES ('update', ?, ?, ?, ?, ?, NULL, ?, ?)`,
      [
        id,
        accountId,
        input.action,
        reasons.join(",") || null,
        input.note.trim() || null,
        session.adminId ? "admin" : "account",
        session.adminId ?? session.accountId ?? 0,
      ],
    );
    await connection.query(
      `INSERT INTO operation_logs (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
       VALUES (?, ?, ?, 'community_update', ?, ?, ?)`,
      [
        session.adminId ? "admin" : "account",
        session.adminId ?? session.accountId ?? 0,
        `review.${input.action}`,
        id,
        `社區近況 #${id}：${input.action === "approved" ? "通過" : input.action === "returned" ? "退回" : "拒絕"}`,
        `Community update #${id}: ${input.action}`,
      ],
    );
    await notifyReviewDecision(
      connection,
      "update",
      Number(accountId),
      input.action,
      input.reasons,
      input.note,
    );
    await connection.commit();
    return { ok: true };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function decidePollText(
  id: string,
  input: { action: ReviewOutcome; reasons: string[]; note: string; constituencyCode: string },
  session: { adminId?: number; accountId?: number },
  level: number,
): Promise<DecisionResult> {
  if (level < REVIEW_LEVEL.poll_text) return { ok: false, status: 403, body: notAllowed };
  let reasons: string[] = [];
  if (input.action !== "approved") {
    const checked = checkReasons("poll_text", input.action, input.reasons);
    if (!checked) return { ok: false, status: 400, body: reasonRequiredBody };
    if (checked.some((reason) => reason.needsNote) && !input.note.trim()) {
      return { ok: false, status: 400, body: noteRequiredBody };
    }
    reasons = checked.map((reason) => reason.code);
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query<RowDataPacket[]>(
      "SELECT account_id, text_review, status FROM elections WHERE id = ? FOR UPDATE",
      [id],
    );
    const row = rows[0];
    if (!row) {
      await connection.rollback();
      return { ok: false, status: 404, body: notFound };
    }
    if (row.text_review !== "pending") {
      await connection.rollback();
      return { ok: false, status: 409, body: alreadyHandled };
    }

    const accountId = String(row.account_id);
    if (input.action === "approved") {
      // 文字通過後，這一場才由草稿進入未開始，見 FR-40。
      await connection.query(
        `UPDATE elections
            SET text_review = 'approved', text_reasons = NULL, text_note = NULL,
                status = IF(status = 'draft', 'not_started', status)
          WHERE id = ?`,
        [id],
      );
    } else {
      await connection.query(
        `UPDATE elections SET text_review = ?, text_reasons = ?, text_note = ? WHERE id = ?`,
        [input.action, reasons.join(",") || null, input.note.trim() || null, id],
      );
    }

    await connection.query(
      `INSERT INTO review_actions
        (item_kind, item_id, account_id, result, reasons, note, constituency_code, actor_kind, actor_id)
       VALUES ('poll_text', ?, ?, ?, ?, ?, NULL, ?, ?)`,
      [
        id,
        accountId,
        input.action,
        reasons.join(",") || null,
        input.note.trim() || null,
        session.adminId ? "admin" : "account",
        session.adminId ?? session.accountId ?? 0,
      ],
    );
    await connection.query(
      `INSERT INTO operation_logs (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
       VALUES (?, ?, ?, 'election', ?, ?, ?)`,
      [
        session.adminId ? "admin" : "account",
        session.adminId ?? session.accountId ?? 0,
        `poll_text.${input.action}`,
        id,
        `微投票文字 #${id}：${input.action === "approved" ? "通過" : input.action === "returned" ? "退回" : "拒絕"}`,
        `Micro-poll text #${id}: ${input.action}`,
      ],
    );
    await notifyReviewDecision(
      connection,
      "poll_text",
      Number(accountId),
      input.action,
      input.reasons,
      input.note,
    );
    await connection.commit();
    return { ok: true };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
