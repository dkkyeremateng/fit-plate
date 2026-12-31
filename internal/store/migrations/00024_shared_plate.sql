-- +goose Up
-- Two people who ate from one plate: the figures of the whole plate, and which part this person had, as JSON.
-- The partner is shown what is left as their own part. Empty when they had a plate each.
ALTER TABLE meal_logs ADD COLUMN plate TEXT;

-- +goose Down
ALTER TABLE meal_logs DROP COLUMN plate;
