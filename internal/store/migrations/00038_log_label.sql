-- +goose Up
-- What the label of something from a packet or bottle says, and how much is in one, as JSON. With it, people can keep it as a meal that is bought ready.
ALTER TABLE meal_logs ADD COLUMN label TEXT;

-- +goose Down
ALTER TABLE meal_logs DROP COLUMN label;
