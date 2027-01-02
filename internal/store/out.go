package store

import (
	"cmp"
	"context"
	"database/sql"
	"maps"
	"slices"
	"time"

	"fitplate/internal/meals"
	"fitplate/internal/training"
)

// outDays is how far back eating out still matters: to what a bigger shop took for days that are over.
const outDays = 120

// readOut reads when someone eats out, what they logged, and what their weight and answers say about making up for it.
func readOut(ctx context.Context, q querier, p *FoodProfile, today string) error {
	from := training.AddDays(today, -outDays)
	p.Out = meals.Away{Days: map[[2]string]meals.DayOut{}, Had: map[[2]string]meals.Known{}}
	err := each(ctx, q, func(r *sql.Rows) error {
		var u meals.Usual
		err := r.Scan(&u.Weekday, &u.Time, &u.Since)
		p.Out.Usual = append(p.Out.Usual, u)
		return err
	}, "SELECT weekday, time_id, since FROM usual_out WHERE user_id = ? ORDER BY weekday, time_id", p.UserID)
	if err != nil {
		return err
	}
	err = each(ctx, q, func(r *sql.Rows) error {
		var at [2]string
		var d meals.DayOut
		err := r.Scan(&at[0], &at[1], &d.Out, &d.Since)
		p.Out.Days[at] = d
		return err
	}, "SELECT on_date, time_id, out, since FROM days_out WHERE user_id = ? AND on_date >= ?", p.UserID, from)
	if err != nil {
		return err
	}
	err = each(ctx, q, func(r *sql.Rows) error {
		var at [2]string
		var k meals.Known
		var saved int64
		err := r.Scan(&at[0], &at[1], &k.Kcal, &saved)
		k.On = time.UnixMilli(saved).UTC().Format(time.DateOnly)
		p.Out.Had[at] = k
		return err
	}, "SELECT logged_on, time_id, kcal, updated_at FROM meal_logs WHERE user_id = ? AND logged_on >= ? AND time_id IS NOT NULL AND kcal IS NOT NULL", p.UserID, from)
	if err != nil {
		return err
	}
	return each(ctx, q, func(r *sql.Rows) error { return r.Scan(&p.Kg) },
		"SELECT weight_kg FROM weight_logs WHERE user_id = ? ORDER BY logged_date DESC LIMIT 1", p.UserID)
}

// leastInDay is the smallest day that someone's other meals may come to when they eat out. 0 means those stay as they are:
// for anyone without a target or an answer about their health, who wants to gain, or who the app doesn't help to eat less.
func (p FoodProfile) leastInDay(today string) int {
	if p.Kcal == nil || p.Health == nil || *p.Health || p.Goal == meals.Gain {
		return 0
	}
	age, cm := 0, 0.0
	if p.BirthYear != nil {
		year, _ := time.Parse(time.DateOnly, today)
		age = year.Year() - *p.BirthYear
	}
	if p.HeightCm != nil {
		cm = float64(*p.HeightCm)
	}
	if meals.NoLosing(age, p.Kg, cm) != "" {
		return 0
	}
	return meals.Floor(p.Sex == nil || p.Male(), 0) // the higher one when they didn't say
}

// SetUsualOut changes which meals someone eats out every week, from today on. Days that are over stay as they were.
func (t *Table) SetUsualOut(usual []meals.Usual) {
	same := func(u meals.Usual) func(meals.Usual) bool {
		return func(x meals.Usual) bool { return x.Weekday == u.Weekday && x.Time == u.Time }
	}
	before := t.Me.Eater()
	over := func(day, time string) bool { return day < t.Today || len(t.had[[2]string{day, time}]) > 0 }
	for _, old := range t.Me.Out.Usual {
		if slices.ContainsFunc(usual, same(old)) {
			continue
		}
		for day := max(old.Since, training.AddDays(t.Today, -outDays)); day <= t.Today; day = training.AddDays(day, 1) {
			if at := [2]string{day, old.Time}; over(day, old.Time) && before.IsOut(day, old.Time) {
				if _, ok := t.Me.Out.Days[at]; !ok {
					t.Me.Out.Days[at] = meals.DayOut{Out: true, Since: old.Since}
				}
			}
		}
	}
	list := []meals.Usual{}
	for _, u := range usual {
		if u.Since = t.Today; !slices.ContainsFunc(list, same(u)) {
			if i := slices.IndexFunc(t.Me.Out.Usual, same(u)); i >= 0 {
				u.Since = t.Me.Out.Usual[i].Since
			}
			list = append(list, u)
		}
	}
	slices.SortFunc(list, func(a, b meals.Usual) int {
		return cmp.Or(a.Weekday-b.Weekday, cmp.Compare(a.Time, b.Time))
	})
	t.Me.Out.Usual = list
}

// SetOut says for one day which of these meals someone in the kitchen eats out, or has at home after all. A planned meal they
// logged already was at home.
func (t *Table) SetOut(p *FoodProfile, day string, times []string, out bool) {
	for _, time := range times {
		at := [2]string{day, time}
		if out && t.hadPlanned[[3]string{p.UserID, day, time}] || !slices.ContainsFunc(p.Times, func(x meals.Time) bool { return x.ID == time }) || p.Eater().IsOut(day, time) == out {
			continue
		}
		if delete(p.Out.Days, at); p.Eater().IsOut(day, time) != out {
			p.Out.Days[at] = meals.DayOut{Out: out, Since: t.Today}
		}
	}
}

// homeAgain looks at the plan after somebody changed when they eat out. Where they are home again, or nothing suited everyone who
// was, something else may go. What is cooked or logged already stays.
func (t *Table) homeAgain(before []meals.Eater) {
	for day, all := range t.Plan {
		for time, meal := range all {
			if !t.isToCome(day, time) {
				continue
			}
			m, _ := t.Library.Find(meal)
			for i, e := range t.Eaters() {
				was, now := i < len(before) && before[i].Eats(day, time), e.Eats(day, time)
				if was != now && (meal == "" || now && e.Misfit(m).Why != "") {
					delete(all, time)
					t.forget(day, time)
					break
				}
			}
		}
	}
}

// saveOut keeps what someone said about eating out.
func saveOut(ctx context.Context, tx *sql.Tx, p *FoodProfile, today string) error {
	if _, err := tx.ExecContext(ctx, "DELETE FROM usual_out WHERE user_id = ?", p.UserID); err != nil {
		return err
	}
	for _, u := range p.Out.Usual {
		if _, err := tx.ExecContext(ctx, "INSERT INTO usual_out (user_id, weekday, time_id, since) VALUES (?, ?, ?, ?)", p.UserID, u.Weekday, u.Time, u.Since); err != nil {
			return err
		}
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM days_out WHERE user_id = ? AND on_date >= ?", p.UserID, training.AddDays(today, -outDays)); err != nil {
		return err
	}
	for at, d := range p.Out.Days {
		if _, err := tx.ExecContext(ctx, "INSERT INTO days_out (user_id, on_date, time_id, out, since) VALUES (?, ?, ?, ?, ?)", p.UserID, at[0], at[1], d.Out, d.Since); err != nil {
			return err
		}
	}
	return nil
}

// people are the ones in the kitchen whose days out can change.
func (t *Table) people() []*FoodProfile {
	if t.Partner == nil {
		return []*FoodProfile{&t.Me}
	}
	return []*FoodProfile{&t.Me, t.Partner}
}

// copyOut is how someone ate out before a change, to see afterwards if anything is different.
func copyOut(a meals.Away) meals.Away {
	a.Usual, a.Days = slices.Clone(a.Usual), maps.Clone(a.Days)
	return a
}

func sameOut(a, b meals.Away) bool {
	return slices.Equal(a.Usual, b.Usual) && maps.Equal(a.Days, b.Days)
}
