/**
 * 公開頁面、註冊、公告：對應發佈測試 01、02、03、04、06、36。
 */
import {
  asAdmin,
  createNotice,
  createPoll,
  createAccount,
  iso,
  makeHkid,
  newSession,
  noticeStatus,
  preset,
  publishResults,
  registerThroughUi,
  seedAnnouncement,
  seedUpdate,
} from "../harness.mjs";

export const cases = [
  {
    id: "R01",
    group: "public",
    title: "未登入可以讀公告、近況和已公佈場次，看不到草稿",
    async run(t) {
      const admin = await t.extraSession();
      await asAdmin(admin);
      const stamp = Date.now();
      const noticeTitle = `公開公告 ${stamp}`;
      const updateTitle = `社區近況 ${stamp}`;
      await seedAnnouncement({ zh: noticeTitle, en: `Public notice ${stamp}` });
      await seedUpdate({ zh: updateTitle, en: `Community update ${stamp}` });
      const pollId = await preset(admin, "district_council", "closed", "CW");
      const published = await publishResults(admin, pollId, true);
      t.check("公佈結果成功", published.status === 200, `${published.status} ${JSON.stringify(published.body)}`);
      const draftId = await createPoll(admin, {
        category: "legislative_council",
        titleZh: `未發布草稿 ${stamp}`,
        titleEn: `Unpublished draft ${stamp}`,
        votingOpensAt: iso(60),
        votingClosesAt: iso(120),
      });

      const anon = await t.extraSession();
      await anon.goto("/");
      const home = await anon.bodyText();
      t.check("首頁有公告", home.includes(noticeTitle), home.slice(0, 200));
      t.check("首頁有已審核近況", home.includes(updateTitle));
      t.check("首頁有已公佈場次", home.includes("區議會選舉（中西區）"));
      t.check("首頁沒有草稿", !home.includes(`未發布草稿 ${stamp}`));
      t.check("未登入沒有投票入口", !home.includes("參與投票"));

      await anon.goto(`/announcements`);
      const notices = await anon.bodyText();
      t.check("公告列表可讀", notices.includes(noticeTitle));
      await anon.goto(`/updates`);
      t.check("近況列表可讀", (await anon.bodyText()).includes(updateTitle));

      await anon.goto(`/polls/${pollId}`);
      const poll = await anon.bodyText();
      t.check("場次頁有類別與狀態", poll.includes("區議會選舉") && poll.includes("已截止"), poll.slice(0, 200));
      t.check("場次頁有投票時段", poll.includes("投票時段"));
      t.check("已公佈場次看到合計", poll.includes("點票合計"));

      const draft = await anon.api("GET", `/api/v1/polls/${draftId}`);
      t.check("草稿接口回 404", draft.status === 404, `${draft.status}`);
    },
  },
  {
    id: "R02",
    group: "public",
    title: "預設繁體，可切換英文再切回",
    async run(t) {
      const s = await t.extraSession();
      await s.goto("/sign-in");
      const zh = await s.bodyText();
      t.check("預設是繁體", zh.includes("登入") && zh.includes("身份證號碼"), zh.slice(0, 120));
      await s.clickText("English");
      const en = await s.bodyText();
      t.check(
        "切到英文",
        en.includes("Sign in") && en.toLowerCase().includes("identity card"),
        en.slice(0, 300),
      );
      t.check("英文頁沒有留空的固定句", !en.includes("undefined") && !/\{\{/.test(en));
      await s.clickText("繁體中文");
      const back = await s.bodyText();
      t.check("切回繁體", back.includes("登入") && back.includes("身份證號碼"), back.slice(0, 120));
    },
  },
  {
    id: "R03",
    group: "public",
    title: "自行註冊：弱密碼不能提交，完成後進入表決列表",
    async run(t) {
      const s = await t.extraSession();
      await s.goto("/register");
      const stamp = Date.now();
      const digits = String(700000 + (stamp % 99999));
      const hkid = makeHkid("Y", digits);
      const spec = {
        nameEn: "UI Register",
        nameZh: "介面註冊",
        hkidPrefix: "Y",
        hkidDigits: digits,
        hkidCheck: hkid.slice(-2, -1),
        phone: `5${String(stamp).slice(-7)}`,
        email: `ui.${stamp}@example.test`,
        password: "Test1!pass",
        districtCode: "CW",
      };
      await s.page.fill("#password", spec.password);
      await s.page.fill("#password-confirm", "Test1!pas");
      const submit = s.page.getByRole("button", { name: "提交", exact: true });
      t.check("兩次密碼不同時不能提交", await submit.isDisabled());
      await s.page.fill("#password-confirm", spec.password);
      t.check("補齊後可以提交", await submit.isEnabled());

      const { phoneCode } = await registerThroughUi(s, spec);
      t.check("電話驗證碼有出示", /^\d{6}$/.test(phoneCode), phoneCode);
      await s.page.getByRole("button", { name: "提交", exact: true }).click();
      await s.page.getByText("註冊成功").waitFor({ state: "visible", timeout: 8000 });
      await s.page.getByRole("button", { name: "進入主頁" }).click();
      await s.page.waitForURL("**/ballots", { timeout: 8000 });
      const text = await s.bodyText();
      t.check("註冊後在表決列表", text.includes("表決") || text.includes("選舉"), text.slice(0, 150));
      const session = await s.api("GET", "/api/v1/session");
      t.check("註冊後已登入", session.body.signedIn === true || session.body.account != null, JSON.stringify(session.body));
    },
  },
  {
    id: "R04",
    group: "public",
    title: "註冊頁性別只有男和女",
    async run(t) {
      const s = await t.extraSession();
      await s.goto("/register");
      const values = await s.page.locator('input[name="sex"]').evaluateAll((nodes) => nodes.map((node) => node.value));
      t.check("只有兩個性別選項", values.length === 2 && values.includes("male") && values.includes("female"), values.join(","));
    },
  },
  {
    id: "R06",
    group: "public",
    title: "測試號資料不符與重複號碼",
    async run(t) {
      const s = await t.extraSession();
      const phone = `6${String(Date.now()).slice(-7)}`;
      const email = `dup.${Date.now()}@example.test`;
      const phoneCode = await s.api("POST", "/api/v1/verification-codes", { channel: "phone", target: phone }, 200);
      const phonePass = await s.api(
        "POST",
        "/api/v1/verification-codes/check",
        { channel: "phone", target: phone, code: phoneCode.body.code },
        200,
      );
      const emailCode = await s.api("POST", "/api/v1/verification-codes", { channel: "email", target: email }, 200);
      const emailPass = await s.api(
        "POST",
        "/api/v1/verification-codes/check",
        { channel: "email", target: email, code: emailCode.body.code },
        200,
      );
      const base = {
        nameZh: "測試",
        nameEn: "Test Person",
        hkid: "A123456(7)",
        birthDate: "2000-01-01",
        phone,
        email,
        phonePass: phonePass.body.token,
        emailPass: emailPass.body.token,
        districtCode: "CW",
        flat: "1",
        floor: "1",
        block: "A",
        building: "示例大廈",
        street: "示例街",
        password: "Test1!pass",
        passwordConfirm: "Test1!pass",
      };
      const mismatch = await s.api("POST", "/api/v1/registrations", { ...base, sex: "female" });
      t.check("測試號資料不符被拒", mismatch.status === 400 || mismatch.status === 409, `${mismatch.status}`);
      const message = `${mismatch.body?.messageZh ?? ""}${mismatch.body?.messageEn ?? ""}`;
      t.check("提示沒有說出測試號", !message.includes("測試號") && !message.toLowerCase().includes("test number"), message);

      const duplicate = await s.api("POST", "/api/v1/registrations", { ...base, hkid: makeHkid("R", "100001"), sex: "male" });
      t.check(
        "已註冊號碼不能再註冊",
        duplicate.status === 409 || duplicate.body?.code === "hkid_registered",
        `${duplicate.status} ${JSON.stringify(duplicate.body)}`,
      );
    },
  },
  {
    id: "R36",
    group: "public",
    title: "公告：缺英文不能發布，發布後公開可見，已發布需先撤回才能改",
    async run(t) {
      const admin = await t.extraSession();
      await asAdmin(admin);
      const incomplete = await admin.api("POST", "/api/v1/admin/notices", {
        confirm: true,
        titleZh: "缺英文",
        titleEn: "",
        bodyZh: "正文",
        bodyEn: "",
      });
      t.check("缺英文不能建立", incomplete.status === 400, `${incomplete.status}`);

      const stamp = Date.now();
      const id = await createNotice(admin, {
        titleZh: `發布公告 ${stamp}`,
        titleEn: `Published notice ${stamp}`,
        bodyZh: "公告正文。",
        bodyEn: "Notice body.",
      });
      const published = await noticeStatus(admin, id, "published");
      t.check("可以發布", published.status === 200, `${published.status} ${JSON.stringify(published.body)}`);

      const anon = await t.extraSession();
      await anon.goto("/");
      t.check("未登入首頁看到公告", (await anon.bodyText()).includes(`發布公告 ${stamp}`));

      const locked = await admin.api("PUT", `/api/v1/admin/notices/${id}`, {
        confirm: true,
        titleZh: "改了",
        titleEn: "Changed",
        bodyZh: "改了",
        bodyEn: "Changed",
      });
      t.check("已發布不能再改", locked.status === 409 && locked.body?.code === "notice_locked", `${locked.status} ${locked.body?.code}`);

      const withdrawn = await noticeStatus(admin, id, "withdrawn");
      t.check("可以撤回", withdrawn.status === 200);
      await anon.goto("/");
      t.check("撤回後首頁不再顯示", !(await anon.bodyText()).includes(`發布公告 ${stamp}`));
    },
  },
];
