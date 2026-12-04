// 選票與記錄只可插入（NFR-02、FR-62），所以應用帳戶在資料庫層面沒有
// 修改與刪除權限。這個腳本用資料庫管理員重設一次權限，換新資料庫時要再跑一次：
//   cd emvs
//   npx tsx server/scripts/apply-grants.ts
import { maintenancePool } from "../src/db/pool.js";

// 可以改的表。其餘的表（選票、選票選項、操作記錄、審核動作）只有 SELECT 與 INSERT。
const MUTABLE = [
  "account_roles",
  "accounts",
  "address_changes",
  "administrators",
  "announcements",
  "ballot_page_opens",
  "browser_trusts",
  "candidacy_applications",
  "choice_attempts",
  "community_updates",
  "election_assignments",
  "elections",
  "account_messages",
  "message_reads",
  "iam_smart_challenges",
  "manifestos",
  "name_changes",
  "page_timeouts",
  "poll_options",
  "proof_files",
  "registration_checks",
  "registration_confirmations",
  "sessions",
  "verification_codes",
  "verification_passes",
];

const appUser = `${process.env.MYSQL_USER ?? "emvs_app"}@'%'`;

await maintenancePool.query(`REVOKE ALL PRIVILEGES ON emvs.* FROM ${appUser}`);
// SELECT 與 INSERT 給全庫；建表與改表留給遷移用。
await maintenancePool.query(
  `GRANT SELECT, INSERT, CREATE, ALTER, INDEX, REFERENCES ON emvs.* TO ${appUser}`,
);
// MySQL 一條 GRANT 只能給一張表，所以逐張給。
for (const table of MUTABLE) {
  await maintenancePool.query(`GRANT UPDATE, DELETE ON emvs.${table} TO ${appUser}`);
}
await maintenancePool.query("FLUSH PRIVILEGES");

const [grants] = await maintenancePool.query(`SHOW GRANTS FOR ${appUser}`);
console.log(`grants set for ${appUser}: ${(grants as unknown[]).length} lines`);
await maintenancePool.end();
