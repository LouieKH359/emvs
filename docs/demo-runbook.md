# 20 分钟 demo 讲稿与操作路线

外层工作文档。给项目拥有者录演示视频用，不是系统内的正式文书。

- 目标时长：**19–20 分钟**（留 30 秒缓冲）
- 画面语言：界面繁体中文；旁白英文（课程演示要求英文）。每段另附中文「这段讲什么」，方便改用广东话时自己组织。
- 形式：实机录屏 + 画外音；不是 PPT。需要切页时用剪辑，不要在现场等加载。
- 一条主线：**同一个人**从登记、登入、投票、查回自己的选择；再由候选人、审核人、发布者、管理员把周边流程走完。

---

## 一、先回答「清库」是什么

操作台有两种清法，作用范围不一样：

| 动作 | 清掉什么 | 什么时候用 |
|---|---|---|
| 某类场次的**预设**（例如「行政长官 → 投票中」） | 只清**同一类别**的所有场次，再建一场新的 | 排练时快速把某一类拉回某个阶段 |
| 操作台「资料 → 全局重置」 | 清掉**所有**场次、选票、公告、社区近况、审核申请、操作记录 | 录影前做一次，得到干净起点 |

所以「特首选举按一次预设会把旧的特首选举清掉再填新的」——**对**。但它不会清掉立法会、区议会、微投票留下的场次。现在数据库里约 180 场，大部分是测试留下的立法会与微投票；只按特首预设，公开列表仍然会很乱。录影前要先做一次**全局重置**，再按四类预设各建一场。

全局重置的边界：系统管理员账户与 `.env` 不动；8 个操作台替身账户删掉后重建；其他真实账户保留，但他们的选票与记录会被清掉。

---

## 二、录制前准备（约 10 分钟，只做一次）

### 0. 最快的做法（推荐）

在仓库根目录运行：

```text
node tools/demo/prepare.mjs
```

它会清库、清掉智方便名册的旧账户、建四场预设、公布微投票结果、发一条公告，最后印出**行政长官替身的账户编号**。把这个编号抄下来，S8 要填。若已排练过、投票时段快过，重跑一次即可。

下面的 1–5 是手动做法，脚本失败时才需要。

### 1. 清库并摆好四场

1. 打开 `http://localhost:5173/`，展开左下角「操作台」。
2. 「身分」→ 系统管理员。
3. 「资料」→ 全局重置 → 确认。
4. 同一页四张卡依次设置：

| 类别 | 阶段 | 用途 |
|---|---|---|
| 行政长官 | 投票中 | 后面投票、结束、确认、公布结果 |
| 立法会 | 待確認參選 | 审核通过一份参选申请，再由管理员确认名单 |
| 区议会 | 投票中 | 公开列表里的第三场 |
| 微投票 | 已结束 | 公开页已经能看到结果 |

立法会与区议会两张卡要选「灣仔區」，与后面投票的账户同区；行政长官与微投票不用选区。

5. 同一页「合计与公布」→ 微投票 → **公布结果**。
6. 退出操作台；用管理员在「公告」发一条公告（例如「2026 年选举安排」），让首页有内容。

### 2. 需要人工先做的一件事

「待確認參選」预设会留一份**待审核的参选申请**。录影前用操作台切到「二级审核人员」，打开「待审核 → 参选」，确认能看到 1 份。**不要现在批**，这一段留到镜头里做。

同一轮还要记一个号码：切到「行政長官」替身，身分卡上左起第二行是「帳戶 #123」，把 # 后面的账号抄在便条上。S8 赋予类别时，表单要填的是这个「帳戶編號」，不是身份证号。全局重置会重建替身账户，号码会变，所以要在最后一次重置之后抄。

### 3. 注册用的号码

测试号 `A123456(7)` 可以重复建立账户，但登入时同号会有多个账户，不建议用于录影。用下面任一未使用的号码（已核对校验码，数据库未占用）：

| 身份证 | 电话 | 电邮 |
|---|---|---|
| `Z440797(1)` | `5488 1234` | `demo.one@example.test` |
| `Z946282(2)` | `5488 2345` | `demo.two@example.test` |
| `Z197669(A)` | `5488 3456` | `demo.three@example.test` |

每排练一次就用下一个；三个用完可以再生成。

### 4. 画面

- 浏览器 100% 缩放，1920×1080；用无痕窗口，避免已有登录态。
- 关掉其他标签页、通知；书签栏隐藏。
- 操作台默认收起，需要时才展开——它是要在镜头里解释的「本机工具层」，不是产品的一部分。
- 光标移动放慢；每次点击后停 0.5 秒再说话。

### 5. 排练一次，然后重置

预设里的时间都是「相对现在」：投票中 = 现在前 1 小时到后 2 小时。排练完再跑一次 **全局重置 + 四场预设 + 公布微投票结果**，让正式录影的倒计时是满的。

---

## 三、时间轴

| 时间 | 场景 | 画面 | 必须出现的东西 |
|---|---|---|---|
| 0:00–1:20 | 开场 | 公开首页 | 系统名、双语、公开可读 |
| 1:20–3:40 | 自行登记 | 注册页 + 操作台验证码 | 身份证校验、密码五条、成功对话框 |
| 3:40–5:40 | 登入与个人资料 | 登入、首次浏览器验证、个人资料 | 验证码、遮盖身份证、住址与选区 |
| 5:40–8:00 | 智方便 | 二维码页、确认页、补资料 | 名册带入电话/电邮/住址/区 |
| 8:00–11:20 | 投票 | 人机验证、选票、收据、我的选择 | 一次提交、收据编号、后四位查回 |
| 11:20–13:20 | 审核 | 待审核 → 参选 | 通过后进入候选名单 |
| 13:20–15:50 | 发布者 | 发布 → 社区近况 → 审核 → 公开页 | 双语、限本区、审核后才显示 |
| 15:50–18:40 | 管理员 | 选举页、确认参选人、结束、赋予类别、公布 | 状态机、确认、有效期、结果 |
| 18:40–20:00 | 收尾 | 操作记录、首页 | 只增不改、审计 |

如果超时，先砍「发布者」整段（省 2.5 分钟），再砍智方便的补资料部分。

---

## 四、逐场讲稿与操作

> 英文是给画外音直接念的；中文只写这一段要讲什么，不逐句翻译。
> 括号里是操作，不念。引号里的按钮名与界面一致，用繁体。

### S1 开场（0:00–1:20）

**画面**：公开首页，鼠标从左到右缓慢扫过页头与卡片。

> This is the Election Management and Voting System — one service for the whole election cycle: registration, candidacy, review, notices, voting, and results.
>
> It is a web application, bilingual in Traditional Chinese and English, built for Hong Kong public elections and for community micro-polls run by district councillors.
>
> A resident can read everything without an account. An account is only needed at the moment they act.
>
> Today I will follow one voter, one candidate, one reviewer, one publisher, and one administrator through the same system.

**操作**：点右上角「EN」，停两秒，再切回「中文」。

**这段讲什么**：不是「一个投票箱」，而是把登记、参选、审核、公告、投票、结果放在同一个身份之下；公开阅读不需要账户。

---

### S2 自行登记（1:20–3:40）

**画面**：`/register`。

> Registration starts with the Hong Kong identity card. The check digit is validated, so a mistyped number never becomes an account.
>
> The password has to meet five rules, and the page shows each one turning green as it is met. There is no “submit and hope”.
>
> Phone and email are verified before the account is created. In this course build the codes appear in the local console; in production they go to the real phone and inbox.
>
> One person, one identity, one account.

**操作**：

1. 首页右上「登入」→ 下方「註冊」。
2. 英文名 `Demo Voter`，中文名 `陈小美`（或勾「沒有中文名」）。
3. 身份证 `Z440797(1)`；性别女；出生日期 `1998-05-12`。
4. 电话 `54881234` → 按「发送验证码」；展开操作台，在「本页」看到六位码，填回。
5. 电邮 `demo.one@example.test` → 同样取码。
6. 区选「灣仔區」，住址填「示例大廈 12 楼 A 室」等。
7. 密码 `Demo1234!`，确认一次；五项全绿后提交。
8. 弹「註冊成功」→「进入主页」。

**这段讲什么**：身份证校验码、密码规则即时反馈、电话与电邮先验证、一个身份一个账户。操作台只负责在课程环境里显示验证码，正式环境不会出现。

---

### S3 登入、首次浏览器验证、个人资料（3:40–5:40）

**画面**：先登出，回到 `/sign-in`。

> Signing in uses the same identity. The first time on a browser, the system asks for one more code; after that this browser is remembered.
>
> The session is an httpOnly cookie, and it ends after fifteen minutes without activity.
>
> The profile keeps the identity card masked until the voter chooses to reveal it. Phone and email changes are verified in place; an address change needs evidence and goes through review.

**操作**：

1. 右上「登出」。
2. 「登入」→ 身份证 `R100001(1)`、密码 `Console1!pass`（这是操作台的一般账户替身「陈一心」）。
3. 首次浏览器验证：选电话或电邮 → 发送 → 操作台取码 → 验证。
4. 进入主页 →「個人資料」：点眼睛图标显示完整身份证，再点回遮盖；指出住址、所属区、地方选区、智方便状态。

**这段讲什么**：首次浏览器多一道验证、会话是 httpOnly、闲置 15 分钟结束；身份证默认遮盖；电话电邮即时验证，住址改动要走证明与审核。

---

### S4 智方便（5:40–8:00）

**画面**：登出 → 登入页 →「以智方便登入」。

> Most Hong Kong government services are accessed through iAM Smart, so registration and sign-in can start there too.
>
> The system shows a QR code; the voter confirms on their phone. The confirmation page is ours, and returns only the identity fields.
>
> Phone, email, address and district are filled from the register, so the voter does not retype them.
>
> A new person gets an account; an existing account is bound once, and the binding cannot be undone.

**操作（方法 A，推荐剪辑）**：

1. 打开 `/sign-in` →「智方便」→ 出现二维码。
2. 在另一个标签页打开确认页：录制前在二维码页按 F12 → Console → 输入
   `copy(document.querySelector('.iam-qr').dataset.iamUrl)`，
   回车后地址已复制，粘贴到新标签页。**这一段不录**，录制时直接切到已打开的确认页。
3. 确认页点「陈大文」→ 显示带入的电话、电邮、住址、区 → 设密码 `Password1!` → 继续。
4. 回到原标签页，显示已登入；打开个人资料，指出四项已填好。

**方法 B（真机）**：让手机与电脑同一 Wi-Fi，用内网地址开网页再扫码；需要先把该地址加入 `PUBLIC_HOSTS` 与 `PUBLIC_ORIGINS`。不推荐在录影当天改配置。

**这段讲什么**：智方便只传身份，其余资料由名册带入；已注册未绑定的会先问是否绑定；绑定不可解除。

---

### S5 投票（8:00–11:20）

**画面**：`/ballots` → 行政长官场次。

> On election day the voter sees the elections open to them. Before the ballot there is a human check; then the ballot itself, with a page timer.
>
> The choice is confirmed before submission, and the receipt is the only proof. The server checks eligibility and count again, locks the election row, and writes the ballot once — each ballot carries a checksum linked to the one before it.
>
> After voting, the voter can read back their own choice with the last four digits of the identity card. Nobody else can — not even an administrator.

**操作**：

1. 「選舉與微投票」→「2026 行政长官选举」→「參與投票」。
2. 人机验证：勾「我不是机械人」→「繼續投票」。
3. 选 1 人 →「確認投票」→ 弹窗 →「確認提交」。
4. 收据页：指出提交时间、所投名字、收据编号；按「返回表決說明」。
5. 同一场再点「參與投票」：应直接显示「你已經投過這一場。」，不再要求人机验证。
6. 回「表決列表」，该场「我的選擇」→ 输入后四位 `0001` → 按「查看」→ 看到自己的选择。

**这段讲什么**：人机验证只放行一次；一票只写一次；收据是唯一凭证；查回自己的选择要后四位，错三次锁五分钟；管理员只能看合计。

**可多讲一句**：页面时限从第一次打开选票页起算，刷新不会重新计时。

---

### S6 审核（11:20–13:20）

**画面**：操作台切「二级审核人员」。

> Candidates, name changes and address changes do not take effect by themselves. They enter a queue split by category and by reviewer level.
>
> Here a level-two reviewer opens a candidacy application, reads both language versions of the manifesto, and approves it. The approval writes the candidate into the ballot and records the decision in the same transaction.
>
> The applicant sees the result and the reason.

**操作**：

1. 操作台「身分」→「二級審核人員」。
2. 页头「待審核」→「參選」→ 打开那一份 → 看场次、第几次申请、中英政纲。
3. 「通過」→ 二次确认 → 列表显示已处理。

**这段讲什么**：三级审核队列；通过参选会直接写进候选名单并留审核记录；退回或拒绝要选理由。

---

### S7 发布者（13:20–15:50）

**画面**：操作台切「区议员」。

> District councillors and the three government-official roles can publish. A community update is written in both languages, limited to the councillor's own district, and reviewed before it appears.
>
> This is how the system carries everyday community information, not only elections.

**操作**：

1. 操作台「身分」→「區議員」→ 页头「發布」。
2. 「我的社区近况」→ 新增：中文标题「灣仔海濱周末市集」、英文标题；中英正文各两三句 → 提交。
3. 操作台切「三级审核人员」→「待審核」→「社區近況」→「通過」。
4. 回公开「社區近況」→ 打开刚发布的条目，指出发布时间与双语。

**这段讲什么**：发布者不是管理员；区议员只能写本区；对外文字要先审核；审核通过才出现在公开栏。

---

### S8 管理员（15:50–18:40）

**画面**：操作台切「系统管理员」。

> Configuration is a state machine, not a form: draft, not started, voting, closed, ended, confirmed. Each step is deliberate.
>
> Before voting starts, the administrator confirms the candidate list. The system refuses to open the ballot while applications are still pending.
>
> After voting, the result is confirmed and roles are assigned with an expiry date. The snapshot is kept even if the account's role changes later.
>
> Results are published only when the administrator says so.

**操作**：

1. 操作台「身分」→「系统管理员」→ 页头「選舉」。
2. 打开「立法會換屆選舉（灣仔區）」→「確認參選人」→ 确认 →「開始投票」。
3. 返回列表，打开「行政長官選舉」→「截止投票」→「結束這一場」。
4. 「確認結束並賦予類別」→「加一個帳戶」：帳戶編號填便条上「行政長官」替身的號碼、類別「行政長官」、有效期 `2027-12-31` →「確認賦予」→ 二次确认。
5. 操作台「资料」→ 行政長官那張卡的「合計與公布」→「公布結果」。
6. 打开公开的行政长官场次：合计出现，「確認時賦予的類別」出现（公布后才出现）。

**这段讲什么**：状态只能顺序推进；参选人未确认不能开票；结束与赋权在同一事务；赋权有期限、留快照；公布结果由管理员决定。

---

### S9 收尾（18:40–20:00）

**画面**：管理页「操作記錄」→ 缓慢滚动最近十几条。

> Under the surface: React, Express, MySQL, three containers; every rule lives on the server.
>
> The application's database account cannot update or delete a cast ballot or an audit record. And fifty-six automated checks run against the real database and a real browser.
>
> The point is not a prettier form. It is a cycle where every actor sees only what they should, and every decision leaves a record.

**操作**：停在首页，鼠标移开，静帧两秒。

**这段讲什么**：技术栈与服务端规则；数据库权限保证选票与记录改不了；56 条自动验收；收在一句话上。

---

## 五、录制提示与备用方案

- **加载慢**：先排练一遍把页面缓存热起来；切页用剪辑，不要录等待。
- **智方便**：二维码十分钟过期；确认页提前一分钟开好。方法 A 的复制步骤不要入镜。
- **验证码**：操作台「本页」只在当前页有表单时显示；找不到就收起再展开一次。
- **操作台身份**：每次切换都会建立新的替身账户，不会改真实账户；镜头里说明这是课程用的本机工具层，正式上架会整层删除。
- **说错**：停下来重说这一句，剪辑时接上；不要整段重录。
- **超时**：砍 S7；再不行把 S4 压到 1 分钟，只展示二维码与确认页。
- **必须保留的四件事**：一次完整投票与查回、一次审核通过、确认参选人与开始投票、结束与公布结果。

## 六、录完之后

1. 用操作台全局重置，再按四场预设重建，留着给同学试玩（见 `docs/tester-guide.md`）。
2. 不要把录影用的临时账户与验证码写进报告。
3. 如果演示中发现产品问题，记下画面与步骤，回来开一条测试再修。
