-- +goose Up
-- How often a kitchen cooks lunch and dinner, and the first cooking day. The others follow from it.
ALTER TABLE kitchens ADD COLUMN cook_every INTEGER NOT NULL DEFAULT 1 CHECK (cook_every IN (1, 2, 3, 7));
ALTER TABLE kitchens ADD COLUMN cook_from TEXT; -- null while they cook every day
ALTER TABLE planned_meals ADD COLUMN cooked_on TEXT; -- null: cooked on the day itself

-- +goose Down
ALTER TABLE planned_meals DROP COLUMN cooked_on;
ALTER TABLE kitchens DROP COLUMN cook_from;
ALTER TABLE kitchens DROP COLUMN cook_every;
