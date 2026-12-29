-- +goose Up
-- Do two exercises back to back where the workout allows it. Off until someone chooses it.
ALTER TABLE users ADD COLUMN pair_exercises INTEGER NOT NULL DEFAULT 0 CHECK (pair_exercises IN (0, 1));

-- +goose Down
ALTER TABLE users DROP COLUMN pair_exercises;
