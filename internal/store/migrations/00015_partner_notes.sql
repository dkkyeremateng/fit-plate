-- +goose Up
-- One tap between partners, and no message: a cheer for a finished workout, or a workout someone chose to send.
-- Each can be there once for a workout. They go when the link, the workout or either account does.
CREATE TABLE partner_notes (
    partnership_id TEXT NOT NULL REFERENCES partnerships (id) ON DELETE CASCADE,
    workout_id     TEXT NOT NULL REFERENCES workouts (id) ON DELETE CASCADE,
    kind           TEXT NOT NULL CHECK (kind IN ('cheer', 'share')),
    from_user_id   TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at     INTEGER NOT NULL,
    seen_at        INTEGER, -- empty until the other person has looked
    PRIMARY KEY (partnership_id, workout_id, kind, from_user_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX partner_notes_workout ON partner_notes (workout_id);
CREATE INDEX partner_notes_from ON partner_notes (from_user_id);

-- +goose Down
DROP TABLE partner_notes;
