-- +goose Up
-- When to remind someone to train. Only phones in push_devices get it, so it is off until one is added.
CREATE TABLE reminders (
    user_id   TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    days      INTEGER NOT NULL CHECK (days BETWEEN 1 AND 127), -- one bit a day, Monday first
    at_minute INTEGER NOT NULL CHECK (at_minute BETWEEN 0 AND 1439),
    last_day  TEXT NOT NULL DEFAULT '' -- the last day that needs no more reminders
) STRICT, WITHOUT ROWID;

-- Tied to the sign-in, so signing out or changing the password stops them too.
CREATE TABLE push_devices (
    token_hash BLOB PRIMARY KEY REFERENCES login_sessions (token_hash) ON DELETE CASCADE,
    endpoint   TEXT NOT NULL UNIQUE,
    created_at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

-- Proves to the push services that messages come from this server.
CREATE TABLE push_key (
    id          INTEGER PRIMARY KEY CHECK (id = 1),
    private_key BLOB NOT NULL
) STRICT;

-- +goose Down
DROP TABLE push_key;
DROP TABLE push_devices;
DROP TABLE reminders;
