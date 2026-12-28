-- NHL score correction, PREPARED 2026-12-28, NOT APPLIED. Needs the owner's yes.
-- Row NHL_2026-09-21_e401879450 (Blue Jackets v Red Wings, preseason) is stored 0-0.
-- ESPN summary 401879450 and api-web.nhle.com game 2026010017, read 2026-12-28: CBJ 1, DET 0, shootout.
-- It is the only NHL row in field-archive with equal scores. database: field-archive cc49101c-0569-4d41-8e7a-be139cde4f26

-- APPLY (expect 1 row changed each)
UPDATE regular_season_games SET home_score = 1 WHERE id = 'NHL_2026-09-21_e401879450' AND home_score = 0 AND away_score = 0;
INSERT INTO change_log (game_id, source, field, old_value, new_value, ts)
  SELECT 'NHL_2026-09-21_e401879450', 'owner_correction', 'home_score', '0', '1', datetime('now')
  WHERE EXISTS (SELECT 1 FROM regular_season_games WHERE id = 'NHL_2026-09-21_e401879450' AND home_score = 1)
    AND NOT EXISTS (SELECT 1 FROM change_log WHERE game_id = 'NHL_2026-09-21_e401879450' AND source = 'owner_correction' AND field = 'home_score');

-- UNDO
UPDATE regular_season_games SET home_score = 0 WHERE id = 'NHL_2026-09-21_e401879450' AND home_score = 1 AND away_score = 0;
