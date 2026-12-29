-- +goose Up
-- What someone said about an exercise: never show it, or a note to themself. Private: a partner never gets these.
CREATE TABLE exercise_choices (
    user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    exercise_id TEXT NOT NULL,
    hidden      INTEGER NOT NULL DEFAULT 0 CHECK (hidden IN (0, 1)),
    note        TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (user_id, exercise_id)
) STRICT, WITHOUT ROWID;

-- +goose Down
DROP TABLE exercise_choices;
