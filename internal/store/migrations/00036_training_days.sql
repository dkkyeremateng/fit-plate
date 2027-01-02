-- +goose Up
-- The days of the week someone trains, from the moment they chose them. The newest row counts. Older ones stay for the goals
-- of weeks that are over. Without a row nobody said, and the app only suggests some.
CREATE TABLE training_days (
    user_id   TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    chosen_at INTEGER NOT NULL,
    days      INTEGER NOT NULL CHECK (days BETWEEN 1 AND 127), -- one bit a day, Monday first
    PRIMARY KEY (user_id, chosen_at)
) STRICT, WITHOUT ROWID;

-- +goose Down
DROP TABLE training_days;
