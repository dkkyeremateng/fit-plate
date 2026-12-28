-- +goose Up
CREATE TABLE users (
    id            TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    timezone      TEXT NOT NULL,
    experience    INTEGER NOT NULL DEFAULT 0 CHECK (experience BETWEEN 0 AND 2),
    warm_up       INTEGER NOT NULL DEFAULT 1 CHECK (warm_up IN (0, 1)),
    created_at    INTEGER NOT NULL
) STRICT;

-- Times are Unix milliseconds. Days are YYYY-MM-DD in the person's own time zone.
CREATE TABLE login_sessions (
    token_hash  BLOB PRIMARY KEY,
    user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    device_name TEXT NOT NULL DEFAULT '',
    created_at  INTEGER NOT NULL,
    expires_at  INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE INDEX login_sessions_user ON login_sessions (user_id);

CREATE TABLE user_equipment (
    user_id   TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    equipment TEXT NOT NULL,
    PRIMARY KEY (user_id, equipment)
) STRICT, WITHOUT ROWID;

CREATE TABLE equipment_weights (
    user_id   TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    equipment TEXT NOT NULL CHECK (equipment IN ('dumbbells', 'kettlebell')),
    weight_kg REAL NOT NULL CHECK (weight_kg > 0),
    PRIMARY KEY (user_id, equipment, weight_kg)
) STRICT, WITHOUT ROWID;

CREATE TABLE plate_sets (
    user_id     TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    bar_kg      REAL NOT NULL CHECK (bar_kg >= 0), -- one bar with both collars
    max_per_end INTEGER NOT NULL CHECK (max_per_end > 0)
) STRICT, WITHOUT ROWID;

CREATE TABLE plate_set_plates (
    user_id  TEXT NOT NULL REFERENCES plate_sets (user_id) ON DELETE CASCADE,
    plate_kg REAL NOT NULL CHECK (plate_kg > 0),
    quantity INTEGER NOT NULL CHECK (quantity > 0),
    PRIMARY KEY (user_id, plate_kg)
) STRICT, WITHOUT ROWID;

CREATE TABLE partnerships (
    id        TEXT PRIMARY KEY,
    user_a_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    user_b_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    linked_at INTEGER NOT NULL,
    ended_at  INTEGER,
    CHECK (user_a_id <> user_b_id)
) STRICT;
CREATE UNIQUE INDEX partnerships_a ON partnerships (user_a_id) WHERE ended_at IS NULL;
CREATE UNIQUE INDEX partnerships_b ON partnerships (user_b_id) WHERE ended_at IS NULL;

-- When someone let their partner log for them. Kept after it ends, so sets logged at the time can still sync.
CREATE TABLE log_grants (
    partnership_id TEXT NOT NULL REFERENCES partnerships (id) ON DELETE CASCADE,
    user_id        TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE, -- whose sets
    from_at        INTEGER NOT NULL,
    until_at       INTEGER,
    PRIMARY KEY (partnership_id, user_id, from_at)
) STRICT, WITHOUT ROWID;

CREATE TABLE exercise_swaps (
    user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    label       TEXT NOT NULL CHECK (label IN ('A', 'B')),
    planned_id  TEXT NOT NULL,
    exercise_id TEXT NOT NULL,
    PRIMARY KEY (user_id, label, planned_id)
) STRICT, WITHOUT ROWID;

CREATE TABLE workouts (
    id         TEXT PRIMARY KEY, -- made on the phone
    started_by TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    label      TEXT NOT NULL CHECK (label IN ('A', 'B')),
    name       TEXT NOT NULL,    -- as it was then, so history still reads right after a plan change
    mode       TEXT NOT NULL CHECK (mode IN ('solo', 'shared', 'separate')),
    started_at INTEGER,
    created_at INTEGER NOT NULL
) STRICT;

-- Each person's half. Moving or deleting one half never touches the other.
CREATE TABLE workout_people (
    workout_id   TEXT NOT NULL REFERENCES workouts (id) ON DELETE CASCADE,
    user_id      TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    logged_by    TEXT NOT NULL, -- user ID. Once someone changes their own half, their partner's phone can't
    revision     INTEGER NOT NULL,
    content_hash BLOB NOT NULL,
    finished_at  INTEGER,
    performed_on TEXT,          -- empty until finished
    sort_at      INTEGER NOT NULL, -- order within a day
    deleted_at   INTEGER,
    change_no    INTEGER NOT NULL,
    PRIMARY KEY (workout_id, user_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX workout_people_history ON workout_people (user_id, performed_on, sort_at, workout_id);
CREATE UNIQUE INDEX workout_people_changes ON workout_people (user_id, change_no);

CREATE TABLE exercise_logs (
    workout_id  TEXT NOT NULL,
    user_id     TEXT NOT NULL,
    exercise_id TEXT NOT NULL,
    position    INTEGER NOT NULL,
    felt        TEXT CHECK (felt IN ('easy', 'good', 'hard')),
    PRIMARY KEY (workout_id, user_id, exercise_id),
    FOREIGN KEY (workout_id, user_id) REFERENCES workout_people (workout_id, user_id) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;

CREATE TABLE set_logs (
    workout_id  TEXT NOT NULL,
    user_id     TEXT NOT NULL,
    exercise_id TEXT NOT NULL,
    set_num     INTEGER NOT NULL CHECK (set_num > 0),
    weight_kg   REAL CHECK (weight_kg > 0), -- empty for bodyweight
    reps        INTEGER NOT NULL CHECK (reps > 0), -- seconds for timed exercises
    target_reps INTEGER NOT NULL CHECK (target_reps > 0),
    PRIMARY KEY (workout_id, user_id, exercise_id, set_num),
    FOREIGN KEY (workout_id, user_id, exercise_id) REFERENCES exercise_logs (workout_id, user_id, exercise_id) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;

-- Choices people made about their targets. The targets themselves are worked out from history, never stored.
CREATE TABLE target_answers (
    id               INTEGER PRIMARY KEY,
    user_id          TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    kind             TEXT NOT NULL CHECK (kind IN ('target', 'undo', 'easier', 'break')),
    exercise_id      TEXT NOT NULL DEFAULT '', -- empty for a break
    after_workout_id TEXT NOT NULL DEFAULT '', -- their latest workout at the time
    accepted         INTEGER NOT NULL DEFAULT 1 CHECK (accepted IN (0, 1)),
    weight_kg        REAL NOT NULL DEFAULT 0,
    reps             INTEGER NOT NULL DEFAULT 0,
    days_away        INTEGER NOT NULL DEFAULT 0,
    created_at       INTEGER NOT NULL
) STRICT;
CREATE INDEX target_answers_user ON target_answers (user_id, id);

-- Goes up by one with every saved change, so a phone can ask for what is new.
CREATE TABLE change_counter (
    id    INTEGER PRIMARY KEY CHECK (id = 1),
    value INTEGER NOT NULL
) STRICT;
INSERT INTO change_counter (id, value) VALUES (1, 0);

-- +goose Down
DROP TABLE change_counter;
DROP TABLE target_answers;
DROP TABLE set_logs;
DROP TABLE exercise_logs;
DROP TABLE workout_people;
DROP TABLE workouts;
DROP TABLE exercise_swaps;
DROP TABLE log_grants;
DROP TABLE partnerships;
DROP TABLE plate_set_plates;
DROP TABLE plate_sets;
DROP TABLE equipment_weights;
DROP TABLE user_equipment;
DROP TABLE login_sessions;
DROP TABLE users;
