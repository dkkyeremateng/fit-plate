-- +goose Up
-- Workouts without equipment for someone who owns some, such as on a trip. Their usual workouts are the last ones without this.
ALTER TABLE workout_plans ADD COLUMN bodyweight_only INTEGER NOT NULL DEFAULT 0 CHECK (bodyweight_only IN (0, 1));
-- Lasting swaps when the workouts were replaced: [[label, planned exercise, the one used instead]]. They come back with the workouts.
ALTER TABLE workout_plans ADD COLUMN swaps TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(swaps));
-- The experience on their account at that moment. A trip may be planned with another one.
ALTER TABLE workout_plans ADD COLUMN experience_then TEXT;

-- +goose Down
ALTER TABLE workout_plans DROP COLUMN experience_then;
ALTER TABLE workout_plans DROP COLUMN swaps;
ALTER TABLE workout_plans DROP COLUMN bodyweight_only;
