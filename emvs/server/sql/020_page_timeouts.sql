-- FR-19／docs/testing.md 發佈 31：選票頁逾時兩次之後，這一場不能再投。
CREATE TABLE page_timeouts (
  election_id BIGINT UNSIGNED NOT NULL,
  account_id BIGINT UNSIGNED NOT NULL,
  timeouts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  last_timeout_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (election_id, account_id),
  CONSTRAINT fk_page_timeouts_election
    FOREIGN KEY (election_id) REFERENCES elections (id) ON DELETE CASCADE,
  CONSTRAINT fk_page_timeouts_account
    FOREIGN KEY (account_id) REFERENCES accounts (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
