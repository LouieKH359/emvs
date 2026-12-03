-- FR-29、FR-59、FR-71：一個一般帳戶同一時間只持有一個功能組別。
-- 審核級別（level）、政府官員組的職位（title）與有效期（expires_at）都放在這一行。
CREATE TABLE account_roles (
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
  expires_at TIMESTAMP NULL,
  granted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (account_id),
  CONSTRAINT fk_account_roles_account
    FOREIGN KEY (account_id) REFERENCES accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
