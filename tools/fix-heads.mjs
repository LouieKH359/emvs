import { readFileSync, writeFileSync } from "node:fs";

const file = "ppt/index.html";
let html = readFileSync(file, "utf8");

const heads = {
  p08: [
    ["一个账户，三种进门方式", "One account, three ways in"],
  ],
  p09: [
    ["哪些改动当场生效，", "Which changes apply at once,"],
    ["哪些要等审核", "and which wait for review"],
  ],
  p10: [
    ["管理员配置选举，", "The office configures elections,"],
    ["公职人员发布内容", "office holders publish"],
  ],
  p11: [
    ["投票、确认、", "Vote, confirm,"],
    ["再回看自己的选择", "then read your own choice back"],
  ],
};

for (const [id, lines] of Object.entries(heads)) {
  const start = html.indexOf(`data-slide-id="${id}"`);
  if (start < 0) throw new Error(`missing slide ${id}`);
  const end = html.indexOf("</section>", start);
  let block = html.slice(start, end);

  // 统一文字栏的类名与 10/11 一致
  block = block.replace('class="claim"', 'class="p08-text"');
  block = block.replace(/class="list tight"/g, 'class="list tight p08-list"');

  const spans = lines
    .map(([zh, en], i) => `<span data-zh="${zh}" data-en="${en}">${zh}</span>`)
    .join("<br>");
  block = block.replace(/<h2 class="(?:h-page|p08-h)">[\s\S]*?<\/h2>/, `<h2 class="h-page">${spans}</h2>`);

  html = html.slice(0, start) + block + html.slice(end);
}

writeFileSync(file, html);
console.log("headlines and text columns updated");
