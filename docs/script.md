# 講稿（中英對照 · 每頁先英文、後中文）

正式演示用英文，中文放在後面作對照與校稿。
每頁標了建議秒數；一句一行，句與句之間空一行，方便照著念。
括號裡是動作提示，不必念出來。
08 之後有分鏡的頁，每一段都先說「這一段在做什麼」，再說「它對應哪個設計」。

---

## 01 · 封面（30 秒 · 0:00–0:30）

**EN**
Good morning. This is the Election Management and Voting System.

It is one service built from four core modules: accounts and sign-in, profile and verified changes, configuration and publishing, ballots and reading back.

Review and audit are not separate modules; they run through all four.

I will go through the problem, the requirements, the design, the running system, and what we learned.

**中**
早安，這是「電子選舉管理與投票系統」。

它是一套服務，由四個核心模組組成：帳戶與登入、個人資料與更改、配置與發布、投票與查閲。

審核與操作記錄不是獨立模組，而是貫穿在這四塊裡。

接下來我會講問題、需求、設計、跑起來的系統，以及我們學到什麼。

---

## 02 · 為什麼要做這套系統（75 秒 · 0:30–1:45）

**EN**
Let me start with why this exists.

Election day is one day; everything around it takes weeks.

Today that work is scattered — a page for registration, a PDF for the register, a notice board for a poll, a phone call when something changes.

A resident has to remember which page holds what, and the office has to keep all of it in step by hand.

So we did not build a voting box with a website on top.

We built one place: one account, one identity, and the whole cycle inside it.

Register, stand for office, be reviewed, read the notices, vote, and check your own record — without leaving the same service.

That is the benefit, in three words: more accurate, because one identity and one record follow the person through every step.

Faster, because nothing waits for a counter to open.

And used far more often, because a District Councillor can ask the street a question between elections, not once every four years.

Voting is the moment. The system is everything around it.

**中**
先說為什麼要做這套東西。

投票只是一天，但圍著它的工作要花幾個星期。

今天這些工作是散的——登記在一個頁面、名冊是一份 PDF、投票通知貼在告示板、資料改了靠電話通知。

市民要記住哪一頁有哪一樣，選舉事務處要靠人手把這些東西對齊。

所以我們不是做一個「加上了網頁的票箱」。

我們做的是一個地方：一個帳戶、一個身分，整個週期都在裡面。

登記、參選、被審核、看公告、投票、查自己的紀錄——全部不用離開同一個服務。

好處用三個詞說：更準，因為同一個身分、同一份紀錄跟著人走完每一步。

更快，因為不用等票站開門。

也更常被用到，因為區議員可以在兩次選舉之間問街坊一個問題，而不是四年才問一次。

投票是那一刻；這套系統是它周圍的一切。

（指左邊「今天」那一列，再指右邊「本系統」那一列。）

## 03 · 兩套帳戶與使用者（50 秒 · 1:45–2:35）

**EN**
Before the features, the accounts, because everything else depends on who is signing in.

There are two kinds of account, and they never mix.

A resident account votes, reads its own record, and can apply to stand.

A reviewer account is graded one to three, and a higher level includes the lower ones.

Public office is one group now, and a District Councillor only acts inside the district.

The system administrator is separate: no real name, every review level.

In the design, one account holds one group at a time.

**中**
在講功能之前先講帳戶，因為其他一切都取決於誰在登入。

帳戶分兩類，兩者不混用。

市民帳戶可以投票、查閲自己的紀錄，也可以申請參選。

審核帳戶分一至三級，高一級包含低一級。

公職現在是一組，區議員只在所屬區內行事。

系統管理員獨立：不填實名資料，擁有全部審核權限。

在設計上，一個帳戶同一時間只持有一個組別。

---

## 04 · 功能需求（65 秒 · 2:35–3:40）

**EN**
Now the functional requirements.

We did not write a list of forty screens; we split the work into four core modules.

The first is identity: accounts and sign-in. One person, one account, three ways in — and it is the only place that knows who you are.

The second is change: profile and verified changes. What may change at once, and what has to wait for a human to approve it.

The third is setting: configuration and publishing. The office opens a poll, fixes the rules, publishes notices, and every action lands in a record.

The fourth is the vote itself, and reading it back: one screen, one submission, one receipt, one person's own record.

Review, audit and the policy summary are not a fifth module — they run across all four.

Each module answers one question: who are you, what changed, what is open, and what did you choose.

That is also the order you are about to see.

**中**
接著講功能需求。

我們沒有列四十個畫面，而是把工作拆成四個核心模組。

第一個是身分：帳戶與登入。一個人、一個帳戶、三條門路，而這裡是唯一知道你是誰的地方。

第二個是改變：個人資料與更改。哪些可以當場改，哪些要等人審過。

第三個是設定：配置與發布。選舉事務處開場次、定規則、發公告，每一個動作都落在一條記錄裡。

第四個是投票本身，以及查回來：一屏、一次提交、一張收據、只看得到自己那一張。

審核、操作記錄、政策總結不是第五個模組——它們貫穿在這四塊裡。

每一個模組回答一個問題：你是誰、改了什麼、現在開了什麼、你選了什麼。

這也是接下來要看的順序。

## 05 · 非功能需求（55 秒 · 3:40–4:35）

**EN**
Alongside the functional requirements, we wrote the non-functional ones — the qualities the system has to hold.

This table is what we promised, and what each one buys.

Nobody, including the office, can see who voted for whom.

Any change to a ballot leaves a mark, and the mark cannot be edited away.

There is no second identity store to leak, because we reuse what the government already verified.

On a shared computer, the next person cannot continue as you.

And the ballot works without a mouse, and without telling colours apart.

**中**
功能需求之外，我們也寫了非功能需求，也就是系統必須守住的品質。

這張表是我們承諾的品質，以及每一條換來了什麼。

沒有人，包括選舉事務處，能看到誰投了給誰。

選票上的任何改動都會留下痕跡，而且改不掉。

沒有第二個身分資料庫可以洩漏，因為我們沿用政府已經核實過的資料。

在共用電腦上，下一個人不能接著你的身分用。

而且不用滑鼠、看不清顏色也能投。

---

## 06 · 結構與選型（60 秒 · 4:35–5:35）

**EN**
Those requirements fixed how it is built.

A request comes in at the browser, passes a web container, then the interface service, then the database.

Three outside services sit behind the interface layer: iAM Smart, reCAPTCHA, and the summary model.

TypeScript on both sides, so the same rule is written once.

MySQL 8.4 with hand-written SQL, so the queries stay visible in review.

Docker Compose, so the three parts start together on any machine.

**中**
前面那些需求，決定了它怎麼被建起來。

請求從瀏覽器進來，經過網頁容器、接口服務，最後到資料庫。

三個外部服務都掛在接口層後面：智方便、reCAPTCHA、摘要模型。

前後端都用 TypeScript，同一套規則只寫一次。

MySQL 8.4 加手寫 SQL，查詢在審閲時看得見。

Docker Compose，三部分在任何一台機器上一起啟動。

---

## 07 · 用例總圖（65 秒 · 5:35–6:40）

**EN**
Here is the whole system as a use case diagram, drawn the standard way.

Six actors, all outside the system boundary.

A resident registers, signs in, votes, reads their own choice, and checks a registration.

Standing for office adds an application; public office and District Councillors can publish.

Reviewers handle submissions; the administrator configures elections and grants groups.

Three steps are pulled in: verifying phone and email, the machine check, and iAM Smart.

The note on the right says what is out of scope: this does not replace voting at a station or the count, does not handle resignations, and does not disburse funding.

**中**
這是整張用例圖，按標準畫法。

六個參與者，全部在系統邊界之外。

市民登記、登入、投票、查閲自己的選擇，並核對登記。

參選多一道申請；公職與區議員可以發布。

審核人員處理提交；管理員配置選舉、賦予組別。

三個步驟被拉進來：驗證電話與電郵、人機驗證、智方便。

右邊那句寫的是範圍之外：不代替票站投票與點票、不處理辭職任命、不發放選舉經費。

---

## 08 · 帳戶與登入（90 秒 · 6:40–8:10）

（五段分鏡：01 註冊、02 密碼登入、03 智方便首次登記、04 掃碼後綁定、05 智方便登入。每段先說「在做什麼」，再說「設計在哪」。）

**EN**
Now let us watch the account flows, one segment at a time.

Segment one is registration: identity, contact, address, then a password, and six rules turn green before the button opens.

The design point is that a password is judged before it leaves the page, so a weak one is never sent.

Segment two is password sign-in on a browser that has not been seen before: the password alone is not enough, one more code is required.

The design point is that a stolen password is not a session.

Segment three is the first registration through iAM Smart: the scan brings eight fields back, and only a password is typed.

The design point is that the four identity fields are locked, so nobody can claim to be someone else.

Segment four is a number that is already registered but not yet linked: the page asks whether to bind, instead of refusing.

The design point is that we already hold the identity, so refusing would only make the person type it all again.

Segment five is signing in by scan alone, with no HKID typing.

**中**
現在一段一段看帳戶的流程。

第一段是註冊：身分、聯絡、住址，然後設密碼，六條規則全綠按鈕才開。

設計重點是密碼在離開頁面之前就被判斷，弱密碼不會送出。

第二段是在沒見過的瀏覽器上用密碼登入：只有密碼不夠，還要多一個驗證碼。

設計重點是偷到的密碼不等於一個工作階段。

第三段是用智方便首次登記：掃碼帶回八項資料，只打一個密碼。

設計重點是四項身分資料上鎖，沒有人能冒認別人。

第四段是號碼已註冊但尚未綁定：頁面問要不要綁定，而不是直接拒絕。

設計重點是身分資料本來就在我們手上，拒絕只會讓本人重新輸入一次。

第五段是只靠掃碼登入，完全不用打身分證。

（切到 04 時停一下，讓觀眾看清「先問一句」與「只補密碼」。）

---

## 09 · 個人資料與更改（75 秒 · 8:10–9:25）

（三段分鏡：01 改姓名、02 改住址、03 即時生效不能回頭。每段都說清楚「為什麼要審」或「為什麼不用審」。）

**EN**
Next, the profile, and what is allowed to change.

Segment one is a change of name: a new name plus a proof, and the old name stays on screen, marked pending.

The design point is that the display never pretends a change is done while a reviewer still has it.

Segment two is a change of address: same rule, plus one more — an approved address also picks the constituency the person votes in.

The design point is that the address and the review record are written in the same transaction, so they cannot disagree.

Segment three is the opposite case: binding an iAM Smart account takes effect at once and cannot be undone.

The design point is that we separate what needs a human from what only needs a password.

**中**
接著是個人資料，以及什麼可以改。

第一段是改名：新名字加一份證明，舊名字留在畫面上標為待審。

設計重點是：審核人員手上還有這份申請時，畫面不會假裝已經改好。

第二段是改住址：同樣要證明，而且多一件事——通過的住址同時決定這個人在哪一區投票。

設計重點是住址與審核記錄在同一個事務裡寫入，兩者不會對不上。

第三段是相反的情況：綁定智方便帳戶當場生效，而且不能撤回。

設計重點是我們把「要人判斷的」和「只要一個密碼的」分開。

（切到 03：這一段沒有審核這一步。）

---

## 10 · 配置與發布（90 秒 · 9:25–10:55）

（四段分鏡：01 開設場次、02 更改設定、03 發布公告、04 操作記錄。每段說「誰在做、做了什麼、留下什麼」。）

**EN**
Now the administrative side: configuration and publishing.

Segment one is opening a poll: title, category, the two windows, the options, saved as a draft.

The design point is that a draft is not visible to voters, so an unfinished poll is never half-open.

Segment two is changing one setting at a time, effective on confirmation.

The design point is that every risky action is confirmed twice, so a mis-click cannot change who may vote.

Segment three is publishing a notice: written and published in one go, and after that it cannot be edited.

The design point is that a public statement should not quietly change after people have read it.

Segment four is the record of actions: every change above lands in a row that cannot be edited or deleted.

The design point is that the record answers one question later — who changed this, and when.

**中**
現在看行政那一邊：配置與發布。

第一段是開設場次：標題、類別、兩個時段、選項，存成草稿。

設計重點是草稿不給選民看到，所以沒有做完的場次不會半開著。

第二段是一次改一項設定，確認後立即生效。

設計重點是每個風險動作都要二次確認，一次誤按改不了「誰能投」。

第三段是發布公告：寫完即公開，公開之後不能再改。

設計重點是對公眾說過的話，不該在別人讀過之後悄悄改掉。

第四段是操作記錄：上面每一個改動都寫進一條不能改、不能刪的記錄。

設計重點是這條記錄日後只回答一個問題——誰在什麼時候改了它。

---

## 11 · 投票與查閲（90 秒 · 10:55–12:25）

（四段分鏡：01 進入選票、02 選人、03 確認提交、04 我的選擇。每段說「畫面上看到什麼」與「背後擋住什麼」。）

**EN**
Then the part everyone came for: voting.

Segment one is entering the ballot: from the poll list, through one machine check, into a single screen.

The design point is that the check happens before the ballot opens, and the permission is good for one submission only.

Segment two is choosing: one click selects a row, and when the limit is reached the rest are given up.

The design point is that the rule is enforced on screen, so a voter cannot submit more than allowed.

Segment three is confirming: a dialog lists the names, and the receipt carries a code.

The design point is that the ballot is insert-only — the application account can add a row but cannot change or delete one.

Segment four is reading it back: the last four digits of the HKID show only your own ballot.

The design point is that the office sees totals, and there is no endpoint that returns one person's choice.

**中**
然後是大家最在意的那一段：投票。

第一段是進入選票：從表決列表，過一次人機驗證，進到一屏。

設計重點是驗證在選票打開之前完成，而且這張通行證只夠提交一次。

第二段是選人：點一下選中一行，到上限之後其餘就放棄。

設計重點是規則在畫面上先執行，選民不可能送出超過上限的票。

第三段是確認提交：彈窗列出名字，收據上帶一個編號。

設計重點是選票只插入——應用帳戶能加一行，但改不了、也刪不了。

第四段是查閲：用身分證後四位，只看得到自己那一張。

設計重點是選舉事務處只看得到合計，沒有任何接口能取某一個人的選擇。

---

## 12 · 驗證（100 秒 · 12:25–14:05）

（四段分鏡，每一段都是當天真跑過的紀錄。先說「測什麼」，再說「結果對不對得上」。）

**EN**
After building, the question is how we know it works.

Each row here is one real run, against the system as it stands.

Segment one tests a state: an account registered but never checked at a counter tries to vote.

The result is that the ballot is refused, and the page names the step to finish first.

Segment two tests a new browser: before the session opens, one more code is required.

Segment three tests the lock: three wrong passwords in a row, the door closes with a time, and it stays closed when you come back.

Segment four tests reopening a poll you already voted in: the button says submitted, and the database still holds one row.

The other forty-two cases are written down but carry no dated run; in the test file they are expectations, not results.

**中**
做完了之後，問題是我們怎麼知道它真的能用。

這裡每一行，都是對著現在的系統真的一次執行。

第一段測一個狀態：已註冊但未在櫃枱核對的帳戶去投票。

結果是開票被擋，頁面指出要先完成哪一步。

第二段測新瀏覽器：在進入之前，要多輸入一次驗證碼。

第三段測鎖定：連續三次錯密碼，登入被停用並寫出時刻，重新進來仍然停用。

第四段測重開已投過的場次：按鈕顯示已提交，資料庫裡仍然只有一行。

其餘四十二條用例寫好了，但沒有帶日期的執行紀錄；在測試文件裡它們是預期，不是結果。

---

## 13 · 演化（70 秒 · 14:05–15:15）

**EN**
Finally, what changed after we had already defined it.

Four things we defined once, and then decided again.

The three public-office groups became one, because three sets of checks meant three places to miss.

The micro-poll quota moved from the account to the publisher, because the limit was always meant for whoever starts a poll.

A registered but unlinked iAM Smart number now asks before refusing.

Granting a group deletes the old row first, so one account never holds two.

All four changed a definition, not a screen — which is why the numbered documents changed first, and the code second.

**中**
最後，是那些定義過之後又改掉的地方。

四件事，我們先定義過，後來又改過。

公職三款並成一款，因為三套判斷就有三處會漏。

微投票名額從帳戶改成按發布者算，因為要限制的一直是發起的人。

已註冊但未綁定的智方便號碼，現在會先問一句再決定。

賦予組別時先刪舊列，所以一個帳戶不會同時持有兩個。

這四條改的都是定義，不是畫面——所以先改編號文件，再改代碼。

---

## 14 · 謝謝（20 秒 · 15:15–15:35）

**EN**
That is the system: four modules, one account, one submission, and a record that stays.

Thank you. Questions are welcome, including about the parts we have not built yet.

**中**
這就是這套系統：四個模組、一個帳戶、一次提交，和一條留得住的記錄。

謝謝。歡迎提問，包括我們還沒做完的部分。

---

## 現場提醒

- 全屏：按 `P` 進演講模式，對話框裡點「進入全屏」；或直接 F11。
- 投影機跟不上時按 `B` 關動畫。
- `ppt/gif` 共約 40 MB，用 `file://` 打開首屏要等幾秒，提前開好再切過去。
- GIF 是錄好的，現場不需要開系統；被問到細節再開 `localhost:5173`。
- 分鏡切換與講稿順序一致：08 五段、09 三段、10 四段、11 四段、12 四段。
- 如果時間只剩十分鐘：04、05、06 各保留前兩句，07 只講範圍之外那句，其餘不動。
