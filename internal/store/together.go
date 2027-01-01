package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
)

// Together is what someone says about a meal they had with their partner.
type Together struct {
	With       *bool  // nil leaves it as it was, which is what an older app means
	SharePhoto *bool  // the same
	Offer      string // the partner's log this one answers, or empty
}

// Figures are what a plate holds. Nil is not known.
type Figures struct {
	Kcal    *int `json:"kcal"`
	Protein *int `json:"protein_g"`
	Carbs   *int `json:"carbs_g"`
	Fat     *int `json:"fat_g"`
}

// Plate is one plate two people ate from: all of it, and the part the person who logged it had.
type Plate struct {
	Part string `json:"part"` // third, half or two_thirds
	Figures
}

func (p *Plate) keep() (*string, error) {
	if p == nil {
		return nil, nil
	}
	raw, err := json.Marshal(p)
	text := string(raw)
	return &text, err
}

func readPlate(text *string) (*Plate, error) {
	if text == nil {
		return nil, nil
	}
	var p Plate
	return &p, json.Unmarshal([]byte(*text), &p)
}

// left is what stays for the other person, so the two parts always add up to the plate.
func (p Plate) left(had Figures) *Figures {
	take := func(whole, part *int) *int {
		if whole == nil || part == nil {
			return nil
		}
		n := max(0, *whole-*part)
		return &n
	}
	return &Figures{take(p.Kcal, had.Kcal), take(p.Protein, had.Protein), take(p.Carbs, had.Carbs), take(p.Fat, had.Fat)}
}

// MealOffer is a meal the partner says you had together. How much they had and their figures stay with them, unless you
// ate from one plate. Then it has your part.
type MealOffer struct {
	ID       string // of the partner's log
	Date     string
	TimeID   *string
	TimeName string
	MealID   *string
	Name     string
	Photo    *string // its tag, only when they chose to show the picture
	Figures  *Figures
	// Estimated says those figures were worked out from a picture.
	Estimated bool
}

const mostOffers = 10

// An offer is open until it is answered, or until the other person logged the meal by themselves.
const openOffer = ` FROM meal_logs l LEFT JOIN meal_photos p ON p.log_id = l.id
	WHERE l.user_id = ?1 AND l.with_link = ?2 AND l.with_answered = 0 AND l.logged_on >= ?4 AND NOT EXISTS (SELECT 1 FROM meal_logs m
		WHERE m.user_id = ?3 AND m.logged_on = l.logged_on AND m.skipped = 0 AND (
			m.time_id = l.time_id AND (m.with_link = l.with_link OR m.meal_id = l.meal_id)
			OR (m.time_id IS NULL OR l.time_id IS NULL) AND m.with_link = l.with_link AND m.meal_id = l.meal_id))`

// HidesFigures says if someone is shown no calories and grams: because of their answer to the health question, or because they chose that.
func (s *Store) HidesFigures(ctx context.Context, userID string) (hidden bool, err error) {
	return hidden, s.db.QueryRowContext(ctx, "SELECT count(*) > 0 FROM food_profiles WHERE user_id = ? AND (health_condition = 1 OR hide_kcal = 1)", userID).Scan(&hidden)
}

// MealOffers lists the meals the partner says you had together since a day, newest first. ErrNotFound means there is no partner.
func (s *Store) MealOffers(ctx context.Context, userID, from string) ([]MealOffer, error) {
	p, err := s.Partner(ctx, userID)
	if err != nil {
		return nil, err
	}
	hidden, err := s.HidesFigures(ctx, userID) // they see none, so they get none
	if err != nil {
		return nil, err
	}
	var list []MealOffer
	return list, each(ctx, s.db, func(r *sql.Rows) error {
		var o MealOffer
		var text *string
		var had Figures
		var estimated bool
		if err := r.Scan(&o.ID, &o.Date, &o.TimeID, &o.TimeName, &o.MealID, &o.Name, &o.Photo, &text, &had.Kcal, &had.Protein, &had.Carbs, &had.Fat, &estimated); err != nil {
			return err
		}
		plate, err := readPlate(text)
		if plate != nil && !hidden {
			o.Figures, o.Estimated = plate.left(had), estimated
		}
		list = append(list, o)
		return err
	}, "SELECT l.id, l.logged_on, l.time_id, l.time_name, l.meal_id, l.name, CASE WHEN l.share_photo = 1 THEN p.tag END, l.plate, l.kcal, l.protein_g, l.carbs_g, l.fat_g, l.estimated"+openOffer+" ORDER BY l.logged_on DESC, l.updated_at DESC, l.id LIMIT ?5",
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

// Correction is new figures for a meal you added from an offer, because your partner changed what was on the plate.
type Correction struct {
	ID      string // of the partner's log
	LogID   string // of yours
	Date    string
	Name    string
	Figures *Figures
}

// Corrections lists them since a day, newest first.
func (s *Store) Corrections(ctx context.Context, userID, from string) ([]Correction, error) {
	p, err := s.Partner(ctx, userID)
	if err != nil {
		return nil, err
	}
	var list []Correction
	return list, each(ctx, s.db, func(r *sql.Rows) error {
		var c Correction
		var text, before *string
		var had, mine Figures
		if err := r.Scan(&c.ID, &c.LogID, &c.Date, &c.Name, &before, &text, &had.Kcal, &had.Protein, &had.Carbs, &had.Fat, &mine.Kcal, &mine.Protein, &mine.Carbs, &mine.Fat); err != nil {
			return err
		}
		plate, err := readPlate(text)
		if err != nil {
			return err
		}
		c.Figures = plate.left(had)
		now, err := c.Figures.keep()
		if err != nil {
			return err
		}
		if own, err := mine.keep(); err != nil {
			return err
		} else if (before == nil || *before != *now) && *own != *now {
			list = append(list, c)
		}
		return nil
	}, `SELECT l.id, m.id, l.logged_on, l.name, m.offer_figures, l.plate, l.kcal, l.protein_g, l.carbs_g, l.fat_g, m.kcal, m.protein_g, m.carbs_g, m.fat_g
		FROM meal_logs m JOIN meal_logs l ON l.id = m.offer_id
		WHERE m.user_id = ?1 AND m.skipped = 0 AND l.user_id = ?2 AND l.with_link = ?3 AND l.logged_on >= ?4 AND l.plate IS NOT NULL
			AND NOT EXISTS (SELECT 1 FROM food_profiles WHERE user_id = ?1 AND (health_condition = 1 OR hide_kcal = 1))
		ORDER BY l.logged_on DESC, l.updated_at DESC, l.id`, userID, p.User.ID, p.link, from)
}

func (f Figures) keep() (*string, error) {
	raw, err := json.Marshal(f)
	text := string(raw)
	return &text, err
}

// noteOffer remembers which log someone's own one came from, with the figures it has now. They have seen those.
func noteOffer(ctx context.Context, tx *sql.Tx, userID, logID, offer string) error {
	var text, figures *string
	var had Figures
	err := tx.QueryRowContext(ctx, "SELECT plate, kcal, protein_g, carbs_g, fat_g FROM meal_logs WHERE id = ?", offer).Scan(&text, &had.Kcal, &had.Protein, &had.Carbs, &had.Fat)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	} else if err != nil {
		return err
	}
	if plate, err := readPlate(text); err != nil {
		return err
	} else if plate != nil {
		if figures, err = plate.left(had).keep(); err != nil {
			return err
		}
	}
	_, err = tx.ExecContext(ctx, "UPDATE meal_logs SET offer_id = ?1, offer_figures = ?2 WHERE user_id = ?3 AND (id = ?4 OR ?4 = '' AND offer_id = ?1)", offer, figures, userID, logID)
	return err
}

// AnswerMealOffer closes an offer without logging it, or keeps the figures you have when it was corrected. An offer that is
// gone already is fine.
func (s *Store) AnswerMealOffer(ctx context.Context, userID, id string) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		p, err := readPartner(ctx, tx, userID)
		if err != nil {
			return err
		}
		if _, err = answerOffer(ctx, tx, p, id); err != nil {
			return err
		}
		return noteOffer(ctx, tx, userID, "", id)
	})
}

// ReopenMealOffer takes a no back.
func (s *Store) ReopenMealOffer(ctx context.Context, userID, id string) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		p, err := readPartner(ctx, tx, userID)
		if err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, "UPDATE meal_logs SET with_answered = 0 WHERE id = ? AND user_id = ? AND with_link = ? AND with_answered = 1", id, p.User.ID, p.link)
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
			if err := noteOffer(ctx, tx, userID, id, t.Offer); err != nil {
				return err
			}
		}
	}
	if t.With != nil && !*t.With {
		// Saying it again later asks the partner again, also when they said no.
		_, err := tx.ExecContext(ctx, "UPDATE meal_logs SET with_link = NULL, share_photo = 0, with_answered = CASE WHEN with_answered = 2 THEN 2 ELSE ? END WHERE id = ?", state, id)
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
