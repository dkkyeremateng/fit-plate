-- New accounts start with the home dumbbell set. This gives it to earlier ones that never listed their dumbbells.
-- The numbers match HomeSet in internal/training.

-- +goose Up
INSERT INTO plate_sets (user_id, bar_kg, max_per_end)
SELECT user_id, 0.5, 4 FROM user_equipment
WHERE equipment = 'dumbbells'
  AND user_id NOT IN (SELECT user_id FROM plate_sets)
  AND user_id NOT IN (SELECT user_id FROM equipment_weights WHERE equipment = 'dumbbells');
INSERT INTO plate_set_plates (user_id, plate_kg, quantity)
SELECT s.user_id, p.column1, p.column2 FROM plate_sets s, (VALUES (3, 8), (2.5, 4), (1.25, 4)) p
WHERE NOT EXISTS (SELECT 1 FROM plate_set_plates o WHERE o.user_id = s.user_id);

-- +goose Down
SELECT 1; -- people may have changed their set since, so it stays
