-- +goose Up
-- What someone told us for their meals. No row means they haven't opened Meals yet. Private, apart from what a shared kitchen shows.
CREATE TABLE food_profiles (
    user_id          TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    health_condition INTEGER CHECK (health_condition IN (0, 1)), -- only yes or no, never which one. Empty until they answer
    sex              TEXT CHECK (sex IN ('female', 'male')),     -- for the formula
    birth_year       INTEGER CHECK (birth_year BETWEEN 1900 AND 2100),
    height_cm        INTEGER CHECK (height_cm BETWEEN 120 AND 220),
    activity         TEXT CHECK (activity IN ('low', 'light', 'medium', 'high')),
    weight_goal      TEXT NOT NULL DEFAULT 'hold' CHECK (weight_goal IN ('lose', 'hold', 'gain')),
    kcal_target      INTEGER CHECK (kcal_target BETWEEN 1200 AND 4500), -- empty until worked out or typed in
    kcal_by_hand     INTEGER NOT NULL DEFAULT 0 CHECK (kcal_by_hand IN (0, 1)),
    hide_kcal        INTEGER NOT NULL DEFAULT 0 CHECK (hide_kcal IN (0, 1)),
    eating_plans     TEXT NOT NULL DEFAULT '[]', -- JSON lists. Empty is Balanced
    carbs_since      TEXT,                       -- when low carb or keto started
    avoid            TEXT NOT NULL DEFAULT '[]',
    meal_times       TEXT NOT NULL,              -- the meals in their day, in order
    hours            TEXT NOT NULL DEFAULT '{}', -- meal time or 'workout' -> minutes after midnight, for what they moved
    fast_hours       INTEGER CHECK (fast_hours IN (12, 14, 16, 20)),
    eating_from      INTEGER CHECK (eating_from BETWEEN 240 AND 1200), -- minutes after midnight
    CHECK ((fast_hours IS NULL) = (eating_from IS NULL))
) STRICT, WITHOUT ROWID;

-- Every time a target was set, changed or kept.
CREATE TABLE check_ins (
    id             INTEGER PRIMARY KEY,
    user_id        TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    checked_on     TEXT NOT NULL,
    source         TEXT NOT NULL CHECK (source IN ('calculator', 'by_hand', 'check_in')),
    old_kcal       INTEGER, -- empty for the first one
    new_kcal       INTEGER NOT NULL,
    weekly_kg      REAL     -- the change the check-in saw
) STRICT;
CREATE INDEX check_ins_by_user ON check_ins (user_id, checked_on);

-- A kitchen owns the meal plan. One person, or two linked partners who live together.
CREATE TABLE kitchens (
    id         TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE TABLE kitchen_members (
    user_id    TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    kitchen_id TEXT NOT NULL REFERENCES kitchens (id) ON DELETE CASCADE
) STRICT, WITHOUT ROWID;
CREATE INDEX kitchen_members_by_kitchen ON kitchen_members (kitchen_id);

-- +goose StatementBegin
CREATE TRIGGER empty_kitchen AFTER DELETE ON kitchen_members
WHEN NOT EXISTS (SELECT 1 FROM kitchen_members WHERE kitchen_id = OLD.kitchen_id)
BEGIN
    DELETE FROM kitchens WHERE id = OLD.kitchen_id;
END;
-- +goose StatementEnd

-- Someone asked their partner to share a kitchen. It goes when the link ends.
CREATE TABLE kitchen_asks (
    from_user_id TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    asked_at     INTEGER NOT NULL
) STRICT, WITHOUT ROWID;

CREATE TABLE planned_meals (
    kitchen_id TEXT NOT NULL REFERENCES kitchens (id) ON DELETE CASCADE,
    on_date    TEXT NOT NULL,
    time_id    TEXT NOT NULL,
    meal_id    TEXT, -- empty when nothing in the app fits
    PRIMARY KEY (kitchen_id, on_date, time_id)
) STRICT, WITHOUT ROWID;
CREATE TABLE kitchen_weeks (
    kitchen_id TEXT NOT NULL REFERENCES kitchens (id) ON DELETE CASCADE,
    monday     TEXT NOT NULL,
    turn       INTEGER NOT NULL, -- goes up with every new plan, so other meals get their turn
    PRIMARY KEY (kitchen_id, monday)
) STRICT, WITHOUT ROWID;

-- What someone really ate, with the figures from that day. Never shared.
CREATE TABLE meal_logs (
    id         TEXT PRIMARY KEY, -- made on the phone
    user_id    TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    logged_on  TEXT NOT NULL,
    time_id    TEXT, -- empty for something extra
    time_name  TEXT NOT NULL,
    planned    INTEGER NOT NULL CHECK (planned IN (0, 1)), -- it was the planned meal
    meal_id    TEXT, -- empty for something typed in
    name       TEXT NOT NULL,
    amount     TEXT NOT NULL CHECK (amount IN ('half', 'all', 'more')),
    kcal       INTEGER, -- empty when not known. So are the others
    protein_g  INTEGER,
    carbs_g    INTEGER,
    updated_at INTEGER NOT NULL
) STRICT, WITHOUT ROWID;
CREATE UNIQUE INDEX one_log_for_a_meal_time ON meal_logs (user_id, logged_on, time_id) WHERE time_id IS NOT NULL;
CREATE INDEX meal_logs_by_day ON meal_logs (user_id, logged_on);

-- The picture of a logged meal, made small, without where or when it was taken. Private.
CREATE TABLE meal_photos (
    log_id TEXT PRIMARY KEY REFERENCES meal_logs (id) ON DELETE CASCADE,
    jpeg   BLOB NOT NULL,
    tag    TEXT NOT NULL -- changes with the picture, so a phone knows when to fetch it again
) STRICT, WITHOUT ROWID;

ALTER TABLE sharing_settings ADD COLUMN meals INTEGER NOT NULL DEFAULT 0 CHECK (meals IN (0, 1));
ALTER TABLE partner_invites ADD COLUMN meals INTEGER NOT NULL DEFAULT 0 CHECK (meals IN (0, 1));

-- +goose Down
ALTER TABLE partner_invites DROP COLUMN meals;
ALTER TABLE sharing_settings DROP COLUMN meals;
DROP TABLE meal_photos;
DROP TABLE meal_logs;
DROP TABLE kitchen_weeks;
DROP TABLE planned_meals;
DROP TABLE kitchen_asks;
DROP TABLE kitchen_members;
DROP TABLE kitchens;
DROP TABLE check_ins;
DROP TABLE food_profiles;
