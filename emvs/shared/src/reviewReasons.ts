import type { ReviewKind, ReviewOutcome } from "./index.js";

/**
 * 审核不通过的理由，见 docs/requirements.md 的「审核不通过的理由」。
 * 通过不写理由；退回与拒绝都要至少选一个，RSN-09 与 RSN-16 须另写文字。
 */
export type ReviewReason = {
  code: string;
  /** 只适用于这些类别的申请。 */
  kinds: ReviewKind[];
  result: Exclude<ReviewOutcome, "approved">;
  /** 选到这一条时必须另写文字。 */
  needsNote: boolean;
  zh: string;
  en: string;
};

export const REVIEW_REASONS: ReviewReason[] = [
  // 参选申请，二级或以上处理。
  { code: "RSN-01", kinds: ["candidacy"], result: "returned", needsNote: false, zh: "政纲的中文或英文不完整，或两种语言不是同一份政纲", en: "The manifesto is not complete in both languages, or the two languages are not the same manifesto" },
  { code: "RSN-02", kinds: ["candidacy"], result: "returned", needsNote: false, zh: "政纲超过字数上限", en: "The manifesto is over the word limit" },
  { code: "RSN-03", kinds: ["candidacy"], result: "returned", needsNote: false, zh: "照片模糊、不是正面近照，或无法辨认为申请人", en: "The photo is blurred, not a front-facing recent photo, or does not identify the applicant" },
  { code: "RSN-04", kinds: ["candidacy"], result: "returned", needsNote: false, zh: "联络电话或联络电邮无法使用", en: "The contact phone or email does not work" },
  { code: "RSN-10", kinds: ["candidacy"], result: "rejected", needsNote: false, zh: "按该场投票开始日未满最低年龄", en: "Below the minimum age on the poll's voting start date" },
  { code: "RSN-11", kinds: ["candidacy"], result: "rejected", needsNote: false, zh: "现有账户类别不能申请该场", en: "The account category cannot apply for this poll" },
  { code: "RSN-12", kinds: ["candidacy"], result: "rejected", needsNote: false, zh: "所属区不在该场可参选的地区之内", en: "The district is outside the areas open to candidacy" },
  { code: "RSN-13", kinds: ["candidacy"], result: "rejected", needsNote: false, zh: "不是香港永久性居民、不是中国公民、持有外国居留权，或未在香港通常居住达该场所需年期", en: "Not a Hong Kong permanent resident, not a Chinese citizen, holds a foreign right of abode, or has not ordinarily resided in Hong Kong for the required period" },
  { code: "RSN-14", kinds: ["candidacy"], result: "rejected", needsNote: false, zh: "属订明公职人员或司法人员、是未获解除的破产人，或仍有未服毕的监禁", en: "A prescribed public or judicial officer, an undischarged bankrupt, or still serving a sentence" },
  { code: "RSN-15", kinds: ["candidacy"], result: "rejected", needsNote: false, zh: "提名日前五年内有监禁超过三个月且不得以罚款代替的定罪，或有贿选、非法行为或危害国家安全的定罪", en: "A conviction within five years before nomination day carrying over three months' imprisonment not replaceable by a fine, or a conviction for corruption, unlawful conduct or endangering national security" },
  { code: "RSN-17", kinds: ["candidacy"], result: "rejected", needsNote: false, zh: "已经连续两届获赋予行政长官，不能再获提名", en: "Already served two consecutive terms as Chief Executive and cannot be nominated again" },

  // 住址，一级或以上处理。
  { code: "RSN-05", kinds: ["address"], result: "returned", needsNote: false, zh: "所属区与住址证明上的地区不符，或按证明无法在该区分配地方选区", en: "The district does not match the proof, or no constituency can be assigned in that district from the proof" },
  { code: "RSN-06", kinds: ["address"], result: "returned", needsNote: false, zh: "住址证明缺少、过期，或与所填住址不符", en: "The address proof is missing, expired, or does not match the address given" },
  { code: "RSN-20", kinds: ["address"], result: "rejected", needsNote: false, zh: "证明上的人与本账户无法对应为同一人", en: "The person on the proof cannot be matched to this account" },
  { code: "RSN-21", kinds: ["address"], result: "rejected", needsNote: false, zh: "证明显示的地址不在香港，或不能据此确定 18 区中的一区", en: "The address on the proof is outside Hong Kong, or does not settle which of the 18 districts it is in" },

  // 改名，一级或以上处理。
  { code: "RSN-07", kinds: ["name"], result: "returned", needsNote: false, zh: "改名证明不足，或证明上的姓名与所填不符", en: "The proof of change of name is insufficient, or the name on it does not match" },
  { code: "RSN-18", kinds: ["name", "address"], result: "returned", needsNote: false, zh: "证明档案不是 PDF、JPEG 或 PNG，超过 5 MB，一次超过 3 个，或 PDF 有打开密码", en: "A proof file is not PDF, JPEG or PNG, is over 5 MB, more than three were sent, or the PDF has an open password" },
  { code: "RSN-19", kinds: ["name"], result: "returned", needsNote: false, zh: "证明只支持其中一种语言的姓名，或所填的中文姓名和英文姓名不能同时与证明对应", en: "The proof supports only one language of the name, or the Chinese and English names cannot both be matched to it" },
  { code: "RSN-22", kinds: ["name"], result: "rejected", needsNote: false, zh: "证明上的人与本账户的身份证号码无法对应", en: "The person on the proof cannot be matched to this account's identity card number" },

  // 社区近况，三级处理。
  { code: "RSN-23", kinds: ["update"], result: "returned", needsNote: false, zh: "标题或正文的中文和英文不齐全，或两种语言不是同一件事", en: "The title or body is not complete in both languages, or the two languages are not the same item" },
  { code: "RSN-24", kinds: ["update"], result: "returned", needsNote: false, zh: "区议员写了所属区以外的事，或读者无法看出发生在哪一区", en: "A district councillor wrote about another district, or a reader cannot tell which district it is about" },
  { code: "RSN-25", kinds: ["update"], result: "returned", needsNote: false, zh: "关联的微投票尚未公布结果、不是发布者本人发布的，或正文没有说明该结果如何落实", en: "The linked poll has no published result, was not published by the same person, or the body does not say how the result is being carried out" },
  { code: "RSN-26", kinds: ["update"], result: "rejected", needsNote: false, zh: "内容是参选宣传、商业广告，或不是在说明近期为社区做的事", en: "The content is electioneering or advertising, or does not describe recent work for the community" },
  { code: "RSN-27", kinds: ["update"], result: "rejected", needsNote: false, zh: "写出了尚未公布的合计，或某一账户的选择", en: "It discloses unpublished totals, or any account's choice" },

  // 微投票文字与特别公告，三级处理。
  { code: "RSN-28", kinds: ["poll_text"], result: "returned", needsNote: false, zh: "标题、说明、选项或正文的中文和英文不齐全，或两种语言不是同一份", en: "The title, description, options or body is not complete in both languages, or the two languages are not the same text" },
  { code: "RSN-29", kinds: ["poll_text"], result: "returned", needsNote: false, zh: "议题选项重复、空白，或少到无法表决", en: "The options repeat, are blank, or are too few to vote on" },
  { code: "RSN-30", kinds: ["poll_text"], result: "returned", needsNote: false, zh: "地区、年龄或性别的条件与正文互相矛盾", en: "The district, age or sex conditions contradict the text" },
  { code: "RSN-31", kinds: ["poll_text"], result: "rejected", needsNote: false, zh: "超出该发布者可以发布的范围，例如区议员写了其他区", en: "Outside what the publisher may publish, for example a district councillor writing about another district" },
  { code: "RSN-32", kinds: ["poll_text"], result: "rejected", needsNote: false, zh: "把微投票的结果写成会产生当选，或会自动改变账户类别", en: "The text says the poll result elects anyone or changes account categories by itself" },

  // 各类共用的「其他」，必须另写文字。
  { code: "RSN-09", kinds: ["candidacy", "address", "name", "update", "poll_text"], result: "returned", needsNote: true, zh: "其他，由处理的人填写", en: "Other, written by the person handling it" },
  { code: "RSN-16", kinds: ["candidacy", "address", "name", "update", "poll_text"], result: "rejected", needsNote: true, zh: "其他，由处理的人填写", en: "Other, written by the person handling it" },
];

/** 每一个类别要几级审核人员才能处理，见 FR-29。 */
export const REVIEW_LEVEL: Record<ReviewKind, number> = {
  name: 1,
  address: 1,
  candidacy: 2,
  update: 3,
  poll_text: 3,
};

export function reasonsFor(kind: ReviewKind, result: Exclude<ReviewOutcome, "approved">) {
  return REVIEW_REASONS.filter((reason) => reason.kinds.includes(kind) && reason.result === result);
}

export function reasonByCode(code: string) {
  return REVIEW_REASONS.find((reason) => reason.code === code) ?? null;
}
