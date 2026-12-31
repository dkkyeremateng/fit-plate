package store

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"github.com/google/uuid"
)

// Sharing is what someone lets their partner see and do. The zero value shares nothing.
type Sharing struct {
	Workouts bool // and walks, bests and weekly goals
	Weight   bool
	Waist    bool
	Meals    bool // this week's and next week's meals. Never what they logged
	LogForMe bool // record their sets on the partner's phone
}

// Partner is the person someone is linked with now.
type Partner struct {
	User     User
	LinkedAt time.Time
	Mine     *Sharing // what they chose to share. Nil until they choose, and then nothing is shown
	Theirs   Sharing  // what the partner shares with them

	CanLogForThem    bool
	TheyCanLogForYou bool

	link string
}

// Partner finds who someone is linked with. ErrNotFound means nobody.
func (s *Store) Partner(ctx context.Context, userID string) (Partner, error) {
	return readPartner(ctx, s.db, userID)
}

func readPartner(ctx context.Context, q querier, userID string) (Partner, error) {
	var p Partner
	var other string
	var linked int64
	err := q.QueryRowContext(ctx, `SELECT id, CASE user_a_id WHEN ?1 THEN user_b_id ELSE user_a_id END, linked_at
		FROM partnerships WHERE ended_at IS NULL AND ?1 IN (user_a_id, user_b_id)`, userID).Scan(&p.link, &other, &linked)
	if err != nil {
		return p, missing(err)
	}
	p.LinkedAt = time.UnixMilli(linked).UTC()
	if p.User, err = scanUser(q.QueryRowContext(ctx, "SELECT "+userColumns+" FROM users WHERE id = ?", other)); err != nil {
		return p, err
	}
	err = each(ctx, q, func(r *sql.Rows) error {
		var who string
		err := r.Scan(&who)
		p.CanLogForThem = p.CanLogForThem || who == other
		p.TheyCanLogForYou = p.TheyCanLogForYou || who == userID
		return err
	}, "SELECT user_id FROM log_grants WHERE partnership_id = ? AND until_at IS NULL", p.link)
	if err != nil {
		return p, err
	}
	p.Theirs.LogForMe = p.CanLogForThem
	return p, each(ctx, q, func(r *sql.Rows) error {
		var who string
		var x Sharing
		err := r.Scan(&who, &x.Workouts, &x.Weight, &x.Waist, &x.Meals)
		if who == userID {
			x.LogForMe = p.TheyCanLogForYou
			p.Mine = &x
		} else {
			p.Theirs.Workouts, p.Theirs.Weight, p.Theirs.Waist, p.Theirs.Meals = x.Workouts, x.Weight, x.Waist, x.Meals
		}
		return err
	}, "SELECT user_id, workouts, weight, waist, meals FROM sharing_settings WHERE partnership_id = ?", p.link)
}

// Link links two people. With logForMe, each can record the other's sets when they train on one phone.
// Each still has to choose what else to share.
func (s *Store) Link(ctx context.Context, a, b string, logForMe bool) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		link, err := s.link(ctx, tx, a, b)
		if err != nil || !logForMe {
			return err
		}
		return errors.Join(s.allowLogging(ctx, tx, link, a, true), s.allowLogging(ctx, tx, link, b, true))
	})
}

// link starts a link. Any open invites of the two are gone after it, and so is what they asked an earlier partner. ErrTaken means one of them has a partner.
func (s *Store) link(ctx context.Context, tx *sql.Tx, a, b string) (string, error) {
	var linked int
	if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM partnerships WHERE ended_at IS NULL AND (user_a_id IN (?1, ?2) OR user_b_id IN (?1, ?2))", a, b).Scan(&linked); err != nil {
		return "", err
	}
	if linked > 0 {
		return "", ErrTaken
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM partner_invites WHERE from_user_id IN (?, ?)", a, b); err != nil {
		return "", err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM kitchen_asks WHERE from_user_id IN (?, ?)", a, b); err != nil {
		return "", err
	}
	id := uuid.NewString()
	_, err := tx.ExecContext(ctx, "INSERT INTO partnerships (id, user_a_id, user_b_id, linked_at) VALUES (?, ?, ?, ?)", id, a, b, s.now())
	return id, err
}

// allowLogging opens or closes the period in which a partner may record someone's sets.
func (s *Store) allowLogging(ctx context.Context, tx *sql.Tx, link, userID string, on bool) error {
	query := "UPDATE log_grants SET until_at = ?3 WHERE partnership_id = ?1 AND user_id = ?2 AND until_at IS NULL"
	if on {
		query = `INSERT INTO log_grants (partnership_id, user_id, from_at)
			SELECT ?1, ?2, ?3 WHERE NOT EXISTS (SELECT 1 FROM log_grants WHERE partnership_id = ?1 AND user_id = ?2 AND until_at IS NULL)
			ON CONFLICT DO UPDATE SET until_at = NULL`
	}
	_, err := tx.ExecContext(ctx, query, link, userID, s.now())
	return err
}

func (s *Store) setSharing(ctx context.Context, tx *sql.Tx, link, userID string, x Sharing) error {
	if _, err := tx.ExecContext(ctx, `INSERT INTO sharing_settings (partnership_id, user_id, workouts, weight, waist, meals) VALUES (?, ?, ?, ?, ?, ?)
		ON CONFLICT DO UPDATE SET workouts = excluded.workouts, weight = excluded.weight, waist = excluded.waist, meals = excluded.meals`, link, userID, x.Workouts, x.Weight, x.Waist, x.Meals); err != nil {
		return err
	}
	return s.allowLogging(ctx, tx, link, userID, x.LogForMe)
}

// SetSharing saves what someone shares with the partner they have now. ErrNotFound means they have none.
func (s *Store) SetSharing(ctx context.Context, userID string, x Sharing) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		p, err := readPartner(ctx, tx, userID)
		if err != nil {
			return err
		}
		return s.setSharing(ctx, tx, p.link, userID, x)
	})
}

// Unlink ends someone's link. Both people keep their own workouts, and a kitchen of their own with a copy of the plan.
func (s *Store) Unlink(ctx context.Context, userID string) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		p, err := readPartner(ctx, tx, userID)
		if err != nil {
			return err
		}
		if err := s.leaveKitchen(ctx, tx, userID); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, "DELETE FROM kitchen_asks WHERE from_user_id IN (?, ?)", userID, p.User.ID); err != nil {
			return err
		}
		now := s.now()
		if _, err := tx.ExecContext(ctx, "UPDATE log_grants SET until_at = ? WHERE partnership_id = ? AND until_at IS NULL", now, p.link); err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, "UPDATE partnerships SET ended_at = ? WHERE id = ?", now, p.link)
		return err
	})
}

// Invite is an open offer to link.
type Invite struct {
	From    User
	Expires time.Time
	Shares  Sharing // what the person who sent it will share
}

// AddInvite saves an invite in place of any earlier one. ErrTaken means they already have a partner.
func (s *Store) AddInvite(ctx context.Context, userID string, codeHash []byte, expires time.Time, x Sharing) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		if _, err := readPartner(ctx, tx, userID); err == nil {
			return ErrTaken
		} else if !errors.Is(err, ErrNotFound) {
			return err
		}
		if _, err := tx.ExecContext(ctx, "DELETE FROM partner_invites WHERE from_user_id = ? OR expires_at <= ?", userID, s.now()); err != nil {
			return err
		}
		_, err := tx.ExecContext(ctx, "INSERT INTO partner_invites (from_user_id, code_hash, expires_at, workouts, weight, waist, meals, log_for_me) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
			userID, codeHash, expires.UnixMilli(), x.Workouts, x.Weight, x.Waist, x.Meals, x.LogForMe)
		return err
	})
}

// CancelInvite takes back someone's open invite, if there is one.
func (s *Store) CancelInvite(ctx context.Context, userID string) error {
	_, err := s.db.ExecContext(ctx, "DELETE FROM partner_invites WHERE from_user_id = ?", userID)
	return err
}

// InviteEnds says until when someone's invite works. Nil means there is none.
func (s *Store) InviteEnds(ctx context.Context, userID string) (*time.Time, error) {
	var expires int64
	err := s.db.QueryRowContext(ctx, "SELECT expires_at FROM partner_invites WHERE from_user_id = ? AND expires_at > ?", userID, s.now()).Scan(&expires)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	return moment(&expires), err
}

// Invite finds an open invite by its code. ErrNotFound also means expired, used or cancelled.
func (s *Store) Invite(ctx context.Context, codeHash []byte) (Invite, error) {
	return s.readInvite(ctx, s.db, codeHash)
}

func (s *Store) readInvite(ctx context.Context, q querier, codeHash []byte) (Invite, error) {
	var x Invite
	var from string
	var expires int64
	err := q.QueryRowContext(ctx, "SELECT from_user_id, expires_at, workouts, weight, waist, meals, log_for_me FROM partner_invites WHERE code_hash = ? AND expires_at > ?", codeHash, s.now()).
		Scan(&from, &expires, &x.Shares.Workouts, &x.Shares.Weight, &x.Shares.Waist, &x.Shares.Meals, &x.Shares.LogForMe)
	if err != nil {
		return x, missing(err)
	}
	x.Expires = time.UnixMilli(expires).UTC()
	x.From, err = scanUser(q.QueryRowContext(ctx, "SELECT "+userColumns+" FROM users WHERE id = ?", from))
	return x, err
}

// AcceptInvite links someone with the person who invited them. The code stops working.
func (s *Store) AcceptInvite(ctx context.Context, userID string, codeHash []byte, x Sharing) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		invite, err := s.readInvite(ctx, tx, codeHash)
		if err != nil {
			return err
		}
		if invite.From.ID == userID {
			return ErrNotFound
		}
		link, err := s.link(ctx, tx, invite.From.ID, userID)
		if err != nil {
			return err
		}
		return errors.Join(s.setSharing(ctx, tx, link, invite.From.ID, invite.Shares), s.setSharing(ctx, tx, link, userID, x))
	})
}
