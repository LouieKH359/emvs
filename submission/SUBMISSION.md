# COMP 3500SEF 提交清單

截止：2026 年 12 月 8 日（星期二）23:59（OLE）

## 一、每人都要交的兩件事

| 項目 | 佔分 | 怎麼交 | 檔案 |
|---|---|---|---|
| 小組項目報告 | 15% | 每名學生各自在 OLE 的 Assignment 7 上載**同一份** PDF，按 Submit | `submission/COMP3500SEF_Group48_Project_Report.pdf` |
| 個人 logbook | 15% | 每名學生各自用 MS Form 填寫 | MS Form：<https://forms.cloud.microsoft/r/R6bLHgHhU> |

OLE 頁面明確寫了 **Multiple submission is NOT allowed**，所以每人只可提交一次，提交前先確認檔案是最終版。Turnitin 會檢查相似度；報告是我們自己的文字，直接上載即可。

## 二、報告 PDF 已核對

- 最終版：同學最後潤色的 Google Drive 版，已原樣覆蓋本檔（SHA-256 `886c3cc4d0da…`）
- 第一行：`GitHub: https://github.com/LouieKH359/emvs`
- 正文 993 詞（連標題與章節標題；課程上限 1000 詞，源代碼不計）
- A4，3 頁，頁腳有 `1 / 3` 頁碼；含 Figure 1（增量流程）與 Figure 2（選舉生命週期）
- 內容覆蓋：需求、設計、實現、測試、演化、安裝與運行
- 執行方式：`docker compose up --build`，開 <http://localhost:8080>；或雙擊 `start.cmd`

## 三、交之前逐項打勾

- [ ] 用最後一次 `git status` 確認沒有未提交的改動
- [ ] 用 PDF 閱讀器打開 `submission/COMP3500SEF_Group48_Project_Report.pdf`，確認第一行與頁碼正常
- [ ] 登入 OLE，進入 COMP 3500SEF → Assignment 7
- [ ] 上載 PDF（檔名保持 `COMP3500SEF_Group48_Project_Report.pdf`）
- [ ] 按 Submit，確認 OLE 顯示已提交（不要重複按）
- [ ] 每人用自己的學生帳戶完成 MS Form 的 individual logbook
- [ ] 截圖或保存提交確認，作為已交的記錄

## 四、logbook 提醒

logbook 是個人作業，不放入本倉庫，也不互相抄。表格要求的是你自己這段時間做了什麼、學到什麼、遇到什麼問題、怎樣解決；用你自己的話寫，不要貼本報告或 `docs/sessions.md` 的原文。

## 五、錄像演示

課程的錄像演示佔 10%，要求 15–25 分鐘、英文，說項目和軟件工程過程。它不在這個 OLE 作業的上載指示內；如果老師另設提交點，用 `docs/demo-runbook.md` 的 20 分鐘路線錄製，並在影片說明欄放上 GitHub 連結。繳交前先向老師確認錄像要不要上載到同一個作業。

## 六、不要交的東西

- `.env`、`tools/launcher/local.env`（密碼、tunnel token）
- `emvs/server/data`（測試上傳的證明與照片）
- `node_modules`、`.tmp`、`course/`（課程 PDF 有版權）
- `docs/shots/`、`ppt.zip` 等大素材（已在 `.gitignore`）
