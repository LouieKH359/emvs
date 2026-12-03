-- 合計與公佈結果，見 TL-07、FR-66。
-- results_published_at 有值表示這一場的合計已經公佈；results_display 決定對外顯示票數還是百分比，
-- 留空時按票數顯示。

ALTER TABLE elections
  ADD COLUMN results_published_at TIMESTAMP NULL,
  ADD COLUMN results_display ENUM('count', 'percent') NULL;
