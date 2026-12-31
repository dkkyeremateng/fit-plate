-- +goose Up
-- When they finished a meal, in minutes after midnight of its day. Only asked of someone who fasts and eats outside their hours.
ALTER TABLE meal_logs ADD COLUMN eaten_at INTEGER CHECK (eaten_at BETWEEN 0 AND 1439);
-- After a late meal someone can start eating later on one day. The day, and the minutes after midnight.
ALTER TABLE food_profiles ADD COLUMN later_on TEXT;
ALTER TABLE food_profiles ADD COLUMN later_from INTEGER;

-- +goose Down
ALTER TABLE food_profiles DROP COLUMN later_from;
ALTER TABLE food_profiles DROP COLUMN later_on;
ALTER TABLE meal_logs DROP COLUMN eaten_at;
