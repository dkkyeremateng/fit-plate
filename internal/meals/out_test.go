package meals

import (
	"fmt"
	"slices"
	"testing"

	"fitplate/internal/training"
)

func weekOf(e Eater, seed string) Days {
	plan := Days{}
	for n := range 3 {
		for day, all := range Plan(Order{Library: BuiltIn(), Monday: training.AddDays("2026-06-01", 7*n), Today: "2026-06-01", Now: Days{}, Before: plan, Eaters: []Eater{e}, Leads: e.ID, Seed: seed}) {
			plan[day] = all
		}
	}
	return plan
}

func sum(plates map[string]Plate) (kcal, protein int) {
	for _, p := range plates {
		kcal, protein = kcal+p.Kcal, protein+p.Protein
	}
	return kcal, protein
}

// A meal out makes the other meals smaller, but never by more than a tenth of the day, and never below the least.
func TestMealsOut(t *testing.T) {
	every := func(list ...any) (out []Usual) {
		for i := 0; i < len(list); i += 2 {
			out = append(out, Usual{list[i].(int), list[i+1].(string), "2026-01-01"})
		}
		return out
	}
	for _, c := range []struct {
		kcal, least int
		plans       []string
		usual       []Usual
		made        float64 // the least part of the extra that the week makes up
	}{
		{1400, 1200, nil, every(6, "dinner"), 0.6},
		{1400, 1200, nil, every(7, "dinner"), 0.5},
		{2000, 1500, nil, every(6, "dinner"), 0.6},
		{2000, 1500, nil, every(6, "dinner", 7, "lunch"), 0.5},
		{2000, 1500, nil, every(7, "breakfast", 7, "lunch", 7, "dinner"), 0.4},
		{1250, 1200, nil, every(6, "dinner"), 0.05},
		{2000, 0, nil, every(6, "dinner"), 0},
		{2600, 1500, []string{"protein"}, every(6, "dinner"), 0},
		{1900, 1500, []string{"keto"}, every(6, "dinner"), 0},
	} {
		name := fmt.Sprint(c.kcal, c.plans, c.usual)
		var over, less float64
		for seed := range 4 {
			e := Eater{ID: "a", Kcal: c.kcal, Plans: c.plans, Times: FirstTimes(), Away: Away{Usual: c.usual, Least: c.least}}
			still, plan := e, weekOf(e, fmt.Sprint(seed))
			still.Away.Least = 0
			for i := 7; i < 14; i++ {
				day := training.AddDays("2026-06-01", i)
				now, protein := sum(e.Day(BuiltIn(), day, plan[day]))
				was, before := sum(still.Day(BuiltIn(), day, plan[day]))
				less += float64(was - now)
				home := 1 - e.outShare(day)
				if gone := float64(was - now); gone > 0 && (gone > float64(c.kcal)*lessAtMost*home+120 || float64(now) < float64(c.least)*home-1) {
					t.Errorf("%s: %s went from %d to %d", name, day, was, now)
				}
				if protein < before-20 {
					t.Errorf("%s: %s lost %d g of protein", name, day, before-protein)
				}
				for _, x := range e.Times {
					_, there := plan[day][x.ID]
					if out := e.IsOut(day, x.ID); out == there {
						t.Errorf("%s: %s %s is out %v and planned %v", name, day, x.ID, out, there)
					} else if out {
						kcal, known := e.OutKcal(day, x)
						if known {
							t.Errorf("%s: nobody logged %s", name, day)
						}
						over += float64(kcal) - e.kcal()*e.share(x)
					}
				}
			}
		}
		if less < over*c.made || less > over*1.1 || c.least == 0 && less != 0 {
			t.Errorf("%s: %.0f more, and %.0f less for it", name, over, less)
		}
	}
}

func TestWhenItIsKnown(t *testing.T) {
	sat, at := "2026-06-06", [2]string{"2026-06-06", "dinner"}
	e := Eater{ID: "a", Kcal: 2000, Times: FirstTimes(), Away: Away{Least: 1500, Days: map[[2]string]DayOut{at: {true, "2026-06-04"}}, Had: map[[2]string]Known{}}}
	all := func() (list []int) {
		for n := range 14 {
			list = append(list, int(e.less(training.AddDays("2026-06-01", n))+0.5))
		}
		return list
	}
	total := func(list []int) (n int) {
		for _, x := range list {
			n += x
		}
		return n
	}
	first := all()
	if !slices.Equal(first[:3], []int{0, 0, 0}) || first[3] == 0 || first[8] == 0 || first[9] != 0 {
		t.Errorf("from the day they said so to three days after: %v", first)
	}
	if n, over := total(first), 1400-2000*0.3596; float64(n) < over-10 || float64(n) > over+10 {
		t.Errorf("the whole %.0f gets made up: %v", over, first)
	}
	// A lighter one than they thought: what is over already stays, and the days after need less.
	e.Away.Had[at] = Known{900, sat}
	lighter := all()
	if !slices.Equal(lighter[:6], first[:6]) || total(lighter[6:]) >= total(first[6:]) {
		t.Errorf("after a lighter meal: %v, was %v", lighter, first)
	}
	e.Away.Had[at] = Known{2600, sat}
	if big := all(); !slices.Equal(big[:6], first[:6]) || total(big[6:]) <= total(first[6:]) || slices.Max(big) > 200 {
		t.Errorf("after a big one: %v, was %v", big, first)
	}
	e.Away.Had[at] = Known{0, sat}
	if none := total(all()[6:]); none != 0 {
		t.Errorf("a skipped one needs nothing more, not %d", none)
	}
	e.Away.Days = map[[2]string]DayOut{at: {false, sat}}
	e.Away.Usual = []Usual{{6, "dinner", "2026-06-01"}}
	if e.IsOut(sat, "dinner") || !e.IsOut("2026-06-13", "dinner") || e.IsOut("2026-05-30", "dinner") || e.IsOut("2026-06-13", "lunch") {
		t.Error("one day at home after all, and nothing before they said so")
	}
}

// Who is home decides what may be planned, and who gets a plate.
func TestOneOfTwoIsOut(t *testing.T) {
	meat := Eater{ID: "a", Times: FirstTimes()}
	veg := Eater{ID: "b", Plans: []string{"vegetarian"}, Times: FirstTimes(), Away: Away{Usual: []Usual{{2, "dinner", "2026-01-01"}, {3, "lunch", "2026-01-01"}, {3, "dinner", "2026-01-01"}}}}
	both := []Eater{meat, veg}
	found := false
	for seed := range 8 {
		plan := Plan(Order{Library: BuiltIn(), Monday: "2026-06-01", Today: "2026-06-01", Now: Days{}, Eaters: both, Leads: "b", Seed: fmt.Sprint(seed)})
		for day, all := range plan {
			for time, id := range all {
				m, _ := BuiltIn().Find(id)
				if veg.Eats(day, time) && !m.Vegetarian {
					t.Errorf("%s %s: %s isn't for both", day, time, id)
				}
				found = found || !veg.Eats(day, time) && !m.Vegetarian
			}
		}
		if _, ok := veg.Day(BuiltIn(), "2026-06-02", plan["2026-06-02"])["dinner"]; ok {
			t.Error("a plate for who is out")
		}
		if Needs(BuiltIn(), []Eater{veg}, Days{"2026-06-03": {"dinner": "red_red"}}, Days{}, "2026-06-03")["beans"] != 0 {
			t.Error("food for who is out")
		}
	}
	if !found {
		t.Error("on his own he can have meat")
	}
}
