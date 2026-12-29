-- +goose Up
-- Stretches after the workout. Off until someone chooses it.
ALTER TABLE users ADD COLUMN cool_down INTEGER NOT NULL DEFAULT 0 CHECK (cool_down IN (0, 1));

-- +goose Down
ALTER TABLE users DROP COLUMN cool_down;
