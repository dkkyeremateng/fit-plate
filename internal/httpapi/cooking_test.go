package httpapi

import (
	"fmt"
	"slices"
	"strings"
	"testing"

	"fitplate/internal/meals"
)

func (p person) cooks(every int, from any) answer {
	p.t.Helper()
	return p.want(200, "PUT", "/v1/kitchen/cooking", obj{"every": every, "from": from})
}

// cookedOn is the day a planned meal is cooked.
func (a answer) cookedOn(date, time string) string {
	a.t.Helper()
	if on, ok := a.planned(date, time)["cook_on"].(string); ok {
		return on
	}
	return date
}

// pot is the pot of a planned meal. Nil means it is cooked only for itself.
func (a answer) pot(date, time string) obj {
	a.t.Helper()
	for _, p := range a.list("pots") {
		for _, u := range p.(obj)["uses"].([]any) {
			if u.(obj)["date"] == date && u.(obj)["time_id"] == time {
				return p.(obj)
			}
		}
	}
	return nil
}

func only(names []string, keep func(date, time string) bool) (list []string) {
	for _, x := range names {
		if part := strings.Fields(x); keep(part[0], part[1]) {
			list = append(list, x)
		}
	}
	return list
}

func TestCooking(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-02T09:00:00Z") // a Monday
	ama := a.add("Ama", "Africa/Accra")
	first := ama.meals()
	same(t, "every day to start with", first.get("kitchen", "cooking"), obj{"every": 1.0, "from": nil, "next": nil, "has_freezer": false})
	same(t, "no pots", len(first.list("pots")), 0)
	for _, x := range []obj{{"every": 4}, {"every": 0}} {
		ama.refused(422, "invalid", "PUT", "/v1/kitchen/cooking", x, "every")
	}
	for _, from := range []string{"2026-03-01", "2026-03-05", "soon", "2026-03-0x"} {
		ama.refused(422, "invalid", "PUT", "/v1/kitchen/cooking", obj{"every": 3, "from": from}, "from")
	}
	ama.refused(409, "no_freezer", "PUT", "/v1/kitchen/cooking", obj{"every": 7})
	same(t, "and nothing changed", ama.meals().names(), first.names())

	// Every three days from tomorrow. Today and every breakfast stay.
	got := ama.cooks(3, "2026-03-03")
	same(t, "saved", got.get("kitchen", "cooking"), obj{"every": 3.0, "from": "2026-03-03", "next": "2026-03-03", "has_freezer": false})
	stays := func(date, time string) bool { return date == "2026-03-02" || time == "breakfast" }
	same(t, "today and breakfast", only(got.names(), stays), only(first.names(), stays))
	for _, time := range []string{"lunch", "dinner"} {
		for _, days := range [][]string{{"2026-03-03", "2026-03-04", "2026-03-05"}, {"2026-03-06", "2026-03-07", "2026-03-08"}, {"2026-03-09", "2026-03-10", "2026-03-11"}, {"2026-03-12", "2026-03-13", "2026-03-14"}} {
			pot := got.pot(days[1], time)
			same(t, "three meals from one pot", len(pot["uses"].([]any)), 3)
			for i, day := range days {
				same(t, day+" "+time+" is cooked", got.cookedOn(day, time), days[0])
				same(t, "from", pot["uses"].([]any)[i].(obj)["from"], []string{"fresh", "fridge", "fridge"}[i])
			}
		}
	}
	last := got.pot("2026-03-15", "dinner")
	same(t, "the last pot goes on after next week", len(last["uses"].([]any)), 3)
	if got.planned("2026-03-03", "lunch")["meal_id"] == got.planned("2026-03-03", "dinner")["meal_id"] {
		t.Error("lunch and dinner are the same")
	}

	// Swap one meal, or all of the pot that is still to come.
	got = ama.want(200, "PUT", "/v1/meals/plan/2026-03-04/dinner", obj{"meal_id": "grilled_tilapia"})
	same(t, "only that one", got.cookedOn("2026-03-04", "dinner"), "2026-03-04")
	same(t, "the pot feeds two now", len(got.pot("2026-03-05", "dinner")["uses"].([]any)), 2)
	lunch := "red_red" // it can be the same soup as below by chance, or the same as dinner now, and then both are one pot
	if got.planned("2026-03-06", "dinner")["meal_id"] == lunch {
		lunch = "chicken_light_soup"
	}
	ama.want(200, "PUT", "/v1/meals/plan/2026-03-06/lunch", obj{"meal_id": lunch, "whole_pot": true})
	got = ama.want(200, "PUT", "/v1/meals/plan/2026-03-07/dinner", obj{"meal_id": "goat_light_soup", "whole_pot": true})
	same(t, "all of them", []any{got.planned("2026-03-06", "dinner")["meal_id"], got.planned("2026-03-08", "dinner")["meal_id"], len(got.pot("2026-03-06", "dinner")["uses"].([]any))}, []any{"goat_light_soup", "goat_light_soup", 3})
	got = ama.want(200, "PUT", "/v1/meals/plan/2026-03-06/dinner", obj{"meal_id": nil, "whole_pot": true})
	other, _ := meals.BuiltIn().Find(got.planned("2026-03-08", "dinner")["meal_id"].(string))
	if other.ID == "goat_light_soup" || other.Ahead != 3 {
		t.Errorf("the app chose %s for three days", other.ID)
	}
	got = ama.want(200, "PUT", "/v1/meals/plan/2026-03-06/breakfast", obj{"meal_id": "koko_koose", "whole_pot": true})
	if got.planned("2026-03-07", "breakfast")["meal_id"] == "koko_koose" && first.planned("2026-03-07", "breakfast")["meal_id"] != "koko_koose" {
		t.Error("breakfast is no pot")
	}

	// The market list buys for the whole pot on the day it is cooked.
	ama.want(200, "PUT", "/v1/meals/plan/2026-03-06/lunch", obj{"meal_id": "goat_light_soup", "whole_pot": true})
	for _, day := range []string{"2026-03-03", "2026-03-04", "2026-03-05", "2026-03-06"} {
		ama.want(200, "PUT", "/v1/meals/plan/"+day+"/dinner", obj{"meal_id": "red_red"})
	}
	goat := ama.market().row("week", "goat")
	if goat == nil || goat["amount"].(float64) < 590 {
		t.Errorf("goat for three days: %v", goat)
	}

	// On the second day the pot is there. Planning the week again leaves what is cooked.
	a.at("2026-03-07T09:00:00Z")
	was := ama.meals()
	same(t, "the next cooking day", was.get("kitchen", "cooking", "next"), "2026-03-09")
	again := ama.want(200, "POST", "/v1/meals/plan", obj{"monday": "2026-03-02", "how": "again"})
	same(t, "still from the fridge", []any{again.planned("2026-03-08", "lunch")["meal_id"], again.cookedOn("2026-03-08", "lunch")}, []any{"goat_light_soup", "2026-03-06"})
	daily := ama.cooks(1, nil)
	same(t, "also when they cook every day again", daily.cookedOn("2026-03-08", "lunch"), "2026-03-06")
	same(t, "no pots after that", daily.pot("2026-03-10", "lunch"), obj(nil))

	// A new week goes on with the last pot of the week before.
	ama.cooks(3, "2026-03-07")
	a.at("2026-03-08T09:00:00Z")
	before := ama.meals()
	a.at("2026-03-16T09:00:00Z")
	after := ama.meals()
	for _, day := range []string{"2026-03-16", "2026-03-17", "2026-03-18"} {
		same(t, "cooked", after.cookedOn(day, "dinner"), "2026-03-16")
	}
	same(t, "a last pot again", before.pot("2026-03-15", "dinner")["cook_on"], "2026-03-13")
	same(t, "a whole pot at the end", len(after.pot("2026-03-29", "dinner")["uses"].([]any)), 3)
}

func TestCookingForAWeek(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-02T09:00:00Z")
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, true)
	ama.want(200, "PUT", "/v1/kitchen/ask", nil)
	kofi.want(200, "POST", "/v1/kitchen/join", nil)
	ama.want(200, "PATCH", "/v1/market", obj{"has_freezer": true})
	alone := ama.cooks(3, nil)
	got := ama.cooks(7, "2026-03-05")
	same(t, "for both", kofi.meals().get("kitchen", "cooking"), got.get("kitchen", "cooking"))
	same(t, "no other days before it", got.planned("2026-03-04", "dinner")["meal_id"], alone.planned("2026-03-04", "dinner")["meal_id"])
	pots := map[string]bool{}
	for _, day := range []string{"2026-03-05", "2026-03-06", "2026-03-07", "2026-03-08", "2026-03-09", "2026-03-10", "2026-03-11"} {
		for _, time := range []string{"lunch", "dinner"} {
			same(t, day+" "+time, got.cookedOn(day, time), "2026-03-05")
			pots[got.planned(day, time)["meal_id"].(string)] = true
			for _, u := range got.pot(day, time)["uses"].([]any) {
				want := "fridge"
				if date := u.(obj)["date"].(string); date == "2026-03-05" {
					want = "fresh"
				} else if date > "2026-03-07" {
					want = "freezer"
				}
				same(t, "from", u.(obj)["from"], want)
			}
		}
	}
	same(t, "four pots", len(pots), 4)
	pot := got.pot("2026-03-05", "lunch")
	var scale float64
	for _, u := range pot["uses"].([]any) {
		m := got.planned(u.(obj)["date"].(string), u.(obj)["time_id"].(string))
		scale += m["plate"].(obj)["scale"].(float64) + m["partner_plate"].(obj)["scale"].(float64)
	}
	same(t, "enough for two people", pot["scale"], scale)

	// Whoever leaves takes the cooking days along.
	left := kofi.want(200, "POST", "/v1/kitchen/leave", nil)
	same(t, "his own", left.get("kitchen", "cooking"), got.get("kitchen", "cooking"))
	same(t, "with the pots", left.cookedOn("2026-03-10", "dinner"), "2026-03-05")

	// Without the freezer it can't go on. What is in the fridge still gets eaten.
	a.at("2026-03-06T09:00:00Z")
	ama.want(200, "PATCH", "/v1/market", obj{"has_freezer": false})
	now := ama.meals()
	same(t, "every three days", now.get("kitchen", "cooking"), obj{"every": 3.0, "from": "2026-03-06", "next": "2026-03-06", "has_freezer": false})
	if on := now.cookedOn("2026-03-10", "dinner"); on < "2026-03-06" {
		t.Errorf("from a freezer they don't have: %s", on)
	}
	same(t, "from the fridge", []any{now.planned("2026-03-07", "dinner")["meal_id"], now.cookedOn("2026-03-07", "dinner")}, []any{got.planned("2026-03-07", "dinner")["meal_id"], "2026-03-05"})
	same(t, "his stays", kofi.meals().num("kitchen", "cooking", "every"), 7.0)
}

// The planner may choose the same meal again for a day that lost its pot. It is a new one then.
func TestCookingAnotherWay(t *testing.T) {
	a := newApp(t)
	for i := range 40 {
		a.at("2026-03-02T09:00:00Z")
		p := a.add(fmt.Sprint("Yaw", i), "Africa/Accra")
		got := p.cooks(3, nil)
		for _, day := range []string{"2026-03-02", "2026-03-03", "2026-03-05", "2026-03-08", "2026-03-11"} {
			if got.planned(day, "lunch")["meal_id"] == got.planned(day, "dinner")["meal_id"] {
				t.Fatalf("%s is the same meal twice", day)
			}
		}
		if pots := p.cooks(1, nil).list("pots"); len(pots) > 0 {
			t.Fatalf("still a pot when they cook every day: %v", pots)
		}
		p.want(200, "PATCH", "/v1/market", obj{"has_freezer": true})
		four := map[any]bool{}
		for _, pot := range p.cooks(7, nil).list("pots") {
			if pot.(obj)["cook_on"] == "2026-03-02" {
				four[pot.(obj)["meal_id"]] = true
			}
		}
		same(t, "pots for a week", len(four), 4)
		a.at("2026-03-04T09:00:00Z")
		p.want(200, "PATCH", "/v1/market", obj{"has_freezer": false})
		for _, pot := range p.meals().list("pots") {
			for _, u := range pot.(obj)["uses"].([]any) {
				if pot.(obj)["cook_on"] == "2026-03-02" && u.(obj)["date"].(string) > "2026-03-04" {
					t.Fatalf("too old for the fridge: %v", pot)
				}
			}
		}
	}
}

// Eating plans still count with pots, and a pot that no longer suits someone goes.
func TestCookingKeepsToThePlan(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-02T09:00:00Z")
	ama := a.add("Ama", "Africa/Accra")
	ama.sets(obj{"health_condition": false, "birth_year": 1990})
	for _, change := range []obj{{"eating_plans": []string{"keto"}}, {"eating_plans": []string{"vegetarian"}}, {"eating_plans": []string{}, "avoid": []string{"fish", "groundnuts"}}} {
		ama.cooks(1, nil)
		ama.cooks(3, nil)
		got := ama.sets(change)
		same(t, "all of it suits", got.num("weeks", 0, "misfits")+got.num("weeks", 1, "misfits"), 0.0)
		trips := map[string]bool{}
		for i := range 14 {
			day := got.str("weeks", i/7, "days", i%7, "date")
			for _, time := range []string{"lunch", "dinner"} {
				trips[got.cookedOn(day, time)] = true
			}
		}
		// Two soups leave no carbs for a keto breakfast, so there one of the two meals is something quick.
		if len(trips) > 8 && change["avoid"] != nil {
			t.Errorf("%v: %d days in the kitchen", change, len(trips))
		}
	}
	ama.want(200, "POST", "/v1/meals/plan", obj{"monday": "2026-03-02", "how": "again"})
	stew := ourStew(in("tomatoes", 4), in("goat", 400))
	ama.refused(422, "invalid", "PUT", "/v1/kitchen/meals/"+testID(1), but(stew, obj{"ahead": 1}), "ahead")
	got := ama.addMeal(1, but(stew, obj{"ahead": 3}))
	at := slices.IndexFunc(got.list("own", "meals"), func(m any) bool { return m.(obj)["meal"].(obj)["id"] == testID(1) })
	same(t, "an own meal keeps", got.get("own", "meals", at, "meal", "ahead"), 3.0)
	got = ama.want(200, "PUT", "/v1/meals/plan/2026-03-05/dinner", obj{"meal_id": testID(1), "whole_pot": true})
	same(t, "so one pot does", got.cookedOn("2026-03-07", "dinner"), "2026-03-05")
}

// Once somebody has had some of today's pot it is cooked, so it stays what it is.
func TestCookedToday(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-03T08:00:00Z")
	ama := a.add("Ama", "Africa/Accra")
	const old = "kontomire_agushi"
	ama.meals()
	ama.cooks(3, "2026-03-03")
	ama.want(200, "PUT", "/v1/meals/plan/2026-03-03/lunch", obj{"meal_id": old, "whole_pot": true})
	ama.want(204, "PUT", "/v1/meals/logs/"+testID(9), but(ate("2026-03-03", "lunch", "Kontomire"), obj{"meal_id": old, "planned": true}))
	from := func(when string, got answer) {
		t.Helper()
		same(t, when, []any{got.at("2026-03-04", "lunch"), got.cookedOn("2026-03-04", "lunch"), got.at("2026-03-05", "lunch")}, []any{old, "2026-03-03", old})
	}
	from("a new plan", ama.want(200, "POST", "/v1/meals/plan", obj{"monday": "2026-03-02", "how": "again"}))
	mine := but(ourStew(in("kontomire", 1), in("agushi", 0.25)), obj{"name": "Kontomire, my way", "from": old, "instead": true, "ahead": 3})
	from("her own version", ama.addMeal(1, mine))
	from("other cooking days", ama.cooks(2, "2026-03-04"))

	// It was her own version that she cooked.
	got := ama.addMeal(1, but(mine, obj{"in_pot": true}))
	same(t, "the rest of it", []any{got.at("2026-03-04", "lunch"), got.cookedOn("2026-03-04", "lunch"), got.at("2026-03-05", "lunch")}, []any{testID(1), "2026-03-03", testID(1)})
	same(t, "what she logged stays", got.get("logs", 0, "meal_id"), old)
	ama.refused(422, "invalid", "PUT", "/v1/kitchen/meals/"+testID(2), but(ourStew(in("kontomire", 1)), obj{"in_pot": true}), "in_pot")

	// It turns out it is only good fresh, so tomorrow's gets cooked tomorrow.
	got = ama.addMeal(1, but(mine, obj{"ahead": nil}))
	same(t, "not from an old pot", []any{got.at("2026-03-04", "lunch"), got.cookedOn("2026-03-04", "lunch")}, []any{testID(1), "2026-03-04"})
}

func TestNoFreezerNoFrozenFood(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-02T09:00:00Z")
	ama := a.add("Ama", "Africa/Accra")
	ama.want(200, "PATCH", "/v1/market", obj{"has_freezer": true})
	ama.cooks(7, nil)
	a.at("2026-03-03T09:00:00Z")
	ama.cooks(3, "2026-03-03") // what is in the freezer still gets eaten
	frozen := func() (n int) {
		for _, pot := range ama.meals().list("pots") {
			for _, u := range pot.(obj)["uses"].([]any) {
				if u.(obj)["from"] == "freezer" {
					n++
				}
			}
		}
		return n
	}
	if frozen() == 0 {
		t.Fatal("nothing comes out of the freezer")
	}
	ama.want(200, "PATCH", "/v1/market", obj{"has_freezer": false})
	same(t, "from a freezer they don't have", frozen(), 0)
}

// The rest of a pot is a new one from its first day to come, so it has to last from there.
func TestAnotherMealForTheRestOfAPot(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-02T09:00:00Z")
	ama := a.add("Ama", "Africa/Accra")
	ama.cooks(3, "2026-03-02")
	ama.want(200, "PUT", "/v1/meals/plan/2026-03-02/dinner", obj{"meal_id": "goat_light_soup", "whole_pot": true})
	a.at("2026-03-03T09:00:00Z")
	for range 25 {
		got := ama.want(200, "PUT", "/v1/meals/plan/2026-03-03/dinner", obj{"meal_id": nil, "whole_pot": true})
		same(t, "one pot for both days", got.cookedOn("2026-03-04", "dinner"), "2026-03-03")
	}
}

// Where one of them lives the new week has begun, and where the other lives it is still Sunday.
func TestTwoTimeZonesAtTheWeekend(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-06T20:00:00Z")
	ama, kofi := a.add("Ama", "America/New_York"), a.add("Kofi", "Asia/Tokyo")
	a.link(ama, kofi, true)
	ama.want(200, "PUT", "/v1/kitchen/ask", nil)
	kofi.want(200, "POST", "/v1/kitchen/join", nil)
	ama.plansOnly(3, "waakye_bowl")
	ama.tick("2026-03-02", "rice_peas", 3, "2026-03-06")
	a.at("2026-03-08T20:00:00Z")
	kofi.meals()
	his := kofi.want(200, "PUT", "/v1/meals/plan/2026-03-18/dinner", obj{"meal_id": "red_red"})
	same(t, "his next week", his.get("weeks", 1, "monday"), "2026-03-16")
	kofi.market()
	same(t, "her ticks are still there", ama.tick("2026-03-02", "salt", 1, "2026-03-08").row("week", "rice_peas")["bought"], 3.0)
	ama.want(200, "PUT", "/v1/meals/plan/2026-03-08/dinner", obj{"meal_id": "red_red"})
	same(t, "his choice stays", kofi.meals().at("2026-03-18", "dinner"), "red_red")
	a.at("2026-03-16T20:00:00Z") // nothing is planned for the week after yet
	ama.want(200, "POST", "/v1/meals/plan", obj{"monday": "2026-03-23", "how": "copy"})
}
