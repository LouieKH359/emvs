-- 社區近況與微投票文字由發佈者提交，經三級審核後才對外顯示，見 FR-40、FR-67。

ALTER TABLE community_updates
  ADD COLUMN account_id BIGINT UNSIGNED NULL,
  ADD COLUMN decided_at TIMESTAMP NULL,
  ADD COLUMN decider_kind ENUM('admin', 'account') NULL,
  ADD COLUMN decider_id BIGINT UNSIGNED NULL,
  ADD COLUMN reasons VARCHAR(200) NULL,
  ADD COLUMN note TEXT NULL;

ALTER TABLE community_updates
  ADD CONSTRAINT fk_updates_account FOREIGN KEY (account_id) REFERENCES accounts (id);

ALTER TABLE elections
  ADD COLUMN account_id BIGINT UNSIGNED NULL,
  ADD COLUMN text_review ENUM('none', 'pending', 'approved', 'returned', 'rejected') NOT NULL DEFAULT 'none',
  ADD COLUMN text_reasons VARCHAR(200) NULL,
  ADD COLUMN text_note TEXT NULL,
  ADD COLUMN district_code VARCHAR(8) NULL;

ALTER TABLE elections
  ADD CONSTRAINT fk_elections_account FOREIGN KEY (account_id) REFERENCES accounts (id);
