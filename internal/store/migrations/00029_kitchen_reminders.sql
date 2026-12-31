-- +goose Up
-- The evening before: what to take out of the freezer, soak or cook tomorrow. Off until someone turns it on, for each phone on its own.
ALTER TABLE reminders ADD COLUMN kitchen_minute INTEGER NOT NULL DEFAULT 1170 CHECK (kitchen_minute BETWEEN 0 AND 1439);
ALTER TABLE reminders ADD COLUMN kitchen_last_day TEXT NOT NULL DEFAULT ''; -- like last_day
ALTER TABLE reminders ADD COLUMN kitchen_reminded_day TEXT NOT NULL DEFAULT ''; -- like reminded_day
ALTER TABLE push_devices ADD COLUMN workouts INTEGER NOT NULL DEFAULT 1 CHECK (workouts IN (0, 1));
ALTER TABLE push_devices ADD COLUMN kitchen INTEGER NOT NULL DEFAULT 0 CHECK (kitchen IN (0, 1));
-- A message is empty, so the phone asks what it was about: when each kind was last sent, and when the phone last asked.
ALTER TABLE push_devices ADD COLUMN workouts_sent_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE push_devices ADD COLUMN kitchen_sent_at INTEGER NOT NULL DEFAULT 0;
ALTER TABLE push_devices ADD COLUMN told_at INTEGER NOT NULL DEFAULT 0;

-- +goose Down
ALTER TABLE push_devices DROP COLUMN told_at;
ALTER TABLE push_devices DROP COLUMN kitchen_sent_at;
ALTER TABLE push_devices DROP COLUMN workouts_sent_at;
ALTER TABLE push_devices DROP COLUMN kitchen;
ALTER TABLE push_devices DROP COLUMN workouts;
ALTER TABLE reminders DROP COLUMN kitchen_reminded_day;
ALTER TABLE reminders DROP COLUMN kitchen_last_day;
ALTER TABLE reminders DROP COLUMN kitchen_minute;
