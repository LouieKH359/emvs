# 電子選舉管理與投票系統

**Election Management and Voting System (EMVS)**

| 項目 | 內容 |
|---|---|
| 系統代號 | EMVS |
| 業務主管 | 選舉事務處 |
| 法定框架 | 選舉管理委員會 |
| 版本 | 0.31 |
| 日期 | 2026-12-03 |

## 1. 目的

本系統供選舉事務處辦理香港選舉業務。系統以網頁提供服務，合資格人士無須下載或安裝獨立應用程式，以瀏覽器即可使用，從而降低參與門檻。

## 2. 適用範圍

系統以同一套配置辦理行政長官選舉、立法會選舉、區議會選舉及社區民意微投票。類別由辦理人員在建立該項選舉時設定。

社區民意微投票供行政長官、立法會議員、區議員及政府官員就本地民生議題向選民發起表決。其結果供參考，不產生法定當選。

## 3. 帳戶與登入

使用者可註冊帳戶，或以「智方便」（iAM Smart）登入。兩種方式建立的是同一種帳戶。以智方便登入可直接建立帳戶。已經註冊的帳戶可再綁定智方便。綁定成功後不能解除。

註冊須設定密碼。密碼登入使用香港身份證號碼和密碼，不能用手提電話或電郵登入。某個瀏覽器首次以密碼登入時，若已有驗證過的手提電話或電郵，須再完成一次驗證碼，兩種都有時由使用者選擇。密碼連續錯誤三次後，密碼登入頁停用三十分鐘，頁面予以說明。每次錯誤之後，頁面顯示已經連續錯誤幾次、再錯幾次就會停用；停用期間顯示停用到哪一刻。停用的是這一頁，不是整個帳戶。已綁定智方便的一般帳戶在這三十分鐘內仍可掃碼登入。智方便登入成功，不清除密碼連續錯誤次數，也不提前結束這三十分鐘。密碼登入與智方便登入分開計算，以免他人繼續試探密碼。系統管理員不能使用智方便，只能等待自己的登入頁恢復。已登入後連續十五分鐘沒有操作，就結束該次登入。

英文姓名必須填寫。身份證上有中文姓名的，中文姓名亦須填寫。身份證上沒有中文姓名的，可作聲明後不填。性別只可選擇男或女。系統以外的姓名均用帳戶上的姓名，不另設公開名稱。更改中文或英文姓名須提交證明，經審核人員同意後才生效。

智方便登入時，系統展示二維碼。智方便登入頁和註冊頁可以返回登入。出示二維碼的頁面留在原地，並顯示已經掃描。確認頁另行開啟，只供確認身份，不顯示本系統的頁頭、頁腳或導覽。身份證號碼、姓名、性別及出生日期由智方便提供，使用者不能修改。手提電話、電郵、住址及所屬區亦按智方便存有的資料帶入，使用者可以修改；帶入的手提電話和電郵視為已經驗證，使用者改過的那一項須重新驗證；改過住址或所屬區的，須經審核人員核對。密碼仍由使用者設定，可以稍後補充。身份證號碼尚未註冊的，建立帳戶並登入；上述資料在投票或申請參選前必須填妥。身份證號碼已經註冊且已綁定的，登入該帳戶。身份證號碼已經註冊但尚未綁定的，確認頁說明該號碼已經註冊，並詢問是否把智方便綁定到該帳戶；本人確認，身份證號碼相同，且該智方便身份沒有綁在別的帳戶上，綁定成功後登入該帳戶。本人不確認的，不會登入，亦不會另開帳戶。

系統管理員是獨立帳戶，不填寫身份證號碼、姓名、性別、出生日期、電話、電郵或住址，亦不能綁定智方便。管理員以帳戶名稱和密碼登入。該入口不在公開登入頁顯示，亦只在指定的內部網絡內可用；在其他網絡位置，該入口不顯示登入表單，亦不說明可用位置。管理員帳戶不能自行重設密碼，須由另一名系統管理員重設。同一人可以另有一個一般帳戶，系統不把兩個帳戶當成同一個人。系統管理員負責發布選舉、公告及選民登記核對，確認參選人，並可按姓名或身份證號碼查找一般帳戶、糾正資料。系統管理員擁有全部審核權限，不能發布社區民意微投票，不能投票，亦不能申請參選。區議員、立法會議員、行政長官及政府官員由管理員賦予給一般帳戶。審核級別加在一般帳戶上，分為三級，高一級包含低一級的全部審核：一級審核住址和改名，二級另加參選申請，三級另加社區近況，以及非系統管理員提交的微投票文字和特別公告。帶有審核級別的帳戶不能申請參選。

一般帳戶上的功能組別決定該帳戶可以發布什麼。一個帳戶同一時間只持有一個功能組別：審核級別、政府官員組三款中的一款、或區議員，三者互相排斥；賦予其中任何一項時，移除該帳戶原有的組別。政府官員組包括行政長官、立法會議員及政府官員三款，三款功能相同，只有身份名稱、頁頭顏色及職位顯示不同；同一帳戶只能持有其中一款，賦予一款時移除另外兩款。政府官員組三款及區議員都可以申請行政長官選舉、立法會選舉及區議會選舉；帶審核級別的帳戶不能申請任何參選。參選獲准只表示成為該場參選人，不取消原有組別。政府官員組三款及區議員都可以發布社區民意微投票，每個帳戶同時最多兩個，只計尚未結束、尚未確認和尚未取消的場次；區議員只發布所屬區的微投票。賦予政府官員組時，管理員須填寫職位並設定有效期；行政長官及立法會議員兩款的職位由系統填入，政府官員款由管理員填寫職位名稱。職位在帳戶的對外身份顯示。有效期屆滿後，該帳戶的發布功能全部暫停，可以投票及查閲，須待管理員續期或移除；續期由處理當天起算。

更改帳戶類別、糾正個人資料、推進或取消選舉、更改已發布的公告，以及審核通過、退回或拒絕，都須再確認一次才生效。這些操作記入操作記錄。系統管理員可以查閲該記錄。記錄不能修改，也不能刪除。

使用者申請參選時，自行填寫政綱、照片及聯絡方式。姓名用帳戶姓名。聯絡電話及聯絡電郵在申請表重新填寫。照片須為彩色正面免冠近照，JPEG 或 PNG，不超過 2 MB，寬度不少於 600 像素，高度不少於 800 像素。審核同意後，資料才生效。政綱的繁體中文不得超過 2000 個字符，英文不得超過 8000 個字符。審核通過前可以修改。通過後再修改，須重新審核；新文本通過前，原有政綱仍然顯示，通過後即被取代。提交人可以把政綱下架。審核通過後、投票開始前，參選人可以撤回。不獲通過須附理由。退回後可以修改並再次提交，以往各次提交均予保留。拒絕後不能就同一場再次申請。

行政長官選舉的參選人須年滿四十歲。立法會選舉及區議會選舉的參選人須年滿二十一歲。年齡按該場投票開始日計算，同一場使用同一個日期。

## 4. 投票

管理員為每項選舉設定可投票的人數、投票時間、進入投票頁後的時限，以及按地區、年齡、性別決定誰可以投票。每名合資格帳戶可投的票數按該項設定。票數多於一票時，須投給不同的候選人。選定後須再確認一次才提交，提交後不得更改。

開放參選的項目，系統管理員須在參選申請全部處理完畢後確認參選人。確認之後，投票才按所定開始時間開始；尚未確認的，開始時間到了也不開始。可選人數多於一並且允許空白票時，選票頁可以一次放棄尚未選出的名額，那些名額記為空白。

區議會選舉按地方選區進行，選民只可在獲分配的地方選區投票。

管理員可為一場表決列出可以投票的帳戶，以及不得投票的帳戶。兩份名單都沒有帳戶時，誰可以投票仍按該場已公佈的地區、年齡、性別和其他資格。指定名單上有帳戶時，該帳戶須在名單上，並同時符合那些資格。在排除名單上的帳戶不得投票。同一帳戶不能同時寫在兩份名單上，這種配置不能保存。若資料中已經同時出現，該帳戶不得投票，並只向本人說明其在排除名單上。名單不代替其他資格，也不用來決定誰可以申請參選。

使用者填寫住址時，先選擇十八區之一，再填寫室、樓、座、大廈名稱、屋苑名稱，以及門牌號數及街道名稱。室、樓、座和屋苑名稱可以留空。大廈名稱與街道至少填一項。審核人員核對後，在該區的地方選區中指定一個。更改住址即同時更改所屬的區，並須上載證明。證明接受 PDF、JPEG 或 PNG，每個檔案不超過 5 MB，一次最多三個。審核未通過的，不能在按區或按地方選區決定資格的選舉或微投票中投票。

選民登記核對時，使用者查看現有資料。姓名、身份證號碼、性別和出生日期不能在這裡修改。資料無誤就確認。電話或電郵有改動的，驗證碼通過後生效。住址有改動的，按更改住址處理。

未登入的首頁列出公告、最近的社區近況，以及各項選舉和微投票的時間與狀態。社區近況由行政長官、立法會議員、區議員或政府官員撰寫，說明近期為社區所做的事；區議員只可撰寫所屬區。近況可以說明一項已公佈結果的微投票其後如何落實。標題與正文須中英齊備，審核通過後才顯示。未登入人士可以閲讀，不能投票或申請參選。

頁腳提供無障礙說明。主要操作可用鍵盤完成，狀態除顏色外有文字說明。本系統不聲稱已通過某一級無障礙認證。

審核人員處理申請時，可以看到該人的身份資料和曾任行政長官的記錄，看不到選票。系統不因連續兩屆行政長官而自動拒絕，由審核人員決定。

使用者點選參與投票時，系統進行人機驗證。通過後方可投票。

選民可再次查閲自己已提交的選擇，查閲前須輸入身份證號碼後四位。其他人士，包括系統管理員，不能查閲某一帳戶的選擇。管理員可查閲合計票數。

投票結束後，管理員先結束該項選舉，再確認將所定類別及時限賦予指定帳戶。票數不會自動更改帳戶類別。確認之後，若該場原已讓投完票的人看到票數或百分比，則繼續如此顯示。場次預設不向投完票的人顯示合計；管理員可在場次設定中開啟。管理員另行公佈結果後，所有人才能看到各選項合計，以及這次確認賦予的類別、帳戶和時限。

已提交的選擇只可新增，不可修改或刪除。每張選票保存一條校驗值，用來發現保存後的選擇是否被改動。校驗只報告有沒有對不上，不顯示任何帳戶的選擇。

管理員可發布選民登記核對並設定填寫期限，亦可發布公告。

行政長官、立法會議員、區議員及政府官員可發布社區民意微投票。區議員只可發布所屬區的微投票。立法會議員在一項微投票確認或取消之前，不能同時再發布另一項。發布者可以改期、提前截止、結束或取消自己發布的微投票，不能處理別人的項目。這些操作須再確認一次，並記入操作記錄。投票截止之後，若把截止時間改到尚未到達的時刻，投票重新開放。已經結束、已經確認或已經取消的，不能這樣重新開放。已登入人士可查閲其他區的微投票，不可在其中投票。

系統不提供人工智能政策總結。

註冊須填寫英文姓名、香港身份證號碼、性別、出生日期、手提電話、電郵、住址、所屬區及密碼。香港身份證號碼分英文字母、六位數字及括號內校驗碼填寫。括號內須為正確校驗碼。密碼須輸入兩次，兩次必須相同。密碼至少八個字符，並須同時包含一個英文大寫字母、一個英文小寫字母、一個數字，以及一個不是英文字母也不是數字的字符。系統只保存哈希。註冊頁逐項顯示這些條件，每滿足一項即以綠色標示，全部滿足後才可提交。手提電話及電郵須輸入驗證碼並確認後，該步才完成。驗證碼不在選民頁面顯示。身份證上有中文姓名的亦須填寫。性別與出生日期此後不可由使用者更改。住址及所屬區經審核後才生效，審核通過時一併指定地方選區。個人資料中的身份證號碼預設遮蓋，本人點選後才完整顯示。

未登入人士可在首頁閲覽公告，以及已審核並且未下架的政綱，不能投票或申請參選。查閲本人選擇時，身份證號碼後四位連續三次錯誤，五分鐘內不能再試。

發布社區民意微投票的人，於發布時設定誰可以投票，包括可投票地區。區議員的可投票地區為其所屬區。行政長官、立法會議員及政府官員可自行限定地區。不在可投票地區內的已登入人士可以查閲該項微投票，不可在其中投票。

系統界面提供繁體中文與英文，預設為繁體中文。公告、選舉標題與說明、議題選項及政綱，須同時備妥兩種語文方可提交。系統管理員發布的公告、選舉標題與說明、議題選項，提交後即視為已經審核。其餘文字經審核通過後才對外顯示。

系統以 Google reCAPTCHA 在參與投票時核實操作。系統保障選民私隱，並維持投票過程真實、公正及資料防竄改。

## 5. 官方接入

系統接入智方便，以掃碼登入。系統按選舉事務處的選民登記安排，在管理員所定期間內收集核對資料。

## 6. English

The Election Management and Voting System (EMVS) is used by the Registration and Electoral Office to conduct electoral business in Hong Kong, within the statutory framework of the Electoral Affairs Commission.

The system is a website. People use it in a browser and do not install a separate application.

One configuration model covers the Chief Executive Election, the Legislative Council Election, the District Council Election, and community opinion polls. An administrator sets the category when creating the poll. Community opinion polls are advisory and do not return a statutory winner.

Registration and iAM Smart sign-in create the same kind of account. An existing account may later be linked to iAM Smart. A completed link cannot be removed. Registration sets a password. Sign-in with a password uses the Hong Kong identity card number and the password. A mobile number or an email address cannot be used to sign in. The first password sign-in from a browser also verifies a mobile number or email address already checked on the account, and the person chooses which one when both exist. A signed-in session ends after 15 minutes without a new action.

A system administrator account is separate. It has an account name and a password, and it does not hold an identity-card number, a personal name, sex, date of birth, a mobile number, an email address or a residential address. The administrator signs in with the account name and password. That entrance is not shown on the public sign-in page. A person may also hold an ordinary account. The system does not treat the two accounts as the same person. The administrator account cannot vote or apply to stand, and it can perform every review. Review authority on an ordinary account has three levels. A higher level includes every review a lower level can do. Level one reviews addresses and changes of name. Level two also reviews candidacies. Level three also reviews community updates, and micro-poll text or special notices submitted by someone who is not a system administrator. An account with any review level cannot apply to stand.

The English name is required. A Chinese name is required when the identity card bears one. A person whose card has no Chinese name may say so and leave it blank. Sex is either male or female. The account name is the name shown for the person. A change of name takes effect only after the person submits evidence and a reviewer approves it.

iAM Smart sign-in shows a QR code. The page that shows the code stays in place and shows that the code has been scanned. The confirmation page opens separately and only asks the person to confirm the identity. It does not show this system's header, footer or navigation. The identity-card number, name, sex and date of birth come from iAM Smart and cannot be edited. If the identity-card number is not yet registered, the system creates the account and signs the person in. The mobile number, email address, address and password may be completed later, and must be completed before voting or applying to stand. If the number is already registered and linked, the person is signed in to that account. If the number is already registered but not linked, the person is not signed in and no second account is created.

District Council member, Legislative Council member, Chief Executive and government officer are categories an administrator grants on an ordinary account. A system administrator is not one of those categories. A person may hold more than one category. A District Council member may also be a Legislative Council member. The Chief Executive and a government officer cannot both be held. Granting the Chief Executive removes any District Council member, Legislative Council member and government officer category. Granting a government officer removes any Chief Executive, District Council member and Legislative Council member category. An account that already holds Chief Executive or government officer cannot then receive a District Council or Legislative Council member category. Approval to stand adds the person as a candidate in that poll and does not remove existing categories. An ordinary account that holds a review level cannot apply to stand. A system administrator account cannot apply to stand. A person's other ordinary account is not refused because that person also holds an administrator account. The Chief Executive and a government officer cannot apply to stand in a District Council Election or a Legislative Council Election. A government officer also cannot apply to stand in the Chief Executive Election. A District Council member or a Legislative Council member may apply to stand in the Chief Executive Election. A system administrator cannot publish a community opinion poll.

Changing an account category, correcting personal particulars, advancing or cancelling a poll, changing a notice already on display, and approving, returning or refusing a review all take effect only after a second confirmation. Each such action is written to an operation record. A system administrator may read that record. The record cannot be changed or deleted.

A person who stands submits a manifesto, a photograph and contact details. The contact number and email address are entered again on the application and are separate from the account. The photograph is a colour, front-facing portrait in JPEG or PNG, at most 2 MB, and at least 600 pixels wide and 800 pixels high. A manifesto is at most 2,000 characters in Traditional Chinese and 8,000 characters in English. It may be edited before approval. An edit after approval is reviewed again; the manifesto already shown remains until the new text is approved and then replaces it. The author may withdraw the manifesto from display. After approval and before voting opens, the candidate may withdraw. A decision other than approval states the reasons. A returned application may be edited and submitted again, and each earlier submission is kept. A refused application cannot be submitted again for that poll.

A candidate in the Chief Executive Election must be at least 40 years of age. A candidate in the Legislative Council Election or the District Council Election must be at least 21. Age is calculated on the voting start date of that poll, so every applicant in the same poll is measured on the same day.

For each poll, an administrator sets how many choices an eligible account may cast, the voting period, the time limit after opening the ballot, and eligibility by district, age, and sex. The administrator may also list accounts that may vote and accounts that may not. When both lists are empty, eligibility stays with the conditions already published for that poll. When the list of accounts that may vote contains anyone, an account must be on it and must also meet those conditions. An account on the list of accounts that may not vote cannot vote. The same account cannot be placed on both lists, and that configuration cannot be saved. If the stored data already has both, the account cannot vote, and the person is told only that the account is on the list of accounts that may not vote. The lists do not replace the other conditions and do not decide who may apply to stand. Extra choices must go to different candidates. The choice is submitted only after a second confirmation and cannot then be changed. A District Council Election is tied to one geographical constituency. A voter votes only in the constituency assigned after the address is approved. The person chooses one of the 18 districts and fills in the flat, floor, block, building, estate, and street. The flat, floor, block and estate may be left blank. At least the building or the street is required. The reviewer assigns a constituency inside that district. Changing the address changes the district as part of the same review and requires evidence. Evidence may be a PDF, JPEG or PNG, at most 5 MB each and at most three files. Until approval, the person cannot vote in a poll whose eligibility depends on district or constituency. A forgotten password on an ordinary account starts with the identity-card number, then a code for a verified mobile number or email address on that account. A system administrator account cannot use that recovery. Another system administrator sets a new password. Three wrong passwords in a row disable the password sign-in page for 30 minutes, and the page says so. The account itself stays open. An ordinary account already linked to iAM Smart can still sign in by scanning during those 30 minutes. That sign-in does not clear the wrong-password count and does not end the 30 minutes early. Password sign-in and iAM Smart stay separate, so a person trying passwords cannot use an iAM Smart sign-in to continue. A system administrator cannot use iAM Smart and waits until that sign-in page is available again.

The home page lists notices, recent community updates, and the time and status of each poll for anyone who is not signed in. A community update is written by the Chief Executive, a Legislative Council member, a District Council member or a government officer, and describes recent work for the community. A District Council member writes only for their own district. An update may explain how a published micro-poll result was followed up. The title and text must be in both languages and are shown only after review. A person who is not signed in may read them and cannot vote or apply to stand. A reviewer handling an application can see that person's identity particulars and any earlier Chief Executive category, and cannot see ballot choices. A further Chief Executive candidacy is not refused automatically. The reviewer decides.

The footer includes an accessibility note. Main actions can be completed with a keyboard, and a status has text as well as colour. The system does not claim a formal accessibility certification.

Registration asks for the person’s English name, Hong Kong identity card number, sex, date of birth, mobile number, email address, residential address, district and password. The identity card number is entered as the letters, six digits and the check character in brackets. The check character must match the number. The password is entered twice, and the two entries must match. It has at least eight characters and includes an uppercase letter, a lowercase letter, a digit, and a character that is neither a letter nor a digit. Only a hash is stored. The registration page lists each condition and marks it green as it is met. Submission stays closed until every condition is met. The mobile number and email address are complete after the person enters and confirms a verification code. The code is not shown on the voter’s page. A Chinese name is also required when the identity card bears one. A person publishing a community opinion poll sets who may vote, including the district. A District Council member’s poll stays in their own district. People signed in from outside that district may read the poll and cannot vote in it.

A person who is not signed in may read notices and approved manifestos that are still on display, and cannot vote or apply to stand. A human check runs when the person chooses to take part. Only a passed check opens the ballot. A voter may view their own submitted choice after entering the last four characters of their identity-card number. Three wrong attempts in a row block another attempt for five minutes. No one else, including a system administrator, can view that account’s choice. Administrators can view totals and can correct account particulars. They cannot change the identity-card number.

After voting, an administrator closes the poll and then confirms which account receives the configured category and period. Totals do not change an account category by themselves. Until the administrator publishes the result, totals stay visible only under the rule set for people who have already voted. After publication, everyone can see each option's total and the category, account and period confirmed for this poll.

A submitted choice can be added and cannot be changed or deleted. Each ballot stores a check value so a later change can be detected. The check reports only whether the record still matches. It does not show any account's choice.

The Chief Executive, a Legislative Council member, a District Council member, or a government officer may publish a community opinion poll. A District Council member publishes only for their own district. A Legislative Council member has only one such poll open until it is confirmed or cancelled. The publisher may change the dates, close early, end, or cancel that poll, and cannot do so for someone else's poll. Each of those actions is confirmed a second time and written to the operation record. If the deadline is moved to a time that has not yet arrived after voting has closed, voting opens again. A poll that has ended, been confirmed, or been cancelled does not reopen this way. A signed-in person may read another district’s poll and cannot vote in it.

An artificial-intelligence summary restates an approved manifesto and cites it. It does not rank candidates or recommend a vote. The person cannot later change the sex or date of birth entered at registration. An address and a district take effect after review. The identity-card number on a profile is masked until the person chooses to reveal it. The interface is in Traditional Chinese and English, and Traditional Chinese is the default. Notices, poll titles and descriptions, issue options, and manifestos must be submitted in both languages. Text published by a system administrator is treated as already reviewed. Other text is shown only after review. Where candidacy is open, voting does not start at the scheduled time until a system administrator has confirmed the candidates and every candidacy application has been decided. Where a poll allows more than one choice and also allows a blank ballot, the ballot can mark every remaining choice as blank in one action. Google reCAPTCHA runs when the person chooses to take part. The system protects privacy and keeps the poll authentic, fair, and resistant to tampering.

iAM Smart is the sign-in service. Voter-registration particulars are collected during the period an administrator sets.

## 7. 修訂

| 版本 | 日期 | 說明 |
|---|---|---|
| 0.1 | 2026-10-23 | 首份系統說明。 |
| 0.2 | 2026-10-23 | 帳戶、登入、管理員配置、查閲本人選擇、結果由管理員確認。 |
| 0.3 | 2026-10-24 | 微投票的發布權限、政策總結的界限、註冊資料與人機驗證。 |
| 0.4 | 2026-10-24 | 註冊欄位、電郵驗證，以及發布微投票時設定可投票地區。 |
| 0.5 | 2026-10-24 | 界面與對外文字均須繁體中文及英文；對外文字經審核後才顯示。 |
| 0.6 | 2026-10-24 | 手提電話驗證碼在註冊頁顯示並由使用者確認。 |
| 0.7 | 2026-10-24 | 密碼登入、姓名與改名、智方便綁定、參選資格、政綱修改及頁面能做的事。 |
| 0.8 | 2026-10-24 | 十八區與地方選區、智方便資料不可改、政綱字符上限、行政長官與議員不能兼任、密碼鎖定。 |
| 0.9 | 2026-10-24 | 賦予政府官員時移除議員。風險操作須再確認，並記入不能修改或刪除的操作記錄。 |
| 0.10 | 2026-10-24 | 身份證號碼登入、十五分鐘閒置、選民登記核對、住址分欄、審核時顯示身份。 |
| 0.11 | 2026-10-24 | 性別只可選擇男或女。 |
| 0.12 | 2026-10-24 | 確認後仍按原設定顯示合計。公佈結果後才公開。已提交的選擇不可改，並以校驗值發現改動。 |
| 0.13 | 2026-10-24 | 社區近況供市民查閲議員等近期所做的事，以及微投票結果如何落實。頁腳設無障礙說明。 |
| 0.14 | 2026-10-28 | 系統管理員為獨立帳戶。審核分三級並向下包含。投票開始前須確認參選人。年齡按投票開始日計算。管理員發布的文字視為已審核。 |
| 0.15 | 2026-10-28 | 發布者可處理自己的微投票。截止後延長截止時間會重新開放投票。這些操作記入操作記錄。 |
| 0.16 | 2026-10-29 | 密碼連續錯誤三次後，停用密碼登入頁三十分鐘。已綁定的智方便在這段時間內仍可登入。 |
| 0.17 | 2026-10-29 | 智方便登入成功不清除密碼錯誤次數，也不提前結束密碼登入頁的停用。 |
| 0.18 | 2026-11-02 | 一場表決可列出可以投票的帳戶和不得投票的帳戶。同一帳戶不能同時寫在兩份名單上。 |
| 0.19 | 2026-11-02 | 手提電話及電郵的驗證碼不在選民頁面顯示。使用者輸入並確認後，該步才完成。 |
| 0.20 | 2026-11-02 | 註冊密碼須輸入兩次。密碼至少八個字符，並須同時包含英文大寫、英文小寫、數字和一個特殊字符。 |
| 0.21 | 2026-11-02 | 註冊頁逐項顯示密碼條件。每滿足一項以綠色標示，全部滿足後才可提交。 |
| 0.22 | 2026-11-02 | 香港身份證號碼分三段填寫。括號內為校驗碼，須與號碼相符。 |
| 0.23 | 2026-11-03 | 公開登入頁只寫登入。系統管理員的登入入口不在該頁顯示。 |
| 0.24 | 2026-11-03 | 智方便二維碼頁留在原地並顯示已經掃描。確認頁另行開啟，不顯示本系統導覽。 |
| 0.25 | 2026-11-03 | 智方便登入頁和註冊頁可以返回登入。 |
| 0.26 | 2026-11-06 | 智方便一併帶入手提電話、電郵、住址及所屬區，使用者可以修改。系統管理員的登入入口只在指定的內部網絡內可用。 |
| 0.27 | 2026-11-06 | 政府官員組包括行政長官、立法會議員及政府官員三款，功能相同，須填職位並設有效期，屆滿暫停發布功能。智方便遇到已註冊但未綁定的號碼，詢問是否綁定。 |
| 0.28 | 2026-11-06 | 一個帳戶只持有一個功能組別，審核級別、政府官員組、區議員互斥。政府官員組三款及區議員都可申請三種選舉。微投票每個帳戶同時最多兩個。 |
| 0.29 | 2026-11-06 | 密碼登入頁在每次錯誤之後顯示已連續錯誤幾次、再錯幾次停用；停用期間顯示停用到哪一刻。 |
| 0.30 | 2026-12-03 | 合計預設不向已投完票的人顯示，管理員可在場次設定中開啟。場次到點自動進入投票中或已截止；未確認參選人的場次維持未開始。投票開始後只可改標題、說明及延長截止。確認時賦予的類別在公佈結果後才公開。 |
| 0.31 | 2026-12-04 | 取消人工智能政策總結；選舉頁不再提供這一節，系統也不再調用模型。 |
