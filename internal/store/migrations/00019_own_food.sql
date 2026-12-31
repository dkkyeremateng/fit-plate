-- +goose Up
-- Foods and meals that people add to their own kitchen. One JSON document each: OwnFood or OwnMeal in internal/meals.
CREATE TABLE kitchen_own (
    kitchen_id TEXT NOT NULL REFERENCES kitchens (id) ON DELETE CASCADE,
    id         TEXT NOT NULL, -- made on the phone. When two people stop sharing a kitchen, both keep it with the same ID
    kind       TEXT NOT NULL CHECK (kind IN ('food', 'meal')),
    doc        TEXT NOT NULL CHECK (json_valid(doc)),
    added_at   INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (kitchen_id, id)
) STRICT, WITHOUT ROWID;

-- The picture of an own meal, made small, without where or when it was taken. Only for the people of the kitchen.
CREATE TABLE kitchen_own_photos (
    kitchen_id TEXT NOT NULL,
    meal_id    TEXT NOT NULL,
    jpeg       BLOB NOT NULL,
    tag        TEXT NOT NULL, -- changes with the picture
    PRIMARY KEY (kitchen_id, meal_id),
    FOREIGN KEY (kitchen_id, meal_id) REFERENCES kitchen_own (kitchen_id, id) ON DELETE CASCADE
) STRICT;

-- +goose Down
DROP TABLE kitchen_own_photos;
DROP TABLE kitchen_own;
