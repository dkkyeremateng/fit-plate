package training

import (
	"math"
	"time"
)

// WalksAWeek is how many days of walking a week is aimed for. The number of workouts comes from the plan.
const WalksAWeek = 4

const enoughWeights = 3 // in a week, before a change from one week to the next means anything

// DayWeight is someone's weight on one day, with the average of the seven days up to it.
type DayWeight struct {
	Date        string
	Kg, Average float64
}

// AddDays moves a day (YYYY-MM-DD) forward or back.
func AddDays(day string, n int) string {
	t, _ := time.Parse(time.DateOnly, day) // days are checked when they come in
	return t.AddDate(0, 0, n).Format(time.DateOnly)
}

// DaysBetween counts the days from one day to a later one.
func DaysBetween(from, to string) int {
	a, _ := time.Parse(time.DateOnly, from) // days are checked when they come in
	b, _ := time.Parse(time.DateOnly, to)
	return int(b.Sub(a).Hours() / 24)
}

// Monday is the first day of the week a day is in.
func Monday(day string) string {
	t, _ := time.Parse(time.DateOnly, day)
	return t.AddDate(0, 0, -(int(t.Weekday())+6)%7).Format(time.DateOnly)
}

// weekUpTo averages the weights in the seven days that end on day.
func weekUpTo(list []DayWeight, day string) (average float64, n int) {
	from := AddDays(day, -6)
	for _, w := range list {
		if w.Date >= from && w.Date <= day {
			average += w.Kg
			n++
		}
	}
	return average / float64(max(n, 1)), n
}

// WeightTrend fills in the averages. It gives the average of the last seven days, when there is a weight in them,
// and the change from the week before, when both weeks have enough weights.
func WeightTrend(list []DayWeight, today string) (average, change *float64) {
	for i := range list {
		near, _ := weekUpTo(list[max(0, i-6):i+1], list[i].Date)
		list[i].Average = math.Round(near*100) / 100
	}
	now, n := weekUpTo(list, today)
	if n == 0 {
		return nil, nil
	}
	before, m := weekUpTo(list, AddDays(today, -7))
	if n >= enoughWeights && m >= enoughWeights {
		by := math.Round((now-before)*10) / 10
		change = &by
	}
	now = math.Round(now*100) / 100
	return &now, change
}

// StrengthPoint is how strong someone was in one exercise on one day.
type StrengthPoint struct {
	Date  string
	Value float64 // estimated kg for one rep, or the most reps or seconds without weights
}

// Strengths gives each exercise's best on every day it was done from a date on, oldest first.
func Strengths(history []Workout, from string) map[string][]StrengthPoint {
	out := map[string][]StrengthPoint{}
	for _, w := range history {
		if w.Date < from {
			continue
		}
		for id, lift := range w.Lifts {
			e, ok := ExerciseByID(id)
			if !ok || len(lift.Sets) == 0 {
				continue
			}
			value, days := math.Round(strength(e, strongest(e, lift))*10)/10, out[id]
			if last := len(days) - 1; last >= 0 && days[last].Date == w.Date {
				days[last].Value = max(days[last].Value, value)
				continue
			}
			out[id] = append(days, StrengthPoint{w.Date, value})
		}
	}
	return out
}

// StreakSide is one of two people in a shared streak. Days are in their own time zone.
type StreakSide struct {
	Today    string
	Workouts []string // days with a finished workout
	Walks    []string
	Goal     func(monday string) int // workouts planned for that week
}

func (p StreakSide) left(monday string) (workouts, walks int) {
	next := AddDays(monday, 7)
	count := func(days []string) (n int) {
		for _, d := range days {
			if d >= monday && d < next {
				n++
			}
		}
		return n
	}
	return max(0, p.Goal(monday)-count(p.Workouts)), max(0, WalksAWeek-count(p.Walks))
}

// ToGo is what someone still has to do this week.
func (p StreakSide) ToGo() (workouts, walks int) { return p.left(Monday(p.Today)) }

// SharedStreak counts the weeks in a row in which two people both met their goals, from the first full week on.
// The week under way counts once both are done, and doesn't end a streak before that.
func SharedStreak(a, b StreakSide, first string) (weeks, best int) {
	now := min(Monday(a.Today), Monday(b.Today)) // still under way for whoever is behind
	for monday := first; monday <= now; monday = AddDays(monday, 7) {
		w1, k1 := a.left(monday)
		w2, k2 := b.left(monday)
		switch {
		case w1+k1+w2+k2 == 0:
			weeks++
		case monday < now:
			weeks = 0
		}
		best = max(best, weeks)
	}
	return weeks, best
}

// FirstFullWeek is the first Monday on or after a day.
func FirstFullWeek(day string) string {
	if monday := Monday(day); monday != day {
		return AddDays(monday, 7)
	}
	return day
}
