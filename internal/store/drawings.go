package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"
)

// NoDrawings is the answer of someone who doesn't want their pictures sent anywhere.
const NoDrawings = "no"

var (
	// ErrEnoughDrawings means this person, or everyone together, had as many made as is allowed for now.
	ErrEnoughDrawings = errors.New("enough drawings for now")
	// ErrDrawingsOff means a new one would be needed, and they didn't agree to send their picture.
	ErrDrawingsOff = errors.New("they didn't agree to send their picture")
)

// Drawing is what became of a picture that was sent to be drawn.
type Drawing struct {
	State string  `json:"state"` // waiting, ready or failed
	Tag   *string `json:"tag"`   // changes with every new drawing. Nil until it is ready
}

// Picture is the photo of an own meal. Drawn says a drawing takes its place, once there is one.
type Picture struct {
	Tag     string
	Drawn   bool
	Drawing *Drawing
}

func drawingOf(state, tag *string) *Drawing {
	if state == nil {
		return nil
	}
	return &Drawing{*state, tag}
}

// LetDraw says whether someone can have their pictures of meals drawn.
func (s *Store) LetDraw(ctx context.Context, userID string, on bool) error {
	_, err := s.db.ExecContext(ctx, "UPDATE users SET can_draw = ? WHERE id = ?", on, userID)
	return err
}

// DrawAsk is one wish for a drawing.
type DrawAsk struct {
	On         bool // they agreed to send their picture. Without that, only a drawing that is there already can show
	Again      bool // make a new one, also when there is one
	Day, Month int  // how many one person can have made in 24 hours, and everyone together in 30 days
}

const day = 24 * time.Hour

// startDrawing puts a picture in the line. ErrEnoughDrawings when that would be one too many. The drawing it is made in place of,
// if there is one, is kept until the new one is there.
func (s *Store) startDrawing(ctx context.Context, tx *sql.Tx, userID, source string, before *string, ask DrawAsk) (string, error) {
	now := s.Now()
	var mine, all int
	if err := tx.QueryRowContext(ctx, `SELECT (SELECT count(*) FROM drawing_calls WHERE user_id = ?1 AND at > ?2) + (SELECT count(*) FROM drawings WHERE user_id = ?1 AND state = 'waiting' AND counted = 0),
		(SELECT count(*) FROM drawing_calls WHERE at > ?3) + (SELECT count(*) FROM drawings WHERE state = 'waiting' AND counted = 0)`, userID, now.Add(-day).UnixMilli(), now.Add(-30*day).UnixMilli()).Scan(&mine, &all); err != nil {
		return "", err
	}
	if mine >= ask.Day || all >= ask.Month {
		return "", ErrEnoughDrawings
	}
	id := uuid.NewString()
	_, err := tx.ExecContext(ctx, `INSERT INTO drawings (id, user_id, source, next_at, made_at, was_jpeg, was_tag) VALUES (?1, ?2, ?3, ?4, ?4,
		(SELECT coalesce(jpeg, was_jpeg) FROM drawings WHERE id = ?5), (SELECT coalesce(tag, was_tag) FROM drawings WHERE id = ?5))`, id, userID, source, now.UnixMilli(), before)
	return id, err
}

// PhotoOnly shows the picture of a log itself again. Its drawing stays, for another change of mind.
func (s *Store) PhotoOnly(ctx context.Context, userID, id string) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		return one(tx.ExecContext(ctx, "UPDATE meal_photos SET drawn = 0 WHERE log_id = (SELECT id FROM meal_logs WHERE user_id = ? AND id = ?)", userID, id))
	})
}

func one(done sql.Result, err error) error {
	if err != nil {
		return err
	}
	if n, err := done.RowsAffected(); err != nil || n > 0 {
		return err
	}
	return ErrNotFound
}

// DrawMeal shows a drawing in the place of the picture of a log. A meal of the library has one in the app already. Otherwise
// it is the one this person, their kitchen or the partner they ate it with has of that meal, or else a new one.
// ErrNotFound means there is no picture. Started says there is something in the line now.
func (s *Store) DrawMeal(ctx context.Context, userID, id string, ask DrawAsk) (started bool, err error) {
	return started, s.write(ctx, func(tx *sql.Tx) error {
		started = false
		var name, date string
		var meal, link, drawing, state *string
		if err := tx.QueryRowContext(ctx, `SELECT l.name, l.logged_on, l.meal_id, l.with_link, p.drawing_id, d.state FROM meal_logs l JOIN meal_photos p ON p.log_id = l.id LEFT JOIN drawings d ON d.id = p.drawing_id
			WHERE l.user_id = ? AND l.id = ?`, userID, id).Scan(&name, &date, &meal, &link, &drawing, &state); err != nil {
			return missing(err)
		}
		inApp := false
		if meal != nil {
			m, ok := s.Library().Find(*meal)
			if inApp = ok && (!m.Shared || m.Look != ""); inApp && m.Shared { // whoever added it still sees their own picture
				var ours bool
				if err := tx.QueryRowContext(ctx, "SELECT count(*) > 0 FROM kitchen_own o JOIN kitchen_members k ON k.kitchen_id = o.kitchen_id WHERE k.user_id = ? AND o.id = ?", userID, *meal).Scan(&ours); err != nil {
					return err
				}
				inApp = !ours
			}
		}
		if !inApp && (drawing == nil || ask.Again || *state == "failed") {
			before := drawing
			drawing = nil
			if !ask.Again {
				err := tx.QueryRowContext(ctx, `SELECT d.id FROM drawings d JOIN (
						SELECT p.drawing_id FROM meal_photos p JOIN meal_logs l ON l.id = p.log_id WHERE l.id <> ?2 AND (
							l.user_id = ?1 AND CASE WHEN ?3 IS NULL THEN l.meal_id IS NULL AND lower(l.name) = lower(?4) ELSE l.meal_id = ?3 END
							OR l.user_id <> ?1 AND l.with_link = (SELECT k.id FROM partnerships k WHERE k.id = ?5 AND k.ended_at IS NULL) AND l.share_photo = 1 AND l.logged_on = ?6 AND lower(l.name) = lower(?4))
						UNION SELECT o.drawing_id FROM kitchen_own_photos o JOIN kitchen_members m ON m.kitchen_id = o.kitchen_id WHERE m.user_id = ?1 AND o.meal_id = ?3
					) u ON u.drawing_id = d.id WHERE d.state <> 'failed' ORDER BY d.state = 'ready' DESC, d.made_at DESC, d.id LIMIT 1`, userID, id, meal, name, link, date).Scan(&drawing)
				if err != nil && !errors.Is(err, sql.ErrNoRows) {
					return err
				}
			}
			if drawing == nil {
				if !ask.On {
					return ErrDrawingsOff
				}
				made, err := s.startDrawing(ctx, tx, userID, id, before, ask)
				if err != nil {
					return err
				}
				drawing, started = &made, true
			}
		}
		_, err := tx.ExecContext(ctx, "UPDATE meal_photos SET drawn = 1, drawing_id = ? WHERE log_id = ?", drawing, id)
		return err
	})
}

// LogPicture is what shows for a log now: the tag of its photo, and its drawing.
func (s *Store) LogPicture(ctx context.Context, userID, id string) (p Picture, err error) {
	var state, tag *string
	err = s.db.QueryRowContext(ctx, "SELECT p.tag, p.drawn, d.state, d.tag FROM meal_photos p JOIN meal_logs l ON l.id = p.log_id LEFT JOIN drawings d ON d.id = p.drawing_id WHERE l.user_id = ? AND l.id = ?", userID, id).Scan(&p.Tag, &p.Drawn, &state, &tag)
	p.Drawing = drawingOf(state, tag)
	return p, missing(err)
}

// LogDrawing reads the drawing of a log. ErrNotFound also means it isn't ready, or is someone else's.
func (s *Store) LogDrawing(ctx context.Context, userID, id string) (jpeg []byte, tag string, err error) {
	err = s.db.QueryRowContext(ctx, "SELECT d.jpeg, d.tag FROM drawings d JOIN meal_photos p ON p.drawing_id = d.id JOIN meal_logs l ON l.id = p.log_id WHERE d.state = 'ready' AND l.user_id = ? AND l.id = ?", userID, id).Scan(&jpeg, &tag)
	return jpeg, tag, missing(err)
}

// OwnDrawing reads the drawing of a meal that someone's kitchen added.
func (s *Store) OwnDrawing(ctx context.Context, userID, id string) (jpeg []byte, tag string, err error) {
	err = s.db.QueryRowContext(ctx, `SELECT d.jpeg, d.tag FROM drawings d JOIN kitchen_own_photos p ON p.drawing_id = d.id JOIN kitchen_members m ON m.kitchen_id = p.kitchen_id
		WHERE d.state = 'ready' AND m.user_id = ? AND p.meal_id = ?`, userID, id).Scan(&jpeg, &tag)
	return jpeg, tag, missing(err)
}

// OwnPhotoOnly shows the photo of an own meal itself again.
func (s *Store) OwnPhotoOnly(ctx context.Context, userID, today, id string) (*Table, error) {
	return s.changeOwn(ctx, userID, today, func(tx *sql.Tx, t *Table) error {
		return one(tx.ExecContext(ctx, "UPDATE kitchen_own_photos SET drawn = 0 WHERE kitchen_id = ? AND meal_id = ?", t.Kitchen, id))
	}, nil, nil)
}

// DrawOwn shows a drawing in the place of the photo of an own meal, for everyone in the kitchen. What someone drew from a
// picture of their own day is private, so that is never used here.
func (s *Store) DrawOwn(ctx context.Context, userID, today, id string, ask DrawAsk) (t *Table, started bool, err error) {
	t, err = s.changeOwn(ctx, userID, today, func(tx *sql.Tx, t *Table) error {
		started = false
		now, ok := t.Photos[id]
		if !ok {
			return ErrNotFound
		}
		if now.Drawing != nil && now.Drawing.State != "failed" && !ask.Again {
			_, err := tx.ExecContext(ctx, "UPDATE kitchen_own_photos SET drawn = 1 WHERE kitchen_id = ? AND meal_id = ?", t.Kitchen, id)
			return err
		}
		if !ask.On {
			return ErrDrawingsOff
		}
		var before *string
		if err := tx.QueryRowContext(ctx, "SELECT drawing_id FROM kitchen_own_photos WHERE kitchen_id = ? AND meal_id = ?", t.Kitchen, id).Scan(&before); err != nil {
			return err
		}
		made, err := s.startDrawing(ctx, tx, userID, id, before, ask)
		if err != nil {
			return err
		}
		started = true
		_, err = tx.ExecContext(ctx, "UPDATE kitchen_own_photos SET drawn = 1, drawing_id = ? WHERE kitchen_id = ? AND meal_id = ?", made, t.Kitchen, id)
		return err
	}, nil, nil)
	return t, started, err
}

/* ---- The line ---- */

// DrawJob is a picture to draw. Name is what they call the meal.
type DrawJob struct {
	ID, Name string
	Photo    []byte
	Tries    int // with this one
	call     int64
}

// ResumeDrawings makes everything in the line due now. Only for when the server starts: a drawing that was under way then is lost.
func (s *Store) ResumeDrawings(ctx context.Context) error {
	_, err := s.db.ExecContext(ctx, "UPDATE drawings SET next_at = ? WHERE state = 'waiting'", s.now())
	return err
}

// NextDrawing takes the next picture out of the line for a while, and counts it. ErrNotFound means there is none now.
// A picture that went in the meantime isn't sent, and neither is one of somebody who changed their mind. Month is how many
// everyone together can have made in 30 days, which also goes for trying again.
func (s *Store) NextDrawing(ctx context.Context, service string, month int, while time.Duration) (job DrawJob, err error) {
	err = s.write(ctx, func(tx *sql.Tx) error {
		for {
			job = DrawJob{}
			var user, source string
			var agreed, counted bool
			if err := tx.QueryRowContext(ctx, `SELECT d.id, d.user_id, d.source, d.tries + 1, d.counted, u.can_draw = 1 AND coalesce(u.draw_with, '') = ? FROM drawings d JOIN users u ON u.id = d.user_id
				WHERE d.state = 'waiting' AND d.next_at <= ? ORDER BY d.next_at, d.made_at, d.id LIMIT 1`, service, s.now()).Scan(&job.ID, &user, &source, &job.Tries, &counted, &agreed); errors.Is(err, sql.ErrNoRows) {
				return nil // what was taken out of the line on the way stays out
			} else if err != nil {
				return err
			}
			var doc *string
			err := tx.QueryRowContext(ctx, `SELECT jpeg, name, doc FROM (
					SELECT p.jpeg, l.name, NULL AS doc, l.id = ?2 AS first FROM meal_photos p JOIN meal_logs l ON l.id = p.log_id WHERE p.drawing_id = ?1 AND l.user_id = ?3
					UNION ALL SELECT p.jpeg, '', o.doc, o.id = ?2 FROM kitchen_own_photos p JOIN kitchen_own o ON o.kitchen_id = p.kitchen_id AND o.id = p.meal_id WHERE p.drawing_id = ?1
				) ORDER BY first DESC LIMIT 1`, job.ID, source, user).Scan(&job.Photo, &job.Name, &doc)
			if err != nil && !errors.Is(err, sql.ErrNoRows) {
				return err
			}
			if err != nil || !agreed {
				if err := handOver(ctx, tx, job.ID, user, service); err != nil {
					return err
				}
				continue
			}
			if counted { // it was paid for already, so this is one more
				var all int
				if err := tx.QueryRowContext(ctx, "SELECT (SELECT count(*) FROM drawing_calls WHERE at > ?) + (SELECT count(*) FROM drawings WHERE state = 'waiting' AND counted = 0)", s.Now().Add(-30*day).UnixMilli()).Scan(&all); err != nil {
					return err
				}
				if all >= month {
					if err := giveUp(ctx, tx, job.ID); err != nil {
						return err
					}
					continue
				}
			}
			if doc != nil {
				var own struct {
					Name string `json:"name"`
				}
				if err := json.Unmarshal([]byte(*doc), &own); err != nil {
					return err
				}
				job.Name = own.Name
			}
			if _, err := tx.ExecContext(ctx, "UPDATE drawings SET tries = ?, counted = 1, next_at = ? WHERE id = ?", job.Tries, s.Now().Add(while).UnixMilli(), job.ID); err != nil {
				return err
			}
			done, err := tx.ExecContext(ctx, "INSERT INTO drawing_calls (at, user_id) VALUES (?, ?)", s.now(), user)
			if err != nil {
				return err
			}
			job.call, err = done.LastInsertId()
			return err
		}
	})
	if err == nil && job.ID == "" {
		err = ErrNotFound
	}
	return job, err
}

// handOver is for a drawing whose picture is gone, or can't be sent any more. Someone else may wait for it with a picture of
// their own, such as a partner who had the same meal. Then that one is drawn.
func handOver(ctx context.Context, tx *sql.Tx, id, user, service string) error {
	done, err := tx.ExecContext(ctx, `UPDATE drawings SET (user_id, source) = (SELECT l.user_id, l.id FROM meal_photos p JOIN meal_logs l ON l.id = p.log_id JOIN users u ON u.id = l.user_id
			WHERE p.drawing_id = ?1 AND u.id <> ?2 AND u.can_draw = 1 AND u.draw_with = ?3 ORDER BY l.id LIMIT 1)
		WHERE id = ?1 AND EXISTS (SELECT 1 FROM meal_photos p JOIN meal_logs l ON l.id = p.log_id JOIN users u ON u.id = l.user_id WHERE p.drawing_id = ?1 AND u.id <> ?2 AND u.can_draw = 1 AND u.draw_with = ?3)`, id, user, service)
	if err := one(done, err); !errors.Is(err, ErrNotFound) {
		return err
	}
	if err := putBackDrawing(ctx, tx, id); !errors.Is(err, ErrNotFound) {
		return err
	}
	_, err = tx.ExecContext(ctx, "DELETE FROM drawings WHERE id = ?", id)
	return err
}

// giveUp ends the wait for a drawing. The one before it comes back, if there was one.
func giveUp(ctx context.Context, tx *sql.Tx, id string) error {
	if err := putBackDrawing(ctx, tx, id); !errors.Is(err, ErrNotFound) {
		return err
	}
	_, err := tx.ExecContext(ctx, "UPDATE drawings SET state = 'failed' WHERE id = ? AND state = 'waiting'", id)
	return err
}

func putBackDrawing(ctx context.Context, tx *sql.Tx, id string) error {
	return one(tx.ExecContext(ctx, "UPDATE drawings SET state = 'ready', jpeg = was_jpeg, tag = was_tag, was_jpeg = NULL, was_tag = NULL WHERE id = ? AND state = 'waiting' AND was_tag IS NOT NULL", id))
}

// KeepDrawing saves what came back. When its picture went in the meantime, there is nothing to save it for.
func (s *Store) KeepDrawing(ctx context.Context, id string, jpeg []byte) error {
	_, err := s.db.ExecContext(ctx, "UPDATE drawings SET state = 'ready', jpeg = ?, tag = ?, was_jpeg = NULL, was_tag = NULL WHERE id = ? AND state = 'waiting'", jpeg, uuid.NewString(), id)
	return err
}

// MissDrawing says that it didn't work. It goes back in the line for later, or is over when there is no pause left. Free means
// that nothing was paid for it, so it doesn't count.
func (s *Store) MissDrawing(ctx context.Context, job DrawJob, pauses []time.Duration, free bool) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		if free {
			if _, err := tx.ExecContext(ctx, "DELETE FROM drawing_calls WHERE rowid = ?", job.call); err != nil {
				return err
			}
			if _, err := tx.ExecContext(ctx, "UPDATE drawings SET counted = 0 WHERE id = ?", job.ID); err != nil {
				return err
			}
		}
		if job.Tries > len(pauses) {
			return giveUp(ctx, tx, job.ID)
		}
		_, err := tx.ExecContext(ctx, "UPDATE drawings SET next_at = ? WHERE id = ? AND state = 'waiting'", s.Now().Add(pauses[job.Tries-1]).UnixMilli(), job.ID)
		return err
	})
}
