package store

import (
	"context"
	"database/sql"

	"fitplate/internal/training"
)

// ExerciseChoice is what someone said about an exercise.
type ExerciseChoice struct {
	ExerciseID string
	Hidden     bool // never show it
	Note       string
}

// ExerciseChoices lists every exercise someone hid or wrote a note on.
func (s *Store) ExerciseChoices(ctx context.Context, userID string) ([]ExerciseChoice, error) {
	list := []ExerciseChoice{}
	err := each(ctx, s.db, func(r *sql.Rows) error {
		var c ExerciseChoice
		err := r.Scan(&c.ExerciseID, &c.Hidden, &c.Note)
		list = append(list, c)
		return err
	}, "SELECT exercise_id, hidden, note FROM exercise_choices WHERE user_id = ? ORDER BY exercise_id", userID)
	return list, err
}

// SetExerciseChoice saves one choice. A nil hidden or note stays as it was. Swaps, unless nil, replace the lasting swaps,
// for when a hidden exercise was in the workouts.
func (s *Store) SetExerciseChoice(ctx context.Context, userID, exerciseID string, hidden *bool, note *string, swaps training.Swaps) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx, `INSERT INTO exercise_choices (user_id, exercise_id, hidden, note) VALUES (?1, ?2, coalesce(?3, 0), coalesce(?4, ''))
			ON CONFLICT DO UPDATE SET hidden = coalesce(?3, hidden), note = coalesce(?4, note)`, userID, exerciseID, hidden, note); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, "DELETE FROM exercise_choices WHERE user_id = ? AND hidden = 0 AND note = ''", userID); err != nil || swaps == nil {
			return err
		}
		return setSwaps(ctx, tx, userID, swaps)
	})
}

func setSwaps(ctx context.Context, tx *sql.Tx, userID string, swaps training.Swaps) error {
	if _, err := tx.ExecContext(ctx, "DELETE FROM exercise_swaps WHERE user_id = ?", userID); err != nil {
		return err
	}
	for label, list := range swaps {
		for planned, use := range list {
			if _, err := tx.ExecContext(ctx, "INSERT INTO exercise_swaps (user_id, label, planned_id, exercise_id) VALUES (?, ?, ?, ?)", userID, label, planned, use); err != nil {
				return err
			}
		}
	}
	return nil
}
