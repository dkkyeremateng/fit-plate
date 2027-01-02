package httpapi

import (
	"slices"
	"testing"
)

func (p person) out(date string, out, both bool, times ...string) answer {
	p.t.Helper()
	return p.want(200, "PUT", "/v1/meals/out/"+date, obj{"time_ids": times, "out": out, "both": both})
}

// less lists how much smaller the days from a Monday are.
func (a answer) less() (list []float64) {
	a.t.Helper()
	for _, w := range a.list("weeks") {
		for _, d := range w.(obj)["days"].([]any) {
			list = append(list, d.(obj)["less_kcal"].(float64))
		}
	}
	return list
}

func total(list []float64) (sum float64) {
	for _, x := range list {
		sum += x
	}
	return sum
}

func TestEatingOut(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra") // Monday 2 March 2026
	ama.sets(obj{"health_condition": false})
	ama.want(200, "PUT", "/v1/meals/calories", body("hold", 70))
	before := ama.meals()
	same(t, "never at first", before.list("settings", "usual_out"), []any{})
	same(t, "nothing smaller", total(before.less()), 0.0)

	got := ama.out("2026-03-07", true, false, "dinner")
	sat := got.planned("2026-03-07", "dinner")
	if sat["meal_id"] != nil || sat["plate"] != nil {
		t.Errorf("still planned: %v", sat)
	}
	same(t, "what it counts as", sat["out"], obj{"kcal": 1400.0, "known": false})
	if n := total(got.less()); n < 300 || n > 900 {
		t.Errorf("the other meals of the week give up %.0f: %v", n, got.less())
	}
	rest := func(a answer) []string {
		return only(a.names(), func(date, time string) bool { return date != "2026-03-07" || time != "dinner" })
	}
	same(t, "no other meal changes", rest(got), rest(before))

	// What they had counts from then on.
	ama.want(204, "PUT", "/v1/meals/logs/"+testID(1), with(ate("2026-03-02", "lunch", "Kenkey"), "kcal", 2500))
	same(t, "a big lunch at home changes nothing", ama.meals().less(), got.less())
	a.at("2026-03-07T21:00:00Z")
	log := with(ate("2026-03-07", "dinner", "Jollof at a party"), "kcal", 2400)
	ama.want(204, "PUT", "/v1/meals/logs/"+testID(2), log)
	after := ama.meals()
	same(t, "from the log", after.planned("2026-03-07", "dinner")["out"], obj{"kcal": 2400.0, "known": true})
	same(t, "the days before stay", after.less()[:5], got.less()[:5])
	if total(after.less()[6:]) <= total(got.less()[6:]) {
		t.Errorf("more to make up after it: %v, was %v", after.less(), got.less())
	}
	for _, goal := range []string{"gain"} {
		ama.want(200, "PUT", "/v1/meals/calories", body(goal, 70))
		same(t, "nothing gets smaller for "+goal, total(ama.meals().less()), 0.0)
	}
	ama.want(200, "PUT", "/v1/meals/calories", body("hold", 52)) // a BMI of 19
	same(t, "nor near a low weight", total(ama.meals().less()), 0.0)
	ama.want(200, "PUT", "/v1/meals/calories", body("hold", 70))
	ama.sets(obj{"health_condition": true})
	same(t, "nor with a health condition", total(ama.meals().less()), 0.0)
	ama.sets(obj{"health_condition": false})
	ama.want(200, "DELETE", "/v1/meals/calories", nil)
	same(t, "nor without a target", total(ama.meals().less()), 0.0)

	// At home after all: something is planned again.
	ama.out("2026-03-08", true, false, "breakfast", "lunch", "dinner")
	home := ama.out("2026-03-08", false, false, "breakfast", "lunch")
	if home.planned("2026-03-08", "lunch")["meal_id"] == nil || home.planned("2026-03-08", "dinner")["out"] == nil {
		t.Error("lunch is at home, dinner isn't")
	}

	for _, bad := range []struct {
		date string
		in   obj
		code int
	}{
		{"2026-03-06", obj{"time_ids": []string{"dinner"}, "out": true}, 404},
		{"2026-06-06", obj{"time_ids": []string{"dinner"}, "out": true}, 404},
		{"2026-03-08", obj{"time_ids": []string{"snack_am"}, "out": true}, 422},
		{"2026-03-08", obj{"time_ids": []string{"dinner"}, "out": true, "both": true}, 422},
	} {
		ama.want(bad.code, "PUT", "/v1/meals/out/"+bad.date, bad.in)
	}
}

func TestEatingOutEveryWeek(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	usual := []obj{{"time_id": "dinner", "days": []int{6, 5}}, {"time_id": "lunch", "days": []int{}}}
	got := ama.sets(obj{"usual_out": usual})
	same(t, "kept", got.list("settings", "usual_out"), []any{obj{"time_id": "dinner", "days": []any{5.0, 6.0}}})
	for _, day := range []string{"2026-03-06", "2026-03-07", "2026-03-13", "2026-03-14"} {
		if got.planned(day, "dinner")["out"] == nil {
			t.Errorf("home on %s", day)
		}
	}
	got = ama.out("2026-03-07", false, false, "dinner")
	if x := got.planned("2026-03-07", "dinner"); x["out"] != nil || x["meal_id"] == nil {
		t.Errorf("home once: %v", x)
	}
	if got.planned("2026-03-14", "dinner")["out"] == nil {
		t.Error("only that week")
	}
	again := ama.want(200, "POST", "/v1/meals/plan", obj{"monday": "2026-03-02", "how": "again"})
	if again.planned("2026-03-06", "dinner")["meal_id"] != nil {
		t.Error("a new plan keeps the day out")
	}
	// What is over stays when the habit changes.
	a.at("2026-03-07T09:00:00Z")
	got = ama.sets(obj{"usual_out": []obj{}})
	if got.planned("2026-03-06", "dinner")["out"] == nil || got.planned("2026-03-13", "dinner")["out"] != nil || got.planned("2026-03-13", "dinner")["meal_id"] == nil {
		t.Error("yesterday was out, next Friday is at home")
	}
	got = ama.sets(obj{"usual_out": []obj{{"time_id": "lunch", "days": []int{5}}}})
	if got.planned("2026-03-06", "lunch")["out"] != nil || got.planned("2026-03-13", "lunch")["out"] == nil {
		t.Error("yesterday's lunch wasn't out")
	}
	for _, bad := range [][]obj{{{"time_id": "snack_am", "days": []int{1}}}, {{"time_id": "lunch", "days": []int{1, 1}}}, {{"time_id": "lunch", "days": []int{1}}, {"time_id": "lunch", "days": []int{2}}}} {
		ama.refused(422, "invalid", "PATCH", "/v1/meals/settings", obj{"usual_out": bad}, "usual_out")
	}
}

// Nothing is bought, cooked or thawed for a meal out, and for one person when only the other is there.
func TestEatingOutInTheKitchen(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, true)
	ama.want(200, "PUT", "/v1/kitchen/ask", nil)
	kofi.want(200, "POST", "/v1/kitchen/join", nil)
	ama.plansOnly(14, "red_red")
	beans := func() float64 {
		r := ama.market().row("week", "beans")
		if r == nil {
			return 0
		}
		return r["amount"].(float64)
	}
	all := beans()
	got := ama.out("2026-03-05", true, false, "breakfast", "lunch", "dinner")
	x := got.planned("2026-03-05", "dinner")
	if x["out"] == nil || x["partner_out"] != false || x["meal_id"] != "red_red" || x["partner_plate"] == nil {
		t.Errorf("she is out, he isn't: %v", x)
	}
	y := kofi.meals().planned("2026-03-05", "dinner")
	if y["out"] != nil || y["partner_out"] != true || y["plate"] == nil || y["partner_plate"] != nil {
		t.Errorf("how he sees it: %v", y)
	}
	one := beans()
	if one >= all {
		t.Errorf("as many beans for one: %v, was %v", one, all)
	}
	got = kofi.out("2026-03-06", true, true, "breakfast", "lunch", "dinner")
	if z := ama.meals().planned("2026-03-06", "dinner"); z["out"] == nil || z["partner_out"] != true || z["meal_id"] != nil {
		t.Errorf("both are out: %v", z)
	}
	if none := beans(); none >= one {
		t.Errorf("as many beans for nobody: %v, was %v", none, one)
	}
	ama.want(200, "PUT", "/v1/partner/sharing", obj{"workouts": false, "weight": false, "meals": true, "log_for_me": false})
	day := kofi.want(200, "GET", "/v1/partner/meals", nil).list("days", 3, "meals")
	same(t, "he only sees that she is out", day[2], obj{"time_name": "Dinner", "meal_id": nil, "name": "Eating out"})

	// On his own again he gets something where they were both out, unless he still is.
	ama.out("2026-03-06", false, false, "breakfast", "lunch", "dinner")
	got = kofi.want(200, "POST", "/v1/kitchen/leave", nil)
	if got.planned("2026-03-06", "dinner")["out"] == nil || got.planned("2026-03-06", "dinner")["meal_id"] != nil {
		t.Error("he is still out on Friday")
	}
	if ama.meals().planned("2026-03-06", "dinner")["meal_id"] == nil {
		t.Error("she is home then")
	}
}

func TestEatingOutAndPots(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	ama.cooks(3, "2026-03-02")
	got := ama.meals()
	if got.cookedOn("2026-03-04", "dinner") != "2026-03-02" {
		t.Skip("no pot for three days in this plan")
	}
	got = ama.out("2026-03-02", true, false, "dinner") // the day it would be cooked
	if on := got.cookedOn("2026-03-04", "dinner"); on == "2026-03-02" {
		t.Errorf("cooked on a day nobody has it: %s", on)
	}
	for _, p := range got.list("pots") {
		for _, u := range p.(obj)["uses"].([]any) {
			if u.(obj)["date"] == "2026-03-02" && u.(obj)["time_id"] == "dinner" {
				t.Error("the pot still feeds the meal out")
			}
		}
	}
	// A bigger shop has no food for days out either, and does not count them as days it knows nothing of.
	ama.want(200, "PATCH", "/v1/market", obj{"shop_for": "month"})
	need := func() map[string]float64 {
		list := map[string]float64{}
		for _, r := range ama.market().marketList("month")["rows"].([]any) {
			if x := r.(obj); x["weekly"] != true {
				list[x["id"].(string)] += x["amount"].(float64)
			}
		}
		return list
	}
	before := need()
	ama.sets(obj{"usual_out": []obj{{"time_id": "breakfast", "days": []int{7}}, {"time_id": "lunch", "days": []int{7}}, {"time_id": "dinner", "days": []int{7}}}})
	after, less := need(), 0
	for id, n := range before {
		if after[id] > n+0.01 {
			t.Errorf("more %s with every Sunday out: %v, was %v", id, after[id], n)
		} else if after[id] < n {
			less++
		}
	}
	if less < 3 {
		t.Errorf("as much food with every Sunday out: %v, was %v", after, before)
	}
}

func TestLoggedOut(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	ama.meals()
	a.at("2026-03-03T09:00:00Z")
	late := with(ate("2026-03-02", "dinner", "Chop bar"), "out", true)
	ama.want(204, "PUT", "/v1/meals/logs/"+testID(1), late)
	same(t, "said a day later", ama.meals().planned("2026-03-02", "dinner")["out"], obj{"kcal": 500.0, "known": true})
	ama.want(204, "PUT", "/v1/meals/logs/"+testID(1), with(late, "out", false))
	same(t, "and taken back", ama.meals().planned("2026-03-02", "dinner")["out"], nil)
	planned := ama.meals().planned("2026-03-03", "lunch")["meal_id"]
	had := with(with(ate("2026-03-03", "lunch", "Waakye"), "planned", true), "meal_id", planned)
	ama.refused(422, "invalid", "PUT", "/v1/meals/logs/"+testID(2), with(had, "out", true), "out")
	ama.want(204, "PUT", "/v1/meals/logs/"+testID(2), had)
	same(t, "it was at home already", ama.out("2026-03-03", true, false, "lunch").planned("2026-03-03", "lunch")["out"], nil)
	if !slices.Contains(ama.out("2026-03-03", true, false, "dinner").names(), "2026-03-03 dinner ") {
		t.Error("the one later that day can still be out")
	}
}
