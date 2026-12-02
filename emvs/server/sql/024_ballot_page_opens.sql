-- FR-19：選票頁第一次打開的時間。刷新沿用同一時間，不重新計時。
CREATE TABLE IF NOT EXISTS ballot_page_opens (
  election_id BIGINT UNSIGNED NOT NULL,
  account_id BIGINT UNSIGNED NOT NULL,
  opened_at DATETIME NOT NULL,
  PRIMARY KEY (election_id, account_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
