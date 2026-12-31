package market

import (
	"math"
	"slices"
	"testing"

	"fitplate/internal/meals"
	"fitplate/internal/training"
)

func food(t *testing.T, id string) meals.Food {
	t.Helper()
	f, ok := meals.BuiltIn().FindFood(id)
	if !ok {
		t.Fatalf("no %s", id)
	}
	return f
}

func amountOf(rows []Row, id string) (n float64) {
	for _, r := range rows {
		if r.ID == id {
			n += r.Amount - r.Before
		}
	}
	return n
}

func TestAtHome(t *testing.T) {
	m := kitchen(t, noBasics(), mon)
	rice, tomatoes := food(t, "rice"), food(t, "tomatoes")
	need := amountOf(m.list(Month).Rows, "rice")
	week := amountOf(m.list(ThisWeek).Rows, "rice")
	if need <= week || week <= 0 {
		t.Fatalf("rice: %v for the week, %v for the month", week, need)
	}
	// Part of it: every list asks for the rest, and this week uses it first.
	m.SetHome(rice, 1)
	for list, want := range map[string]float64{ThisWeek: week - 1, Month: need - 1, NextWeek: week} {
		if got := amountOf(m.list(list).Rows, "rice"); math.Abs(got-want) > 0.25 {
			t.Errorf("%s: %v cups, want %v", list, got, want)
		}
	}
	for _, r := range m.list(Month).Rows {
		if r.ID == "rice" && (r.Home < 0.75 || r.Home > 1) {
			t.Errorf("the month says %v cups are at home", r.Home)
		}
	}
	// More than this week needs: the next week gets what is left.
	m.SetHome(rice, week+1)
	if l := m.list(ThisWeek); amountOf(l.Rows, "rice") != 0 || !slices.Contains(l.Home, "rice") {
		t.Errorf("this week still buys rice: %v, %v", write(l.Rows), l.Home)
	}
	if got := amountOf(m.list(NextWeek).Rows, "rice"); math.Abs(got-(week-1)) > 0.5 {
		t.Errorf("next week buys %v, want about %v", got, week-1)
	}
	// Enough for all of it, and nothing comes back while the month goes by.
	m.SetHome(rice, m.EnoughFor(rice, Month))
	if got := m.EnoughFor(rice, Month); got != need {
		t.Errorf("enough is %v, want %v", got, need)
	}
	if l := m.list(Month); amountOf(l.Rows, "rice") != 0 || !slices.Contains(l.Home, "rice") {
		t.Errorf("the month still buys rice")
	}
	// Tomatoes keep for a week, so they never cover the weeks after.
	m.SetHome(tomatoes, 500)
	if amountOf(m.list(ThisWeek).Rows, "tomatoes") != 0 || amountOf(m.list(NextWeek).Rows, "tomatoes") == 0 {
		t.Error("tomatoes at home should cover this week only")
	}
	m.DropHome("tomatoes")
	if amountOf(m.list(ThisWeek).Rows, "tomatoes") != 21 {
		t.Error("tomatoes should be back")
	}
}

// What they ticked is part of what they count at home.
func TestCountingAgain(t *testing.T) {
	m := kitchen(t, noBasics(), mon)
	rice, beans := food(t, "rice"), food(t, "beans")
	all := amountOf(m.list(Month).Rows, "rice")
	m.Tick(Month, "rice", all, mon)
	m.Tick(Month, "beans", amountOf(m.list(Month).Rows, "beans"), mon)
	m = kitchen(t, m.State, nextMon)
	left := m.over(nextMon, training.AddDays(mon, 27))["rice"]
	m.SetHome(rice, 1)
	l := m.list(Month)
	if l.Started != mon {
		t.Errorf("the shop started on %q", l.Started)
	}
	if got := amountOf(l.Rows, "rice"); math.Abs(got-(left-1)) > 0.25 {
		t.Errorf("%v cups to buy, want %v", got, left-1)
	}
	if i := slices.IndexFunc(l.Rows, func(r Row) bool { return r.ID == "beans" }); i < 0 || !l.Rows[i].Done() {
		t.Error("the beans are still bought")
	}
	// Counting the only thing they ticked doesn't end the shop.
	m.SetHome(beans, 1)
	if m.list(Month).Started != mon {
		t.Error("the shop is over")
	}
}

func TestPacksAtHome(t *testing.T) {
	m := kitchen(t, State{}, mon)
	salt := food(t, "salt")
	if amountOf(m.list(ThisWeek).Rows, "salt") != 1 {
		t.Fatal("salt should be on the list")
	}
	m.SetHome(salt, m.EnoughFor(salt, ThisWeek))
	if l := m.list(Month); amountOf(l.Rows, "salt") != 0 || !slices.Contains(l.Home, "salt") {
		t.Errorf("salt is at home: %v", l.Home)
	}
	if got := m.NextBasic(salt); got != training.AddDays(mon, 56) {
		t.Errorf("next salt on %q", got)
	}
	if at := m.AtHome(); len(at) != 1 || !at[0].Pack || at[0].Left != 1 {
		t.Errorf("at home: %+v", at)
	}
}

// Whatever they have, with everything on the list bought there is enough for each day, and nothing comes back.
func TestEnoughForTheWholeShop(t *testing.T) {
	for i, some := range []float64{0.2, 0.5, 0.9, 3} {
		m := kitchen(t, noBasics(), wed)
		m.ShopEvery(Month)
		have := map[string]float64{}
		for n, f := range m.Library.Foods {
			if need := amountOf(m.list(Month).Rows, f.ID); need > 0 && f.Raw == "" && (n+i)%2 == 0 {
				have[f.ID] = need * some
			}
		}
		for id, n := range have {
			m.SetHome(food(t, id), n)
		}
		for _, r := range m.list(Month).Rows {
			if !r.Weekly {
				m.Tick(Month, r.ID, r.Amount, wed)
			}
		}
		once := map[string]bool{}
		for _, r := range m.list(Month).Rows {
			once[r.ID] = !r.Weekly
		}
		for _, id := range m.list(Month).Home {
			if f := food(t, id); m.buysOnce(f, bigs[1]) {
				once[id] = true
			}
		}
		for day := range 28 {
			m = kitchen(t, m.State, training.AddDays(wed, day))
			for _, r := range m.list(Month).Rows {
				if once[r.ID] && !r.Done() {
					t.Fatalf("share %v, day %d: %s is back, %v of %v", some, day, r.ID, r.Bought, r.Amount)
				}
			}
		}
	}
}

// After a long time only what is left counts, and what they counted then is not kept day by day.
func TestHomeMovesOn(t *testing.T) {
	m := kitchen(t, noBasics(), mon)
	m.SetHome(food(t, "rice"), 40)
	m.SetHome(food(t, "tomatoes"), 5)
	later := training.AddDays(mon, 21)
	before := m.homeAt(food(t, "rice"), later)
	m = kitchen(t, m.State, later)
	if h := m.Home["rice"]; h.On != training.AddDays(mon, 14) || m.homeAt(food(t, "rice"), later) != before || before >= 40 {
		t.Errorf("rice: %+v, %v left, want %v", h, m.homeAt(food(t, "rice"), later), before)
	}
	if _, ok := m.Home["tomatoes"]; ok {
		t.Error("the tomatoes are long gone")
	}
}
