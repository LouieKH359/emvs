/**
 * 錄影前的資料準備。破壞性：會清掉所有場次、選票、公告、審核與操作記錄。
 *
 *   node tools/demo/prepare.mjs
 *
 * 做的事：
 * 1. 用操作台管理員身分登入（不需要密碼）。
 * 2. 全局重置。
 * 3. 刪掉智方便名冊六個身份的舊帳戶，讓錄影時的智方便登記是乾淨的第一次。
 * 4. 建四場預設：行政長官投票中、立法會待確認參選、區議會投票中、微投票已結束。
 * 5. 公布微投票結果。
 * 6. 發一條公告，讓首頁有內容。
 * 7. 印出錄影要用的帳戶編號與場次編號。
 */
import { db, BASE } from "../test/harness.mjs";

const ROSTER = [
  "A123456(7)",
  "B234567(1)",
  "C345678(A)",
  "D456789(8)",
  "E567890(4)",
  "K123456(0)",
];

async function call(path, body, cookie) {
  const response = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();
  let parsed = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = text;
  }
  if (!response.ok) {
    throw new Error(`${path} -> ${response.status} ${text}`);
  }
  return { response, body: parsed };
}

function cookieOf(response) {
  const raw = response.headers.get("set-cookie");
  if (!raw) throw new Error("沒有拿到登入 cookie");
  return raw.split(";")[0];
}

async function main() {
  console.log("1/6 取得管理員工作階段…");
  const login = await call("/api/v1/console/sessions", {
    role: "admin",
    confirm: true,
  });
  const cookie = cookieOf(login.response);

  console.log("2/6 全局重置（清空所有場次、選票、記錄）…");
  await call("/api/v1/console/reset/global", { confirm: true }, cookie);

  console.log("3/6 清掉智方便名冊的舊帳戶…");
  const [rosterRows] = await db.query(
    "SELECT id, hkid FROM accounts WHERE hkid IN (?)",
    [ROSTER],
  );
  const ids = rosterRows.map((row) => row.id);
  if (ids.length > 0) {
    await db.query("DELETE FROM account_roles WHERE account_id IN (?)", [ids]);
    await db.query("DELETE FROM browser_trusts WHERE account_id IN (?)", [ids]);
    await db.query("DELETE FROM accounts WHERE id IN (?)", [ids]);
  }
  console.log(`    刪掉 ${ids.length} 個舊帳戶；智方便名冊回歸未登記。`);

  console.log("4/6 建四場預設…");
  const stages = [
    ["chief_executive", "voting", null],
    ["legislative_council", "awaiting_confirm", "WC"],
    ["district_council", "voting", "WC"],
    ["micro_poll", "ended", "WC"],
  ];
  const created = [];
  for (const [category, stage, districtCode] of stages) {
    const result = await call(
      "/api/v1/console/presets",
      { confirm: true, category, stage, districtCode },
      cookie,
    );
    created.push({ category, stage, pollId: result.body.pollId });
    console.log(`    ${category} / ${stage} -> ${result.body.pollId}`);
  }

  console.log("5/6 公布微投票結果…");
  const micro = created.find((item) => item.category === "micro_poll");
  await call(
    "/api/v1/console/publish-results",
    { confirm: true, pollId: micro.pollId, publish: true },
    cookie,
  );

  console.log("6/6 發一條公告…");
  const notice = await call(
    "/api/v1/admin/notices",
    {
      confirm: true,
      titleZh: "2026 年選舉安排",
      titleEn: "2026 Election Arrangements",
      bodyZh:
        "行政長官選舉、立法會換屆選舉與區議會選舉的投票安排已公布，請參閱各場次說明。",
      bodyEn:
        "Voting arrangements for the Chief Executive Election, the Legislative Council General Election and the District Council Election are now available.",
    },
    cookie,
  );
  await call(
    `/api/v1/admin/notices/${notice.body.id}/status`,
    { confirm: true, status: "published" },
    cookie,
  );

  const [chiefs] = await db.query(
    "SELECT id, name_zh FROM accounts WHERE hkid LIKE 'R100008%' LIMIT 1",
  );
  console.log("");
  console.log("=== 錄影用資料 ===");
  console.log("公告：2026 年選舉安排（已發布）");
  for (const item of created) {
    console.log(`${item.category} (${item.stage})：${item.pollId}`);
  }
  console.log("");
  console.log(
    `行政長官替身帳戶編號：${chiefs[0]?.id ?? "找不到"}（S8 賦予類別時填這個）`,
  );
  console.log("註冊用號碼：Z440797(1) / 54881234 / demo.one@example.test");
  console.log("一般帳戶：R100001(1) / Console1!pass（陳一心，後四位 0001）");
  console.log("");
  console.log("準備完成。錄影前不要再用操作台建其他場次。");
  process.exit(0);
}

main().catch((error) => {
  console.error("準備失敗：", error.message);
  process.exit(1);
});
