-- +goose Up
-- One waist measurement a day for each person, if they want to keep any. A partner only sees them with a switch of its own.
CREATE TABLE waist_logs (
    user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    logged_date TEXT NOT NULL,
    waist_cm    REAL NOT NULL CHECK (waist_cm BETWEEN 40 AND 200),
    PRIMARY KEY (user_id, logged_date)
) STRICT, WITHOUT ROWID;
ALTER TABLE sharing_settings ADD COLUMN waist INTEGER NOT NULL DEFAULT 0 CHECK (waist IN (0, 1));
ALTER TABLE partner_invites ADD COLUMN waist INTEGER NOT NULL DEFAULT 0 CHECK (waist IN (0, 1));

-- +goose Down
ALTER TABLE partner_invites DROP COLUMN waist;
ALTER TABLE sharing_settings DROP COLUMN waist;
DROP TABLE waist_logs;
