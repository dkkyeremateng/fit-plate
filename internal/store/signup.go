package store

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/google/uuid"
)

const (
	mostLinks = 20                  // open at once, for each person
	usedLinks = 30 * 24 * time.Hour // how long a used link stays on the list
)

// ErrTooMany means someone has as many open links as they can have.
var ErrTooMany = errors.New("too many")

// AccountInvite is a link that lets one person make an account.
type AccountInvite struct {
	ID      string
	Label   string
	Expires time.Time
	Used    *time.Time
}

// AddAccountInvite saves a new link and clears out old ones.
func (s *Store) AddAccountInvite(ctx context.Context, userID, label string, codeHash []byte, expires time.Time) (AccountInvite, error) {
	x := AccountInvite{ID: uuid.NewString(), Label: label, Expires: expires}
	return x, s.write(ctx, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx, "DELETE FROM account_invites WHERE (used_at IS NULL AND expires_at <= ?1) OR used_at <= ?1 - ?2", s.now(), usedLinks.Milliseconds()); err != nil {
			return err
		}
		var open int
		if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM account_invites WHERE from_user_id = ? AND used_at IS NULL", userID).Scan(&open); err != nil {
			return err
		}
		if open >= mostLinks {
			return ErrTooMany
		}
		_, err := tx.ExecContext(ctx, "INSERT INTO account_invites (id, from_user_id, code_hash, label, expires_at) VALUES (?, ?, ?, ?, ?)", x.ID, userID, codeHash, label, expires.UnixMilli())
		return err
	})
}

// AccountInvites lists someone's links that still work, and the ones used lately. Those that run out last come first.
func (s *Store) AccountInvites(ctx context.Context, userID string) ([]AccountInvite, error) {
	list := []AccountInvite{}
	err := each(ctx, s.db, func(r *sql.Rows) error {
		var x AccountInvite
		var expires int64
		var used *int64
		err := r.Scan(&x.ID, &x.Label, &expires, &used)
		x.Expires, x.Used = time.UnixMilli(expires).UTC(), moment(used)
		list = append(list, x)
		return err
	}, "SELECT id, label, expires_at, used_at FROM account_invites WHERE from_user_id = ?1 AND ((used_at IS NULL AND expires_at > ?2) OR used_at > ?2 - ?3) ORDER BY expires_at DESC, id", userID, s.now(), usedLinks.Milliseconds())
	return list, err
}

// CancelAccountInvite takes a link back, or a used one off the list.
func (s *Store) CancelAccountInvite(ctx context.Context, userID, id string) error {
	_, err := s.db.ExecContext(ctx, "DELETE FROM account_invites WHERE id = ? AND from_user_id = ?", id, userID)
	return err
}

// openLink finds a link that still works. ErrNotFound also means used, too old or cancelled.
const openLink = "FROM account_invites i JOIN users u ON u.id = i.from_user_id WHERE i.code_hash = ? AND i.used_at IS NULL AND i.expires_at > ? AND u.can_invite = 1"

// AccountInviteFrom says who made a link, by its code.
func (s *Store) AccountInviteFrom(ctx context.Context, codeHash []byte) (name string, expires time.Time, err error) {
	var at int64
	err = missing(s.db.QueryRowContext(ctx, "SELECT u.name, i.expires_at "+openLink, codeHash, s.now()).Scan(&name, &at))
	return name, time.UnixMilli(at).UTC(), err
}

// SignUp makes an account with a link, which then stops working. They still have to say what equipment they have.
// ErrTaken means there is an account with that email. The link keeps working then.
func (s *Store) SignUp(ctx context.Context, codeHash []byte, u User) (User, error) {
	u.ID, u.SetUp, u.CanInvite = uuid.NewString(), false, false
	err := s.write(ctx, func(tx *sql.Tx) error {
		var id string
		if err := tx.QueryRowContext(ctx, "SELECT i.id "+openLink, codeHash, s.now()).Scan(&id); err != nil {
			return missing(err)
		}
		var err error
		if u, err = s.addUser(ctx, tx, u); err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, "UPDATE account_invites SET used_at = ? WHERE id = ?", s.now(), id)
		return err
	})
	return u, err
}

// LetInvite says whether someone can make links. Their open ones stop working when they can't.
func (s *Store) LetInvite(ctx context.Context, userID string, on bool) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx, "UPDATE users SET can_invite = ? WHERE id = ?", on, userID); err != nil || on {
			return err
		}
		_, err := tx.ExecContext(ctx, "DELETE FROM account_invites WHERE from_user_id = ? AND used_at IS NULL", userID)
		return err
	})
}

// DeleteUser removes an account and everything that belongs to it. A partner keeps their own half of the workouts they
// did together. What was only half done goes, as it does when someone leaves a workout.
func (s *Store) DeleteUser(ctx context.Context, userID string) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		type half struct {
			workout, partner string
			drop             bool
		}
		var shared []half
		if err := each(ctx, tx, func(r *sql.Rows) error {
			var h half
			err := r.Scan(&h.workout, &h.partner, &h.drop)
			shared = append(shared, h)
			return err
		}, `SELECT p.workout_id, p.user_id, p.logged_by = ?1 AND p.performed_on IS NULL AND p.deleted_at IS NULL FROM workout_people p
			WHERE p.user_id <> ?1 AND EXISTS (SELECT 1 FROM workout_people me WHERE me.workout_id = p.workout_id AND me.user_id = ?1)`, userID); err != nil {
			return err
		}
		for _, h := range shared {
			if h.drop {
				if err := s.deleteHalf(ctx, tx, h.partner, h.workout); err != nil {
					return err
				}
			}
			change, err := nextChange(ctx, tx) // it no longer says they trained together
			if err != nil {
				return err
			}
			if _, err := tx.ExecContext(ctx, "UPDATE workout_people SET logged_by = user_id, change_no = ? WHERE workout_id = ? AND user_id = ?", change, h.workout, h.partner); err != nil {
				return err
			}
			// Workouts go with the person who started them, so these need to be the partner's first.
			if _, err := tx.ExecContext(ctx, "UPDATE workouts SET started_by = ? WHERE id = ? AND started_by = ?", h.partner, h.workout, userID); err != nil {
				return err
			}
		}
		_, err := tx.ExecContext(ctx, "DELETE FROM users WHERE id = ?", userID)
		return err
	})
}
