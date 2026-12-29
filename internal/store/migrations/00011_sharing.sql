-- +goose Up
-- What each person lets their partner see. No row means they haven't chosen yet, and then nothing is shared.
-- Whether a partner may log for them is in log_grants.
CREATE TABLE sharing_settings (
    partnership_id TEXT NOT NULL REFERENCES partnerships (id) ON DELETE CASCADE,
    user_id        TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    workouts       INTEGER NOT NULL CHECK (workouts IN (0, 1)), -- and walks
    weight         INTEGER NOT NULL CHECK (weight IN (0, 1)),
    PRIMARY KEY (partnership_id, user_id)
) STRICT, WITHOUT ROWID;

-- One open invite for each person, with what they chose to share. It is deleted once it is used.
CREATE TABLE partner_invites (
    from_user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    code_hash    BLOB NOT NULL UNIQUE,
    expires_at   INTEGER NOT NULL,
    workouts     INTEGER NOT NULL CHECK (workouts IN (0, 1)),
    weight       INTEGER NOT NULL CHECK (weight IN (0, 1)),
    log_for_me   INTEGER NOT NULL CHECK (log_for_me IN (0, 1))
) STRICT, WITHOUT ROWID;

-- +goose Down
DROP TABLE partner_invites;
DROP TABLE sharing_settings;
