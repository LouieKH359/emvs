import type { ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type {
  AdminElectionDetail,
  AdminElectionSummary,
  AdminNoticeDetail,
  AdminNoticeSummary,
  ApiErrorBody,
  ElectionAssignmentInput,
  ElectionAssignmentRole,
  ElectionAssignmentView,
  ElectionCategory,
  ElectionConfirmInput,
  ElectionDraft,
  ElectionStatus,
  NoticeDraft,
} from "@emvs/shared";
import { districtByCode } from "@emvs/shared";
import { pool } from "../db/pool.js";
import { clearElectionVotes } from "./ballotReset.js";

export type Failure = { ok: false; status: number; body: ApiErrorBody };
export type Success<T> = { ok: true; value: T };

const CATEGORIES: ElectionCategory[] = [
  "chief_executive",
  "legislative_council",
  "district_council",
  "micro_poll",
];

/** 七個狀態之間的去向，見 FR-22。只會往前走，任何一步都可以取消。 */
const NEXT_STATUS: Record<ElectionStatus, ElectionStatus[]> = {
  draft: ["not_started"],
  not_started: ["voting"],
  voting: ["closed"],
  closed: ["ended"],
  // 確認要走 POST /confirm，見 CFG-06；這裡不再放行。
  ended: [],
  confirmed: [],
  cancelled: [],
};

const ASSIGNMENT_ROLES: ElectionAssignmentRole[] = [
  "reviewer",
  "chief_executive",
  "legislative_council",
  "government_official",
  "district_councilor",
];

const ASSIGNMENT_INCOMPLETE = {
  messageZh: "這一項的類別設定不完整。",
  messageEn: "This assignment is incomplete.",
};

/** 確認時要寫入的完整一行，標題和區已經補好。 */
type PreparedAssignment = {
  accountId: string;
  role: ElectionAssignmentRole;
  level: 1 | 2 | 3 | null;
  titleZh: string | null;
  titleEn: string | null;
  districtCode: string | null;
  expiresAt: string;
  labelZh: string;
  labelEn: string;
};

function invalidAssignment(): Failure {
  return fail(400, "invalid_assignment", ASSIGNMENT_INCOMPLETE.messageZh, ASSIGNMENT_INCOMPLETE.messageEn);
}

/** 只接受真實存在的日期，格式為 YYYY-MM-DD，見 CFG-06。 */
function isDateOnly(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** 把一項請求內容補成可寫入的行；不合法時返回 null。 */
function prepareAssignment(
  input: ElectionAssignmentInput,
  seen: Set<string>,
): PreparedAssignment | null {
  const accountId = input.accountId.trim();
  if (!/^\d+$/.test(accountId) || seen.has(accountId)) return null;
  if (!ASSIGNMENT_ROLES.includes(input.role)) return null;
  if (!isDateOnly(input.expiresAt)) return null;
  seen.add(accountId);

  if (input.role === "reviewer") {
    const level = input.level;
    if (level !== 1 && level !== 2 && level !== 3) return null;
    return {
      accountId,
      role: input.role,
      level,
      titleZh: null,
      titleEn: null,
      districtCode: null,
      expiresAt: input.expiresAt,
      labelZh: `審核人員（第 ${level} 級）`,
      labelEn: `Reviewer (level ${level})`,
    };
  }

  if (input.role === "chief_executive" || input.role === "legislative_council") {
    // FR-71：這兩款由系統填職位，管理員不用填。
    const chief = input.role === "chief_executive";
    return {
      accountId,
      role: input.role,
      level: null,
      titleZh: chief ? "行政長官" : "立法會議員",
      titleEn: chief ? "Chief Executive" : "Legislative Council member",
      districtCode: null,
      expiresAt: input.expiresAt,
      labelZh: chief ? "行政長官" : "立法會議員",
      labelEn: chief ? "Chief Executive" : "Legislative Council member",
    };
  }

  if (input.role === "government_official") {
    const titleZh = (input.titleZh ?? "").trim();
    const titleEn = (input.titleEn ?? "").trim();
    if (!titleZh || !titleEn || titleZh.length > 60 || titleEn.length > 120) return null;
    return {
      accountId,
      role: input.role,
      level: null,
      titleZh,
      titleEn,
      districtCode: null,
      expiresAt: input.expiresAt,
      labelZh: `政府官員（${titleZh}）`,
      labelEn: `Government official (${titleEn})`,
    };
  }

  const district = districtByCode((input.districtCode ?? "").trim());
  if (!district) return null;
  return {
    accountId,
    role: "district_councilor",
    level: null,
    titleZh: null,
    titleEn: null,
    districtCode: district.code,
    expiresAt: input.expiresAt,
    labelZh: `區議員（${district.zh}）`,
    labelEn: `District councilor (${district.en})`,
  };
}

function fail(status: number, code: string, messageZh: string, messageEn: string): Failure {
  return { ok: false, status, body: { code, messageZh, messageEn } };
}

function iso(value: Date | string): string {
  return new Date(value).toISOString();
}

/** 投票開始日當天的歲數；出生日期只取日期部分。 */
function ageAt(birthDate: Date | string, when: Date): number {
  const birth = new Date(birthDate).toISOString().slice(0, 10);
  const on = when.toISOString().slice(0, 10);
  const [by, bm, bd] = birth.split("-").map(Number);
  const [oy, om, od] = on.split("-").map(Number);
  let age = oy - by;
  if (om < bm || (om === bm && od < bd)) age -= 1;
  return age;
}

/** 名單以 JSON 陣列存字串；舊資料或壞資料一律當成空名單。 */
function parseList(value: unknown): string[] {
  if (value === null || value === undefined) return [];
  try {
    const parsed: unknown = JSON.parse(String(value));
    return Array.isArray(parsed) ? parsed.map((item) => String(item)) : [];
  } catch {
    return [];
  }
}

/** MySQL 收 `YYYY-MM-DD HH:MM:SS`，一律按 UTC 存，見 T-11。 */
function sqlTime(value: string): string {
  const date = new Date(value);
  const pad = (part: number) => String(part).padStart(2, "0");
  return (
    `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
    `${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`
  );
}

/** 管理員身份與字段校驗；不通過就返回一段說明。 */
function checkDraft(draft: ElectionDraft): Failure | null {
  if (!CATEGORIES.includes(draft.category)) {
    return fail(400, "election_category_invalid", "選舉類別不正確。", "That election category is not supported.");
  }
  const required: [string, string, string][] = [
    [draft.titleZh, "選舉名稱（中文）", "Chinese title"],
    [draft.titleEn, "選舉名稱（英文）", "English title"],
    [draft.descriptionZh, "說明（中文）", "Chinese description"],
    [draft.descriptionEn, "說明（英文）", "English description"],
  ];
  for (const [value, zh, en] of required) {
    if (!value || !value.trim()) {
      return fail(400, "election_text_missing", `${zh}不可以留空。`, `${en} cannot be blank.`);
    }
  }
  const overlap = draft.allowList.filter((account) => draft.excludeList.includes(account));
  if (overlap.length > 0) {
    return fail(
      400,
      "list_conflict",
      `同一個帳戶不能同時在指定名單與排除名單：${overlap[0]}。`,
      `The same account cannot be on both the allow list and the exclude list: ${overlap[0]}.`,
    );
  }
  const opens = new Date(draft.votingOpensAt).getTime();
  const closes = new Date(draft.votingClosesAt).getTime();
  if (Number.isNaN(opens) || Number.isNaN(closes)) {
    return fail(400, "election_time_invalid", "投票時段不正確。", "The voting period is not a valid time.");
  }
  if (closes <= opens) {
    return fail(400, "election_time_order", "投票結束時間要晚於開始時間。", "Voting must close after it opens.");
  }
  if (draft.candidacyOpensAt && draft.candidacyClosesAt) {
    const candidacyOpens = new Date(draft.candidacyOpensAt).getTime();
    const candidacyCloses = new Date(draft.candidacyClosesAt).getTime();
    if (Number.isNaN(candidacyOpens) || Number.isNaN(candidacyCloses) || candidacyCloses <= candidacyOpens) {
      return fail(400, "election_candidacy_order", "參選時段不正確。", "The candidacy period is not valid.");
    }
  }
  if (draft.maxChoices < 1 || draft.maxChoices > 20) {
    return fail(400, "election_choices_invalid", "每張選票可選人數要在 1 到 20 之間。", "Choices per ballot must be between 1 and 20.");
  }
  if (draft.pageLimitMinutes < 5 || draft.pageLimitMinutes > 120) {
    return fail(400, "election_limit_invalid", "投票頁時限要在 5 到 120 分鐘之間。", "The time limit must be between 5 and 120 minutes.");
  }
  // FR-68：必須選滿與允許空白票可以同時設定。兩者同時成立時，選民可以
  // 明確按下「放棄其餘未選」交出一張少於上限的票；不按就仍然要選滿。
  return null;
}

export async function listElections(): Promise<AdminElectionSummary[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT e.id, e.category, e.title_zh, e.title_en, e.status, e.voting_opens_at, e.voting_closes_at,
            (SELECT COUNT(*) FROM poll_options o WHERE o.election_id = e.id) AS option_count,
            (SELECT COUNT(*) FROM ballots b WHERE b.election_id = e.id) AS ballot_count
       FROM elections e
      ORDER BY e.status IN ('draft', 'not_started', 'voting') DESC, e.voting_opens_at DESC, e.id DESC`,
  );
  return rows.map((row) => ({
    id: String(row.id),
    category: row.category as ElectionCategory,
    titleZh: String(row.title_zh),
    titleEn: String(row.title_en),
    status: row.status as ElectionStatus,
    votingOpensAt: iso(row.voting_opens_at),
    votingClosesAt: iso(row.voting_closes_at),
    optionCount: Number(row.option_count),
    ballotCount: Number(row.ballot_count),
  }));
}

/** 確認時寫下的快照；之後帳戶改組別也不影響這一場的清單，見 FR-66。 */
async function readAssignments(electionId: string): Promise<ElectionAssignmentView[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT ea.account_id, a.name_zh, a.name_en, a.hkid,
            ea.role_key, ea.level, ea.title_zh, ea.title_en, ea.expires_at,
            ea.district_code
       FROM election_assignments ea
       JOIN accounts a ON a.id = ea.account_id
      WHERE ea.election_id = ?
      ORDER BY ea.assigned_at, ea.account_id`,
    [electionId],
  );
  return rows.map((row) => {
    const role = row.role_key as ElectionAssignmentRole;
    const district = role === "district_councilor" ? districtByCode(String(row.district_code ?? "")) : null;
    return {
      accountId: String(row.account_id),
      nameZh: String(row.name_zh ?? ""),
      nameEn: String(row.name_en ?? ""),
      hkid: String(row.hkid ?? ""),
      role,
      level: (row.level as 1 | 2 | 3 | null) ?? null,
      titleZh: (row.title_zh as string | null) ?? null,
      titleEn: (row.title_en as string | null) ?? null,
      districtCode: district?.code ?? null,
      districtZh: district?.zh ?? null,
      districtEn: district?.en ?? null,
      expiresAt: iso(row.expires_at),
    };
  });
}

export async function readElection(id: string): Promise<AdminElectionDetail | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT e.*, (SELECT COUNT(*) FROM ballots b WHERE b.election_id = e.id) AS ballot_count,
            (SELECT COUNT(*) FROM candidacy_applications c WHERE c.election_id = e.id) AS candidacy_count
       FROM elections e WHERE e.id = ?`,
    [id],
  );
  const row = rows[0];
  if (!row) return null;
  const [options] = await pool.query<RowDataPacket[]>(
    "SELECT id, name_zh, name_en, summary_zh, summary_en FROM poll_options WHERE election_id = ? ORDER BY seq, id",
    [id],
  );
  return {
    id: String(row.id),
    category: row.category as ElectionCategory,
    districtCode: (row.district_code as string | null) ?? null,
    titleZh: String(row.title_zh),
    titleEn: String(row.title_en),
    descriptionZh: String(row.description_zh),
    descriptionEn: String(row.description_en),
    status: row.status as ElectionStatus,
    candidacyOpensAt: row.candidacy_opens_at ? iso(row.candidacy_opens_at) : null,
    candidacyClosesAt: row.candidacy_closes_at ? iso(row.candidacy_closes_at) : null,
    votingOpensAt: iso(row.voting_opens_at),
    votingClosesAt: iso(row.voting_closes_at),
    maxChoices: Number(row.max_choices),
    mustFill: Boolean(row.must_fill),
    allowBlank: Boolean(row.allow_blank),
    randomOrder: Boolean(row.random_order),
    pageLimitMinutes: Number(row.page_limit_minutes),
    showTotalsToVoters: Boolean(row.show_totals_to_voters),
    requireIamBound: Boolean(row.require_iam_bound),
    requireRegistrationCheck: Boolean(row.require_registration_check),
    requiresPhoto: Boolean(row.requires_photo),
    allowList: parseList(row.allow_list_json),
    excludeList: parseList(row.exclude_list_json),
    optionCount: options.length,
    ballotCount: Number(row.ballot_count),
    candidacyCount: Number(row.candidacy_count),
    options: options.map((option) => ({
      id: String(option.id),
      nameZh: (option.name_zh as string | null) ?? null,
      nameEn: String(option.name_en),
      summaryZh: String(option.summary_zh),
      summaryEn: String(option.summary_en),
    })),
    assignments: await readAssignments(id),
  };
}

async function writeOptions(
  connection: { query: (sql: string, values?: unknown[]) => Promise<unknown> },
  electionId: string,
  draft: ElectionDraft,
): Promise<void> {
  if (!draft.options) return;
  for (const option of draft.options) {
    if (!option.nameEn.trim()) continue;
    await connection.query(
      `INSERT INTO poll_options (election_id, seq, name_zh, name_en, summary_zh, summary_en)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [
        electionId,
        draft.options.indexOf(option) + 1,
        option.nameZh?.trim() ? option.nameZh.trim() : null,
        option.nameEn.trim(),
        option.summaryZh,
        option.summaryEn,
      ],
    );
  }
}

export async function createElection(
  draft: ElectionDraft,
  actorId: number,
): Promise<Success<{ id: string }> | Failure> {
  const problem = checkDraft(draft);
  if (problem) return problem;
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [result] = await connection.query<ResultSetHeader>(
      `INSERT INTO elections (category, district_code, title_zh, title_en, description_zh, description_en, status,
                              candidacy_opens_at, candidacy_closes_at, voting_opens_at, voting_closes_at,
                              max_choices, must_fill, allow_blank, random_order, page_limit_minutes,
                              require_iam_bound, require_registration_check, requires_photo,
                              allow_list_json, exclude_list_json, show_totals_to_voters)
       VALUES (?, ?, ?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        draft.category,
        draft.districtCode,
        draft.titleZh.trim(),
        draft.titleEn.trim(),
        draft.descriptionZh,
        draft.descriptionEn,
        draft.candidacyOpensAt ? sqlTime(draft.candidacyOpensAt) : null,
        draft.candidacyClosesAt ? sqlTime(draft.candidacyClosesAt) : null,
        sqlTime(draft.votingOpensAt),
        sqlTime(draft.votingClosesAt),
        draft.maxChoices,
        draft.mustFill ? 1 : 0,
        draft.allowBlank ? 1 : 0,
        draft.randomOrder ? 1 : 0,
        draft.pageLimitMinutes,
        draft.requireIamBound ? 1 : 0,
        draft.requireRegistrationCheck ? 1 : 0,
        draft.requiresPhoto ? 1 : 0,
        JSON.stringify(draft.allowList),
        JSON.stringify(draft.excludeList),
        draft.showTotalsToVoters ? 1 : 0,
      ],
    );
    const id = String(result.insertId);
    await writeOptions(connection, id, draft);
    await connection.query(
      `INSERT INTO operation_logs (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
       VALUES ('admin', ?, 'election.created', 'election', ?, ?, ?)`,
      [actorId, id, `建立選舉草稿 #${id}：${draft.titleZh.trim()}`, `Election draft #${id} created: ${draft.titleEn.trim()}`],
    );
    await connection.commit();
    return { ok: true, value: { id } };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function updateElection(
  id: string,
  draft: ElectionDraft,
  actorId: number,
): Promise<Success<{ id: string }> | Failure> {
  const problem = checkDraft(draft);
  if (problem) return problem;
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query<RowDataPacket[]>(
      `SELECT status, category, district_code, candidacy_opens_at, candidacy_closes_at,
              voting_opens_at, voting_closes_at, max_choices, must_fill, allow_blank,
              random_order, page_limit_minutes, require_iam_bound, require_registration_check,
              requires_photo, allow_list_json, exclude_list_json
         FROM elections WHERE id = ? FOR UPDATE`,
      [id],
    );
    const current = rows[0];
    if (!current) {
      await connection.rollback();
      return fail(404, "not_found", "找不到這場選舉。", "That election does not exist.");
    }
    if (current.status === "cancelled" || current.status === "confirmed") {
      await connection.rollback();
      return fail(409, "election_locked", "這場選舉已經結束，不能再改。", "This election is closed for edits.");
    }
    // 投票開始後只准延長截止時間與改標題、說明；規則、名單與時段都鎖住，見 FR-22。
    if (current.status === "voting") {
      const sameTime = (next: string | null, old: Date | string | null): boolean => {
        if (!next && !old) return true;
        if (!next || !old) return false;
        // 表單的 datetime-local 只到分鐘，容許一分鐘內的捨入差異。
        return Math.abs(new Date(next).getTime() - new Date(old).getTime()) < 60_000;
      };
      const [oldOptions] = await connection.query<RowDataPacket[]>(
        `SELECT id, name_zh, name_en, summary_zh, summary_en
           FROM poll_options WHERE election_id = ? ORDER BY seq, id`,
        [id],
      );
      const sameOptions =
        draft.options === undefined ||
        (draft.options.length === oldOptions.length &&
          draft.options.every((option, index) => {
            const old = oldOptions[index];
            return (
              String((option as { id?: string }).id ?? "") === String(old.id) &&
              option.nameZh === old.name_zh &&
              option.nameEn === old.name_en &&
              (option.summaryZh ?? "") === (old.summary_zh ?? "") &&
              (option.summaryEn ?? "") === (old.summary_en ?? "")
            );
          }));
      const changed =
        draft.category !== current.category ||
        draft.districtCode !== (current.district_code ?? null) ||
        !sameTime(draft.votingOpensAt, current.voting_opens_at as Date) ||
        !sameTime(draft.candidacyOpensAt, current.candidacy_opens_at as Date | null) ||
        !sameTime(draft.candidacyClosesAt, current.candidacy_closes_at as Date | null) ||
        draft.maxChoices !== Number(current.max_choices) ||
        draft.mustFill !== Boolean(current.must_fill) ||
        draft.allowBlank !== Boolean(current.allow_blank) ||
        draft.randomOrder !== Boolean(current.random_order) ||
        draft.pageLimitMinutes !== Number(current.page_limit_minutes) ||
        draft.requireIamBound !== Boolean(current.require_iam_bound) ||
        draft.requireRegistrationCheck !== Boolean(current.require_registration_check) ||
        draft.requiresPhoto !== Boolean(current.requires_photo) ||
        JSON.stringify(draft.allowList) !== JSON.stringify(parseList(current.allow_list_json)) ||
        JSON.stringify(draft.excludeList) !== JSON.stringify(parseList(current.exclude_list_json)) ||
        !sameOptions;
      const shortens =
        new Date(current.voting_closes_at as Date).getTime() - new Date(draft.votingClosesAt).getTime() >
        60_000;
      if (changed || shortens) {
        await connection.rollback();
        return fail(
          409,
          "election_locked_after_voting",
          "投票已經開始，只可以延長截止時間或修改標題、說明。",
          "Voting has started; only the closing time, title and description may change.",
        );
      }
    }
    await connection.query(
      `UPDATE elections SET category = ?, district_code = ?, title_zh = ?, title_en = ?, description_zh = ?, description_en = ?,
              candidacy_opens_at = ?, candidacy_closes_at = ?, voting_opens_at = ?, voting_closes_at = ?,
              max_choices = ?, must_fill = ?, allow_blank = ?, random_order = ?, page_limit_minutes = ?,
              require_iam_bound = ?, require_registration_check = ?, requires_photo = ?,
              allow_list_json = ?, exclude_list_json = ?, show_totals_to_voters = ?
        WHERE id = ?`,
      [
        draft.category,
        draft.districtCode,
        draft.titleZh.trim(),
        draft.titleEn.trim(),
        draft.descriptionZh,
        draft.descriptionEn,
        draft.candidacyOpensAt ? sqlTime(draft.candidacyOpensAt) : null,
        draft.candidacyClosesAt ? sqlTime(draft.candidacyClosesAt) : null,
        sqlTime(draft.votingOpensAt),
        sqlTime(draft.votingClosesAt),
        draft.maxChoices,
        draft.mustFill ? 1 : 0,
        draft.allowBlank ? 1 : 0,
        draft.randomOrder ? 1 : 0,
        draft.pageLimitMinutes,
        draft.requireIamBound ? 1 : 0,
        draft.requireRegistrationCheck ? 1 : 0,
        draft.requiresPhoto ? 1 : 0,
        JSON.stringify(draft.allowList),
        JSON.stringify(draft.excludeList),
        draft.showTotalsToVoters ? 1 : 0,
        id,
      ],
    );
    // FR-22／CFG-15：已截止的場次把截止時間改到未來，就回到投票中。
    // 重新開放時清空這一場的選票，讓每個帳戶都可以重新投一次。
    if (
      current.status === "closed" &&
      new Date(draft.votingClosesAt).getTime() > Date.now() &&
      new Date(draft.votingOpensAt).getTime() <= Date.now()
    ) {
      await clearElectionVotes(id);
      await connection.query("UPDATE elections SET status = 'voting' WHERE id = ?", [id]);
    }
    // 改早投票開始日之後，原本剛好夠歲的申請可能不再夠歲：
    // 直接改為拒絕並記 RSN-10，不再留在待審列。
    const minimumAge =
      draft.category === "chief_executive"
        ? 40
        : draft.category === "legislative_council" || draft.category === "district_council"
          ? 21
          : 0;
    if (minimumAge > 0) {
      const [applications] = await connection.query<RowDataPacket[]>(
        `SELECT c.id, a.birth_date
           FROM candidacy_applications c
           JOIN accounts a ON a.id = c.account_id
          WHERE c.election_id = ? AND c.status IN ('pending', 'approved')`,
        [id],
      );
      for (const application of applications) {
        if (ageAt(application.birth_date as Date, new Date(draft.votingOpensAt)) >= minimumAge) continue;
        await connection.query(
          `UPDATE candidacy_applications
              SET status = 'rejected', reasons = ?, decided_at = UTC_TIMESTAMP(),
                  decider_kind = 'admin', decider_id = ?
            WHERE id = ?`,
          ["RSN-10", actorId, application.id],
        );
      }
    }
    if (draft.options) {
      const [counts] = await connection.query<RowDataPacket[]>(        "SELECT COUNT(*) AS ballots FROM ballots WHERE election_id = ?",
        [id],
      );
      if (Number(counts[0]?.ballots ?? 0) > 0) {
        await connection.rollback();
        return fail(409, "election_has_ballots", "已經有人投票，候選名單不能再改。", "Ballots already exist, so the choices cannot be replaced.");
      }
      await connection.query("DELETE FROM poll_options WHERE election_id = ?", [id]);
      await writeOptions(connection, id, draft);
    }
    await connection.query(
      `INSERT INTO operation_logs (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
       VALUES ('admin', ?, 'election.updated', 'election', ?, ?, ?)`,
      [actorId, id, `修改選舉 #${id}：${draft.titleZh.trim()}`, `Election #${id} updated: ${draft.titleEn.trim()}`],
    );
    await connection.commit();
    return { ok: true, value: { id } };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function setElectionStatus(
  id: string,
  status: ElectionStatus,
  actorId: number,
): Promise<Success<{ status: ElectionStatus }> | Failure> {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query<RowDataPacket[]>(
      "SELECT status, category, candidates_confirmed_at, voting_opens_at, voting_closes_at FROM elections WHERE id = ? FOR UPDATE",
      [id],
    );
    const current = rows[0];
    if (!current) {
      await connection.rollback();
      return fail(404, "not_found", "找不到這場選舉。", "That election does not exist.");
    }
    const from = current.status as ElectionStatus;
    // 確認必須走 /confirm，才能在同一事務裡賦予類別並留下記錄，見 CFG-06。
    if (status === "confirmed") {
      await connection.rollback();
      return fail(
        409,
        "use_confirm_endpoint",
        "請用「確認結束並賦予類別」完成這場選舉。",
        "Use the confirm endpoint to finish this election.",
      );
    }
    if (status !== "cancelled" && !NEXT_STATUS[from]?.includes(status)) {
      await connection.rollback();
      return fail(
        409,
        "election_status_blocked",
        "這一步不能從現在的狀態跳過去。",
        "That status change is not allowed from the current status.",
      );
    }
    if (from === "cancelled" || from === "confirmed") {
      await connection.rollback();
      return fail(409, "election_status_blocked", "這場選舉已經結束。", "This election has already finished.");
    }
    // FR-22：進入投票前要先確認候選名單，且不能還有未處理的參選申請。
    if (status === "voting" && from === "not_started") {
      const [applied] = await connection.query<RowDataPacket[]>(
        "SELECT COUNT(*) AS total FROM candidacy_applications WHERE election_id = ?",
        [id],
      );
      const hasApplications = Number(applied[0]?.total ?? 0) > 0;
      // 微投票沒有候選名單，不需要確認這一步；沒有參選申請的場次也直接放行。
      if (current.category !== "micro_poll" && hasApplications && !current.candidates_confirmed_at) {
        await connection.rollback();
        return fail(
          409,
          "candidates_not_confirmed",
          "請先確認參選人名單，才可以開始投票。",
          "Confirm the candidates before voting starts.",
        );
      }
      const [pending] = await connection.query<RowDataPacket[]>(
        "SELECT COUNT(*) AS total FROM candidacy_applications WHERE election_id = ? AND status = 'pending'",
        [id],
      );
      if (Number(pending[0]?.total ?? 0) > 0) {
        await connection.rollback();
        return fail(
          409,
          "candidates_pending",
          "還有參選申請未處理，不能開始投票。",
          "Some candidacy applications are still pending.",
        );
      }
    }
    // 轉為投票中時，時段必須真的涵蓋現在，否則一存就自動關閉，看起來像「不讓投」。
    let clearedBallots = 0;
    if (status === "voting") {
      if (current.voting_closes_at && new Date(current.voting_closes_at).getTime() <= Date.now()) {
        await connection.rollback();
        return fail(
          409,
          "voting_closed",
          "這一場的投票時段已經過去，請先把投票截止時間改到未來。",
          "This poll's voting period has passed. Move the close time to the future first.",
        );
      }
      // 管理員可以提前開始：原本的開始時間未到，就把開始時間拉到現在。
      if (current.voting_opens_at && new Date(current.voting_opens_at).getTime() > Date.now() + 60_000) {
        await connection.query("UPDATE elections SET voting_opens_at = UTC_TIMESTAMP() WHERE id = ?", [id]);
      }
      // 開始（或重新開始）投票時清空這一場的選票，讓每個帳戶都可以重新投一次。
      clearedBallots = await clearElectionVotes(id);
    }
    await connection.query("UPDATE elections SET status = ? WHERE id = ?", [status, id]);
    await connection.query(
      `INSERT INTO operation_logs (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
       VALUES ('admin', ?, 'election.status', 'election', ?, ?, ?)`,
      [
        actorId,
        id,
        `選舉 #${id} 狀態改為 ${status}${clearedBallots > 0 ? `，清空 ${clearedBallots} 張選票` : ""}`,
        `Election #${id} status set to ${status}${clearedBallots > 0 ? `, ${clearedBallots} ballot(s) cleared` : ""}`,
      ],
    );
    await connection.commit();
    return { ok: true, value: { status } };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function confirmCandidates(
  id: string,
  actorId: number,
): Promise<Success<{ confirmedAt: string }> | Failure> {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query<RowDataPacket[]>(
      "SELECT status, candidates_confirmed_at FROM elections WHERE id = ? FOR UPDATE",
      [id],
    );
    const current = rows[0];
    if (!current) {
      await connection.rollback();
      return fail(404, "not_found", "找不到這場選舉。", "That election does not exist.");
    }
    if (current.status !== "not_started") {
      await connection.rollback();
      return fail(
        409,
        "candidates_not_open",
        "只有未開始的場次可以確認參選人。",
        "Only a poll that has not started can confirm its candidates.",
      );
    }
    const [pending] = await connection.query<RowDataPacket[]>(
      "SELECT COUNT(*) AS total FROM candidacy_applications WHERE election_id = ? AND status = 'pending'",
      [id],
    );
    if (Number(pending[0]?.total ?? 0) > 0) {
      await connection.rollback();
      return fail(
        409,
        "candidates_pending",
        "還有參選申請未處理，不能確認名單。",
        "Some candidacy applications are still pending.",
      );
    }
    await connection.query("UPDATE elections SET candidates_confirmed_at = UTC_TIMESTAMP() WHERE id = ?", [id]);
    await connection.query(
      `INSERT INTO operation_logs (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
       VALUES ('admin', ?, 'election.candidates_confirmed', 'election', ?, ?, ?)`,
      [actorId, id, `選舉 #${id} 已確認參選人名單`, `Election #${id} candidates confirmed`],
    );
    const [after] = await connection.query<RowDataPacket[]>(
      "SELECT candidates_confirmed_at FROM elections WHERE id = ?",
      [id],
    );
    await connection.commit();
    return { ok: true, value: { confirmedAt: iso(after[0].candidates_confirmed_at) } };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function confirmElection(
  id: string,
  input: ElectionConfirmInput,
  actorId: number,
): Promise<Success<{ status: ElectionStatus }> | Failure> {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [rows] = await connection.query<RowDataPacket[]>(
      "SELECT status FROM elections WHERE id = ? FOR UPDATE",
      [id],
    );
    const current = rows[0];
    if (!current) {
      await connection.rollback();
      return fail(404, "not_found", "找不到這場選舉。", "That election does not exist.");
    }
    if (current.status !== "ended") {
      await connection.rollback();
      return fail(
        409,
        "election_status_blocked",
        "只有已結束的選舉可以確認。",
        "Only an ended election can be confirmed.",
      );
    }

    // 先全部校驗，任何一條不合法就整體回滾，不留下半份賦予。
    const seen = new Set<string>();
    const prepared: PreparedAssignment[] = [];
    for (const assignment of input.assignments) {
      const row = prepareAssignment(assignment, seen);
      if (!row) {
        await connection.rollback();
        return invalidAssignment();
      }
      const [accounts] = await connection.query<RowDataPacket[]>(
        "SELECT id FROM accounts WHERE id = ?",
        [row.accountId],
      );
      if (!accounts[0]) {
        await connection.rollback();
        return fail(
          404,
          "account_not_found",
          `找不到帳戶 #${row.accountId}。`,
          `Account #${row.accountId} does not exist.`,
        );
      }
      prepared.push(row);
    }

    for (const row of prepared) {
      // FR-59：一個帳戶同時只有一個功能組別，先移除原有組別再寫入。
      await connection.query("DELETE FROM account_roles WHERE account_id = ?", [row.accountId]);
      await connection.query(
        `INSERT INTO account_roles (account_id, role_key, level, title_zh, title_en, district_code, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          row.accountId,
          row.role,
          row.level,
          row.titleZh,
          row.titleEn,
          row.districtCode ?? null,
          `${row.expiresAt} 23:59:59`,
        ],
      );
      // FR-66：留下確認當時的快照。區議員的區寫在這一行，不動 accounts 的住址區。
      await connection.query(
        `INSERT INTO election_assignments
           (election_id, account_id, role_key, level, title_zh, title_en, district_code, expires_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
           role_key = VALUES(role_key), level = VALUES(level),
           title_zh = VALUES(title_zh), title_en = VALUES(title_en),
           district_code = VALUES(district_code), expires_at = VALUES(expires_at)`,
        [
          id,
          row.accountId,
          row.role,
          row.level,
          row.titleZh,
          row.titleEn,
          row.districtCode ?? null,
          `${row.expiresAt} 23:59:59`,
        ],
      );
      await connection.query(
        `INSERT INTO operation_logs (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
         VALUES ('admin', ?, 'election.role_assigned', 'account', ?, ?, ?)`,
        [
          actorId,
          row.accountId,
          `選舉 #${id} 賦予 ${row.labelZh}`,
          `Election #${id}: assigned ${row.labelEn}`,
        ],
      );
    }

    await connection.query("UPDATE elections SET status = 'confirmed' WHERE id = ?", [id]);
    const assignedZh = prepared.length > 0 ? `，賦予 ${prepared.length} 個類別` : "，沒有賦予類別";
    const assignedEn =
      prepared.length > 0
        ? `; ${prepared.length} assignment${prepared.length === 1 ? "" : "s"}`
        : " with no assignments";
    await connection.query(
      `INSERT INTO operation_logs (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
       VALUES ('admin', ?, 'election.confirmed', 'election', ?, ?, ?)`,
      [actorId, id, `選舉 #${id} 已確認${assignedZh}`, `Election #${id} confirmed${assignedEn}`],
    );
    await connection.commit();
    return { ok: true, value: { status: "confirmed" } };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function listNotices(): Promise<AdminNoticeSummary[]> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT id, title_zh, title_en, status, published_at, created_at FROM announcements ORDER BY id DESC",
  );
  return rows.map((row) => ({
    id: String(row.id),
    titleZh: String(row.title_zh),
    titleEn: String(row.title_en),
    status: row.status as AdminNoticeSummary["status"],
    publishedAt: row.published_at ? iso(row.published_at) : null,
    createdAt: iso(row.created_at),
  }));
}

export async function readNotice(id: string): Promise<AdminNoticeDetail | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT id, title_zh, title_en, body_zh, body_en, status, published_at, created_at FROM announcements WHERE id = ?",
    [id],
  );
  const row = rows[0];
  if (!row) return null;
  return {
    id: String(row.id),
    titleZh: String(row.title_zh),
    titleEn: String(row.title_en),
    bodyZh: String(row.body_zh),
    bodyEn: String(row.body_en),
    status: row.status as AdminNoticeSummary["status"],
    publishedAt: row.published_at ? iso(row.published_at) : null,
    createdAt: iso(row.created_at),
  };
}

function checkNotice(draft: NoticeDraft): Failure | null {
  for (const [value, zh, en] of [
    [draft.titleZh, "公告標題（中文）", "Chinese title"],
    [draft.titleEn, "公告標題（英文）", "English title"],
    [draft.bodyZh, "公告內容（中文）", "Chinese body"],
    [draft.bodyEn, "公告內容（英文）", "English body"],
  ] as [string, string, string][]) {
    if (!value || !value.trim()) {
      return fail(400, "notice_text_missing", `${zh}不可以留空。`, `${en} cannot be blank.`);
    }
  }
  return null;
}

export async function createNotice(
  draft: NoticeDraft,
  actorId: number,
): Promise<Success<{ id: string }> | Failure> {
  const problem = checkNotice(draft);
  if (problem) return problem;
  const [result] = await pool.query<ResultSetHeader>(
    `INSERT INTO announcements (title_zh, title_en, body_zh, body_en, status)
     VALUES (?, ?, ?, ?, 'draft')`,
    [draft.titleZh.trim(), draft.titleEn.trim(), draft.bodyZh, draft.bodyEn],
  );
  const id = String(result.insertId);
  await pool.query(
    `INSERT INTO operation_logs (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
     VALUES ('admin', ?, 'notice.created', 'announcement', ?, ?, ?)`,
    [actorId, id, `建立公告草稿 #${id}：${draft.titleZh.trim()}`, `Notice draft #${id} created: ${draft.titleEn.trim()}`],
  );
  return { ok: true, value: { id } };
}

export async function updateNotice(
  id: string,
  draft: NoticeDraft,
  actorId: number,
): Promise<Success<{ id: string }> | Failure> {
  const problem = checkNotice(draft);
  if (problem) return problem;
  const [rows] = await pool.query<RowDataPacket[]>("SELECT status FROM announcements WHERE id = ?", [id]);
  if (!rows[0]) return fail(404, "not_found", "找不到這則公告。", "That notice does not exist.");
  if (rows[0].status === "published") {
    return fail(409, "notice_locked", "已發布的公告不能再改，請先撤回。", "A published notice cannot be edited; withdraw it first.");
  }
  await pool.query(
    "UPDATE announcements SET title_zh = ?, title_en = ?, body_zh = ?, body_en = ? WHERE id = ?",
    [draft.titleZh.trim(), draft.titleEn.trim(), draft.bodyZh, draft.bodyEn, id],
  );
  await pool.query(
    `INSERT INTO operation_logs (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
     VALUES ('admin', ?, 'notice.updated', 'announcement', ?, ?, ?)`,
    [actorId, id, `修改公告 #${id}：${draft.titleZh.trim()}`, `Notice #${id} updated: ${draft.titleEn.trim()}`],
  );
  return { ok: true, value: { id } };
}

export async function setNoticeStatus(
  id: string,
  status: "published" | "withdrawn",
  actorId: number,
): Promise<Success<{ status: string }> | Failure> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "SELECT status FROM announcements WHERE id = ?",
    [id],
  );
  const row = rows[0];
  if (!row) return fail(404, "not_found", "找不到這則公告。", "That notice does not exist.");
  if (status === "published" && row.status === "published") {
    return fail(409, "notice_already_published", "這則公告已經發布。", "That notice is already published.");
  }
  await pool.query(
    status === "published"
      ? "UPDATE announcements SET status = 'published', published_at = UTC_TIMESTAMP() WHERE id = ?"
      : "UPDATE announcements SET status = 'withdrawn' WHERE id = ?",
    [id],
  );
  await pool.query(
    `INSERT INTO operation_logs (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
     VALUES ('admin', ?, 'notice.status', 'announcement', ?, ?, ?)`,
    [
      actorId,
      id,
      status === "published" ? `發布公告 #${id}` : `撤回公告 #${id}`,
      status === "published" ? `Notice #${id} published` : `Notice #${id} withdrawn`,
    ],
  );
  return { ok: true, value: { status } };
}
