export type ApiErrorBody = {
  code: string;
  messageZh: string;
  messageEn: string;
  /** Password sign-in only: failed attempts in a row after this one, counting from 1. */
  attempts?: number;
  /** Password sign-in only: how many more failures suspend the page. 0 while suspended. */
  remaining?: number;
  /** Password sign-in only: suspended until this instant (ISO 8601, UTC). Present only while suspended. */
  lockedUntil?: string;
};

export type HealthResponse = {
  status: "ok";
  database: "ok";
};

export type { ConstituencyCode, DistrictCode } from "./districts.js";
export { CONSTITUENCIES, DISTRICTS, constituencyByCode, constituenciesOfDistrict, districtByCode } from "./districts.js";
export type { ReviewReason } from "./reviewReasons.js";
export { REVIEW_LEVEL, REVIEW_REASONS, reasonByCode, reasonsFor } from "./reviewReasons.js";
export { TEST_HKID, formatHkid, hkidCheckCharacter, isHkidAcceptable, normalizeHkid } from "./hkid.js";

export type ConsoleStatus = {
  connected: boolean;
};

/** The identities the maker console can switch into, see TL-01. */
export type ConsoleRole =
  | "general"
  | "reviewer1"
  | "reviewer2"
  | "reviewer3"
  | "district_councilor"
  | "government_official"
  | "legislative_council"
  | "chief_executive"
  | "admin"
  | "signed_out";

export type PollCategory =
  | "chief_executive"
  | "legislative_council"
  | "district_council"
  | "micro_poll";

export type PollStatus =
  | "not_started"
  | "voting"
  | "closed"
  | "ended"
  | "confirmed"
  | "cancelled";

export type PublicNotice = {
  id: string;
  titleZh: string;
  titleEn: string;
  bodyZh: string;
  bodyEn: string;
  publishedAt: string;
};

export type PublicNoticeDetail = PublicNotice & {
  bodyZh: string;
  bodyEn: string;
};

export type PublicUpdate = {
  id: string;
  titleZh: string;
  titleEn: string;
  bodyZh: string;
  bodyEn: string;
  districtZh: string | null;
  districtEn: string | null;
  publishedAt: string;
};

export type PublicUpdateDetail = PublicUpdate & {
  bodyZh: string;
  bodyEn: string;
  pollId: string | null;
};

export type PublicPoll = {
  id: string;
  category: PollCategory;
  status: PollStatus;
  titleZh: string;
  titleEn: string;
  candidacyOpensAt: string | null;
  candidacyClosesAt: string | null;
  votingOpensAt: string;
  votingClosesAt: string;
};

export type PublicManifesto = {
  id: string;
  pollId: string;
  nameZh: string;
  nameEn: string;
  bodyZh: string;
  bodyEn: string;
};

export type PublicPollDetail = PublicPoll & {
  descriptionZh: string;
  descriptionEn: string;
  manifestos: PublicManifesto[];
  assignments: PublicAssignment[];
};

export type PublicAssignment = {
  nameZh: string;
  nameEn: string;
  role: string;
  titleZh: string | null;
  titleEn: string | null;
  districtZh: string | null;
  districtEn: string | null;
  expiresAt: string | null;
};

export type HomeFeed = {
  notices: PublicNotice[];
  updates: PublicUpdate[];
  polls: PublicPoll[];
  manifestos: PublicManifesto[];
};

/** One choice on a ballot paper. The number is this election's own order, not a code. */
export type BallotOption = {
  id: string;
  number: number;
  nameZh: string | null;
  nameEn: string;
  summaryZh: string;
  summaryEn: string;
};

export type BallotPaper = {
  pollId: string;
  titleZh: string;
  titleEn: string;
  descriptionZh: string;
  descriptionEn: string;
  maxChoices: number;
  mustFill: boolean;
  allowBlank: boolean;
  pageLimitMinutes: number;
  options: BallotOption[];
  /** Set when this account has already cast a ballot in this election. */
  votedAt: string | null;
};

export type BallotReceipt = {
  receipt: string;
  submittedAt: string;
  options: BallotOption[];
};

export type MyChoice = {
  submittedAt: string;
  options: BallotOption[];
};

/** FR-29、FR-59、FR-71：一般账户上的功能组别，同一时间只有一个。 */
export type AccountGroupKey =
  | "general"
  | "reviewer"
  | "chief_executive"
  | "legislative_council"
  | "government_official"
  | "district_councilor"
  | "admin";

export type AccountGroup = {
  key: AccountGroupKey;
  /** 审核级别：1 至 3。其他组别为 null。 */
  level: number | null;
  /** 政府官员组的职位，例如「教育局局長」。其余组别为 null。 */
  titleZh: string | null;
  titleEn: string | null;
  /** 有效期已过，功能暂停，见 FR-71。 */
  paused: boolean;
};

/** FR-29：审核队列里的一类申请。级别要求见 REVIEW_LEVEL。 */
export type AdminRecord = {
  id: string;
  actorKind: "admin" | "account";
  actorId: string;
  actorNameZh: string | null;
  actorNameEn: string | null;
  action: string;
  targetKind: string | null;
  targetId: string | null;
  detailZh: string | null;
  detailEn: string | null;
  createdAt: string;
};

export type CheckChain = {
  pollId: string;
  titleZh: string;
  titleEn: string;
  ballots: number;
  brokenAt: string | null;
  legacy: number;
};

export type AdminCheckReport = {
  checkedAt: string;
  ballots: number;
  broken: number;
  legacy: number;
  chains: CheckChain[];
};
export type ReviewCounts = {
  name: number;
  address: number;
  candidacy: number;
  update: number;
  poll_text: number;
};

export type ReviewKind = "name" | "address" | "candidacy" | "update" | "poll_text";

/** 通过不必写理由；退回与拒绝必须选至少一个理由，见 RSN-01 至 RSN-32。 */
export type ReviewOutcome = "approved" | "returned" | "rejected";

/** 队列里的一行。列表只写摘要，完整资料在详情。 */
export type ReviewItem = {
  kind: ReviewKind;
  id: string;
  accountId: string;
  level: number;
  nameZh: string | null;
  nameEn: string;
  summaryZh: string;
  summaryEn: string;
  submittedAt: string;
};

export type ReviewProof = {
  id: string;
  originalName: string;
  mediaType: string;
  sizeBytes: number;
};

/** FR-65：处理的人在详情里看到的该账户资料。不含密码，也不含任何选票选择。 */
export type ReviewAccount = {
  id: string;
  nameZh: string | null;
  nameEn: string;
  hkid: string;
  sex: "male" | "female";
  birthDate: string;
  phone: string | null;
  email: string | null;
  districtCode: string | null;
  districtZh: string | null;
  districtEn: string | null;
  constituencyCode: string | null;
  /** 现时的住址各项，按 FR-63 的分栏，见 FR-65。 */
  address: {
    flat: string | null;
    floor: string | null;
    block: string | null;
    building: string | null;
    estate: string | null;
    street: string | null;
  };
  group: AccountGroup;
  /** 政府官员组与区议员的有效期，见 FR-71。 */
  expiresAt: string | null;
};

export type ReviewChangeName = {
  kind: "name";
  nameZh: string | null;
  nameEn: string;
  noChineseName: boolean;
};

export type ReviewChangeAddress = {
  kind: "address";
  districtCode: string;
  districtZh: string | null;
  districtEn: string | null;
  flat: string | null;
  floor: string | null;
  block: string | null;
  building: string | null;
  estate: string | null;
  street: string | null;
};

export type ReviewChangeCandidacy = {
  kind: "candidacy";
  pollTitleZh: string;
  pollTitleEn: string;
  manifestoZh: string;
  manifestoEn: string;
  round: number;
};

export type ReviewChangeUpdate = {
  kind: "update";
  titleZh: string;
  titleEn: string;
  bodyZh: string;
  bodyEn: string;
  districtZh: string | null;
  districtEn: string | null;
  linkedPollTitleZh: string | null;
  linkedPollTitleEn: string | null;
};

export type ReviewChangePollText = {
  kind: "poll_text";
  titleZh: string;
  titleEn: string;
  descriptionZh: string;
  descriptionEn: string;
  options: { nameZh: string | null; nameEn: string; summaryZh: string; summaryEn: string }[];
};

export type ReviewDetail = {
  kind: ReviewKind;
  id: string;
  level: number;
  status: "pending" | "approved" | "returned" | "rejected";
  submittedAt: string;
  account: ReviewAccount;
  change: ReviewChangeName | ReviewChangeAddress | ReviewChangeCandidacy | ReviewChangeUpdate | ReviewChangePollText;
  proofs: ReviewProof[];
};

/** 处理结果。confirm 为 true 才写入，见 FR-62。 */
export type ReviewDecision = {
  confirm: true;
  action: ReviewOutcome;
  reasons: string[];
  note?: string;
  /** 通过住址时必须从该区的地方选区中指定一个，见 FR-55。 */
  constituencyCode?: string;
};

/** 选举与微投票的类别，见 FR-21、FR-23。 */
export type ElectionCategory =
  | "chief_executive"
  | "legislative_council"
  | "district_council"
  | "micro_poll";

/** 七个状态，见 FR-22。 */
export type ElectionStatus =
  | "draft"
  | "not_started"
  | "voting"
  | "closed"
  | "ended"
  | "confirmed"
  | "cancelled";

/** 管理员配置的项目，见 CFG-01 至 CFG-21。 */
export type ElectionSettings = {
  maxChoices: number;
  mustFill: boolean;
  allowBlank: boolean;
  randomOrder: boolean;
  pageLimitMinutes: number;
  /** 公布前是否向已投票的账户显示合计；默认关闭，见 FR-25。 */
  showTotalsToVoters: boolean;
  /** 只准已绑定智方便的账户投票，见 FR-23、SIM-01。 */
  requireIamBound: boolean;
  /** 只准已完成最近一次选民登记核对的账户投票，见 FR-23。 */
  requireRegistrationCheck: boolean;
  /** 参选申请是否必须附上照片，见 CFG-19、FR-61。 */
  requiresPhoto: boolean;
  /** 指定名单，存账户编号；空的表示不限。 */
  allowList: string[];
  /** 排除名单，存账户编号；与指定名单不可同时包含同一账户。 */
  excludeList: string[];
};

export type ElectionOptionDraft = {
  id: string | null;
  nameZh: string | null;
  nameEn: string;
  summaryZh: string;
  summaryEn: string;
};

export type AdminElectionSummary = {
  id: string;
  category: ElectionCategory;
  titleZh: string;
  titleEn: string;
  status: ElectionStatus;
  votingOpensAt: string;
  votingClosesAt: string;
  optionCount: number;
  ballotCount: number;
};

export type AdminElectionDetail = AdminElectionSummary &
  ElectionSettings & {
    candidacyCount: number;
    /** 場次限定的區或地方選區；空表示不限。 */
    districtCode: string | null;
    descriptionZh: string;
    descriptionEn: string;
    candidacyOpensAt: string | null;
    candidacyClosesAt: string | null;
    options: ElectionOptionDraft[];
    /** 确认时赋予的类别，只读；没有赋予时为空数组。 */
    assignments: ElectionAssignmentView[];
  };

/** 确认选举时可赋予的功能组别，不含 general，见 CFG-06。 */
export type ElectionAssignmentRole =
  | "reviewer"
  | "chief_executive"
  | "legislative_council"
  | "government_official"
  | "district_councilor";

/** 确认选举时的一项赋予，见 CFG-06、FR-59、FR-71。 */
export type ElectionAssignmentInput = {
  accountId: string;
  role: ElectionAssignmentRole;
  level?: 1 | 2 | 3;
  titleZh?: string;
  titleEn?: string;
  districtCode?: string;
  expiresAt: string;
};

/** 结束选举并赋予类别，见 FR-22、CFG-06；assignments 为空表示只确认结束。 */
export type ElectionConfirmInput = {
  confirm: true;
  assignments: ElectionAssignmentInput[];
};

/** 已确认选举的类别清单，只读。 */
export type ElectionAssignmentView = {
  accountId: string;
  nameZh: string;
  nameEn: string;
  hkid: string;
  role: ElectionAssignmentRole;
  level: 1 | 2 | 3 | null;
  titleZh: string | null;
  titleEn: string | null;
  districtCode: string | null;
  districtZh: string | null;
  districtEn: string | null;
  expiresAt: string;
};

/** 建立或编辑选举。confirm 为 true 才写入，见 FR-62。 */
export type ElectionDraft = ElectionSettings & {
  confirm: true;
  category: ElectionCategory;
  districtCode: string | null;
  titleZh: string;
  titleEn: string;
  descriptionZh: string;
  descriptionEn: string;
  candidacyOpensAt: string | null;
  candidacyClosesAt: string | null;
  votingOpensAt: string;
  votingClosesAt: string;
  options?: ElectionOptionDraft[];
};

export type AdminNoticeSummary = {
  id: string;
  titleZh: string;
  titleEn: string;
  status: "draft" | "published" | "withdrawn";
  publishedAt: string | null;
  createdAt: string;
};

export type AdminNoticeDetail = AdminNoticeSummary & {
  bodyZh: string;
  bodyEn: string;
};

export type NoticeDraft = {
  confirm: true;
  titleZh: string;
  titleEn: string;
  bodyZh: string;
  bodyEn: string;
};

/** 参选申请。每一轮另起一条记录，见 FR-51。 */
export type CandidacyRound = {
  id: string;
  round: number;
  status: "pending" | "returned" | "rejected" | "approved" | "withdrawn";
  manifestoZh: string;
  manifestoEn: string;
  /** 申请表上填的联络电话与电邮，见 FR-50。 */
  contactPhone: string | null;
  contactEmail: string | null;
  /** 已存盘的参选照片尺寸；没有照片时为空。 */
  photoWidth: number | null;
  photoHeight: number | null;
  submittedAt: string;
  decidedAt: string | null;
  reasons: string[];
  note: string | null;
};

export type CandidacyView = {
  pollId: string;
  titleZh: string;
  titleEn: string;
  category: PollCategory;
  opensAt: string | null;
  closesAt: string | null;
  votingStarted: boolean;
  /** 这一场是否要求参选人附上照片，见 CFG-19、FR-61。 */
  requiresPhoto: boolean;
  /** 现在可以提交就为 true。 */
  canApply: boolean;
  /** 不能提交时的原因代号，见 candidacy.ts。 */
  blockCode: string | null;
  /** 目前可以再次提交的轮次；退回后再交就是这一轮加一。 */
  nextRound: number;
  latest: CandidacyRound | null;
  rounds: CandidacyRound[];
};

/** 管理員看的一般帳戶清單，見 FR-54。 */
export type AdminUserSummary = {
  id: string;
  nameZh: string;
  nameEn: string;
  noChineseName: boolean;
  hkid: string;
  districtCode: string | null;
  districtZh: string | null;
  districtEn: string | null;
  group: AccountGroup;
};

export type AdminUserAddress = {
  flat: string | null;
  floor: string | null;
  block: string | null;
  building: string | null;
  estate: string | null;
  street: string | null;
};

/** 打開某一個一般帳戶看到的資料。不包含密碼與任何選票選擇，見 FR-54、FR-65。 */
export type AdminUserDetail = AdminUserSummary & {
  sex: "male" | "female";
  birthDate: string;
  phone: string;
  email: string;
  address: AdminUserAddress;
  addressStatus: "pending" | "approved" | "rejected";
  constituencyCode: string | null;
  constituencyZh: string | null;
  constituencyEn: string | null;
  groupExpiresAt: string | null;
  createdAt: string;
};

export type AdminUserCorrection = {
  confirm: true;
  nameZh: string;
  nameEn: string;
  noChineseName: boolean;
  sex: "male" | "female";
  birthDate: string;
  phone: string;
  email: string;
  address: AdminUserAddress;
  districtCode: string;
  constituencyCode: string;
};

/** 賦予、調級或移除功能組別，見 FR-29、FR-59、FR-71。 */
export type AdminGroupInput = {
  confirm: true;
  role: AccountGroupKey;
  level: 1 | 2 | 3 | null;
  titleZh: string | null;
  titleEn: string | null;
  districtCode: string | null;
  expiresAt: string | null;
};

/** 系統管理員帳戶，見 FR-28、RSK-19。 */
export type AdminAccount = {
  id: string;
  accountName: string;
  createdAt: string;
  lockedUntil: string | null;
};

/** 社区近况由四类发布者提交，三级审核通过后才对外，见 FR-40、FR-67。 */
export type UpdateDraft = {
  confirm: true;
  titleZh: string;
  titleEn: string;
  bodyZh: string;
  bodyEn: string;
  /** 区议员固定为所属区；其余三类可以不填，表示全港。 */
  districtCode: string | null;
  /** 可以关联一场自己发布、已经公布结果的微投票，见 FR-67。 */
  electionId: string | null;
};

export type UpdateView = {
  id: string;
  titleZh: string;
  titleEn: string;
  bodyZh: string;
  bodyEn: string;
  districtZh: string | null;
  districtEn: string | null;
  status: "pending" | "approved" | "returned" | "rejected";
  submittedAt: string;
  publishedAt: string | null;
  reasons: string | null;
  note: string | null;
  linkedPollTitleZh: string | null;
  linkedPollTitleEn: string | null;
};

/** 发布者开的微投票；文字通过三级审核后，这一场才由草稿进入未开始，见 FR-40。 */
export type PublisherPollDraft = {
  confirm: true;
  titleZh: string;
  titleEn: string;
  descriptionZh: string;
  descriptionEn: string;
  votingOpensAt: string;
  votingClosesAt: string;
  districtCode: string | null;
  maxChoices: number;
  mustFill: boolean;
  allowBlank: boolean;
  randomOrder: boolean;
  pageLimitMinutes: number;
  options: ElectionOptionDraft[];
};

export type PublisherPollView = {
  id: string;
  titleZh: string;
  titleEn: string;
  status: ElectionStatus;
  textReview: "none" | "pending" | "approved" | "returned" | "rejected";
  reasons: string | null;
  note: string | null;
  submittedAt: string;
  candidacyOpensAt: string | null;
  candidacyClosesAt: string | null;
  votingOpensAt: string | null;
  votingClosesAt: string | null;
};

/** 操作台分區一「當前身分」的組別，比頁頭的組別多一個有效期，見 TL-01、FR-71。 */
export type ConsoleGroup = AccountGroup & {
  /** 有效期最後一天（YYYY-MM-DD）；沒有設有效期為 null。 */
  expiresAt: string | null;
};

/** 選民登記核對：沒有核對、核對未完成、已核對，見 FR-46、NFR-02。 */
export type ConsoleRegistrationStatus = "none" | "pending" | "confirmed";

/** 最近一次參選申請；沒有申請為 null。 */
export type ConsoleCandidacy = {
  pollId: string;
  pollTitleZh: string;
  status: "pending" | "returned" | "rejected" | "approved" | "withdrawn";
};

/** 分區一列出的一場選舉或微投票，voted 表示本帳戶已投票。 */
export type ConsolePollVote = {
  pollId: string;
  titleZh: string;
  status: ElectionStatus;
  voted: boolean;
};

/** 分區一的一般帳戶快照，見 TL-01。 */
export type ConsoleAccountState = {
  id: string;
  nameZh: string | null;
  nameEn: string;
  hkid: string;
  /** 只露前五位與括號內一位，形如 A1234***(7)。 */
  hkidMasked: string;
  group: ConsoleGroup;
  registration: ConsoleRegistrationStatus;
  addressStatus: "pending" | "approved" | "rejected";
  districtZh: string | null;
  constituencyZh: string | null;
  iamBound: boolean;
  candidacy: ConsoleCandidacy | null;
  votes: ConsolePollVote[];
};

export type ConsoleAdminState = {
  accountName: string;
};

/** 只說明現在正投票的場次；沒有場次時 ok 為 true。 */
export type ConsoleCanVote = {
  ok: boolean;
  reasonZh: string;
  reasonEn: string;
};

/** 操作台分區一讀到的整個會話快照，見 TL-01。 */
export type ConsoleState = {
  signedIn: boolean;
  kind: "none" | "account" | "admin";
  account: ConsoleAccountState | null;
  admin: ConsoleAdminState | null;
  canVote: ConsoleCanVote;
};

/** 操作台改選民登記核對狀態，見 TL-01。 */
export type ConsoleRegistrationInput = {
  confirm: true;
  status: "confirmed" | "pending" | "new";
};

/** 操作台改住址審核狀態，見 TL-01、FR-55。 */
export type ConsoleAddressInput = {
  confirm: true;
  status: "pending" | "approved" | "rejected";
};

/** 操作台可以賦予的組別；一般帳戶與系統管理員不在其中。 */
export type ConsoleRoleKey = Exclude<AccountGroupKey, "general" | "admin">;

/** 操作台換組別：先刪後插，一個帳戶同時只有一個組別，見 FR-59、FR-71。 */
export type ConsoleRoleInput = {
  confirm: true;
  role: ConsoleRoleKey | "none";
  /** 審核人員的級別，1 至 3。 */
  level?: 1 | 2 | 3;
  titleZh?: string;
  titleEn?: string;
  /** 有效期最後一天（YYYY-MM-DD），存為當天 23:59:59；不填表示不設有效期。 */
  expiresAt?: string | null;
};

/** 操作台只解綁智方便，不在這裡綁定，見 FR-47。 */
export type ConsoleBindingInput = {
  confirm: true;
  bound: false;
};

/** 操作台清掉本帳戶在一場選舉的投票紀錄，見 TL-01。 */
export type ConsoleBallotInput = {
  confirm: true;
  pollId: string;
  clear: true;
};

/** 操作台五個寫入端點成功時都回這個。 */
export type ConsoleWriteResult = {
  ok: true;
};

/**
 * 操作台分区三「资料」把一类场次直接写成某个阶段，见 TL-06。
 * candidacy 与 awaiting_confirm 都写成 status 'not_started'，差别在参选时段与有没有待审申请。
 */
export type ConsolePresetStage =
  | "not_started"
  | "candidacy"
  | "awaiting_confirm"
  | "voting"
  | "closed"
  | "ended"
  | "confirmed"
  | "cancelled";

/** 分区三某一类现存的场次摘要；这一类还没有场次时为 null。 */
export type ConsolePresetPoll = {
  id: string;
  titleZh: string;
  titleEn: string;
  status: ElectionStatus;
  votingOpensAt: string;
  votingClosesAt: string;
  optionCount: number;
  ballotCount: number;
  /** 合计是否已公布，见 TL-07。 */
  published: boolean;
  /** 对外显示票数还是百分比；没有设定时为 count。 */
  display: "count" | "percent";
};

export type ConsolePresetCard = {
  category: PollCategory;
  poll: ConsolePresetPoll | null;
};

/** 分区三的列表；admin 为 false 时前端把写入按钮置灰。 */
export type ConsolePresetList = {
  admin: boolean;
  items: ConsolePresetCard[];
};

/** 写预设：先清掉同一类的旧场次，再插新场次、选项，投票中与已截止另插两张选票。 */
export type ConsolePresetInput = {
  confirm: true;
  category: PollCategory;
  stage: ConsolePresetStage;
  /** 区议会必填；立法会可选；行政长官与微投票不设区。 */
  districtCode: string | null;
};

export type ConsolePresetResult = {
  ok: true;
  pollId: string;
};

/** 全局重置：所有场次、选票、记录回到最初，保留系统管理员，见 TL-06。 */
export type ConsoleGlobalResetInput = {
  confirm: true;
};

export type ConsoleGlobalResetResult = {
  ok: true;
  polls: number;
  accounts: number;
};

/** 清空一场：场次本身也删掉。 */
export type ConsolePollResetInput = {
  confirm: true;
  pollId: string;
};

export type ConsolePollResetResult = {
  ok: true;
  pollId: string;
};

/** 只清一场的票：场次与选项不动。 */
export type ConsoleVotesClearedResult = {
  ok: true;
  pollId: string;
  removed: number;
};

/** 合计表的一行：count 只算已提交的选票。 */
export type PollTotalsOption = {
  optionId: string;
  nameZh: string | null;
  nameEn: string;
  count: number;
};

/** 合计与公布：published 为 false 时只有管理员看得到，见 TL-07。 */
export type PollTotals = {
  pollId: string;
  published: boolean;
  /** 按这一场的设定显示票数或百分比；没有设定时按票数。 */
  display: "count" | "percent";
  totalBallots: number;
  options: PollTotalsOption[];
};

export type ConsolePublishInput = {
  confirm: true;
  pollId: string;
  publish: boolean;
};

export type ConsolePublishResult = {
  ok: true;
  pollId: string;
  published: boolean;
  publishedAt: string | null;
};

/** 切换合计表的显示方式：只影响对外显示，不改票数，见 TL-07。 */
export type ConsolePollDisplayInput = {
  confirm: true;
  pollId: string;
  display: "count" | "percent";
};

export type ConsolePollDisplayResult = {
  ok: true;
  pollId: string;
  display: "count" | "percent";
};
