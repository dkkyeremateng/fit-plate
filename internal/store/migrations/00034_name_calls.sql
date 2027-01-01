-- +goose Up
ALTER TABLE estimate_calls ADD COLUMN naming INTEGER NOT NULL DEFAULT 0 CHECK (naming IN (0, 1)); -- it was only asked for a name, which costs less and has limits of its own

-- +goose Down
DELETE FROM estimate_calls WHERE naming = 1;
ALTER TABLE estimate_calls DROP COLUMN naming;
