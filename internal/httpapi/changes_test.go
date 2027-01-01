package httpapi

import (
	"database/sql"
	"maps"
	"slices"
	"testing"

	"fitplate/internal/meals"
)

func (a *app) oneKitchen(x, y person) {
	a.t.Helper()
	a.link(x, y, true)
	x.want(200, "PUT", "/v1/kitchen/ask", nil)
	y.want(200, "POST", "/v1/kitchen/join", nil)
}

var timesNamed = func(ids ...string) (list []obj) {
	for _, t := range meals.UsualTimes() {
		if slices.Contains(ids, t.ID) {
			list = append(list, obj{"id": t.ID, "name": t.Name, "size": t.Size, "order": t.Order})
		}
	}
	return list
}

// Two people share a kitchen. Kofi avoids some foods and starts to have a snack that Ama has already.
func TestNewMealTimeLeavesOutAvoidedFood(t *testing.T) {
	a := newApp(t)
	a.at("2027-01-01T08:00:00Z")
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.oneKitchen(ama, kofi)
	ama.want(200, "PATCH", "/v1/meals/settings", obj{"meal_times": timesNamed("breakfast", "snack_pm", "lunch", "dinner")})
	kofi.want(200, "PATCH", "/v1/meals/settings", obj{"avoid": []string{"groundnuts", "milk", "cashews"}})
	got := kofi.want(200, "PATCH", "/v1/meals/settings", obj{"meal_times": timesNamed("breakfast", "snack_pm", "lunch", "dinner")})
	n := 0
	for _, w := range got.list("weeks") {
		for _, d := range w.(obj)["days"].([]any) {
			for _, m := range d.(obj)["meals"].([]any) {
				if x, ok := m.(obj)["misfit"].(obj); ok && x["why"] == "avoided" && d.(obj)["date"].(string) >= "2027-01-01" {
					n++
					if n < 4 {
						t.Errorf("%v %v has %v, which Kofi avoids", d.(obj)["date"], m.(obj)["meal_id"], x["foods"])
					}
				}
			}
		}
	}
	if n > 0 {
		t.Errorf("%d planned meals have a food he avoids. Choosing the same food again later would have changed them", n)
	}
}

// Something else on a keto day stays within the carbs of that day, or comes as close as any other meal can.
func TestSwapKeepsCarbLimit(t *testing.T) {
	a := newApp(t)
	a.at("2027-01-01T08:00:00Z")
	over, swaps := 0, 0
	worst := 0.0
	for _, name := range []string{"Ama", "Kofi", "Esi", "Yaw"} {
		p := a.add(name, "Africa/Accra")
		p.want(200, "PATCH", "/v1/meals/settings", obj{"health_condition": false, "birth_year": 1990, "eating_plans": []string{"keto"}})
		start := p.meals()
		for _, day := range []string{"2027-01-02", "2027-01-03", "2027-01-04", "2027-01-05", "2027-01-06"} {
			for _, time := range []string{"lunch", "dinner"} {
				was := start.planned(day, time)["meal_id"]
				got := p.want(200, "PUT", "/v1/meals/plan/"+day+"/"+time, obj{"meal_id": nil})
				sum := 0.0
				for _, x := range []string{"breakfast", "lunch", "dinner"} {
					sum += got.planned(day, x)["plate"].(obj)["carbs_g"].(float64)
				}
				worst = max(worst, sum)
				if swaps++; sum > 30 {
					over++
				}
				p.want(200, "PUT", "/v1/meals/plan/"+day+"/"+time, obj{"meal_id": was})
			}
		}
	}
	if over > swaps/4 || worst > 34 {
		t.Errorf("%d of %d swaps leave the day over 30 g of carbs, up to %v g", over, swaps, worst)
	}
}

// Another training time for today only keeps its reminder when something else about the reminders changes.
func TestTodaysTrainingTimeKeepsItsReminder(t *testing.T) {
	for _, x := range []string{"nothing", "kitchen time", "days", "usual time"} {
		t.Run(x, func(t *testing.T) {
			a := newApp(t)
			a.at("2027-01-01T06:00:00Z") // a Friday
			ama := a.add("Ama", "Africa/Accra")
			ama.reminded(phoneAddress)
			ama.want(200, "PUT", "/v1/me/reminders", obj{"days": []int{1, 5}, "time": "07:00", "kitchen_time": "19:30"})
			a.at("2027-01-01T06:30:00Z")
			ama.want(204, "PATCH", "/v1/recovery/2027-01-01", obj{"train_at": 20 * 60}) // tonight instead
			a.at("2027-01-01T12:00:00Z")
			switch x {
			case "kitchen time":
				ama.want(200, "PUT", "/v1/me/reminders", obj{"days": []int{1, 5}, "time": "07:00", "kitchen_time": "18:00"})
			case "days":
				ama.want(200, "PUT", "/v1/me/reminders", obj{"days": []int{1, 3, 5}, "time": "07:00", "kitchen_time": "19:30"})
			case "usual time":
				ama.want(200, "PATCH", "/v1/meals/settings", obj{"hours": obj{"workout": 8 * 60}})
			}
			a.at("2027-01-01T20:00:00Z")
			a.sends(1, "training tonight at 20:00, after changing "+x)
		})
	}
}

// On Sunday evening, meat that is only on next week's list isn't in the freezer yet.
func TestThawsOnlyWhatIsBought(t *testing.T) {
	a := newApp(t)
	a.at("2026-12-28T08:00:00Z") // a Monday
	ama := a.add("Ama", "Africa/Accra")
	ama.want(200, "PATCH", "/v1/market", obj{"has_freezer": true})
	ama.plansOnly(14, "kontomire_agushi")
	ama.want(200, "PUT", "/v1/meals/plan/2026-12-29/dinner", obj{"meal_id": "goat_light_soup"})
	ama.want(200, "PUT", "/v1/meals/plan/2027-01-04/dinner", obj{"meal_id": "goat_light_soup"}) // next Monday
	ama.inKitchen(phoneAddress)
	ama.tick("2026-12-28", "goat", ama.market().row("week", "goat")["amount"].(float64), "2026-12-28") // only for Tuesday
	a.at("2027-01-03T19:30:00Z")
	next := ama.market().row("next", "goat")
	if n := a.round(); n != 0 {
		t.Errorf("sent %d, though next week's goat isn't bought: %v. It says %v", n, next, ama.notices()[0].(obj)["body"])
	}
}

// A bigger list shows the raw food of the next days, also when some other raw food was ticked that week.
func TestRawFoodShowsAfterATick(t *testing.T) {
	a := newApp(t)
	a.at("2026-12-28T08:00:00Z") // a Monday
	ama := a.add("Ama", "Africa/Accra")
	ama.want(200, "PATCH", "/v1/market", obj{"shop_for": "month"})
	ama.plansOnly(14, "kontomire_agushi")
	ama.want(200, "PUT", "/v1/meals/plan/2026-12-28/dinner", obj{"meal_id": "grilled_tilapia"})
	ama.want(200, "PUT", "/v1/meals/plan/2027-01-04/lunch", obj{"meal_id": "chicken_cabbage_stew"}) // next Monday
	ama.tick("2026-12-28", "tilapia", ama.market().row("month", "tilapia")["amount"].(float64), "2026-12-28")
	for _, day := range []string{"2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04"} {
		a.at(day + "T09:00:00Z")
		if ama.market().row("month", "chicken") == nil {
			t.Errorf("%s: chicken for Monday's lunch isn't on the list of the next days", day)
		}
	}
}

// What was eaten at a meal time stays eaten when someone drops that time.
func TestPastDaysKeepWhatTheyTook(t *testing.T) {
	a := newApp(t)
	a.at("2026-12-28T08:00:00Z")
	ama := a.add("Ama", "Africa/Accra")
	ama.want(200, "PATCH", "/v1/market", obj{"shop_for": "two"})
	ama.want(200, "PATCH", "/v1/meals/settings", obj{"meal_times": timesNamed("breakfast", "snack_am", "lunch", "snack_pm", "dinner")})
	ama.plansOnly(14, "kontomire_agushi")
	day := func(i int) string {
		return []string{"2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02", "2027-01-03", "2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09", "2027-01-10"}[i]
	}
	for i := range 14 {
		for _, time := range []string{"snack_am", "snack_pm"} {
			ama.want(200, "PUT", "/v1/meals/plan/"+day(i)+"/"+time, obj{"meal_id": "apple_groundnut"})
		}
	}
	all := ama.market().row("two", "groundnut_paste")
	ama.tick("two", "groundnut_paste", all["amount"].(float64), "2026-12-28")
	takes := func(today string, from, to int) (n float64) {
		tb, err := a.store.Table(t.Context(), ama.id, today)
		if err != nil {
			t.Fatal(err)
		}
		for i := from; i < to; i++ {
			n += meals.Needs(tb.Library, tb.Eaters(), tb.Plan, tb.Cooked, day(i))["groundnut_paste"]
		}
		return n
	}
	left := all["amount"].(float64) - takes("2026-12-28", 0, 7)
	a.at("2027-01-04T08:00:00Z") // half of it is eaten
	ama.want(200, "PATCH", "/v1/meals/settings", obj{"meal_times": timesNamed("breakfast", "lunch", "snack_pm", "dinner")})
	// A bigger snack or a swap now: groundnut soup on three days.
	for i := 8; i < 14; i++ {
		ama.want(200, "PUT", "/v1/meals/plan/"+day(i)+"/dinner", obj{"meal_id": "groundnut_soup"})
	}
	now := ama.market().row("two", "groundnut_paste")
	need, more := takes("2027-01-04", 7, 14), max(0, now["amount"].(float64)-now["bought"].(float64))
	if need > left+more+0.01 {
		t.Errorf("%.2f tbsp are left and the days to come take %.2f, but the list only asks for %.2f more", left, need, more)
	}
}

// Whoever shops for a month on a Friday buys seven days of what doesn't keep. On Monday most of that is still there.
func TestBiggerShopOverTheWeekend(t *testing.T) {
	a := newApp(t)
	a.at("2027-01-01T08:00:00Z") // a Friday
	ama := a.add("Ama", "Africa/Accra")
	ama.want(200, "PATCH", "/v1/market", obj{"shop_for": "month"})
	ama.plansOnly(28, "kontomire_agushi")
	weekly := func() (rows []obj) {
		for _, l := range ama.market().list("lists") {
			if l.(obj)["id"] == "month" {
				for _, r := range l.(obj)["rows"].([]any) {
					if r.(obj)["weekly"] == true {
						rows = append(rows, r.(obj))
					}
				}
			}
		}
		return rows
	}
	friday := weekly()
	if len(friday) == 0 {
		t.Fatal("nothing to buy every week")
	}
	for _, r := range friday {
		ama.tick("2026-12-28", r["id"].(string), r["amount"].(float64), "2027-01-01")
	}
	a.at("2027-01-04T08:00:00Z")
	if left := weekly(); len(left) > 0 {
		t.Errorf("on Monday it asks for %d things they bought on Friday: %v", len(left), left[0])
	}
	a.at("2027-01-07T08:00:00Z") // the day before they go again
	if again := weekly(); len(again) != len(friday) {
		t.Errorf("before the next shop it asks for %d things, want %d", len(again), len(friday))
	}
}

// Where nothing suited both, the one who still eats then gets a meal once the other stops, and so do both when they part.
func TestEmptyMealFillsWhenTimesChange(t *testing.T) {
	a := newApp(t)
	a.at("2027-01-01T08:00:00Z")
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.oneKitchen(ama, kofi)
	ama.meals()
	db, err := sql.Open("sqlite", a.path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	empty := func(time string) {
		if _, err := db.ExecContext(t.Context(), "UPDATE planned_meals SET meal_id = NULL WHERE time_id = ? AND on_date = '2027-01-03'", time); err != nil {
			t.Fatal(err)
		}
	}
	empty("dinner")
	kofi.want(200, "PATCH", "/v1/meals/settings", obj{"meal_times": timesNamed("breakfast", "lunch")})
	if got := ama.meals().planned("2027-01-03", "dinner")["meal_id"]; got == nil {
		t.Errorf("dinner is still empty")
	}
	empty("lunch")
	kofi.want(200, "POST", "/v1/kitchen/leave", nil)
	for _, p := range []person{ama, kofi} {
		if got := p.meals().planned("2027-01-03", "lunch")["meal_id"]; got == nil {
			t.Errorf("lunch is still empty for %s", p.email)
		}
	}
}

// Somebody who joins or leaves doesn't change what was eaten before.
func TestPastDaysWhenSomeoneJoinsOrLeaves(t *testing.T) {
	a := newApp(t)
	a.at("2026-12-28T08:00:00Z")
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.oneKitchen(ama, kofi)
	ama.want(200, "PATCH", "/v1/market", obj{"shop_for": "two"})
	took := func(p person, when string) map[string]float64 {
		t.Helper()
		m, err := a.store.Market(t.Context(), p.id, when)
		if err != nil {
			t.Fatal(err)
		}
		return m.Past()["2026-12-29"]
	}
	ama.tick("two", "groundnut_paste", 1, "2026-12-28")
	a.at("2027-01-04T08:00:00Z")
	both := took(ama, "2027-01-04")
	if len(both) == 0 {
		t.Fatal("that day took nothing")
	}
	kofi.want(200, "POST", "/v1/kitchen/leave", nil)
	for _, p := range []person{ama, kofi} {
		if got := took(p, "2027-01-04"); !maps.Equal(got, both) {
			t.Errorf("after leaving, %s's day took %v, want %v", p.email, got, both)
		}
	}
	ama.want(200, "PUT", "/v1/kitchen/ask", nil)
	kofi.want(200, "POST", "/v1/kitchen/join", nil)
	if got := took(ama, "2027-01-04"); !maps.Equal(got, both) {
		t.Errorf("after joining again the day took %v, want %v", got, both)
	}
}

// When the freezer goes, the meat in it goes too, so the lists ask for it again when it is needed.
func TestMeatAfterTheFreezerIsGone(t *testing.T) {
	a := newApp(t)
	a.at("2026-12-28T08:00:00Z")
	ama := a.add("Ama", "Africa/Accra")
	ama.want(200, "PATCH", "/v1/market", obj{"shop_for": "month", "has_freezer": true})
	ama.plansOnly(28, "goat_light_soup")
	ama.tick("month", "goat", ama.market().row("month", "goat")["amount"].(float64), "2026-12-28")
	a.at("2027-01-06T08:00:00Z")
	if r := ama.market().row("month", "goat"); r["bought"] != r["amount"] {
		t.Fatalf("with a freezer: %v", r)
	}
	ama.want(200, "PATCH", "/v1/market", obj{"has_freezer": false})
	if r := ama.market().row("month", "goat"); r == nil || r["weekly"] != true || r["bought"] != nil && r["bought"].(float64) > 0 {
		t.Errorf("without one: %v", r)
	}
}
