package store

import (
	"context"
	"database/sql"
	"errors"
	"slices"
	"time"
)

// Reminder is when someone wants to be reminded, in their own time zone. In minutes after midnight.
type Reminder struct {
	Days    []int // to train: 1 is Monday, 7 is Sunday
	Minute  int
	Kitchen int // of what the kitchen needs for the next day
}

// Evening is when the kitchen reminder comes until someone chooses.
const Evening = 19*60 + 30

// Device is a phone that takes reminders, and which ones.
type Device struct {
	Endpoint string
	Workouts bool
	Kitchen  bool
}

// The kinds of reminders.
const (
	ToTrain = "workouts"
	ToCook  = "kitchen"
)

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
	err := s.db.QueryRowContext(ctx, "SELECT days, at_minute, kitchen_minute FROM reminders WHERE user_id = ?", userID).Scan(&bits, &r.Minute, &r.Kitchen)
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

func bitsOf(days []int) (bits int) {
	for _, day := range days {
		bits |= 1 << (day - 1)
	}
	return bits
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

// passedToTrain is the same for training, where another time on this day only counts instead of the usual one.
func (s *Store) passedToTrain(ctx context.Context, u User, minute int) (string, error) {
	day, _, _ := clock(s.Now().In(u.Location()))
	err := s.db.QueryRowContext(ctx, "SELECT coalesce(train_at, ?) FROM recovery_days WHERE user_id = ? AND on_date = ?", minute, u.ID, day).Scan(&minute)
	if errors.Is(err, sql.ErrNoRows) {
		err = nil
	}
	return s.passed(u, minute), err
}

// SetReminder changes when to remind someone.
func (s *Store) SetReminder(ctx context.Context, u User, r Reminder) error {
	last, err := s.passedToTrain(ctx, u, r.Minute)
	if err != nil {
		return err
	}
	// Only a new time starts tomorrow when it has gone by. Changing one of them leaves the other alone.
	_, err = s.db.ExecContext(ctx, `INSERT INTO reminders (user_id, days, at_minute, last_day, kitchen_minute, kitchen_last_day) VALUES (?, ?, ?, ?, ?, ?)
		ON CONFLICT DO UPDATE SET last_day = excluded.last_day, kitchen_last_day = CASE WHEN kitchen_minute = excluded.kitchen_minute THEN kitchen_last_day ELSE excluded.kitchen_last_day END,
			days = excluded.days, at_minute = excluded.at_minute, kitchen_minute = excluded.kitchen_minute`, u.ID, bitsOf(r.Days), r.Minute, last, r.Kitchen, s.passed(u, r.Kitchen))
	return err
}

// MoveReminder is for someone who now trains at another time. Without reminders there is nothing to move.
func (s *Store) MoveReminder(ctx context.Context, u User, minute int) error {
	last, err := s.passedToTrain(ctx, u, minute)
	if err != nil {
		return err
	}
	_, err = s.db.ExecContext(ctx, "UPDATE reminders SET at_minute = ?, last_day = ? WHERE user_id = ? AND at_minute <> ?1", minute, last, u.ID)
	return err
}

// MoveWorkouts is the other way round: a new time for the reminder is when they train, if they ever said when.
func (s *Store) MoveWorkouts(ctx context.Context, userID string, minute int) error {
	_, err := s.db.ExecContext(ctx, "UPDATE food_profiles SET hours = json_set(hours, '$.workout', ?) WHERE user_id = ? AND json_extract(hours, '$.workout') IS NOT NULL", minute, userID)
	return err
}

// TrainingDays are the days of the week someone chose to train, or ErrNotFound when they never did.
func (s *Store) TrainingDays(ctx context.Context, userID string) ([]int, error) {
	var bits int
	err := s.db.QueryRowContext(ctx, "SELECT days FROM training_days WHERE user_id = ? ORDER BY chosen_at DESC LIMIT 1", userID).Scan(&bits)
	return daysOf(bits), missing(err)
}

// SetTrainingDays chooses them, from this week on. Their reminder comes on the same days.
func (s *Store) SetTrainingDays(ctx context.Context, u User, days []int) error {
	r, err := s.Reminder(ctx, u.ID)
	if err != nil && !errors.Is(err, ErrNotFound) {
		return err
	}
	last, err := s.passedToTrain(ctx, u, r.Minute)
	if err != nil {
		return err
	}
	return s.write(ctx, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx, "INSERT INTO training_days (user_id, chosen_at, days) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET days = excluded.days", u.ID, s.now(), bitsOf(days)); err != nil {
			return err
		}
		_, err := tx.ExecContext(ctx, "UPDATE reminders SET days = ?1, last_day = ?2 WHERE user_id = ?3 AND days <> ?1", bitsOf(days), last, u.ID)
		return err
	})
}

// WorkoutMinute is when someone said they train, or ErrNotFound.
func (s *Store) WorkoutMinute(ctx context.Context, userID string) (minute int, err error) {
	err = s.db.QueryRowContext(ctx, "SELECT json_extract(hours, '$.workout') FROM food_profiles WHERE user_id = ? AND json_extract(hours, '$.workout') IS NOT NULL", userID).Scan(&minute)
	return minute, missing(err)
}

// remindAgain is for another time on this day only. They asked for it, so the reminder comes then, also when the usual one already came.
func (s *Store) remindAgain(ctx context.Context, tx *sql.Tx, u User, date string, minute int) error {
	if day, _, _ := clock(s.Now().In(u.Location())); day != date {
		return nil
	}
	if s.passed(u, minute) != "" { // it has gone by
		_, err := tx.ExecContext(ctx, "UPDATE reminders SET last_day = ? WHERE user_id = ?", date, u.ID)
		return err
	}
	_, err := tx.ExecContext(ctx, "UPDATE reminders SET last_day = '', reminded_day = '' WHERE user_id = ?", u.ID)
	return err
}

// PushDevice returns the phone with this sign-in, or ErrNotFound when reminders are off there.
func (s *Store) PushDevice(ctx context.Context, tokenHash []byte) (d Device, err error) {
	err = s.db.QueryRowContext(ctx, "SELECT endpoint, workouts, kitchen FROM push_devices WHERE token_hash = ?", tokenHash).Scan(&d.Endpoint, &d.Workouts, &d.Kitchen)
	return d, missing(err)
}

// AddPushDevice turns reminders on for the phone with this sign-in. A phone only gets them for whoever turned them on last.
// usual is when to remind someone who never said.
func (s *Store) AddPushDevice(ctx context.Context, u User, tokenHash []byte, d Device, usual Reminder) error {
	was, err := s.PushDevice(ctx, tokenHash)
	if err != nil && !errors.Is(err, ErrNotFound) {
		return err
	}
	if d.Workouts && !was.Workouts || d.Kitchen && !was.Kitchen { // a time that has gone by today starts tomorrow
		when, err := s.Reminder(ctx, u.ID)
		if errors.Is(err, ErrNotFound) {
			when = usual
		} else if err != nil {
			return err
		}
		if err := s.SetReminder(ctx, u, when); err != nil {
			return err
		}
		if d.Kitchen && !was.Kitchen {
			if _, err := s.db.ExecContext(ctx, "UPDATE reminders SET kitchen_last_day = ? WHERE user_id = ?", s.passed(u, when.Kitchen), u.ID); err != nil {
				return err
			}
		}
	}
	return s.write(ctx, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx, "DELETE FROM push_devices WHERE endpoint = ? OR token_hash = ?", d.Endpoint, tokenHash); err != nil {
			return err
		}
		_, err := tx.ExecContext(ctx, "INSERT INTO push_devices (token_hash, endpoint, workouts, kitchen, created_at) VALUES (?, ?, ?, ?, ?)", tokenHash, d.Endpoint, d.Workouts, d.Kitchen, s.now())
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

// TakeReminders returns the phones to remind now, each once, and marks those people as reminded today.
// Marking comes first: a missed reminder is better than two. Something wrong with one person doesn't stop the others, so
// there can be phones and an error.
func (s *Store) TakeReminders(ctx context.Context) ([]string, error) {
	train, failed := s.takeToTrain(ctx)
	cook, err := s.takeToCook(ctx)
	all := append(train, cook...)
	slices.Sort(all)
	return slices.Compact(all), errors.Join(failed, err)
}

// takeToTrain is for workout days. Someone who trained today, is training now or chose a rest day gets none.
func (s *Store) takeToTrain(ctx context.Context) (phones []string, failed error) {
	return s.take(ctx, ToTrain, "at_minute", "last_day", "reminded_day", func(tx *sql.Tx, u User, now time.Time) (bool, error) {
		day, _, _ := clock(now)
		midnight := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, now.Location())
		var skip bool
		err := tx.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM recovery_days WHERE user_id = ?1 AND on_date = ?3 AND rest_day = 1) OR EXISTS (SELECT 1 FROM workout_people p JOIN workouts w ON w.id = p.workout_id
			WHERE p.user_id = ?1 AND p.deleted_at IS NULL AND (p.performed_on IS NULL AND w.started_at >= ?2
				OR p.performed_on = ?3 AND EXISTS (SELECT 1 FROM exercise_logs x WHERE x.workout_id = p.workout_id AND x.user_id = p.user_id)))`, u.ID, midnight.UnixMilli(), day).Scan(&skip)
		return !skip, err
	})
}

// takeToCook is for the evening before. Nobody hears anything when tomorrow needs nothing.
func (s *Store) takeToCook(ctx context.Context) (phones []string, failed error) {
	return s.take(ctx, ToCook, "kitchen_minute", "kitchen_last_day", "kitchen_reminded_day", nil)
}

// take finds whose time has come for one kind of reminder. Wants can still say no.
func (s *Store) take(ctx context.Context, kind, minuteColumn, lastColumn, remindedColumn string, wants func(tx *sql.Tx, u User, now time.Time) (bool, error)) (phones []string, failed error) {
	type person struct {
		User
		last         string
		days, minute int
	}
	var people []person
	err := each(ctx, s.db, func(r *sql.Rows) error {
		var p person
		err := r.Scan(&p.ID, &p.Timezone, &p.days, &p.minute, &p.last)
		people = append(people, p)
		return err
	}, `SELECT r.user_id, u.timezone, r.days, r.`+minuteColumn+`, max(r.`+lastColumn+`, r.`+remindedColumn+`) FROM reminders r JOIN users u ON u.id = r.user_id
		WHERE EXISTS (SELECT 1 FROM push_devices d JOIN login_sessions l USING (token_hash) WHERE l.user_id = r.user_id AND l.expires_at > ? AND d.`+kind+` = 1)`, s.now())
	if err != nil {
		return nil, err
	}
	for _, p := range people {
		now := s.Now().In(p.Location())
		day, weekday, minute := clock(now)
		usual := slices.Contains(daysOf(p.days), weekday)
		if kind == ToTrain {
			var other *int
			var chosen bool
			if err := s.db.QueryRowContext(ctx, "SELECT train_at, EXISTS (SELECT 1 FROM training_days WHERE user_id = ?1) FROM recovery_days WHERE user_id = ?1 AND on_date = ?2", p.ID, day).Scan(&other, &chosen); err != nil && !errors.Is(err, sql.ErrNoRows) {
				failed = errors.Join(failed, err)
				continue
			}
			if other != nil && (chosen || *other != p.minute) { // moved on purpose, so it is a workout day
				p.minute, usual = *other, true
			}
		}
		if p.last >= day || minute < p.minute || minute >= p.minute+int(Late.Minutes()) || kind == ToTrain && !usual {
			continue
		}
		var here []string
		err := s.write(ctx, func(tx *sql.Tx) error {
			_, err := tx.ExecContext(ctx, "UPDATE reminders SET "+remindedColumn+" = ? WHERE user_id = ?", day, p.ID)
			return err
		})
		if err == nil && kind == ToCook {
			var tonight Tonight
			if tonight, err = s.Tonight(ctx, p.ID, day); err == nil && tonight.Nothing() {
				continue
			}
		}
		if err == nil {
			err = s.write(ctx, func(tx *sql.Tx) error {
				if wants != nil {
					if ok, err := wants(tx, p.User, now); err != nil || !ok {
						return err
					}
				}
				err := each(ctx, tx, func(r *sql.Rows) error {
					var endpoint string
					err := r.Scan(&endpoint)
					here = append(here, endpoint)
					return err
				}, "SELECT endpoint FROM push_devices d JOIN login_sessions l USING (token_hash) WHERE l.user_id = ? AND l.expires_at > ? AND d."+kind+" = 1", p.ID, s.now())
				if err != nil {
					return err
				}
				for _, endpoint := range here {
					if err := s.sent(ctx, tx, endpoint, kind); err != nil {
						return err
					}
				}
				return nil
			})
		}
		if err != nil {
			failed = errors.Join(failed, err)
			continue
		}
		phones = append(phones, here...)
	}
	return phones, failed
}

func (s *Store) sent(ctx context.Context, q querier, endpoint, kind string) error {
	_, err := q.ExecContext(ctx, "UPDATE push_devices SET "+kind+"_sent_at = ? WHERE endpoint = ?", s.now(), endpoint)
	return err
}

// Sending remembers that a phone gets this kind of reminder now, so it can ask what it was about.
func (s *Store) Sending(ctx context.Context, endpoint, kind string) error {
	return s.sent(ctx, s.db, endpoint, kind)
}

// WasSent lists the kinds that were sent to the phone with this sign-in since it last asked, or else the last one, and when.
// Nothing counts for longer than a message can be on its way.
func (s *Store) WasSent(ctx context.Context, tokenHash []byte) (kinds []string, at time.Time, err error) {
	return kinds, at, s.write(ctx, func(tx *sql.Tx) error {
		var train, cook, told int64
		err := tx.QueryRowContext(ctx, "SELECT workouts_sent_at, kitchen_sent_at, told_at FROM push_devices WHERE token_hash = ?", tokenHash).Scan(&train, &cook, &told)
		if err != nil {
			return missing(err)
		}
		last, since := max(train, cook), s.now()-Late.Milliseconds()
		if last < since {
			return nil
		}
		for kind, sent := range map[string]int64{ToTrain: train, ToCook: cook} {
			if sent >= since && (sent > told || sent == last) {
				kinds = append(kinds, kind)
			}
		}
		slices.Sort(kinds)
		at = time.UnixMilli(last)
		_, err = tx.ExecContext(ctx, "UPDATE push_devices SET told_at = ? WHERE token_hash = ?", s.now(), tokenHash)
		return err
	})
}
