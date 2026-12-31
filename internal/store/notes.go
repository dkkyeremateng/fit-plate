package store

import (
	"context"
	"database/sql"
	"errors"
)

// The two kinds of note between partners.
const (
	Cheer = "cheer" // for a workout the other person did
	Share = "share" // a workout of your own, sent to the other person
)

// Note is a cheer or a sent workout. Workout is the half of whoever did it.
type Note struct {
	Kind    string
	From    string
	Seen    bool
	Workout Workout
}

const newestNotes = 40 // each way, so lists on the phone stay short

// AddNote saves a note about a finished workout. Doing it twice changes nothing.
// ErrNotFound means there is no partner, or whoever should have done the workout has none with that ID.
func (s *Store) AddNote(ctx context.Context, userID, kind, workoutID string) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		p, err := readPartner(ctx, tx, userID)
		if err != nil {
			return err
		}
		whose := userID
		if kind == Cheer {
			whose = p.User.ID
		}
		var there int
		if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM workout_people WHERE workout_id = ? AND user_id = ? AND deleted_at IS NULL AND performed_on IS NOT NULL", workoutID, whose).Scan(&there); err != nil {
			return err
		}
		if there == 0 {
			return ErrNotFound
		}
		if _, err := tx.ExecContext(ctx, "INSERT INTO partner_notes (partnership_id, workout_id, kind, from_user_id, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING", p.link, workoutID, kind, userID, s.now()); err != nil {
			return err
		}
		if kind != Cheer {
			return nil
		}
		_, err = tx.ExecContext(ctx, "UPDATE partner_notes SET seen_at = ? WHERE partnership_id = ? AND workout_id = ? AND kind = ? AND from_user_id = ? AND seen_at IS NULL", s.now(), p.link, workoutID, Share, whose)
		return err // cheering a workout they sent means it was looked at
	})
}

// Notes lists the notes between someone and the partner they have now, newest first. Notes about a deleted workout are left out.
func (s *Store) Notes(ctx context.Context, userID string) ([]Note, error) {
	p, err := s.Partner(ctx, userID)
	if err != nil {
		return nil, err
	}
	type row struct {
		Note
		whose, workout string
	}
	var rows []row
	for _, from := range []string{userID, p.User.ID} {
		err := each(ctx, s.db, func(r *sql.Rows) error {
			x := row{Note: Note{From: from}}
			err := r.Scan(&x.Kind, &x.workout, &x.Seen, &x.whose)
			rows = append(rows, x)
			return err
		}, `SELECT n.kind, n.workout_id, n.seen_at IS NOT NULL, w.user_id FROM partner_notes n
			JOIN workout_people w ON w.workout_id = n.workout_id AND w.user_id = CASE WHEN n.kind = 'share' THEN ?1 ELSE ?2 END AND w.deleted_at IS NULL AND w.performed_on IS NOT NULL
			WHERE n.partnership_id = ?3 AND n.from_user_id = ?1 ORDER BY n.created_at DESC, n.workout_id LIMIT ?4`, from, map[string]string{userID: p.User.ID, p.User.ID: userID}[from], p.link, newestNotes)
		if err != nil {
			return nil, err
		}
	}
	var out []Note
	for _, x := range rows {
		if x.Workout, err = s.Workout(ctx, x.whose, x.workout); errors.Is(err, ErrNotFound) {
			continue // deleted a moment ago
		} else if err != nil {
			return nil, err
		}
		out = append(out, x.Note)
	}
	return out, nil
}

// SeeNotes marks everything the partner sent as looked at.
func (s *Store) SeeNotes(ctx context.Context, userID string) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		p, err := readPartner(ctx, tx, userID)
		if err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, "UPDATE partner_notes SET seen_at = ? WHERE partnership_id = ? AND from_user_id = ? AND seen_at IS NULL", s.now(), p.link, p.User.ID)
		return err
	})
}
