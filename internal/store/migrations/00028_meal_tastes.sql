-- +goose Up
-- How often someone wants a meal planned, where that isn't as usual. A meal can be from the library, for everyone or their own.
CREATE TABLE meal_tastes (
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    meal_id TEXT NOT NULL,
    taste   TEXT NOT NULL CHECK (taste IN ('more', 'never')),
    PRIMARY KEY (user_id, meal_id)
) STRICT, WITHOUT ROWID;

-- +goose Down
DROP TABLE meal_tastes;
