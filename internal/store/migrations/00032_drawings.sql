-- +goose Up
ALTER TABLE users ADD COLUMN can_draw INTEGER NOT NULL DEFAULT 0 CHECK (can_draw IN (0, 1)); -- may have their pictures of meals drawn
ALTER TABLE users ADD COLUMN draw_with TEXT CHECK (draw_with IN ('no', 'gemini', 'openai')); -- the service they agreed to send pictures to. Null until they are asked
UPDATE users SET can_draw = 1 WHERE id = (SELECT id FROM users ORDER BY created_at, rowid LIMIT 1); -- whoever set this up, and their partner
UPDATE users SET can_draw = 1 WHERE id IN (SELECT CASE k.user_a_id WHEN u.id THEN k.user_b_id ELSE k.user_a_id END FROM partnerships k JOIN users u ON u.id IN (k.user_a_id, k.user_b_id) WHERE u.can_draw = 1 AND k.ended_at IS NULL);

-- Drawings of meals, made from a picture by a service elsewhere. One stays as long as a picture uses it.
CREATE TABLE drawings (
    id      TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE, -- who asked for it
    source  TEXT NOT NULL, -- the log or the own meal with the picture to draw from
    state   TEXT NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'ready', 'failed')),
    tries   INTEGER NOT NULL DEFAULT 0,
    next_at INTEGER NOT NULL, -- when to try, or to try again
    made_at INTEGER NOT NULL,
    jpeg    BLOB,
    tag     TEXT,
    CHECK ((state = 'ready') = (jpeg IS NOT NULL AND tag IS NOT NULL))
) STRICT;
CREATE INDEX drawings_waiting ON drawings (next_at) WHERE state = 'waiting';
CREATE INDEX drawings_user ON drawings (user_id);

-- Each time the service was asked, because that costs money. It stays when a drawing or an account goes, without saying whose it was.
CREATE TABLE drawing_calls (
    at      INTEGER NOT NULL,
    user_id TEXT REFERENCES users (id) ON DELETE SET NULL
) STRICT;
CREATE INDEX drawing_calls_at ON drawing_calls (at);
CREATE INDEX drawing_calls_user ON drawing_calls (user_id);

-- drawn: a drawing takes the place of the picture, once there is one. For a meal in the library that is the drawing of the app.
ALTER TABLE meal_photos ADD COLUMN drawn INTEGER NOT NULL DEFAULT 0 CHECK (drawn IN (0, 1));
ALTER TABLE meal_photos ADD COLUMN drawing_id TEXT REFERENCES drawings (id) ON DELETE SET NULL;
ALTER TABLE kitchen_own_photos ADD COLUMN drawn INTEGER NOT NULL DEFAULT 0 CHECK (drawn IN (0, 1));
ALTER TABLE kitchen_own_photos ADD COLUMN drawing_id TEXT REFERENCES drawings (id) ON DELETE SET NULL;
CREATE INDEX meal_photos_drawing ON meal_photos (drawing_id) WHERE drawing_id IS NOT NULL;
CREATE INDEX kitchen_own_photos_drawing ON kitchen_own_photos (drawing_id) WHERE drawing_id IS NOT NULL;

-- A drawing is as private as its picture, so it goes with the last picture that uses it, however that one goes.
-- +goose StatementBegin
CREATE TRIGGER meal_photos_gone AFTER DELETE ON meal_photos WHEN OLD.drawing_id IS NOT NULL BEGIN
    DELETE FROM drawings WHERE id = OLD.drawing_id AND NOT EXISTS (SELECT 1 FROM meal_photos WHERE drawing_id = OLD.drawing_id) AND NOT EXISTS (SELECT 1 FROM kitchen_own_photos WHERE drawing_id = OLD.drawing_id);
END;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE TRIGGER meal_photos_redrawn AFTER UPDATE OF drawing_id ON meal_photos WHEN OLD.drawing_id IS NOT NULL AND OLD.drawing_id IS NOT NEW.drawing_id BEGIN
    DELETE FROM drawings WHERE id = OLD.drawing_id AND NOT EXISTS (SELECT 1 FROM meal_photos WHERE drawing_id = OLD.drawing_id) AND NOT EXISTS (SELECT 1 FROM kitchen_own_photos WHERE drawing_id = OLD.drawing_id);
END;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE TRIGGER kitchen_own_photos_gone AFTER DELETE ON kitchen_own_photos WHEN OLD.drawing_id IS NOT NULL BEGIN
    DELETE FROM drawings WHERE id = OLD.drawing_id AND NOT EXISTS (SELECT 1 FROM meal_photos WHERE drawing_id = OLD.drawing_id) AND NOT EXISTS (SELECT 1 FROM kitchen_own_photos WHERE drawing_id = OLD.drawing_id);
END;
-- +goose StatementEnd
-- +goose StatementBegin
CREATE TRIGGER kitchen_own_photos_redrawn AFTER UPDATE OF drawing_id ON kitchen_own_photos WHEN OLD.drawing_id IS NOT NULL AND OLD.drawing_id IS NOT NEW.drawing_id BEGIN
    DELETE FROM drawings WHERE id = OLD.drawing_id AND NOT EXISTS (SELECT 1 FROM meal_photos WHERE drawing_id = OLD.drawing_id) AND NOT EXISTS (SELECT 1 FROM kitchen_own_photos WHERE drawing_id = OLD.drawing_id);
END;
-- +goose StatementEnd

-- +goose Down
DROP TRIGGER kitchen_own_photos_redrawn;
DROP TRIGGER kitchen_own_photos_gone;
DROP TRIGGER meal_photos_redrawn;
DROP TRIGGER meal_photos_gone;
DROP INDEX kitchen_own_photos_drawing;
DROP INDEX meal_photos_drawing;
ALTER TABLE kitchen_own_photos DROP COLUMN drawing_id;
ALTER TABLE kitchen_own_photos DROP COLUMN drawn;
ALTER TABLE meal_photos DROP COLUMN drawing_id;
ALTER TABLE meal_photos DROP COLUMN drawn;
DROP TABLE drawing_calls;
DROP TABLE drawings;
ALTER TABLE users DROP COLUMN draw_with;
ALTER TABLE users DROP COLUMN can_draw;
