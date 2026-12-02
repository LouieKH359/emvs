ALTER TABLE accounts
  MODIFY phone VARCHAR(32) NULL,
  MODIFY email VARCHAR(200) NULL,
  MODIFY password_hash VARCHAR(255) NULL,
  MODIFY district_code VARCHAR(8) NULL,
  ADD COLUMN iam_bound TINYINT(1) NOT NULL DEFAULT 0;

CREATE TABLE iam_smart_challenges (
  token VARCHAR(64) NOT NULL,
  return_path VARCHAR(200) NOT NULL,
  expires_at TIMESTAMP NOT NULL,
  PRIMARY KEY (token)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
