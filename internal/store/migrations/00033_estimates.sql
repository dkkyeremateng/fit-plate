-- +goose Up
ALTER TABLE users ADD COLUMN can_estimate INTEGER NOT NULL DEFAULT 0 CHECK (can_estimate IN (0, 1)); -- may have figures and recipes made from their pictures of meals
ALTER TABLE users ADD COLUMN estimate_with TEXT CHECK (estimate_with IN ('no', 'gemini', 'openai')); -- the service they agreed to send pictures to for that. Null until they are asked
UPDATE users SET can_estimate = can_draw; -- the same people to begin with. Each of them is still asked

-- Each time the service was asked, because that costs money. It stays when an account goes, without saying whose it was.
CREATE TABLE estimate_calls (
    at      INTEGER NOT NULL,
    user_id TEXT REFERENCES users (id) ON DELETE SET NULL
) STRICT;
CREATE INDEX estimate_calls_at ON estimate_calls (at);
CREATE INDEX estimate_calls_user ON estimate_calls (user_id);

ALTER TABLE meal_logs ADD COLUMN estimated INTEGER NOT NULL DEFAULT 0 CHECK (estimated IN (0, 1)); -- its figures were worked out from a picture

-- +goose Down
ALTER TABLE meal_logs DROP COLUMN estimated;
DROP TABLE estimate_calls;
ALTER TABLE users DROP COLUMN estimate_with;
ALTER TABLE users DROP COLUMN can_estimate;
