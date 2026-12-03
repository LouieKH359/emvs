import { readFileSync, writeFileSync } from "node:fs";

const file = "ppt/index.html";
let html = readFileSync(file, "utf8");

function segBlock(page, items) {
  return items
    .map(
      (it, i) => `        <button class="seg${i === 0 ? " is-current" : ""}" data-src="${it.src}" data-ms="${it.ms}">
          <b>${String(i + 1).padStart(2, "0")}</b><span>${it.zh}</span><i data-zh="${it.zh2}" data-en="${it.en2}">${it.zh2}</i>
        </button>`
    )
    .join("\n");
}

function slide({ id, chromeZh, chromeEn, n, eyebrowZh, eyebrowEn, titleZh, titleEn, bullets, segs, capZh, capEn, footZh, footEn }) {
  const list = bullets
    .map((b) => `          <li data-zh="${b.zh}" data-en="${b.en}">${b.zh}</li>`)
    .join("\n");
  const shots = `<div class="pending">gif/${id}-….gif · 1120 × 630 · 錄影待補</div>`;
  return `<section class="slide light" data-slide-id="${id}">
  <div class="chrome"><div data-zh="${chromeZh}" data-en="${chromeEn}">${chromeZh}</div><div>${n} / 14</div></div>
  <div class="frame">
    <div class="doc p08">
      <div class="p08-text">
        <div class="eyebrow" data-zh="${eyebrowZh}" data-en="${eyebrowEn}">${eyebrowZh}</div>
        <h2 class="h-page"><span data-zh="${titleZh}" data-en="${titleEn}">${titleZh}</span></h2>
        <ul class="list tight p08-list">
${list}
        </ul>
      </div>
      <div class="p08-screen">
        <div class="screen">
          <div class="chrome-dots"><i></i><i></i><i></i></div>
${shots}
        </div>
      </div>
      <div class="p08-seq">
        <div class="seq-label" data-zh="這一步的時序" data-en="Sequence of this step">這一步的時序</div>
        <div class="seq-block" data-seq="${id}-1"></div>
      </div>
      <div class="p08-segs" data-segments="${id}">
        <div class="segments">
${segBlock(id, segs)}
        </div>
      </div>
    </div>
  </div>
  <div class="foot"><div data-zh="${footZh}" data-en="${footEn}">${footZh}</div><div>— · —</div></div>
</section>`;
}

const p10 = slide({
  id: "p10",
  chromeZh: "功能 · 配置與發佈",
  chromeEn: "Feature · configure and publish",
  n: "10",
  eyebrowZh: "邊界寫在哪裡",
  eyebrowEn: "Where the boundary is written",
  titleZh: "管理員配置選舉，公職人員發佈內容。",
  titleEn: "The office configures; office holders publish.",
  bullets: [
    { zh: "七個狀態、二十一項配置：誰可投、可選幾人、各時段。", en: "Seven states and twenty-one settings per poll: who may vote, how many may be chosen, when each window opens." },
    { zh: "每個風險操作先二次確認，再寫進不能改刪的記錄。", en: "Every risky action is confirmed twice, then written to a record that cannot be edited or deleted." },
    { zh: "公職三款與區議員可發佈；區議員只限所屬區；每人同時最多兩個。", en: "Office holders publish micro-polls, notices and updates; a District Councillor only in the district held." },
  ],
  segs: [
    { src: "gif/10-election.gif", ms: 8000, zh: "開一場", zh2: "填標題、時段、選項，存成草稿。", en2: "Title, windows and options; saved as a draft." },
    { src: "gif/10-config.gif", ms: 8000, zh: "改配置", zh2: "改一項設定，確認後立即生效。", en2: "Change one setting; it applies after confirmation." },
    { src: "gif/10-notice.gif", ms: 7000, zh: "發公告", zh2: "寫完即公開，已發佈不能改。", en2: "Published at once; a published notice cannot be edited." },
    { src: "gif/10-microvote.gif", ms: 8000, zh: "微投票文字", zh2: "文字通過審核，這一場才進未開始。", en2: "The poll leaves draft only after its wording passes review." },
  ],
  capZh: "微投票的文字要先過審核；通過後這一場才由草稿進入未開始。",
  capEn: "A micro-poll's wording goes to review; once approved, the poll leaves draft.",
  footZh: "誰能改、改了記在哪裡，都寫在同一次確認裡",
  footEn: "Who may change what, and where it is recorded, is settled in the same confirmation",
});

const p11 = slide({
  id: "p11",
  chromeZh: "功能 · 投票與查閲",
  chromeEn: "Feature · ballot and my choice",
  n: "11",
  eyebrowZh: "提交一次，誰都改不了",
  eyebrowEn: "One submission, nobody can change it",
  titleZh: "提交一次，只有本人能再看。",
  titleEn: "Submit once; read it back only as its owner.",
  bullets: [
    { zh: "可選多人時可以放棄其餘；提交後不能改。", en: "When more than one may be chosen, the rest can be given up; after submission the ballot cannot change." },
    { zh: "每票一條校驗值鏈到上一張；應用帳戶沒有改刪權限。", en: "Each ballot carries a check value chained to the one before; the application account cannot update or delete one." },
    { zh: "管理員只有合計，沒有接口能取到某個帳戶的選擇。", en: "The office sees totals, and has no endpoint that returns one account's choice." },
  ],
  segs: [
    { src: "gif/11-enter.gif", ms: 8000, zh: "進入選票", zh2: "從表決列表點進這一場，先過一次人機驗證。", en2: "From the list into this poll, through a human check." },
    { src: "gif/11-select.gif", ms: 8000, zh: "選人", zh2: "點一行就選中；可選多人時逐個點。", en2: "One tap selects a row; several taps for several seats." },
    { src: "gif/11-submit.gif", ms: 8000, zh: "確認提交", zh2: "彈窗列出已選名字，提交後不能重投。", en2: "The dialog lists the names; after this there is no second vote." },
    { src: "gif/11-my-choice.gif", ms: 8000, zh: "我的選擇", zh2: "輸身份證後四位，只看得到自己那一張。", en2: "Last four digits of the HKID; only one's own ballot is shown." },
  ],
  capZh: "收據上寫着時間與所選的名字，但沒有可以回去改的入口。",
  capEn: "The receipt carries a time and the names chosen — and no way to edit them.",
  footZh: "同一張票，本人看得見，別人看不見",
  footEn: "One ballot: visible to its owner, to nobody else",
});

const p10Start = html.indexOf('<section class="slide light" data-slide-id="p10">');
const p10End = html.indexOf("</section>", p10Start) + "</section>".length;
const p11Start = html.indexOf('<section class="slide light" data-slide-id="p11">');
const p11End = html.indexOf("</section>", p11Start) + "</section>".length;
if (p10Start < 0 || p11Start < 0) throw new Error("markers not found");

html = html.slice(0, p10Start) + p10 + html.slice(p10End, p11Start) + p11 + html.slice(p11End);
writeFileSync(file, html);
console.log("rewrote p10 and p11");
