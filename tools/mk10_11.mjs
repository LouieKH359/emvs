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
  const shots = `<div class="pending">gif/${id}-….gif · 1120 × 630 · 录影待补</div>`;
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
        <div class="seq-label" data-zh="这一步的时序" data-en="Sequence of this step">这一步的时序</div>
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
  chromeZh: "功能 · 配置与发布",
  chromeEn: "Feature · configure and publish",
  n: "10",
  eyebrowZh: "边界写在哪里",
  eyebrowEn: "Where the boundary is written",
  titleZh: "管理员配置选举，公职人员发布内容。",
  titleEn: "The office configures; office holders publish.",
  bullets: [
    { zh: "七个状态、二十一项配置：谁可投、可选几人、各时段。", en: "Seven states and twenty-one settings per poll: who may vote, how many may be chosen, when each window opens." },
    { zh: "每个风险操作先二次确认，再写进不能改删的记录。", en: "Every risky action is confirmed twice, then written to a record that cannot be edited or deleted." },
    { zh: "公职三款与区议员可发布；区议员只限所属区；每人同时最多两个。", en: "Office holders publish micro-polls, notices and updates; a District Councillor only in the district held." },
  ],
  segs: [
    { src: "gif/10-election.gif", ms: 8000, zh: "开一场", zh2: "填标题、时段、选项，存成草稿。", en2: "Title, windows and options; saved as a draft." },
    { src: "gif/10-config.gif", ms: 8000, zh: "改配置", zh2: "改一项设定，确认后立即生效。", en2: "Change one setting; it applies after confirmation." },
    { src: "gif/10-notice.gif", ms: 7000, zh: "发公告", zh2: "写完即公开，已发布不能改。", en2: "Published at once; a published notice cannot be edited." },
    { src: "gif/10-microvote.gif", ms: 8000, zh: "微投票文字", zh2: "文字通过审核，这一场才进未开始。", en2: "The poll leaves draft only after its wording passes review." },
  ],
  capZh: "微投票的文字要先过审核；通过后这一场才由草稿进入未开始。",
  capEn: "A micro-poll's wording goes to review; once approved, the poll leaves draft.",
  footZh: "谁能改、改了记在哪里，都写在同一次确认里",
  footEn: "Who may change what, and where it is recorded, is settled in the same confirmation",
});

const p11 = slide({
  id: "p11",
  chromeZh: "功能 · 投票与查阅",
  chromeEn: "Feature · ballot and my choice",
  n: "11",
  eyebrowZh: "提交一次，谁都改不了",
  eyebrowEn: "One submission, nobody can change it",
  titleZh: "提交一次，只有本人能再看。",
  titleEn: "Submit once; read it back only as its owner.",
  bullets: [
    { zh: "可选多人时可以放弃其余；提交后不能改。", en: "When more than one may be chosen, the rest can be given up; after submission the ballot cannot change." },
    { zh: "每票一条校验值链到上一张；应用账户没有改删权限。", en: "Each ballot carries a check value chained to the one before; the application account cannot update or delete one." },
    { zh: "管理员只有合计，没有接口能取到某个账户的选择。", en: "The office sees totals, and has no endpoint that returns one account's choice." },
  ],
  segs: [
    { src: "gif/11-enter.gif", ms: 8000, zh: "进入选票", zh2: "从表决列表点进这一场，先过一次人机验证。", en2: "From the list into this poll, through a human check." },
    { src: "gif/11-select.gif", ms: 8000, zh: "选人", zh2: "点一行就选中；可选多人时逐个点。", en2: "One tap selects a row; several taps for several seats." },
    { src: "gif/11-submit.gif", ms: 8000, zh: "确认提交", zh2: "弹窗列出已选名字，提交后不能重投。", en2: "The dialog lists the names; after this there is no second vote." },
    { src: "gif/11-my-choice.gif", ms: 8000, zh: "我的选择", zh2: "输身份证后四位，只看得到自己那一张。", en2: "Last four digits of the HKID; only one's own ballot is shown." },
  ],
  capZh: "收据上写着时间与所选的名字，但没有可以回去改的入口。",
  capEn: "The receipt carries a time and the names chosen — and no way to edit them.",
  footZh: "同一张票，本人看得见，别人看不见",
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
