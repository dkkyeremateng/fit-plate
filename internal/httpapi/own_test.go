package httpapi

import (
	"bytes"
	"image/jpeg"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"
)

func but(o obj, change obj) obj {
	out := obj{}
	for k, v := range o {
		out[k] = v
	}
	for k, v := range change {
		if out[k] = v; v == nil {
			delete(out, k)
		}
	}
	return out
}

var (
	abemudro = obj{"name": "Abemudro", "category": "Dry Goods & Oils", "count": "tbsp", "has": []string{"soya"}, "like": "groundnuts", "grams": 15, "keep": obj{"place": "cupboard", "days": 28}}
	kpanla   = obj{"name": "Kpanla", "category": "Proteins", "count": "piece", "raw": "fish", "has": []string{"fish"}, "like": "tilapia", "grams": 150}
)

func ourStew(foods ...obj) obj {
	return obj{"name": "Our stew", "suits": "main", "serves": 4, "foods": foods, "side": "rice", "steps": []string{"Fry the onions.", "Add the rest."}, "minutes": 40, "planned": true}
}

func in(food string, amount float64) obj { return obj{"food": food, "amount": amount} }

func (p person) addFood(n int, food obj) answer {
	p.t.Helper()
	return p.want(200, "PUT", "/v1/kitchen/foods/"+testID(n), food)
}

func (p person) addMeal(n int, meal obj) answer {
	p.t.Helper()
	return p.want(200, "PUT", "/v1/kitchen/meals/"+testID(n), meal)
}

// ownIDs lists what a kitchen added.
func (a answer) ownIDs() (list []string) {
	a.t.Helper()
	for _, kind := range []string{"food", "meal"} {
		for _, x := range a.list("own", kind+"s") {
			list = append(list, x.(obj)[kind].(obj)["name"].(string))
		}
	}
	return list
}

func TestOwnFood(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	same(t, "nothing yet", ama.meals().get("own"), obj{"foods": []any{}, "meals": []any{}})
	got := ama.addFood(1, abemudro)
	same(t, "in the library's words", got.get("own", "foods", 0, "food", "unit"), []any{"tbsp", "tbsp"})
	same(t, "with values", got.num("own", "foods", 0, "food", "per", "grams"), 15.0)
	same(t, "and as she typed it", got.get("own", "foods", 0, "typed", "like"), "groundnuts")
	ama.addFood(1, but(abemudro, obj{"name": "Abemudro balls"}))
	same(t, "changed, not twice", ama.meals().ownIDs(), []string{"Abemudro balls"})
	same(t, "nobody else has it", kofi.meals().ownIDs(), []string(nil))

	for field, change := range map[string]obj{
		"name": {"name": "Eggs"}, "like": {"like": testID(1)}, "grams": {"grams": nil}, "keep": {"keep": nil}, "has": {"has": []string{"stones"}}, "count": {"count": "olonka"}, "raw": {"raw": "fish"},
		"packet.kcal": {"like": nil, "packet": obj{"kcal": 800, "protein": 10, "fat": 5, "carbs": 28}}, "every_weeks": {"every_weeks": 4},
	} {
		ama.refused(422, "invalid", "PUT", "/v1/kitchen/foods/"+testID(2), but(abemudro, change), field)
	}
	ama.refused(422, "invalid", "PUT", "/v1/kitchen/foods/2", abemudro, "id")
	ama.refused(400, "bad_request", "PUT", "/v1/kitchen/foods/"+testID(2), but(abemudro, obj{"id": testID(2)}))

	// A food in a meal stays until it is out of there.
	ama.addMeal(3, ourStew(in(testID(1), 4), in("tomatoes", 6)))
	if title := ama.refused(409, "in_a_meal", "DELETE", "/v1/kitchen/foods/"+testID(1), nil).str("title"); !strings.Contains(title, "Our stew") {
		t.Error(title)
	}
	ama.refused(409, "id_taken", "PUT", "/v1/kitchen/foods/"+testID(3), kpanla)
	ama.refused(409, "id_taken", "PUT", "/v1/kitchen/meals/"+testID(1), ourStew(in("tomatoes", 1)))
	ama.refused(404, "not_found", "DELETE", "/v1/kitchen/foods/"+testID(3), nil)
	ama.want(200, "DELETE", "/v1/kitchen/meals/"+testID(1), nil)
	same(t, "a meal's address doesn't delete a food", ama.meals().ownIDs(), []string{"Abemudro balls", "Our stew"})
	ama.addMeal(3, ourStew(in("tomatoes", 6)))
	same(t, "gone", ama.want(200, "DELETE", "/v1/kitchen/foods/"+testID(1), nil).ownIDs(), []string{"Our stew"})
	ama.want(200, "DELETE", "/v1/kitchen/foods/"+testID(1), nil)
}

func TestOwnMeal(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	ama.addFood(1, kpanla)
	got := ama.addMeal(2, ourStew(in(testID(1), 4), in("tomatoes", 8), in("onions", 2)))
	id := testID(2)
	same(t, "a recipe for two", got.get("own", "meals", 0, "meal", "ingredients", 1), obj{"food": "tomatoes", "amount": 4.0})
	same(t, "as she typed it", got.get("own", "meals", 0, "typed", "foods", 1), obj{"food": "tomatoes", "amount": 8.0})
	if got.num("sizes", id, "plates", "main", "kcal") < 200 {
		t.Errorf("her plate: %v", got.get("sizes", id))
	}
	for field, change := range map[string]obj{"name": {"name": "Aboboi & Gari"}, "foods": {"foods": []obj{in("stones", 1)}}, "side": {"side": "jollof"}, "serves": {"serves": 0}, "minutes": {"minutes": 0}, "suits": {"suits": "tea"}, "look": {"look": id}} {
		ama.refused(422, "invalid", "PUT", "/v1/kitchen/meals/"+testID(3), but(ourStew(in("tomatoes", 1)), change), field)
	}
	kofi.refused(422, "invalid", "PUT", "/v1/kitchen/meals/"+testID(3), ourStew(in(testID(1), 1)), "foods") // that food is hers

	// Chosen, logged, and gone again.
	ama.want(200, "PUT", "/v1/meals/plan/2026-03-05/dinner", obj{"meal_id": id})
	kofi.meals()
	kofi.refused(422, "invalid", "PUT", "/v1/meals/plan/2026-03-05/dinner", obj{"meal_id": id}, "meal_id")
	ama.want(204, "PUT", "/v1/meals/logs/"+testID(9), but(ate("2026-03-02", "lunch", "Our stew"), obj{"meal_id": id}))
	got = ama.sets(obj{"avoid": []string{"fish"}})
	same(t, "her own fish counts", got.get("sizes", id, "misfit"), obj{"why": "avoided", "foods": []any{"fish"}})
	if slices.ContainsFunc(got.names(), func(x string) bool { return strings.HasSuffix(x, id) }) {
		t.Error("still planned for someone who avoids fish")
	}
	ama.sets(obj{"avoid": []string{}})
	ama.want(200, "PUT", "/v1/meals/plan/2026-03-05/dinner", obj{"meal_id": id})
	before := ama.meals()
	got = ama.want(200, "DELETE", "/v1/kitchen/meals/"+id, nil)
	for i, name := range got.names() {
		if was := before.names()[i]; strings.HasSuffix(name, id) || strings.HasSuffix(name, " ") || !strings.HasSuffix(was, id) && was != name {
			t.Errorf("%s became %s", was, name)
		}
	}
	same(t, "what she had stays", got.get("logs", 0, "name"), "Our stew")

	// Something whose values nobody knows.
	ama.addFood(4, but(abemudro, obj{"like": nil, "grams": nil}))
	got = ama.addMeal(5, but(ourStew(in(testID(4), 2), in("tomatoes", 4)), obj{"name": "A guess"}))
	same(t, "it says which", got.get("own", "meals", 0, "meal", "unknown"), []any{testID(4)})
	same(t, "and is never planned by itself", got.get("own", "meals", 0, "meal", "only_chosen"), true)
	ama.sets(obj{"health_condition": false})
	same(t, "nor said to fit a plan", ama.sets(obj{"eating_plans": []string{"protein"}}).get("sizes", testID(5), "misfit", "why"), "unknown")
}

func TestOwnPhoto(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	path := "/v1/kitchen/meals/" + testID(1) + "/photo"
	if got := ama.sendPhoto(path, picture(t, 100)); got.Status != 404 {
		t.Errorf("before the meal: %d", got.Status)
	}
	same(t, "no photo", ama.addMeal(1, ourStew(in("tomatoes", 4))).get("own", "meals", 0, "photo"), nil)
	got := ama.sendPhoto(path, picture(t, 100))
	tag := got.str("own", "meals", 0, "photo")
	raw := ama.want(200, "GET", path, nil)
	if tag == "" || bytes.Contains(raw.Raw, []byte("GPS")) {
		t.Error("the place is still in it, or it has no tag")
	}
	if _, err := jpeg.Decode(bytes.NewReader(raw.Raw)); err != nil {
		t.Error(err)
	}
	r := httptest.NewRequest("GET", path, nil)
	r.Header.Set("Authorization", "Bearer "+ama.token)
	r.Header.Set("If-None-Match", `"`+tag+`"`)
	same(t, "the newest again", ama.send(r).Status, 304)
	kofi.refused(404, "not_found", "GET", path, nil)
	if got := ama.sendPhoto(path, []byte("GIF89a")); got.Status != 422 {
		t.Errorf("something else: %d", got.Status)
	}
	same(t, "it stays when the meal changes", ama.addMeal(1, but(ourStew(in("tomatoes", 4)), obj{"name": "New name"})).get("own", "meals", 0, "photo"), tag)
	same(t, "gone", ama.want(200, "DELETE", path, nil).get("own", "meals", 0, "photo"), nil)
	ama.refused(404, "not_found", "GET", path, nil)
}

func TestOwnTogether(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, true)
	ama.addFood(1, kpanla)
	ama.addMeal(2, ourStew(in(testID(1), 4)))
	ama.sendPhoto("/v1/kitchen/meals/"+testID(2)+"/photo", picture(t, 100))
	kofi.addMeal(3, but(ourStew(in("beans", 2)), obj{"name": "His beans"}))

	// Sharing the names of planned meals gives a name, and nothing else of it.
	ama.want(200, "PUT", "/v1/partner/sharing", obj{"workouts": false, "weight": false, "meals": true, "log_for_me": false})
	ama.want(200, "PUT", "/v1/meals/plan/2026-03-02/lunch", obj{"meal_id": testID(2)})
	theirs := kofi.want(200, "GET", "/v1/partner/meals", nil)
	same(t, "its name", theirs.get("days", 0, "meals", 1), obj{"time_name": "Lunch", "meal_id": testID(2), "name": "Our stew"})
	same(t, "not in his kitchen", kofi.meals().ownIDs(), []string{"His beans"})
	kofi.refused(404, "not_found", "GET", "/v1/kitchen/meals/"+testID(2)+"/photo", nil)

	ama.want(200, "PUT", "/v1/kitchen/ask", nil)
	both := kofi.want(200, "POST", "/v1/kitchen/join", nil)
	want := []string{"Kpanla", "His beans", "Our stew"}
	sorted := func(a answer) []string { return slices.Sorted(slices.Values(a.ownIDs())) }
	same(t, "together", sorted(both), slices.Sorted(slices.Values(want)))
	same(t, "for her too", sorted(ama.meals()), slices.Sorted(slices.Values(want)))
	kofi.want(200, "GET", "/v1/kitchen/meals/"+testID(2)+"/photo", nil)
	same(t, "it says if it suits the other", both.get("sizes", testID(2), "suits_partner"), true)

	// Apart again. Each has everything, and changes only their own.
	a.later(time.Minute)
	ama.want(200, "POST", "/v1/kitchen/leave", nil)
	same(t, "she has it all", sorted(ama.meals()), slices.Sorted(slices.Values(want)))
	ama.want(200, "GET", "/v1/kitchen/meals/"+testID(2)+"/photo", nil)
	kofi.addMeal(2, but(ourStew(in(testID(1), 4)), obj{"name": "His version"}))
	ama.want(200, "DELETE", "/v1/kitchen/meals/"+testID(3), nil)
	same(t, "his", sorted(kofi.meals()), []string{"His beans", "His version", "Kpanla"})
	same(t, "hers", sorted(ama.meals()), []string{"Kpanla", "Our stew"})

	// Together once more: the newest of each stays.
	kofi.want(200, "PUT", "/v1/kitchen/ask", nil)
	same(t, "the newest", sorted(ama.want(200, "POST", "/v1/kitchen/join", nil)), []string{"His beans", "His version", "Kpanla"})

	if there := strings.Join(a.find("His version", "Kpanla"), " "); !strings.Contains(there, "kitchen_own.doc") {
		t.Errorf("the search doesn't find own foods: %s", there)
	}
	ama.want(204, "POST", "/v1/me/delete", obj{"password": password})
	same(t, "he keeps them", len(kofi.meals().ownIDs()), 3)
	kofi.want(204, "POST", "/v1/me/delete", obj{"password": password})
	if left := a.find("His version", "Kpanla", "His beans"); len(left) > 0 {
		t.Errorf("still there after deleting both accounts: %v", left)
	}
}

func TestOwnOnTheMarket(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	ama.want(200, "PUT", "/v1/meals/calories", obj{"kcal": 2000})
	ama.addFood(1, but(abemudro, obj{"category": "Greens & Veg", "count": "bunch", "keep": obj{"place": "fridge", "days": 7}}))
	ama.addFood(2, kpanla)
	butter := obj{"name": "Shea butter", "category": "Basics", "count": "tbsp", "has": []string{}, "packet": obj{"kcal": 880, "protein": 0, "fat": 98, "carbs": 0}, "grams": 14}
	ama.addFood(3, but(butter, obj{"every_weeks": 4}))
	ama.addFood(4, but(butter, obj{"name": "Abemudro powder"}))
	stew := but(ourStew(in(testID(1), 4), in(testID(2), 4), in(testID(3), 4), in(testID(4), 4), in("honey", 8)), obj{"side": nil})
	ama.addMeal(5, stew)
	ama.plansOnly(14, testID(5))

	got := ama.market()
	week := got.row("week", testID(1))
	if week == nil || week["amount"].(float64) < 14 || week["amount"].(float64) > 42 {
		t.Fatalf("bunches for 21 meals of half to two portions: %v", week)
	}
	fish := 0
	for _, r := range got.marketList("week")["rows"].([]any) {
		if row := r.(obj); row["id"] == testID(2) {
			fish++
			if row["cook_by"] == nil && row["buy_on"] == nil {
				t.Errorf("no day to cook the fish by: %v", row)
			}
		}
	}
	if fish < 3 { // raw fish keeps for two days
		t.Errorf("%d trips for fish", fish)
	}
	same(t, "a basic she buys every four weeks: one pack, however much she cooks with", got.row("week", testID(3))["amount"], 1.0)
	if row := got.row("week", testID(4)); row == nil || row["amount"].(float64) < 14 {
		t.Errorf("a basic that is only bought when a meal needs it: %v", row)
	}
	same(t, "honey is a kitchen basic now, by the bottle", got.row("week", "honey")["amount"], 1.0)

	// Raw fish is raw fish, whoever added it.
	ama.refused(422, "invalid", "PUT", "/v1/market/keeps/"+testID(2), obj{"place": "fridge", "days": 7}, "days")
	ama.refused(422, "invalid", "PUT", "/v1/market/keeps/"+testID(2), obj{"place": "cupboard", "days": 28}, "place")
	kept := ama.want(200, "PUT", "/v1/market/keeps/"+testID(1), obj{"place": "fridge", "days": 14})
	same(t, "her choice", kept.get("keeps", 0, "food_id"), testID(1))
	same(t, "a tick", ama.tick("2026-03-02", testID(1), week["amount"].(float64), "2026-03-02").row("week", testID(1))["bought"], week["amount"])
	ama.want(200, "PUT", "/v1/market/basics/"+testID(3), obj{"every_weeks": 0})

	// A deleted food leaves nothing behind.
	ama.want(200, "DELETE", "/v1/kitchen/meals/"+testID(5), nil)
	for _, n := range []int{1, 2, 3, 4} {
		ama.want(200, "DELETE", "/v1/kitchen/foods/"+testID(n), nil)
	}
	if raw := string(ama.market().Raw); strings.Contains(raw, testID(1)[:30]) {
		t.Errorf("still on the market: %s", raw)
	}
	if left := a.find(testID(1), testID(3)); len(left) > 0 {
		t.Errorf("still saved: %v", left)
	}
	ama.refused(404, "not_found", "DELETE", "/v1/market/keeps/"+testID(1), nil)
}

// at gives the meal of one time in a plan.
func (a answer) at(day, time string) string {
	a.t.Helper()
	for _, x := range a.names() {
		if id, ok := strings.CutPrefix(x, day+" "+time+" "); ok {
			return id
		}
	}
	return "nothing"
}

func TestInsteadOfAMeal(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-04T12:00:00Z")
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	const old = "kontomire_agushi"
	ama.meals()
	plan := func(day, time string) {
		t.Helper()
		ama.want(200, "PUT", "/v1/meals/plan/"+day+"/"+time, obj{"meal_id": old})
	}
	mine := but(ourStew(in("kontomire", 1), in("agushi", 0.25), in("shrimps", 100)), obj{"name": "Kontomire, my way", "side": "plantain", "from": old, "instead": true})
	plan("2026-03-04", "lunch")
	plan("2026-03-04", "dinner")
	plan("2026-03-06", "dinner")
	plan("2026-03-11", "lunch")
	ama.want(204, "PUT", "/v1/meals/logs/"+testID(9), but(ate("2026-03-04", "lunch", "Kontomire"), obj{"meal_id": old}))

	for field, change := range map[string]obj{"from": {"from": "stones"}, "instead": {"from": nil}} {
		ama.refused(422, "invalid", "PUT", "/v1/kitchen/meals/"+testID(1), but(mine, change), field)
	}
	ama.refused(422, "invalid", "PUT", "/v1/kitchen/meals/"+testID(1), but(mine, obj{"from": testID(1)}), "from")

	// Kept next to it, nothing changes yet.
	got := ama.addMeal(1, but(mine, obj{"instead": nil}))
	same(t, "both", got.at("2026-03-06", "dinner"), old)
	got = ama.addMeal(1, mine)
	same(t, "it says so", got.get("own", "meals", 0, "typed", "instead"), true)
	same(t, "she had it already", got.at("2026-03-04", "lunch"), old)
	for _, x := range [][2]string{{"2026-03-04", "dinner"}, {"2026-03-06", "dinner"}, {"2026-03-11", "lunch"}} {
		same(t, x[0]+" "+x[1], got.at(x[0], x[1]), testID(1))
	}
	// Someone can still choose ours for a day, and a later change to hers leaves that alone.
	plan("2026-03-07", "dinner")
	same(t, "chosen again", ama.addMeal(1, but(mine, obj{"minutes": 45})).at("2026-03-07", "dinner"), old)
	same(t, "nobody else", kofi.meals().ownIDs(), []string(nil))

	// Without it, ours comes back.
	got = ama.want(200, "DELETE", "/v1/kitchen/meals/"+testID(1), nil)
	same(t, "back", []string{got.at("2026-03-04", "dinner"), got.at("2026-03-06", "dinner"), got.at("2026-03-11", "lunch")}, []string{old, old, old})
}

func TestInsteadForTwo(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, true)
	ama.want(200, "PUT", "/v1/kitchen/ask", nil)
	kofi.want(200, "POST", "/v1/kitchen/join", nil)
	const old = "kontomire_agushi"
	mine := but(ourStew(in("kontomire", 1), in("tomatoes", 4), in("eggs", 4)), obj{"name": "Kontomire, our way", "from": old, "instead": true})
	kofi.sets(obj{"avoid": []string{"eggs"}})
	ama.want(200, "PUT", "/v1/meals/plan/2026-03-05/dinner", obj{"meal_id": old})
	same(t, "not on the plate of someone who avoids eggs", ama.addMeal(1, mine).at("2026-03-05", "dinner"), old)
	ama.want(200, "DELETE", "/v1/kitchen/meals/"+testID(1), nil)
	kofi.sets(obj{"avoid": []string{}})
	ama.want(200, "PUT", "/v1/meals/plan/2026-03-05/dinner", obj{"meal_id": old})
	ama.addMeal(1, mine)
	same(t, "for both", kofi.meals().at("2026-03-05", "dinner"), testID(1))

	// Something he avoids gets into it later, or into a food that is in it.
	kofi.sets(obj{"avoid": []string{"groundnuts"}})
	same(t, "still fine", kofi.meals().at("2026-03-05", "dinner"), testID(1))
	got := ama.addMeal(1, but(mine, obj{"foods": []obj{in("kontomire", 1), in("groundnut_paste", 0.25)}}))
	same(t, "ours comes back", got.at("2026-03-05", "dinner"), old)
}

func TestInsteadLeavesWhatIsCooked(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-03T08:00:00Z")
	ama := a.add("Ama", "Africa/Accra")
	const old = "kontomire_agushi"
	ama.meals()
	ama.cooks(3, "2026-03-03")
	ama.want(200, "PUT", "/v1/meals/plan/2026-03-03/dinner", obj{"meal_id": old, "whole_pot": true})
	for _, day := range []string{"2026-03-04", "2026-03-06"} {
		ama.want(200, "PUT", "/v1/meals/plan/"+day+"/dinner", obj{"meal_id": old})
	}
	a.at("2026-03-04T08:00:00Z")
	same(t, "from yesterday's pot", ama.meals().cookedOn("2026-03-04", "dinner"), "2026-03-03")
	got := ama.addMeal(1, but(ourStew(in("kontomire", 1), in("eggs", 4)), obj{"name": "Kontomire, my way", "from": old, "instead": true, "ahead": 3}))
	same(t, "that is in the fridge", got.at("2026-03-04", "dinner"), old)
	same(t, "the next pot is hers", got.at("2026-03-06", "dinner"), testID(1))
}

// What someone buys ready: a name, when they have it and its label. No pot, no steps.
func TestBoughtReady(t *testing.T) {
	a := newApp(t)
	p, _ := a.paints("gemini", 10)
	a.at("2026-03-04T12:00:00Z")
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	ama.want(200, "PUT", "/v1/meals/calories", obj{"kcal": 2000})
	label := obj{"kcal": 42, "protein": 0, "fat": 0, "carbs": 10.6}
	ready := obj{"values": label, "size": 330, "has": []string{}, "keep": obj{"place": "cupboard", "days": 28}}
	malt := obj{"name": "Malt", "suits": "snack", "serves": 0, "foods": []obj{}, "steps": []string{}, "minutes": 0, "planned": false, "ready": ready}

	got := ama.addMeal(1, malt)
	meal := got.get("own", "meals", 0, "meal").(obj)
	same(t, "the whole bottle", meal["base"].(obj)["kcal"], 139.0)
	same(t, "ready", meal["ready"], true)
	same(t, "only when chosen", meal["only_chosen"], true)
	same(t, "one of it", got.get("sizes", testID(1), "plates", "snack", "amount"), 1.0)
	same(t, "rounded as on every plate", got.get("sizes", testID(1), "plates", "snack", "kcal"), 140.0)
	same(t, "what to buy", got.get("own", "meals", 0, "food", "name"), "Malt")
	same(t, "what she typed", got.get("own", "meals", 0, "typed", "ready", "size"), 330.0)

	// In her week it is on the list, as one bottle and not as half of one or two.
	ama.want(200, "PUT", "/v1/meals/plan/2026-03-06/dinner", obj{"meal_id": testID(1)})
	same(t, "one to buy", ama.market().row("week", testID(1))["amount"], 1.0)
	ama.want(204, "PUT", logPath(3), but(ate("2026-03-04", nil, "Malt"), obj{"meal_id": testID(1), "kcal": 140}))

	// It isn't an ingredient, and nobody draws it.
	ama.refused(422, "invalid", "PUT", "/v1/kitchen/meals/"+testID(2), ourStew(in(testID(1), 1)), "foods")
	ama.want(200, "PATCH", "/v1/me", obj{"draw_with": "gemini"})
	if sent := ama.sendPhoto("/v1/kitchen/meals/"+testID(1)+"/photo", picture(t, 100)); sent.get("own", "meals", 0, "photo") == nil || sent.get("own", "meals", 0, "drawing") != nil || p.asked() != 0 {
		t.Errorf("its photo: %v", sent.get("own", "meals", 0))
	}
	ama.refused(422, "invalid", "PUT", "/v1/kitchen/meals/"+testID(1)+"/request", nil, "steps")

	// For all of it, or without a label.
	same(t, "a pie", ama.addMeal(2, but(malt, obj{"name": "Meat pie", "ready": but(ready, obj{"size": nil, "has": []string{"beef"}, "values": obj{"kcal": 350, "protein": 9, "fat": 20, "carbs": 33}, "keep": obj{"place": "fridge", "days": 3}})})).get("own", "meals", 1, "meal", "base", "kcal"), 350.0)
	same(t, "nobody knows", ama.addMeal(3, but(malt, obj{"name": "Sobolo", "ready": but(ready, obj{"values": nil})})).get("own", "meals", 2, "meal", "unknown", 0), testID(3))
	for field, change := range map[string]obj{
		"ready.values.kcal":  {"values": but(label, obj{"carbs": 60})},
		"ready.values.carbs": {"values": but(label, obj{"carbs": 160})},
		"ready.size":         {"size": 9000},
		"ready.has":          {"has": []string{"stones"}},
		"ready.keep":         {"keep": obj{"place": "roof", "days": 28}},
	} {
		ama.refused(422, "invalid", "PUT", "/v1/kitchen/meals/"+testID(4), but(malt, obj{"name": "Beer", "ready": but(ready, change)}), field)
	}
	ama.addMeal(4, but(malt, obj{"name": "Beer", "ready": but(ready, obj{"values": obj{"kcal": 42, "protein": 0.3, "fat": 0, "carbs": 3}, "size": 625})})) // alcohol has calories too
	same(t, "nothing of hers", len(kofi.meals().ownIDs()), 0)

	// A deleted one leaves nothing behind.
	ama.tick("2026-03-02", testID(1), 1, "2026-03-04")
	for n := 1; n <= 4; n++ {
		ama.want(200, "DELETE", "/v1/kitchen/meals/"+testID(n), nil)
	}
	if left := a.find(testID(2), testID(4)); len(left) > 0 {
		t.Errorf("still saved: %v", left)
	}
	if raw := string(ama.market().Raw); strings.Contains(raw, testID(1)) {
		t.Errorf("still on the market: %s", raw)
	}
}
