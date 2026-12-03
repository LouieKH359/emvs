-- 審核隊列要記下每一次處理，也要記下風險操作，見 FR-62、FR-65。
-- 改名與住址的申請多了「退回」這個結果，退回後本人可以再交一次。

ALTER TABLE name_changes
  MODIFY status ENUM('pending', 'approved', 'returned', 'rejected') NOT NULL DEFAULT 'pending';

ALTER TABLE address_changes
  MODIFY status ENUM('pending', 'approved', 'returned', 'rejected') NOT NULL DEFAULT 'pending';

-- FR-55：通過住址時才分配地方選區，未通過前是空的。
ALTER TABLE accounts
  ADD COLUMN constituency_code VARCHAR(8) NULL;

CREATE TABLE review_actions (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  item_kind ENUM('name', 'address', 'candidacy', 'update', 'poll_text') NOT NULL,
  item_id BIGINT UNSIGNED NOT NULL,
  account_id BIGINT UNSIGNED NOT NULL,
  result ENUM('approved', 'returned', 'rejected') NOT NULL,
  reasons VARCHAR(200) NULL,
  note VARCHAR(600) NULL,
  constituency_code VARCHAR(8) NULL,
  actor_kind ENUM('admin', 'account') NOT NULL,
  actor_id BIGINT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_review_actions_item (item_kind, item_id),
  KEY idx_review_actions_account (account_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 操作記錄只插入，不提供修改或刪除，見 FR-62。
CREATE TABLE operation_logs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  actor_kind ENUM('admin', 'account') NOT NULL,
  actor_id BIGINT UNSIGNED NOT NULL,
  action VARCHAR(48) NOT NULL,
  target_kind VARCHAR(24) NOT NULL,
  target_id BIGINT UNSIGNED NULL,
  detail_zh VARCHAR(400) NOT NULL,
  detail_en VARCHAR(400) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_operation_logs_time (created_at),
  KEY idx_operation_logs_action (action)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
