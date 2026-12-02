CREATE TABLE candidacy_applications (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  election_id BIGINT UNSIGNED NOT NULL,
  account_id BIGINT UNSIGNED NOT NULL,
  round INT NOT NULL DEFAULT 1,
  status ENUM('pending', 'returned', 'rejected', 'approved', 'withdrawn') NOT NULL DEFAULT 'pending',
  manifesto_zh TEXT NOT NULL,
  manifesto_en TEXT NOT NULL,
  submitted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decided_at TIMESTAMP NULL,
  reasons VARCHAR(200) NULL,
  note TEXT NULL,
  decider_kind ENUM('admin', 'account') NULL,
  decider_id BIGINT UNSIGNED NULL,
  /** 通過時寫入的候選選項與政綱，撤回時一併移除，見 FR-52。 */
  option_id BIGINT UNSIGNED NULL,
  manifesto_id BIGINT UNSIGNED NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_candidacy_round (election_id, account_id, round),
  KEY idx_candidacy_queue (status, submitted_at),
  CONSTRAINT fk_candidacy_election FOREIGN KEY (election_id) REFERENCES elections (id),
  CONSTRAINT fk_candidacy_account FOREIGN KEY (account_id) REFERENCES accounts (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

ALTER TABLE poll_options ADD COLUMN account_id BIGINT UNSIGNED NULL;

ALTER TABLE poll_options
  ADD CONSTRAINT fk_poll_options_account FOREIGN KEY (account_id) REFERENCES accounts (id);
