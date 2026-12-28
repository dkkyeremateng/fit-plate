-- +goose Up
-- One row for each set of workouts someone chose. No row means the standard workouts they started with.
-- Reps and rest come from the goal, so they aren't stored.
CREATE TABLE workout_plans (
    id          INTEGER PRIMARY KEY,
    user_id     TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    source      TEXT NOT NULL CHECK (source IN ('standard', 'rules', 'ai')),
    goal        TEXT NOT NULL,
    level       INTEGER NOT NULL CHECK (level BETWEEN 0 AND 2),
    minutes     INTEGER NOT NULL,
    days        INTEGER NOT NULL,                             -- workouts a week, from the week it was made
    leave_out   TEXT NOT NULL CHECK (json_valid(leave_out)),
    equipment   TEXT NOT NULL CHECK (json_valid(equipment)),  -- what it was made for, so a later change shows
    created_at  INTEGER NOT NULL,                             -- 0 for the workouts they started with
    kept_at     INTEGER,                                      -- when they last turned down new ones after six weeks
    replaced_at INTEGER
) STRICT;
CREATE UNIQUE INDEX workout_plans_current ON workout_plans (user_id) WHERE replaced_at IS NULL;
CREATE INDEX workout_plans_user ON workout_plans (user_id, created_at);

CREATE TABLE plan_exercises (
    plan_id     INTEGER NOT NULL REFERENCES workout_plans (id) ON DELETE CASCADE,
    label       TEXT NOT NULL CHECK (label IN ('A', 'B')),
    position    INTEGER NOT NULL,
    exercise_id TEXT NOT NULL,
    sets        INTEGER NOT NULL CHECK (sets > 0),
    PRIMARY KEY (plan_id, label, position)
) STRICT, WITHOUT ROWID;

-- +goose Down
DROP TABLE plan_exercises;
DROP TABLE workout_plans;
