package meals

import (
	"cmp"
	"fmt"
	"maps"
	"math"
	"slices"
	"testing"

	"fitplate/internal/training"
)

// How long each meal keeps. A mistake here can make someone ill, so changing it takes two places.
func TestWhatKeeps(t *testing.T) {
	short := []string{"waakye_bowl", "jollof_chicken", "angwamo_sardine"} // rice: until the next day
	fresh := []string{"grilled_tilapia", "egg_tomato_scramble", "egg_kontomire", "kenkey_tuna", "kenkey_anchovies", "koobi_abom", "pork_domedo"}
	for _, m := range BuiltIn().Meals {
		switch {
		case !m.suits(Main) || slices.Contains(fresh, m.ID):
			if m.Ahead != 0 || m.Freezes || m.SideAhead {
				t.Errorf("%s is only good fresh", m.ID)
			}
		case slices.Contains(short, m.ID):
			if m.Ahead != 2 || m.Freezes || !m.SideAhead {
				t.Errorf("%s has rice in it, so it keeps until the next day", m.ID)
			}
		case m.Ahead != 3:
			t.Errorf("%s keeps for %d days", m.ID, m.Ahead)
		}
		if side := BuiltIn().side[m.Side]; m.Ahead > 2 && slices.ContainsFunc(side.Takes, func(a Amount) bool { return a.Food == "rice" }) && m.SideAhead {
			t.Errorf("%s keeps rice for %d days", m.ID, m.Ahead)
		}
	}
}

// weeks plans three weeks one after the other, as a kitchen does.
func weeks(c Cooking, seed, today string, who ...Eater) (plan, cooked Days) {
	plan = Days{}
	for i := range 3 {
		at := training.AddDays(monday, 7*i)
		maps.Copy(plan, Plan(Order{Library: BuiltIn(), Monday: at, Today: today, Now: Days{}, Before: plan, Eaters: who, Leads: who[0].ID, Seed: seed, Turn: i, Cooking: c}))
	}
	return plan, c.Link(BuiltIn(), who, today, nil, plan, nil, nil)
}

func TestCookingAhead(t *testing.T) {
	l := BuiltIn()
	people := map[string][]Eater{
		"balanced":   {eater("a", 2000, FirstTimes())},
		"two":        {eater("a", 1800, FirstTimes()), eater("b", 2600, everyTime, "protein")},
		"lowcarb":    {eater("a", 1700, FirstTimes(), "lowcarb")},
		"keto":       {eater("a", 1600, times("lunch", "dinner"), "keto")},
		"vegetarian": {eater("a", 2000, FirstTimes(), "vegetarian")},
		"allergies":  {{ID: "a", Kcal: 2000, Times: FirstTimes(), Avoid: []string{"fish", "groundnuts", "shellfish"}}},
	}
	for name, who := range people {
		for _, every := range []int{2, 3, Weekly} {
			trips, meals := 0, 0
			for seed := range 12 {
				c := Cooking{Every: every, From: training.AddDays(monday, seed%every)}
				plan, cooked := weeks(c, fmt.Sprint(seed), monday, who...)
				label := fmt.Sprintf("%s every %d, seed %d", name, every, seed)
				for i := range 3 {
					week := Days{}
					for n := range 7 { // as if it was the first one
						week[day(n)] = plan[day(7*i+n)]
					}
					checkWeek(t, label, week, who...)
				}
				days := map[string]bool{}
				for _, day := range slices.Sorted(maps.Keys(plan)) {
					for _, time := range Mains(who) {
						m, _ := l.Find(plan[day][time])
						on := cooked[day][time]
						if on == "" {
							if c.Runs(day) {
								days[day] = true
							}
							continue
						}
						if late := training.DaysBetween(on, day); on >= day || on < c.From || late >= every || late >= m.Ahead && (every != Weekly || !m.Freezes) {
							t.Fatalf("%s: %s on %s was cooked on %s", label, m.ID, day, on)
						}
						if every != Weekly && !slices.Contains(slices.Collect(maps.Values(plan[on])), m.ID) {
							t.Fatalf("%s: %s on %s, but %s has %v", label, m.ID, day, on, plan[on])
						}
						days[on] = true
					}
				}
				trips, meals = trips+len(days), meals+training.DaysBetween(c.From, training.AddDays(monday, 21))
				// The market list has the same food in the end, only on other days.
				eaten, bought := map[string]float64{}, map[string]float64{}
				for i := range 21 {
					day := training.AddDays(monday, i)
					for id, n := range Needs(l, who, plan, nil, day) {
						eaten[id] += n
					}
					for id, n := range Needs(l, who, plan, cooked, day) {
						bought[id] += n
					}
				}
				for id, n := range eaten {
					if math.Abs(n-bought[id]) > 1e-6 {
						t.Fatalf("%s: %v of %s eaten and %v bought", label, n, id, bought[id])
					}
				}
			}
			// Nearly all cooking is on the cooking days.
			if most := float64(meals) / float64(every) * 1.25; float64(trips) > most+12 {
				t.Errorf("%s every %d: %d days in the kitchen, more than %.0f", name, every, trips, most)
			}
			t.Logf("%s every %d: cooked on %d of %d days", name, every, trips, meals)
		}
	}
}

func TestDailyStaysTheSame(t *testing.T) {
	who := eater("a", 2000, FirstTimes())
	before, _ := weeks(Cooking{}, "k", monday, who)
	after, cooked := weeks(Cooking{Every: 1}, "k", monday, who)
	if !maps.EqualFunc(before, after, maps.Equal) || slices.ContainsFunc(slices.Collect(maps.Values(cooked)), func(d map[string]string) bool { return len(d) > 0 }) {
		t.Error("cooking every day should change nothing")
	}
}

// A gap never gets the meal that is there later the same day.
func TestGapsGetAnotherMeal(t *testing.T) {
	who := eater("a", 2000, times("lunch", "dinner"))
	for _, every := range []int{1, 3} {
		for _, m := range BuiltIn().Meals {
			if !m.suits(Main) || m.OnlyChosen {
				continue
			}
			for seed := range 25 {
				now := Days{monday: {"dinner": m.ID}}
				got := Plan(Order{Library: BuiltIn(), Monday: monday, Today: monday, Now: now, Eaters: []Eater{who}, Leads: "a", Seed: fmt.Sprint(seed), Cooking: Cooking{every, monday}})
				if all := got[monday]; all["dinner"] != m.ID || all["lunch"] == m.ID {
					t.Fatalf("every %d days: %v", every, all)
				}
			}
		}
	}
}

func day(n int) string { return training.AddDays(monday, n) }

func TestLinks(t *testing.T) {
	who := []Eater{eater("a", 2000, times("lunch", "dinner")), eater("b", 2000, times("dinner"))}
	dinners := func(ids ...string) Days {
		out := Days{}
		for i, id := range ids {
			out[day(i)] = map[string]string{"lunch": "grilled_tilapia", "dinner": id}
		}
		return out
	}
	soup, stew := "goat_light_soup", "chicken_cabbage_stew"
	check := func(name string, got Days, want ...int) { // for each dinner the day it is cooked
		t.Helper()
		for i, on := range want {
			if is := cmp.Or(got[day(i)]["dinner"], day(i)); is != day(on) {
				t.Errorf("%s: dinner %d is cooked on %s, not day %d", name, i, is, on)
			}
		}
	}
	link := func(c Cooking, today int, plan, was, cooked Days) Days {
		return c.Link(BuiltIn(), who, day(today), nil, plan, was, cooked)
	}
	three := Cooking{3, monday}
	plan := dinners(soup, soup, soup, soup, stew, "jollof_chicken", "jollof_chicken", "jollof_chicken")
	first := link(three, 0, plan, nil, nil)
	check("every three days", first, 0, 0, 0, 3, 4, 5, 5, 7)
	check("the second day", link(three, 1, plan, plan, first), 0, 0, 0, 3)
	check("no plan from yesterday", link(three, 1, plan, nil, nil), 0, 1, 1, 1)

	swapped := dinners(soup, stew, soup)
	check("one of them swapped", link(three, 0, swapped, plan, first), 0, 1, 0)
	check("and the next day", link(three, 1, swapped, plan, first), 0, 1, 0)
	check("the first one swapped", link(three, 0, dinners(stew, soup, soup), plan, first), 0, 1, 1)
	check("every day from now on", link(Cooking{Every: 1}, 1, plan, plan, first), 0, 0, 0, 3)
	check("every day from today", link(Cooking{Every: 1}, 0, plan, plan, first), 0, 1, 2, 3)
	check("another rhythm later", link(Cooking{2, day(2)}, 0, plan, plan, first), 0, 0, 2, 2)

	week := Cooking{Weekly, day(1)}
	got := link(week, 0, dinners(soup, stew, soup, "wagashi_kontomire", "wagashi_kontomire", "jollof_chicken", soup, stew, soup), nil, nil)
	check("a week at once", got, 0, 1, 1, 1, 4, 5, 1, 1, 8)
	pots := Pots(BuiltIn(), who, plan, first)
	if len(pots) != 2 || pots[0].MealID != soup || len(pots[0].Uses) != 3 || pots[0].Scale != 6 || pots[1].MealID != "jollof_chicken" {
		t.Errorf("pots: %+v", pots)
	}
	need := Needs(BuiltIn(), who, plan, first, monday)
	if want := 400.0 * 3; need["goat"] != want {
		t.Errorf("goat for three days: %v, not %v", need["goat"], want)
	}
	if later := Needs(BuiltIn(), who, plan, first, day(1)); later["goat"] != 0 || len(later) == 0 {
		t.Errorf("nothing to buy for the soup on the second day: %v", later)
	}
	if rice := Needs(BuiltIn(), who, plan, first, day(6)); rice["rice"] != 0 {
		t.Errorf("the rice of the jollof is cooked the day before: %v", rice)
	}
}
