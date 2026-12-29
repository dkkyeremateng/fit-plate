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

const userColumns = "id, name, email, password_hash, timezone, experience, warm_up, follow_along, voice, pair_exercises, cool_down, countdowns"

func scanUser(row interface{ Scan(...any) error }) (User, error) {
	var u User
	var countdowns []byte
	if err := row.Scan(&u.ID, &u.Name, &u.Email, &u.PasswordHash, &u.Timezone, &u.Experience, &u.WarmUp, &u.FollowAlong, &u.Voice, &u.PairExercises, &u.CoolDown, &countdowns); err != nil {
		return u, missing(err)
	}
	return u, json.Unmarshal(countdowns, &u.Countdowns)
}

// AddUser creates an account with what the standard workouts need: dumbbells and a chair.
func (s *Store) AddUser(ctx context.Context, u User) (User, error) {
	u.ID = uuid.NewString()
	err := s.write(ctx, func(tx *sql.Tx) error {
		if _, err := scanUser(tx.QueryRowContext(ctx, "SELECT "+userColumns+" FROM users WHERE email = ?", u.Email)); err == nil {
			return ErrTaken
		} else if !errors.Is(err, ErrNotFound) {
			return err
		}
		if _, err := tx.ExecContext(ctx, "INSERT INTO users (id, name, email, password_hash, timezone, experience, warm_up, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
			u.ID, u.Name, u.Email, u.PasswordHash, u.Timezone, u.Experience, u.WarmUp, s.now()); err != nil {
			return err
		}
		gear := training.Gear{Items: []string{"dumbbells", "chair"}}
		gear.UsePlates(training.HomeSet())
		return setGear(ctx, tx, u.ID, gear)
	})
	return u, err
}

// UserByEmail finds an account. Capital letters don't matter.
func (s *Store) UserByEmail(ctx context.Context, email string) (User, error) {
	return scanUser(s.db.QueryRowContext(ctx, "SELECT "+userColumns+" FROM users WHERE email = ?", email))
}

// SaveProfile saves the parts of an account its owner can change.
func (s *Store) SaveProfile(ctx context.Context, u User) error {
	if u.Countdowns == nil {
		u.Countdowns = Countdowns{}
	}
	countdowns, err := json.Marshal(u.Countdowns)
	if err != nil {
		return err
	}
	_, err = s.db.ExecContext(ctx, "UPDATE users SET name = ?, timezone = ?, experience = ?, warm_up = ?, follow_along = ?, voice = ?, pair_exercises = ?, cool_down = ?, countdowns = ? WHERE id = ?",
		u.Name, u.Timezone, u.Experience, u.WarmUp, u.FollowAlong, u.Voice, u.PairExercises, u.CoolDown, string(countdowns), u.ID)
	return err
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

// AddLogin saves a new sign-in and clears out old ones.
func (s *Store) AddLogin(ctx context.Context, tokenHash []byte, userID, device string, expires time.Time) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx, "DELETE FROM login_sessions WHERE expires_at <= ?", s.now()); err != nil {
			return err
		}
		_, err := tx.ExecContext(ctx, "INSERT INTO login_sessions (token_hash, user_id, device_name, created_at, expires_at) VALUES (?, ?, ?, ?, ?)", tokenHash, userID, device, s.now(), expires.UnixMilli())
		return err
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
func (s *Store) SetGear(ctx context.Context, userID string, g training.Gear) error {
	return s.write(ctx, func(tx *sql.Tx) error { return setGear(ctx, tx, userID, g) })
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

// Partner is the person someone is linked with now.
type Partner struct {
	User             User
	LinkedAt         time.Time
	CanLogForThem    bool
	TheyCanLogForYou bool
}

// Partner finds who someone is linked with. ErrNotFound means nobody.
func (s *Store) Partner(ctx context.Context, userID string) (Partner, error) {
	var p Partner
	var link, other string
	var linked int64
	err := s.db.QueryRowContext(ctx, `SELECT id, CASE user_a_id WHEN ?1 THEN user_b_id ELSE user_a_id END, linked_at
		FROM partnerships WHERE ended_at IS NULL AND ?1 IN (user_a_id, user_b_id)`, userID).Scan(&link, &other, &linked)
	if err != nil {
		return p, missing(err)
	}
	p.LinkedAt = time.UnixMilli(linked).UTC()
	if p.User, err = scanUser(s.db.QueryRowContext(ctx, "SELECT "+userColumns+" FROM users WHERE id = ?", other)); err != nil {
		return p, err
	}
	err = each(ctx, s.db, func(r *sql.Rows) error {
		var who string
		err := r.Scan(&who)
		p.CanLogForThem = p.CanLogForThem || who == other
		p.TheyCanLogForYou = p.TheyCanLogForYou || who == userID
		return err
	}, "SELECT user_id FROM log_grants WHERE partnership_id = ? AND until_at IS NULL", link)
	return p, err
}

// Link links two people. With logForMe, each can record the other's sets when they train on one phone.
func (s *Store) Link(ctx context.Context, a, b string, logForMe bool) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		var linked int
		if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM partnerships WHERE ended_at IS NULL AND (user_a_id IN (?1, ?2) OR user_b_id IN (?1, ?2))", a, b).Scan(&linked); err != nil {
			return err
		}
		if linked > 0 {
			return ErrTaken
		}
		id, now := uuid.NewString(), s.now()
		if _, err := tx.ExecContext(ctx, "INSERT INTO partnerships (id, user_a_id, user_b_id, linked_at) VALUES (?, ?, ?, ?)", id, a, b, now); err != nil {
			return err
		}
		if !logForMe {
			return nil
		}
		_, err := tx.ExecContext(ctx, "INSERT INTO log_grants (partnership_id, user_id, from_at) VALUES (?1, ?2, ?4), (?1, ?3, ?4)", id, a, b, now)
		return err
	})
}

// Unlink ends someone's link. Both people keep their own workouts.
func (s *Store) Unlink(ctx context.Context, userID string) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		var id string
		if err := tx.QueryRowContext(ctx, "SELECT id FROM partnerships WHERE ended_at IS NULL AND ? IN (user_a_id, user_b_id)", userID).Scan(&id); err != nil {
			return missing(err)
		}
		now := s.now()
		if _, err := tx.ExecContext(ctx, "UPDATE log_grants SET until_at = ? WHERE partnership_id = ? AND until_at IS NULL", now, id); err != nil {
			return err
		}
		_, err := tx.ExecContext(ctx, "UPDATE partnerships SET ended_at = ? WHERE id = ?", now, id)
		return err
	})
}
