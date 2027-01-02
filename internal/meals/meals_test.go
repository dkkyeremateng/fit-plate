package meals

import (
	"fmt"
	"maps"
	"math"
	"regexp"
	"slices"
	"strings"
	"testing"

	"fitplate/internal/training"
)

const monday = "2026-03-02"

func times(ids ...string) (list []Time) {
	for _, t := range usualTimes {
		if slices.Contains(ids, t.ID) {
			list = append(list, t)
		}
	}
	return list
}

var everyTime = times("breakfast", "snack_am", "lunch", "snack_pm", "dinner", "snack_eve")

func eater(id string, kcal int, t []Time, plans ...string) Eater {
	return Eater{ID: id, Kcal: kcal, Times: t, Plans: plans}
}

// Everything the library names exists, and every meal can be cooked and sized.
func TestLibrary(t *testing.T) {
	l := BuiltIn()
	if len(l.Meals) < 69 || len(l.Foods) < 100 {
		t.Fatalf("%d meals and %d foods", len(l.Meals), len(l.Foods))
	}
	seen := map[string]bool{}
	for _, m := range l.Meals {
		if seen[m.ID] || m.ShortName == "" || len(m.Suits) == 0 || len(m.Steps) == 0 || m.Minutes < 1 || len(m.Ingredients) == 0 {
			t.Errorf("%s is not complete, or is there twice", m.ID)
		}
		seen[m.ID] = true
		for _, size := range m.Suits {
			if _, ok := sizes[size]; !ok {
				t.Errorf("%s suits %q", m.ID, size)
			}
		}
		if _, ok := l.side[m.Side]; m.Side != "" && !ok {
			t.Errorf("%s has the side %q", m.ID, m.Side)
		}
		for _, i := range m.Ingredients {
			if f, ok := l.food[i.Food]; !ok || i.Amount <= 0 {
				t.Errorf("%s has %v of %q", m.ID, i.Amount, i.Food)
			} else if m.Vegetarian && slices.ContainsFunc([]string{"fish", "shellfish", "chicken", "beef", "goat", "pork", "game"}, func(a string) bool {
				return slices.Contains(l.Avoid[slices.IndexFunc(l.Avoid, func(x AvoidFood) bool { return x.ID == a })].Foods, f.ID)
			}) {
				t.Errorf("%s says it is vegetarian and has %s", m.ID, f.Name)
			}
		}
		if base := m.Base(); base.Kcal < 40 || base.Kcal > 1100 {
			t.Errorf("%s has %.0f kcal", m.ID, base.Kcal)
		}
	}
	for _, a := range l.Avoid {
		for _, id := range a.Foods {
			if _, ok := l.food[id]; !ok {
				t.Errorf("avoiding %s names %q", a.ID, id)
			}
		}
	}
	for _, s := range l.Sides {
		for _, i := range s.Takes {
			if _, ok := l.food[i.Food]; !ok {
				t.Errorf("the side %s takes %q", s.ID, i.Food)
			}
		}
	}
	for _, f := range l.Foods {
		if f.Per == nil {
			continue
		}
		// The energy has to agree with what it is made of. Fibre isn't in the figures, so it can be a little more.
		made := 4*f.Per.Protein + 9*f.Per.Fat + 4*f.Per.Carbs
		if f.Per.Kcal < made*0.85-8 || f.Per.Kcal > made*1.35+25 {
			t.Errorf("%s has %.0f kcal, but its protein, fat and carbs make %.0f", f.ID, f.Per.Kcal, made)
		}
	}
}

// The kitchen reminder only knows what to soak from the food, so every recipe that starts with something soaked needs one.
func TestRecipesSayWhatToSoak(t *testing.T) {
	l := BuiltIn()
	soaked := regexp.MustCompile(`(?i)soaked|overnight|soaking water`)
	for _, m := range l.Meals {
		has := false
		foods := slices.Clone(m.Ingredients)
		if side, ok := l.side[m.Side]; ok {
			foods = append(foods, side.Takes...)
		}
		for _, i := range foods {
			has = has || l.food[i.Food].Soak != ""
		}
		if says := soaked.MatchString(strings.Join(m.Steps, " ")); says != has {
			t.Errorf("%s: the recipe says to soak something %v, its foods %v", m.ID, says, has)
		}
	}
}

// The example in plan.md, by hand: a third of the day, less what the plate has without its waakye, in quarter cups.
func TestPlate(t *testing.T) {
	m, _ := BuiltIn().Find("waakye_bowl")
	base := m.Base().Kcal
	for _, kcal := range []int{1500, 1800, 2100, 2800} {
		e := eater("a", kcal, FirstTimes())
		got := e.PlateFor(m, usualTimes[2])
		budget := float64(kcal) * 32 / 89
		cups := got.Amount
		if off := budget - base - cups*250; cups < 2 && cups > 0.25 && (off > 125.0/4+94 || off < -125.0/4-94) {
			t.Errorf("%d kcal: %.2f cups leaves %.0f kcal", kcal, cups, off)
		}
		if got.Kcal%10 != 0 || got.Side != "waakye" {
			t.Errorf("%+v", got)
		}
	}
	if keto := eater("a", 2000, FirstTimes(), "keto").PlateFor(BuiltIn().Meals[0], usualTimes[2]); keto.Side != "avocado" {
		t.Errorf("keto has %q beside it", keto.Side)
	}
}

func TestShares(t *testing.T) {
	e := eater("a", 0, FirstTimes())
	for i, want := range []string{"0.28", "0.36", "0.36"} {
		if got := fmt.Sprintf("%.2f", e.share(e.Times[i])); got != want {
			t.Errorf("%s is %s of the day, not %s", e.Times[i].Name, got, want)
		}
	}
	if got := eater("a", 0, times("lunch")).share(usualTimes[2]); got != 0.5 {
		t.Errorf("one meal a day is %v of it", got)
	}
}

// anyFits says if a meal in the library suits everyone, or whoever leads without a food the others avoid.
func anyFits(s KitchenTime) bool {
	return slices.ContainsFunc(BuiltIn().Meals, func(m Meal) bool {
		return !m.OnlyChosen && (m.suits(s.Size) || s.Size == Breakfast && m.suits(Main)) && s.Who[0].Misfit(m).Why == "" &&
			!slices.ContainsFunc(s.Who, func(e Eater) bool { return len(e.avoided(m, Combine(e.Plans))) > 0 })
	})
}

func checkWeek(t *testing.T, name string, week Days, who ...Eater) {
	t.Helper()
	for _, day := range Week(monday) {
		seen := map[string]bool{}
		for _, s := range KitchenTimes(who) {
			id, there := week[day][s.ID]
			m, ok := BuiltIn().Find(id)
			if there && id == "" && !anyFits(s) {
				continue // the app says so
			}
			if !there || !ok {
				t.Errorf("%s: nothing on %s for %s", name, day, s.ID)
				continue
			}
			if m.OnlyChosen {
				t.Errorf("%s: %s was planned by itself", name, id)
			}
			for _, e := range s.Who {
				if found := e.avoided(m, Combine(e.Plans)); len(found) > 0 {
					t.Errorf("%s: %s on %s has %v, which %s avoids", name, id, day, found, e.ID)
				}
			}
			if seen[id] && len(who) == 1 && len(who[0].Plans) == 0 && len(who[0].Avoid) == 0 {
				t.Errorf("%s: %s twice on %s", name, id, day)
			}
			seen[id] = true
		}
		for _, e := range who {
			plan, plates := Combine(e.Plans), e.Day(BuiltIn(), day, week[day])
			kcal, carbs := 0, 0
			for _, p := range plates {
				kcal, carbs = kcal+p.Kcal, carbs+p.Carbs
			}
			if plan.Carbs > 0 && float64(carbs) > plan.Carbs && len(who) == 1 && len(e.Times) <= 6 {
				t.Errorf("%s: %d g of carbs on %s", name, carbs, day)
			}
			if kcal > int(e.kcal())+350 && e.Kcal >= 1500 && len(e.Times) <= 6 {
				t.Errorf("%s: %d kcal on %s for a target of %d", name, kcal, day, e.Kcal)
			}
		}
	}
}

// Every plan and pair of plans, with 1 to 8 meals a day and low, normal and high targets.
func TestWeeks(t *testing.T) {
	eight := slices.Clone(everyTime)
	eight = append(eight, Time{"x1", "After the gym", Snack, 45}, Time{"x2", "Late", Main, 65})
	days := [][]Time{times("lunch"), times("lunch", "dinner"), FirstTimes(), times("breakfast", "lunch", "snack_pm", "dinner"), everyTime, eight}
	var ways [][]string
	for i, a := range eatingPlans {
		ways = append(ways, []string{a.ID})
		for _, b := range eatingPlans[i+1:] {
			if a.ID != Balanced && !Clash([]string{a.ID, b.ID}) {
				ways = append(ways, []string{a.ID, b.ID})
			}
		}
	}
	for _, plans := range ways {
		if _, by := eater("a", 0, nil, plans...).Fits(BuiltIn()); by[Main] == 0 {
			t.Logf("no main meal fits %v", plans)
			continue
		}
		for _, d := range days {
			for _, kcal := range []int{1200, 2100, 4500} {
				e := eater("a", kcal, d, plans...)
				checkWeek(t, fmt.Sprint(plans, len(d), kcal), Plan(Order{Library: BuiltIn(), Monday: monday, Today: monday, Eaters: []Eater{e}, Leads: "a"}), e)
			}
		}
	}
}

// Whatever anyone avoids never gets into a week, in a kitchen for one or two.
func TestAvoided(t *testing.T) {
	for i, a := range BuiltIn().Avoid {
		b := BuiltIn().Avoid[(i*5+3)%len(BuiltIn().Avoid)]
		one, two := eater("a", 1800, FirstTimes()), eater("b", 2400, everyTime, "vegetarian")
		one.Avoid, two.Avoid = []string{a.ID, b.ID}, []string{b.ID}
		checkWeek(t, a.ID+" and "+b.ID, Plan(Order{Library: BuiltIn(), Monday: monday, Today: monday, Eaters: []Eater{one}, Leads: "a"}), one)
		checkWeek(t, a.ID+" and "+b.ID+" for two", Plan(Order{Library: BuiltIn(), Monday: monday, Today: monday, Eaters: []Eater{one, two}, Leads: "a"}), one, two)
	}
}

// Each pair of single plans in one kitchen gives a week that suits both, or suits whoever leads.
func TestTwoPeople(t *testing.T) {
	for _, a := range eatingPlans {
		for _, b := range eatingPlans {
			x, y := eater("a", 1700, FirstTimes(), a.ID), eater("b", 2500, everyTime, b.ID)
			week := Plan(Order{Library: BuiltIn(), Monday: monday, Today: monday, Eaters: []Eater{x, y}, Leads: "a"})
			checkWeek(t, a.ID+" with "+b.ID, week, x, y)
			for day, all := range week {
				for time, id := range all {
					if m, _ := BuiltIn().Find(id); x.has(time) && x.Misfit(m).Why != "" {
						t.Errorf("%s with %s: %s on %s doesn't suit the first", a.ID, b.ID, id, day)
					}
				}
			}
		}
	}
}

func TestPlanAgain(t *testing.T) {
	e := eater("a", 2000, FirstTimes())
	o := Order{Library: BuiltIn(), Monday: monday, Today: monday, Eaters: []Eater{e}, Leads: "a"}
	first := Plan(o)
	if !maps.EqualFunc(first, Plan(o), maps.Equal) {
		t.Error("the same order gives another week")
	}
	// Nothing changes when all of it is there and fits.
	for _, keep := range []Keep{KeepAll, KeepFitting} {
		o.Now, o.Keep = first, keep
		if !maps.EqualFunc(first, Plan(o), maps.Equal) {
			t.Errorf("keep %d changed a week that fits", keep)
		}
	}
	// A new week on Wednesday leaves Monday and Tuesday alone, and brings other meals after.
	o.Keep, o.Turn, o.Today = KeepNone, 1, training.AddDays(monday, 2)
	again, same := Plan(o), 0
	for i, day := range Week(monday) {
		for time, id := range again[day] {
			if i < 2 && id != first[day][time] {
				t.Errorf("%s changed", day)
			}
			if i >= 2 && id == first[day][time] {
				same++
			}
		}
	}
	if same > 2 {
		t.Errorf("%d of 15 meals stayed the same", same)
	}
	// Next week isn't this week again.
	next := Plan(Order{Library: BuiltIn(), Monday: training.AddDays(monday, 7), Today: monday, Before: first, Eaters: []Eater{e}, Leads: "a", Turn: 1})
	same = 0
	for i, day := range Week(monday) {
		for time, id := range first[day] {
			if next[Week(training.AddDays(monday, 7))[i]][time] == id {
				same++
			}
		}
	}
	if same > 2 {
		t.Errorf("next week has %d meals on the same day again", same)
	}
	// Someone starts to avoid fish: only the meals with fish change.
	o.Turn, o.Today, o.Keep, o.Eaters[0].Avoid = 0, monday, KeepFitting, []string{"fish"}
	for day, all := range Plan(o) {
		for time, id := range all {
			m, _ := BuiltIn().Find(first[day][time])
			if had := len(o.Eaters[0].avoided(m, eatingPlans[0])) > 0; had == (id == first[day][time]) {
				t.Errorf("%s %s: %s became %s", day, time, m.ID, id)
			}
		}
	}
}

func TestPick(t *testing.T) {
	e := eater("a", 2000, FirstTimes())
	week := Plan(Order{Library: BuiltIn(), Monday: monday, Today: monday, Eaters: []Eater{e}, Leads: "a"})
	for roll := range 40 {
		id := Pick(Order{Library: BuiltIn(), Now: week, Eaters: []Eater{e}, Leads: "a"}, week, [][2]string{{monday, "dinner"}}, 0, roll)
		m, ok := BuiltIn().Find(id)
		if !ok || id == week[monday]["dinner"] || !m.suits(Main) || slices.Contains(slices.Collect(maps.Values(week[monday])), id) {
			t.Fatalf("picked %q", id)
		}
	}
}

// Worked out by hand from the formula.
func TestCalories(t *testing.T) {
	for _, x := range []struct {
		b    Body
		want Answer
		ok   bool
	}{
		// 10×70 + 6.25×165 − 5×32 − 161 = 1410.25, ×1.375 = 1939. Less 25% is 485, so 1454.
		{Body{Age: 32, HeightCm: 165, WeightKg: 70, Activity: "light", Goal: Lose}, Answer{1950, 1450, 1200, -0.44}, true},
		// 10×82 + 6.25×178 − 5×35 + 5 = 1762.5, ×1.55 = 2732.
		{Body{Male: true, Age: 35, HeightCm: 178, WeightKg: 82, Activity: "medium", Goal: Hold}, Answer{2750, 2750, 1500, 0.02}, true},
		{Body{Male: true, Age: 35, HeightCm: 178, WeightKg: 82, Activity: "medium", Goal: Gain}, Answer{2750, 3000, 1500, 0.24}, true},
		{Body{Male: true, Age: 35, HeightCm: 178, WeightKg: 82, Activity: "medium", Goal: Lose}, Answer{2750, 2250, 1500, -0.44}, true},
		// A small person can't go under 1,200.
		{Body{Age: 60, HeightCm: 150, WeightKg: 50, Activity: "low", Goal: Lose}, Answer{1150, 1200, 1200, 0.03}, true},
		{Body{Age: 30, HeightCm: 170, WeightKg: 50, Activity: "low", Goal: Lose}, Answer{}, false}, // BMI 17.3
	} {
		if got, why := WorkOut(x.b); got != x.want || (why == "") != x.ok {
			t.Errorf("%+v: got %+v %q, want %+v", x.b, got, why, x.want)
		}
	}
	for _, x := range []struct {
		plan     []string
		activity string
		protein  int
	}{{nil, "medium", 98}, {nil, "light", 84}, {nil, "", 84}, {[]string{"protein"}, "low", 126}} {
		if g := Grams(x.plan, 2000, 70, 170, x.activity); int(math.Round(g.Protein)) != x.protein || int(g.Fat) != 66 || math.Abs(g.Protein*4+g.Carbs*4+g.Fat*9-2000) > 0.01 {
			t.Errorf("%v, %s: %+v", x.plan, x.activity, g)
		}
	}
	// Nobody is helped to lose weight when it is low already, close to that, or from 65.
	for _, x := range []struct {
		age  int
		kg   float64
		want string
	}{{40, 49, LowWeight}, {40, 54, NearLowWeight}, {40, 58, ""}, {65, 90, Over65}, {64, 90, ""}} { // 170 cm: BMI 17.0, 18.7, 20.1, 31.1
		if _, why := WorkOut(Body{Age: x.age, HeightCm: 170, WeightKg: x.kg, Activity: "low", Goal: Lose}); why != x.want {
			t.Errorf("%d, %.0f kg: %q, want %q", x.age, x.kg, why, x.want)
		}
	}
}

// Every row of the check-in table.
func TestCheckIn(t *testing.T) {
	today := "2026-03-31"
	weigh := func(then, now float64) (list []training.DayWeight) {
		for i := range 3 {
			list = append(list, training.DayWeight{Date: training.AddDays(today, -14-i), Kg: then}, training.DayWeight{Date: training.AddDays(today, -i), Kg: now})
		}
		return list
	}
	for _, x := range []struct {
		goal   string
		weekly float64
		change int
	}{
		{Lose, -1.1, 200}, {Lose, -0.9, 100}, {Lose, -0.5, 0}, {Lose, -0.1, -100}, {Lose, 0.3, -100},
		{Hold, -0.3, 100}, {Hold, 0, 0}, {Hold, 0.3, -100},
		{Gain, -0.3, 200}, {Gain, 0, 100}, {Gain, 0.25, 0}, {Gain, 0.5, -100},
	} {
		got := WeeklyCheckIn(Watched{Today: today, Goal: x.goal, Kcal: 2000, Floor: 1200, HeightCm: 170, Weights: weigh(80, 80+2*x.weekly)})
		if got.State != CheckReady || got.To-got.From != x.change {
			t.Errorf("%s at %+.1f kg a week: %+v", x.goal, x.weekly, got)
		}
	}
	check := func(change func(*Watched)) CheckIn {
		w := Watched{Today: today, Goal: Lose, Kcal: 2000, Floor: 1200, HeightCm: 170, Age: 40, Need: 2400, Weights: weigh(80, 80)}
		change(&w)
		return WeeklyCheckIn(w)
	}
	for name, x := range map[string]struct {
		change func(*Watched)
		want   string
		to     int
		why    string
		see    string
	}{
		"kept too long":               {func(*Watched) {}, CheckReady, 1900, "", ""},
		"no target":                   {func(w *Watched) { w.Kcal = 0 }, CheckNone, 0, "", ""},
		"too few weights":             {func(w *Watched) { w.Weights = w.Weights[:4] }, CheckData, 2000, "", ""},
		"low weight":                  {func(w *Watched) { w.Weights = weigh(52, 51) }, CheckLow, 2000, LowWeight, ""},
		"near low weight":             {func(w *Watched) { w.Weights = weigh(57, 56) }, CheckLow, 2000, NearLowWeight, ""},
		"65":                          {func(w *Watched) { w.Age = 65 }, CheckLow, 2000, Over65, ""},
		"just changed":                {func(w *Watched) { w.Last = &Past{On: "2026-03-18", From: 2100, To: 2000} }, CheckWaiting, 2000, "", ""},
		"kept, a week ago":            {func(w *Watched) { w.Last = &Past{On: "2026-03-24", From: 2000, To: 2000} }, CheckReady, 1900, "", ""},
		"first, a week ago":           {func(w *Watched) { w.Last = &Past{On: "2026-03-24", From: 2000, To: 2000, First: true} }, CheckWaiting, 2000, "", ""},
		"new on keto":                 {func(w *Watched) { w.CarbsSince = "2026-03-04" }, CheckWaiting, 2000, "", ""},
		"used to keto":                {func(w *Watched) { w.CarbsSince = "2026-03-03" }, CheckReady, 1900, "", ""},
		"at the floor":                {func(w *Watched) { w.Kcal, w.Need = 1250, 1500 }, CheckReady, 1200, "", ""},
		"far under the need already":  {func(w *Watched) { w.Need = 2750 }, CheckReady, 2000, "", ""},
		"nearly":                      {func(w *Watched) { w.Need = 2700 }, CheckReady, 1950, "", ""},
		"no cut at 65 to stay steady": {func(w *Watched) { w.Goal, w.Age, w.Weights = Hold, 70, weigh(80, 81) }, CheckReady, 2000, "", ""},
		"fast twice": {func(w *Watched) {
			w.Weights, w.Last = weigh(80, 77.5), &Past{On: "2026-03-10", From: 1900, To: 2000, Rate: -1.2}
		}, CheckReady, 2200, "", FastLoss},
		"fast once":          {func(w *Watched) { w.Weights = weigh(80, 77.5) }, CheckReady, 2200, "", ""},
		"lighter unplanned":  {func(w *Watched) { w.Goal, w.Weights = Hold, append(weigh(76, 76), old(80)...) }, CheckReady, 2000, "", UnplannedLoss},
		"a little lighter":   {func(w *Watched) { w.Goal, w.Weights = Hold, append(weigh(77, 77), old(80)...) }, CheckReady, 2000, "", ""},
		"lighter on purpose": {func(w *Watched) { w.Weights = append(weigh(76, 75), old(80)...) }, CheckReady, 2000, "", ""},
	} {
		if got := check(x.change); got.State != x.want || got.To != x.to || got.Why != x.why || got.See != x.see {
			t.Errorf("%s: %+v", name, got)
		}
	}
}

// Three weights from four months ago.
func old(kg float64) []training.DayWeight {
	return []training.DayWeight{{Date: "2025-12-01", Kg: kg}, {Date: "2025-12-02", Kg: kg}, {Date: "2025-12-03", Kg: kg}}
}

// Cooking once for two meals is fine. The same dish three times in a week is not, when there is enough to choose from.
func TestVariety(t *testing.T) {
	for _, plan := range []string{"", "protein", "lowcarb", "vegetarian"} {
		var plans []string
		if plan != "" {
			plans = []string{plan}
		}
		var before Days
		different := 0
		for turn := range 30 {
			who := eater("a", 1450+turn%4*300, times("breakfast", "lunch", "dinner"), plans...)
			week := Plan(Order{Library: BuiltIn(), Monday: monday, Today: monday, Before: before, Eaters: []Eater{who}, Leads: "a", Keep: KeepNone, Turn: turn, Seed: "x"})
			uses := map[string]int{}
			for _, day := range week {
				uses[day["lunch"]]++
				uses[day["dinner"]]++
			}
			for id, n := range uses {
				if n > 2 {
					t.Errorf("%q, turn %d: %s is there %d times in a week", plan, turn, id, n)
				}
			}
			different += len(uses)
		}
		if different < 30*7 {
			t.Errorf("%q has only %.1f different meals in 14", plan, float64(different)/30)
		}
	}
}

// Who wants fewer different foods buys far fewer in a month, and still doesn't eat the same few meals.
func TestFewerFoods(t *testing.T) {
	month := func(seed string, fewer bool) (foods, different int) {
		l, all, buys, uses := BuiltIn(), Days{}, map[string]bool{}, map[string]int{}
		for w := range 4 {
			start := training.AddDays(monday, 7*w)
			o := Order{Library: l, Monday: start, Today: monday, Before: Days{}, Eaters: []Eater{eater("a", 1500, times("breakfast", "lunch", "dinner"))}, Leads: "a", Turn: w, Seed: seed, Fewer: fewer, Rest: all}
			for _, day := range Week(training.AddDays(start, -7)) {
				o.Before[day] = all[day]
			}
			week := map[string]int{}
			for day, planned := range Plan(o) {
				all[day] = planned
				for _, id := range planned {
					if week[id]++; week[id] > 2 {
						t.Errorf("%s: %s is there %d times in a week", seed, id, week[id])
					}
					m, _ := l.Find(id)
					for _, f := range m.allFoods(Combine(nil).sideFor(m)) {
						buys[f] = true
					}
					uses[id]++
				}
			}
		}
		return len(buys), len(uses)
	}
	var usual, less int
	for _, seed := range []string{"a", "b", "c", "d", "e", "f"} {
		before, _ := month(seed, false)
		after, different := month(seed, true)
		if usual, less = usual+before, less+after; after >= before || different < 20 {
			t.Errorf("%s: %d foods instead of %d, in %d different meals", seed, after, before, different)
		}
	}
	if float64(less) > 0.8*float64(usual) {
		t.Errorf("%d foods instead of %d", less, usual)
	}
}

// A meal someone wants more often is there in most weeks, but still not every day. One they left out never comes.
func TestTastes(t *testing.T) {
	for _, every := range []int{1, 3} {
		who := eater("a", 1900, FirstTimes())
		count := func() map[string]int {
			var before Days
			weeks := map[string]int{}
			for turn := range 30 {
				day := training.AddDays(monday, turn*7)
				o := Order{Library: BuiltIn(), Monday: day, Today: day, Before: before, Eaters: []Eater{who}, Leads: "a", Turn: turn, Seed: "x"}
				if every > 1 {
					o.Cooking = Cooking{Every: every, From: monday}
				}
				before = Plan(o)
				here := map[string]int{}
				for _, all := range before {
					for _, id := range all {
						here[id]++
					}
				}
				for id, n := range here {
					weeks[id]++
					if every == 1 && who.Taste[id] == More && n > 3 {
						t.Errorf("%s is there %d times in a week", id, n)
					}
				}
			}
			return weeks
		}
		usual := count()
		for _, id := range []string{"waakye_bowl", "kontomire_agushi", "goat_light_soup", "jollof_chicken", "hausa_koko_egg"} {
			if _, ok := BuiltIn().Find(id); !ok {
				t.Fatalf("no %s", id)
			}
			who.Taste = map[string]string{id: More}
			more := count()[id]
			who.Taste = map[string]string{id: Never}
			never := count()[id]
			t.Logf("every %d, %s: usually in %d of 30 weeks, more: %d, never: %d", every, id, usual[id], more, never)
			if more < usual[id]+8 && more < 25 || never != 0 {
				t.Errorf("every %d, %s: usually in %d of 30 weeks, more: %d, never: %d", every, id, usual[id], more, never)
			}
		}
		who.Taste = nil
	}
}

// An egg on the side is easy to leave out of the steps.
func TestBoiledEggsAreBoiled(t *testing.T) {
	boiled, boils := regexp.MustCompile(`(?i)boiled eggs?\b`), regexp.MustCompile(`(?i)boil (the garden eggs and )?the eggs`)
	for _, m := range BuiltIn().Meals {
		if steps := strings.Join(m.Steps, " "); boiled.MatchString(m.Protein+" "+m.Name+" "+steps) && !boils.MatchString(steps) {
			t.Errorf("%s: it has a boiled egg, and no step boils it", m.ID)
		}
	}
}

// A pot can be lunch for one of them and dinner for the other. Another meal for it has to suit both.
func TestPickForWholePot(t *testing.T) {
	a, b := eater("a", 2000, FirstTimes()[1:2]), eater("b", 2000, FirstTimes()[2:3])
	b.Avoid = []string{"fish", "eggs"}
	o := Order{Library: BuiltIn(), Monday: monday, Today: monday, Eaters: []Eater{a, b}, Leads: "a"}
	week := Plan(o)
	o.Now = week
	for roll := range 60 {
		m, _ := BuiltIn().Find(Pick(o, week, [][2]string{{monday, a.Times[0].ID}, {monday, b.Times[0].ID}}, 0, roll))
		if why := b.Misfit(m); why.Why != "" {
			t.Fatalf("%s: %v", m.ID, why)
		}
	}
}
