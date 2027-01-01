-- +goose Up
ALTER TABLE drawings ADD COLUMN counted INTEGER NOT NULL DEFAULT 0 CHECK (counted IN (0, 1)); -- its last try is in drawing_calls. One that cost nothing is taken out of there again
UPDATE drawings SET counted = 1 WHERE tries > 0;
ALTER TABLE drawings ADD COLUMN was_jpeg BLOB; -- the drawing this one is made in place of, until this one is there
ALTER TABLE drawings ADD COLUMN was_tag TEXT;

-- +goose Down
ALTER TABLE drawings DROP COLUMN was_tag;
ALTER TABLE drawings DROP COLUMN was_jpeg;
ALTER TABLE drawings DROP COLUMN counted;
