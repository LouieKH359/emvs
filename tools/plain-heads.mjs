import { readFileSync, writeFileSync } from "node:fs";

const file = "ppt/index.html";
let html = readFileSync(file, "utf8");

const heads = {
  p02: ["Why we built it", "为什么要做这套系统"],
  p03: ["Two account systems and who uses them", "两套账户与使用者"],
  p04: ["Functional requirements", "功能需求"],
  p05: ["Non-functional requirements", "质量需求"],
  p06: ["Structure and technology choices", "结构与选型"],
  p07: ["Use cases", "用例总图"],
  p08: ["Accounts and sign-in", "账户与登入"],
  p09: ["Profile and changes", "个人资料与更改"],
  p10: ["Configuration and publishing", "配置与发布"],
  p11: ["Ballot and looking back", "投票与查阅"],
  p12: ["Validation", "验证"],
  p13: ["Evolution", "演化"],
  p14: ["Thank you", "谢谢"],
};

for (const [id, [enText, zhText]] of Object.entries(heads)) {
  const start = html.indexOf(`data-slide-id="${id}"`);
  if (start < 0) continue;
  const end = html.indexOf("</section>", start);
  let block = html.slice(start, end);

  block = block.replace(/<h2 class="([^"]*)"[^>]*>[\s\S]*?<\/h2>/, (m, cls) => {
    if (m.includes("data-zh=")) {
      return `<h2 class="${cls}" data-zh="${zhText}" data-en="${enText}"></h2>`;
    }
    return `<h2 class="${cls}"><span data-zh="${zhText}" data-en="${enText}">${zhText}</span></h2>`;
  });

  html = html.slice(0, start) + block + html.slice(end);
}

writeFileSync(file, html);
console.log("headlines set to plain page names");
