package meals

import (
	"maps"
	"slices"

	"fitplate/internal/training"
)

// Weekly is cooking for the whole week in one go, with a part of it in the freezer.
const Weekly = 7

// Cooking is how often a kitchen cooks lunch and dinner. Breakfast and snacks are always made fresh.
type Cooking struct {
	Every int    // days from one cooking day to the next: 1, 2, 3 or Weekly
	From  string // the first cooking day. The others follow from it
}

// Runs says if a day is on or after the first cooking day, so one pot can feed more than one day.
func (c Cooking) Runs(day string) bool { return c.Every > 1 && c.From != "" && day >= c.From }

// start is the cooking day that a day belongs to.
func (c Cooking) start(day string) string {
	if !c.Runs(day) {
		return day
	}
	return training.AddDays(day, -(training.DaysBetween(c.From, day) % c.Every))
}

// End is the last day before the next cooking day.
func (c Cooking) End(day string) string {
	if !c.Runs(day) {
		return day
	}
	return training.AddDays(c.start(day), c.Every-1)
}

// Next is the next cooking day from a day on. Empty when they cook every day.
func (c Cooking) Next(day string) string {
	switch {
	case c.Every <= 1 || c.From == "":
		return ""
	case day < c.From:
		return c.From
	case c.start(day) == day:
		return day
	}
	return training.AddDays(c.start(day), c.Every)
}

// Fresh says if a meal is still good in the fridge on a day.
func Fresh(m Meal, cooked, day string) bool {
	return cooked == day || training.DaysBetween(cooked, day) < m.Ahead
}

// Lasts says if a meal cooked some days ago is still good: from the fridge, or from the freezer when the week is cooked in one go.
func (c Cooking) Lasts(m Meal, days int) bool {
	return days == 0 || days < c.Every && (days < m.Ahead || c.Every == Weekly && m.Freezes)
}

// pots is how many pots take turns at one meal time, so a week of lunches isn't seven times the same.
func (c Cooking) pots() int {
	if c.Every == Weekly {
		return 2
	}
	return 1
}

// Mains are the meal times that can come out of a pot from another day.
func Mains(eaters []Eater) (list []string) {
	for _, t := range KitchenTimes(eaters) {
		if t.Size == Main {
			list = append(list, t.ID)
		}
	}
	return list
}

// cookOn is the day a planned meal is best cooked: an earlier cooking day still to come that has it, or the day itself.
// Cooked is known for every day before it.
func (c Cooking) cookOn(plan, cooked Days, times []string, today, day string, m Meal) string {
	if !c.Runs(day) {
		return day
	}
	from := c.start(day)
	if c.Every != Weekly { // any day in reach, so a week that was copied still has whole pots
		from = max(c.From, training.AddDays(day, 1-c.Every))
	}
	for d := max(from, today); d < day; d = training.AddDays(d, 1) {
		inPot := c.Every == Weekly && d == from || slices.ContainsFunc(times, func(time string) bool { return plan[d][time] == m.ID && cooked[d][time] == "" })
		if inPot && c.Lasts(m, training.DaysBetween(d, day)) {
			return d
		}
	}
	return day
}

// Link says which planned meals are cooked on an earlier day, and when. What was cooked before today stays as it is while
// the meal does, and so does what somebody ate from a pot of today already: eaten has those meals. Was is the plan before
// the change, and cooked its links.
func (c Cooking) Link(l *Library, eaters []Eater, today string, eaten map[string]bool, plan, was, cooked Days) Days {
	out, times := Days{}, Mains(eaters)
	for _, day := range slices.Sorted(maps.Keys(plan)) {
		out[day] = map[string]string{}
		if day < today {
			maps.Copy(out[day], cooked[day])
			continue
		}
		for _, time := range times {
			m, ok := l.Find(plan[day][time])
			if !ok {
				continue
			}
			old := cooked[day][time]
			switch {
			case old == "" || was[day][time] != m.ID: // new
			case old < today || old == today && eaten[m.ID]:
				out[day][time] = old
				continue
			case c.Every > 1 && day < c.From && slices.ContainsFunc(times, func(x string) bool { return plan[old][x] == m.ID && out[old][x] == "" }):
				out[day][time] = old // from before another rhythm starts
				continue
			}
			if on := c.cookOn(plan, out, times, today, day, m); on != day {
				out[day][time] = on
			}
		}
	}
	return out
}

// Use is one meal that comes out of a pot.
type Use struct {
	Date, Time string
	Scale      float64 // servings, for everyone who eats it
}

// Pot is a meal that is cooked once and eaten more than once, or on a later day.
type Pot struct {
	MealID string
	On     string // the day it is cooked
	Scale  float64
	Uses   []Use // in order
}

// Pots lists everything that is cooked for more than its own meal.
func Pots(l *Library, eaters []Eater, plan, cooked Days) []Pot {
	var list []Pot
	times := Mains(eaters)
	for _, day := range slices.Sorted(maps.Keys(plan)) {
		plates := make([]map[string]Plate, len(eaters))
		for i, e := range eaters {
			plates[i] = e.Day(l, day, plan[day])
		}
		for _, time := range times {
			m, ok := l.Find(plan[day][time])
			if !ok {
				continue
			}
			on := day
			if x := cooked[day][time]; x != "" {
				on = x
			}
			use := Use{Date: day, Time: time}
			for _, p := range plates {
				use.Scale += p[time].Scale
			}
			i := slices.IndexFunc(list, func(p Pot) bool { return p.MealID == m.ID && p.On == on })
			if i < 0 {
				i, list = len(list), append(list, Pot{MealID: m.ID, On: on})
			}
			list[i].Uses, list[i].Scale = append(list[i].Uses, use), list[i].Scale+use.Scale
		}
	}
	return slices.DeleteFunc(list, func(p Pot) bool { return len(p.Uses) == 1 && p.Uses[0].Date == p.On })
}
