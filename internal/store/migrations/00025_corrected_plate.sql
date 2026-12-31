-- +goose Up
-- A meal someone added because their partner said they had it together: the partner's log it came from, and the figures it
-- offered then, as JSON. When the partner corrects the plate, they are asked if theirs should change too.
ALTER TABLE meal_logs ADD COLUMN offer_id TEXT;
ALTER TABLE meal_logs ADD COLUMN offer_figures TEXT; -- empty when it had none

-- +goose Down
ALTER TABLE meal_logs DROP COLUMN offer_figures;
ALTER TABLE meal_logs DROP COLUMN offer_id;
