-- +goose Up
-- The meals someone eats out every week, from the day they said so.
CREATE TABLE usual_out (
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    weekday INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7), -- 1 is Monday
    time_id TEXT NOT NULL,
    since   TEXT NOT NULL,
    PRIMARY KEY (user_id, weekday, time_id)
) STRICT, WITHOUT ROWID;

-- One meal of one day, where that differs from what is usual: eaten out, or at home after all.
CREATE TABLE days_out (
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    on_date TEXT NOT NULL,
    time_id TEXT NOT NULL,
    out     INTEGER NOT NULL CHECK (out IN (0, 1)),
    since   TEXT NOT NULL,
    PRIMARY KEY (user_id, on_date, time_id)
) STRICT, WITHOUT ROWID;

-- +goose Down
DROP TABLE days_out;
DROP TABLE usual_out;
