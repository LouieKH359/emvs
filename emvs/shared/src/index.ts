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
  votedAt?: string | null;
  resultsPublishedAt?: string | null;
};

export type PublicManifesto = {
  id: string;
  pollId: string;
  nameZh: string;
  nameEn: string;
  bodyZh: string;
  bodyEn: string;
};

export type PublicCandidate = {
  id: string;
  nameZh: string;
  nameEn: string;
  summaryZh: string | null;
  summaryEn: string | null;
};

export type PublicPollDetail = PublicPoll & {
  descriptionZh: string;
  descriptionEn: string;
  manifestos: PublicManifesto[];
  candidates: PublicCandidate[];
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

/** FR-29、FR-59、FR-71：一般帳戶上的功能組別，同一時間只有一個。 */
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
  /** 審核級別：1 至 3。其他組別為 null。 */
  level: number | null;
  /** 政府官員組的職位，例如「教育局局長」。其餘組別為 null。 */
  titleZh: string | null;
  titleEn: string | null;
  /** 有效期已過，功能暫停，見 FR-71。 */
  paused: boolean;
};

/** FR-29：審核隊列裡的一類申請。級別要求見 REVIEW_LEVEL。 */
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

/** 通過不必寫理由；退回與拒絕必須選至少一個理由，見 RSN-01 至 RSN-32。 */
export type ReviewOutcome = "approved" | "returned" | "rejected";

/** 隊列裡的一行。列表只寫摘要，完整資料在詳情。 */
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

/** FR-65：處理的人在詳情裡看到的該帳戶資料。不含密碼，也不含任何選票選擇。 */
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
  /** 現時的住址各項，按 FR-63 的分欄，見 FR-65。 */
  address: {
    flat: string | null;
    floor: string | null;
    block: string | null;
    building: string | null;
    estate: string | null;
    street: string | null;
  };
  group: AccountGroup;
  /** 政府官員組與區議員的有效期，見 FR-71。 */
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

/** 處理結果。confirm 為 true 才寫入，見 FR-62。 */
export type ReviewDecision = {
  confirm: true;
  action: ReviewOutcome;
  reasons: string[];
  note?: string;
  /** 通過住址時必須從該區的地方選區中指定一個，見 FR-55。 */
  constituencyCode?: string;
};

/** 選舉與微投票的類別，見 FR-21、FR-23。 */
export type ElectionCategory =
  | "chief_executive"
  | "legislative_council"
  | "district_council"
  | "micro_poll";

/** 七個狀態，見 FR-22。 */
export type ElectionStatus =
  | "draft"
  | "not_started"
  | "voting"
  | "closed"
  | "ended"
  | "confirmed"
  | "cancelled";

/** 管理員配置的項目，見 CFG-01 至 CFG-21。 */
export type ElectionSettings = {
  maxChoices: number;
  mustFill: boolean;
  allowBlank: boolean;
  randomOrder: boolean;
  pageLimitMinutes: number;
  /** 公佈前是否向已投票的帳戶顯示合計；默認關閉，見 FR-25。 */
  showTotalsToVoters: boolean;
  /** 只准已綁定智方便的帳戶投票，見 FR-23、SIM-01。 */
  requireIamBound: boolean;
  /** 只准已完成最近一次選民登記核對的帳戶投票，見 FR-23。 */
  requireRegistrationCheck: boolean;
  /** 參選申請是否必須附上照片，見 CFG-19、FR-61。 */
  requiresPhoto: boolean;
  /** 指定名單，存帳戶編號；空的表示不限。 */
  allowList: string[];
  /** 排除名單，存帳戶編號；與指定名單不可同時包含同一帳戶。 */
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
    /** 確認時賦予的類別，只讀；沒有賦予時為空數組。 */
    assignments: ElectionAssignmentView[];
  };

/** 確認選舉時可賦予的功能組別，不含 general，見 CFG-06。 */
export type ElectionAssignmentRole =
  | "reviewer"
  | "chief_executive"
  | "legislative_council"
  | "government_official"
  | "district_councilor";

/** 確認選舉時的一項賦予，見 CFG-06、FR-59、FR-71。 */
export type ElectionAssignmentInput = {
  accountId: string;
  role: ElectionAssignmentRole;
  level?: 1 | 2 | 3;
  titleZh?: string;
  titleEn?: string;
  districtCode?: string;
  expiresAt: string;
};

/** 結束選舉並賦予類別，見 FR-22、CFG-06；assignments 為空表示只確認結束。 */
export type ElectionConfirmInput = {
  confirm: true;
  assignments: ElectionAssignmentInput[];
};

/** 已確認選舉的類別清單，只讀。 */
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

/** 建立或編輯選舉。confirm 為 true 才寫入，見 FR-62。 */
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

/** 參選申請。每一輪另起一條記錄，見 FR-51。 */
export type CandidacyRound = {
  id: string;
  round: number;
  status: "pending" | "returned" | "rejected" | "approved" | "withdrawn";
  manifestoZh: string;
  manifestoEn: string;
  /** 申請表上填的聯絡電話與電郵，見 FR-50。 */
  contactPhone: string | null;
  contactEmail: string | null;
  /** 已存盤的參選照片尺寸；沒有照片時為空。 */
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
  /** 這一場是否要求參選人附上照片，見 CFG-19、FR-61。 */
  requiresPhoto: boolean;
  /** 現在可以提交就為 true。 */
  canApply: boolean;
  /** 不能提交時的原因代號，見 candidacy.ts。 */
  blockCode: string | null;
  /** 目前可以再次提交的輪次；退回後再交就是這一輪加一。 */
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

/** 社區近況由四類發佈者提交，三級審核通過後才對外，見 FR-40、FR-67。 */
export type UpdateDraft = {
  confirm: true;
  titleZh: string;
  titleEn: string;
  bodyZh: string;
  bodyEn: string;
  /** 區議員固定為所屬區；其餘三類可以不填，表示全港。 */
  districtCode: string | null;
  /** 可以關聯一場自己發佈、已經公佈結果的微投票，見 FR-67。 */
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

/** 發佈者開的微投票；文字通過三級審核後，這一場才由草稿進入未開始，見 FR-40。 */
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

/** 操作枱分區一「當前身分」的組別，比頁頭的組別多一個有效期，見 TL-01、FR-71。 */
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

/** 操作枱分區一讀到的整個會話快照，見 TL-01。 */
export type ConsoleState = {
  signedIn: boolean;
  kind: "none" | "account" | "admin";
  account: ConsoleAccountState | null;
  admin: ConsoleAdminState | null;
  canVote: ConsoleCanVote;
};

/** 操作枱改選民登記核對狀態，見 TL-01。 */
export type ConsoleRegistrationInput = {
  confirm: true;
  status: "confirmed" | "pending" | "new";
};

/** 操作枱改住址審核狀態，見 TL-01、FR-55。 */
export type ConsoleAddressInput = {
  confirm: true;
  status: "pending" | "approved" | "rejected";
};

/** 操作枱可以賦予的組別；一般帳戶與系統管理員不在其中。 */
export type ConsoleRoleKey = Exclude<AccountGroupKey, "general" | "admin">;

/** 操作枱換組別：先刪後插，一個帳戶同時只有一個組別，見 FR-59、FR-71。 */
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

/** 操作枱只解綁智方便，不在這裡綁定，見 FR-47。 */
export type ConsoleBindingInput = {
  confirm: true;
  bound: false;
};

/** 操作枱清掉本帳戶在一場選舉的投票紀錄，見 TL-01。 */
export type ConsoleBallotInput = {
  confirm: true;
  pollId: string;
  clear: true;
};

/** 操作枱五個寫入端點成功時都回這個。 */
export type ConsoleWriteResult = {
  ok: true;
};

/**
 * 操作枱分區三「資料」把一類場次直接寫成某個階段，見 TL-06。
 * candidacy 與 awaiting_confirm 都寫成 status 'not_started'，差別在參選時段與有沒有待審申請。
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

/** 分區三某一類現存的場次摘要；這一類還沒有場次時為 null。 */
export type ConsolePresetPoll = {
  id: string;
  titleZh: string;
  titleEn: string;
  status: ElectionStatus;
  votingOpensAt: string;
  votingClosesAt: string;
  optionCount: number;
  ballotCount: number;
  /** 合計是否已公佈，見 TL-07。 */
  published: boolean;
  /** 對外顯示票數還是百分比；沒有設定時為 count。 */
  display: "count" | "percent";
};

export type ConsolePresetCard = {
  category: PollCategory;
  poll: ConsolePresetPoll | null;
};

/** 分區三的列表；admin 為 false 時前端把寫入按鈕置灰。 */
export type ConsolePresetList = {
  admin: boolean;
  items: ConsolePresetCard[];
};

/** 寫預設：先清掉同一類的舊場次，再插新場次、選項，投票中與已截止另插兩張選票。 */
export type ConsolePresetInput = {
  confirm: true;
  category: PollCategory;
  stage: ConsolePresetStage;
  /** 區議會必填；立法會可選；行政長官與微投票不設區。 */
  districtCode: string | null;
};

export type ConsolePresetResult = {
  ok: true;
  pollId: string;
};

/** 全局重置：所有場次、選票、記錄回到最初，保留系統管理員，見 TL-06。 */
export type ConsoleGlobalResetInput = {
  confirm: true;
};

export type ConsoleGlobalResetResult = {
  ok: true;
  polls: number;
  accounts: number;
};

/** 清空一場：場次本身也刪掉。 */
export type ConsolePollResetInput = {
  confirm: true;
  pollId: string;
};

export type ConsolePollResetResult = {
  ok: true;
  pollId: string;
};

/** 只清一場的票：場次與選項不動。 */
export type ConsoleVotesClearedResult = {
  ok: true;
  pollId: string;
  removed: number;
};

/** 合計表的一行：count 只算已提交的選票。 */
export type PollTotalsOption = {
  optionId: string;
  nameZh: string | null;
  nameEn: string;
  count: number;
};

/** 合計與公佈：published 為 false 時只有管理員看得到，見 TL-07。 */
export type PollTotals = {
  pollId: string;
  published: boolean;
  /** 按這一場的設定顯示票數或百分比；沒有設定時按票數。 */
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

/** 切換合計表的顯示方式：只影響對外顯示，不改票數，見 TL-07。 */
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
