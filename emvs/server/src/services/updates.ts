import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type { ApiErrorBody, UpdateDraft, UpdateView } from "@emvs/shared";
import { districtByCode } from "@emvs/shared";
import { pool } from "../db/pool.js";
import { pausedBody, readPublisher } from "./publishers.js";

type Failure = { ok: false; status: number; body: ApiErrorBody };
type Success<T> = { ok: true; value: T };

const notPublisher: ApiErrorBody = {
  code: "not_publisher",
  messageZh: "只有行政長官、立法會議員、政府官員和區議員可以發布社區近況。",
  messageEn: "Only the Chief Executive, legislators, officials and district councilors can publish community updates.",
};

const emptyText: ApiErrorBody = {
  code: "update_text_required",
  messageZh: "標題與正文要中英文都填，才可以提交。",
  messageEn: "Fill in both the Chinese and English title and body before submitting.",
};

const pollNotEligible: ApiErrorBody = {
  code: "update_poll_ineligible",
  messageZh: "只能關聯自己發布、而且已經公佈結果的微投票。",
  messageEn: "You can only link a micro-poll that you published and whose result is already announced.",
};

const districtInvalid: ApiErrorBody = {
  code: "district_invalid",
  messageZh: "所選的地區不正確。",
  messageEn: "The selected district is not valid.",
};

type Row = RowDataPacket & {
  id: string;
  title_zh: string;
  title_en: string;
  body_zh: string;
  body_en: string;
  district_zh: string | null;
  district_en: string | null;
  status: UpdateView["status"];
  submitted_at: Date;
  published_at: Date | null;
  reasons: string | null;
  note: string | null;
  poll_title_zh: string | null;
  poll_title_en: string | null;
};

const VIEW_COLUMNS = `
  u.id, u.title_zh, u.title_en, u.body_zh, u.body_en,
  u.district_zh, u.district_en, u.status, u.created_at AS submitted_at,
  u.published_at, u.reasons, u.note,
  e.title_zh AS poll_title_zh, e.title_en AS poll_title_en`;

function viewOf(row: Row): UpdateView {
  return {
    id: String(row.id),
    titleZh: row.title_zh,
    titleEn: row.title_en,
    bodyZh: row.body_zh,
    bodyEn: row.body_en,
    districtZh: row.district_zh,
    districtEn: row.district_en,
    status: row.status,
    submittedAt: new Date(row.submitted_at).toISOString(),
    publishedAt: row.published_at ? new Date(row.published_at).toISOString() : null,
    reasons: row.reasons,
    note: row.note,
    linkedPollTitleZh: row.poll_title_zh,
    linkedPollTitleEn: row.poll_title_en,
  };
}

/** 自己的社區近況申請，連同審核結果，見 FR-67。 */
export async function listMyUpdates(accountId: string): Promise<UpdateView[]> {
  const [rows] = await pool.query<Row[]>(
    `SELECT ${VIEW_COLUMNS}
       FROM community_updates u
       LEFT JOIN elections e ON e.id = u.election_id
      WHERE u.account_id = ?
      ORDER BY u.id DESC`,
    [accountId],
  );
  return rows.map(viewOf);
}

/** 提交社區近況。文字中英齊全，三級審核通過後才對外。 */
export async function submitUpdate(
  accountId: string,
  input: UpdateDraft,
): Promise<Success<UpdateView> | Failure> {
  const publisher = await readPublisher(accountId);
  if (!publisher) return { ok: false, status: 403, body: notPublisher };
  if (publisher.paused) return { ok: false, status: 403, body: pausedBody };

  const titleZh = input.titleZh.trim();
  const titleEn = input.titleEn.trim();
  const bodyZh = input.bodyZh.trim();
  const bodyEn = input.bodyEn.trim();
  if (!titleZh || !titleEn || !bodyZh || !bodyEn) {
    return { ok: false, status: 400, body: emptyText };
  }

  let districtCode: string | null;
  if (publisher.group === "district_councilor") {
    // FR-23：區議員只能發布自己所屬那一區，改填別區要拒絕，不能靜靜改寫。
    if (input.districtCode && input.districtCode !== publisher.districtCode) {
      return { ok: false, status: 400, body: districtInvalid };
    }
    districtCode = publisher.districtCode;
  } else {
    districtCode = input.districtCode ?? null;
  }
  const district = districtCode ? districtByCode(districtCode) : undefined;
  if (districtCode && !district) return { ok: false, status: 400, body: districtInvalid };

  if (input.electionId) {
    const [polls] = await pool.query<RowDataPacket[]>(
      `SELECT id FROM elections
        WHERE id = ? AND account_id = ? AND status IN ('ended', 'confirmed')
          AND results_published_at IS NOT NULL`,
      [input.electionId, accountId],
    );
    if (polls.length === 0) return { ok: false, status: 400, body: pollNotEligible };
  }

  const [result] = await pool.query<ResultSetHeader>(
    `INSERT INTO community_updates
       (title_zh, title_en, body_zh, body_en, district_zh, district_en, status,
        account_id, election_id)
     VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`,
    [
      titleZh,
      titleEn,
      bodyZh,
      bodyEn,
      district ? district.zh : null,
      district ? district.en : null,
      accountId,
      input.electionId ?? null,
    ],
  );

  await pool.query(
    `INSERT INTO operation_logs (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
     VALUES ('account', ?, 'update.submitted', 'community_update', ?, ?, ?)`,
    [
      accountId,
      String(result.insertId),
      `提交社區近況「${titleZh}」`,
      `Community update "${titleEn}" submitted`,
    ],
  );

  const [rows] = await pool.query<Row[]>(
    `SELECT ${VIEW_COLUMNS}
       FROM community_updates u
       LEFT JOIN elections e ON e.id = u.election_id
      WHERE u.id = ?`,
    [String(result.insertId)],
  );
  return { ok: true, value: viewOf(rows[0]) };
}
