-- 選票的校驗值要用同一個時間字串重算，所以把當時用的字串一併存起來（NFR-02）。
ALTER TABLE ballots ADD COLUMN stamp VARCHAR(32) NULL AFTER check_value;
