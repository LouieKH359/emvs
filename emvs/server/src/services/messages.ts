import type { PoolConnection, RowDataPacket } from "mysql2/promise";
import { reasonByCode } from "@emvs/shared";
import { pool } from "../db/pool.js";

export type MessageKind = "review" | "account";

export type InboxItem = {
  id: string;
  kind: string;
  titleZh: string;
  titleEn: string;
  status: "pending" | "approved" | "returned" | "rejected";
  createdAt: string;
  bodyZh: string | null;
  bodyEn: string | null;
};

export type Inbox = {
  pending: InboxItem[];
  decisions: InboxItem[];
  unread: number;
};

type Queryable = Pick<PoolConnection, "query">;

const RESULT_LABEL = {
  approved: { zh: "通過", en: "Approved" },
  returned: { zh: "退回", en: "Returned" },
  rejected: { zh: "拒絕", en: "Rejected" },
} as const;

const KIND_TITLE = {
  name: { zh: "更改姓名", en: "Name change" },
  address: { zh: "更改住址", en: "Address change" },
  candidacy: { zh: "參選申請", en: "Candidacy application" },
  update: { zh: "社區近況", en: "Community update" },
  poll_text: { zh: "微投票文字", en: "Micro-poll text" },
} as const;

function isoOf(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

function reasonText(codes: string | null, language: "zh" | "en"): string {
  if (!codes) return "";
  const labels = codes
    .split(",")
    .map((code) => reasonByCode(code.trim())?.[language])
    .filter(Boolean);
  return labels.join(language === "zh" ? "、" : ", ");
}

export async function addMessage(
  connection: Queryable,
  accountId: number,
  kind: MessageKind,
  titleZh: string,
  titleEn: string,
  bodyZh: string,
  bodyEn: string,
): Promise<void> {
  await connection.query(
    `INSERT INTO account_messages (account_id, kind, title_zh, title_en, body_zh, body_en)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [accountId, kind, titleZh, titleEn, bodyZh, bodyEn],
  );
}

export async function notifyReviewDecision(
  connection: Queryable,
  itemKind: keyof typeof KIND_TITLE,
  accountId: number,
  action: keyof typeof RESULT_LABEL,
  reasons: string[],
  note: string,
): Promise<void> {
  const title = KIND_TITLE[itemKind];
  const result = RESULT_LABEL[action];
  const zh: string[] = [`審核結果：${result.zh}。`];
  const en: string[] = [`Result: ${result.en}.`];
  const zhReasons = reasonText(reasons.join(",") || null, "zh");
  const enReasons = reasonText(reasons.join(",") || null, "en");
  if (zhReasons) {
    zh.push(`原因：${zhReasons}。`);
    en.push(`Reason: ${enReasons}.`);
  }
  if (note.trim()) {
    zh.push(`備註：${note.trim()}`);
    en.push(`Note: ${note.trim()}`);
  }
  await addMessage(
    connection,
    accountId,
    "review",
    `${title.zh}：${result.zh}`,
    `${title.en}: ${result.en}`,
    zh.join("\n"),
    en.join("\n"),
  );
}

export async function readMessages(accountId: number): Promise<Inbox> {
  const pending: InboxItem[] = [];

  const [names] = await pool.query<RowDataPacket[]>(
    "SELECT id, created_at FROM name_changes WHERE account_id = ? AND status = 'pending'",
    [accountId],
  );
  for (const row of names) {
    pending.push({
      id: String(row.id),
      kind: "name",
      titleZh: "你的姓名更改正在等待審核",
      titleEn: "Your name change is waiting for review",
      status: "pending",
      createdAt: isoOf(row.created_at),
      bodyZh: null,
      bodyEn: null,
    });
  }

  const [addresses] = await pool.query<RowDataPacket[]>(
    "SELECT id, created_at FROM address_changes WHERE account_id = ? AND status = 'pending'",
    [accountId],
  );
  for (const row of addresses) {
    pending.push({
      id: String(row.id),
      kind: "address",
      titleZh: "你的住址更改正在等待審核",
      titleEn: "Your address change is waiting for review",
      status: "pending",
      createdAt: isoOf(row.created_at),
      bodyZh: null,
      bodyEn: null,
    });
  }

  const [applications] = await pool.query<RowDataPacket[]>(
    `SELECT c.id, c.submitted_at, e.id AS election_id, e.title_zh, e.title_en
       FROM candidacy_applications c
       INNER JOIN elections e ON e.id = c.election_id
      WHERE c.account_id = ? AND c.status = 'pending'
      ORDER BY c.submitted_at`,
    [accountId],
  );
  for (const row of applications) {
    pending.push({
      id: String(row.id),
      kind: "candidacy",
      titleZh: `參選申請：${row.title_zh ?? row.election_id}`,
      titleEn: `Candidacy: ${row.title_en ?? row.election_id}`,
      status: "pending",
      createdAt: isoOf(row.submitted_at),
      bodyZh: null,
      bodyEn: null,
    });
  }

  const [updates] = await pool.query<RowDataPacket[]>(
    "SELECT id, title_zh, title_en, created_at FROM community_updates WHERE account_id = ? AND status = 'pending'",
    [accountId],
  );
  for (const row of updates) {
    pending.push({
      id: String(row.id),
      kind: "update",
      titleZh: `社區近況：${row.title_zh ?? "未命名"}`,
      titleEn: `Community update: ${row.title_en ?? "Untitled"}`,
      status: "pending",
      createdAt: isoOf(row.created_at),
      bodyZh: null,
      bodyEn: null,
    });
  }

  const [pollTexts] = await pool.query<RowDataPacket[]>(
    "SELECT id, title_zh, title_en, created_at FROM elections WHERE account_id = ? AND text_review = 'pending'",
    [accountId],
  );
  for (const row of pollTexts) {
    pending.push({
      id: String(row.id),
      kind: "poll_text",
      titleZh: `微投票文字：${row.title_zh ?? "未命名"}`,
      titleEn: `Micro-poll text: ${row.title_en ?? "Untitled"}`,
      status: "pending",
      createdAt: isoOf(row.created_at),
      bodyZh: null,
      bodyEn: null,
    });
  }

  pending.sort((left, right) => right.createdAt.localeCompare(left.createdAt));

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ra.id, ra.item_kind, ra.result, ra.reasons, ra.note, ra.created_at,
            COALESCE(u.title_zh, e.title_zh) AS title_zh,
            COALESCE(u.title_en, e.title_en) AS title_en
       FROM review_actions ra
       LEFT JOIN community_updates u ON ra.item_kind = 'update' AND u.id = ra.item_id
       LEFT JOIN candidacy_applications c ON ra.item_kind = 'candidacy' AND c.id = ra.item_id
       LEFT JOIN elections e ON (ra.item_kind = 'poll_text' AND e.id = ra.item_id)
                             OR (ra.item_kind = 'candidacy' AND e.id = c.election_id)
      WHERE ra.account_id = ?
      ORDER BY ra.created_at DESC
      LIMIT 100`,
    [accountId],
  );

  const decisions: InboxItem[] = rows.map((row) => {
    const kind = String(row.item_kind) as keyof typeof KIND_TITLE;
    const title = KIND_TITLE[kind] ?? { zh: "申請", en: "Application" };
    const result = RESULT_LABEL[String(row.result) as keyof typeof RESULT_LABEL];
    const subject = row.title_zh ? `：${row.title_zh}` : "";
    const subjectEn = row.title_en ? `: ${row.title_en}` : "";
    const zh: string[] = [`審核結果：${result.zh}。`];
    const en: string[] = [`Result: ${result.en}.`];
    const zhReasons = reasonText(row.reasons ? String(row.reasons) : null, "zh");
    const enReasons = reasonText(row.reasons ? String(row.reasons) : null, "en");
    if (zhReasons) {
      zh.push(`原因：${zhReasons}。`);
      en.push(`Reason: ${enReasons}.`);
    }
    if (row.note) {
      zh.push(`備註：${row.note}`);
      en.push(`Note: ${row.note}`);
    }
    return {
      id: String(row.id),
      kind: String(row.item_kind),
      titleZh: `${title.zh}${subject}：${result.zh}`,
      titleEn: `${title.en}${subjectEn}: ${result.en}`,
      status: String(row.result) as InboxItem["status"],
      createdAt: isoOf(row.created_at),
      bodyZh: zh.join("\n"),
      bodyEn: en.join("\n"),
    };
  });

  const [counts] = await pool.query<RowDataPacket[]>(
    `SELECT COUNT(*) AS total FROM review_actions
      WHERE account_id = ?
        AND created_at > COALESCE(
          (SELECT read_at FROM message_reads WHERE account_id = ?),
          '1970-01-01'
        )`,
    [accountId, accountId],
  );

  return { pending, decisions, unread: Number(counts[0]?.total ?? 0) };
}

export async function markMessagesRead(accountId: number): Promise<void> {
  await pool.query(
    `INSERT INTO message_reads (account_id, read_at) VALUES (?, UTC_TIMESTAMP(3))
     ON DUPLICATE KEY UPDATE read_at = VALUES(read_at)`,
    [accountId],
  );
  await pool.query(
    `UPDATE account_messages SET read_at = COALESCE(read_at, UTC_TIMESTAMP(3))
      WHERE account_id = ?`,
    [accountId],
  );
}
