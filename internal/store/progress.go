package store

import (
	"context"
	"database/sql"
	"time"

	"fitplate/internal/training"
)

// Weights reads someone's weights from a day on, oldest first.
func (s *Store) Weights(ctx context.Context, userID, from string) ([]training.DayWeight, error) {
	var list []training.DayWeight
	err := each(ctx, s.db, func(r *sql.Rows) error {
		var w training.DayWeight
		err := r.Scan(&w.Date, &w.Kg)
		list = append(list, w)
		return err
	}, "SELECT logged_date, weight_kg FROM weight_logs WHERE user_id = ? AND logged_date >= ? ORDER BY logged_date", userID, from)
	return list, err
}

// SetWeight saves someone's weight for a day, in place of any earlier one.
func (s *Store) SetWeight(ctx context.Context, userID, day string, kg float64) error {
	_, err := s.db.ExecContext(ctx, "INSERT INTO weight_logs (user_id, logged_date, weight_kg) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET weight_kg = excluded.weight_kg", userID, day, kg)
	return err
}

// RemoveWeight takes back the weight for a day, if there is one.
func (s *Store) RemoveWeight(ctx context.Context, userID, day string) error {
	_, err := s.db.ExecContext(ctx, "DELETE FROM weight_logs WHERE user_id = ? AND logged_date = ?", userID, day)
	return err
}

// Waist is someone's waist on one day.
type Waist struct {
	Date string
	Cm   float64
}

// Waists reads someone's waist measurements from a day on, oldest first.
func (s *Store) Waists(ctx context.Context, userID, from string) ([]Waist, error) {
	var list []Waist
	err := each(ctx, s.db, func(r *sql.Rows) error {
		var w Waist
		err := r.Scan(&w.Date, &w.Cm)
		list = append(list, w)
		return err
	}, "SELECT logged_date, waist_cm FROM waist_logs WHERE user_id = ? AND logged_date >= ? ORDER BY logged_date", userID, from)
	return list, err
}

// SetWaist saves someone's waist for a day, in place of any earlier one.
func (s *Store) SetWaist(ctx context.Context, userID, day string, cm float64) error {
	_, err := s.db.ExecContext(ctx, "INSERT INTO waist_logs (user_id, logged_date, waist_cm) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET waist_cm = excluded.waist_cm", userID, day, cm)
	return err
}

// RemoveWaist takes back the waist for a day, if there is one.
func (s *Store) RemoveWaist(ctx context.Context, userID, day string) error {
	_, err := s.db.ExecContext(ctx, "DELETE FROM waist_logs WHERE user_id = ? AND logged_date = ?", userID, day)
	return err
}

// Walks reads the days someone went for a walk, from a day on.
func (s *Store) Walks(ctx context.Context, userID, from string) ([]string, error) {
	return s.days(ctx, "SELECT logged_date FROM activity_logs WHERE user_id = ? AND type = 'walk' AND logged_date >= ? ORDER BY logged_date", userID, from)
}

// WorkoutDays reads the days someone finished a workout with sets of their own, from a day on.
func (s *Store) WorkoutDays(ctx context.Context, userID, from string) ([]string, error) {
	return s.days(ctx, `SELECT DISTINCT performed_on FROM workout_people p WHERE user_id = ? AND deleted_at IS NULL AND performed_on >= ?
		AND EXISTS (SELECT 1 FROM exercise_logs x WHERE x.workout_id = p.workout_id AND x.user_id = p.user_id) ORDER BY performed_on`, userID, from)
}

func (s *Store) days(ctx context.Context, query string, args ...any) ([]string, error) {
	list := []string{}
	err := each(ctx, s.db, func(r *sql.Rows) error {
		var day string
		err := r.Scan(&day)
		list = append(list, day)
		return err
	}, query, args...)
	return list, err
}

// SetWalk saves that someone went for a walk on a day. Doing it twice is the same as once.
func (s *Store) SetWalk(ctx context.Context, userID, day string) error {
	_, err := s.db.ExecContext(ctx, "INSERT INTO activity_logs (user_id, type, logged_date) VALUES (?, 'walk', ?) ON CONFLICT DO NOTHING", userID, day)
	return err
}

// RemoveWalk takes back a walk, if there is one.
func (s *Store) RemoveWalk(ctx context.Context, userID, day string) error {
	_, err := s.db.ExecContext(ctx, "DELETE FROM activity_logs WHERE user_id = ? AND type = 'walk' AND logged_date = ?", userID, day)
	return err
}

// PlannedDays finds how many workouts someone planned for the week that ends just before a moment. A plan counts for the
// whole week it was made in, and a later one never changes a week that is over. The days they chose to train go before its number.
func (s *Store) PlannedDays(ctx context.Context, userID string) (func(end time.Time) int, error) {
	type plan struct {
		made int64
		days int
	}
	read := func(query string) (list []plan, err error) { // newest first
		return list, each(ctx, s.db, func(r *sql.Rows) error {
			var p plan
			err := r.Scan(&p.made, &p.days)
			list = append(list, p)
			return err
		}, query, userID)
	}
	plans, err := read("SELECT created_at, days FROM workout_plans WHERE user_id = ? ORDER BY created_at DESC, id DESC")
	if err != nil {
		return nil, err
	}
	chosen, err := read("SELECT chosen_at, days FROM training_days WHERE user_id = ? ORDER BY chosen_at DESC")
	return func(end time.Time) int {
		for _, p := range chosen {
			if p.made < end.UnixMilli() {
				return len(daysOf(p.days))
			}
		}
		for _, p := range plans {
			if p.made < end.UnixMilli() {
				return p.days
			}
		}
		return training.StandardPlan().Days
	}, err
}
