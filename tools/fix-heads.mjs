import { readFileSync, writeFileSync } from "node:fs";

const file = "ppt/index.html";
let html = readFileSync(file, "utf8");

const heads = {
  p08: [
    ["一個帳戶，三種進門方式", "One account, three ways in"],
  ],
  p09: [
    ["哪些改動當場生效，", "Which changes apply at once,"],
    ["哪些要等審核", "and which wait for review"],
  ],
  p10: [
    ["管理員配置選舉，", "The office configures elections,"],
    ["公職人員發佈內容", "office holders publish"],
  ],
  p11: [
    ["投票、確認、", "Vote, confirm,"],
    ["再回看自己的選擇", "then read your own choice back"],
  ],
};

for (const [id, lines] of Object.entries(heads)) {
  const start = html.indexOf(`data-slide-id="${id}"`);
  if (start < 0) throw new Error(`missing slide ${id}`);
  const end = html.indexOf("</section>", start);
  let block = html.slice(start, end);

  // 統一文字欄的類名與 10/11 一致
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
