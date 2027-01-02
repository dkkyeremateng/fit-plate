package store

import (
	"cmp"
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"maps"
	"slices"

	"fitplate/internal/market"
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
	LaterOn    *string // one day they start eating later than that, after a late meal
	LaterFrom  *int
	Tastes     map[string]string // meals they want more often or never, by ID. SetTaste saves them
	Out        meals.Away        // when they eat out
	Kg         float64           // their newest weight. 0 is not known
	today      string            // the day it was read
}

// Male is for the formula and the lowest target.
func (p FoodProfile) Male() bool { return p.Sex != nil && *p.Sex == "male" }

// Eater is what planning and sizing need to know.
func (p FoodProfile) Eater() meals.Eater {
	e := meals.Eater{ID: p.UserID, Plans: p.Plans, Avoid: p.Avoid, Times: p.Times, Taste: p.Tastes, Away: p.Out}
	e.Away.Least = p.leastInDay(p.today)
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
	Photos  map[string]Picture // of the own meals that have one
	Asks    map[string]Ask     // own food or meal to the last time someone here asked to add it for everyone
	Me      FoodProfile
	Partner *FoodProfile // only in a shared kitchen
	Today   string
	Plan    meals.Days     // from last week to the last of Mondays, and on to the end of the last pot
	Turns   map[string]int // by Monday
	Cooking meals.Cooking
	Cooked  meals.Days // the day a planned meal is cooked, where that is another day. It goes with was
	Freezer bool       // there is one to cook for a week with

	shops     market.State           // a bigger shop needs a plan for all of its days
	was       meals.Days             // the plan as it was read
	asPlanned map[string]bool        // today's meal times where somebody had what was planned
	had       map[[2]string][]string // what people in the kitchen logged from today on, by day and meal time

	hadPlanned map[[3]string]bool // who had what was planned then
}

// Eaters lists everyone in the kitchen, whoever asks first.
func (t *Table) Eaters() []meals.Eater {
	list := []meals.Eater{t.Me.Eater()}
	if t.Partner != nil {
		list = append(list, t.Partner.Eater())
	}
	return list
}

// Mondays are the weeks with a plan: this one and the next, and every week of a bigger shop.
func (t *Table) Mondays() []string { return t.mondaysOn(t.Today) }

func (t *Table) mondaysOn(day string) []string {
	now := training.Monday(day)
	list := []string{now, training.AddDays(now, 7)}
	for next := training.AddDays(now, 14); next <= t.shops.Reach(day); next = training.AddDays(next, 7) {
		list = append(list, next)
	}
	return list
}

// LastDay is the last one with a plan.
func (t *Table) LastDay() string {
	weeks := t.Mondays()
	return training.AddDays(weeks[len(weeks)-1], 6)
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
	rest := meals.Days{}
	for day, all := range t.Plan {
		if t.shops.Fewer && day >= training.Monday(t.Today) && training.Monday(day) != monday {
			rest[day] = all
		}
	}
	return meals.Order{Fewer: t.shops.Fewer, Rest: rest, Library: t.Library, Monday: monday, Today: t.Today, Now: t.week(monday), Before: t.week(training.AddDays(monday, -7)), Eaters: t.Eaters(), Leads: t.Me.UserID, Keep: keep, Turn: t.Turns[monday], Seed: t.Kitchen,
		Cooking: t.Cooking, Cooked: t.Cooked, Was: t.was, Had: t.logged(), Eaten: t.eaten()}
}

// Replan plans a week again and puts it in place.
func (t *Table) Replan(monday string, keep meals.Keep) {
	old := t.week(monday)
	maps.Copy(t.Plan, meals.Plan(t.Order(monday, keep)))
	// The first days of the next week may have come out of a pot that is gone now.
	in := func(plan meals.Days, on, time, meal string) bool {
		return slices.ContainsFunc(meals.Week(monday), func(day string) bool {
			return day >= on && plan[day][time] == meal && (day == on || t.Cooked[day][time] == on)
		})
	}
	for _, day := range meals.Week(training.AddDays(monday, 7)) {
		for time, meal := range t.Plan[day] {
			if on := t.Cooked[day][time]; on >= t.Today && !t.isCooked(day, time) && on < training.AddDays(monday, 7) && in(old, on, time, meal) && !in(t.Plan, on, time, meal) {
				delete(t.Plan[day], time)
				t.forget(day, time)
			}
		}
	}
}

// forget is for a meal that leaves the plan. When the same one is planned there again, it is not from the old pot.
func (t *Table) forget(day, time string) {
	if _, ok := t.was[day][time]; ok {
		t.was[day][time] = "gone" // no meal has this ID
	}
}

// logged are the days and meal times somebody had already.
func (t *Table) logged() map[[2]string]bool {
	list := map[[2]string]bool{}
	for at := range t.had {
		list[at] = true
	}
	return list
}

// eaten are the meals somebody had today.
func (t *Table) eaten() map[string]bool {
	list := map[string]bool{}
	for at, all := range t.had {
		for _, meal := range all {
			list[meal] = list[meal] || at[0] == t.Today
		}
	}
	for time := range t.asPlanned { // the pot may have got another name since
		list[t.Plan[t.Today][time]] = true
	}
	delete(list, "")
	return list
}

// isCooked says if a planned meal comes out of a pot that is there already: from before today, or from today when somebody had some of it.
func (t *Table) isCooked(day, time string) bool {
	on := t.Cooked[day][time]
	return on != "" && (on < t.Today || on == t.Today && t.eaten()[t.Plan[day][time]])
}

// Pot lists every planned meal from today on that comes out of the same pot as this one, and the day it is cooked.
func (t *Table) Pot(day, time string) (on string, uses [][2]string) {
	cooked := func(day, time string) string { return cmp.Or(t.Cooked[day][time], day) }
	on = cooked(day, time)
	mains := meals.Mains(t.Eaters())
	if !slices.Contains(mains, time) {
		return on, [][2]string{{day, time}}
	}
	for _, d := range slices.Sorted(maps.Keys(t.Plan)) {
		for _, x := range mains {
			had := len(t.had[[2]string{d, x}]) > 0 && (d != day || x != time) // that one is eaten
			if d >= t.Today && !had && t.Plan[d][x] == t.Plan[day][time] && cooked(d, x) == on {
				uses = append(uses, [2]string{d, x})
			}
		}
	}
	return on, uses
}

// SetCooking changes how often the kitchen cooks, and plans lunches and dinners from there on again. What is cooked already gets eaten.
func (t *Table) SetCooking(c meals.Cooking) {
	from := c.From
	if t.Cooking = c; from == "" {
		from = t.Today
	}
	for day, all := range t.Plan {
		for _, time := range meals.Mains(t.Eaters()) {
			meal, ok := all[time]
			if !ok || day < from || len(t.had[[2]string{day, time}]) > 0 {
				continue
			}
			m, _ := t.Library.Find(meal)
			leaves := day > from || c.Every > 1 && !c.Lasts(m, c.Every-1) // the food for the first day may be there already
			if t.isCooked(day, time) {
				leaves = false // settle looks if it still keeps
			}
			if leaves {
				delete(all, time)
				t.forget(day, time)
			}
		}
	}
	t.settle()
}

// clearAhead empties the days after today, for planning them again. What is logged or cooked already stays.
func (t *Table) clearAhead() {
	for day, all := range t.Plan {
		for time := range all {
			if day > t.Today && len(t.had[[2]string{day, time}]) == 0 && !t.isCooked(day, time) {
				delete(all, time)
				t.forget(day, time)
			}
		}
	}
}

// settle makes the plan whole after a change: what is empty gets planned, and every pot gets the days it feeds.
func (t *Table) settle() {
	// A meal time nobody has any more leaves the days to come, and so does one that everybody eats out.
	eaters := t.Eaters()
	for day, all := range t.Plan {
		maps.DeleteFunc(all, func(id, _ string) bool { return day >= t.Today && !eats(eaters, day, id) })
	}
	// What doesn't keep that long comes out of a new pot. The freezer may be gone, or someone's own meal is only good fresh now.
	for day, all := range t.Cooked {
		for time, on := range all {
			m, ok := t.Library.Find(t.Plan[day][time])
			if day >= t.Today && on != "" && ok && !meals.Fresh(m, on, day) && !(m.Freezes && t.Freezer) {
				t.forget(day, time)
			}
		}
	}
	if t.gaps() {
		t.fill()
	}
	// Where the partner lives a new week may have begun already, so one more can be planned for them. Any other week after
	// the last goes: they shop more often now, and it gets planned when it comes closer.
	weeks, ahead := t.Mondays(), t.mondaysOn(training.AddDays(t.Today, 1))
	last := weeks[len(weeks)-1]
	if theirs := ahead[len(ahead)-1]; theirs > last {
		if _, ok := t.Turns[theirs]; ok {
			last = theirs
		}
	}
	maps.DeleteFunc(t.Turns, func(monday string, _ int) bool { return monday > last })
	// The last pot may feed some days after that, so the market list has enough for all of it.
	after := training.AddDays(last, 7)
	maps.DeleteFunc(t.Plan, func(day string, _ map[string]string) bool { return day >= after })
	if end := t.Cooking.End(training.AddDays(after, -1)); end >= after {
		for day, all := range meals.Plan(t.Order(after, meals.KeepAll)) {
			if day <= end {
				maps.DeleteFunc(all, func(id, _ string) bool { return !slices.Contains(meals.Mains(t.Eaters()), id) })
				t.Plan[day] = all
			}
		}
	}
}

func eats(list []meals.Eater, day, time string) bool {
	return slices.ContainsFunc(list, func(e meals.Eater) bool { return e.Eats(day, time) })
}

// gaps says if a day still to come has a meal time without an answer, or a meal that nobody is home for.
func (t *Table) gaps() bool {
	eaters := t.Eaters()
	for day, all := range t.Plan {
		for time := range all {
			if day >= t.Today && !eats(eaters, day, time) {
				return true
			}
		}
	}
	for _, monday := range t.Mondays() {
		if _, ok := t.Turns[monday]; !ok {
			return true
		}
		for _, day := range meals.Week(monday) {
			for _, x := range meals.KitchenTimesOn(eaters, day) {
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

const profileColumns = "user_id, health_condition, sex, birth_year, height_cm, activity, weight_goal, kcal_target, kcal_by_hand, hide_kcal, eating_plans, carbs_since, avoid, meal_times, hours, fast_hours, eating_from, later_on, later_from"

func readProfile(ctx context.Context, q querier, userID, today string) (FoodProfile, error) {
	p, err := readSettings(ctx, q, userID)
	if err != nil {
		return p, err
	}
	p.today = today
	if err := readOut(ctx, q, &p, today); err != nil {
		return p, err
	}
	p.Tastes = map[string]string{}
	return p, each(ctx, q, func(r *sql.Rows) error {
		var meal, taste string
		err := r.Scan(&meal, &taste)
		p.Tastes[meal] = taste
		return err
	}, "SELECT meal_id, taste FROM meal_tastes WHERE user_id = ?", userID)
}

func readSettings(ctx context.Context, q querier, userID string) (FoodProfile, error) {
	var p FoodProfile
	var plans, avoid, times, hours string
	err := q.QueryRowContext(ctx, "SELECT "+profileColumns+" FROM food_profiles WHERE user_id = ?", userID).Scan(&p.UserID, &p.Health, &p.Sex, &p.BirthYear, &p.HeightCm, &p.Activity, &p.Goal, &p.Kcal, &p.ByHand, &p.HideKcal,
		&plans, &p.CarbsSince, &avoid, &times, &hours, &p.FastHours, &p.EatingFrom, &p.LaterOn, &p.LaterFrom)
	if errors.Is(err, sql.ErrNoRows) {
		return FoodProfile{UserID: userID, Goal: meals.Hold, Plans: []string{}, Avoid: []string{}, Times: meals.FirstTimes(), Hours: map[string]int{}}, nil
	} else if err != nil {
		return p, err
	}
	return p, errors.Join(json.Unmarshal([]byte(plans), &p.Plans), json.Unmarshal([]byte(avoid), &p.Avoid), json.Unmarshal([]byte(times), &p.Times), json.Unmarshal([]byte(hours), &p.Hours))
}

func saveProfile(ctx context.Context, tx *sql.Tx, p FoodProfile) error {
	list := func(v any) string { raw, _ := json.Marshal(v); return string(raw) } // plain values always encode
	_, err := tx.ExecContext(ctx, "INSERT OR REPLACE INTO food_profiles ("+profileColumns+") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
		p.UserID, p.Health, p.Sex, p.BirthYear, p.HeightCm, p.Activity, p.Goal, p.Kcal, p.ByHand, p.HideKcal, list(p.Plans), p.CarbsSince, list(p.Avoid), list(p.Times), list(p.Hours), p.FastHours, p.EatingFrom, p.LaterOn, p.LaterFrom)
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
	t := &Table{Kitchen: kitchen, Today: today, Plan: meals.Days{}, Turns: map[string]int{}, Cooked: meals.Days{}, was: meals.Days{}}
	err := q.QueryRowContext(ctx, "SELECT cook_every, coalesce(cook_from, '') FROM kitchens WHERE id = ?", kitchen).Scan(&t.Cooking.Every, &t.Cooking.From)
	if err != nil {
		return nil, err
	}
	if t.shops, err = readMarketState(ctx, q, kitchen); err != nil {
		return nil, err
	}
	t.Freezer = t.shops.Freezer
	if t.Me, err = readProfile(ctx, q, userID, today); err != nil {
		return nil, err
	}
	if err := s.readOwn(ctx, q, t); err != nil {
		return nil, err
	}
	var other string
	err = q.QueryRowContext(ctx, "SELECT user_id FROM kitchen_members WHERE kitchen_id = ? AND user_id <> ?", kitchen, userID).Scan(&other)
	if err == nil {
		p, err := readProfile(ctx, q, other, today)
		if err != nil {
			return nil, err
		}
		t.Partner = &p
	} else if !errors.Is(err, sql.ErrNoRows) {
		return nil, err
	}
	t.had, t.asPlanned, t.hadPlanned = map[[2]string][]string{}, map[string]bool{}, map[[3]string]bool{}
	err = each(ctx, q, func(r *sql.Rows) error {
		var at [2]string
		var meal, who string
		var planned bool
		err := r.Scan(&at[0], &at[1], &meal, &planned, &who)
		t.hadPlanned[[3]string{who, at[0], at[1]}] = planned
		if t.had[at] = append(t.had[at], meal); planned && at[0] == today {
			t.asPlanned[at[1]] = true
		}
		return err
	}, "SELECT logged_on, coalesce(time_id, ''), coalesce(meal_id, ''), planned, l.user_id FROM meal_logs l JOIN kitchen_members m ON m.user_id = l.user_id WHERE m.kitchen_id = ? AND logged_on >= ? AND skipped = 0", kitchen, today)
	if err != nil {
		return nil, err
	}
	from := training.AddDays(training.Monday(today), -7)
	err = each(ctx, q, func(r *sql.Rows) error {
		var day, time string
		var meal, cooked *string
		err := r.Scan(&day, &time, &meal, &cooked)
		if t.Plan[day] == nil {
			t.Plan[day], t.was[day], t.Cooked[day] = map[string]string{}, map[string]string{}, map[string]string{}
		}
		if t.Plan[day][time] = ""; meal != nil {
			t.Plan[day][time] = *meal
		}
		if t.was[day][time] = t.Plan[day][time]; cooked != nil {
			t.Cooked[day][time] = *cooked
		}
		return err
	}, "SELECT on_date, time_id, meal_id, cooked_on FROM planned_meals WHERE kitchen_id = ? AND on_date >= ?", kitchen, from)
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

// save works out the cooking days and saves the plan with them.
func (t *Table) save(ctx context.Context, tx *sql.Tx) error {
	orNull := func(text string) *string {
		if text == "" {
			return nil
		}
		return &text
	}
	if _, err := tx.ExecContext(ctx, "UPDATE kitchens SET cook_every = ?, cook_from = ? WHERE id = ?", t.Cooking.Every, orNull(t.Cooking.From), t.Kitchen); err != nil {
		return err
	}
	cooked := t.Cooking.Link(t.Library, t.Eaters(), t.Today, t.eaten(), t.Plan, t.was, t.Cooked)
	for day, all := range t.Plan {
		for time, meal := range all {
			on := cooked[day][time]
			if old, ok := t.was[day][time]; ok && old == meal && t.Cooked[day][time] == on {
				continue
			}
			if _, err := tx.ExecContext(ctx, "INSERT INTO planned_meals (kitchen_id, on_date, time_id, meal_id, cooked_on) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET meal_id = excluded.meal_id, cooked_on = excluded.cooked_on", t.Kitchen, day, time, orNull(meal), orNull(on)); err != nil {
				return err
			}
		}
	}
	for day, all := range t.was {
		for time := range all {
			if _, ok := t.Plan[day][time]; !ok {
				if _, err := tx.ExecContext(ctx, "DELETE FROM planned_meals WHERE kitchen_id = ? AND on_date = ? AND time_id = ?", t.Kitchen, day, time); err != nil {
					return err
				}
			}
		}
	}
	last := ""
	for monday, turn := range t.Turns {
		last = max(last, monday)
		if _, err := tx.ExecContext(ctx, "INSERT INTO kitchen_weeks (kitchen_id, monday, turn) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET turn = excluded.turn", t.Kitchen, monday, turn); err != nil {
			return err
		}
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM kitchen_weeks WHERE kitchen_id = ? AND monday > ?", t.Kitchen, last); err != nil {
		return err
	}
	t.Cooked, t.was = cooked, meals.Days{}
	for day, all := range t.Plan {
		t.was[day] = maps.Clone(all)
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
		past, err := s.past(ctx, tx, t)
		if err != nil {
			return err
		}
		before := t.Eaters()
		for i := range before {
			before[i].Away = copyOut(before[i].Away)
		}
		checked, err := change(tx, t)
		if err != nil {
			return err
		}
		for i, p := range t.people() {
			if sameOut(before[i].Away, p.Out) {
				continue
			}
			if err := saveOut(ctx, tx, p, today); err != nil {
				return err
			}
			t.homeAgain(before)
		}
		if checked != nil {
			if _, err := tx.ExecContext(ctx, "INSERT INTO check_ins (user_id, checked_on, source, old_kcal, new_kcal, weekly_kg) VALUES (?, ?, ?, ?, ?, ?)", userID, today, checked.Source, checked.From, checked.To, checked.Weekly); err != nil {
				return err
			}
		}
		t.settle()
		if err := saveProfile(ctx, tx, t.Me); err != nil {
			return err
		}
		if err := t.save(ctx, tx); err != nil {
			return err
		}
		return s.keepPast(ctx, tx, t, past)
	})
}

// past is what the days that are over took out of a kitchen, before something changes.
func (s *Store) past(ctx context.Context, tx *sql.Tx, t *Table) (map[string]map[string]float64, error) {
	m, err := readMarket(ctx, tx, t)
	if err != nil {
		return nil, err
	}
	return m.Past(), nil
}

// pastOf reads it for someone who is about to share a kitchen, or to stop sharing one.
func (s *Store) pastOf(ctx context.Context, tx *sql.Tx, userID, kitchen string) (*Table, map[string]map[string]float64, error) {
	var u User
	if err := tx.QueryRowContext(ctx, "SELECT timezone FROM users WHERE id = ?", userID).Scan(&u.Timezone); err != nil {
		return nil, nil, err
	}
	today, _, _ := clock(s.Now().In(u.Location()))
	t, err := s.readTable(ctx, tx, userID, kitchen, today)
	if err != nil {
		return nil, nil, err
	}
	past, err := s.past(ctx, tx, t)
	return t, past, err
}

// keepPast remembers that, when the days would be worked out in another way now.
func (s *Store) keepPast(ctx context.Context, tx *sql.Tx, t *Table, past map[string]map[string]float64) error {
	m, err := readMarket(ctx, tx, t)
	if err != nil || !m.KeepPast(past) {
		return err
	}
	return saveMarket(ctx, tx, t.Kitchen, m)
}

// SetTaste says how often someone wants a meal planned: meals.More, meals.Never, or empty for as usual. With change, the days
// to come that have a meal they never want get another one. Check looks at the kitchen with the answer in it, and can refuse.
func (s *Store) SetTaste(ctx context.Context, userID, today, meal, taste string, change bool, check func(*Table) error) (*Table, error) {
	return s.changeTable(ctx, userID, today, func(tx *sql.Tx, t *Table) (*Checked, error) {
		if t.Me.Tastes[meal] = taste; taste == "" {
			delete(t.Me.Tastes, meal)
		}
		if err := check(t); err != nil {
			return nil, err
		}
		if change && taste == meals.Never {
			t.leaveOut(meal)
		}
		if taste == "" {
			_, err := tx.ExecContext(ctx, "DELETE FROM meal_tastes WHERE user_id = ? AND meal_id = ?", userID, meal)
			return nil, err
		}
		_, err := tx.ExecContext(ctx, "INSERT INTO meal_tastes (user_id, meal_id, taste) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET taste = excluded.taste", userID, meal, taste)
		return nil, err
	})
}

// leaveOut takes a meal off the days to come of whoever is asking. What is cooked still gets eaten.
func (t *Table) leaveOut(meal string) {
	for day, all := range t.Plan {
		for time, now := range all {
			if now == meal && t.isToCome(day, time) && slices.ContainsFunc(t.Me.Times, func(x meals.Time) bool { return x.ID == time }) {
				delete(all, time)
				t.forget(day, time)
			}
		}
	}
}

// NewTimes looks at the plan again after someone changed their meal times. A partner may have a meal planned at a time they now eat
// too, and where nothing suited both, something may suit the one who still eats then.
func (t *Table) NewTimes(before []meals.Time) {
	for day, all := range t.Plan {
		for time, meal := range all {
			m, _ := t.Library.Find(meal)
			at := func(x meals.Time) bool { return x.ID == time }
			starts := slices.ContainsFunc(t.Me.Times, at) && !slices.ContainsFunc(before, at)
			if day >= t.Today && len(t.had[[2]string{day, time}]) == 0 && (meal == "" || starts && t.Me.Eater().Misfit(m).Why != "") {
				delete(all, time)
				t.forget(day, time)
			}
		}
	}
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

// JoinKitchen moves someone into the kitchen of the partner who asked. Their own plan and the ticks on their market list go. What they
// added comes along: foods and meals, how they keep and buy those, and what they still wanted to buy. ErrNotFound means nobody asked.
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
		t, past, err := s.pastOf(ctx, tx, p.User.ID, kitchen)
		if err != nil {
			return err
		}
		if err := copyOwn(ctx, tx, old, kitchen); err != nil {
			return err
		}
		if err := bringMarket(ctx, tx, old, kitchen); err != nil {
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
		if t, err = s.readTable(ctx, tx, p.User.ID, kitchen, t.Today); err != nil {
			return err
		}
		return s.keepPast(ctx, tx, t, past)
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
	t, past, err := s.pastOf(ctx, tx, userID, old)
	if err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM kitchen_members WHERE user_id = ?", userID); err != nil {
		return err
	}
	own, err := s.kitchenOf(ctx, tx, userID)
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, "INSERT INTO planned_meals (kitchen_id, on_date, time_id, meal_id, cooked_on) SELECT ?, on_date, time_id, meal_id, cooked_on FROM planned_meals WHERE kitchen_id = ?", own, old)
	if err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "INSERT INTO kitchen_weeks (kitchen_id, monday, turn) SELECT ?, monday, turn FROM kitchen_weeks WHERE kitchen_id = ?", own, old); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "UPDATE kitchens SET (cook_every, cook_from) = (SELECT cook_every, cook_from FROM kitchens WHERE id = ?) WHERE id = ?", old, own); err != nil {
		return err
	}
	if err := copyOwn(ctx, tx, old, own); err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, "INSERT INTO kitchen_markets (kitchen_id, state) SELECT ?, state FROM kitchen_markets WHERE kitchen_id = ?", own, old)
	if err != nil {
		return err
	}
	// Where nothing suited both, something may suit each of them.
	if _, err := tx.ExecContext(ctx, "DELETE FROM planned_meals WHERE kitchen_id IN (?, ?) AND on_date >= ? AND meal_id IS NULL", own, old, t.Today); err != nil {
		return err
	}
	for person, kitchen := range map[string]string{userID: own, t.Partner.UserID: old} {
		now, err := s.readTable(ctx, tx, person, kitchen, t.Today)
		if err != nil {
			return err
		}
		if err := s.keepPast(ctx, tx, now, past); err != nil {
			return err
		}
	}
	return nil
}

/* ---- What someone ate ---- */

// MealLog is one meal someone had. The figures are from that day, so a later change to a recipe leaves them alone.
type MealLog struct {
	ID        string
	Date      string
	TimeID    *string
	TimeName  string
	Planned   bool
	MealID    *string
	Name      string
	Amount    string
	Kcal      *int
	Protein   *int
	Carbs     *int
	Fat       *int
	Photo     *string // its tag. Nil means there is none
	Skipped   bool    // they didn't have it, and all figures are 0
	EatenAt   *int    // minutes after midnight, when they said so
	Estimated bool    // the figures were worked out from a picture
	Label     *Label  // of something from a packet or bottle, or nil

	Plate        *Plate  // they ate from one plate with that partner
	With         *string // the name of the partner they had it with, or nil
	SharePhoto   bool    // that partner may see the picture
	PartnerFirst bool    // the partner logged it first, so they aren't asked about this one

	Drawn   bool     // a drawing takes the place of the picture, once there is one
	Drawing *Drawing // made from the picture, or nil
}

// Label is what the maker prints on something they sell ready, for 100 g or ml, and how much is in one.
type Label struct {
	From    string  `json:"from"` // label: read in a picture. known: the usual figures of the product
	Unit    string  `json:"unit"` // g or ml
	Size    float64 `json:"size"`
	Kcal    float64 `json:"kcal"`
	Protein float64 `json:"protein_g"`
	Carbs   float64 `json:"carbs_g"`
	Fat     float64 `json:"fat_g"`
}

// What is kept as JSON in one column. Empty for nothing.
func toText[T any](it *T) (*string, error) {
	if it == nil {
		return nil, nil
	}
	raw, err := json.Marshal(it)
	text := string(raw)
	return &text, err
}

func fromText[T any](text *string) (*T, error) {
	if text == nil {
		return nil, nil
	}
	it := new(T)
	return it, json.Unmarshal([]byte(*text), it)
}

const logColumns = `l.id, logged_on, time_id, time_name, planned, meal_id, name, amount, kcal, protein_g, carbs_g, fat_g, p.tag, skipped, eaten_at, estimated, label, share_photo, with_answered = 2, plate, coalesce(p.drawn, 0), d.state, d.tag,
	(SELECT u.name FROM partnerships k JOIN users u ON u.id = CASE k.user_a_id WHEN l.user_id THEN k.user_b_id ELSE k.user_a_id END WHERE k.id = l.with_link)`

// MealLogs reads what someone ate from one day up to another, newest day first. Only ever for the person themselves.
func (s *Store) MealLogs(ctx context.Context, userID, from, before string) ([]MealLog, error) {
	return s.readLogs(ctx, "l.user_id = ? AND logged_on >= ? AND logged_on < ? ORDER BY logged_on DESC, updated_at, l.id", userID, from, before)
}

func (s *Store) readLogs(ctx context.Context, where string, args ...any) ([]MealLog, error) {
	list := []MealLog{}
	return list, each(ctx, s.db, func(r *sql.Rows) error {
		var l MealLog
		var plate, label, state, tag *string
		err := r.Scan(&l.ID, &l.Date, &l.TimeID, &l.TimeName, &l.Planned, &l.MealID, &l.Name, &l.Amount, &l.Kcal, &l.Protein, &l.Carbs, &l.Fat, &l.Photo, &l.Skipped, &l.EatenAt, &l.Estimated, &label, &l.SharePhoto, &l.PartnerFirst, &plate, &l.Drawn, &state, &tag, &l.With)
		l.Drawing = drawingOf(state, tag)
		if err == nil {
			l.Plate, err = fromText[Plate](plate)
		}
		if err == nil {
			l.Label, err = fromText[Label](label)
		}
		list = append(list, l)
		return err
	}, "SELECT "+logColumns+" FROM meal_logs l LEFT JOIN meal_photos p ON p.log_id = l.id LEFT JOIN drawings d ON d.id = p.drawing_id WHERE "+where, args...)
}

// HadBefore lists what someone had from one day up to another that wasn't planned, each thing once with the newest log of it.
func (s *Store) HadBefore(ctx context.Context, userID, from, before string, most int) ([]MealLog, error) {
	return s.readLogs(ctx, `l.id IN (SELECT id FROM (SELECT id, row_number() OVER (PARTITION BY coalesce(meal_id, lower(name)) ORDER BY logged_on DESC, updated_at DESC, id) AS n
		FROM meal_logs WHERE user_id = ? AND logged_on >= ? AND logged_on < ? AND skipped = 0 AND planned = 0) WHERE n = 1) ORDER BY logged_on DESC, updated_at DESC, l.id LIMIT ?`, userID, from, before, most)
}

// LastLogBefore is the newest day with a log before another day, or empty.
func (s *Store) LastLogBefore(ctx context.Context, userID, before string) (string, error) {
	var day sql.NullString
	err := s.db.QueryRowContext(ctx, "SELECT max(logged_on) FROM meal_logs WHERE user_id = ? AND logged_on < ?", userID, before).Scan(&day)
	return day.String, err
}

// SaveMealLog saves or changes a log. Sending it twice is the same as once. A log from another phone for the same meal
// time is replaced: the newest answer counts. Who they had it with comes from t, not from l. ErrTaken means the ID belongs to someone else.
func (s *Store) SaveMealLog(ctx context.Context, userID string, l MealLog, t Together) error {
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
		plate, err := toText(l.Plate)
		if err != nil {
			return err
		}
		label, err := toText(l.Label)
		if err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, `INSERT INTO meal_logs (id, user_id, logged_on, time_id, time_name, planned, meal_id, name, amount, kcal, protein_g, carbs_g, fat_g, plate, skipped, eaten_at, estimated, label, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT (id) DO UPDATE SET logged_on = excluded.logged_on, time_id = excluded.time_id, time_name = excluded.time_name, planned = excluded.planned, meal_id = excluded.meal_id, name = excluded.name,
				amount = excluded.amount, kcal = excluded.kcal, protein_g = excluded.protein_g, carbs_g = excluded.carbs_g, fat_g = excluded.fat_g, plate = excluded.plate, skipped = excluded.skipped, eaten_at = excluded.eaten_at, estimated = excluded.estimated, label = excluded.label, updated_at = excluded.updated_at`,
			l.ID, userID, l.Date, l.TimeID, l.TimeName, l.Planned, l.MealID, l.Name, l.Amount, l.Kcal, l.Protein, l.Carbs, l.Fat, plate, l.Skipped, l.EatenAt, l.Estimated, label, s.now())
		if err != nil {
			return err
		}
		if l.Skipped {
			if _, err := tx.ExecContext(ctx, "DELETE FROM meal_photos WHERE log_id = ?", l.ID); err != nil {
				return err
			}
		}
		return saveTogether(ctx, tx, userID, l.ID, t)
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
		// The app sends a picture again when it didn't hear that it arrived. Its drawing stays.
		if err := tx.QueryRowContext(ctx, "SELECT tag FROM meal_photos WHERE log_id = ? AND jpeg = ?", id, jpeg).Scan(&tag); !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		tag = uuid.NewString()
		_, err := tx.ExecContext(ctx, "INSERT INTO meal_photos (log_id, jpeg, tag) VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET jpeg = excluded.jpeg, tag = excluded.tag, drawn = 0, drawing_id = NULL", id, jpeg, tag)
		return err
	})
}

// RemoveMealPhoto deletes a picture, if there is one.
func (s *Store) RemoveMealPhoto(ctx context.Context, userID, id string) error {
	_, err := s.db.ExecContext(ctx, "DELETE FROM meal_photos WHERE log_id = (SELECT id FROM meal_logs WHERE user_id = ? AND id = ?)", userID, id)
	return err
}
