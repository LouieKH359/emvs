// FR-46 驗收：智方便帶入電話、電郵、地址與所屬區；同一身份再確認；未綁定先問本人。
//
// 這支腳本只打本機已啟動的介面（預設 http://127.0.0.1:5173/api/v1），
// 不碰資料庫、不含任何資料庫密碼。執行：
//   node tools/test/verify-fr46.mjs
//
// 注意：服務端是 `tsx src/index.ts`，沒有 watch。改完程式碼若未重啟接口，
// 這裡會打到舊邏輯，結果屬預期，不代表驗收失敗。
//
// 測試號 A123456(7)（chan）依 SIM-03 每次確認都建立新帳戶，所以「同一身份
// 第二次 needsProfile:false」改用另一個身份驗證；chan 的第二次只作參考輸出。

const BASE = process.env.EMVS_API_BASE ?? "http://127.0.0.1:5173/api/v1";
const PAGE_ORIGIN = process.env.EMVS_PAGE_ORIGIN ?? "http://127.0.0.1:5173";
const PASSWORD = "Password1!";

const PEOPLE = {
  chan: {
    phone: "61234567",
    email: "chan.taiman@example.test",
    districtCode: "WC",
    flat: "5A",
    floor: "12",
    block: "A",
    building: "示例大廈",
    estate: "",
    street: "示例街 1 號",
  },
  lee: {
    phone: "62345678",
    email: "lee.siu.ling@example.test",
    districtCode: "CW",
    flat: "8B",
    floor: "3",
    block: "B",
    building: "示例大廈",
    estate: "",
    street: "示例街 2 號",
  },
  cheung: {
    phone: "63456789",
    email: "cheung.chun.kit@example.test",
    districtCode: "KT",
    flat: "12",
    floor: "20",
    block: "C",
    building: "示例大廈",
    estate: "",
    street: "示例街 3 號",
  },
  smith: {
    phone: "64567890",
    email: "john.smith@example.test",
    districtCode: "YTM",
    flat: "3",
    floor: "8",
    block: "D",
    building: "示例大廈",
    estate: "",
    street: "示例街 4 號",
  },
  wong: {
    phone: "65678901",
    email: "wong.siu.tung@example.test",
    districtCode: "ST",
    flat: "7",
    floor: "15",
    block: "E",
    building: "示例大廈",
    estate: "",
    street: "示例街 5 號",
  },
  lam: {
    phone: "66789012",
    email: "lam.ho.yee@example.test",
    districtCode: "IS",
    flat: "2",
    floor: "1",
    block: "F",
    building: "示例大廈",
    estate: "",
    street: "示例街 6 號",
  },
};

// 同一個非測試號只能有一個帳戶：先找一個從未確認過的身份，讓「第二次確認」有東西可驗。
// 只有確認結果仍說 needsProfile 時才寫資料（補密碼與名冊值），已完整的帳戶不會被改動。
const REPEAT_CANDIDATES = ["lam", "wong", "smith", "cheung", "lee"];

const results = [];

function check(name, condition, detail = "") {
  results.push({ name, ok: Boolean(condition) });
  const mark = condition ? "PASS" : "FAIL";
  console.log(`${mark}  ${name}${detail ? ` — ${detail}` : ""}`);
}

function info(message) {
  console.log(`INFO  ${message}`);
}

class Session {
  constructor() {
    this.cookies = new Map();
  }

  store(response) {
    const lines = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
    for (const line of lines) {
      const pair = line.split(";")[0];
      const index = pair.indexOf("=");
      if (index > 0) this.cookies.set(pair.slice(0, index).trim(), pair.slice(index + 1).trim());
    }
  }

  async call(path, options = {}) {
    const headers = {};
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    const cookie = [...this.cookies].map(([key, value]) => `${key}=${value}`).join("; ");
    if (cookie) headers.Cookie = cookie;
    const response = await fetch(`${BASE}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      redirect: "manual",
    });
    this.store(response);
    const text = await response.text();
    let body = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = { raw: text };
    }
    return { status: response.status, body };
  }
}

async function signInAs(session, choice) {
  const challenge = await session.call("/iam-smart/challenges", {
    method: "POST",
    body: { pageOrigin: PAGE_ORIGIN, returnPath: "/sign-in" },
  });
  if (challenge.status !== 200 || !challenge.body?.token) {
    throw new Error(`建立 challenge 失敗（${challenge.status}）：${JSON.stringify(challenge.body)}`);
  }
  const token = challenge.body.token;
  const scan = await session.call("/iam-smart/scans", { method: "POST", body: { token } });
  if (scan.status !== 200) {
    throw new Error(`掃描 challenge 失敗（${scan.status}）：${JSON.stringify(scan.body)}`);
  }
  const confirm = await session.call("/iam-smart/confirmations", { method: "POST", body: { token, choice } });
  return { token, confirm };
}

function profileBody(roster) {
  return {
    phone: roster.phone,
    email: roster.email,
    phonePass: "",
    emailPass: "",
    districtCode: roster.districtCode,
    flat: roster.flat,
    floor: roster.floor,
    block: roster.block,
    building: roster.building,
    estate: roster.estate,
    street: roster.street,
    password: PASSWORD,
    passwordConfirm: PASSWORD,
  };
}

async function main() {
  console.log(`目標：${BASE}（頁面來源 ${PAGE_ORIGIN}）`);
  console.log("若接口未重啟，以下是舊邏輯的結果，屬預期。\n");

  // A. 測試號首次確認：名冊建戶，需要補密碼。
  const chan = new Session();
  const first = await signInAs(chan, "chan");
  const firstBody = first.confirm.body ?? {};
  check(
    "A1 首次確認回 signed_in",
    first.confirm.status === 200 && firstBody.status === "signed_in",
    `HTTP ${first.confirm.status} status=${firstBody.status}`,
  );
  check("A2 首次 needsProfile 為 true", firstBody.needsProfile === true, `needsProfile=${firstBody.needsProfile}`);

  // B. 名冊帶入的聯絡資料與地址。
  const profile = await chan.call("/profile");
  const person = profile.body ?? {};
  const address = person.address ?? {};
  check("B1 GET /profile 回 200", profile.status === 200, `HTTP ${profile.status}`);
  check("B2 電話為名冊值", person.phone === PEOPLE.chan.phone, `phone=${person.phone}`);
  check("B3 電郵為名冊值", person.email === PEOPLE.chan.email, `email=${person.email}`);
  check("B4 所屬區為名冊值（WC）", address.districtCode === PEOPLE.chan.districtCode, `district=${address.districtCode}`);
  check("B5 大廈為名冊值", address.building === PEOPLE.chan.building, `building=${address.building}`);
  check("B6 門牌及街道為名冊值", address.street === PEOPLE.chan.street, `street=${address.street}`);
  check("B7 室／樓／座為名冊值", address.flat === PEOPLE.chan.flat && address.floor === PEOPLE.chan.floor && address.block === PEOPLE.chan.block, `flat=${address.flat} floor=${address.floor} block=${address.block}`);
  check("B8 住址已標為已核實", address.status === "approved", `status=${address.status}`);

  // C. 名冊值未改動、沒有驗證碼，也可以只設密碼存檔。
  const saved = await chan.call("/iam-smart/profile", { method: "POST", body: profileBody(PEOPLE.chan) });
  check("C1 原電話電郵 + 空驗證碼 + 合法密碼回 saved:true", saved.status === 200 && saved.body?.saved === true, `HTTP ${saved.status} body=${JSON.stringify(saved.body)}`);

  // C2：改過電話但仍未驗證，必須被擋下（名冊值免驗證不等於任何改動都免驗證）。
  const changed = await chan.call("/iam-smart/profile", {
    method: "POST",
    body: { ...profileBody(PEOPLE.chan), phone: "61234568" },
  });
  check(
    "C2 改動電話但沒有驗證碼時被拒",
    changed.status === 400 && changed.body?.code === "verification_required",
    `HTTP ${changed.status} code=${changed.body?.code}`,
  );

  // D. 同一身份第二次確認：已在名冊上而且有密碼，不再要求補資料。
  let repeated = null;
  let bindOffer = null;
  for (const id of REPEAT_CANDIDATES) {
    const session = new Session();
    const attempt = await signInAs(session, id);
    const body = attempt.confirm.body ?? {};
    if (body.status === "bind_offer") {
      bindOffer ??= { id, token: attempt.token, status: attempt.confirm.status, body };
      info(`身份 ${id} 已註冊但未綁定，接口回 bind_offer（稍後檢查回應格式）。`);
      continue;
    }
    if (body.status !== "signed_in") {
      info(`身份 ${id} 確認回 ${body.status ?? attempt.confirm.status}，改用下一個身份。`);
      continue;
    }
    if (body.needsProfile) {
      const filled = await session.call("/iam-smart/profile", { method: "POST", body: profileBody(PEOPLE[id]) });
      if (filled.status !== 200) {
        info(`身份 ${id} 補資料失敗（${filled.status}），改用下一個身份。`);
        continue;
      }
    }
    const again = await signInAs(session, id);
    repeated = { id, status: again.confirm.status, body: again.confirm.body ?? {} };
    break;
  }

  if (repeated) {
    check(
      `D1 同一身份（${repeated.id}）再確認回 signed_in`,
      repeated.status === 200 && repeated.body.status === "signed_in",
      `HTTP ${repeated.status} status=${repeated.body.status}`,
    );
    check("D2 同一身份再確認 needsProfile 為 false", repeated.body.needsProfile === false, `needsProfile=${repeated.body.needsProfile}`);
  } else {
    check("D1 同一身份再確認回 signed_in", false, "找不到可重複確認的身份（全部都在未綁定狀態）");
    check("D2 同一身份再確認 needsProfile 為 false", false, "同上");
  }

  if (bindOffer) {
    check(
      "E1 未綁定回 200 + bind_offer + 原 token",
      bindOffer.status === 200 && bindOffer.body.status === "bind_offer" && bindOffer.body.token === bindOffer.token,
      `HTTP ${bindOffer.status} body=${JSON.stringify(bindOffer.body)}`,
    );
    const preview = await new Session().call(`/iam-smart/bindings/${encodeURIComponent(bindOffer.token)}`);
    check("E2 綁定預覽可讀（GET /iam-smart/bindings/:token）", preview.status === 200, `HTTP ${preview.status}`);
  } else {
    info("這次沒有遇到未綁定的身份，E1／E2 略過。");
  }

  // F. 測試號再確認：SIM-03 允許再建一個帳戶，所以仍會要求補資料。只作參考。
  const chanAgain = await signInAs(new Session(), "chan");
  const chanAgainBody = chanAgain.confirm.body ?? {};
  check(
    "F1 測試號再確認回 signed_in（SIM-03 再建一個測試帳戶）",
    chanAgain.confirm.status === 200 && chanAgainBody.status === "signed_in",
    `HTTP ${chanAgain.confirm.status} status=${chanAgainBody.status}`,
  );
  info(
    `chan 第二次 needsProfile=${chanAgainBody.needsProfile}；測試號依 SIM-03 每次建立新帳戶，因此仍為 true，不代表名冊沒有寫入。`,
  );

  const failed = results.filter((item) => !item.ok);
  console.log(`\n合計 ${results.length} 項，${results.length - failed.length} 項通過，${failed.length} 項未通過。`);
  if (failed.length > 0) {
    console.log("未通過：");
    for (const item of failed) console.log(` - ${item.name}`);
    console.log("若接口未重啟（tsx 沒有 watch），請先重啟接口再跑一次。");
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(`執行失敗：${error.message}`);
  console.error(`請確認 ${BASE} 已經啟動，而且接口已用新程式碼重啟。`);
  process.exitCode = 1;
});
