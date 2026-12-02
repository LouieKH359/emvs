ALTER TABLE elections
  ADD COLUMN max_choices INT NOT NULL DEFAULT 1,
  ADD COLUMN must_fill TINYINT(1) NOT NULL DEFAULT 1,
  ADD COLUMN allow_blank TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN random_order TINYINT(1) NOT NULL DEFAULT 0,
  ADD COLUMN page_limit_minutes INT NOT NULL DEFAULT 15;

CREATE TABLE poll_options (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  election_id BIGINT UNSIGNED NOT NULL,
  seq INT NOT NULL,
  name_zh VARCHAR(200) NULL,
  name_en VARCHAR(200) NOT NULL,
  summary_zh VARCHAR(300) NOT NULL,
  summary_en VARCHAR(300) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_poll_option_seq (election_id, seq),
  CONSTRAINT fk_poll_options_election FOREIGN KEY (election_id) REFERENCES elections (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE ballots (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  election_id BIGINT UNSIGNED NOT NULL,
  account_id BIGINT UNSIGNED NOT NULL,
  receipt CHAR(16) NOT NULL,
  submitted_at TIMESTAMP NOT NULL,
  prev_check CHAR(64) NULL,
  check_value CHAR(64) NOT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_ballot_once (election_id, account_id),
  UNIQUE KEY uq_ballot_receipt (receipt),
  CONSTRAINT fk_ballots_election FOREIGN KEY (election_id) REFERENCES elections (id),
  CONSTRAINT fk_ballots_account FOREIGN KEY (account_id) REFERENCES accounts (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE ballot_choices (
  ballot_id BIGINT UNSIGNED NOT NULL,
  option_id BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (ballot_id, option_id),
  CONSTRAINT fk_choices_ballot FOREIGN KEY (ballot_id) REFERENCES ballots (id),
  CONSTRAINT fk_choices_option FOREIGN KEY (option_id) REFERENCES poll_options (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE choice_attempts (
  account_id BIGINT UNSIGNED NOT NULL,
  election_id BIGINT UNSIGNED NOT NULL,
  fails INT NOT NULL DEFAULT 0,
  locked_until TIMESTAMP NULL,
  PRIMARY KEY (account_id, election_id),
  CONSTRAINT fk_attempts_account FOREIGN KEY (account_id) REFERENCES accounts (id),
  CONSTRAINT fk_attempts_election FOREIGN KEY (election_id) REFERENCES elections (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
