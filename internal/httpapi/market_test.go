package httpapi

import (
	"net/http/httptest"
	"slices"
	"testing"
	"time"
)

func (p person) market() answer { p.t.Helper(); return p.want(200, "GET", "/v1/market", nil) }

func (p person) tick(list, id string, bought float64, on string) answer {
	p.t.Helper()
	return p.want(200, "POST", "/v1/market/ticks", obj{"ticks": []obj{{"list": list, "id": id, "bought": bought, "on": on}}})
}

func (a answer) marketList(id string) obj {
	a.t.Helper()
	for _, l := range a.list("lists") {
		if l.(obj)["id"] == id {
			return l.(obj)
		}
	}
	a.t.Fatalf("no list %s", id)
	return nil
}

// row finds the first row for something on a list. Nil means it isn't there.
func (a answer) row(list, id string) obj {
	a.t.Helper()
	for _, r := range a.marketList(list)["rows"].([]any) {
		if r.(obj)["id"] == id {
			return r.(obj)
		}
	}
	return nil
}

// plansOnly makes a week and the next with one meal for each time, so the lists can be worked out by hand.
func (p person) plansOnly(days int, meal string) {
	p.t.Helper()
	at, _ := time.Parse(time.DateOnly, p.meals().str("today"))
	for i := range days {
		for _, time := range []string{"breakfast", "lunch", "dinner"} {
			p.want(200, "PUT", "/v1/meals/plan/"+at.AddDate(0, 0, i).Format("2006-01-02")+"/"+time, obj{"meal_id": meal})
		}
	}
}

func TestMarket(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-04T12:00:00Z") // a Wednesday
	ama := a.add("Ama", "Africa/Accra")
	first := ama.market()
	same(t, "from today", first.marketList("week")["from"], "2026-03-04")
	same(t, "to Sunday", first.marketList("week")["to"], "2026-03-08")
	same(t, "next week", first.marketList("next")["tick_list"], "2026-03-09")
	same(t, "nobody else", first.get("shared"), false)
	for _, l := range first.list("lists") {
		if n := len(l.(obj)["rows"].([]any)); n < 15 {
			t.Errorf("%v has %d things", l.(obj)["id"], n)
		}
	}
	r := httptest.NewRequest("GET", "/v1/market", nil)
	r.Header.Set("Authorization", "Bearer "+ama.token)
	r.Header.Set("If-None-Match", ama.market().Header.Get("ETag"))
	if again := ama.send(r); again.Status != 304 {
		t.Errorf("nothing changed: %d", again.Status)
	}

	// Tick salt this week. It stays on this list, and is only due again in 8 weeks.
	same(t, "salt is due", first.row("next", "salt") != nil, true)
	ticked := ama.tick("2026-03-02", "salt", 1, "2026-03-04")
	same(t, "ticked", ticked.row("week", "salt")["bought"], 1.0)
	same(t, "not next week", ticked.row("next", "salt") == nil, true)
	same(t, "nor this month", ticked.row("month", "salt") == nil, true)
	same(t, "sent twice is once", string(ama.tick("2026-03-02", "salt", 1, "2026-03-04").Raw), string(ticked.Raw))
	same(t, "back", ama.tick("2026-03-02", "salt", 0, "2026-03-04").row("next", "salt") != nil, true)

	// A swap that needs more leaves the rest to buy, and one that needs less asks for nothing.
	ama.plansOnly(5, "red_red")
	beans := ama.market().row("week", "beans")["amount"].(float64)
	ama.tick("2026-03-02", "beans", beans, "2026-03-04")
	ama.want(200, "PUT", "/v1/meals/plan/2026-03-07/dinner", obj{"meal_id": "waakye_bowl"})
	if now := ama.market().row("week", "beans"); now["amount"].(float64) >= beans || now["bought"] != beans {
		t.Errorf("less beans: %v", now)
	}
	ama.want(200, "PUT", "/v1/meals/plan/2026-03-07/dinner", obj{"meal_id": "red_red"})
	ama.want(200, "PUT", "/v1/meals/calories", obj{"kcal": 3000})
	if now := ama.market().row("week", "beans"); now["bought"] != beans {
		t.Errorf("bigger portions: %v", now)
	}

	// What can't be right.
	for _, x := range []obj{{"list": "week", "id": "salt", "bought": 1, "on": "2026-03-04"}, {"list": "2026-03-03", "id": "salt", "bought": 1, "on": "2026-03-04"}, {"list": "two", "id": "salt", "bought": -1, "on": "2026-03-04"}, {"list": "two", "id": "salt", "bought": 1, "on": "today"}} {
		ama.refused(422, "invalid", "POST", "/v1/market/ticks", obj{"ticks": []obj{x}}, "ticks")
	}
	ama.refused(422, "invalid", "POST", "/v1/market/ticks", obj{"ticks": []obj{}}, "ticks")
	ama.tick("two", "moon_cheese", 1, "2026-03-04") // gone from the library: the rest of a trip must still get through
	same(t, "and starts nothing", ama.market().marketList("two")["started_on"], nil)
}

func TestMarketSettings(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-02T12:00:00Z")
	ama := a.add("Ama", "Africa/Accra")
	ama.plansOnly(14, "chicken_cabbage_stew")
	got := ama.market()
	same(t, "no freezer", got.get("has_freezer"), false)
	same(t, "every week to start with", got.get("shop_for"), "week")
	ama.refused(422, "invalid", "PATCH", "/v1/market", obj{"shop_for": "next"}, "shop_for")
	same(t, "every month", ama.want(200, "PATCH", "/v1/market", obj{"shop_for": "month"}).get("shop_for"), "month")
	same(t, "chicken every week", got.row("month", "chicken")["weekly"], true)
	ama.refused(422, "invalid", "PUT", "/v1/market/keeps/chicken", obj{"place": "fridge", "days": 3}, "days")
	ama.refused(422, "invalid", "PUT", "/v1/market/keeps/chicken", obj{"place": "cupboard", "days": 2}, "place")
	ama.refused(422, "invalid", "PUT", "/v1/market/keeps/chicken", obj{"place": "freezer", "days": 28}, "place")
	ama.refused(404, "not_found", "PUT", "/v1/market/keeps/pizza", obj{"place": "fridge", "days": 3})
	ama.refused(404, "not_found", "DELETE", "/v1/market/keeps/pizza", nil)
	got = ama.want(200, "PATCH", "/v1/market", obj{"has_freezer": true})
	same(t, "once with a freezer", got.row("month", "chicken")["weekly"], nil)
	ama.want(200, "PUT", "/v1/market/keeps/chicken", obj{"place": "freezer", "days": 14})
	got = ama.want(200, "PATCH", "/v1/market", obj{"has_freezer": false})
	same(t, "two days again", got.row("month", "chicken")["keep"], obj{"place": "fridge", "days": 2.0, "own": false})

	got = ama.want(200, "PUT", "/v1/market/keeps/tomatoes", obj{"place": "fridge", "days": 14})
	same(t, "tomatoes once in two weeks", got.row("two", "tomatoes")["weekly"], nil)
	got = ama.want(200, "DELETE", "/v1/market/keeps/tomatoes", nil)
	same(t, "and every week again", got.row("two", "tomatoes")["weekly"], true)

	same(t, "no sugar in their meals", got.row("week", "sugar"), obj(nil))
	same(t, "salt for the stew", got.row("week", "salt")["for"], []any{"chicken_cabbage_stew"})
	got = ama.want(200, "PUT", "/v1/market/basics/sugar", obj{"every_weeks": 4})
	same(t, "sugar for their tea", got.row("week", "sugar")["amount"], 1.0)
	got = ama.want(200, "PUT", "/v1/market/basics/sugar", obj{"every_weeks": 0})
	same(t, "no sugar", got.row("week", "sugar") == nil, true)
	got = ama.want(200, "PUT", "/v1/market/basics/honey", obj{"every_weeks": 8})
	same(t, "honey", got.row("month", "honey")["amount"], 1.0)
	ama.refused(422, "invalid", "PUT", "/v1/market/basics/honey", obj{"every_weeks": 3}, "every_weeks")
	ama.refused(404, "not_found", "PUT", "/v1/market/basics/rice", obj{"every_weeks": 4})

	// Vinegar only comes along with a meal that has it.
	same(t, "no salad", got.row("week", "vinegar"), obj(nil))
	ama.want(200, "PUT", "/v1/meals/plan/2026-03-04/lunch", obj{"meal_id": "jollof_chicken"})
	got = ama.market()
	same(t, "for the jollof", got.row("week", "vinegar")["for"], []any{"jollof_chicken"})
	got = ama.want(200, "PUT", "/v1/market/basics/vinegar", obj{"every_weeks": 0})
	same(t, "they don't buy it", got.row("week", "vinegar"), obj(nil))
	same(t, "both of them", got.get("never"), []any{"sugar", "vinegar"})
	got = ama.want(200, "PUT", "/v1/market/basics/vinegar", obj{"every_weeks": nil})
	same(t, "with a meal again", got.row("week", "vinegar")["amount"], 1.0)
	ama.refused(422, "invalid", "PUT", "/v1/market/basics/vinegar", obj{}, "every_weeks")
}

func TestMarketHome(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-02T12:00:00Z")
	ama := a.add("Ama", "Africa/Accra")
	ama.plansOnly(14, "chicken_cabbage_stew")
	got := ama.market()
	same(t, "nothing at home", got.list("home"), []any{})
	need := got.row("week", "rice")["amount"].(float64)
	ama.tick("2026-03-02", "rice", need, "2026-03-02")
	got = ama.want(200, "PUT", "/v1/market/home/rice", obj{"amount": 1})
	row := got.row("week", "rice")
	if row["amount"].(float64) >= need || row["bought"] != nil || row["home"] == nil {
		t.Errorf("one cup at home: %v, needed %v", row, need)
	}
	got = ama.want(200, "PUT", "/v1/market/home/rice", obj{"enough_for": "week"})
	same(t, "enough", got.row("week", "rice"), obj(nil))
	same(t, "the list says why", got.marketList("week")["at_home"], []any{"rice"})
	same(t, "how much that is", got.list("home")[0].(obj)["left"], need)
	same(t, "not for next week", got.row("next", "rice") != nil, true)
	got = ama.want(200, "PUT", "/v1/market/home/salt", obj{"enough_for": "month"})
	same(t, "salt for the month", got.row("month", "salt"), obj(nil))
	same(t, "a packet", got.list("home")[1].(obj)["pack"], true)

	// A week later the plan has used the rice, and the days before are still read.
	a.at("2026-03-09T12:00:00Z")
	for _, x := range ama.market().list("home") {
		if h := x.(obj); h["food_id"] == "rice" && h["left"].(float64) >= 0.25 { // rounded up to a quarter cup
			t.Errorf("the rice is not used: %v", h)
		}
	}
	got = ama.want(200, "DELETE", "/v1/market/home/salt", nil)
	same(t, "salt again", got.row("week", "salt")["amount"], 1.0)

	ama.refused(422, "invalid", "PUT", "/v1/market/home/rice", obj{}, "amount")
	ama.refused(422, "invalid", "PUT", "/v1/market/home/rice", obj{"amount": 1, "enough_for": "week"}, "amount")
	ama.refused(422, "invalid", "PUT", "/v1/market/home/rice", obj{"amount": -1}, "amount")
	ama.refused(422, "invalid", "PUT", "/v1/market/home/rice", obj{"enough_for": "year"}, "enough_for")
	ama.refused(404, "not_found", "PUT", "/v1/market/home/pizza", obj{"amount": 1})
}

func TestMarketExtras(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-06T12:00:00Z")
	ama := a.add("Ama", "Africa/Accra")
	const soap, candles, bags = "0b8f5a52-6f0e-4a43-9a53-0c1f4f7a2f21", "0b8f5a52-6f0e-4a43-9a53-0c1f4f7a2f22", "0b8f5a52-6f0e-4a43-9a53-0c1f4f7a2f23"
	add := func(id, list, name string) answer {
		return ama.want(200, "PUT", "/v1/market/extras/"+id, obj{"list": list, "name": name, "category": "Basics"})
	}
	add(soap, "2026-03-02", "  Key   soap ")
	add(candles, "2026-03-09", "Candles")
	got := add(bags, "month", "Bin bags")
	same(t, "tidy", got.row("week", soap)["name"], "Key soap")
	same(t, "for next week", got.row("next", candles) != nil && got.row("week", candles) == nil, true)
	same(t, "for the month", got.row("month", bags) != nil && got.row("two", bags) == nil, true)
	same(t, "a weekly thing on the month too", got.row("month", soap)["weekly"], true)
	ama.want(200, "PATCH", "/v1/market", obj{"shop_for": "week"})
	same(t, "comes along to the week", ama.market().row("week", bags)["name"], "Bin bags")
	ama.want(200, "PATCH", "/v1/market", obj{"shop_for": "month"})
	same(t, "what was for a week stays there", ama.market().row("month", bags)["weekly"], true)
	ama.want(200, "DELETE", "/v1/market/extras/"+bags, nil)
	add(bags, "month", "Bin bags")
	same(t, "starts the month", ama.tick("month", bags, 1, "2026-03-06").marketList("month")["started_on"], "2026-03-06")
	ama.refused(404, "not_found", "PUT", "/v1/market/extras/soap", obj{"list": "month", "name": "Soap", "category": "Basics"})
	ama.refused(422, "invalid", "PUT", "/v1/market/extras/"+soap, obj{"list": "2026-03-16", "name": "", "category": "Toys"}, "name", "category", "list")

	a.later(4 * 24 * time.Hour) // Tuesday: what wasn't bought comes along, and Candles are for this week
	got = ama.market()
	same(t, "not bought yet", got.row("week", soap) != nil, true)
	same(t, "this week now", got.row("week", candles) != nil, true)
	same(t, "still ticked", got.row("month", bags)["bought"], 1.0)
	ama.tick("2026-03-09", soap, 1, "2026-03-10")
	a.later(7 * 24 * time.Hour)
	got = ama.market()
	same(t, "bought last week", got.row("week", soap) == nil, true)
	same(t, "taken off", ama.want(200, "DELETE", "/v1/market/extras/"+candles, nil).row("week", candles) == nil, true)
}

func TestMarketTogether(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-04T12:00:00Z")
	ama, kofi, esi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra"), a.add("Esi", "Africa/Accra")
	a.link(ama, kofi, true)
	ama.plansOnly(12, "waakye_bowl")
	kofi.tick("2026-03-02", "sugar", 1, "2026-03-04")
	alone := ama.tick("2026-03-02", "rice_peas", ama.market().row("week", "rice_peas")["amount"].(float64), "2026-03-04").row("week", "rice_peas")
	ama.want(200, "PUT", "/v1/kitchen/ask", nil)
	kofi.want(200, "POST", "/v1/kitchen/join", nil)
	both := kofi.market()
	same(t, "hers is the list for both", both.row("week", "rice_peas")["bought"], alone["amount"])
	same(t, "his went", both.row("week", "sugar")["bought"], nil)
	same(t, "twice as much for two", both.row("week", "rice_peas")["amount"], alone["amount"].(float64)*2)
	same(t, "shared", both.get("shared"), true)
	kofi.tick("2026-03-02", "rice_peas", alone["amount"].(float64)*2, "2026-03-04")
	same(t, "she sees his tick", ama.market().row("week", "rice_peas")["bought"], alone["amount"].(float64)*2)
	same(t, "Esi sees nothing of it", esi.market().row("week", "rice_peas") == nil || esi.market().row("week", "rice_peas")["bought"] == nil, true)

	kofi.want(200, "PATCH", "/v1/market", obj{"shop_for": "month"})
	same(t, "one choice for both", ama.market().get("shop_for"), "month")

	kofi.want(200, "POST", "/v1/kitchen/leave", nil)
	kofi.tick("2026-03-02", "rice_peas", 0, "2026-03-04")
	same(t, "a copy each", ama.market().row("week", "rice_peas")["bought"], alone["amount"].(float64)*2)
	if n := len(a.find(kofi.id)); n == 0 {
		t.Error("nothing found")
	}
}

// Whoever joins a kitchen brings the choices for their own foods, and what they still wanted to buy.
func TestJoiningBringsTheirChoices(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-04T12:00:00Z")
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, true)
	extra := func(id, list, name string) {
		t.Helper()
		kofi.want(200, "PUT", "/v1/market/extras/"+id, obj{"list": list, "name": name, "category": "Basics"})
	}
	kofi.want(200, "PATCH", "/v1/market", obj{"shop_for": "month"})
	extra(testID(5), "month", "Candles")
	extra(testID(6), "month", "Soap")
	kofi.tick("month", testID(6), 1, "2026-03-04")
	kofi.addFood(1, obj{"name": "Our spice", "category": "Basics", "count": "tbsp", "has": []string{}, "every_weeks": 4})
	ama.want(200, "PUT", "/v1/kitchen/ask", nil)
	kofi.want(200, "POST", "/v1/kitchen/join", nil)
	both := ama.market()
	same(t, "to buy", both.row("week", testID(5))["name"], "Candles")
	same(t, "bought already", both.row("week", testID(6)), obj(nil))
	if row := both.row("week", testID(1)); row == nil {
		t.Error("the spice he buys every 4 weeks is gone")
	}
}

// Fewer different foods: the coming days are planned again, and what is logged or for today stays.
func TestFewerFoods(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-04T09:00:00Z")
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, true)
	ama.want(200, "PUT", "/v1/kitchen/ask", nil)
	kofi.want(200, "POST", "/v1/kitchen/join", nil)
	ama.want(200, "PATCH", "/v1/market", obj{"shop_for": "month"})
	same(t, "as usual to start with", ama.market().get("fewer_foods"), false)
	days := func(p person) []string { return p.meals().names() }
	rows := func(got answer) int { return len(got.marketList("month")["rows"].([]any)) }
	before, was := days(ama), rows(ama.market())
	got := ama.want(200, "PATCH", "/v1/market", obj{"fewer_foods": true})
	same(t, "on", got.get("fewer_foods"), true)
	same(t, "for both", kofi.market().get("fewer_foods"), true)
	if now := rows(got); now >= was {
		t.Errorf("%d things to buy, and %d before", now, was)
	}
	after := days(ama)
	same(t, "one plan", days(kofi), after)
	same(t, "as many meals", len(after), len(before))
	if slices.Equal(before, after) {
		t.Error("nothing was planned again")
	}
	same(t, "today stays", after[:3], before[:3])
	ama.want(200, "PATCH", "/v1/market", obj{"fewer_foods": true})
	ama.want(200, "PATCH", "/v1/market", obj{"fewer_foods": false})
	same(t, "the same plan", days(ama), after)
}

// Who shops for longer gets all of those weeks planned, so the list has what they really eat.
func TestMonthPlansItsWeeks(t *testing.T) {
	a := newApp(t)
	a.at("2027-01-01T09:00:00Z") // a Friday
	ama := a.add("Ama", "Africa/Accra")
	mondays := func() (list []string) {
		for _, w := range ama.meals().list("weeks") {
			list = append(list, w.(obj)["monday"].(string))
		}
		return list
	}
	short, before := []string{"2026-12-28", "2027-01-04"}, ama.meals().names()
	same(t, "this week and the next", mondays(), short)
	month := []string{"2026-12-28", "2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25"}
	ama.want(200, "PATCH", "/v1/market", obj{"shop_for": "month", "has_freezer": true})
	same(t, "all of the month", mondays(), month)
	got := ama.meals()
	same(t, "what was planned stays", got.names()[:len(before)], before)
	same(t, "every day has its meals", len(got.names()), 3*(3+4*7))
	same(t, "two weeks", len(ama.want(200, "PATCH", "/v1/market", obj{"shop_for": "two"}).list("lists")), 4)
	same(t, "to 14 January", mondays(), month[:3])
	ama.want(200, "PATCH", "/v1/market", obj{"shop_for": "month"})

	// Any of those weeks can change. A copy is of the week before.
	ama.want(200, "PUT", "/v1/meals/plan/2027-01-20/lunch", obj{"meal_id": "red_red"})
	copied := ama.want(200, "POST", "/v1/meals/plan", obj{"monday": "2027-01-25", "how": "copy"})
	same(t, "the same Wednesday", copied.planned("2027-01-27", "lunch")["meal_id"], "red_red")
	ama.want(200, "POST", "/v1/meals/plan", obj{"monday": "2027-01-18", "how": "again"})
	ama.refused(422, "invalid", "POST", "/v1/meals/plan", obj{"monday": "2027-02-01", "how": "again"}, "monday")
	ama.refused(422, "invalid", "POST", "/v1/meals/plan", obj{"monday": "2026-12-28", "how": "copy"}, "monday")
	ama.refused(404, "not_found", "PUT", "/v1/meals/plan/2027-02-01/lunch", obj{"meal_id": "red_red"})
	ama.want(200, "PATCH", "/v1/meals/settings", obj{"eating_plans": []string{"vegetarian"}})
	for _, w := range ama.meals().list("weeks") {
		same(t, "every week follows what they eat", w.(obj)["misfits"], 0.0)
	}

	// Bought on 1 January, it is enough until the 28th, whatever day it is. The weeks don't grow until then.
	list := ama.market().marketList("month")
	same(t, "to the 28th", list["to"], "2027-01-28")
	for _, r := range list["rows"].([]any) {
		if r := r.(obj); r["weekly"] == nil {
			ama.tick("month", r["id"].(string), r["amount"].(float64), "2027-01-01")
		}
	}
	plan := ama.meals().names()
	for _, day := range []string{"2027-01-04", "2027-01-11", "2027-01-19", "2027-01-28"} {
		a.at(day + "T09:00:00Z")
		for _, r := range ama.market().marketList("month")["rows"].([]any) {
			if r := r.(obj); r["weekly"] == nil && r["bought"].(float64) < r["amount"].(float64) {
				t.Errorf("%s: %v is back on the list", day, r)
			}
		}
		if day < "2027-01-25" {
			now := ama.meals().names()
			same(t, day+": the same meals", now[len(now)-14:], plan[len(plan)-14:])
			same(t, "no more weeks", mondays()[len(mondays())-1], "2027-01-25")
		}
	}
	a.at("2027-01-29T09:00:00Z")
	same(t, "the next four weeks", mondays(), []string{"2027-01-25", "2027-02-01", "2027-02-08", "2027-02-15", "2027-02-22"})
	same(t, "ran out", ama.market().marketList("month")["ran_out_on"], "2027-01-28")

	// Every week again: the later weeks go, and are planned when they come closer.
	ama.want(200, "PATCH", "/v1/market", obj{"shop_for": "week"})
	same(t, "two weeks again", mondays(), []string{"2027-01-25", "2027-02-01"})
	a.at("2027-02-08T09:00:00Z")
	same(t, "and on", mondays(), []string{"2027-02-08", "2027-02-15"})
}
