package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"fitplate/internal/training"
)

const planColumns = "id, source, goal, level, minutes, days, leave_out, equipment, bodyweight_only, created_at, kept_at"

// Plan reads the workouts someone does now.
func (s *Store) Plan(ctx context.Context, userID string) (training.Plan, error) {
	return readPlan(ctx, s.db, "SELECT "+planColumns+" FROM workout_plans WHERE user_id = ? AND replaced_at IS NULL", userID)
}

// PlanAt reads the workouts someone did at a moment in the past.
func (s *Store) PlanAt(ctx context.Context, userID string, at time.Time) (training.Plan, error) {
	return readPlan(ctx, s.db, "SELECT "+planColumns+" FROM workout_plans WHERE user_id = ? AND created_at <= ? ORDER BY created_at DESC, id DESC LIMIT 1", userID, at.UnixMilli())
}

// UsualPlan reads the last workouts someone did with their equipment, and the lasting swaps they had in them.
func (s *Store) UsualPlan(ctx context.Context, userID string) (training.Plan, training.Swaps, error) {
	const last = " FROM workout_plans WHERE user_id = ? AND bodyweight_only = 0 ORDER BY created_at DESC, id DESC LIMIT 1"
	swaps := training.Swaps{"A": {}, "B": {}}
	p, err := readPlan(ctx, s.db, "SELECT "+planColumns+last, userID)
	if err != nil {
		return p, swaps, err
	}
	var raw []byte
	var list [][3]string
	if err := s.db.QueryRowContext(ctx, "SELECT swaps"+last, userID).Scan(&raw); errors.Is(err, sql.ErrNoRows) {
		return p, swaps, nil
	} else if err != nil {
		return p, swaps, err
	}
	if err := json.Unmarshal(raw, &list); err != nil {
		return p, swaps, err
	}
	for _, x := range list {
		if swaps[x[0]] != nil {
			swaps[x[0]][x[1]] = x[2]
		}
	}
	return p, swaps, nil
}

func readPlan(ctx context.Context, q querier, query string, args ...any) (training.Plan, error) {
	p, id := training.Plan{Workouts: map[string][]training.Slot{}}, int64(0)
	var leaveOut, equipment []byte
	var made int64
	var kept *int64
	err := q.QueryRowContext(ctx, query, args...).Scan(&id, &p.Source, &p.Goal, &p.Level, &p.Minutes, &p.Days, &leaveOut, &equipment, &p.BodyweightOnly, &made, &kept)
	if errors.Is(err, sql.ErrNoRows) {
		return training.StandardPlan(), nil
	} else if err != nil {
		return p, err
	}
	if err := errors.Join(json.Unmarshal(leaveOut, &p.LeaveOut), json.Unmarshal(equipment, &p.Equipment)); err != nil {
		return p, err
	}
	if made > 0 {
		p.MadeAt = time.UnixMilli(made).UTC()
	}
	if at := moment(kept); at != nil {
		p.KeptAt = *at
	}
	if p.Source == training.Standard {
		p.Workouts = training.StandardPlan().Workouts // they come with each release
		return p, nil
	}
	return p, each(ctx, q, func(r *sql.Rows) error {
		var label string
		var slot training.Slot
		err := r.Scan(&label, &slot.ExerciseID, &slot.Sets)
		p.Workouts[label] = append(p.Workouts[label], slot)
		return err
	}, "SELECT label, exercise_id, sets FROM plan_exercises WHERE plan_id = ? ORDER BY label, position", id)
}

func addPlan(ctx context.Context, tx *sql.Tx, userID string, p training.Plan, at int64) error {
	list := func(items []string) string {
		if items == nil {
			items = []string{}
		}
		raw, _ := json.Marshal(items) // plain text always encodes
		return string(raw)
	}
	added, err := tx.ExecContext(ctx, "INSERT INTO workout_plans (user_id, source, goal, level, minutes, days, leave_out, equipment, bodyweight_only, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
		userID, p.Source, p.Goal, p.Level, p.Minutes, p.Days, list(p.LeaveOut), list(p.Equipment), p.BodyweightOnly, at)
	if err != nil || p.Source == training.Standard {
		return err
	}
	id, err := added.LastInsertId()
	if err != nil {
		return err
	}
	for label, slots := range p.Workouts {
		for i, slot := range slots {
			if _, err := tx.ExecContext(ctx, "INSERT INTO plan_exercises (plan_id, label, position, exercise_id, sets) VALUES (?, ?, ?, ?, ?)", id, label, i, slot.ExerciseID, slot.Sets); err != nil {
				return err
			}
		}
	}
	return nil
}

// UsePlan starts new workouts. keep holds the weights and reps to carry over. Lasting swaps belonged to the old
// workouts, so they go. A plan made by rules also sets the person's experience to the one they chose for it.
func (s *Store) UsePlan(ctx context.Context, userID string, p training.Plan, keep []training.Answer) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		if err := s.replacePlan(ctx, tx, userID, p, nil, keep); err != nil || p.Source == training.Standard {
			return err
		}
		_, err := tx.ExecContext(ctx, "UPDATE users SET experience = ? WHERE id = ?", p.Level, userID)
		return err
	})
}

// RestorePlan goes back from bodyweight workouts to p, the usual ones, with their lasting swaps. Targets come from the
// history, so they need no help. The experience chosen for the bodyweight workouts goes too, unless it was changed since.
func (s *Store) RestorePlan(ctx context.Context, userID string, p training.Plan, swaps training.Swaps) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx, `UPDATE users SET experience = coalesce((SELECT experience_then FROM workout_plans
			WHERE user_id = users.id AND bodyweight_only = 0 ORDER BY created_at DESC, id DESC LIMIT 1), experience)
			WHERE id = ? AND experience = (SELECT level FROM workout_plans WHERE user_id = users.id AND replaced_at IS NULL)`, userID); err != nil {
			return err
		}
		return s.replacePlan(ctx, tx, userID, p, swaps, nil)
	})
}

func (s *Store) replacePlan(ctx context.Context, tx *sql.Tx, userID string, p training.Plan, swaps training.Swaps, keep []training.Answer) error {
	if err := ensurePlan(ctx, tx, userID); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `UPDATE workout_plans SET replaced_at = ?, experience_then = (SELECT experience FROM users WHERE id = user_id),
		swaps = (SELECT json_group_array(json_array(label, planned_id, exercise_id)) FROM exercise_swaps WHERE user_id = ?)
		WHERE user_id = ? AND replaced_at IS NULL`, s.now(), userID, userID); err != nil {
		return err
	}
	if err := addPlan(ctx, tx, userID, p, s.now()); err != nil {
		return err
	}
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
	for _, a := range keep {
		if err := s.addAnswer(ctx, tx, userID, a); err != nil {
			return err
		}
	}
	return nil
}

// ensurePlan writes down the standard workouts for someone who never chose any, so there is a row to change.
func ensurePlan(ctx context.Context, tx *sql.Tx, userID string) error {
	var n int
	if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM workout_plans WHERE user_id = ? AND replaced_at IS NULL", userID).Scan(&n); err != nil || n > 0 {
		return err
	}
	return addPlan(ctx, tx, userID, training.StandardPlan(), 0)
}

// KeepPlan keeps someone's workouts after an offer. equipment is what they have now, or nil when they were asked after six weeks.
func (s *Store) KeepPlan(ctx context.Context, userID string, equipment []string) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		if err := ensurePlan(ctx, tx, userID); err != nil {
			return err
		}
		if equipment == nil {
			_, err := tx.ExecContext(ctx, "UPDATE workout_plans SET kept_at = ? WHERE user_id = ? AND replaced_at IS NULL", s.now(), userID)
			return err
		}
		raw, err := json.Marshal(equipment)
		if err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, "UPDATE workout_plans SET equipment = ? WHERE user_id = ? AND replaced_at IS NULL", string(raw), userID)
		return err
	})
}
