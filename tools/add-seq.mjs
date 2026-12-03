import { readFileSync, writeFileSync } from "node:fs";

const file = "ppt/index.html";
let html = readFileSync(file, "utf8");

const marker = "  document.addEventListener('click'";
const at = html.indexOf(marker);
if (at < 0) throw new Error("marker missing");
if (html.includes("Object.assign(SEQ")) throw new Error("already inserted");

const lanes = (a) => `[${a.map(([zh, en]) => `["${zh}","${en}"]`).join(",")}]`;
const msgs = (a) => `[${a.map(([f, t, zh, en, d]) => `[${f},${t},"${zh}","${en}",${d ? "true" : "false"}]`).join(",")}]`;

const data = {
  "p08-1": [["瀏覽器","Browser"],["接口服務","Express"],["數據庫","MySQL"],["短信與電郵","Codes"]],
};
const table = {
  "p08-1": [[0,1,"提交登記資料","post the registration",0],[1,2,"插入一個帳戶","insert one account",0],[2,1,"帳戶 id","account id",1],[1,3,"發送兩組驗證碼","send two codes",0],[3,0,"驗證通過才建會話","verified, then a session",1]],
  "p08-2": [[0,1,"身份證與密碼","HKID + password",0],[1,2,"查這個號碼的帳戶","look up the account",0],[2,1,"帳戶行與雜湊","account row",1],[1,3,"這台瀏覽器首次要碼","a code on this browser",0],[1,0,"建立會話","session",1]],
  "p08-3": [[0,1,"打開確認頁","open the confirm page",0],[1,0,"名冊八項","eight fields back",1],[0,2,"帶着身份建帳戶","create the account",0],[2,3,"插入帳戶，未有密碼","insert, no password yet",0],[2,0,"跳到補密碼","go to the password step",1]],
  "p08-4": [[0,1,"掃碼","scan",0],[1,2,"這個號碼已註冊","this number is registered",0],[2,0,"問一句：要不要綁定","ask: bind it?",1],[0,2,"只交密碼","password only",0],[2,3,"iam_bound = 1","iam_bound = 1",0]],
  "p08-5": [[0,1,"掃碼","scan",0],[1,2,"確認這個人","confirm the person",0],[2,3,"查是否已綁定","is it bound?",0],[3,2,"綁定標記","bound flag",1],[2,0,"直接進主頁","straight to home",1]],
  "p09-1": [[0,1,"新姓名與證明","new name + proof",0],[1,2,"寫 pending 申請","insert pending",0],[1,0,"舊名 + 等待審核","old name, pending",1],[3,2,"審核人員看到","reviewer sees it",0],[3,2,"通過：寫回姓名","approve: write it back",1]],
  "p09-2": [[0,1,"新住址與證明","new address + proof",0],[1,2,"寫 pending 申請","insert pending",0],[1,0,"仍顯示舊住址","old address stays",1],[3,2,"通過並指定選區","approve with constituency",0],[3,2,"寫回區與六欄","write district and fields",1]],
  "p09-3": [[0,1,"綁定成功","binding done",0],[1,2,"iam_bound = 1","iam_bound = 1",0],[2,1,"已綁定標記","bound flag",1],[1,3,"這一行改成「已綁定」","that row now reads bound",0],[3,0,"不可解除，只可登入","cannot be undone",1]],
  "p10-1": [[0,1,"四段文字與時段","text and windows",0],[1,2,"插入草稿場次","insert a draft poll",0],[1,3,"寫一條操作記錄","write a record",0],[1,0,"回 id，等文字審核","id back, text pending",1],[2,0,"通過後轉為未開始","approved, leaves draft",1]],
  "p10-2": [[0,1,"改一項配置","change one setting",0],[1,2,"更新場次行","update the row",0],[1,3,"寫一條操作記錄","write a record",0],[2,1,"新的設定值","new values",1],[1,0,"頁面按新值顯示","page follows",1]],
  "p10-3": [[0,1,"中英標題與正文","title and body",0],[1,2,"插入草稿公告","insert a draft notice",0],[1,3,"寫一條操作記錄","write a record",0],[1,0,"回草稿狀態","draft back",1],[2,0,"發佈後公開頁可見","published shows",1]],
  "p10-4": [[0,1,"區議員開微投票","councillor opens a poll",0],[1,2,"只限所屬區","district is enforced",0],[1,3,"寫一條操作記錄","write a record",0],[1,0,"等三級審核","waits for level 3",1],[2,0,"通過後開放投票","approved, then voting",1]],
  "p11-1": [[0,1,"點進選票","open the ballot",0],[1,2,"鎖住這場那一行","lock the poll row",0],[2,1,"可投人數與選項","choices and limits",1],[1,0,"一屏列出候選","one screen of choices",1],[0,1,"開始計時","the clock starts",0]],
  "p11-2": [[0,1,"選定若干人","pick the names",0],[1,2,"核對上限與重複","check count and duplicates",0],[2,1,"規則結果","the rule result",1],[1,0,"底部計數更新","counter updates",1],[0,1,"可放棄其餘","the rest may be given up",0]],
  "p11-3": [[0,1,"確認後提交","submit once",0],[1,2,"再核五項","re-check five things",0],[2,1,"校驗值與上一張","check value and prev",1],[1,2,"插入選票與所選","insert ballot and choices",0],[1,0,"回收據與時間","receipt and time",1]],
  "p11-4": [[0,1,"輸入後四位","last four digits",0],[1,2,"比對本人號碼","match the owner",0],[2,1,"這一張選票","that one ballot",1],[1,0,"只回自己的選擇","own choice only",1],[0,1,"錯三次停五分鐘","three misses, five minutes",0]],
};

const lanesOf = {
  p08: [["瀏覽器","Browser"],["接口服務","Express"],["數據庫","MySQL"],["短信與電郵","Codes"]],
  "p08-3": [["瀏覽器","Browser"],["智方便","iAM Smart"],["接口服務","Express"],["數據庫","MySQL"]],
  "p08-4": [["瀏覽器","Browser"],["智方便","iAM Smart"],["接口服務","Express"],["數據庫","MySQL"]],
  "p08-5": [["瀏覽器","Browser"],["智方便","iAM Smart"],["接口服務","Express"],["數據庫","MySQL"]],
  p09: [["瀏覽器","Browser"],["接口服務","Express"],["數據庫","MySQL"],["審核隊列","Review"]],
  "p09-3": [["瀏覽器","Browser"],["接口服務","Express"],["數據庫","MySQL"],["個人資料","Profile"]],
  p10: [["瀏覽器","Browser"],["接口服務","Express"],["數據庫","MySQL"],["操作記錄","Record"]],
  p11: [["瀏覽器","Browser"],["接口服務","Express"],["數據庫","MySQL"],["上一張選票","Last ballot"]],
  "p11-2": [["瀏覽器","Browser"],["接口服務","Express"],["數據庫","MySQL"],["選票頁規則","Ballot rules"]],
  p11x: [],
};

const entries = Object.entries(table).map(([key, rows]) => {
  const lane = lanesOf[key] || lanesOf[key.slice(0, 3)] || lanesOf.p08;
  const m = rows.map(([f, t, zh, en, d]) => `[${f},${t},"${zh}","${en}",${d ? "true" : "false"}]`).join(",");
  const l = lane.map(([zh, en]) => `["${zh}","${en}"]`).join(",");
  return `    "${key}": { lanes: [${l}], msgs: [${m}] }`;
});

const block = `\n  /* 每一段自己的時序圖：鍵名 = 頁號-段號 */\n  Object.assign(SEQ, {\n${entries.join(",\n")}\n  });\n\n`;

html = html.slice(0, at) + block + html.slice(at);
writeFileSync(file, html);
console.log("inserted", Object.keys(table).length, "diagrams");
