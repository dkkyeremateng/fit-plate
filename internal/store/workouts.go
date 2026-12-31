package store

import (
	"bytes"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"fitplate/internal/training"
)

// lateSync is how long after "log for me" ends a phone may still send sets from before then.
const lateSync = 30 * 24 * time.Hour

// LoggedSet is one finished set. WeightKg is nil for bodyweight.
type LoggedSet struct {
	WeightKg   *float64
	Reps       int
	TargetReps int
	Guided     bool `json:",omitempty"` // left out when false, so workouts saved before it existed still match
}

// ExerciseLog is one exercise in a workout.
type ExerciseLog struct {
	ExerciseID string
	Felt       string // easy, good, hard or empty
	Sets       []LoggedSet
}

// Workout is one person's half of a workout.
type Workout struct {
	ID          string
	Revision    int64
	Label       string
	Name        string
	Mode        string
	StartedAt   *time.Time
	FinishedAt  *time.Time
	PerformedOn string // empty until finished
	WithPartner bool
	Exercises   []ExerciseLog
	Deleted     bool
	ChangeNo    int64
	sortAt      int64
}

// Finished reports whether the workout is over.
func (w Workout) Finished() bool { return w.PerformedOn != "" }

// What happened to a partner's sets.
const (
	PartnerSaved      = "saved"
	PartnerNotAllowed = "not_allowed"
	PartnerEdited     = "edited_by_partner"
	PartnerDeleted    = "deleted_by_partner"
)

// PartnerHalf is the partner's sets, logged on this person's phone.
type PartnerHalf struct {
	UserID    string
	Exercises []ExerciseLog
}

// longestWorkout: with more than this between start and finish, it was left open, so the start says nothing about the day.
const longestWorkout = 12 * time.Hour

// DayOf is the day a workout counts for: the one it was started on, so one that runs past midnight stays on its evening.
// A phone with a fast clock can't push it into tomorrow, wherever someone lives.
func DayOf(started, finished *time.Time, now time.Time, zone *time.Location) string {
	at := now
	if finished != nil {
		at = *finished
	}
	if started != nil && !started.After(at) && at.Sub(*started) < longestWorkout {
		at = *started
	}
	return min(at.In(zone).Format(time.DateOnly), now.In(zone).Format(time.DateOnly))
}

// content is what makes two saves the same.
func (w Workout) content() []byte {
	raw, err := json.Marshal([]any{millis(w.FinishedAt), w.PerformedOn, w.Exercises})
	if err != nil {
		panic(err) // plain values always encode
	}
	sum := sha256.Sum256(raw)
	return sum[:]
}

// SaveWorkout saves the owner's half and, when allowed, their partner's. w.PerformedOn says whether it is finished.
// It returns what happened to the partner's half, or "" if none was sent.
func (s *Store) SaveWorkout(ctx context.Context, userID string, w Workout, partner *PartnerHalf) (string, error) {
	result := ""
	err := s.write(ctx, func(tx *sql.Tx) error {
		var starter string
		err := tx.QueryRowContext(ctx, "SELECT started_by FROM workouts WHERE id = ?", w.ID).Scan(&starter)
		switch {
		case errors.Is(err, sql.ErrNoRows):
			starter = userID
			if _, err := tx.ExecContext(ctx, "INSERT INTO workouts (id, started_by, label, name, mode, started_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
				w.ID, userID, w.Label, w.Name, w.Mode, millis(w.StartedAt), s.now()); err != nil {
				return err
			}
		case err != nil:
			return err
		default:
			var revision int64
			var hash []byte
			var day sql.NullString
			var deleted sql.NullInt64
			err := tx.QueryRowContext(ctx, "SELECT revision, content_hash, performed_on, deleted_at FROM workout_people WHERE workout_id = ? AND user_id = ?", w.ID, userID).Scan(&revision, &hash, &day, &deleted)
			if err != nil {
				return missing(err) // someone else's workout
			}
			switch {
			case deleted.Valid:
				return ErrDeleted
			case w.Revision < revision, w.Revision == revision && !bytes.Equal(hash, w.content()):
				return ErrRevision
			case day.Valid && !w.Finished():
				return ErrUnfinished
			}
		}
		if err := s.saveHalf(ctx, tx, userID, userID, w); err != nil {
			return err
		}
		if partner == nil {
			return nil
		}
		result, err = s.savePartner(ctx, tx, starter, userID, w, *partner)
		return err
	})
	return result, err
}

func (s *Store) savePartner(ctx context.Context, tx *sql.Tx, starter, userID string, w Workout, half PartnerHalf) (string, error) {
	if starter != userID {
		return PartnerNotAllowed, nil
	}
	// The start time saved first is the one that counts, so it can't be moved into an allowed period later.
	var started sql.NullInt64
	if err := tx.QueryRowContext(ctx, "SELECT started_at FROM workouts WHERE id = ?", w.ID).Scan(&started); err != nil {
		return "", err
	}
	var until sql.NullInt64 // when the permission ended, empty while it lasts
	err := tx.QueryRowContext(ctx, `SELECT g.until_at FROM log_grants g JOIN partnerships p ON p.id = g.partnership_id
		WHERE g.user_id = ?1 AND ?2 IN (p.user_a_id, p.user_b_id) AND ?1 <> ?2 AND g.from_at <= ?3 AND (g.until_at IS NULL OR (g.until_at > ?3 AND g.until_at > ?4))
		ORDER BY g.until_at IS NULL DESC, g.until_at DESC LIMIT 1`, half.UserID, userID, started, s.now()-lateSync.Milliseconds()).Scan(&until)
	if errors.Is(err, sql.ErrNoRows) || err == nil && !started.Valid {
		return PartnerNotAllowed, nil
	} else if err != nil {
		return "", err
	}
	// Only sets from before the end may still arrive. A workout that was going on then may be finished.
	if until.Valid && w.FinishedAt != nil && w.FinishedAt.UnixMilli() > until.Int64+longestWorkout.Milliseconds() {
		return PartnerNotAllowed, nil
	}
	var by string
	var deleted sql.NullInt64
	var day sql.NullString
	var saved []byte
	err = tx.QueryRowContext(ctx, "SELECT logged_by, deleted_at, performed_on, content_hash FROM workout_people WHERE workout_id = ? AND user_id = ?", w.ID, half.UserID).Scan(&by, &deleted, &day, &saved)
	switch {
	case errors.Is(err, sql.ErrNoRows) && len(half.Exercises) == 0:
		return PartnerSaved, nil
	case err != nil && !errors.Is(err, sql.ErrNoRows):
		return "", err
	case deleted.Valid:
		return PartnerDeleted, nil
	case by == half.UserID:
		return PartnerEdited, nil
	}
	theirs := Workout{ID: w.ID, Revision: w.Revision, StartedAt: w.StartedAt, FinishedAt: w.FinishedAt, Exercises: half.Exercises}
	if w.Finished() {
		u, err := scanUser(tx.QueryRowContext(ctx, "SELECT "+userColumns+" FROM users WHERE id = ?", half.UserID))
		if err != nil {
			return "", err
		}
		theirs.PerformedOn = DayOf(w.StartedAt, w.FinishedAt, s.Now(), u.Location())
	}
	if until.Valid && day.Valid && !bytes.Equal(saved, theirs.content()) { // it was finished, so it is theirs now
		return PartnerNotAllowed, nil
	}
	return PartnerSaved, s.saveHalf(ctx, tx, half.UserID, userID, theirs)
}

// saveHalf replaces one person's half, unless it is already saved just like this.
func (s *Store) saveHalf(ctx context.Context, tx *sql.Tx, userID, by string, w Workout) error {
	var same int
	hash := w.content()
	if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM workout_people WHERE workout_id = ? AND user_id = ? AND content_hash = ? AND revision = ?", w.ID, userID, hash, w.Revision).Scan(&same); err != nil || same > 0 {
		return err
	}
	change, err := nextChange(ctx, tx)
	if err != nil {
		return err
	}
	sortAt := s.now()
	if w.FinishedAt != nil {
		sortAt = w.FinishedAt.UnixMilli()
	}
	var day *string
	if w.Finished() {
		day = &w.PerformedOn
	}
	// A workout added without a time keeps the place it first had.
	if _, err := tx.ExecContext(ctx, `INSERT INTO workout_people (workout_id, user_id, logged_by, revision, content_hash, finished_at, performed_on, sort_at, change_no) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
		ON CONFLICT (workout_id, user_id) DO UPDATE SET logged_by = ?3, revision = ?4, content_hash = ?5, finished_at = ?6, performed_on = ?7, sort_at = CASE WHEN ?6 IS NULL THEN sort_at ELSE ?8 END, change_no = ?9`,
		w.ID, userID, by, w.Revision, hash, millis(w.FinishedAt), day, sortAt, change); err != nil {
		return err
	}
	// Undoing or easing a lift that is no longer in the workout goes with it, as it does when the whole workout is deleted.
	left := []string{}
	for _, e := range w.Exercises {
		left = append(left, e.ExerciseID)
	}
	still, err := json.Marshal(left)
	if err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM target_answers WHERE user_id = ?1 AND after_workout_id = ?2 AND kind IN ('undo', 'easier')
		AND exercise_id IN (SELECT exercise_id FROM exercise_logs WHERE workout_id = ?2 AND user_id = ?1) AND exercise_id NOT IN (SELECT value FROM json_each(?3))`, userID, w.ID, string(still)); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM exercise_logs WHERE workout_id = ? AND user_id = ?", w.ID, userID); err != nil {
		return err
	}
	for i, e := range w.Exercises {
		if _, err := tx.ExecContext(ctx, "INSERT INTO exercise_logs (workout_id, user_id, exercise_id, position, felt) VALUES (?, ?, ?, ?, NULLIF(?, ''))", w.ID, userID, e.ExerciseID, i, e.Felt); err != nil {
			return err
		}
		for n, set := range e.Sets {
			if _, err := tx.ExecContext(ctx, "INSERT INTO set_logs (workout_id, user_id, exercise_id, set_num, weight_kg, reps, target_reps, guided) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
				w.ID, userID, e.ExerciseID, n+1, set.WeightKg, set.Reps, set.TargetReps, set.Guided); err != nil {
				return err
			}
		}
	}
	return nil
}

func nextChange(ctx context.Context, tx *sql.Tx) (int64, error) {
	var n int64
	err := tx.QueryRowContext(ctx, "UPDATE change_counter SET value = value + 1 RETURNING value").Scan(&n)
	return n, err
}

// DeleteWorkout removes someone's half and its sets. A small record stays, so other phones learn it has gone.
// Leaving a workout that isn't finished also takes back what was logged for a partner.
func (s *Store) DeleteWorkout(ctx context.Context, userID, id string) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		var deleted sql.NullInt64
		var day sql.NullString
		if err := tx.QueryRowContext(ctx, "SELECT deleted_at, performed_on FROM workout_people WHERE workout_id = ? AND user_id = ?", id, userID).Scan(&deleted, &day); err != nil || deleted.Valid {
			return missing(err)
		}
		if err := s.deleteHalf(ctx, tx, userID, id); err != nil || day.Valid {
			return err
		}
		var partner string
		err := tx.QueryRowContext(ctx, "SELECT user_id FROM workout_people WHERE workout_id = ?1 AND user_id <> ?2 AND logged_by = ?2 AND performed_on IS NULL AND deleted_at IS NULL", id, userID).Scan(&partner)
		if errors.Is(err, sql.ErrNoRows) {
			return nil
		} else if err != nil {
			return err
		}
		return s.deleteHalf(ctx, tx, partner, id)
	})
}

func (s *Store) deleteHalf(ctx context.Context, tx *sql.Tx, userID, id string) error {
	change, err := nextChange(ctx, tx)
	if err != nil {
		return err
	}
	if err := moveAnswers(ctx, tx, userID, id); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM exercise_logs WHERE workout_id = ? AND user_id = ?", id, userID); err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, "UPDATE workout_people SET deleted_at = ?, change_no = ? WHERE workout_id = ? AND user_id = ?", s.now(), change, id, userID)
	return err
}

// moveAnswers keeps the choices someone made after a workout that is about to go. They move to the workout before it.
// Undoing or easing a lift that was part of the workout goes with it.
func moveAnswers(ctx context.Context, tx *sql.Tx, userID, id string) error {
	if _, err := tx.ExecContext(ctx, `DELETE FROM target_answers WHERE user_id = ?1 AND after_workout_id = ?2 AND kind IN ('undo', 'easier')
		AND exercise_id IN (SELECT exercise_id FROM exercise_logs WHERE workout_id = ?2 AND user_id = ?1)`, userID, id); err != nil {
		return err
	}
	list, err := readWorkouts(ctx, tx, userID, history+`AND (p.performed_on, p.sort_at, w.id) < (SELECT performed_on, sort_at, workout_id FROM workout_people WHERE workout_id = ? AND user_id = ?)
		ORDER BY p.performed_on DESC, p.sort_at DESC, w.id DESC LIMIT 1`, id, userID)
	if err != nil {
		return err
	}
	before := ""
	if len(list) > 0 {
		before = list[0].ID
	}
	_, err = tx.ExecContext(ctx, "UPDATE target_answers SET after_workout_id = ? WHERE user_id = ? AND after_workout_id = ?", before, userID, id)
	return err
}

const workoutQuery = `SELECT w.id, p.revision, w.label, w.name, w.mode, w.started_at, p.finished_at, coalesce(p.performed_on, ''), p.sort_at, p.deleted_at IS NOT NULL, p.change_no,
	EXISTS (SELECT 1 FROM exercise_logs x WHERE x.workout_id = w.id AND x.user_id <> p.user_id)
	FROM workout_people p JOIN workouts w ON w.id = p.workout_id WHERE p.user_id = ?`

// workouts runs workoutQuery with more conditions, then fills in the sets.
func (s *Store) workouts(ctx context.Context, userID, where string, args ...any) ([]Workout, error) {
	// One read transaction, so the sets always match the workouts.
	tx, err := s.db.BeginTx(ctx, &sql.TxOptions{ReadOnly: true})
	if err != nil {
		return nil, err
	}
	list, err := readWorkouts(ctx, tx, userID, where, args...)
	return list, errors.Join(err, ignoreDone(tx.Rollback()))
}

func readWorkouts(ctx context.Context, q querier, userID, where string, args ...any) ([]Workout, error) {
	list := []Workout{}
	err := each(ctx, q, func(r *sql.Rows) error {
		var w Workout
		var started, finished *int64
		err := r.Scan(&w.ID, &w.Revision, &w.Label, &w.Name, &w.Mode, &started, &finished, &w.PerformedOn, &w.sortAt, &w.Deleted, &w.ChangeNo, &w.WithPartner)
		w.StartedAt, w.FinishedAt = moment(started), moment(finished)
		list = append(list, w)
		return err
	}, workoutQuery+" "+where, append([]any{userID}, args...)...)
	if err != nil || len(list) == 0 {
		return list, err
	}
	ids := make([]string, len(list))
	at := map[string]*Workout{}
	for i := range list {
		ids[i] = list[i].ID
		at[list[i].ID] = &list[i]
	}
	wanted, err := json.Marshal(ids)
	if err != nil {
		return nil, err
	}
	err = each(ctx, q, func(r *sql.Rows) error {
		var id, exercise, felt string
		var set LoggedSet
		if err := r.Scan(&id, &exercise, &felt, &set.WeightKg, &set.Reps, &set.TargetReps, &set.Guided); err != nil {
			return err
		}
		w := at[id]
		if n := len(w.Exercises); n == 0 || w.Exercises[n-1].ExerciseID != exercise {
			w.Exercises = append(w.Exercises, ExerciseLog{ExerciseID: exercise, Felt: felt})
		}
		last := &w.Exercises[len(w.Exercises)-1]
		last.Sets = append(last.Sets, set)
		return nil
	}, `SELECT l.workout_id, l.exercise_id, coalesce(l.felt, ''), s.weight_kg, s.reps, s.target_reps, s.guided
		FROM exercise_logs l JOIN set_logs s USING (workout_id, user_id, exercise_id)
		WHERE l.user_id = ? AND l.workout_id IN (SELECT value FROM json_each(?)) ORDER BY l.workout_id, l.position, s.set_num`, userID, string(wanted))
	return list, err
}

// Workout reads someone's half of one workout.
func (s *Store) Workout(ctx context.Context, userID, id string) (Workout, error) {
	list, err := s.workouts(ctx, userID, "AND w.id = ? AND p.deleted_at IS NULL", id)
	if err == nil && len(list) == 0 {
		err = ErrNotFound
	}
	if err != nil {
		return Workout{}, err
	}
	return list[0], nil
}

// history is a finished workout this person did at least one set in.
const history = `AND p.deleted_at IS NULL AND p.performed_on IS NOT NULL AND EXISTS (SELECT 1 FROM exercise_logs x WHERE x.workout_id = w.id AND x.user_id = p.user_id) `

// Place marks where a page of history ended.
type Place struct {
	Day    string `json:"d"`
	SortAt int64  `json:"s"`
	ID     string `json:"i"`
}

// Place is where this workout sits in history.
func (w Workout) Place() Place { return Place{w.PerformedOn, w.sortAt, w.ID} }

// History reads finished workouts, newest first, starting after the given place.
func (s *Store) History(ctx context.Context, userID string, after *Place, limit int) ([]Workout, error) {
	if after == nil {
		after = &Place{Day: "9999"}
	}
	return s.workouts(ctx, userID, history+"AND (p.performed_on, p.sort_at, w.id) < (?, ?, ?) ORDER BY p.performed_on DESC, p.sort_at DESC, w.id DESC LIMIT ?", after.Day, after.SortAt, after.ID, limit)
}

// Changes reads workouts saved or deleted after a change number, oldest change first.
func (s *Store) Changes(ctx context.Context, userID string, after int64, limit int) ([]Workout, error) {
	return s.workouts(ctx, userID, "AND p.change_no > ? ORDER BY p.change_no LIMIT ?", after, limit)
}

// Record is everything the training rules need to know about one person.
type Record struct {
	History []training.Workout // oldest first
	Answers []training.Answer
	Swaps   training.Swaps
	Plan    training.Plan
}

// Record reads one person's whole training record.
func (s *Store) Record(ctx context.Context, userID string) (Record, error) {
	rec := Record{Swaps: training.Swaps{"A": {}, "B": {}}}
	var err error
	if rec.Plan, err = s.Plan(ctx, userID); err != nil {
		return rec, err
	}
	list, err := s.workouts(ctx, userID, history+"ORDER BY p.performed_on, p.sort_at, w.id")
	if err != nil {
		return rec, err
	}
	for _, w := range list {
		t := training.Workout{ID: w.ID, Date: w.PerformedOn, Label: w.Label, Lifts: map[string]training.Lift{}}
		for _, e := range w.Exercises {
			lift := training.Lift{Felt: e.Felt}
			for _, set := range e.Sets {
				kg := 0.0
				if set.WeightKg != nil {
					kg = *set.WeightKg
				}
				lift.Sets = append(lift.Sets, training.Set{Weight: kg, Reps: set.Reps, Target: set.TargetReps, Guided: set.Guided})
			}
			t.Lifts[e.ExerciseID] = lift
		}
		rec.History = append(rec.History, t)
	}
	err = each(ctx, s.db, func(r *sql.Rows) error {
		var a training.Answer
		err := r.Scan(&a.Kind, &a.ExerciseID, &a.After, &a.Accepted, &a.Weight, &a.Reps, &a.DaysAway)
		rec.Answers = append(rec.Answers, a)
		return err
	}, "SELECT kind, exercise_id, after_workout_id, accepted, weight_kg, reps, days_away FROM target_answers WHERE user_id = ? ORDER BY id", userID)
	if err != nil {
		return rec, err
	}
	err = each(ctx, s.db, func(r *sql.Rows) error {
		var label, planned, use string
		err := r.Scan(&label, &planned, &use)
		if err == nil {
			rec.Swaps[label][planned] = use
		}
		return err
	}, "SELECT label, planned_id, exercise_id FROM exercise_swaps WHERE user_id = ?", userID)
	if err != nil {
		return rec, err
	}
	rec.Swaps = rec.Plan.Sound(rec.Swaps)
	err = each(ctx, s.db, func(r *sql.Rows) error {
		var id string
		err := r.Scan(&id)
		rec.Plan.Hidden = append(rec.Plan.Hidden, id)
		return err
	}, "SELECT exercise_id FROM exercise_choices WHERE user_id = ? AND hidden = 1 ORDER BY exercise_id", userID)
	return rec, err
}

// AddAnswer saves a choice someone made about their targets.
func (s *Store) AddAnswer(ctx context.Context, userID string, a training.Answer) error {
	return s.addAnswer(ctx, s.db, userID, a)
}

func (s *Store) addAnswer(ctx context.Context, q querier, userID string, a training.Answer) error {
	_, err := q.ExecContext(ctx, "INSERT INTO target_answers (user_id, kind, exercise_id, after_workout_id, accepted, weight_kg, reps, days_away, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
		userID, a.Kind, a.ExerciseID, a.After, a.Accepted, a.Weight, a.Reps, a.DaysAway, s.now())
	return err
}

// SetSwap uses another exercise in place of a planned one. An empty use goes back to the plan.
func (s *Store) SetSwap(ctx context.Context, userID, label, planned, use string) error {
	if use == "" {
		_, err := s.db.ExecContext(ctx, "DELETE FROM exercise_swaps WHERE user_id = ? AND label = ? AND planned_id = ?", userID, label, planned)
		return err
	}
	_, err := s.db.ExecContext(ctx, "INSERT INTO exercise_swaps (user_id, label, planned_id, exercise_id) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET exercise_id = excluded.exercise_id", userID, label, planned, use)
	return err
}
