/**
 * 測試執行器。
 *
 *   node tools/test/run.mjs            跑 cases/ 下全部
 *   node tools/test/run.mjs R05 R06    只跑這幾條
 *   node tools/test/run.mjs --file 05  只跑檔名含 05 的模組
 *
 * 每條 case 在獨立的 BrowserContext 裡跑；失敗會記下錯誤與截圖，後面的 case 繼續。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { openBrowser, newSession, closeDb, root } from "./harness.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const fileIndex = args.indexOf("--file");
const fileFilter = fileIndex >= 0 ? args[fileIndex + 1] : null;
const onlyIds = args.filter((arg, index) => !arg.startsWith("--") && index !== fileIndex + 1);

const files = fs
  .readdirSync(path.join(here, "cases"))
  .filter((name) => name.endsWith(".mjs"))
  .filter((name) => !fileFilter || name.includes(fileFilter))
  .sort();

const cases = [];
for (const file of files) {
  const mod = await import(new URL(`./cases/${file}`, import.meta.url));
  for (const item of mod.cases ?? []) cases.push({ ...item, file });
}

const selected = onlyIds.length
  ? cases.filter((item) => onlyIds.includes(item.id) || onlyIds.includes(item.id.replace(/^R/, "")))
  : cases;

if (selected.length === 0) {
  console.error("沒有符合的測試。");
  process.exit(2);
}

// 同一個資料庫同時只准一組測試跑；後到的排隊等鎖。
const lockPath = path.join(root, ".tmp", "test.lock");
fs.mkdirSync(path.join(root, ".tmp"), { recursive: true });
let release = () => {};
let locked = false;
for (let attempt = 0; attempt < 1800; attempt += 1) {
  try {
    fs.mkdirSync(lockPath);
    fs.writeFileSync(path.join(lockPath, "pid"), String(process.pid));
    release = () => fs.rmSync(lockPath, { recursive: true, force: true });
    process.on("exit", release);
    locked = true;
    break;
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    try {
      const pid = Number(fs.readFileSync(path.join(lockPath, "pid"), "utf8").trim());
      let alive = false;
      if (Number.isInteger(pid) && pid > 0) {
        try {
          process.kill(pid, 0);
          alive = true;
        } catch {
          alive = false;
        }
      }
      if (!alive || Date.now() - fs.statSync(lockPath).mtimeMs > 20 * 60 * 1000) {
        fs.rmSync(lockPath, { recursive: true, force: true });
        continue;
      }
    } catch {
      /* 鎖剛被釋放 */
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}
if (!locked) {
  console.error("等不到測試鎖，請稍後再試。");
  process.exit(2);
}

const browser = await openBrowser();
const results = [];
const startedAll = Date.now();

for (const item of selected) {
  const started = Date.now();
  const session = await newSession(browser);
  const checks = [];
  const open = [session];
  const t = {
    s: session,
    browser,
    check(label, ok, detail) {
      checks.push({ label, ok: Boolean(ok), detail: detail === undefined ? null : String(detail).slice(0, 500) });
      if (!ok) throw new Error(`檢查失敗：${label}${detail === undefined ? "" : `（${detail}）`}`);
    },
    info(message) {
      console.log(`    · ${message}`);
    },
    async extraSession() {
      const extra = await newSession(browser);
      open.push(extra);
      return extra;
    },
    track(session) {
      open.push(session);
      return session;
    },
    async screenshot(name) {
      return session.shot(`${item.id}-${name}`);
    },
  };

  process.stdout.write(`▶ ${item.id} ${item.title}\n`);
  let error = null;
  try {
    await item.run(t);
  } catch (caught) {
    error = caught;
    try {
      await session.shot(`${item.id}-fail`);
    } catch {
      /* 截圖失敗不影響結果 */
    }
  } finally {
    for (const item of open.reverse()) {
      try {
        await item.close();
      } catch {
        /* 已關閉 */
      }
    }
  }
  const ms = Date.now() - started;
  const status = error ? "fail" : "pass";
  results.push({ id: item.id, group: item.group, title: item.title, status, ms, error: error?.message ?? null, checks });
  console.log(`${error ? "✗" : "✓"} ${item.id} ${(ms / 1000).toFixed(1)}s${error ? `：${error.message}` : ""}`);
}

await browser.close().catch(() => {});
await closeDb();

const passed = results.filter((item) => item.status === "pass").length;
const failed = results.length - passed;
const report = {
  startedAt: new Date(startedAll).toISOString(),
  durationMs: Date.now() - startedAll,
  passed,
  failed,
  results,
};
fs.mkdirSync(path.join(root, ".tmp"), { recursive: true });
fs.writeFileSync(path.join(root, ".tmp", "test-results.json"), JSON.stringify(report, null, 2));
const lines = [
  `# 測試結果 ${report.startedAt}`,
  "",
  `通過 ${passed}，失敗 ${failed}，共 ${results.length}。`,
  "",
  "| 編號 | 名稱 | 結果 | 秒 | 失敗原因 |",
  "|---|---|---|---|---|",
  ...results.map(
    (item) =>
      `| ${item.id} | ${item.title} | ${item.status === "pass" ? "通過" : "失敗"} | ${(item.ms / 1000).toFixed(1)} | ${item.error ? item.error.replace(/\|/g, "／") : ""} |`,
  ),
  "",
];
fs.writeFileSync(path.join(root, ".tmp", "test-report.md"), lines.join("\n"));
release();
console.log(`\n通過 ${passed} / ${results.length}；報告 .tmp/test-report.md`);
process.exit(failed ? 1 : 0);
