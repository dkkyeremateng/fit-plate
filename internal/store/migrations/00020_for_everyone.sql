-- +goose Up
ALTER TABLE users ADD COLUMN can_review INTEGER NOT NULL DEFAULT 0 CHECK (can_review IN (0, 1)); -- checks what people ask to add for everyone
UPDATE users SET can_review = 1 WHERE id = (SELECT id FROM users ORDER BY created_at, rowid LIMIT 1); -- whoever set this up

-- Asking to add a food or a meal for everyone, and the answer. The copy in doc follows the original until there is an answer.
CREATE TABLE share_requests (
    id           TEXT NOT NULL UNIQUE,
    item_id      TEXT NOT NULL, -- its ID in kitchen_own
    kind         TEXT NOT NULL CHECK (kind IN ('food', 'meal')),
    from_user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    doc          TEXT NOT NULL CHECK (json_valid(doc)), -- Asked in internal/store: the item, and the own foods in it
    version      INTEGER NOT NULL DEFAULT 1, -- goes up when the copy changes
    state        TEXT NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'added', 'refused', 'removed')),
    reason       TEXT, -- for refused and removed
    asked_at     INTEGER NOT NULL,
    decided_at   INTEGER,
    decided_by   TEXT REFERENCES users (id) ON DELETE SET NULL
) STRICT;
CREATE UNIQUE INDEX share_requests_waiting ON share_requests (item_id) WHERE state = 'waiting';
CREATE INDEX share_requests_from ON share_requests (from_user_id);

-- Foods and meals that were added for everyone. They belong to nobody, so they stay when an account goes.
CREATE TABLE shared_items (
    id         TEXT PRIMARY KEY, -- the same as in the kitchen it came from
    kind       TEXT NOT NULL CHECK (kind IN ('food', 'meal')),
    doc        TEXT NOT NULL CHECK (json_valid(doc)), -- OwnFood or OwnMeal, as in kitchen_own
    added_at   INTEGER NOT NULL,
    added_by   TEXT REFERENCES users (id) ON DELETE SET NULL, -- who checked it
    changed_at INTEGER,
    changed_by TEXT REFERENCES users (id) ON DELETE SET NULL
) STRICT;

-- +goose Down
DROP TABLE shared_items;
DROP TABLE share_requests;
ALTER TABLE users DROP COLUMN can_review;
