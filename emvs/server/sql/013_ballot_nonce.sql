-- 校驗值按 NFR-02 用「這場選舉、所選項、本張票的一段隨機數、上一張的校驗值」算出，
-- 所以要把那段隨機數存下來；上一版暫存的時間字串不再需要。
ALTER TABLE ballots DROP COLUMN stamp;
ALTER TABLE ballots ADD COLUMN nonce CHAR(32) NULL AFTER check_value;
