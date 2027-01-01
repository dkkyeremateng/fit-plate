package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"time"

	"github.com/google/uuid"

	"fitplate/internal/training"
)

// User is one person's account.
type User struct {
	ID            string
	Name          string
	Email         string
	PasswordHash  string
	Timezone      string
	Experience    int // 0 new, 1 some, 2 regular
	WarmUp        bool
	FollowAlong   bool
	Voice         bool
	PairExercises bool
	CoolDown      bool
	Countdowns    Countdowns
	SetUp         bool    // false until someone who used a link has their first workouts
	CanInvite     bool    // may make links for new accounts
	CanReview     bool    // checks what people ask to add for everyone
	CanDraw       bool    // may have their pictures of meals drawn
	DrawWith      *string // the service they agreed to send those pictures to, or NoDrawings. Nil until they are asked
	CanEstimate   bool    // may have figures and recipes made from their pictures of meals
	EstimateWith  *string // the service they agreed to send pictures to for that, or NoDrawings. Nil until they are asked
}

// Countdowns are the seconds someone chose, by name. A missing one means the usual time.
type Countdowns map[string]int

// Location is their time zone. Days and streaks follow it.
func (u User) Location() *time.Location {
	loc, err := time.LoadLocation(u.Timezone)
	if err != nil {
		return time.UTC // checked when it was saved
	}
	return loc
}

const userColumns = "id, name, email, password_hash, timezone, experience, warm_up, follow_along, voice, pair_exercises, cool_down, countdowns, set_up, can_invite, can_review, can_draw, draw_with, can_estimate, estimate_with"

func scanUser(row interface{ Scan(...any) error }) (User, error) {
	var u User
	var countdowns []byte
	if err := row.Scan(&u.ID, &u.Name, &u.Email, &u.PasswordHash, &u.Timezone, &u.Experience, &u.WarmUp, &u.FollowAlong, &u.Voice, &u.PairExercises, &u.CoolDown, &countdowns, &u.SetUp, &u.CanInvite, &u.CanReview, &u.CanDraw, &u.DrawWith, &u.CanEstimate, &u.EstimateWith); err != nil {
		return u, missing(err)
	}
	return u, json.Unmarshal(countdowns, &u.Countdowns)
}

// AddUser creates an account with what the standard workouts need: dumbbells and a chair. The first one can invite others, checks what people send in, and can have things made from pictures of meals.
func (s *Store) AddUser(ctx context.Context, u User) (User, error) {
	u.ID, u.SetUp = uuid.NewString(), true
	err := s.write(ctx, func(tx *sql.Tx) error {
		if err := tx.QueryRowContext(ctx, "SELECT NOT EXISTS (SELECT 1 FROM users)").Scan(&u.CanInvite); err != nil {
			return err
		}
		u.CanReview, u.CanDraw, u.CanEstimate = u.CanInvite, u.CanInvite, u.CanInvite
		var err error
		if u, err = s.addUser(ctx, tx, u); err != nil {
			return err
		}
		gear := training.Gear{Items: []string{"dumbbells", "chair"}}
		gear.UsePlates(training.HomeSet())
		return setGear(ctx, tx, u.ID, gear)
	})
	return u, err
}

// addUser saves a new account and reads it back, with every setting at its usual value. ErrTaken means the email is in use.
func (s *Store) addUser(ctx context.Context, tx *sql.Tx, u User) (User, error) {
	if _, err := scanUser(tx.QueryRowContext(ctx, "SELECT "+userColumns+" FROM users WHERE email = ?", u.Email)); err == nil {
		return u, ErrTaken
	} else if !errors.Is(err, ErrNotFound) {
		return u, err
	}
	if _, err := tx.ExecContext(ctx, "INSERT INTO users (id, name, email, password_hash, timezone, experience, warm_up, set_up, can_invite, can_review, can_draw, can_estimate, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
		u.ID, u.Name, u.Email, u.PasswordHash, u.Timezone, u.Experience, u.WarmUp, u.SetUp, u.CanInvite, u.CanReview, u.CanDraw, u.CanEstimate, s.now()); err != nil {
		return u, err
	}
	return scanUser(tx.QueryRowContext(ctx, "SELECT "+userColumns+" FROM users WHERE id = ?", u.ID))
}

// UserByEmail finds an account. Capital letters don't matter.
func (s *Store) UserByEmail(ctx context.Context, email string) (User, error) {
	return scanUser(s.db.QueryRowContext(ctx, "SELECT "+userColumns+" FROM users WHERE email = ?", email))
}

// ChangeProfile lets change edit the newest version of an account, and saves the parts its owner can change.
// Two phones changing different things at the same moment both get their way.
func (s *Store) ChangeProfile(ctx context.Context, userID string, change func(*User) error) (u User, err error) {
	err = s.write(ctx, func(tx *sql.Tx) error {
		if u, err = scanUser(tx.QueryRowContext(ctx, "SELECT "+userColumns+" FROM users WHERE id = ?", userID)); err != nil {
			return err
		}
		if u.Countdowns == nil {
			u.Countdowns = Countdowns{}
		}
		if err := change(&u); err != nil {
			return err
		}
		countdowns, err := json.Marshal(u.Countdowns)
		if err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, "UPDATE users SET name = ?, timezone = ?, experience = ?, warm_up = ?, follow_along = ?, voice = ?, pair_exercises = ?, cool_down = ?, countdowns = ?, draw_with = ?, estimate_with = ? WHERE id = ?",
			u.Name, u.Timezone, u.Experience, u.WarmUp, u.FollowAlong, u.Voice, u.PairExercises, u.CoolDown, string(countdowns), u.DrawWith, u.EstimateWith, u.ID)
		return err
	})
	return u, err
}

// SetPassword changes a password and signs out every device except the one in keep, which may be nil.
func (s *Store) SetPassword(ctx context.Context, userID, hash string, keep []byte) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx, "UPDATE users SET password_hash = ? WHERE id = ?", hash, userID); err != nil {
			return err
		}
		if keep == nil {
			keep = []byte{}
		}
		_, err := tx.ExecContext(ctx, "DELETE FROM login_sessions WHERE user_id = ? AND token_hash <> ?", userID, keep)
		return err
	})
}

// AddLogin saves a new sign-in and clears out old ones. ErrNotFound means the password was changed since it was checked.
func (s *Store) AddLogin(ctx context.Context, tokenHash []byte, u User, device string, expires time.Time) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx, "DELETE FROM login_sessions WHERE expires_at <= ?", s.now()); err != nil {
			return err
		}
		done, err := tx.ExecContext(ctx, "INSERT INTO login_sessions (token_hash, user_id, device_name, created_at, expires_at) SELECT ?, id, ?, ?, ? FROM users WHERE id = ? AND password_hash = ?", tokenHash, device, s.now(), expires.UnixMilli(), u.ID, u.PasswordHash)
		if err != nil {
			return err
		}
		if n, err := done.RowsAffected(); err != nil || n == 1 {
			return err
		}
		return ErrNotFound
	})
}

// Login finds who a token belongs to, and when it runs out.
func (s *Store) Login(ctx context.Context, tokenHash []byte) (User, time.Time, error) {
	var expires int64
	var userID string
	err := s.db.QueryRowContext(ctx, "SELECT user_id, expires_at FROM login_sessions WHERE token_hash = ? AND expires_at > ?", tokenHash, s.now()).Scan(&userID, &expires)
	if err != nil {
		return User{}, time.Time{}, missing(err)
	}
	u, err := scanUser(s.db.QueryRowContext(ctx, "SELECT "+userColumns+" FROM users WHERE id = ?", userID))
	return u, time.UnixMilli(expires).UTC(), err
}

// ExtendLogin moves a sign-in's end date.
func (s *Store) ExtendLogin(ctx context.Context, tokenHash []byte, expires time.Time) error {
	_, err := s.db.ExecContext(ctx, "UPDATE login_sessions SET expires_at = ? WHERE token_hash = ?", expires.UnixMilli(), tokenHash)
	return err
}

// EndLogin signs out one device.
func (s *Store) EndLogin(ctx context.Context, tokenHash []byte) error {
	_, err := s.db.ExecContext(ctx, "DELETE FROM login_sessions WHERE token_hash = ?", tokenHash)
	return err
}

// EndAllLogins signs out every device.
func (s *Store) EndAllLogins(ctx context.Context, userID string) error {
	_, err := s.db.ExecContext(ctx, "DELETE FROM login_sessions WHERE user_id = ?", userID)
	return err
}

// Gear reads what someone has to train with.
func (s *Store) Gear(ctx context.Context, userID string) (training.Gear, error) {
	g := training.Gear{Items: []string{}, Dumbbells: []float64{}, Kettlebells: []float64{}}
	err := each(ctx, s.db, func(r *sql.Rows) error {
		var item string
		err := r.Scan(&item)
		g.Items = append(g.Items, item)
		return err
	}, "SELECT equipment FROM user_equipment WHERE user_id = ?", userID)
	if err != nil {
		return g, err
	}
	err = each(ctx, s.db, func(r *sql.Rows) error {
		var item string
		var kg float64
		err := r.Scan(&item, &kg)
		if item == "kettlebell" {
			g.Kettlebells = append(g.Kettlebells, kg)
		} else {
			g.Dumbbells = append(g.Dumbbells, kg)
		}
		return err
	}, "SELECT equipment, weight_kg FROM equipment_weights WHERE user_id = ? ORDER BY weight_kg", userID)
	if err != nil {
		return g, err
	}
	var set training.PlateSet
	err = s.db.QueryRowContext(ctx, "SELECT bar_kg, max_per_end FROM plate_sets WHERE user_id = ?", userID).Scan(&set.BarKg, &set.MaxPerEnd)
	if errors.Is(err, sql.ErrNoRows) {
		return g, nil
	} else if err != nil {
		return g, err
	}
	err = each(ctx, s.db, func(r *sql.Rows) error {
		var p training.Plates
		err := r.Scan(&p.Kg, &p.Quantity)
		set.Plates = append(set.Plates, p)
		return err
	}, "SELECT plate_kg, quantity FROM plate_set_plates WHERE user_id = ? ORDER BY plate_kg DESC", userID)
	if err != nil {
		return g, err
	}
	g.UsePlates(set)
	return g, nil
}

// SetGear replaces what someone has to train with.
func (s *Store) SetGear(ctx context.Context, userID string, g training.Gear, keep ...training.Answer) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		for _, a := range keep {
			if err := s.addAnswer(ctx, tx, userID, a); err != nil {
				return err
			}
		}
		return setGear(ctx, tx, userID, g)
	})
}

func setGear(ctx context.Context, tx *sql.Tx, userID string, g training.Gear) error {
	for _, table := range []string{"user_equipment", "equipment_weights", "plate_sets"} {
		if _, err := tx.ExecContext(ctx, "DELETE FROM "+table+" WHERE user_id = ?", userID); err != nil {
			return err
		}
	}
	for _, item := range g.Items {
		if _, err := tx.ExecContext(ctx, "INSERT INTO user_equipment (user_id, equipment) VALUES (?, ?)", userID, item); err != nil {
			return err
		}
	}
	weights := map[string][]float64{"kettlebell": g.Kettlebells}
	if g.Plates == nil {
		weights["dumbbells"] = g.Dumbbells
	}
	for item, list := range weights {
		for _, kg := range list {
			if _, err := tx.ExecContext(ctx, "INSERT INTO equipment_weights (user_id, equipment, weight_kg) VALUES (?, ?, ?)", userID, item, kg); err != nil {
				return err
			}
		}
	}
	if g.Plates == nil {
		return nil
	}
	if _, err := tx.ExecContext(ctx, "INSERT INTO plate_sets (user_id, bar_kg, max_per_end) VALUES (?, ?, ?)", userID, g.Plates.BarKg, g.Plates.MaxPerEnd); err != nil {
		return err
	}
	for _, p := range g.Plates.Plates {
		if _, err := tx.ExecContext(ctx, "INSERT INTO plate_set_plates (user_id, plate_kg, quantity) VALUES (?, ?, ?)", userID, p.Kg, p.Quantity); err != nil {
			return err
		}
	}
	return nil
}
