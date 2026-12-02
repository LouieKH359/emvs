-- 合计与公布结果，见 TL-07、FR-66。
-- results_published_at 有值表示这一场的合计已经公布；results_display 决定对外显示票数还是百分比，
-- 留空时按票数显示。

ALTER TABLE elections
  ADD COLUMN results_published_at TIMESTAMP NULL,
  ADD COLUMN results_display ENUM('count', 'percent') NULL;
