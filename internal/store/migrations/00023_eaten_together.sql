-- +goose Up
ALTER TABLE meal_logs ADD COLUMN fat_g INTEGER; -- empty when not known
-- A meal someone had with their partner. The partner is asked if it goes in their day too, until they answer or the link ends.
ALTER TABLE meal_logs ADD COLUMN with_link TEXT REFERENCES partnerships (id) ON DELETE SET NULL; -- empty: on their own
ALTER TABLE meal_logs ADD COLUMN share_photo INTEGER NOT NULL DEFAULT 0 CHECK (share_photo IN (0, 1)); -- the partner may see the picture while they are asked
-- 0: the partner is asked. 1: they answered. 2: this log is itself the answer to theirs, so nobody is asked.
ALTER TABLE meal_logs ADD COLUMN with_answered INTEGER NOT NULL DEFAULT 0 CHECK (with_answered IN (0, 1, 2));
CREATE INDEX meal_logs_with ON meal_logs (with_link) WHERE with_link IS NOT NULL;

-- +goose Down
DROP INDEX meal_logs_with;
ALTER TABLE meal_logs DROP COLUMN with_answered;
ALTER TABLE meal_logs DROP COLUMN share_photo;
ALTER TABLE meal_logs DROP COLUMN with_link;
ALTER TABLE meal_logs DROP COLUMN fat_g;
