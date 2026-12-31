-- +goose Up
-- How someone was on a day, and what they did to recover. Private: a partner never gets any of it.
-- An empty value means they didn't say, or didn't do it.
CREATE TABLE recovery_days (
    user_id            TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    on_date            TEXT NOT NULL,
    sleep_hours        INTEGER CHECK (sleep_hours BETWEEN 5 AND 9), -- 5 is five or less, 9 is nine or more
    feels              TEXT CHECK (feels IN ('tired', 'all_right', 'fresh')),
    stretch_minutes    INTEGER CHECK (stretch_minutes BETWEEN 1 AND 60),
    easy_moves_minutes INTEGER CHECK (easy_moves_minutes BETWEEN 1 AND 60),
    rest_day           INTEGER NOT NULL DEFAULT 0 CHECK (rest_day IN (0, 1)), -- chosen by hand
    PRIMARY KEY (user_id, on_date)
) STRICT, WITHOUT ROWID;

-- What they said about each muscle that day. 0 is kept too, because "not sore" ends an earlier answer.
CREATE TABLE sore_muscles (
    user_id TEXT NOT NULL,
    on_date TEXT NOT NULL,
    muscle  TEXT NOT NULL,
    level   INTEGER NOT NULL CHECK (level BETWEEN 0 AND 2), -- 1 is a bit sore, 2 is very sore
    PRIMARY KEY (user_id, on_date, muscle),
    FOREIGN KEY (user_id, on_date) REFERENCES recovery_days (user_id, on_date) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;

-- +goose Down
DROP TABLE sore_muscles;
DROP TABLE recovery_days;
