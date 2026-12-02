-- FR-23、CFG-06：區議員的所屬區是「受任的那一區」，不是住址所在的區。
-- 以前兩者共用 accounts.district_code，改一次組別就會把住址的區一起改掉，所以移到組別上。
ALTER TABLE account_roles ADD COLUMN district_code VARCHAR(8) NULL;

-- FR-66：確認結束時賦予的類別要留下當時的快照。
-- 之後管理員在用戶頁改掉該帳戶的組別，這一場的確認清單仍應顯示當時賦予的內容。
CREATE TABLE election_assignments (
  election_id BIGINT UNSIGNED NOT NULL,
  account_id BIGINT UNSIGNED NOT NULL,
  role_key ENUM(
    'reviewer',
    'chief_executive',
    'legislative_council',
    'government_official',
    'district_councilor'
  ) NOT NULL,
  level TINYINT UNSIGNED NULL,
  title_zh VARCHAR(60) NULL,
  title_en VARCHAR(120) NULL,
  district_code VARCHAR(8) NULL,
  expires_at TIMESTAMP NOT NULL,
  assigned_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (election_id, account_id),
  CONSTRAINT fk_election_assignments_election
    FOREIGN KEY (election_id) REFERENCES elections (id) ON DELETE CASCADE,
  CONSTRAINT fk_election_assignments_account
    FOREIGN KEY (account_id) REFERENCES accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
