package market

import (
	"encoding/json"
	"fmt"
	"maps"
	"slices"
	"strings"
	"testing"

	"fitplate/internal/meals"
	"fitplate/internal/training"
)

/*
One person who has the biggest portion of every side, with lunch and dinner. A serving is half of each recipe:

	red_red               ½ cup beans, 2 tomatoes, ½ onion, ½ pepper, ½ ginger, ½ cucumber, 1 egg, 2 tsp palm oil, 3 plantains
	grilled_tilapia       1 tilapia, ¼ cabbage, ½ cucumber, 1 tomato, ½ onion, ½ kpakpo shito, ½ ginger, ⅛ garlic, ½ lime, 1 tsp oil, 2 banku
	chicken_cabbage_stew  200 g chicken, ¼ cabbage, ½ carrot, 1 tomato, ½ onion, ½ pepper, 1½ tsp oil, 2 cups of cooked rice from 0.8 cup dry
	kontomire_agushi      ½ kontomire, 2 tomatoes, 1 onion, ½ pepper, 1 smoked mackerel, 1 egg, ⅛ cup agushi, 2¼ tsp palm oil, 3 plantains
*/
const (
	beans, tilapia, chicken, greens = "red_red", "grilled_tilapia", "chicken_cabbage_stew", "kontomire_agushi"
	mon, wed, sun, nextMon          = "2026-03-02", "2026-03-04", "2026-03-08", "2026-03-09"
)

var theWeek = [][2]string{{beans, tilapia}, {chicken, greens}, {beans, tilapia}, {chicken, beans}, {greens, tilapia}, {beans, chicken}, {tilapia, greens}}

func planned(weeks int) meals.Days {
	plan := meals.Days{}
	for i := range 7 * weeks {
		plan[training.AddDays(mon, i)] = map[string]string{"lunch": theWeek[i%7][0], "dinner": theWeek[i%7][1]}
	}
	return plan
}

func noBasics() State {
	none, s := 0, State{Basics: map[string]*Basic{}}
	for _, f := range meals.BuiltIn().Foods {
		if f.Spoon != nil {
			s.Basics[f.ID] = &Basic{Every: &none}
		}
	}
	return s
}

// kitchen is that kitchen on a day, with what it remembers read back like the server does.
func kitchen(t *testing.T, s State, today string) *Market {
	t.Helper()
	raw, err := json.Marshal(s)
	if err != nil {
		t.Fatal(err)
	}
	var back State
	if err := json.Unmarshal(raw, &back); err != nil {
		t.Fatal(err)
	}
	eater := meals.Eater{ID: "ama", Kcal: 4500, Times: []meals.Time{meals.UsualTimes()[2], meals.UsualTimes()[4]}}
	m := New(meals.BuiltIn(), back, today, []meals.Eater{eater}, planned(5), nil)
	m.MoveOn()
	return m
}

func (m *Market) list(id string) List {
	lists := m.Lists()
	return lists[slices.IndexFunc(lists, func(l List) bool { return l.ID == id })]
}

// write puts rows in words: "tilapia 3 (2) on 2026-03-05 by 2026-03-07".
func write(rows []Row) []string {
	var list []string
	for _, r := range rows {
		s := fmt.Sprintf("%s %v", r.ID, r.Amount)
		if r.Before > 0 {
			s += fmt.Sprintf(" (%v)", r.Before)
		}
		if r.BuyOn != "" {
			s += " on " + r.BuyOn
		}
		if r.CookBy != "" {
			s += " by " + r.CookBy
		}
		if r.KeepOut != nil {
			s += fmt.Sprintf(" out %v", *r.KeepOut)
		}
		if r.Weekly {
			s += fmt.Sprintf(" weekly, %v in all", r.Total)
		}
		if r.Done() {
			s += " done"
		}
		list = append(list, s)
	}
	slices.Sort(list)
	return list
}

func same(t *testing.T, what string, got []string, want string) {
	t.Helper()
	list := strings.Split(strings.TrimSpace(want), "\n")
	for i := range list {
		list[i] = strings.TrimSpace(list[i])
	}
	slices.Sort(list)
	for _, x := range list {
		if !slices.Contains(got, x) {
			t.Errorf("%s: missing %q", what, x)
		}
	}
	for _, x := range got {
		if !slices.Contains(list, x) {
			t.Errorf("%s: has %q", what, x)
		}
	}
}

func TestListsByHand(t *testing.T) {
	// The whole week: 4 of beans, 4 of tilapia, 3 of chicken and 3 of greens.
	monday := `beans 2
		tomatoes 21
		onions 9
		pepper 5
		ginger 4
		cucumber 4
		eggs 7
		palm_oil 14.75
		cooking_oil 8.5
		cabbage 2
		shito_pack 2
		garlic 1
		lime 2
		carrots 2
		kontomire 2
		smoked_mackerel 3
		agushi 0.5
		plantain 21
		banku_dough 8
		rice 2.5`
	same(t, "Monday", write(kitchen(t, noBasics(), mon).list(ThisWeek).Rows), monday+`
		tilapia 2 by 2026-03-04
		chicken 200 by 2026-03-04
		tilapia 3 (2) on 2026-03-05 by 2026-03-07
		chicken 600 (200) on 2026-03-05 by 2026-03-07
		tilapia 4 (3) on 2026-03-08 by 2026-03-10`)
	// From Wednesday: 3 of beans, 3 of tilapia, 2 of chicken and 2 of greens.
	same(t, "Wednesday", write(kitchen(t, noBasics(), wed).list(ThisWeek).Rows), `beans 1.5
		tomatoes 15
		onions 6
		pepper 4
		ginger 3
		cucumber 3
		eggs 5
		palm_oil 10.5
		cooking_oil 6
		cabbage 2
		shito_pack 2
		garlic 1
		lime 2
		carrots 1
		kontomire 1
		smoked_mackerel 2
		agushi 0.25
		plantain 15
		banku_dough 6
		rice 1.75
		tilapia 2 by 2026-03-06
		chicken 200 by 2026-03-06
		tilapia 3 (2) on 2026-03-07 by 2026-03-09
		chicken 400 (200) on 2026-03-07 by 2026-03-09`)
	// Sunday has tilapia and greens.
	last := kitchen(t, noBasics(), sun)
	same(t, "Sunday", write(last.list(ThisWeek).Rows), `tomatoes 3
		onions 2
		pepper 1
		ginger 1
		cucumber 1
		eggs 1
		palm_oil 2.25
		cooking_oil 1
		cabbage 1
		shito_pack 1
		garlic 1
		lime 1
		kontomire 1
		smoked_mackerel 1
		agushi 0.25
		plantain 3
		banku_dough 2
		tilapia 1 by 2026-03-10`)
	// On Sunday the fish for Monday and the chicken for Tuesday can come along. Wednesday's fish would wait too long.
	same(t, "next week, on Sunday", write(last.list(NextWeek).Rows), monday+`
		tilapia 1 by 2026-03-10
		chicken 200 by 2026-03-10
		tilapia 3 (1) on 2026-03-11 by 2026-03-13
		chicken 400 (200) on 2026-03-11 by 2026-03-13
		tilapia 4 (3) on 2026-03-14 by 2026-03-16
		chicken 600 (400) on 2026-03-14 by 2026-03-16`)

	// Four weeks are added up first and rounded later: 9.6 cups of rice are 9¾, not four times 2½.
	month := kitchen(t, noBasics(), mon).list(Month)
	same(t, "a month", write(month.Rows), `beans 8
		palm_oil 59
		cooking_oil 34
		agushi 1.5
		rice 9.75
		tomatoes 21 weekly, 84 in all
		onions 9 weekly, 34 in all
		pepper 5 weekly, 20 in all
		ginger 4 weekly, 16 in all
		cucumber 4 weekly, 16 in all
		eggs 7 weekly, 28 in all
		cabbage 2 weekly, 7 in all
		shito_pack 2 weekly, 8 in all
		garlic 1 weekly, 2 in all
		lime 2 weekly, 8 in all
		carrots 2 weekly, 6 in all
		kontomire 2 weekly, 6 in all
		smoked_mackerel 3 weekly, 12 in all
		plantain 21 weekly, 84 in all
		banku_dough 8 weekly, 32 in all
		tilapia 2 by 2026-03-04 weekly, 8 in all
		chicken 200 by 2026-03-04 weekly, 800 in all
		tilapia 3 (2) on 2026-03-05 by 2026-03-07 weekly, 4 in all
		chicken 600 (200) on 2026-03-05 by 2026-03-07 weekly, 1600 in all
		tilapia 4 (3) on 2026-03-08 by 2026-03-10 weekly, 4 in all`)
	// What keeps for two weeks is bought once for two.
	two := kitchen(t, noBasics(), mon).list(TwoWeeks)
	for _, x := range []string{"onions 17", "eggs 14", "cabbage 4", "carrots 3", "garlic 1", "rice 5", "beans 4"} {
		if !slices.Contains(write(two.Rows), x) {
			t.Errorf("two weeks: missing %s", x)
		}
	}
}

func TestBiggerShop(t *testing.T) {
	m := kitchen(t, noBasics(), mon)
	month := m.list(Month)
	for _, r := range month.Rows {
		if !r.Weekly && r.ID != "agushi" {
			m.Tick(Month, r.ID, r.Amount, mon)
		}
	}
	// The weekly list leaves out exactly what the bigger shop has.
	week := m.list(ThisWeek)
	if want := []string{"rice", "beans", "palm_oil", "cooking_oil"}; len(week.Covered) != len(want) || slices.ContainsFunc(want, func(id string) bool { return !slices.Contains(week.Covered, id) }) {
		t.Errorf("covered: %v", week.Covered)
	}
	if slices.ContainsFunc(week.Rows, func(r Row) bool { return slices.Contains(week.Covered, r.ID) }) || !slices.Contains(write(week.Rows), "agushi 0.5") || !slices.Equal(week.By, []string{Month}) || week.Short != "" {
		t.Errorf("the week: %v by %v, short %q", write(week.Rows), week.By, week.Short)
	}
	if got := m.list(Month); got.Started != mon || got.To != "2026-03-29" {
		t.Errorf("the month: from %s to %s", got.Started, got.To)
	}
	// So does next week's, and all of it until the last day.
	later := kitchen(t, m.State, "2026-03-29")
	if got := later.list(ThisWeek); !slices.Contains(got.Covered, "palm_oil") {
		t.Errorf("the last day: %v", got.Covered)
	}
	if got := later.list(NextWeek); len(got.Covered) > 0 {
		t.Errorf("the week after: %v", got.Covered)
	}
	over := kitchen(t, m.State, "2026-03-30").list(Month)
	if over.RanOut != "2026-03-29" || over.Started != "" || slices.ContainsFunc(over.Rows, func(r Row) bool { return r.Bought > 0 }) {
		t.Errorf("run out: %+v", over)
	}

	// A plan that needs more rice than was bought says so on both lists.
	for i := range 14 {
		m.Plan[training.AddDays(mon, i)] = map[string]string{"lunch": chicken, "dinner": chicken}
	}
	m = New(m.Library, m.State, mon, m.Eaters, m.Plan, m.Cooked)
	if got := m.list(ThisWeek); got.Short != Month {
		t.Errorf("not enough rice: %q", got.Short)
	}
	rice := m.list(Month).Rows[slices.IndexFunc(m.list(Month).Rows, func(r Row) bool { return r.ID == "rice" })]
	if rice.Bought != 9.75 || rice.Amount != 27.25 { // 0.8 cup: twice a day for two weeks, then three times a week. 27.2
		t.Errorf("rice: %+v", rice)
	}
	// Taking away the last tick ends it.
	for id := range maps.Clone(m.Shops[Month].Bought) {
		m.Tick(Month, id, 0, mon)
	}
	if got := m.list(Month); got.Started != "" {
		t.Errorf("nothing ticked: %s", got.Started)
	}
}

func TestTicks(t *testing.T) {
	m := kitchen(t, noBasics(), mon)
	for _, r := range m.list(ThisWeek).Rows {
		if r.BuyOn == "" {
			m.Tick(r.List, r.ID, r.Amount, mon)
		}
	}
	// By Friday less is left to cook, but what was bought on Monday stays ticked with its amount.
	friday := kitchen(t, m.State, "2026-03-06")
	rows := write(friday.list(ThisWeek).Rows)
	for _, x := range []string{"tomatoes 21 done", "rice 2.5 done", "tilapia 2 done"} {
		if !slices.Contains(rows, x) {
			t.Errorf("Friday misses %q in %v", x, rows)
		}
	}
	if !slices.Contains(write(m.list(Month).Rows), "tomatoes 21 weekly, 84 in all done") {
		t.Error("a weekly tick doesn't show on the month")
	}

	// Shopping on Sunday for next week. On Monday it is this week's, still ticked.
	sunday := kitchen(t, m.State, sun)
	for _, r := range sunday.list(NextWeek).Rows {
		if r.BuyOn == "" {
			sunday.Tick(r.List, r.ID, r.Amount, sun)
		}
	}
	monday := kitchen(t, sunday.State, nextMon).list(ThisWeek)
	for _, r := range monday.Rows {
		if r.BuyOn == "" && !r.Done() {
			t.Errorf("not ticked on Monday: %+v", r)
		}
	}
	if next := kitchen(t, sunday.State, nextMon).list(NextWeek); slices.ContainsFunc(next.Rows, func(r Row) bool { return r.Bought > 0 }) {
		t.Error("the new next week has ticks")
	}

	// Too late, too early or for a week that is over: nothing changes. Raw things can be ticked trip by trip.
	m = kitchen(t, noBasics(), wed)
	m.Tick("2026-02-23", "tomatoes", 3, "2026-02-24")
	m.Tick("2026-03-16", "tomatoes", 3, wed)
	m.Tick(TwoWeeks, "rice", 3, "2026-02-10")
	m.Tick(Month, "rice", 0, wed)
	if len(m.Weeks) > 0 || len(m.Shops) > 0 {
		t.Errorf("ticked: %v %v", m.Weeks, m.Shops)
	}
	m.Tick(mon, "tilapia", 3, "2026-03-20")
	if on := m.Weeks[mon]["tilapia"].On; on != wed {
		t.Errorf("bought in the future: %s", on)
	}
}

// A month is for the meals that are planned, so nothing ticked comes back by itself. What wasn't bought is only for the days left.
func TestMonthFollowsThePlan(t *testing.T) {
	m := kitchen(t, noBasics(), mon)
	// The third week has other meals: two of chicken and beans each day, and no palm oil from tilapia or greens.
	for i := 14; i < 21; i++ {
		m.Plan[training.AddDays(mon, i)] = map[string]string{"lunch": chicken, "dinner": beans}
	}
	on := func(today string) func(string) *Row {
		at := New(m.Library, m.State, today, m.Eaters, m.Plan, m.Cooked)
		at.MoveOn()
		rows := at.list(Month).Rows
		return func(id string) *Row {
			if i := slices.IndexFunc(rows, func(r Row) bool { return r.ID == id }); i >= 0 {
				return &rows[i]
			}
			return nil
		}
	}
	first := on(mon)
	if rice, beans := first("rice"), first("beans"); rice.Amount != 13 || beans.Amount != 9.5 { // 9 and 7 times 0.8 cup, 12 and 7 times ½ cup
		t.Errorf("rice %v and beans %v", rice.Amount, beans.Amount)
	}
	m.Tick(Month, "rice", 13, mon)
	m.Tick(Month, "beans", 3, mon) // not all of it
	for i := range 28 {
		if r := on(training.AddDays(mon, i))("rice"); r == nil || !r.Done() || r.Amount != 13 {
			t.Fatalf("rice after %d days: %+v", i, r)
		}
	}
	// 5½ cups of beans are left to cook from the third week on. Three are in, and whatever is over from the start isn't known.
	third := on("2026-03-16")
	if r := third("beans"); r.Done() || r.Amount != 8.5 {
		t.Errorf("beans: %+v", r)
	}
	if r := third("agushi"); r == nil || r.Amount != 0.5 { // only the fourth week still has greens: 3 times ⅛ cup
		t.Errorf("agushi: %+v", r)
	}
	if r := on("2026-03-29")("beans"); r == nil || !r.Done() {
		t.Errorf("the last day has no beans: %+v", r)
	}
}

func TestFreezer(t *testing.T) {
	m := kitchen(t, noBasics(), mon)
	m.Freezer = true
	rows := write(m.list(ThisWeek).Rows)
	// One trip. Two of the fish and one chicken are cooked by Wednesday, and the rest is frozen.
	for _, x := range []string{"tilapia 4 out 2", "chicken 600 out 200"} {
		if !slices.Contains(rows, x) {
			t.Errorf("missing %q in %v", x, rows)
		}
	}
	if month := write(m.list(Month).Rows); !slices.Contains(month, "tilapia 16") || !slices.Contains(month, "chicken 2400") || !slices.Contains(month, "smoked_mackerel 12") {
		t.Errorf("a month: %v", month)
	}
	// On Saturday what is left is cooked in time, so nothing goes in the freezer.
	last := kitchen(t, noBasics(), "2026-03-07")
	last.Freezer = true
	if rows := write(last.list(ThisWeek).Rows); !slices.Contains(rows, "tilapia 1 by 2026-03-09") {
		t.Errorf("Saturday: %v", rows)
	}
}

func TestKeeping(t *testing.T) {
	m := kitchen(t, noBasics(), mon)
	food := func(id string) meals.Food { f, _ := meals.BuiltIn().FindFood(id); return f }
	for _, f := range meals.BuiltIn().Foods {
		if f.Raw == "" {
			continue
		}
		for _, days := range []int{3, 7, 14, 28} {
			if m.Fits(f, meals.Keeping{Place: Fridge, Days: days}) || m.Fits(f, meals.Keeping{Place: Cupboard, Days: 1}) {
				t.Errorf("%s may be kept for %d days", f.ID, days)
			}
		}
	}
	// Fish for one day only makes a trip for almost every day it is cooked.
	m.SetKeep(food("tilapia"), &meals.Keeping{Place: Fridge, Days: 1})
	trips := 0
	for _, r := range m.list(ThisWeek).Rows {
		if r.ID == "tilapia" {
			trips++
		}
	}
	if trips != 4 {
		t.Errorf("%d trips for fish", trips)
	}
	// Even if an old choice was for longer, it stays at two days.
	m.Keeps["chicken"] = &Own{Keep: &meals.Keeping{Place: Fridge, Days: 7}}
	if k, own := m.keepOf(food("chicken")); own || k.Days != 2 {
		t.Errorf("chicken: %v", k)
	}

	// They bought tomatoes already, so a new choice starts at the next shop.
	m.Tick(mon, "tomatoes", 21, mon)
	m.SetKeep(food("tomatoes"), &meals.Keeping{Place: Fridge, Days: 14})
	weekly := func(m *Market) bool {
		rows := m.list(TwoWeeks).Rows
		return rows[slices.IndexFunc(rows, func(r Row) bool { return r.ID == "tomatoes" })].Weekly
	}
	if keep, waits, _ := m.Chosen(food("tomatoes")); !weekly(m) || !waits || keep.Days != 14 {
		t.Errorf("waits %v, %v", waits, keep)
	}
	if weekly(kitchen(t, m.State, nextMon)) {
		t.Error("still weekly at the next shop")
	}
	m.Tick(mon, "tomatoes", 0, mon)
	m.Tick(TwoWeeks, "tomatoes", 42, mon)
	if weekly(m) {
		t.Error("weekly after it was bought for two weeks")
	}
	m.SetKeep(food("tomatoes"), nil)
	m.Tick(TwoWeeks, "tomatoes", 0, mon)
	if _, _, ok := m.Chosen(food("tomatoes")); ok || !weekly(m) {
		t.Error("the choice is still there")
	}
}

func TestBasics(t *testing.T) {
	m := kitchen(t, noBasics(), mon)
	for id, weeks := range map[string]int{"evap_milk": 1, "sugar": 4, "salt": 8} {
		m.SetBasic(id, weeks)
	}
	get := func(m *Market, list, id string) string {
		for _, r := range m.list(list).Rows {
			if r.ID == id {
				return write([]Row{r})[0]
			}
		}
		return ""
	}
	for list, want := range map[string]string{ThisWeek: "evap_milk 1", NextWeek: "evap_milk 1", TwoWeeks: "evap_milk 2", Month: "evap_milk 4"} {
		if got := get(m, list, "evap_milk"); got != want {
			t.Errorf("%s: %q", list, got)
		}
	}
	if get(m, Month, "salt") != "salt 1" || get(m, ThisWeek, "honey") != "" {
		t.Error("what they buy regularly")
	}
	// Bought on Monday, sugar is due again four weeks later.
	m.Tick(mon, "sugar", 1, mon)
	if get(m, ThisWeek, "sugar") != "sugar 1 done" || get(m, NextWeek, "sugar") != "" || get(m, Month, "sugar") != "" {
		t.Errorf("sugar: %q %q %q", get(m, ThisWeek, "sugar"), get(m, NextWeek, "sugar"), get(m, Month, "sugar"))
	}
	for day, want := range map[string]string{"2026-03-16": "", "2026-03-23": "", "2026-03-30": "sugar 1"} {
		if got := get(kitchen(t, m.State, day), ThisWeek, "sugar"); got != want {
			t.Errorf("sugar on %s: %q", day, got)
		}
	}
	if food, _ := meals.BuiltIn().FindFood("sugar"); m.NextBasic(food) != "2026-03-30" {
		t.Errorf("next: %s", m.NextBasic(food))
	}
	// Salt for the month covers the weeks, and is remembered when the month is over.
	m.Tick(Month, "salt", 1, mon)
	if get(m, Month, "salt") != "salt 1 done" || get(m, ThisWeek, "salt") != "" {
		t.Error("salt for the month")
	}
	after := kitchen(t, m.State, "2026-03-30")
	after.Tick(Month, "rice", 1, "2026-03-30")
	if get(after, Month, "salt") != "" || get(after, ThisWeek, "salt") != "" || get(kitchen(t, after.State, "2026-04-27"), ThisWeek, "salt") != "salt 1" {
		t.Error("salt is due eight weeks after the first")
	}
	m.SetBasic("evap_milk", 0)
	if get(m, Month, "evap_milk") != "" {
		t.Error("they don't buy milk")
	}
}

// Vinegar to wash a salad is only bought for the days that have one, until someone says how often they buy it.
func TestBasicsOfMeals(t *testing.T) {
	at := func(s State, today string, plan meals.Days) func(string) *Row {
		m := New(meals.BuiltIn(), s, today, []meals.Eater{{ID: "ama", Kcal: 2000, Times: []meals.Time{meals.UsualTimes()[2]}}}, plan, nil)
		return func(list string) *Row {
			rows := m.list(list).Rows
			if i := slices.IndexFunc(rows, func(r Row) bool { return r.ID == "vinegar" }); i >= 0 {
				return &rows[i]
			}
			return nil
		}
	}
	salad := meals.Days{wed: {"lunch": "jollof_chicken"}, sun: {"lunch": beans}, "2026-03-12": {"lunch": "waakye_bowl"}, "2026-03-13": {"lunch": "jollof_chicken"}}
	row := at(State{}, mon, salad)
	if r := row(ThisWeek); r == nil || r.Amount != 1 || !slices.Equal(r.For, []string{"jollof_chicken"}) {
		t.Errorf("this week: %+v", r)
	}
	if r := row(NextWeek); r == nil || !slices.Equal(r.For, []string{"waakye_bowl", "jollof_chicken"}) {
		t.Errorf("next week: %+v", r)
	}
	if r := row(Month); r == nil || r.Amount != 2 || !slices.Equal(r.For, []string{"jollof_chicken", "waakye_bowl"}) {
		t.Errorf("a month: %+v", r)
	}
	if r := at(State{}, sun, salad)(ThisWeek); r != nil {
		t.Errorf("after the jollof: %+v", r)
	}
	if r := at(State{}, mon, meals.Days{wed: {"lunch": beans}})(ThisWeek); r != nil {
		t.Errorf("no salad: %+v", r)
	}

	// Bought on Monday, it stays ticked after the jollof, and lasts for next week too.
	got := State{Weeks: map[string]map[string]Tick{mon: {"vinegar": {1, mon}}}}
	if r := at(got, sun, salad)(ThisWeek); r == nil || !r.Done() {
		t.Errorf("ticked: %+v", r)
	}
	if r := at(got, mon, salad)(NextWeek); r != nil {
		t.Errorf("bought last week: %+v", r)
	}

	// What someone says goes first.
	m := New(meals.BuiltIn(), State{}, mon, []meals.Eater{{ID: "ama", Times: []meals.Time{meals.UsualTimes()[2]}}}, salad, nil)
	vinegar, _ := m.Library.FindFood("vinegar")
	if m.Every(vinegar) != 2 || !m.ByMeal(vinegar) || len(m.Never()) > 0 {
		t.Error("nobody chose yet")
	}
	m.SetBasic("vinegar", 0)
	if r := at(m.State, mon, salad)(ThisWeek); r != nil || m.ByMeal(vinegar) || !slices.Equal(m.Never(), []string{"vinegar"}) {
		t.Errorf("they don't buy it: %+v", r)
	}
	m.SetBasic("vinegar", 4)
	if r := at(m.State, sun, meals.Days{})(ThisWeek); r == nil || r.For != nil {
		t.Errorf("every month, whatever they eat: %+v", r)
	}
	m.AnyBasic("vinegar")
	if m.Every(vinegar) != 2 || !m.ByMeal(vinegar) {
		t.Error("back to how it was")
	}
}

// Nothing is bought just because every kitchen has it.
func TestNoBasicsWithoutMeals(t *testing.T) {
	kitchenOf := func(plans []string, meal string) *Market {
		eater := meals.Eater{ID: "ama", Kcal: 1800, Plans: plans, Times: []meals.Time{meals.UsualTimes()[2]}}
		return New(meals.BuiltIn(), State{}, mon, []meals.Eater{eater}, meals.Days{wed: {"lunch": meal}}, nil)
	}
	basics := func(m *Market) (list []string) {
		for _, r := range m.list(ThisWeek).Rows {
			if f, _ := m.Library.FindFood(r.ID); f.Category == meals.Basics {
				list = append(list, r.ID)
			}
		}
		return list
	}
	// The stew has no salt of its own, and the yam beside it does.
	if got := basics(kitchenOf(nil, "corned_beef_stew")); !slices.Equal(got, []string{"salt"}) {
		t.Errorf("salt for the yam: %v", got)
	}
	if got := basics(kitchenOf([]string{"keto"}, "corned_beef_stew")); got != nil {
		t.Errorf("avocado instead of yam: %v", got)
	}
	if got := basics(kitchenOf(nil, "angwamo_sardine")); got != nil {
		t.Errorf("no salt at all: %v", got)
	}
}
