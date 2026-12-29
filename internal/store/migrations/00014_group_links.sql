-- +goose Up
ALTER TABLE account_invites ADD COLUMN places INTEGER NOT NULL DEFAULT 1 CHECK (places BETWEEN 1 AND 20); -- how many accounts it can make
ALTER TABLE account_invites ADD COLUMN joined INTEGER NOT NULL DEFAULT 0 CHECK (joined BETWEEN 0 AND places);
UPDATE account_invites SET joined = 1 WHERE used_at IS NOT NULL; -- from now on, used_at is the last time

-- +goose Down
ALTER TABLE account_invites DROP COLUMN joined;
ALTER TABLE account_invites DROP COLUMN places;
