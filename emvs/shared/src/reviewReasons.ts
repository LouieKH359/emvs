import type { ReviewKind, ReviewOutcome } from "./index.js";

/**
 * 審核不通過的理由，見 docs/requirements.md 的「審核不通過的理由」。
 * 通過不寫理由；退回與拒絕都要至少選一個，RSN-09 與 RSN-16 須另寫文字。
 */
export type ReviewReason = {
  code: string;
  /** 只適用於這些類別的申請。 */
  kinds: ReviewKind[];
  result: Exclude<ReviewOutcome, "approved">;
  /** 選到這一條時必須另寫文字。 */
  needsNote: boolean;
  zh: string;
  en: string;
};

export const REVIEW_REASONS: ReviewReason[] = [
  // 參選申請，二級或以上處理。
  { code: "RSN-01", kinds: ["candidacy"], result: "returned", needsNote: false, zh: "政綱的中文或英文不完整，或兩種語言不是同一份政綱", en: "The manifesto is not complete in both languages, or the two languages are not the same manifesto" },
  { code: "RSN-02", kinds: ["candidacy"], result: "returned", needsNote: false, zh: "政綱超過字數上限", en: "The manifesto is over the word limit" },
  { code: "RSN-03", kinds: ["candidacy"], result: "returned", needsNote: false, zh: "照片模糊、不是正面近照，或無法辨認為申請人", en: "The photo is blurred, not a front-facing recent photo, or does not identify the applicant" },
  { code: "RSN-04", kinds: ["candidacy"], result: "returned", needsNote: false, zh: "聯絡電話或聯絡電郵無法使用", en: "The contact phone or email does not work" },
  { code: "RSN-10", kinds: ["candidacy"], result: "rejected", needsNote: false, zh: "按該場投票開始日未滿最低年齡", en: "Below the minimum age on the poll's voting start date" },
  { code: "RSN-11", kinds: ["candidacy"], result: "rejected", needsNote: false, zh: "現有帳戶類別不能申請該場", en: "The account category cannot apply for this poll" },
  { code: "RSN-12", kinds: ["candidacy"], result: "rejected", needsNote: false, zh: "所屬區不在該場可參選的地區之內", en: "The district is outside the areas open to candidacy" },
  { code: "RSN-13", kinds: ["candidacy"], result: "rejected", needsNote: false, zh: "不是香港永久性居民、不是中國公民、持有外國居留權，或未在香港通常居住達該場所需年期", en: "Not a Hong Kong permanent resident, not a Chinese citizen, holds a foreign right of abode, or has not ordinarily resided in Hong Kong for the required period" },
  { code: "RSN-14", kinds: ["candidacy"], result: "rejected", needsNote: false, zh: "屬訂明公職人員或司法人員、是未獲解除的破產人，或仍有未服畢的監禁", en: "A prescribed public or judicial officer, an undischarged bankrupt, or still serving a sentence" },
  { code: "RSN-15", kinds: ["candidacy"], result: "rejected", needsNote: false, zh: "提名日前五年內有監禁超過三個月且不得以罰款代替的定罪，或有賄選、非法行為或危害國家安全的定罪", en: "A conviction within five years before nomination day carrying over three months' imprisonment not replaceable by a fine, or a conviction for corruption, unlawful conduct or endangering national security" },
  { code: "RSN-17", kinds: ["candidacy"], result: "rejected", needsNote: false, zh: "已經連續兩屆獲賦予行政長官，不能再獲提名", en: "Already served two consecutive terms as Chief Executive and cannot be nominated again" },

  // 住址，一級或以上處理。
  { code: "RSN-05", kinds: ["address"], result: "returned", needsNote: false, zh: "所屬區與住址證明上的地區不符，或按證明無法在該區分配地方選區", en: "The district does not match the proof, or no constituency can be assigned in that district from the proof" },
  { code: "RSN-06", kinds: ["address"], result: "returned", needsNote: false, zh: "住址證明缺少、過期，或與所填住址不符", en: "The address proof is missing, expired, or does not match the address given" },
  { code: "RSN-20", kinds: ["address"], result: "rejected", needsNote: false, zh: "證明上的人與本帳戶無法對應為同一人", en: "The person on the proof cannot be matched to this account" },
  { code: "RSN-21", kinds: ["address"], result: "rejected", needsNote: false, zh: "證明顯示的地址不在香港，或不能據此確定 18 區中的一區", en: "The address on the proof is outside Hong Kong, or does not settle which of the 18 districts it is in" },

  // 改名，一級或以上處理。
  { code: "RSN-07", kinds: ["name"], result: "returned", needsNote: false, zh: "改名證明不足，或證明上的姓名與所填不符", en: "The proof of change of name is insufficient, or the name on it does not match" },
  { code: "RSN-18", kinds: ["name", "address"], result: "returned", needsNote: false, zh: "證明檔案不是 PDF、JPEG 或 PNG，超過 5 MB，一次超過 3 個，或 PDF 有打開密碼", en: "A proof file is not PDF, JPEG or PNG, is over 5 MB, more than three were sent, or the PDF has an open password" },
  { code: "RSN-19", kinds: ["name"], result: "returned", needsNote: false, zh: "證明只支持其中一種語言的姓名，或所填的中文姓名和英文姓名不能同時與證明對應", en: "The proof supports only one language of the name, or the Chinese and English names cannot both be matched to it" },
  { code: "RSN-22", kinds: ["name"], result: "rejected", needsNote: false, zh: "證明上的人與本帳戶的身份證號碼無法對應", en: "The person on the proof cannot be matched to this account's identity card number" },

  // 社區近況，三級處理。
  { code: "RSN-23", kinds: ["update"], result: "returned", needsNote: false, zh: "標題或正文的中文和英文不齊全，或兩種語言不是同一件事", en: "The title or body is not complete in both languages, or the two languages are not the same item" },
  { code: "RSN-24", kinds: ["update"], result: "returned", needsNote: false, zh: "區議員寫了所屬區以外的事，或讀者無法看出發生在哪一區", en: "A district councillor wrote about another district, or a reader cannot tell which district it is about" },
  { code: "RSN-25", kinds: ["update"], result: "returned", needsNote: false, zh: "關聯的微投票尚未公佈結果、不是發佈者本人發佈的，或正文沒有說明該結果如何落實", en: "The linked poll has no published result, was not published by the same person, or the body does not say how the result is being carried out" },
  { code: "RSN-26", kinds: ["update"], result: "rejected", needsNote: false, zh: "內容是參選宣傳、商業廣告，或不是在說明近期為社區做的事", en: "The content is electioneering or advertising, or does not describe recent work for the community" },
  { code: "RSN-27", kinds: ["update"], result: "rejected", needsNote: false, zh: "寫出了尚未公佈的合計，或某一帳戶的選擇", en: "It discloses unpublished totals, or any account's choice" },

  // 微投票文字與特別公告，三級處理。
  { code: "RSN-28", kinds: ["poll_text"], result: "returned", needsNote: false, zh: "標題、說明、選項或正文的中文和英文不齊全，或兩種語言不是同一份", en: "The title, description, options or body is not complete in both languages, or the two languages are not the same text" },
  { code: "RSN-29", kinds: ["poll_text"], result: "returned", needsNote: false, zh: "議題選項重複、空白，或少到無法表決", en: "The options repeat, are blank, or are too few to vote on" },
  { code: "RSN-30", kinds: ["poll_text"], result: "returned", needsNote: false, zh: "地區、年齡或性別的條件與正文互相矛盾", en: "The district, age or sex conditions contradict the text" },
  { code: "RSN-31", kinds: ["poll_text"], result: "rejected", needsNote: false, zh: "超出該發佈者可以發佈的範圍，例如區議員寫了其他區", en: "Outside what the publisher may publish, for example a district councillor writing about another district" },
  { code: "RSN-32", kinds: ["poll_text"], result: "rejected", needsNote: false, zh: "把微投票的結果寫成會產生當選，或會自動改變帳戶類別", en: "The text says the poll result elects anyone or changes account categories by itself" },

  // 各類共用的「其他」，必須另寫文字。
  { code: "RSN-09", kinds: ["candidacy", "address", "name", "update", "poll_text"], result: "returned", needsNote: true, zh: "其他，由處理的人填寫", en: "Other, written by the person handling it" },
  { code: "RSN-16", kinds: ["candidacy", "address", "name", "update", "poll_text"], result: "rejected", needsNote: true, zh: "其他，由處理的人填寫", en: "Other, written by the person handling it" },
];

/** 每一個類別要幾級審核人員才能處理，見 FR-29。 */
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
