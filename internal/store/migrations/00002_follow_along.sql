-- +goose Up
ALTER TABLE users ADD COLUMN follow_along INTEGER NOT NULL DEFAULT 1 CHECK (follow_along IN (0, 1));
ALTER TABLE users ADD COLUMN voice INTEGER NOT NULL DEFAULT 1 CHECK (voice IN (0, 1));
ALTER TABLE users ADD COLUMN countdowns TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(countdowns)); -- seconds. Missing means the usual time
ALTER TABLE set_logs ADD COLUMN guided INTEGER NOT NULL DEFAULT 0 CHECK (guided IN (0, 1)); -- the app led it and every rep was done

-- +goose Down
ALTER TABLE set_logs DROP COLUMN guided;
ALTER TABLE users DROP COLUMN countdowns;
ALTER TABLE users DROP COLUMN voice;
ALTER TABLE users DROP COLUMN follow_along;
