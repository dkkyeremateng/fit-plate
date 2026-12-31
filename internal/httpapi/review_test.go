package httpapi

import (
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"fitplate/internal/store"
)

func (p person) review() answer { p.t.Helper(); return p.want(200, "GET", "/v1/review", nil) }

func (p person) asks(kind string, n int) answer {
	p.t.Helper()
	return p.want(200, "PUT", "/v1/kitchen/"+kind+"s/"+testID(n)+"/request", nil)
}

// request is one that waits: where to answer it, its version, and how it was typed.
func (a answer) request(i int) (path string, version float64, meal obj) {
	a.t.Helper()
	meal, _ = a.get("waiting", i, "meal").(obj)
	if meal != nil {
		meal = meal["typed"].(obj)
	}
	return "/v1/review/requests/" + a.str("waiting", i, "id"), a.num("waiting", i, "version"), meal
}

func (a answer) ids(path ...any) (list []string) {
	a.t.Helper()
	for _, x := range a.list(path...) {
		list = append(list, x.(obj)["id"].(string))
	}
	return list
}

func (p person) food() answer { p.t.Helper(); return p.want(200, "GET", "/v1/food", nil) }

// The first account runs the app. Kpanla, abemudro and a stew with both are Kofi's.
func reviewed(t *testing.T) (a *app, ama, kofi, esi person) {
	a = newApp(t)
	ama, kofi, esi = a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra"), a.add("Esi", "Africa/Accra")
	kofi.addFood(1, kpanla)
	kofi.addFood(2, abemudro)
	kofi.addMeal(3, ourStew(in(testID(1), 4), in(testID(2), 2), in("tomatoes", 8)))
	return a, ama, kofi, esi
}

func TestReviewIsForReviewers(t *testing.T) {
	a, ama, kofi, _ := reviewed(t)
	same(t, "the first account", ama.want(200, "GET", "/v1/me", nil).get("can_review"), true)
	same(t, "the next", kofi.want(200, "GET", "/v1/me", nil).get("can_review"), false)
	kofi.asks("meal", 3)
	path, version, meal := ama.review().request(0)
	item := "/v1/review/items/" + testID(3)
	for _, x := range []struct {
		method, path string
		body         any
	}{{"GET", "/v1/review", nil}, {"POST", path + "/add", obj{"version": version, "meal": meal, "foods": []obj{}}}, {"POST", path + "/refuse", obj{"version": version, "reason": "No."}}, {"PUT", item, obj{"meal": meal}}, {"POST", item + "/remove", obj{"reason": "No."}}} {
		kofi.refused(403, "not_allowed", x.method, x.path, x.body)
	}
	id := kofi.want(200, "GET", "/v1/me", nil).str("id")
	if err := a.store.LetReview(t.Context(), id, true); err != nil {
		t.Fatal(err)
	}
	same(t, "now he may", len(kofi.review().list("waiting")), 1)
	if err := a.store.LetReview(t.Context(), id, false); err != nil {
		t.Fatal(err)
	}
	kofi.refused(403, "not_allowed", "GET", "/v1/review", nil)
}

func TestAskingForEveryone(t *testing.T) {
	a, ama, kofi, esi := reviewed(t)
	same(t, "nobody asked", kofi.meals().get("own", "meals", 0, "request"), nil)
	got := kofi.asks("meal", 3)
	same(t, "waiting", got.get("own", "meals", 0, "request"), obj{"state": "waiting", "mine": true, "asked_on": "2026-03-02", "answered_on": nil, "reason": nil})
	kofi.refused(409, "already_asked", "PUT", "/v1/kitchen/meals/"+testID(3)+"/request", nil)
	kofi.refused(404, "not_found", "PUT", "/v1/kitchen/foods/"+testID(3)+"/request", nil)
	esi.refused(404, "not_found", "PUT", "/v1/kitchen/meals/"+testID(3)+"/request", nil)
	same(t, "nobody has it yet", slices.Contains(esi.food().ids("meals"), testID(3)), false)

	list := ama.review()
	same(t, "from", list.str("waiting", 0, "from"), "Kofi")
	same(t, "its own foods come along", []any{list.str("waiting", 0, "foods", 0, "typed", "name"), list.str("waiting", 0, "foods", 1, "typed", "name")}, []any{"Kpanla", "Abemudro"})
	same(t, "not in everyone's weeks unless the reviewer says so", list.get("waiting", 0, "meal", "typed", "planned"), false)
	if list.num("waiting", 0, "meal", "meal", "base", "kcal") < 100 {
		t.Error("no figures to check")
	}

	// The copy follows what he changes, and an answer to an older one is refused.
	path, version, meal := list.request(0)
	kofi.addFood(1, but(kpanla, obj{"grams": 200}))
	kofi.addFood(1, but(kpanla, obj{"grams": 200}))
	_, now, _ := ama.review().request(0)
	same(t, "one change, one version", now, version+1)
	same(t, "with the change", ama.review().num("waiting", 0, "foods", 0, "typed", "grams"), 200.0)
	ama.refused(409, "request_changed", "POST", path+"/refuse", obj{"version": version, "reason": "Too heavy"})
	ama.refused(409, "request_changed", "POST", path+"/add", obj{"version": version, "meal": meal, "foods": []obj{}})

	// What nobody could cook from is taken back, and can't be asked for.
	short := but(ourStew(in(testID(1), 4)), obj{"steps": []string{"Cook it."}})
	same(t, "taken back", kofi.addMeal(3, short).get("own", "meals", 0, "request"), nil)
	same(t, "nothing waits", len(ama.review().list("waiting")), 0)
	kofi.refused(422, "invalid", "PUT", "/v1/kitchen/meals/"+testID(3)+"/request", nil, "steps")
	kofi.addFood(2, but(abemudro, obj{"like": nil, "grams": nil}))
	kofi.refused(422, "invalid", "PUT", "/v1/kitchen/foods/"+testID(2)+"/request", nil, "values")
	kofi.addMeal(3, ourStew(in(testID(2), 4)))
	kofi.refused(422, "invalid", "PUT", "/v1/kitchen/meals/"+testID(3)+"/request", nil, "values")

	kofi.asks("food", 1)
	same(t, "a food on its own", ama.review().get("waiting", 0, "meal"), nil)
	same(t, "taken back by hand", kofi.want(200, "DELETE", "/v1/kitchen/foods/"+testID(1)+"/request", nil).get("own", "foods", 0, "request"), nil)
	kofi.want(200, "DELETE", "/v1/kitchen/meals/"+testID(3)+"/request", nil)
	kofi.asks("food", 1)
	kofi.want(200, "DELETE", "/v1/kitchen/foods/"+testID(1), nil)
	same(t, "gone with the food", len(ama.review().list("waiting")), 0)

	for n := range 21 {
		kofi.addFood(20+n, but(kpanla, obj{"name": "Fish " + strings.Repeat("a", n+1)}))
		if n < 20 {
			kofi.asks("food", 20+n)
		}
	}
	kofi.refused(409, "too_many", "PUT", "/v1/kitchen/foods/"+testID(40)+"/request", nil)
	if there := strings.Join(a.find("Fish aa"), " "); !strings.Contains(there, "share_requests.doc") {
		t.Errorf("the search doesn't find requests: %s", there)
	}
	kofi.want(204, "POST", "/v1/me/delete", obj{"password": password})
	same(t, "his requests go with his account", len(ama.review().list("waiting")), 0)
	if left := a.find("Fish aa", "Kpanla"); len(left) > 0 {
		t.Errorf("still there: %v", left)
	}
}

func TestAddingForEveryone(t *testing.T) {
	a, ama, kofi, esi := reviewed(t)
	kofi.asks("food", 1)
	kofi.asks("meal", 3)
	tag := func() string {
		r := httptest.NewRequest("GET", "/v1/food", nil)
		r.Header.Set("Authorization", "Bearer "+esi.token)
		return esi.send(r).Header.Get("ETag")
	}
	before := tag()
	esi.meals()
	path, version, meal := ama.review().request(1)
	fish, spice := obj{"id": testID(1), "food": kpanla}, obj{"id": testID(2), "food": abemudro}
	send := func(change obj, foods ...obj) obj {
		return obj{"version": version, "meal": but(meal, change), "foods": foods}
	}
	for field, body := range map[string]obj{
		"meal":                 {"version": version, "foods": []obj{fish}},
		"foods[1].id":          send(nil, fish, fish),
		"foods[0].id":          send(nil, obj{"id": testID(9), "food": kpanla}),
		"foods[0].food.name":   send(nil, obj{"id": testID(1), "food": but(kpanla, obj{"name": "Eggs"})}, spice),
		"foods[1].food.name":   send(nil, fish, obj{"id": testID(2), "food": but(abemudro, obj{"name": "KPANLA"})}),
		"foods[0].food.values": send(nil, obj{"id": testID(1), "food": but(kpanla, obj{"like": nil, "grams": nil})}, spice),
		"meal.foods":           send(nil, fish), // the spice is in the pot, and nobody knows it
		"meal.steps":           send(obj{"steps": []string{"Cook it."}}, fish, spice),
		"meal.name":            send(obj{"name": "Aboboi & Gari"}, fish, spice),
	} {
		ama.refused(422, "invalid", "POST", path+"/add", body, field)
	}
	same(t, "nothing happened yet", tag(), before)

	// The reviewer uses a food of ours in place of the spice, corrects the name, and lets the app plan it.
	better := obj{"name": "Kpanla stew", "planned": true, "foods": []obj{in(testID(1), 4), in("groundnuts", 1), in("tomatoes", 8)}}
	got := ama.want(200, "POST", path+"/add", send(better, fish, spice))
	same(t, "both answered: the fish came along", len(got.list("waiting")), 0)
	same(t, "the answers", got.str("answered", 0, "state")+got.str("answered", 1, "state")+got.str("answered", 0, "answered_by"), "addedaddedAma")
	same(t, "two new things", len(got.list("shared")), 2)
	if tag() == before {
		t.Error("phones think they have the newest library")
	}
	food := esi.food()
	at := slices.Index(food.ids("meals"), testID(3))
	if at < 0 || !slices.Contains(food.ids("foods"), testID(1)) || slices.Contains(food.ids("foods"), testID(2)) {
		t.Fatal("not in everyone's library as it should be")
	}
	same(t, "for everyone", []any{food.get("meals", at, "name"), food.get("meals", at, "shared")}, []any{"Kpanla stew", true})
	if esi.meals().num("sizes", testID(3), "plates", "main", "kcal") < 200 {
		t.Error("no plate for her")
	}
	esi.want(200, "PUT", "/v1/meals/plan/2026-03-05/dinner", obj{"meal_id": testID(3)})
	esi.refused(422, "invalid", "PUT", "/v1/kitchen/foods/"+testID(50), but(kpanla, obj{"like": testID(1)}), "name")

	// He keeps his own version, and what he changes in it stays his.
	kofi.addMeal(3, but(ourStew(in(testID(1), 4)), obj{"name": "With pepper"}))
	mine := kofi.meals()
	same(t, "his", mine.str("own", "meals", 0, "meal", "name"), "With pepper")
	same(t, "the answer", mine.str("own", "meals", 0, "request", "state")+mine.str("own", "foods", 0, "request", "state"), "addedadded")
	same(t, "theirs", esi.food().get("meals", at, "name"), "Kpanla stew")
	kofi.refused(409, "already_added", "PUT", "/v1/kitchen/meals/"+testID(3)+"/request", nil)
	esi.addMeal(3, ourStew(in("tomatoes", 4)))
	esi.refused(409, "already_added", "PUT", "/v1/kitchen/meals/"+testID(3)+"/request", nil)
	esi.want(200, "DELETE", "/v1/kitchen/meals/"+testID(3), nil)

	// Corrected for everyone.
	item := "/v1/review/items/" + testID(3)
	ama.refused(422, "invalid", "PUT", item, obj{"food": kpanla}, "meal")
	ama.refused(422, "invalid", "PUT", item, obj{"meal": but(meal, but(better, obj{"minutes": 0}))}, "meal.minutes")
	ama.refused(404, "not_found", "PUT", "/v1/review/items/"+testID(2), obj{"food": abemudro})
	a.later(24 * time.Hour)
	got = ama.want(200, "PUT", item, obj{"meal": but(meal, but(better, obj{"minutes": 55}))})
	same(t, "changed", []any{got.get("shared", 1, "changed_on"), got.get("shared", 0, "changed_on"), esi.food().get("meals", at, "minutes")}, []any{"2026-03-03", nil, 55.0})
	ama.want(200, "PUT", "/v1/review/items/"+testID(1), obj{"food": but(kpanla, obj{"grams": 180})})

	// It is still there after a restart, and when the person who asked and the one who checked are gone.
	kofi.want(204, "POST", "/v1/me/delete", obj{"password": password})
	st, err := store.Open(t.Context(), a.path)
	if err != nil {
		t.Fatal(err)
	}
	if m, ok := st.Library().Find(testID(3)); !ok || m.Minutes != 55 {
		t.Errorf("after a restart: %+v", m)
	}
	if err := st.Close(); err != nil {
		t.Error(err)
	}
	same(t, "his name is nowhere", len(ama.review().list("answered")), 0)
}

func TestRefusingAndRemoving(t *testing.T) {
	_, ama, kofi, esi := reviewed(t)
	kofi.asks("meal", 3)
	path, version, meal := ama.review().request(0)
	ama.refused(422, "invalid", "POST", path+"/refuse", obj{"version": version, "reason": " "}, "reason")
	got := ama.want(200, "POST", path+"/refuse", obj{"version": version, "reason": "How long does the fish fry?"})
	same(t, "why", got.str("answered", 0, "reason"), "How long does the fish fry?")
	ama.refused(409, "request_changed", "POST", path+"/refuse", obj{"version": version, "reason": "Again"})
	ama.refused(404, "not_found", "POST", "/v1/review/requests/"+testID(1)+"/refuse", obj{"version": 1, "reason": "Nothing there"})
	same(t, "he sees it", kofi.meals().get("own", "meals", 0, "request"), obj{"state": "refused", "mine": true, "asked_on": "2026-03-02", "answered_on": "2026-03-02", "reason": "How long does the fish fry?"})

	// He asks again, and it is added.
	kofi.asks("meal", 3)
	path, version, _ = ama.review().request(0)
	fish, spice := obj{"id": testID(1), "food": kpanla}, obj{"id": testID(2), "food": abemudro}
	ama.want(200, "POST", path+"/add", obj{"version": version, "meal": meal, "foods": []obj{fish, spice}})

	// Esi plans it, and cooks something of her own with the same fish.
	esi.meals()
	esi.want(200, "PUT", "/v1/meals/plan/2026-03-05/dinner", obj{"meal_id": testID(3)})
	esi.addMeal(8, but(ourStew(in(testID(1), 2)), obj{"name": "Esi's fish"}))
	kofi.want(200, "PUT", "/v1/meals/plan/2026-03-05/dinner", obj{"meal_id": testID(3)})
	remove := func(n int) string { return "/v1/review/items/" + testID(n) + "/remove" }
	why := obj{"reason": "The amounts were wrong"}
	if title := ama.refused(409, "in_a_meal", "POST", remove(1), why).str("title"); !strings.Contains(title, "Our stew") {
		t.Error(title)
	}
	ama.refused(422, "invalid", "POST", remove(3), obj{"reason": ""}, "reason")
	got = ama.want(200, "POST", remove(3), why)
	same(t, "the answer changes too", got.str("answered", 0, "state"), "removed")
	ama.want(200, "POST", remove(1), why)
	ama.refused(404, "not_found", "POST", remove(1), why)
	hers := esi.meals()
	if id := hers.planned("2026-03-05", "dinner")["meal_id"]; id == testID(3) || id == nil {
		t.Errorf("Esi's dinner is %v", id)
	}
	same(t, "she keeps the fish she cooks with", hers.ownIDs(), []string{"Kpanla", "Esi's fish"})
	if hers.num("own", "meals", 0, "meal", "base", "kcal") < 50 {
		t.Error("its figures are gone")
	}
	his := kofi.meals()
	same(t, "his own stays in his week", his.planned("2026-03-05", "dinner")["meal_id"], testID(3))
	same(t, "and he knows", his.str("own", "meals", 0, "request", "state")+": "+his.str("own", "meals", 0, "request", "reason"), "removed: The amounts were wrong")
	kofi.asks("meal", 3)
}

// Whoever shares the kitchen sees the request, and can take it back.
func TestAskingTogether(t *testing.T) {
	a, ama, kofi, esi := reviewed(t)
	a.link(kofi, esi, true)
	kofi.want(200, "PUT", "/v1/kitchen/ask", nil)
	esi.want(200, "POST", "/v1/kitchen/join", nil)
	kofi.asks("meal", 3)
	same(t, "she sees it", esi.meals().get("own", "meals", 0, "request", "mine"), false)
	esi.addMeal(3, but(ourStew(in("tomatoes", 8)), obj{"name": "Together"}))
	same(t, "her change goes along", ama.review().str("waiting", 0, "meal", "typed", "name"), "Together")
	esi.want(200, "POST", "/v1/kitchen/leave", nil)
	same(t, "apart, it is his", esi.meals().get("own", "meals", 0, "request"), nil)
	esi.refused(409, "already_asked", "PUT", "/v1/kitchen/meals/"+testID(3)+"/request", nil)
	esi.want(200, "DELETE", "/v1/kitchen/meals/"+testID(3)+"/request", nil)
	esi.want(200, "DELETE", "/v1/kitchen/meals/"+testID(3), nil)
	same(t, "still waiting", len(ama.review().list("waiting")), 1)
}

// Honey in a meal that everyone has goes on the list of a kitchen that plans it.
func TestSharedOnTheMarket(t *testing.T) {
	_, ama, kofi, esi := reviewed(t)
	kofi.addMeal(4, but(ourStew(in("honey", 8), in("tomatoes", 4)), obj{"name": "Sweet stew"}))
	kofi.asks("meal", 4)
	path, version, meal := ama.review().request(0)
	ama.want(200, "POST", path+"/add", obj{"version": version, "meal": meal, "foods": []obj{}})
	esi.meals()
	same(t, "not yet", esi.market().row("week", "honey"), obj(nil))
	esi.want(200, "PUT", "/v1/meals/plan/2026-03-05/dinner", obj{"meal_id": testID(4)})
	if row := esi.market().row("week", "honey"); row == nil || row["amount"] != 1.0 {
		t.Errorf("honey: %v", row)
	}
	esi.want(200, "PUT", "/v1/market/basics/honey", obj{"every_weeks": 0})
	same(t, "she has some", esi.market().row("week", "honey"), obj(nil))
}
