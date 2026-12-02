-- FR-22：未開始的場次要先確認參選人名單，才可以進入投票中。
ALTER TABLE elections
  ADD COLUMN candidates_confirmed_at DATETIME NULL AFTER status;
