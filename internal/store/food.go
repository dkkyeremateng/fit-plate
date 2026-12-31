package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"maps"
	"slices"

	"fitplate/internal/meals"
	"fitplate/internal/training"

	"github.com/google/uuid"
)

// FoodProfile is what someone told us for their meals.
type FoodProfile struct {
	UserID     string
	Health     *bool // does a health condition apply? Nil until they answer
	Sex        *string
	BirthYear  *int
	HeightCm   *int
	Activity   *string
	Goal       string
	Kcal       *int // nil: no target
	ByHand     bool
	HideKcal   bool // they'd rather not see calories
	Plans      []string
	CarbsSince *string // when low carb or keto started
	Avoid      []string
	Times      []meals.Time
	Hours      map[string]int // minutes after midnight, for what they moved
	FastHours  *int
	EatingFrom *int
}

// Male is for the formula and the lowest target.
func (p FoodProfile) Male() bool { return p.Sex != nil && *p.Sex == "male" }

// Eater is what planning and sizing need to know.
func (p FoodProfile) Eater() meals.Eater {
	e := meals.Eater{ID: p.UserID, Plans: p.Plans, Avoid: p.Avoid, Times: p.Times}
	if p.Kcal != nil {
		e.Kcal = *p.Kcal
	}
	return e
}

// Table is a kitchen, as one of the people in it sees it: who eats there and what is planned.
type Table struct {
	Kitchen string
	Shared  *meals.Library // what everyone has
	Library *meals.Library // and what they added
	Own     meals.Own
	Photos  map[string]string // own meal to the tag of its picture
	Asks    map[string]Ask    // own food or meal to the last time someone here asked to add it for everyone
	Me      FoodProfile
	Partner *FoodProfile // only in a shared kitchen
	Today   string
	Plan    meals.Days     // from last week to next week
	Turns   map[string]int // by Monday
}

// Eaters lists everyone in the kitchen, whoever asks first.
func (t *Table) Eaters() []meals.Eater {
	list := []meals.Eater{t.Me.Eater()}
	if t.Partner != nil {
		list = append(list, t.Partner.Eater())
	}
	return list
}

// Mondays are this week and the next.
func (t *Table) Mondays() []string {
	now := training.Monday(t.Today)
	return []string{now, training.AddDays(now, 7)}
}

// week is the part of the plan from a Monday.
func (t *Table) week(monday string) meals.Days {
	out := meals.Days{}
	for _, day := range meals.Week(monday) {
		out[day] = t.Plan[day]
	}
	return out
}

// Order is what planning a week takes.
func (t *Table) Order(monday string, keep meals.Keep) meals.Order {
	return meals.Order{Library: t.Library, Monday: monday, Today: t.Today, Now: t.week(monday), Before: t.week(training.AddDays(monday, -7)), Eaters: t.Eaters(), Leads: t.Me.UserID, Keep: keep, Turn: t.Turns[monday], Seed: t.Kitchen}
}

// Replan plans a week again and puts it in place.
func (t *Table) Replan(monday string, keep meals.Keep) {
	maps.Copy(t.Plan, meals.Plan(t.Order(monday, keep)))
}

// gaps says if a day still to come has a meal time without an answer.
func (t *Table) gaps() bool {
	times := meals.KitchenTimes(t.Eaters())
	for _, monday := range t.Mondays() {
		if _, ok := t.Turns[monday]; !ok {
			return true
		}
		for _, day := range meals.Week(monday) {
			for _, x := range times {
				if _, ok := t.Plan[day][x.ID]; !ok && day >= t.Today {
					return true
				}
			}
		}
	}
	return false
}

// fill plans what has nothing yet. What is there stays.
func (t *Table) fill() {
	for i, monday := range t.Mondays() {
		if _, ok := t.Turns[monday]; !ok {
			t.Turns[monday] = t.Turns[training.AddDays(monday, -7)] + i
		}
		t.Replan(monday, meals.KeepAll)
	}
}

const profileColumns = "user_id, health_condition, sex, birth_year, height_cm, activity, weight_goal, kcal_target, kcal_by_hand, hide_kcal, eating_plans, carbs_since, avoid, meal_times, hours, fast_hours, eating_from"

func readProfile(ctx context.Context, q querier, userID string) (FoodProfile, error) {
	var p FoodProfile
	var plans, avoid, times, hours string
	err := q.QueryRowContext(ctx, "SELECT "+profileColumns+" FROM food_profiles WHERE user_id = ?", userID).Scan(&p.UserID, &p.Health, &p.Sex, &p.BirthYear, &p.HeightCm, &p.Activity, &p.Goal, &p.Kcal, &p.ByHand, &p.HideKcal,
		&plans, &p.CarbsSince, &avoid, &times, &hours, &p.FastHours, &p.EatingFrom)
	if errors.Is(err, sql.ErrNoRows) {
		return FoodProfile{UserID: userID, Goal: meals.Hold, Plans: []string{}, Avoid: []string{}, Times: meals.FirstTimes(), Hours: map[string]int{}}, nil
	} else if err != nil {
		return p, err
	}
	return p, errors.Join(json.Unmarshal([]byte(plans), &p.Plans), json.Unmarshal([]byte(avoid), &p.Avoid), json.Unmarshal([]byte(times), &p.Times), json.Unmarshal([]byte(hours), &p.Hours))
}

func saveProfile(ctx context.Context, tx *sql.Tx, p FoodProfile) error {
	list := func(v any) string { raw, _ := json.Marshal(v); return string(raw) } // plain values always encode
	_, err := tx.ExecContext(ctx, "INSERT OR REPLACE INTO food_profiles ("+profileColumns+") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
		p.UserID, p.Health, p.Sex, p.BirthYear, p.HeightCm, p.Activity, p.Goal, p.Kcal, p.ByHand, p.HideKcal, list(p.Plans), p.CarbsSince, list(p.Avoid), list(p.Times), list(p.Hours), p.FastHours, p.EatingFrom)
	return err
}

func (s *Store) kitchenOf(ctx context.Context, tx *sql.Tx, userID string) (string, error) {
	var id string
	err := tx.QueryRowContext(ctx, "SELECT kitchen_id FROM kitchen_members WHERE user_id = ?", userID).Scan(&id)
	if !errors.Is(err, sql.ErrNoRows) {
		return id, err
	}
	id = uuid.NewString()
	if _, err := tx.ExecContext(ctx, "INSERT INTO kitchens (id, created_at) VALUES (?, ?)", id, s.now()); err != nil {
		return "", err
	}
	_, err = tx.ExecContext(ctx, "INSERT INTO kitchen_members (user_id, kitchen_id) VALUES (?, ?)", userID, id)
	return id, err
}

func (s *Store) readTable(ctx context.Context, q querier, userID, kitchen, today string) (*Table, error) {
	t := &Table{Kitchen: kitchen, Today: today, Plan: meals.Days{}, Turns: map[string]int{}}
	var err error
	if t.Me, err = readProfile(ctx, q, userID); err != nil {
		return nil, err
	}
	if err := s.readOwn(ctx, q, t); err != nil {
		return nil, err
	}
	var other string
	err = q.QueryRowContext(ctx, "SELECT user_id FROM kitchen_members WHERE kitchen_id = ? AND user_id <> ?", kitchen, userID).Scan(&other)
	if err == nil {
		p, err := readProfile(ctx, q, other)
		if err != nil {
			return nil, err
		}
		t.Partner = &p
	} else if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	from := training.AddDays(training.Monday(today), -7)
	err = each(ctx, q, func(r *sql.Rows) error {
		var day, time string
		var meal *string
		err := r.Scan(&day, &time, &meal)
		if t.Plan[day] == nil {
			t.Plan[day] = map[string]string{}
		}
		if t.Plan[day][time] = ""; meal != nil {
			t.Plan[day][time] = *meal
		}
		return err
	}, "SELECT on_date, time_id, meal_id FROM planned_meals WHERE kitchen_id = ? AND on_date >= ?", kitchen, from)
	if err != nil {
		return nil, err
	}
	return t, each(ctx, q, func(r *sql.Rows) error {
		var monday string
		var turn int
		err := r.Scan(&monday, &turn)
		t.Turns[monday] = turn
		return err
	}, "SELECT monday, turn FROM kitchen_weeks WHERE kitchen_id = ? AND monday >= ?", kitchen, from)
}

func (t *Table) save(ctx context.Context, tx *sql.Tx, was meals.Days) error {
	for day, all := range t.Plan {
		for time, meal := range all {
			if old, ok := was[day][time]; ok && old == meal {
				continue
			}
			var id *string
			if meal != "" {
				id = &meal
			}
			if _, err := tx.ExecContext(ctx, "INSERT INTO planned_meals (kitchen_id, on_date, time_id, meal_id) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET meal_id = excluded.meal_id", t.Kitchen, day, time, id); err != nil {
				return err
			}
		}
	}
	for day, all := range was {
		for time := range all {
			if _, ok := t.Plan[day][time]; !ok {
				if _, err := tx.ExecContext(ctx, "DELETE FROM planned_meals WHERE kitchen_id = ? AND on_date = ? AND time_id = ?", t.Kitchen, day, time); err != nil {
					return err
				}
			}
		}
	}
	for monday, turn := range t.Turns {
		if _, err := tx.ExecContext(ctx, "INSERT INTO kitchen_weeks (kitchen_id, monday, turn) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET turn = excluded.turn", t.Kitchen, monday, turn); err != nil {
			return err
		}
	}
	return nil
}

// Table reads someone's kitchen, and plans what has nothing planned yet.
func (s *Store) Table(ctx context.Context, userID, today string) (*Table, error) {
	var kitchen string
	err := s.db.QueryRowContext(ctx, "SELECT kitchen_id FROM kitchen_members WHERE user_id = ?", userID).Scan(&kitchen)
	if err == nil {
		t, err := s.readTable(ctx, s.db, userID, kitchen, today)
		if err != nil || !t.gaps() {
			return t, err
		}
	} else if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	return s.ChangeTable(ctx, userID, today, func(*Table) (*Checked, error) { return nil, nil })
}

// Checked is a target that was set, changed or kept, for the next check-in.
type Checked struct {
	Source string // calculator, by_hand or check_in
	From   *int
	To     int
	Weekly *float64
}

// ChangeTable changes someone's own profile and their kitchen's plan in one go. What the change leaves empty is planned after it.
func (s *Store) ChangeTable(ctx context.Context, userID, today string, change func(*Table) (*Checked, error)) (*Table, error) {
	return s.changeTable(ctx, userID, today, func(_ *sql.Tx, t *Table) (*Checked, error) { return change(t) })
}

func (s *Store) changeTable(ctx context.Context, userID, today string, change func(*sql.Tx, *Table) (*Checked, error)) (t *Table, err error) {
	return t, s.write(ctx, func(tx *sql.Tx) error {
		kitchen, err := s.kitchenOf(ctx, tx, userID)
		if err != nil {
			return err
		}
		if t, err = s.readTable(ctx, tx, userID, kitchen, today); err != nil {
			return err
		}
		was := meals.Days{}
		for day, all := range t.Plan {
			was[day] = maps.Clone(all)
		}
		checked, err := change(tx, t)
		if err != nil {
			return err
		}
		if checked != nil {
			if _, err := tx.ExecContext(ctx, "INSERT INTO check_ins (user_id, checked_on, source, old_kcal, new_kcal, weekly_kg) VALUES (?, ?, ?, ?, ?, ?)", userID, today, checked.Source, checked.From, checked.To, checked.Weekly); err != nil {
				return err
			}
		}
		// A meal time nobody has any more leaves the days to come.
		times := meals.KitchenTimes(t.Eaters())
		for day, all := range t.Plan {
			maps.DeleteFunc(all, func(id, _ string) bool {
				return day >= today && !slices.ContainsFunc(times, func(x meals.KitchenTime) bool { return x.ID == id })
			})
		}
		if t.gaps() {
			t.fill()
		}
		if err := saveProfile(ctx, tx, t.Me); err != nil {
			return err
		}
		return t.save(ctx, tx, was)
	})
}

// LastChecked is the last time someone's target was set, changed or kept. Nil means never.
func (s *Store) LastChecked(ctx context.Context, userID string) (*meals.Past, error) {
	var p meals.Past
	var from *int
	err := s.db.QueryRowContext(ctx, "SELECT checked_on, old_kcal, new_kcal, coalesce(weekly_kg, 0) FROM check_ins WHERE user_id = ? ORDER BY checked_on DESC, id DESC LIMIT 1", userID).Scan(&p.On, &from, &p.To, &p.Rate)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if p.First = from == nil; from != nil {
		p.From = *from
	}
	return &p, err
}

// HasMeals says if someone ever opened their meals.
func (s *Store) HasMeals(ctx context.Context, userID string) (bool, error) {
	var n int
	err := s.db.QueryRowContext(ctx, "SELECT count(*) FROM food_profiles WHERE user_id = ?", userID).Scan(&n)
	return n > 0, err
}

/* ---- Two people in one kitchen ---- */

// KitchenAsk says who of two partners asked to share a kitchen: "", "me" or "partner".
func (s *Store) KitchenAsk(ctx context.Context, userID, partnerID string) (string, error) {
	out := ""
	return out, each(ctx, s.db, func(r *sql.Rows) error {
		var who string
		err := r.Scan(&who)
		if out = "partner"; who == userID {
			out = "me"
		}
		return err
	}, "SELECT from_user_id FROM kitchen_asks WHERE from_user_id IN (?, ?) ORDER BY from_user_id = ?", userID, partnerID, partnerID)
}

// AskKitchen asks someone's partner to share a kitchen, or takes that back. ErrTaken means they share one already.
func (s *Store) AskKitchen(ctx context.Context, userID string, ask bool) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		p, err := readPartner(ctx, tx, userID)
		if err != nil {
			return err
		}
		if !ask { // also says no to the other one
			_, err := tx.ExecContext(ctx, "DELETE FROM kitchen_asks WHERE from_user_id IN (?, ?)", userID, p.User.ID)
			return err
		}
		mine, err := s.kitchenOf(ctx, tx, userID)
		if err != nil {
			return err
		}
		if theirs, err := s.kitchenOf(ctx, tx, p.User.ID); err != nil {
			return err
		} else if theirs == mine {
			return ErrTaken
		}
		_, err = tx.ExecContext(ctx, "INSERT INTO kitchen_asks (from_user_id, asked_at) VALUES (?, ?) ON CONFLICT DO NOTHING", userID, s.now())
		return err
	})
}

// JoinKitchen moves someone into the kitchen of the partner who asked. Their own plan and market list go. What they added comes along. ErrNotFound means nobody asked.
func (s *Store) JoinKitchen(ctx context.Context, userID string) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		p, err := readPartner(ctx, tx, userID)
		if err != nil {
			return err
		}
		var n int
		if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM kitchen_asks WHERE from_user_id = ?", p.User.ID).Scan(&n); err != nil {
			return err
		}
		if n == 0 {
			return ErrNotFound
		}
		kitchen, err := s.kitchenOf(ctx, tx, p.User.ID)
		if err != nil {
			return err
		}
		old, err := s.kitchenOf(ctx, tx, userID)
		if err != nil {
			return err
		}
		if err := copyOwn(ctx, tx, old, kitchen); err != nil {
			return err
		}
		for _, query := range []string{"DELETE FROM kitchen_asks WHERE from_user_id IN (?1, ?2)", "DELETE FROM kitchen_members WHERE user_id = ?1 AND ?2 <> ''", "INSERT INTO kitchen_members (user_id, kitchen_id) VALUES (?1, ?2)"} {
			second := p.User.ID
			if query[:6] == "INSERT" {
				second = kitchen
			}
			if _, err := tx.ExecContext(ctx, query, userID, second); err != nil {
				return err
			}
		}
		return nil
	})
}

// LeaveKitchen gives someone their own kitchen again, with a copy of the plan, the market list and what they added. Doing it alone changes nothing.
func (s *Store) LeaveKitchen(ctx context.Context, userID string) error {
	return s.write(ctx, func(tx *sql.Tx) error { return s.leaveKitchen(ctx, tx, userID) })
}

func (s *Store) leaveKitchen(ctx context.Context, tx *sql.Tx, userID string) error {
	old, err := s.kitchenOf(ctx, tx, userID)
	if err != nil {
		return err
	}
	var n int
	if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM kitchen_members WHERE kitchen_id = ?", old).Scan(&n); err != nil || n < 2 {
		return err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM kitchen_members WHERE user_id = ?", userID); err != nil {
		return err
	}
	own, err := s.kitchenOf(ctx, tx, userID)
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, "INSERT INTO planned_meals (kitchen_id, on_date, time_id, meal_id) SELECT ?, on_date, time_id, meal_id FROM planned_meals WHERE kitchen_id = ?", own, old)
	if err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "INSERT INTO kitchen_weeks (kitchen_id, monday, turn) SELECT ?, monday, turn FROM kitchen_weeks WHERE kitchen_id = ?", own, old); err != nil {
		return err
	}
	if err := copyOwn(ctx, tx, old, own); err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, "INSERT INTO kitchen_markets (kitchen_id, state) SELECT ?, state FROM kitchen_markets WHERE kitchen_id = ?", own, old)
	return err
}

/* ---- What someone ate ---- */

// MealLog is one meal someone had. The figures are from that day, so a later change to a recipe leaves them alone.
type MealLog struct {
	ID       string
	Date     string
	TimeID   *string
	TimeName string
	Planned  bool
	MealID   *string
	Name     string
	Amount   string
	Kcal     *int
	Protein  *int
	Carbs    *int
	Photo    *string // its tag. Nil means there is none
}

const logColumns = "l.id, logged_on, time_id, time_name, planned, meal_id, name, amount, kcal, protein_g, carbs_g, p.tag"

// MealLogs reads what someone ate from one day up to another, newest day first. Only ever for the person themselves.
func (s *Store) MealLogs(ctx context.Context, userID, from, before string) ([]MealLog, error) {
	list := []MealLog{}
	return list, each(ctx, s.db, func(r *sql.Rows) error {
		var l MealLog
		err := r.Scan(&l.ID, &l.Date, &l.TimeID, &l.TimeName, &l.Planned, &l.MealID, &l.Name, &l.Amount, &l.Kcal, &l.Protein, &l.Carbs, &l.Photo)
		list = append(list, l)
		return err
	}, "SELECT "+logColumns+" FROM meal_logs l LEFT JOIN meal_photos p ON p.log_id = l.id WHERE user_id = ? AND logged_on >= ? AND logged_on < ? ORDER BY logged_on DESC, updated_at, l.id", userID, from, before)
}

// LastLogBefore is the newest day with a log before another day, or empty.
func (s *Store) LastLogBefore(ctx context.Context, userID, before string) (string, error) {
	var day sql.NullString
	err := s.db.QueryRowContext(ctx, "SELECT max(logged_on) FROM meal_logs WHERE user_id = ? AND logged_on < ?", userID, before).Scan(&day)
	return day.String, err
}

// SaveMealLog saves or changes a log. Sending it twice is the same as once. A log from another phone for the same meal
// time is replaced: the newest answer counts. ErrTaken means the ID belongs to someone else.
func (s *Store) SaveMealLog(ctx context.Context, userID string, l MealLog) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		var owner string
		err := tx.QueryRowContext(ctx, "SELECT user_id FROM meal_logs WHERE id = ?", l.ID).Scan(&owner)
		if err != nil && !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		if owner != "" && owner != userID {
			return ErrTaken
		}
		if l.TimeID != nil {
			if _, err := tx.ExecContext(ctx, "DELETE FROM meal_logs WHERE user_id = ? AND logged_on = ? AND time_id = ? AND id <> ?", userID, l.Date, *l.TimeID, l.ID); err != nil {
				return err
			}
		}
		_, err = tx.ExecContext(ctx, `INSERT INTO meal_logs (id, user_id, logged_on, time_id, time_name, planned, meal_id, name, amount, kcal, protein_g, carbs_g, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT (id) DO UPDATE SET logged_on = excluded.logged_on, time_id = excluded.time_id, time_name = excluded.time_name, planned = excluded.planned, meal_id = excluded.meal_id, name = excluded.name,
				amount = excluded.amount, kcal = excluded.kcal, protein_g = excluded.protein_g, carbs_g = excluded.carbs_g, updated_at = excluded.updated_at`,
			l.ID, userID, l.Date, l.TimeID, l.TimeName, l.Planned, l.MealID, l.Name, l.Amount, l.Kcal, l.Protein, l.Carbs, s.now())
		return err
	})
}

// RemoveMealLog deletes a log with its picture, if it is there.
func (s *Store) RemoveMealLog(ctx context.Context, userID, id string) error {
	_, err := s.db.ExecContext(ctx, "DELETE FROM meal_logs WHERE user_id = ? AND id = ?", userID, id)
	return err
}

// MealPhoto reads the picture of a log. ErrNotFound also means it is someone else's.
func (s *Store) MealPhoto(ctx context.Context, userID, id string) (jpeg []byte, tag string, err error) {
	err = s.db.QueryRowContext(ctx, "SELECT jpeg, tag FROM meal_photos JOIN meal_logs l ON l.id = log_id WHERE user_id = ? AND l.id = ?", userID, id).Scan(&jpeg, &tag)
	return jpeg, tag, missing(err)
}

// SetMealPhoto keeps a picture for a log, up to `most` for each person. ErrNotFound means there is no such log, ErrTaken that they have the most.
func (s *Store) SetMealPhoto(ctx context.Context, userID, id string, jpeg []byte, most int) (tag string, err error) {
	return tag, s.write(ctx, func(tx *sql.Tx) error {
		var own, all int
		if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM meal_logs WHERE user_id = ? AND id = ?", userID, id).Scan(&own); err != nil {
			return err
		}
		if own == 0 {
			return ErrNotFound
		}
		if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM meal_photos JOIN meal_logs l ON l.id = log_id WHERE user_id = ? AND l.id <> ?", userID, id).Scan(&all); err != nil {
			return err
		}
		if all >= most {
			return ErrTaken
		}
		tag = uuid.NewString()
		_, err := tx.ExecContext(ctx, "INSERT INTO meal_photos (log_id, jpeg, tag) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET jpeg = excluded.jpeg, tag = excluded.tag", id, jpeg, tag)
		return err
	})
}

// RemoveMealPhoto deletes a picture, if there is one.
func (s *Store) RemoveMealPhoto(ctx context.Context, userID, id string) error {
	_, err := s.db.ExecContext(ctx, "DELETE FROM meal_photos WHERE log_id = (SELECT id FROM meal_logs WHERE user_id = ? AND id = ?)", userID, id)
	return err
}
