import { readFileSync, writeFileSync } from "node:fs";

const file = "ppt/index.html";
let html = readFileSync(file, "utf8");

const segs = {
  p10: [
    ["開設場次", "Create a poll", "填標題、時段與選項，存成草稿。", "Title, dates and options; saved as a draft."],
    ["更改設定", "Change a setting", "改一項設定，確認後立即生效。", "One setting at a time, effective on confirmation."],
    ["發布公告", "Publish a notice", "寫完即公開，已發布不能再改。", "Public at once; cannot be edited after publishing."],
    ["微投票文字", "Wording review", "文字經審核通過，這一場才開放。", "The poll opens only after its wording is approved."],
  ],
  p11: [
    ["進入選票", "Enter the ballot", "從表決列表點進這一場，先過一次人機驗證。", "Opened from the poll list, after one human check."],
    ["選人", "Choose", "點一行就選中；可選多人時點滿為止。", "One click selects a row; up to the limit."],
    ["確認提交", "Confirm and submit", "彈窗列出已選名字，提交後不能重投。", "A dialog lists the names; no resubmission."],
    ["我的選擇", "My own choice", "輸身份證後四位，只看得到自己那一張。", "Last four digits show only your own ballot."],
  ],
};

for (const [id, rows] of Object.entries(segs)) {
  const marker = `data-segments="${id}"`;
  const at = html.indexOf(marker);
  if (at < 0) continue;
  const listStart = html.indexOf(">", at) + 1;
  const listEnd = html.indexOf("</div>", listStart);
  const inner = rows
    .map(
      ([zh, en, noteZh, noteEn], i) =>
        `\n            <button class="seg${i === 0 ? " is-current" : ""}" data-src="" data-ms="0">
              <b>0${i + 1}</b><span data-zh="${zh}" data-en="${en}">${zh}</span>
              <i data-zh="${noteZh}" data-en="${noteEn}">${noteZh}</i>
            </button>`,
    )
    .join("");
  html = html.slice(0, listStart) + inner + "\n          " + html.slice(listEnd);
}

writeFileSync(file, html);
console.log("segments rewritten");
