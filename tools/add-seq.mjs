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
  "p08-1": [["浏览器","Browser"],["接口服务","Express"],["数据库","MySQL"],["短信与电邮","Codes"]],
};
const table = {
  "p08-1": [[0,1,"提交登记资料","post the registration",0],[1,2,"插入一个账户","insert one account",0],[2,1,"账户 id","account id",1],[1,3,"发送两组验证码","send two codes",0],[3,0,"验证通过才建会话","verified, then a session",1]],
  "p08-2": [[0,1,"身份证与密码","HKID + password",0],[1,2,"查这个号码的账户","look up the account",0],[2,1,"账户行与杂凑","account row",1],[1,3,"这台浏览器首次要码","a code on this browser",0],[1,0,"建立会话","session",1]],
  "p08-3": [[0,1,"打开确认页","open the confirm page",0],[1,0,"名册八项","eight fields back",1],[0,2,"带着身份建账户","create the account",0],[2,3,"插入账户，未有密码","insert, no password yet",0],[2,0,"跳到补密码","go to the password step",1]],
  "p08-4": [[0,1,"扫码","scan",0],[1,2,"这个号码已注册","this number is registered",0],[2,0,"问一句：要不要绑定","ask: bind it?",1],[0,2,"只交密码","password only",0],[2,3,"iam_bound = 1","iam_bound = 1",0]],
  "p08-5": [[0,1,"扫码","scan",0],[1,2,"确认这个人","confirm the person",0],[2,3,"查是否已绑定","is it bound?",0],[3,2,"绑定标记","bound flag",1],[2,0,"直接进主页","straight to home",1]],
  "p09-1": [[0,1,"新姓名与证明","new name + proof",0],[1,2,"写 pending 申请","insert pending",0],[1,0,"旧名 + 等待审核","old name, pending",1],[3,2,"审核人员看到","reviewer sees it",0],[3,2,"通过：写回姓名","approve: write it back",1]],
  "p09-2": [[0,1,"新住址与证明","new address + proof",0],[1,2,"写 pending 申请","insert pending",0],[1,0,"仍显示旧住址","old address stays",1],[3,2,"通过并指定选区","approve with constituency",0],[3,2,"写回区与六栏","write district and fields",1]],
  "p09-3": [[0,1,"绑定成功","binding done",0],[1,2,"iam_bound = 1","iam_bound = 1",0],[2,1,"已绑定标记","bound flag",1],[1,3,"这一行改成「已绑定」","that row now reads bound",0],[3,0,"不可解除，只可登入","cannot be undone",1]],
  "p10-1": [[0,1,"四段文字与时段","text and windows",0],[1,2,"插入草稿场次","insert a draft poll",0],[1,3,"写一条操作记录","write a record",0],[1,0,"回 id，等文字审核","id back, text pending",1],[2,0,"通过后转为未开始","approved, leaves draft",1]],
  "p10-2": [[0,1,"改一项配置","change one setting",0],[1,2,"更新场次行","update the row",0],[1,3,"写一条操作记录","write a record",0],[2,1,"新的设定值","new values",1],[1,0,"页面按新值显示","page follows",1]],
  "p10-3": [[0,1,"中英标题与正文","title and body",0],[1,2,"插入草稿公告","insert a draft notice",0],[1,3,"写一条操作记录","write a record",0],[1,0,"回草稿状态","draft back",1],[2,0,"发布后公开页可见","published shows",1]],
  "p10-4": [[0,1,"区议员开微投票","councillor opens a poll",0],[1,2,"只限所属区","district is enforced",0],[1,3,"写一条操作记录","write a record",0],[1,0,"等三级审核","waits for level 3",1],[2,0,"通过后开放投票","approved, then voting",1]],
  "p11-1": [[0,1,"点进选票","open the ballot",0],[1,2,"锁住这场那一行","lock the poll row",0],[2,1,"可投人数与选项","choices and limits",1],[1,0,"一屏列出候选","one screen of choices",1],[0,1,"开始计时","the clock starts",0]],
  "p11-2": [[0,1,"选定若干人","pick the names",0],[1,2,"核对上限与重复","check count and duplicates",0],[2,1,"规则结果","the rule result",1],[1,0,"底部计数更新","counter updates",1],[0,1,"可放弃其余","the rest may be given up",0]],
  "p11-3": [[0,1,"确认后提交","submit once",0],[1,2,"再核五项","re-check five things",0],[2,1,"校验值与上一张","check value and prev",1],[1,2,"插入选票与所选","insert ballot and choices",0],[1,0,"回收据与时间","receipt and time",1]],
  "p11-4": [[0,1,"输入后四位","last four digits",0],[1,2,"比对本人号码","match the owner",0],[2,1,"这一张选票","that one ballot",1],[1,0,"只回自己的选择","own choice only",1],[0,1,"错三次停五分钟","three misses, five minutes",0]],
};

const lanesOf = {
  p08: [["浏览器","Browser"],["接口服务","Express"],["数据库","MySQL"],["短信与电邮","Codes"]],
  "p08-3": [["浏览器","Browser"],["智方便","iAM Smart"],["接口服务","Express"],["数据库","MySQL"]],
  "p08-4": [["浏览器","Browser"],["智方便","iAM Smart"],["接口服务","Express"],["数据库","MySQL"]],
  "p08-5": [["浏览器","Browser"],["智方便","iAM Smart"],["接口服务","Express"],["数据库","MySQL"]],
  p09: [["浏览器","Browser"],["接口服务","Express"],["数据库","MySQL"],["审核队列","Review"]],
  "p09-3": [["浏览器","Browser"],["接口服务","Express"],["数据库","MySQL"],["个人资料","Profile"]],
  p10: [["浏览器","Browser"],["接口服务","Express"],["数据库","MySQL"],["操作记录","Record"]],
  p11: [["浏览器","Browser"],["接口服务","Express"],["数据库","MySQL"],["上一张选票","Last ballot"]],
  "p11-2": [["浏览器","Browser"],["接口服务","Express"],["数据库","MySQL"],["选票页规则","Ballot rules"]],
  p11x: [],
};

const entries = Object.entries(table).map(([key, rows]) => {
  const lane = lanesOf[key] || lanesOf[key.slice(0, 3)] || lanesOf.p08;
  const m = rows.map(([f, t, zh, en, d]) => `[${f},${t},"${zh}","${en}",${d ? "true" : "false"}]`).join(",");
  const l = lane.map(([zh, en]) => `["${zh}","${en}"]`).join(",");
  return `    "${key}": { lanes: [${l}], msgs: [${m}] }`;
});

const block = `\n  /* 每一段自己的时序图：键名 = 页号-段号 */\n  Object.assign(SEQ, {\n${entries.join(",\n")}\n  });\n\n`;

html = html.slice(0, at) + block + html.slice(at);
writeFileSync(file, html);
console.log("inserted", Object.keys(table).length, "diagrams");
