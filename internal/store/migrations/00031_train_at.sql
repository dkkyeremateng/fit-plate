-- +goose Up
-- When someone wants to train on one day, in minutes after midnight, if that isn't their usual time. Their reminder comes then.
ALTER TABLE recovery_days ADD COLUMN train_at INTEGER CHECK (train_at BETWEEN 0 AND 1439);

-- +goose Down
ALTER TABLE recovery_days DROP COLUMN train_at;
