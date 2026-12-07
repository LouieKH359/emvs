# 電子選舉管理與投票系統（EMVS）

**Election Management and Voting System** · COMP 3500SEF Group 48 · 2026

[English](README.md) · 繁體中文

面向香港公共選舉的網頁系統。選民可以用智方便或身份證號碼加密碼登入，完成登記核對、投票，並在核對自己身份後查閲自己的選擇；審核人員處理改名、住址、參選、社區近況和微投票文字的申請；系統管理員配置選舉、確認參選人、公佈結果，並查閲只增不改的操作記錄。系統覆蓋行政長官選舉、立法會選舉、區議會選舉，以及區議員就民生議題發起的社區民意微投票。

第一次使用？先看[測試者操作指南](docs/tester-guide.md)，或[20 分鐘示範路線](docs/demo-runbook.md)。

## 功能概覽

- **帳戶與身份**：一般帳戶註冊與登入、智方便掃碼、首次瀏覽器驗證碼、忘記密碼、連續錯誤鎖定；系統管理員獨立入口。
- **選民服務**：登記核對（電話、電郵、住址）、個人資料與證明文件、住址與改名審核、「我的選擇」。
- **選舉**：場次與投票規則配置、參選申請與三級審核、確認參選人、投票與人機驗證、合計與結果公佈、指定與排除名單。
- **發佈**：公告、社區近況、區議員與公職人員發起的微投票；發佈內容經審核後才公開。
- **治理與私隱**：三級審核、退回理由、二次確認、只增不改的操作記錄、選票只插入與校驗鏈、管理員看不到個別帳戶的選擇。
- **界面**：繁體中文與英文，響應式版面，鍵盤操作與無障礙說明。

## 技術棧

| 層 | 選擇 |
|---|---|
| 語言 | TypeScript |
| 運行時 | Node.js 24 |
| 網頁 | React、Vite、React Router、react-i18next |
| 接口 | Express，REST JSON，前綴 `/api/v1` |
| 數據庫 | MySQL 8.4、InnoDB、utf8mb4、手寫 SQL 遷移 |
| 會話 | express-session，httpOnly cookie，會話存 MySQL |
| 部署 | Docker Compose：web（nginx）、api、db |

## 目錄結構

```text
.
├── emvs/                 系統本體
│   ├── client/           網頁（含演示用操作枱 console/）
│   ├── server/           接口、業務規則、數據庫遷移
│   ├── shared/           前後端共用類型與地區資料
│   └── docs/             內層系統說明
├── docs/                 需求、設計、實現、測試、過程與會話記錄
├── report/               英文課程報告
├── ppt/                  網頁版演示稿
├── tools/                本機控制枱、測試腳本、演示數據腳本
├── compose.yaml          三容器交付
└── start.cmd             本機開發入口
```

## 快速開始

### 交付模式

需要 Docker Desktop。在倉庫根目錄執行：

```bash
docker compose up -d --build
```

等 `emvs-db`、`emvs-api`、`emvs-web` 三個容器健康後，打開 <http://localhost:8080>。首次啓動會自動建表、建立默認管理員並收緊選票表的數據庫權限。環境變量見 `.env.example`，真正的 `.env` 不提交。

### 本機開發

需要 Node.js 24 與 Docker Desktop。雙擊 `start.cmd`，它會準備 `.env` 並打開本機控制枱 <http://127.0.0.1:5199>。第一次啓動時，如果 `emvs/node_modules` 不存在，控制枱會先自動運行 `npm install`（需要網絡，可能要幾分鐘），再啓動接口或網頁；在控制枱裡可以按需啓動 MySQL、接口（4000）、網頁（5173）和隧道，也可以一鍵全部啓動。

使用期間要留住控制枱窗口：關掉它會一併結束它啓動的接口、網頁和隧道（MySQL 容器保持運行）；關掉瀏覽器分頁不會影響服務。如果雙擊 `start.cmd` 只打開了文字編輯器而不是控制枱，是那台電腦的 `.cmd` 檔案關聯錯了；請開命令提示字元，`cd` 到專案資料夾再運行 `start.cmd`，或右鍵選擇用 **Windows Command Processor** 開啟。啓動失敗時窗口現在會留住，方便看錯誤。

也可以手動運行：

```bash
docker compose up -d db
cd emvs
npm install
npm run dev:server
npm run dev:client
```

然後打開 <http://localhost:5173>。控制枱屬於獨立的工具層，刪掉 `start.cmd`、`tools/launcher/` 與 `tools/bin/` 後系統仍可運行。

### 示範資料

倉庫放的是重建腳本，不是資料庫快照。快照會帶着密碼雜湊、測試帳戶和某一次提交的資料表結構；腳本會在目前的結構上重建同一套四場示範。

API 與網頁已啟動時，在倉庫根目錄執行：

```bash
node tools/demo/prepare.mjs
```

它會清空所有場次與選票，重建四場示範（行政長官投票中、立法會待確認參選人、區議會投票中、社區微投票已結束並公佈結果），發一則公告，並印出示範後段要用的帳戶編號。登入帳戶是 `R100001(1)`、密碼 `Console1!pass`；身份證 `A123456(7)` 留給註冊流程示範。

## 測試

倉庫帶有 55 條自動驗收：45 條發佈測試、8 條用戶測試和 2 條自檢。測試通過真實瀏覽器操作界面，並用操作枱準備帳戶與場次數據。

```bash
# 先讓網頁（5173）與接口（4000）運行，並啓動帶調試端口的 Chrome（--remote-debugging-port=9222）
node tools/test/run.mjs              # 全部
node tools/test/run.mjs --file 30    # 只跑某一組
```

測試覆蓋範圍、逐條步驟與最近一次結果見 [`docs/testing.md`](docs/testing.md)。

## 文檔

| 文檔 | 內容 |
|---|---|
| [`docs/requirements.md`](docs/requirements.md) | 功能與非功能需求、倫理約束、待討論事項 |
| [`docs/design.md`](docs/design.md) | 上下文、外部服務、架構、數據歸屬 |
| [`docs/implementation.md`](docs/implementation.md) | 技術選型、目錄、接口、已實現行為、部署 |
| [`docs/testing.md`](docs/testing.md) | 測試範圍、逐條步驟、結果 |
| [`docs/process.md`](docs/process.md) | 開發過程、課程交付、分工 |
| [`docs/sessions.md`](docs/sessions.md) | 每次實質對話的階段記錄 |
| [`docs/evolution.md`](docs/evolution.md) | 需求變更與章程演化 |
| [`docs/glossary.md`](docs/glossary.md) | 術語 |
| [`docs/simulation-contract.md`](docs/simulation-contract.md) | 兩層口徑與虛擬接入約定 |
| [`docs/tester-guide.md`](docs/tester-guide.md) | 給試用同學的逐步操作指南 |
| [`docs/demo-runbook.md`](docs/demo-runbook.md) | 20 分鐘演示路線與講稿 |
| [`emvs/docs/system-charter.md`](emvs/docs/system-charter.md) | 內層系統說明（正式口徑） |
| [`report/project-report.md`](report/project-report.md) | 英文課程報告 |

演示稿：[`ppt/index.html`](ppt/index.html)（網頁版，可切中英）與 [`EMVS-presentation-GROUP48.pptx`](EMVS-presentation-GROUP48.pptx)（靜態版，15 頁）。

## 開發過程

開發從 2026-10-23 開始，按「需求 → 設計 → 實現 → 測試」推進。10 月至 11 月的逐階段記錄在 [`docs/sessions.md`](docs/sessions.md)（S-01 起），需求編號與決定在 [`docs/requirements.md`](docs/requirements.md) 與 [`docs/evolution.md`](docs/evolution.md)；代碼在 2026-12-02 首次整理提交，之後按功能與修復分批提交。Git 歷史沒有回填日期，早期過程以會話記錄與文檔日期為準。

## 維護

倉庫的文檔分工、編號規則與改動約定見 [`AGENTS.md`](AGENTS.md)。課程報告不超過 1000 詞。
