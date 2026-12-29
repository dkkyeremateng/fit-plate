-- +goose Up
ALTER TABLE users ADD COLUMN set_up INTEGER NOT NULL DEFAULT 1 CHECK (set_up IN (0, 1)); -- 0 until someone who used a link has their first workouts
ALTER TABLE users ADD COLUMN can_invite INTEGER NOT NULL DEFAULT 0 CHECK (can_invite IN (0, 1));
UPDATE users SET can_invite = 1 WHERE id = (SELECT id FROM users ORDER BY created_at, rowid LIMIT 1); -- whoever set this up

CREATE TABLE account_invites (
    id           TEXT PRIMARY KEY,
    from_user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    code_hash    BLOB NOT NULL UNIQUE,
    label        TEXT NOT NULL, -- who it is for, in the words of the person who made it
    expires_at   INTEGER NOT NULL,
    used_at      INTEGER
) STRICT, WITHOUT ROWID;
CREATE INDEX account_invites_from ON account_invites (from_user_id);

-- +goose Down
DROP TABLE account_invites;
ALTER TABLE users DROP COLUMN can_invite;
ALTER TABLE users DROP COLUMN set_up;
