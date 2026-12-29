-- +goose Up
-- The last day someone was reminded or didn't need it. Changing the time leaves it alone, so nobody gets two reminders in one day.
-- last_day is now only for a time that had already gone by when it was chosen.
ALTER TABLE reminders ADD COLUMN reminded_day TEXT NOT NULL DEFAULT '';

-- +goose Down
ALTER TABLE reminders DROP COLUMN reminded_day;
