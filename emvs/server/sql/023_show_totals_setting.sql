-- FR-25：場次預設不向已投票的帳戶顯示合計；管理員可在場次設定中開啟。
ALTER TABLE elections
  ADD COLUMN show_totals_to_voters TINYINT(1) NOT NULL DEFAULT 0 AFTER page_limit_minutes;
