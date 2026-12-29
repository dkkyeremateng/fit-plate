package training

import "testing"

// weeksOf gives days that meet the goals in each of the weeks that start on these Mondays.
func weeksOf(workouts int, mondays ...string) (lifts, walks []string) {
	for _, m := range mondays {
		for i := range workouts {
			lifts = append(lifts, AddDays(m, i*2))
		}
		for i := range WalksAWeek {
			walks = append(walks, AddDays(m, i))
		}
	}
	return lifts, walks
}

func TestSharedStreak(t *testing.T) {
	three := func(string) int { return 3 }
	person := func(today string, mondays ...string) StreakSide {
		lifts, walks := weeksOf(3, mondays...)
		return StreakSide{today, lifts, walks, three}
	}
	const w1, w2, w3, w4 = "2026-03-02", "2026-03-09", "2026-03-16", "2026-03-23"
	for _, c := range []struct {
		name        string
		a, b        StreakSide
		first       string
		weeks, best int
	}{
		{"nothing yet", person("2026-03-04"), person("2026-03-04"), w1, 0, 0},
		{"this week done by both", person("2026-03-08", w1), person("2026-03-08", w1), w1, 1, 1},
		{"this week done by one", person("2026-03-08", w1), person("2026-03-08"), w1, 0, 0},
		{"this week under way keeps the streak", person("2026-03-17", w1, w2), person("2026-03-17", w1, w2), w1, 2, 2},
		{"a missed week ends it", person("2026-03-25", w1, w2, w4), person("2026-03-25", w1, w2, w3, w4), w1, 1, 2},
		{"last week missed", person("2026-03-17", w1), person("2026-03-17", w1, w2), w1, 0, 1},
		{"weeks before the link don't count", person("2026-03-17", w1, w2), person("2026-03-17", w1, w2), w2, 1, 1},
		{"linked in the middle of this week", person("2026-03-04", w1), person("2026-03-04", w1), w2, 0, 0},
		{"still Sunday for one of them", person("2026-03-16", w1), person("2026-03-15", w1), w1, 1, 1},
	} {
		if weeks, best := SharedStreak(c.a, c.b, c.first); weeks != c.weeks || best != c.best {
			t.Errorf("%s: %d weeks and best %d, want %d and %d", c.name, weeks, best, c.weeks, c.best)
		}
	}
	// A week keeps the goal it had: three workouts are enough before a plan for four starts.
	a := person("2026-03-17", w1, w2)
	a.Goal = func(monday string) int {
		if monday >= w2 {
			return 4
		}
		return 3
	}
	if weeks, best := SharedStreak(a, person("2026-03-17", w1, w2), w1); weeks != 0 || best != 1 {
		t.Errorf("after a bigger goal: %d weeks and best %d", weeks, best)
	}
	if lifts, walks := a.ToGo(); lifts != 4 || walks != 4 {
		t.Errorf("to go this week: %d workouts and %d walks", lifts, walks)
	}
}

func TestWeeks(t *testing.T) {
	for day, monday := range map[string]string{"2026-03-02": "2026-03-02", "2026-03-08": "2026-03-02", "2026-03-09": "2026-03-09", "2027-01-01": "2026-12-28"} {
		if got := Monday(day); got != monday {
			t.Errorf("Monday(%s) = %s, want %s", day, got, monday)
		}
	}
	for day, first := range map[string]string{"2026-03-02": "2026-03-02", "2026-03-03": "2026-03-09", "2026-03-08": "2026-03-09"} {
		if got := FirstFullWeek(day); got != first {
			t.Errorf("FirstFullWeek(%s) = %s, want %s", day, got, first)
		}
	}
}
