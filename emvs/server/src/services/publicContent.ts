import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type {
  HomeFeed,
  PublicManifesto,
  PublicNoticeDetail,
  PublicPoll,
  PublicPollDetail,
  PublicUpdateDetail,
  PollCategory,
  PollStatus,
} from "@emvs/shared";
import { pool } from "../db/pool.js";
import { syncElectionStatus } from "./electionStatus.js";
import { districtByCode } from "@emvs/shared";

type NoticeRow = RowDataPacket & {
  id: number;
  title_zh: string;
  title_en: string;
  body_zh: string;
  body_en: string;
  published_at: Date;
};

type UpdateRow = RowDataPacket & {
  id: number;
  title_zh: string;
  title_en: string;
  body_zh: string;
  body_en: string;
  district_zh: string | null;
  district_en: string | null;
  published_at: Date;
  election_id: number | null;
};

type PollRow = RowDataPacket & {
  id: number;
  category: PollCategory;
  status: PollStatus;
  title_zh: string;
  title_en: string;
  description_zh: string;
  description_en: string;
  candidacy_opens_at: Date | null;
  candidacy_closes_at: Date | null;
  voting_opens_at: Date;
  voting_closes_at: Date;
  candidates_confirmed_at?: Date | null;
  results_published_at?: Date | null;
  voted_at?: Date | null;
};

type ManifestoRow = RowDataPacket & {
  id: number;
  election_id: number;
  name_zh: string;
  name_en: string;
  body_zh: string;
  body_en: string;
};

function iso(value: Date): string {
  return new Date(value).toISOString();
}

function manifestoOf(row: ManifestoRow): PublicManifesto {
  return {
    id: String(row.id),
    pollId: String(row.election_id),
    nameZh: row.name_zh,
    nameEn: row.name_en,
    bodyZh: row.body_zh,
    bodyEn: row.body_en,
  };
}

function pollOf(row: PollRow): PublicPoll {
  return {
    id: String(row.id),
    category: row.category,
    status: shownStatus(row),
    titleZh: row.title_zh,
    titleEn: row.title_en,
    candidacyOpensAt: row.candidacy_opens_at ? iso(row.candidacy_opens_at) : null,
    candidacyClosesAt: row.candidacy_closes_at ? iso(row.candidacy_closes_at) : null,
    votingOpensAt: iso(row.voting_opens_at),
    votingClosesAt: iso(row.voting_closes_at),
    votedAt: row.voted_at ? iso(row.voted_at) : null,
    resultsPublishedAt: row.results_published_at ? iso(row.results_published_at) : null,
  };
}

/**
 * FR-22：法定場次要先確認候選名單，到了投票開始時間才轉為投票中；微投票沒有這個步驟。
 * 投票截止時間一到，公開狀態即為已截止。這裡只影響對外顯示，資料庫仍保留管理員
 * 實際推進的狀態。
 */
function shownStatus(row: PollRow): PollStatus {
  const now = Date.now();
  const opens = new Date(row.voting_opens_at).getTime();
  const closes = new Date(row.voting_closes_at).getTime();
  const ready = row.category === "micro_poll" || Boolean(row.candidates_confirmed_at);
  if (row.status === "not_started" && ready && opens <= now && now < closes) return "voting";
  if (row.status === "voting" && closes <= now) return "closed";
  return row.status;
}

export async function readHome(accountId = 0): Promise<HomeFeed> {
  const [notices] = await pool.query<NoticeRow[]>(
    `SELECT id, title_zh, title_en, body_zh, body_en, published_at
     FROM announcements WHERE status = 'published' ORDER BY published_at DESC`,
  );
  const [updates] = await pool.query<UpdateRow[]>(
    `SELECT id, title_zh, title_en, body_zh, body_en, district_zh, district_en, published_at, NULL AS election_id
     FROM community_updates WHERE status = 'approved' ORDER BY published_at DESC`,
  );
  const [polls] = await pool.query<PollRow[]>(
    `SELECT id, category, status, title_zh, title_en, description_zh, description_en,
            candidacy_opens_at, candidacy_closes_at, voting_opens_at, voting_closes_at,
            candidates_confirmed_at,
            results_published_at,
            (SELECT MAX(b.submitted_at) FROM ballots b
              WHERE b.election_id = elections.id AND b.account_id = ?) AS voted_at
     FROM elections WHERE status <> 'draft' ORDER BY voting_opens_at DESC`,
    [accountId],
  );
  const [manifestos] = await pool.query<ManifestoRow[]>(
    `SELECT m.id, m.election_id, m.name_zh, m.name_en, m.body_zh, m.body_en
     FROM manifestos m
     INNER JOIN elections e ON e.id = m.election_id
     WHERE m.approved = 1 AND m.withdrawn = 0 AND e.status <> 'draft'
     ORDER BY m.id`,
  );
  return {
    notices: notices.map((row) => ({
      id: String(row.id),
      titleZh: row.title_zh,
      titleEn: row.title_en,
      bodyZh: row.body_zh,
      bodyEn: row.body_en,
      publishedAt: iso(row.published_at),
    })),
    updates: updates.map((row) => ({
      id: String(row.id),
      titleZh: row.title_zh,
      titleEn: row.title_en,
      bodyZh: row.body_zh,
      bodyEn: row.body_en,
      districtZh: row.district_zh,
      districtEn: row.district_en,
      publishedAt: iso(row.published_at),
    })),
    polls: polls.map(pollOf),
    manifestos: manifestos.map(manifestoOf),
  };
}

export async function readNotice(id: string): Promise<PublicNoticeDetail | null> {
  const [rows] = await pool.query<NoticeRow[]>(
    `SELECT id, title_zh, title_en, body_zh, body_en, published_at
     FROM announcements WHERE id = ? AND status = 'published'`,
    [id],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: String(row.id),
    titleZh: row.title_zh,
    titleEn: row.title_en,
    bodyZh: row.body_zh,
    bodyEn: row.body_en,
    publishedAt: iso(row.published_at),
  };
}

export async function readUpdate(id: string): Promise<PublicUpdateDetail | null> {
  const [rows] = await pool.query<UpdateRow[]>(
    `SELECT u.id, u.title_zh, u.title_en, u.body_zh, u.body_en, u.district_zh, u.district_en,
            u.published_at, e.id AS election_id
     FROM community_updates u
     LEFT JOIN elections e ON e.id = u.election_id AND e.status = 'confirmed'
     WHERE u.id = ? AND u.status = 'approved'`,
    [id],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: String(row.id),
    titleZh: row.title_zh,
    titleEn: row.title_en,
    bodyZh: row.body_zh,
    bodyEn: row.body_en,
    districtZh: row.district_zh,
    districtEn: row.district_en,
    publishedAt: iso(row.published_at),
    pollId: row.election_id ? String(row.election_id) : null,
  };
}

export async function readPoll(id: string, accountId = 0): Promise<PublicPollDetail | null> {
  await syncElectionStatus(id);
  const [polls] = await pool.query<PollRow[]>(
    `SELECT id, category, status, title_zh, title_en, description_zh, description_en,
            candidacy_opens_at, candidacy_closes_at, voting_opens_at, voting_closes_at,
            candidates_confirmed_at, results_published_at,
            (SELECT MAX(b.submitted_at) FROM ballots b
              WHERE b.election_id = elections.id AND b.account_id = ?) AS voted_at
     FROM elections WHERE id = ? AND status <> 'draft'`,
    [accountId, id],
  );
  const poll = polls[0];
  if (!poll) return null;
  const [manifestos] = await pool.query<ManifestoRow[]>(
    `SELECT id, election_id, name_zh, name_en, body_zh, body_en
     FROM manifestos WHERE election_id = ? AND approved = 1 AND withdrawn = 0 ORDER BY id`,
    [id],
  );
  // 候選人清單與政綱摘要：即使還沒有已審核的完整政綱，也讓讀者看得到誰在選。
  const [candidates] = await pool.query<RowDataPacket[]>(
    `SELECT id, name_zh, name_en, summary_zh, summary_en
       FROM poll_options WHERE election_id = ? ORDER BY seq, id`,
    [id],
  );
  const [assignments] = await pool.query<RowDataPacket[]>(
    `SELECT ea.role_key, ea.title_zh, ea.title_en, ea.district_code, ea.expires_at,
            a.name_zh, a.name_en
       FROM election_assignments ea
       JOIN accounts a ON a.id = ea.account_id
      WHERE ea.election_id = ?
      ORDER BY ea.assigned_at, ea.account_id`,
    [id],
  );
  return {
    ...pollOf(poll),
    descriptionZh: poll.description_zh,
    descriptionEn: poll.description_en,
    manifestos: manifestos.map(manifestoOf),
    candidates: candidates.map((row) => ({
      id: String(row.id),
      nameZh: String(row.name_zh ?? ""),
      nameEn: String(row.name_en ?? ""),
      summaryZh: (row.summary_zh as string | null) ?? null,
      summaryEn: (row.summary_en as string | null) ?? null,
    })),
    // FR-66：公佈結果之後，才公開確認時賦予的類別、帳戶和時限。
    assignments: poll.results_published_at === null ? [] : assignments.map((row) => {
      const district = row.district_code ? districtByCode(String(row.district_code)) : null;
      return {
        nameZh: String(row.name_zh ?? ""),
        nameEn: String(row.name_en ?? ""),
        role: String(row.role_key),
        titleZh: (row.title_zh as string | null) ?? null,
        titleEn: (row.title_en as string | null) ?? null,
        districtZh: district?.zh ?? null,
        districtEn: district?.en ?? null,
        expiresAt: row.expires_at ? iso(row.expires_at) : null,
      };
    }),
  };
}

export async function loadHomeMaterials(source: Pick<Pool, "getConnection"> = pool): Promise<void> {
  const connection = await source.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query("DELETE FROM ballot_choices");
    await connection.query("DELETE FROM ballots");
    await connection.query("DELETE FROM candidacy_applications");
    await connection.query("DELETE FROM choice_attempts");
    await connection.query("DELETE FROM poll_options");
    await connection.query("DELETE FROM manifestos");
    await connection.query("DELETE FROM community_updates");
    await connection.query("DELETE FROM elections");
    await connection.query("DELETE FROM announcements");
    await connection.query(
      `INSERT INTO announcements (title_zh, title_en, body_zh, body_en, status, published_at)
       VALUES (?, ?, ?, ?, 'published', ?)`,
      [
        "選民登記核對將於十一月展開",
        "Voter registration checks open in November",
        "合資格人士可在指定期間內核對姓名、住址和聯絡資料。未登入人士可以閲讀這則公告。",
        "Eligible people can check their name, address and contact details during the stated period. Anyone can read this notice.",
        "2026-10-20 02:00:00",
      ],
    );
    await connection.query(
      `INSERT INTO community_updates
        (title_zh, title_en, body_zh, body_en, district_zh, district_en, status, published_at)
       VALUES (?, ?, ?, ?, ?, ?, 'approved', ?)`,
      [
        "中西區街市通風改善",
        "Better ventilation at the Central and Western market",
        "街市走廊已加裝抽風，並在繁忙時段加開入口。這是近期為該區所做的事。",
        "Extractors have been added along the market corridor, and an extra entrance opens at busy times. This note describes recent work for the district.",
        "中西區",
        "Central and Western",
        "2026-10-25 02:00:00",
      ],
    );
    const [poll] = await connection.query<ResultSetHeader>(
      `INSERT INTO elections
        (category, title_zh, title_en, description_zh, description_en, status,
         candidacy_opens_at, candidacy_closes_at, voting_opens_at, voting_closes_at)
       VALUES ('district_council', ?, ?, ?, ?, 'confirmed', ?, ?, ?, ?)`,
      [
        "中西區區議會地方選區選舉",
        "Central and Western District Council geographical constituency election",
        "這場選舉已經公佈。頁面列出類別、狀態、參選時段、投票時段和未下架的政綱。未登入不能投票或申請參選，也看不到合計。",
        "This election has been published. The page lists its category, status, candidacy period, voting period and manifestos still on display. People who are not signed in cannot vote, apply to stand, or see totals.",
        "2026-09-01 00:00:00",
        "2026-09-30 16:00:00",
        "2026-11-08 00:00:00",
        "2026-11-08 16:00:00",
      ],
    );
    await connection.query(
      `INSERT INTO manifestos (election_id, name_zh, name_en, body_zh, body_en, approved, withdrawn)
       VALUES (?, ?, ?, ?, ?, 1, 0)`,
      [
        poll.insertId,
        "林可晴",
        "LAM Ho Ching",
        "改善街市通風，並增加黃昏時段的社區健康站。",
        "Improve market ventilation and add an evening community health post.",
      ],
    );
    await connection.query(
      `INSERT INTO elections
        (category, title_zh, title_en, description_zh, description_en, status,
         voting_opens_at, voting_closes_at)
       VALUES ('micro_poll', ?, ?, ?, ?, 'draft', ?, ?)`,
      [
        "草稿場次甲",
        "Draft poll alpha",
        "這場仍是草稿，不應出現在首頁。",
        "This poll is still a draft and must not appear on the home page.",
        "2026-12-01 00:00:00",
        "2026-12-02 00:00:00",
      ],
    );

    const candidates: [number, string, string, string, string][] = [
      [1, "林可晴", "LAM Ho Ching", "改善街市通風，並增加黃昏時段的社區健康站。", "Improve market ventilation and add an evening community health post."],
      [2, "陳大文", "CHAN Tai Man", "先處理街市衞生，再談海濱長廊的照明。", "Deal with market hygiene first, then lighting along the waterfront."],
      [3, "李小玲", "LEE Siu Ling", "增加巴士班次，並在繁忙時段加開短途路線。", "Add bus trips and run short-haul routes at peak hours."],
      [4, "張俊傑", "CHEUNG Chun Kit", "擴大長者醫療券的適用範圍到私家診所。", "Extend elderly health care vouchers to private clinics."],
    ];
    for (const [seq, nameZh, nameEn, summaryZh, summaryEn] of candidates) {
      await connection.query(
        `INSERT INTO poll_options (election_id, seq, name_zh, name_en, summary_zh, summary_en)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [poll.insertId, seq, nameZh, nameEn, summaryZh, summaryEn],
      );
    }

    const [micro] = await connection.query<ResultSetHeader>(
      `INSERT INTO elections
        (category, title_zh, title_en, description_zh, description_en, status,
         voting_opens_at, voting_closes_at, max_choices, must_fill, allow_blank)
       VALUES ('micro_poll', ?, ?, ?, ?, 'voting',
         DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY), DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY),
         1, 1, 0)`,
      [
        "海濱長廊寵物公園",
        "Waterfront pet garden",
        "這一場正在投票。區議員就海濱長廊是否劃出寵物公園，收集居民意見。",
        "Voting is open. The district councillor is collecting residents' views on a fenced pet garden along the waterfront.",
      ],
    );
    await connection.query(
      `INSERT INTO poll_options (election_id, seq, name_zh, name_en, summary_zh, summary_en)
       VALUES (?, 1, ?, ?, ?, ?), (?, 2, ?, ?, ?, ?), (?, 3, ?, ?, ?, ?)`,
      [
        micro.insertId, "支持劃出寵物公園", "Support a fenced pet garden",
        "在長廊東段劃出有圍欄的寵物活動區。", "Fence off a pet area at the eastern end.",
        micro.insertId, "只在早晚開放", "Open only in the morning and evening",
        "共用場地，只在指定時段讓寵物進入。", "Share the space and allow pets at set hours.",
        micro.insertId, "維持現狀", "Keep things as they are",
        "不加圍欄，也不設指定時段。", "No fence and no set hours.",
      ],
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
