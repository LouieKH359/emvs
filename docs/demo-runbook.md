# 20 分鐘 demo 講稿與操作路線

外層工作文檔。給項目擁有者錄演示視頻用，不是系統內的正式文書。

- 目標時長：**19–20 分鐘**（留 30 秒緩衝）
- 畫面語言：界面繁體中文；旁白英文（課程演示要求英文）。每段另附中文「這段講什麼」，方便改用廣東話時自己組織。
- 形式：實機錄屏 + 畫外音；不是 PPT。需要切頁時用剪輯，不要在現場等加載。
- 一條主線：**同一個人**從登記、登入、投票、查回自己的選擇；再由候選人、審核人、發佈者、管理員把周邊流程走完。

---

## 一、先回答「清庫」是什麼

操作枱有兩種清法，作用範圍不一樣：

| 動作 | 清掉什麼 | 什麼時候用 |
|---|---|---|
| 某類場次的**預設**（例如「行政長官 → 投票中」） | 只清**同一類別**的所有場次，再建一場新的 | 排練時快速把某一類拉回某個階段 |
| 操作枱「資料 → 全局重置」 | 清掉**所有**場次、選票、公告、社區近況、審核申請、操作記錄 | 錄影前做一次，得到乾淨起點 |

所以「特首選舉按一次預設會把舊的特首選舉清掉再填新的」——**對**。但它不會清掉立法會、區議會、微投票留下的場次。現在數據庫里約 180 場，大部分是測試留下的立法會與微投票；只按特首預設，公開列表仍然會很亂。錄影前要先做一次**全局重置**，再按四類預設各建一場。

全局重置的邊界：系統管理員帳戶與 `.env` 不動；8 個操作枱替身帳戶刪掉後重建；其他真實帳戶保留，但他們的選票與記錄會被清掉。

---

## 二、錄製前準備（約 10 分鐘，只做一次）

### 0. 最快的做法（推薦）

在倉庫根目錄運行：

```text
node tools/demo/prepare.mjs
```

它會清庫、清掉智方便名冊的舊帳戶、建四場預設、公佈微投票結果、發一條公告，最後印出**行政長官替身的帳戶編號**。把這個編號抄下來，S8 要填。若已排練過、投票時段快過，重跑一次即可。

下面的 1–5 是手動做法，腳本失敗時才需要。

### 1. 清庫並擺好四場

1. 打開 `http://localhost:5173/`，展開左下角「操作枱」。
2. 「身分」→ 系統管理員。
3. 「資料」→ 全局重置 → 確認。
4. 同一頁四張卡依次設置：

| 類別 | 階段 | 用途 |
|---|---|---|
| 行政長官 | 投票中 | 後面投票、結束、確認、公佈結果 |
| 立法會 | 待確認參選 | 審核通過一份參選申請，再由管理員確認名單 |
| 區議會 | 投票中 | 公開列表裡的第三場 |
| 微投票 | 已結束 | 公開頁已經能看到結果 |

立法會與區議會兩張卡要選「灣仔區」，與後面投票的帳戶同區；行政長官與微投票不用選區。

5. 同一頁「合計與公佈」→ 微投票 → **公佈結果**。
6. 退出操作枱；用管理員在「公告」發一條公告（例如「2026 年選舉安排」），讓首頁有內容。

### 2. 需要人工先做的一件事

「待確認參選」預設會留一份**待審核的參選申請**。錄影前用操作枱切到「二級審核人員」，打開「待審核 → 參選」，確認能看到 1 份。**不要現在批**，這一段留到鏡頭裡做。

同一輪還要記一個號碼：切到「行政長官」替身，身分卡上左起第二行是「帳戶 #123」，把 # 後面的帳號抄在便條上。S8 賦予類別時，表單要填的是這個「帳戶編號」，不是身份證號。全局重置會重建替身帳戶，號碼會變，所以要在最後一次重置之後抄。

### 3. 註冊用的號碼

測試號 `A123456(7)` 可以重複建立帳戶，但登入時同號會有多個帳戶，不建議用於錄影。用下面任一未使用的號碼（已核對校驗碼，數據庫未佔用）：

| 身份證 | 電話 | 電郵 |
|---|---|---|
| `Z440797(1)` | `5488 1234` | `demo.one@example.test` |
| `Z946282(2)` | `5488 2345` | `demo.two@example.test` |
| `Z197669(A)` | `5488 3456` | `demo.three@example.test` |

每排練一次就用下一個；三個用完可以再生成。

### 4. 畫面

- 瀏覽器 100% 縮放，1920×1080；用無痕窗口，避免已有登錄態。
- 關掉其他標籤頁、通知；書籤欄隱藏。
- 操作枱默認收起，需要時才展開——它是要在鏡頭裡解釋的「本機工具層」，不是產品的一部分。
- 光標移動放慢；每次點擊後停 0.5 秒再說話。

### 5. 排練一次，然後重置

預設裡的時間都是「相對現在」：投票中 = 現在前 1 小時到後 2 小時。排練完再跑一次 **全局重置 + 四場預設 + 公佈微投票結果**，讓正式錄影的倒計時是滿的。

---

## 三、時間軸

| 時間 | 場景 | 畫面 | 必須出現的東西 |
|---|---|---|---|
| 0:00–1:20 | 開場 | 公開首頁 | 系統名、雙語、公開可讀 |
| 1:20–3:40 | 自行登記 | 註冊頁 + 操作枱驗證碼 | 身份證校驗、密碼五條、成功對話框 |
| 3:40–5:40 | 登入與個人資料 | 登入、首次瀏覽器驗證、個人資料 | 驗證碼、遮蓋身份證、住址與選區 |
| 5:40–8:00 | 智方便 | 二維碼頁、確認頁、補資料 | 名冊帶入電話/電郵/住址/區 |
| 8:00–11:20 | 投票 | 人機驗證、選票、收據、我的選擇 | 一次提交、收據編號、後四位查回 |
| 11:20–13:20 | 審核 | 待審核 → 參選 | 通過後進入候選名單 |
| 13:20–15:50 | 發佈者 | 發佈 → 社區近況 → 審核 → 公開頁 | 雙語、限本區、審核後才顯示 |
| 15:50–18:40 | 管理員 | 選舉頁、確認參選人、結束、賦予類別、公佈 | 狀態機、確認、有效期、結果 |
| 18:40–20:00 | 收尾 | 操作記錄、首頁 | 只增不改、審計 |

如果超時，先砍「發佈者」整段（省 2.5 分鐘），再砍智方便的補資料部分。

---

## 四、逐場講稿與操作

> 英文是給畫外音直接唸的；中文只寫這一段要講什麼，不逐句翻譯。
> 括號裡是操作，不念。引號裡的按鈕名與界面一致，用繁體。

### S1 開場（0:00–1:20）

**畫面**：公開首頁，鼠標從左到右緩慢掃過頁頭與卡片。

> This is the Election Management and Voting System — one service for the whole election cycle: registration, candidacy, review, notices, voting, and results.
>
> It is a web application, bilingual in Traditional Chinese and English, built for Hong Kong public elections and for community micro-polls run by district councillors.
>
> A resident can read everything without an account. An account is only needed at the moment they act.
>
> Today I will follow one voter, one candidate, one reviewer, one publisher, and one administrator through the same system.

**操作**：點右上角「EN」，停兩秒，再切回「中文」。

**這段講什麼**：不是「一個投票箱」，而是把登記、參選、審核、公告、投票、結果放在同一個身份之下；公開閲讀不需要帳戶。

---

### S2 自行登記（1:20–3:40）

**畫面**：`/register`。

> Registration starts with the Hong Kong identity card. The check digit is validated, so a mistyped number never becomes an account.
>
> The password has to meet five rules, and the page shows each one turning green as it is met. There is no “submit and hope”.
>
> Phone and email are verified before the account is created. In this course build the codes appear in the local console; in production they go to the real phone and inbox.
>
> One person, one identity, one account.

**操作**：

1. 首頁右上「登入」→ 下方「註冊」。
2. 英文名 `Demo Voter`，中文名 `陳小美`（或勾「沒有中文名」）。
3. 身份證 `Z440797(1)`；性別女；出生日期 `1998-05-12`。
4. 電話 `54881234` → 按「發送驗證碼」；展開操作枱，在「本頁」看到六位碼，填回。
5. 電郵 `demo.one@example.test` → 同樣取碼。
6. 區選「灣仔區」，住址填「示例大廈 12 樓 A 室」等。
7. 密碼 `Demo1234!`，確認一次；五項全綠後提交。
8. 彈「註冊成功」→「進入主頁」。

**這段講什麼**：身份證校驗碼、密碼規則即時反饋、電話與電郵先驗證、一個身份一個帳戶。操作枱只負責在課程環境裡顯示驗證碼，正式環境不會出現。

---

### S3 登入、首次瀏覽器驗證、個人資料（3:40–5:40）

**畫面**：先登出，回到 `/sign-in`。

> Signing in uses the same identity. The first time on a browser, the system asks for one more code; after that this browser is remembered.
>
> The session is an httpOnly cookie, and it ends after fifteen minutes without activity.
>
> The profile keeps the identity card masked until the voter chooses to reveal it. Phone and email changes are verified in place; an address change needs evidence and goes through review.

**操作**：

1. 右上「登出」。
2. 「登入」→ 身份證 `R100001(1)`、密碼 `Console1!pass`（這是操作枱的一般帳戶替身「陳一心」）。
3. 首次瀏覽器驗證：選電話或電郵 → 發送 → 操作枱取碼 → 驗證。
4. 進入主頁 →「個人資料」：點眼睛圖標顯示完整身份證，再點回遮蓋；指出住址、所屬區、地方選區、智方便狀態。

**這段講什麼**：首次瀏覽器多一道驗證、會話是 httpOnly、閒置 15 分鐘結束；身份證默認遮蓋；電話電郵即時驗證，住址改動要走證明與審核。

---

### S4 智方便（5:40–8:00）

**畫面**：登出 → 登入頁 →「以智方便登入」。

> Most Hong Kong government services are accessed through iAM Smart, so registration and sign-in can start there too.
>
> The system shows a QR code; the voter confirms on their phone. The confirmation page is ours, and returns only the identity fields.
>
> Phone, email, address and district are filled from the register, so the voter does not retype them.
>
> A new person gets an account; an existing account is bound once, and the binding cannot be undone.

**操作（方法 A，推薦剪輯）**：

1. 打開 `/sign-in` →「智方便」→ 出現二維碼。
2. 在另一個標籤頁打開確認頁：錄製前在二維碼頁按 F12 → Console → 輸入
   `copy(document.querySelector('.iam-qr').dataset.iamUrl)`，
   回車後地址已複製，粘貼到新標籤頁。**這一段不錄**，錄製時直接切到已打開的確認頁。
3. 確認頁點「陳大文」→ 顯示帶入的電話、電郵、住址、區 → 設密碼 `Password1!` → 繼續。
4. 回到原標籤頁，顯示已登入；打開個人資料，指出四項已填好。

**方法 B（真機）**：讓手機與電腦同一 Wi-Fi，用內網地址開網頁再掃碼；需要先把該地址加入 `PUBLIC_HOSTS` 與 `PUBLIC_ORIGINS`。不推薦在錄影當天改配置。

**這段講什麼**：智方便只傳身份，其餘資料由名冊帶入；已註冊未綁定的會先問是否綁定；綁定不可解除。

---

### S5 投票（8:00–11:20）

**畫面**：`/ballots` → 行政長官場次。

> On election day the voter sees the elections open to them. Before the ballot there is a human check; then the ballot itself, with a page timer.
>
> The choice is confirmed before submission, and the receipt is the only proof. The server checks eligibility and count again, locks the election row, and writes the ballot once — each ballot carries a checksum linked to the one before it.
>
> After voting, the voter can read back their own choice with the last four digits of the identity card. Nobody else can — not even an administrator.

**操作**：

1. 「選舉與微投票」→「行政長官選舉」→「參與投票」。
2. 人機驗證：勾「我不是機械人」→「繼續投票」。
3. 選 1 人 →「確認投票」→ 彈窗 →「確認提交」。
4. 收據頁：指出提交時間、所投名字、收據編號；按「返回表決說明」。
5. 同一場再點「參與投票」：應直接顯示「你已經投過這一場。」，不再要求人機驗證。
6. 回「表決列表」，該場「我的選擇」→ 輸入後四位 `0001` → 按「查看」→ 看到自己的選擇。

**這段講什麼**：人機驗證只放行一次；一票只寫一次；收據是唯一憑證；查回自己的選擇要後四位，錯三次鎖五分鐘；管理員只能看合計。

**可多講一句**：頁面時限從第一次打開選票頁起算，刷新不會重新計時。

---

### S6 審核（11:20–13:20）

**畫面**：操作枱切「二級審核人員」。

> Candidates, name changes and address changes do not take effect by themselves. They enter a queue split by category and by reviewer level.
>
> Here a level-two reviewer opens a candidacy application, reads both language versions of the manifesto, and approves it. The approval writes the candidate into the ballot and records the decision in the same transaction.
>
> The applicant sees the result and the reason.

**操作**：

1. 操作枱「身分」→「二級審核人員」。
2. 頁頭「待審核」→「參選」→ 打開那一份 → 看場次、第幾次申請、中英政綱。
3. 「通過」→ 二次確認 → 列表顯示已處理。

**這段講什麼**：三級審核隊列；通過參選會直接寫進候選名單並留審核記錄；退回或拒絕要選理由。

---

### S7 發佈者（13:20–15:50）

**畫面**：操作枱切「區議員」。

> District councillors and the three government-official roles can publish. A community update is written in both languages, limited to the councillor's own district, and reviewed before it appears.
>
> This is how the system carries everyday community information, not only elections.

**操作**：

1. 操作枱「身分」→「區議員」→ 頁頭「發布」。
2. 「我的社區近況」→ 新增：中文標題「灣仔海濱週末市集」、英文標題；中英正文各兩三句 → 提交。
3. 操作枱切「三級審核人員」→「待審核」→「社區近況」→「通過」。
4. 回公開「社區近況」→ 打開剛發佈的條目，指出發佈時間與雙語。

**這段講什麼**：發佈者不是管理員；區議員只能寫本區；對外文字要先審核；審核通過才出現在公開欄。

---

### S8 管理員（15:50–18:40）

**畫面**：操作枱切「系統管理員」。

> Configuration is a state machine, not a form: draft, not started, voting, closed, ended, confirmed. Each step is deliberate.
>
> Before voting starts, the administrator confirms the candidate list. The system refuses to open the ballot while applications are still pending.
>
> After voting, the result is confirmed and roles are assigned with an expiry date. The snapshot is kept even if the account's role changes later.
>
> Results are published only when the administrator says so.

**操作**：

1. 操作枱「身分」→「系統管理員」→ 頁頭「選舉」。
2. 打開「立法會換屆選舉（灣仔區）」→「確認參選人」→ 確認 →「開始投票」。
3. 返回列表，打開「行政長官選舉」→「截止投票」→「結束這一場」。
4. 「確認結束並賦予類別」→「加一個帳戶」：帳戶編號填便條上「行政長官」替身的號碼、類別「行政長官」、有效期 `2027-12-31` →「確認賦予」→ 二次確認。
5. 操作枱「資料」→ 行政長官那張卡的「合計與公佈」→「公佈結果」。
6. 打開公開的行政長官場次：合計出現，「確認時賦予的類別」出現（公佈後才出現）。

**這段講什麼**：狀態只能順序推進；參選人未確認不能開票；結束與賦權在同一事務；賦權有期限、留快照；公佈結果由管理員決定。

---

### S9 收尾（18:40–20:00）

**畫面**：管理頁「操作記錄」→ 緩慢滾動最近十幾條。

> Under the surface: React, Express, MySQL, three containers; every rule lives on the server.
>
> The application's database account cannot update or delete a cast ballot or an audit record. And fifty-six automated checks run against the real database and a real browser.
>
> The point is not a prettier form. It is a cycle where every actor sees only what they should, and every decision leaves a record.

**操作**：停在首頁，鼠標移開，靜幀兩秒。

**這段講什麼**：技術棧與服務端規則；數據庫權限保證選票與記錄改不了；56 條自動驗收；收在一句話上。

---

## 五、錄製提示與備用方案

- **加載慢**：先排練一遍把頁面緩存熱起來；切頁用剪輯，不要錄等待。
- **智方便**：二維碼十分鐘過期；確認頁提前一分鐘開好。方法 A 的複製步驟不要入鏡。
- **驗證碼**：操作枱「本頁」只在當前頁有表單時顯示；找不到就收起再展開一次。
- **操作枱身份**：每次切換都會建立新的替身帳戶，不會改真實帳戶；鏡頭裡說明這是課程用的本機工具層，正式上架會整層刪除。
- **說錯**：停下來重說這一句，剪輯時接上；不要整段重錄。
- **超時**：砍 S7；再不行把 S4 壓到 1 分鐘，只展示二維碼與確認頁。
- **必須保留的四件事**：一次完整投票與查回、一次審核通過、確認參選人與開始投票、結束與公佈結果。

## 六、錄完之後

1. 用操作枱全局重置，再按四場預設重建，留着給同學試玩（見 `docs/tester-guide.md`）。
2. 不要把錄影用的臨時帳戶與驗證碼寫進報告。
3. 如果演示中發現產品問題，記下畫面與步驟，回來開一條測試再修。
