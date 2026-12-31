package store

import (
	"context"
	"database/sql"
	"errors"
)

// Together is what someone says about a meal they had with their partner.
type Together struct {
	With       *bool  // nil leaves it as it was, which is what an older app means
	SharePhoto *bool  // the same
	Offer      string // the partner's log this one answers, or empty
}

// MealOffer is a meal the partner says you had together. It has no figures and no amount: those stay with the partner.
type MealOffer struct {
	ID       string // of the partner's log
	Date     string
	TimeID   *string
	TimeName string
	MealID   *string
	Name     string
	Photo    *string // its tag, only when they chose to show the picture
}

const mostOffers = 10

// An offer is open until it is answered, or until the other person logged the meal by themselves.
const openOffer = ` FROM meal_logs l LEFT JOIN meal_photos p ON p.log_id = l.id
	WHERE l.user_id = ?1 AND l.with_link = ?2 AND l.with_answered = 0 AND l.logged_on >= ?4 AND NOT EXISTS (SELECT 1 FROM meal_logs m
		WHERE m.user_id = ?3 AND m.logged_on = l.logged_on AND (
			m.time_id = l.time_id AND (m.with_link = l.with_link OR m.meal_id = l.meal_id)
			OR (m.time_id IS NULL OR l.time_id IS NULL) AND m.with_link = l.with_link AND m.meal_id = l.meal_id))`

// MealOffers lists the meals the partner says you had together since a day, newest first. ErrNotFound means there is no partner.
func (s *Store) MealOffers(ctx context.Context, userID, from string) ([]MealOffer, error) {
	p, err := s.Partner(ctx, userID)
	if err != nil {
		return nil, err
	}
	var list []MealOffer
	return list, each(ctx, s.db, func(r *sql.Rows) error {
		var o MealOffer
		err := r.Scan(&o.ID, &o.Date, &o.TimeID, &o.TimeName, &o.MealID, &o.Name, &o.Photo)
		list = append(list, o)
		return err
	}, "SELECT l.id, l.logged_on, l.time_id, l.time_name, l.meal_id, l.name, CASE WHEN l.share_photo = 1 THEN p.tag END"+openOffer+" ORDER BY l.logged_on DESC, l.updated_at DESC, l.id LIMIT ?5",
		p.User.ID, p.link, userID, from, mostOffers)
}

// OfferPhoto reads the picture of an open offer. ErrNotFound also means the partner didn't choose to show it.
func (s *Store) OfferPhoto(ctx context.Context, userID, id, from string) (jpeg []byte, tag string, err error) {
	p, err := s.Partner(ctx, userID)
	if err != nil {
		return nil, "", err
	}
	err = s.db.QueryRowContext(ctx, "SELECT p.jpeg, p.tag"+openOffer+" AND l.share_photo = 1 AND l.id = ?5 AND p.tag IS NOT NULL", p.User.ID, p.link, userID, from, id).Scan(&jpeg, &tag)
	return jpeg, tag, missing(err)
}

// AnswerMealOffer closes an offer without logging it. An offer that is gone already is fine.
func (s *Store) AnswerMealOffer(ctx context.Context, userID, id string) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		p, err := readPartner(ctx, tx, userID)
		if err != nil {
			return err
		}
		_, err = answerOffer(ctx, tx, p, id)
		return err
	})
}

func answerOffer(ctx context.Context, tx *sql.Tx, p Partner, id string) (bool, error) {
	done, err := tx.ExecContext(ctx, "UPDATE meal_logs SET with_answered = max(with_answered, 1) WHERE id = ? AND user_id = ? AND with_link = ?", id, p.User.ID, p.link)
	if err != nil {
		return false, err
	}
	n, err := done.RowsAffected()
	return n > 0, err
}

// saveTogether keeps who a log was with. Without a partner now, a new "together" is dropped rather than refused, because the
// phone may have been offline when the link ended. A meal had with an earlier partner stays theirs.
func saveTogether(ctx context.Context, tx *sql.Tx, userID, id string, t Together) error {
	p, err := readPartner(ctx, tx, userID)
	if err != nil && !errors.Is(err, ErrNotFound) {
		return err
	}
	linked, state := err == nil, 0
	if linked && t.Offer != "" {
		if ok, err := answerOffer(ctx, tx, p, t.Offer); err != nil {
			return err
		} else if ok {
			state = 2 // it answers an offer, so it asks nothing back
		}
	}
	if t.With != nil && !*t.With {
		_, err := tx.ExecContext(ctx, "UPDATE meal_logs SET with_link = NULL, share_photo = 0, with_answered = max(with_answered, ?) WHERE id = ?", state, id)
		return err
	}
	if t.With != nil && linked {
		if _, err := tx.ExecContext(ctx, "UPDATE meal_logs SET with_link = coalesce(with_link, ?), with_answered = max(with_answered, ?) WHERE id = ?", p.link, state, id); err != nil {
			return err
		}
	}
	if t.SharePhoto == nil {
		return nil
	}
	_, err = tx.ExecContext(ctx, "UPDATE meal_logs SET share_photo = ? WHERE id = ? AND with_link IS NOT NULL", *t.SharePhoto, id)
	return err
}
