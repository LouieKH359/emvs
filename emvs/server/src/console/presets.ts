import { createHash, randomBytes } from "node:crypto";
import type { PoolConnection, ResultSetHeader, RowDataPacket } from "mysql2/promise";
import type {
  ApiErrorBody,
  ConsolePresetInput,
  ConsolePresetList,
  ConsolePresetPoll,
  ConsolePresetResult,
  ConsolePresetStage,
  ElectionStatus,
  PollCategory,
} from "@emvs/shared";
import { districtByCode } from "@emvs/shared";
import { maintenancePool, pool } from "../db/pool.js";
import { clearPollContents } from "./reset.js";
import { ROLE_SEEDS, standInAccount } from "./seeds.js";
import type { WriteFailure } from "./state.js";

/**
 * 操作台分區三的階段預設，見 TL-06：每一類各一張卡，一鍵把該類場次寫成某個階段，
 * 時間一律相對現在。寫入前先清掉同類舊場次，所以每一類同時只會有一場。
 */

const CATEGORY_ORDER: PollCategory[] = [
  "chief_executive",
  "legislative_council",
  "district_council",
  "micro_poll",
];

type OptionSpec = { nameZh: string; nameEn: string; summaryZh: string; summaryEn: string };

/** 候選人類場次用的四個選項；行政長官、立法會、區議會共用，差別只在可選幾項。 */
const CANDIDATE_OPTIONS: OptionSpec[] = [
  {
    nameZh: "林可晴",
    nameEn: "LAM Ho Ching",
    summaryZh: "先改善街市通風，並在晚上加開社區健康站。",
    summaryEn: "Improve market ventilation first, and open a community health post in the evening.",
  },
  {
    nameZh: "陳大文",
    nameEn: "CHAN Tai Man",
    summaryZh: "優先處理街市衛生，再談海濱長廊的照明。",
    summaryEn: "Deal with market hygiene first, then the lighting along the waterfront.",
  },
  {
    nameZh: "李小玲",
    nameEn: "LEE Siu Ling",
    summaryZh: "增加繁忙時段的巴士班次，並加開短途路線。",
    summaryEn: "Add bus trips at peak hours and run extra short-haul routes.",
  },
  {
    nameZh: "張俊傑",
    nameEn: "CHEUNG Chun Kit",
    summaryZh: "把長者醫療券的適用範圍擴大到私家診所。",
    summaryEn: "Extend elderly health care vouchers to private clinics.",
  },
];

/** 微投票用的三個選項，句式配合民生議題。 */
const MICRO_OPTIONS: OptionSpec[] = [
  {
    nameZh: "支持現有方案",
    nameEn: "Support the current proposal",
    summaryZh: "按現時建議推行，不再修改。",
    summaryEn: "Go ahead with the current proposal without changes.",
  },
  {
    nameZh: "修訂後再議",
    nameEn: "Revise and discuss again",
    summaryZh: "先按居民意見修訂，再交回討論。",
    summaryEn: "Revise it with residents' views, then bring it back for discussion.",
  },
  {
    nameZh: "維持現狀",
    nameEn: "Keep things as they are",
    summaryZh: "不改動現有的安排。",
    summaryEn: "Leave the current arrangements in place.",
  },
];

type CategorySpec = {
  options: OptionSpec[];
  maxChoices: number;
  mustFill: number;
  allowBlank: number;
  titleZh: string;
  titleEn: string;
  descriptionZh: string;
  descriptionEn: string;
};

function textsOf(
  category: PollCategory,
  district: { zh: string; en: string } | null,
): Pick<CategorySpec, "titleZh" | "titleEn" | "descriptionZh" | "descriptionEn"> {
  switch (category) {
    case "chief_executive":
      return {
        titleZh: "行政長官選舉",
        titleEn: "Chief Executive Election",
        descriptionZh: "由選舉委員會委員投票選出行政長官。",
        descriptionEn: "Members of the Election Committee vote for the Chief Executive.",
      };
    case "legislative_council":
      return {
        titleZh: district ? `立法會換屆選舉（${district.zh}）` : "立法會換屆選舉",
        titleEn: district
          ? `Legislative Council General Election (${district.en})`
          : "Legislative Council General Election",
        descriptionZh: "選出立法會議員，每名選民最多可選兩名。",
        descriptionEn: "Vote for Legislative Council members; each voter may choose up to two.",
      };
    case "district_council":
      return {
        titleZh: `區議會選舉（${district?.zh ?? ""}）`,
        titleEn: `District Council Election (${district?.en ?? ""})`,
        descriptionZh: "選出所屬區議會的地方選區議員。",
        descriptionEn: "Vote for the District Council member of your constituency.",
      };
    default:
      return {
        titleZh: "社區民意微投票",
        titleEn: "Community Micro-poll",
        descriptionZh: "由區議員就民生議題發起，讓居民表達意見。",
        descriptionEn: "Raised by a District Council member on a local livelihood issue.",
      };
  }
}

function specOf(category: PollCategory, district: { zh: string; en: string } | null): CategorySpec {
  const texts = textsOf(category, district);
  if (category === "micro_poll") {
    return {
      ...texts,
      options: MICRO_OPTIONS,
      maxChoices: 1,
      mustFill: 0,
      allowBlank: 1,
    };
  }
  return {
    ...texts,
    options: CANDIDATE_OPTIONS,
    maxChoices: category === "legislative_council" ? 2 : 1,
    mustFill: 1,
    allowBlank: 0,
  };
}

/** 每個阶段的時間與狀態；SQL 片段都是常數，不含使用者輸入。 */
type StageTimes = {
  status: ElectionStatus;
  candidacyOpens: string;
  candidacyCloses: string;
  votingOpens: string;
  votingCloses: string;
  ballots: number;
  pendingCandidacy: boolean;
};

const FULL_DAY = "INTERVAL 1 DAY";

const STAGE_TIMES: Record<ConsolePresetStage, StageTimes> = {
  not_started: {
    status: "not_started",
    candidacyOpens: "NULL",
    candidacyCloses: "NULL",
    votingOpens: "DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 HOUR)",
    votingCloses: `DATE_ADD(UTC_TIMESTAMP(), ${FULL_DAY})`,
    ballots: 0,
    pendingCandidacy: false,
  },
  candidacy: {
    status: "not_started",
    candidacyOpens: "DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)",
    candidacyCloses: "DATE_ADD(UTC_TIMESTAMP(), INTERVAL 6 DAY)",
    votingOpens: "DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY)",
    votingCloses: "DATE_ADD(UTC_TIMESTAMP(), INTERVAL 8 DAY)",
    ballots: 0,
    pendingCandidacy: false,
  },
  awaiting_confirm: {
    status: "not_started",
    candidacyOpens: "DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY)",
    candidacyCloses: "DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)",
    votingOpens: "DATE_ADD(UTC_TIMESTAMP(), INTERVAL 7 DAY)",
    votingCloses: "DATE_ADD(UTC_TIMESTAMP(), INTERVAL 8 DAY)",
    ballots: 0,
    pendingCandidacy: true,
  },
  voting: {
    status: "voting",
    candidacyOpens: "DATE_SUB(UTC_TIMESTAMP(), INTERVAL 7 DAY)",
    candidacyCloses: "DATE_SUB(UTC_TIMESTAMP(), INTERVAL 2 DAY)",
    votingOpens: "DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 HOUR)",
    votingCloses: "DATE_ADD(UTC_TIMESTAMP(), INTERVAL 2 HOUR)",
    ballots: 2,
    pendingCandidacy: false,
  },
  closed: {
    status: "closed",
    candidacyOpens: "DATE_SUB(UTC_TIMESTAMP(), INTERVAL 9 DAY)",
    candidacyCloses: "DATE_SUB(UTC_TIMESTAMP(), INTERVAL 4 DAY)",
    votingOpens: "DATE_SUB(UTC_TIMESTAMP(), INTERVAL 2 HOUR)",
    votingCloses: "DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE)",
    ballots: 2,
    pendingCandidacy: false,
  },
  ended: {
    status: "ended",
    candidacyOpens: "DATE_SUB(UTC_TIMESTAMP(), INTERVAL 9 DAY)",
    candidacyCloses: "DATE_SUB(UTC_TIMESTAMP(), INTERVAL 4 DAY)",
    votingOpens: "DATE_SUB(UTC_TIMESTAMP(), INTERVAL 3 HOUR)",
    votingCloses: "DATE_SUB(UTC_TIMESTAMP(), INTERVAL 2 HOUR)",
    ballots: 2,
    pendingCandidacy: false,
  },
  confirmed: {
    status: "confirmed",
    candidacyOpens: "DATE_SUB(UTC_TIMESTAMP(), INTERVAL 9 DAY)",
    candidacyCloses: "DATE_SUB(UTC_TIMESTAMP(), INTERVAL 4 DAY)",
    votingOpens: "DATE_SUB(UTC_TIMESTAMP(), INTERVAL 3 HOUR)",
    votingCloses: "DATE_SUB(UTC_TIMESTAMP(), INTERVAL 2 HOUR)",
    ballots: 2,
    pendingCandidacy: false,
  },
  cancelled: {
    status: "cancelled",
    candidacyOpens: "NULL",
    candidacyCloses: "NULL",
    votingOpens: "DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 HOUR)",
    votingCloses: `DATE_ADD(UTC_TIMESTAMP(), ${FULL_DAY})`,
    ballots: 0,
    pendingCandidacy: false,
  },
};

/** 與 services/ballots.ts 的 checkValueOf 同一個算式，見 NFR-02。 */
function checkValueOf(
  prev: string | null,
  pollId: string,
  optionIds: string[],
  nonce: string,
): string {
  const parts = [prev ?? "", pollId, [...optionIds].sort().join(","), nonce];
  return createHash("sha256").update(parts.join("|")).digest("hex");
}

/**
 * 给预设插两张真实选票，用替身账户。只给 voting 与 closed 用，
 * 让合计表一打开就有票可看。校验值与 receipt 照 castBallot 的格式生成。
 */
async function seedBallots(
  connection: PoolConnection,
  pollId: string,
  optionIds: number[],
  voters: number,
  maxChoices: number,
): Promise<void> {
  let prev: string | null = null;
  const accounts = [ROLE_SEEDS.general, ROLE_SEEDS.reviewer1];
  for (let index = 0; index < voters && index < accounts.length; index += 1) {
    const accountId = await standInAccount(connection, accounts[index]);
    const chosen = optionIds.slice(index, index + Math.max(1, maxChoices));
    const nonce = randomBytes(16).toString("hex");
    const receipt = randomBytes(8).toString("hex").toUpperCase();
    const check = checkValueOf(prev, pollId, chosen.map(String), nonce);
    const [inserted] = await connection.query<ResultSetHeader>(
      `INSERT INTO ballots
         (election_id, account_id, receipt, submitted_at, prev_check, check_value, nonce)
       VALUES (?, ?, ?, UTC_TIMESTAMP(), ?, ?, ?)`,
      [pollId, accountId, receipt, prev, check, nonce],
    );
    const ballotId = Number(inserted.insertId);
    for (const optionId of chosen) {
      await connection.query("INSERT INTO ballot_choices (ballot_id, option_id) VALUES (?, ?)", [
        ballotId,
        optionId,
      ]);
    }
    prev = check;
  }
}

async function dropCategoryPolls(connection: PoolConnection, category: PollCategory): Promise<void> {
  const [rows] = await connection.query<RowDataPacket[]>(
    "SELECT id FROM elections WHERE category = ?",
    [category],
  );
  for (const row of rows) {
    const pollId = String(row.id);
    await clearPollContents(connection, pollId);
    await connection.query("DELETE FROM elections WHERE id = ?", [pollId]);
  }
}

/** 每一类目前的那一场；同时只有一场，所以按编号倒序取最新一条。 */
export async function listPresets(admin: boolean): Promise<ConsolePresetList> {
  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT e.id, e.category, e.title_zh, e.title_en, e.status,
            e.voting_opens_at, e.voting_closes_at, e.results_published_at, e.results_display,
            (SELECT COUNT(*) FROM poll_options o WHERE o.election_id = e.id) AS option_count,
            (SELECT COUNT(*) FROM ballots b WHERE b.election_id = e.id) AS ballot_count
       FROM elections e
      ORDER BY e.id DESC`,
  );
  const latest = new Map<string, ConsolePresetPoll>();
  for (const row of rows) {
    const category = String(row.category);
    if (latest.has(category)) continue;
    latest.set(category, {
      id: String(row.id),
      titleZh: String(row.title_zh),
      titleEn: String(row.title_en),
      status: row.status as ElectionStatus,
      votingOpensAt: new Date(row.voting_opens_at as Date).toISOString(),
      votingClosesAt: new Date(row.voting_closes_at as Date).toISOString(),
      optionCount: Number(row.option_count ?? 0),
      ballotCount: Number(row.ballot_count ?? 0),
      published: row.results_published_at !== null,
      display: row.results_display === "percent" ? "percent" : "count",
    });
  }
  return {
    admin,
    items: CATEGORY_ORDER.map((category) => ({
      category,
      poll: latest.get(category) ?? null,
    })),
  };
}

const districtRequired: ApiErrorBody = {
  code: "district_required",
  messageZh: "區議會場次要指定一區。",
  messageEn: "Choose a district for the District Council poll.",
};

/** 写信一类场次：先清掉旧场次，再插新场次、选项，需要时插两张票。 */
export async function writePreset(
  adminId: number,
  input: ConsolePresetInput,
): Promise<WriteFailure | ConsolePresetResult> {
  const { category, stage } = input;
  const wantedDistrict = input.districtCode ? districtByCode(input.districtCode) : null;
  if (input.districtCode && !wantedDistrict) {
    return {
      status: 400,
      body: {
        code: "district_not_found",
        messageZh: "找不到這個區。",
        messageEn: "That district does not exist.",
      },
    };
  }
  const district =
    category === "district_council" || category === "legislative_council" ? wantedDistrict : null;
  if (category === "district_council" && !district) return { status: 400, body: districtRequired };

  const spec = specOf(category, district);
  const times = STAGE_TIMES[stage];
  const districtCode = district ? district.code : null;

  const connection = await maintenancePool.getConnection();
  try {
    await connection.beginTransaction();
    await dropCategoryPolls(connection, category);

    const [inserted] = await connection.query<ResultSetHeader>(
      `INSERT INTO elections
         (category, title_zh, title_en, description_zh, description_en, status,
          candidacy_opens_at, candidacy_closes_at, voting_opens_at, voting_closes_at,
          max_choices, must_fill, allow_blank, random_order, page_limit_minutes, district_code)
       VALUES (?, ?, ?, ?, ?, ?,
               ${times.candidacyOpens}, ${times.candidacyCloses},
               ${times.votingOpens}, ${times.votingCloses},
               ?, ?, ?, 0, 15, ?)`,
      [
        category,
        spec.titleZh,
        spec.titleEn,
        spec.descriptionZh,
        spec.descriptionEn,
        times.status,
        spec.maxChoices,
        spec.mustFill,
        spec.allowBlank,
        districtCode,
      ],
    );
    const pollId = String(inserted.insertId);

    const optionIds: number[] = [];
    for (const [index, option] of spec.options.entries()) {
      const [row] = await connection.query<ResultSetHeader>(
        `INSERT INTO poll_options
           (election_id, seq, name_zh, name_en, summary_zh, summary_en)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [pollId, index + 1, option.nameZh, option.nameEn, option.summaryZh, option.summaryEn],
      );
      optionIds.push(Number(row.insertId));
    }

    if (times.pendingCandidacy) {
      const accountId = await standInAccount(connection, ROLE_SEEDS.general);
      await connection.query(
        `INSERT INTO candidacy_applications
           (election_id, account_id, status, manifesto_zh, manifesto_en)
         VALUES (?, ?, 'pending', ?, ?)`,
        [
          pollId,
          accountId,
          "先處理街市衛生，並在晚上加開社區健康站。",
          "Deal with market hygiene first, and open a community health post in the evening.",
        ],
      );
    }

    if (times.ballots > 0) {
      await seedBallots(connection, pollId, optionIds, times.ballots, spec.maxChoices);
    }

    await connection.query(
      `INSERT INTO operation_logs
         (actor_kind, actor_id, action, target_kind, target_id, detail_zh, detail_en)
       VALUES ('admin', ?, 'console_preset', 'election', ?, ?, ?)`,
      [
        adminId,
        pollId,
        `操作台：把${spec.titleZh}寫成「${stage}」階段`,
        `Console: set ${spec.titleEn} to the "${stage}" stage`,
      ],
    );

    await connection.commit();
    return { ok: true, pollId };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
