package store

import (
	"context"
	"slices"
	"strings"

	"fitplate/internal/meals"
	"fitplate/internal/training"
)

// Tonight is what the cooking of the next day needs done the evening before, by name.
type Tonight struct {
	Thaw []string // from the freezer to the fridge: cooked meals, and raw fish and meat
	Soak []string
	Cook []string // what gets cooked, when that isn't every day
}

// Nothing says if there is nothing to do.
func (n Tonight) Nothing() bool { return len(n.Thaw)+len(n.Soak)+len(n.Cook) == 0 }

// Tonight looks at what someone's kitchen has planned for the day after today.
func (s *Store) Tonight(ctx context.Context, userID, today string) (n Tonight, err error) {
	t, err := s.Table(ctx, userID, today)
	if err != nil {
		return n, err
	}
	m, err := readMarket(ctx, s.db, t)
	if err != nil {
		return n, err
	}
	day := training.AddDays(today, 1)
	add := func(list *[]string, name string) {
		if name != "" && !slices.Contains(*list, name) {
			*list = append(*list, name)
		}
	}
	for _, time := range meals.Mains(t.Eaters()) {
		meal, ok := t.Library.Find(t.Plan[day][time])
		if on := t.Cooked[day][time]; ok && on != "" && on < day && !meals.Fresh(meal, on, day) {
			add(&n.Thaw, meal.ShortName)
		}
	}
	thaw, soak := m.Before(day)
	for _, f := range thaw {
		name, _, _ := strings.Cut(f.Name, " (") // without how it is weighed
		add(&n.Thaw, name)
	}
	for _, f := range soak {
		add(&n.Soak, f.Soak)
	}
	if t.Cooking.Every > 1 {
		for _, pot := range meals.Pots(t.Library, t.Eaters(), t.Plan, t.Cooked) {
			if meal, ok := t.Library.Find(pot.MealID); ok && pot.On == day {
				add(&n.Cook, meal.ShortName)
			}
		}
	}
	return n, nil
}
