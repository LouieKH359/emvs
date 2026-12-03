import type { RowDataPacket } from "mysql2/promise";
import { env } from "../env.js";
import { pool } from "../db/pool.js";

export type PolicySource = { nameZh: string | null; nameEn: string };
export type PolicySummary = {
  engine: "model" | "local";
  summaryZh: string;
  summaryEn: string;
  sources: PolicySource[];
  generatedAt: string;
};

/** 每個候選人取多少字作為本地摘要；只夠讀個大概，不是評價。 */
const EXCERPT = 90;

/** FR-27：本地摘要只轉述，遇到叫人投給誰的句子就略過。 */
const RECOMMEND = /建議|建议|投給|投给|票投|集中票源|呼籲|呼吁|vote for|recommend|cast your vote|support (?:candidate|number)/i;

function safeExcerpt(text: string, limit: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (!RECOMMEND.test(flat)) return firstSentence(flat, limit);
  const kept = flat
    .split(/(?<=[。！？；.!?])\s*/)
    .filter((sentence) => sentence && !RECOMMEND.test(sentence))
    .join(" ")
    .trim();
  return kept ? firstSentence(kept, limit) : "（政綱含推薦語，已省略）";
}

function firstSentence(text: string, limit: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= limit) return flat;
  const cut = flat.slice(0, limit);
  const stop = Math.max(cut.lastIndexOf("。"), cut.lastIndexOf(". "), cut.lastIndexOf("；"));
  return stop > limit / 2 ? cut.slice(0, stop + 1) : cut + "…";
}

function localSummary(rows: { nameZh: string | null; nameEn: string; bodyZh: string; bodyEn: string }[]): {
  zh: string;
  en: string;
} {
  const zh = rows
    .map((row) => `${row.nameZh ?? row.nameEn}：${safeExcerpt(row.bodyZh, EXCERPT)}`)
    .join("\n");
  const en = rows
    .map((row) => `${row.nameEn}: ${safeExcerpt(row.bodyEn, EXCERPT)}`)
    .join("\n");
  return { zh, en };
}

const SYSTEM_PROMPT = [
  "You restate candidate manifestos that were already approved by the election office.",
  "Rules:",
  "1. Only restate what the manifestos say. Do not add facts.",
  "2. Name the candidate for every point you restate, so the reader can trace it.",
  "3. Do not compare, rank, evaluate, or recommend. Never say who to vote for.",
  "4. Do not mention identity numbers, accounts or ballots.",
  "5. Answer in two labelled blocks: CHINESE and ENGLISH.",
].join("\n");

async function modelSummary(
  title: string,
  rows: { nameZh: string | null; nameEn: string; bodyZh: string; bodyEn: string }[],
): Promise<{ zh: string; en: string } | null> {
  if (!env.policyModelUrl || !env.policyModelKey) return null;
  const body = rows
    .map((row, index) => {
      return [
        `Candidate ${index + 1}: ${row.nameZh ?? ""} / ${row.nameEn}`,
        `Manifesto (Chinese): ${row.bodyZh}`,
        `Manifesto (English): ${row.bodyEn}`,
      ].join("\n");
    })
    .join("\n\n");
  try {
    const response = await fetch(env.policyModelUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.policyModelKey}`,
      },
      body: JSON.stringify({
        model: env.policyModelName,
        temperature: 0.2,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: `Poll: ${title}\n\n${body}` },
        ],
      }),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const text = payload.choices?.[0]?.message?.content ?? "";
    if (!text.trim()) return null;
    const zhStart = text.search(/CHINESE/i);
    const enStart = text.search(/ENGLISH/i);
    if (zhStart < 0 || enStart < 0) return null;
    const zh = text.slice(zhStart + 7, enStart).replace(/[:：\s]+/, "").trim();
    const en = text.slice(enStart + 7).replace(/[:：\s]+/, "").trim();
    if (!zh || !en) return null;
    return { zh, en };
  } catch {
    return null;
  }
}

/**
 * 政策總結：只轉述已經審核通過的政綱，註明是誰寫的，不評價、不建議投誰，見 FR-27。
 * 沒有設定模型時用本地抽取式摘要，結果一樣只含政綱原句。
 */
export async function buildPolicySummary(pollId: string): Promise<PolicySummary | null> {
  const [polls] = await pool.query<RowDataPacket[]>(
    `SELECT id, title_zh, title_en FROM elections WHERE id = ? AND status <> 'draft'`,
    [pollId],
  );
  const poll = polls[0];
  if (!poll) return null;

  const [rows] = await pool.query<RowDataPacket[]>(
    `SELECT m.name_zh, m.name_en, m.body_zh, m.body_en
       FROM manifestos m
      WHERE m.election_id = ? AND m.approved = 1 AND m.withdrawn = 0
      ORDER BY m.id`,
    [pollId],
  );
  if (rows.length === 0) {
    return {
      engine: "local",
      summaryZh: "",
      summaryEn: "",
      sources: [],
      generatedAt: new Date().toISOString(),
    };
  }

  const manifestos = rows.map((row) => ({
    nameZh: (row.name_zh as string | null) ?? null,
    nameEn: String(row.name_en),
    bodyZh: String(row.body_zh),
    bodyEn: String(row.body_en),
  }));

  const byModel = await modelSummary(String(poll.title_zh), manifestos);
  const local = localSummary(manifestos);
  return {
    engine: byModel ? "model" : "local",
    summaryZh: byModel?.zh ?? local.zh,
    summaryEn: byModel?.en ?? local.en,
    sources: manifestos.map((row) => ({ nameZh: row.nameZh, nameEn: row.nameEn })),
    generatedAt: new Date().toISOString(),
  };
}
