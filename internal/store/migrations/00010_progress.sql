-- +goose Up
-- One weight a day for each person.
CREATE TABLE weight_logs (
    user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    logged_date TEXT NOT NULL,
    weight_kg   REAL NOT NULL CHECK (weight_kg BETWEEN 35 AND 250),
    PRIMARY KEY (user_id, logged_date)
) STRICT, WITHOUT ROWID;

-- Days someone went for a walk. Workouts are in workout_people.
CREATE TABLE activity_logs (
    user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    type        TEXT NOT NULL CHECK (type IN ('walk')),
    logged_date TEXT NOT NULL,
    PRIMARY KEY (user_id, type, logged_date)
) STRICT, WITHOUT ROWID;

-- +goose Down
DROP TABLE activity_logs;
DROP TABLE weight_logs;
