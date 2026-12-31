package store

import (
	"context"
	"database/sql"
	"errors"
	"slices"
	"time"
)

// Reminder is when someone wants to be reminded to train, in their own time zone.
type Reminder struct {
	Days   []int // 1 is Monday, 7 is Sunday
	Minute int   // after midnight
}

// Late is how long after its time a reminder is still worth sending.
const Late = 2 * time.Hour

// PushKey returns the saved key. The first time, it saves this new one.
func (s *Store) PushKey(ctx context.Context, fresh []byte) (key []byte, err error) {
	err = s.write(ctx, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx, "INSERT INTO push_key (id, private_key) VALUES (1, ?) ON CONFLICT DO NOTHING", fresh); err != nil {
			return err
		}
		return tx.QueryRowContext(ctx, "SELECT private_key FROM push_key").Scan(&key)
	})
	return key, err
}

// Reminder reads when to remind someone, or ErrNotFound when they never said.
func (s *Store) Reminder(ctx context.Context, userID string) (Reminder, error) {
	var r Reminder
	var bits int
	err := s.db.QueryRowContext(ctx, "SELECT days, at_minute FROM reminders WHERE user_id = ?", userID).Scan(&bits, &r.Minute)
	r.Days = daysOf(bits)
	return r, missing(err)
}

func daysOf(bits int) []int {
	days := []int{}
	for day := 1; day <= 7; day++ {
		if bits&(1<<(day-1)) != 0 {
			days = append(days, day)
		}
	}
	return days
}

// clock is the day, weekday and minute it is for someone.
func clock(now time.Time) (day string, weekday, minute int) {
	return now.Format(time.DateOnly), (int(now.Weekday())+6)%7 + 1, now.Hour()*60 + now.Minute()
}

// passed is the last_day for a time chosen now. A time that has gone by today starts tomorrow, not at once.
func (s *Store) passed(u User, minute int) string {
	if day, _, now := clock(s.Now().In(u.Location())); now >= minute {
		return day
	}
	return ""
}

// SetReminder changes when to remind someone.
func (s *Store) SetReminder(ctx context.Context, u User, r Reminder) error {
	bits := 0
	for _, day := range r.Days {
		bits |= 1 << (day - 1)
	}
	_, err := s.db.ExecContext(ctx, `INSERT INTO reminders (user_id, days, at_minute, last_day) VALUES (?, ?, ?, ?)
		ON CONFLICT DO UPDATE SET days = excluded.days, at_minute = excluded.at_minute, last_day = excluded.last_day`, u.ID, bits, r.Minute, s.passed(u, r.Minute))
	return err
}

// PushDevice returns where to reach the phone with this sign-in, or ErrNotFound when reminders are off there.
func (s *Store) PushDevice(ctx context.Context, tokenHash []byte) (endpoint string, err error) {
	err = s.db.QueryRowContext(ctx, "SELECT endpoint FROM push_devices WHERE token_hash = ?", tokenHash).Scan(&endpoint)
	return endpoint, missing(err)
}

// AddPushDevice turns reminders on for the phone with this sign-in. A phone only gets them for whoever turned them on last.
// usual is when to remind someone who never said.
func (s *Store) AddPushDevice(ctx context.Context, u User, tokenHash []byte, endpoint string, usual Reminder) error {
	_, err := s.PushDevice(ctx, tokenHash)
	first := errors.Is(err, ErrNotFound)
	if err != nil && !first {
		return err
	}
	if first {
		when, err := s.Reminder(ctx, u.ID)
		if errors.Is(err, ErrNotFound) {
			when = usual
		} else if err != nil {
			return err
		}
		if err := s.SetReminder(ctx, u, when); err != nil {
			return err
		}
	}
	return s.write(ctx, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx, "DELETE FROM push_devices WHERE endpoint = ? OR token_hash = ?", endpoint, tokenHash); err != nil {
			return err
		}
		_, err := tx.ExecContext(ctx, "INSERT INTO push_devices (token_hash, endpoint, created_at) VALUES (?, ?, ?)", tokenHash, endpoint, s.now())
		return err
	})
}

// RemovePushDevice turns reminders off for the phone with this sign-in.
func (s *Store) RemovePushDevice(ctx context.Context, tokenHash []byte) error {
	_, err := s.db.ExecContext(ctx, "DELETE FROM push_devices WHERE token_hash = ?", tokenHash)
	return err
}

// ForgetEndpoint removes a phone its push service no longer knows.
func (s *Store) ForgetEndpoint(ctx context.Context, endpoint string) error {
	_, err := s.db.ExecContext(ctx, "DELETE FROM push_devices WHERE endpoint = ?", endpoint)
	return err
}

// TakeReminders returns the phones to remind now, and marks those people as reminded today.
// Marking comes first: a missed reminder is better than two. Someone who trained today, is training now or chose a rest day gets none.
// Something wrong with one person doesn't stop the others, so there can be phones and an error.
func (s *Store) TakeReminders(ctx context.Context) ([]string, error) {
	type person struct {
		id, zone       string
		last, reminded string
		days           []int
		minute         int
	}
	var people []person
	err := each(ctx, s.db, func(r *sql.Rows) error {
		var p person
		var bits int
		err := r.Scan(&p.id, &p.zone, &bits, &p.minute, &p.last, &p.reminded)
		p.days = daysOf(bits)
		people = append(people, p)
		return err
	}, `SELECT r.user_id, u.timezone, r.days, r.at_minute, r.last_day, r.reminded_day FROM reminders r JOIN users u ON u.id = r.user_id
		WHERE EXISTS (SELECT 1 FROM push_devices d JOIN login_sessions l USING (token_hash) WHERE l.user_id = r.user_id AND l.expires_at > ?)`, s.now())
	if err != nil {
		return nil, err
	}
	endpoints, failed := []string{}, error(nil)
	for _, p := range people {
		now := s.Now().In(User{Timezone: p.zone}.Location())
		day, weekday, minute := clock(now)
		if max(p.last, p.reminded) >= day || !slices.Contains(p.days, weekday) || minute < p.minute || minute >= p.minute+int(Late.Minutes()) {
			continue
		}
		var phones []string
		err := s.write(ctx, func(tx *sql.Tx) error {
			if _, err := tx.ExecContext(ctx, "UPDATE reminders SET reminded_day = ? WHERE user_id = ?", day, p.id); err != nil {
				return err
			}
			midnight := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
			var skip bool
			if err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM recovery_days WHERE user_id = ?1 AND on_date = ?3 AND rest_day = 1) OR EXISTS (SELECT 1 FROM workout_people p JOIN workouts w ON w.id = p.workout_id
				WHERE p.user_id = ?1 AND p.deleted_at IS NULL AND (p.performed_on IS NULL AND w.started_at >= ?2
					OR p.performed_on = ?3 AND EXISTS (SELECT 1 FROM exercise_logs x WHERE x.workout_id = p.workout_id AND x.user_id = p.user_id)))`, p.id, midnight.UnixMilli(), day).Scan(&skip); err != nil || skip {
				return err
			}
			return each(ctx, tx, func(r *sql.Rows) error {
				var endpoint string
				err := r.Scan(&endpoint)
				phones = append(phones, endpoint)
				return err
			}, "SELECT endpoint FROM push_devices JOIN login_sessions l USING (token_hash) WHERE l.user_id = ? AND l.expires_at > ?", p.id, s.now())
		})
		if err != nil {
			failed = errors.Join(failed, err)
			continue
		}
		endpoints = append(endpoints, phones...)
	}
	return endpoints, failed
}
