package store

import (
	"context"
	"database/sql"
	"time"
)

// RecoveryDay is how someone was on a day, and what they did to recover. Nil means they didn't say, or didn't do it.
type RecoveryDay struct {
	Date       string
	SleepHours *int // 5 is five or less, 9 is nine or more
	Feels      *string
	Sore       map[string]int // by muscle: 0 not sore, 1 a bit, 2 very
	Stretch    *int           // minutes
	EasyMoves  *int           // minutes
	RestDay    *bool
	TrainAt    *int // minutes after midnight, for that day only
}

// Recovery reads someone's days from a day on, oldest first. Only ever for the person themselves.
func (s *Store) Recovery(ctx context.Context, userID, from string) ([]RecoveryDay, error) {
	list, at := []RecoveryDay{}, map[string]int{}
	err := each(ctx, s.db, func(r *sql.Rows) error {
		d := RecoveryDay{Sore: map[string]int{}}
		err := r.Scan(&d.Date, &d.SleepHours, &d.Feels, &d.Stretch, &d.EasyMoves, &d.RestDay, &d.TrainAt)
		at[d.Date] = len(list)
		list = append(list, d)
		return err
	}, "SELECT on_date, sleep_hours, feels, stretch_minutes, easy_moves_minutes, rest_day, train_at FROM recovery_days WHERE user_id = ? AND on_date >= ? ORDER BY on_date", userID, from)
	if err != nil {
		return nil, err
	}
	err = each(ctx, s.db, func(r *sql.Rows) error {
		var day, muscle string
		var level int
		err := r.Scan(&day, &muscle, &level)
		if i, ok := at[day]; ok {
			list[i].Sore[muscle] = level
		}
		return err
	}, "SELECT on_date, muscle, level FROM sore_muscles WHERE user_id = ? AND on_date >= ?", userID, from)
	return list, err
}

// ChangeRecovery saves what is filled in for a day. Everything else stays as it was, so two phones don't undo each other.
func (s *Store) ChangeRecovery(ctx context.Context, u User, d RecoveryDay) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		if d.TrainAt != nil {
			if err := s.remindAgain(ctx, tx, u, d.Date, *d.TrainAt); err != nil {
				return err
			}
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO recovery_days (user_id, on_date, sleep_hours, feels, stretch_minutes, easy_moves_minutes, rest_day, train_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, coalesce(?7, 0), ?8)
			ON CONFLICT DO UPDATE SET sleep_hours = coalesce(?3, sleep_hours), feels = coalesce(?4, feels), stretch_minutes = coalesce(?5, stretch_minutes),
				easy_moves_minutes = coalesce(?6, easy_moves_minutes), rest_day = coalesce(?7, rest_day), train_at = coalesce(?8, train_at)`,
			u.ID, d.Date, d.SleepHours, d.Feels, d.Stretch, d.EasyMoves, d.RestDay, d.TrainAt); err != nil {
			return err
		}
		for muscle, level := range d.Sore {
			if _, err := tx.ExecContext(ctx, "INSERT INTO sore_muscles (user_id, on_date, muscle, level) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET level = excluded.level", u.ID, d.Date, muscle, level); err != nil {
				return err
			}
		}
		return nil
	})
}

// Joined is when someone's account was made.
func (s *Store) Joined(ctx context.Context, userID string) (time.Time, error) {
	var at int64
	err := s.db.QueryRowContext(ctx, "SELECT created_at FROM users WHERE id = ?", userID).Scan(&at)
	return time.UnixMilli(at), missing(err)
}
