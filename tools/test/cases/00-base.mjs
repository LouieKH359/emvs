/**
 * 底座自檢：健康檢查、註冊、投票一條鏈。
 */
import {
  approveAddress,
  asAdmin,
  castBallot,
  createAccount,
  createPoll,
  humanTicket,
  iso,
  makeHkid,
  openPoll,
  totals,
} from "../harness.mjs";

export const cases = [
  {
    id: "X01",
    group: "self",
    title: "接口與首頁可用",
    async run(t) {
      const health = await t.s.api("GET", "/api/v1/health", undefined, 200);
      t.check("health 回報數據庫正常", health.body.status === "ok" && health.body.database === "ok", JSON.stringify(health.body));
      await t.s.goto("/");
      const text = await t.s.bodyText();
      t.check("首頁有系統名", text.includes("電子選舉管理與投票系統"));
    },
  },
  {
    id: "X02",
    group: "self",
    title: "建立帳戶、取票、投票、合計",
    async run(t) {
      const admin = await t.extraSession();
      await asAdmin(admin);
      const pollId = await createPoll(admin, {
        category: "district_council",
        titleZh: `底座自檢場次 ${Date.now()}`,
        titleEn: `Harness self check ${Date.now()}`,
        votingOpensAt: iso(-5),
        votingClosesAt: iso(90),
      });
      t.info(`場次 ${pollId}`);
      await openPoll(admin, pollId);

      const hkid = makeHkid("Z", String(600000 + Math.floor(Math.random() * 99999)));
      const account = await createAccount(t.browser, { hkid, nameZh: "底座選民", nameEn: "Harness Voter" });
      t.track(account.session);
      await approveAddress(account.accountId);
      t.check("註冊後已登入", account.accountId.length > 0, account.accountId);

      const voter = account.session;
      const paper = await voter.api("GET", `/api/v1/polls/${pollId}/ballot`, undefined, 200);
      const options = paper.body.options ?? paper.body.choices ?? [];
      t.check("選票有兩個選項", options.length >= 2, JSON.stringify(paper.body).slice(0, 300));
      const optionIds = options.slice(0, 1).map((option) => String(option.id));

      const ticket = await humanTicket(voter, pollId);
      const cast = await castBallot(voter, pollId, optionIds, ticket);
      t.check("投票成功", cast.status === 200 || cast.status === 201, `${cast.status} ${JSON.stringify(cast.body)}`);

      const count = await totals(admin, pollId);
      t.check("合計看到一張票", Number(count.body.totalBallots ?? count.body.total ?? -1) === 1, JSON.stringify(count.body));

      const after = await voter.api("GET", `/api/v1/polls/${pollId}/ballot`, undefined, 200);
      t.check("選票頁回報已投", Boolean(after.body.votedAt), JSON.stringify(after.body).slice(0, 200));

      await voter.goto(`/polls/${pollId}/vote`);
      const text = await voter.bodyText();
      t.info(`投票頁文字：${text.replace(/\s+/g, " ").slice(0, 120)}`);
    },
  },
];
