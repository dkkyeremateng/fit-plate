package meals

import (
	"math"

	"fitplate/internal/training"
)

// outKcal is what a main meal eaten out counts as until someone logs what they had. Twenty popular restaurant meals weighed
// and measured in Accra held 1,412 kcal on average, without drinks (Roberts and others, BMJ 2018;363:k4864). Nobody seems to
// have measured breakfasts or snacks there, so those go by their size next to a main meal.
const outKcal = 1400

// lessAtMost is the most of a day's calories that its other meals give up for a meal out.
const lessAtMost = 0.1

// Usual is a meal someone eats out every week, from a day on.
type Usual struct {
	Weekday int // 1 is Monday
	Time    string
	Since   string
}

// DayOut is what someone said about one meal of one day. It counts before what is usual.
type DayOut struct {
	Out   bool
	Since string // the day they said so
}

// Known is what a logged meal had, and the day that was logged.
type Known struct {
	Kcal int
	On   string
}

// Away is when someone eats out.
type Away struct {
	Usual []Usual
	Days  map[[2]string]DayOut // by day and meal time
	Had   map[[2]string]Known  // the same
	Least int                  // no day is made smaller than this for a meal out. 0: their other meals stay as they are
}

// outSince says if someone eats out then, and from which day that was known.
func (e Eater) outSince(day, time string) (since string, out bool) {
	if !e.has(time) {
		return "", false
	}
	if d, ok := e.Away.Days[[2]string{day, time}]; ok {
		return d.Since, d.Out
	}
	for _, u := range e.Away.Usual {
		if u.Time == time && day >= u.Since && u.Weekday == training.DaysBetween(training.Monday(day), day)+1 {
			return u.Since, true
		}
	}
	return "", false
}

// IsOut says if someone has a meal somewhere else.
func (e Eater) IsOut(day, time string) bool {
	_, out := e.outSince(day, time)
	return out
}

// Eats says if someone has the planned meal.
func (e Eater) Eats(day, time string) bool { return e.has(time) && !e.IsOut(day, time) }

// usualOut is what a meal out counts as while nobody knows better: never less than the meal it takes the place of.
func (e Eater) usualOut(t Time) float64 {
	return math.Round(max(outKcal*sizes[t.Size].part/sizes[Main].part, e.kcal()*e.share(t))/50) * 50
}

// OutKcal is what a meal out counts as. Known says if that is from their log.
func (e Eater) OutKcal(day string, t Time) (kcal int, known bool) {
	if k, ok := e.Away.Had[[2]string{day, t.ID}]; ok {
		return k.Kcal, true
	}
	return int(e.usualOut(t)), false
}

// outShare is the part of a day that is eaten out.
func (e Eater) outShare(day string) (out float64) {
	var all float64
	for _, t := range e.Times {
		all += e.share(t)
		if e.IsOut(day, t.ID) {
			out += e.share(t)
		}
	}
	if all == 0 {
		return 0
	}
	return out / all
}

// room is the most that the meals at home on a day can give up.
func (e Eater) room(day string) float64 {
	if e.Kcal == 0 || e.Away.Least == 0 {
		return 0
	}
	return max(0, min(e.kcal()*lessAtMost, e.kcal()-float64(e.Away.Least))) * (1 - e.outShare(day))
}

// less is how much smaller the meals at home on a day are because of meals out. What a meal out has more than its share of the
// day is spread over the week it is in, and at least the three days after it, from the day it was known. What is logged
// counts from the day after that. It never adds up to more than there is room for, and what doesn't fit isn't made up.
func (e Eater) less(day string) float64 {
	most := e.room(day)
	if most == 0 || len(e.Away.Usual)+len(e.Away.Days) == 0 {
		return 0
	}
	var sum float64
	for n := -6; n <= 6; n++ {
		date := training.AddDays(day, n)
		monday := training.Monday(date)
		last := max(training.AddDays(monday, 6), training.AddDays(date, 3))
		if day < monday || day > last {
			continue
		}
		for _, t := range e.Times {
			since, out := e.outSince(date, t.ID)
			if !out || day < since {
				continue
			}
			sum += e.part(day, max(since, monday), last, date, t)
		}
	}
	return min(most, sum)
}

// part is what one day gives up for one meal out, when that is spread from one day to another.
func (e Eater) part(day, from, last, date string, t Time) float64 {
	fair := e.kcal() * e.share(t)
	// What a day gives up of an amount that is spread from a day on.
	spread := func(day, from string, over float64) float64 {
		var all float64
		for d := from; d <= last; d = training.AddDays(d, 1) {
			all += e.room(d)
		}
		if all == 0 || over <= 0 {
			return 0
		}
		return e.room(day) * min(1, over/all)
	}
	over := e.usualOut(t) - fair
	had, ok := e.Away.Had[[2]string{date, t.ID}]
	known := max(date, had.On)
	if !ok || day <= known {
		return spread(day, from, over)
	}
	left := float64(had.Kcal) - fair
	for d := from; d <= known && d <= last; d = training.AddDays(d, 1) {
		left -= spread(d, from, over)
	}
	return spread(day, max(from, training.AddDays(known, 1)), left)
}

// KitchenTimesOn is KitchenTimes for one day, without who eats out. A meal time nobody is home for isn't in it.
func KitchenTimesOn(eaters []Eater, day string) []KitchenTime {
	var list []KitchenTime
	for _, t := range KitchenTimes(eaters) {
		var who []Eater
		for _, e := range t.Who {
			if !e.IsOut(day, t.ID) {
				who = append(who, e)
			}
		}
		if len(who) > 0 {
			list = append(list, KitchenTime{t.Time, who})
		}
	}
	return list
}
