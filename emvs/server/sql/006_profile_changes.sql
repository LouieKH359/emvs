ALTER TABLE iam_smart_challenges
  ADD COLUMN purpose VARCHAR(16) NOT NULL DEFAULT 'sign_in';

CREATE TABLE name_changes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  account_id BIGINT UNSIGNED NOT NULL,
  name_zh VARCHAR(100) NULL,
  name_en VARCHAR(150) NOT NULL,
  no_chinese_name TINYINT(1) NOT NULL,
  status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_name_changes_account (account_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE address_changes (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  account_id BIGINT UNSIGNED NOT NULL,
  district_code VARCHAR(8) NOT NULL,
  flat VARCHAR(40) NULL,
  floor VARCHAR(40) NULL,
  block VARCHAR(40) NULL,
  building VARCHAR(120) NULL,
  estate VARCHAR(120) NULL,
  street VARCHAR(160) NULL,
  status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_address_changes_account (account_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE proof_files (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  owner_kind ENUM('name', 'address') NOT NULL,
  owner_id BIGINT UNSIGNED NOT NULL,
  original_name VARCHAR(255) NOT NULL,
  stored_name VARCHAR(80) NOT NULL,
  media_type VARCHAR(80) NOT NULL,
  size_bytes INT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  KEY idx_proof_owner (owner_kind, owner_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
