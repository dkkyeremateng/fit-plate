-- +goose Up
-- They didn't have this meal. It counts as 0, and is only a record: it changes nothing in the kitchen, and a partner never sees it.
ALTER TABLE meal_logs ADD COLUMN skipped INTEGER NOT NULL DEFAULT 0;

-- +goose Down
DELETE FROM meal_logs WHERE skipped = 1; -- else they look like meals they had
ALTER TABLE meal_logs DROP COLUMN skipped;
