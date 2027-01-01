package httpapi

import (
	"strings"
	"testing"
	"time"
)

// The app sends a picture again when the answer was lost.
func TestSamePictureTwice(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	p, work := a.paints("gemini", 100)
	ama.want(200, "PATCH", "/v1/me", obj{"draw_with": "gemini"})
	ama.had(1, "2026-03-02", "Fufu")
	pic := picture(t, 200)
	ama.photo(testID(1), pic)
	work()
	tag := ama.logOf(1).get("drawing", "tag")
	got := ama.photo(testID(1), pic)
	t.Log("after the repeat:", got.get("drawing"))
	work()
	t.Log("paid drawings:", p.asked(), "same drawing:", ama.logOf(1).get("drawing", "tag") == tag)
	if p.asked() != 1 {
		t.Error("one picture was paid for twice")
	}
}

// Whoever added a meal for everyone still has their own picture of it.
func TestDrawsOwnMealForEveryone(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	p, work := a.paints("gemini", 100)
	ama.want(200, "PATCH", "/v1/me", obj{"draw_with": "gemini"})
	ama.addMeal(1, ourStew(in("tomatoes", 4)))
	ama.asks("meal", 1)
	path, version, meal := ama.review().request(0)
	ama.want(200, "POST", path+"/add", obj{"version": version, "meal": meal, "foods": []obj{}})
	ama.had(1, "2026-03-02", "Our stew", obj{"meal_id": testID(1)})
	ama.photo(testID(1), picture(t, 200))
	got := ama.want(200, "PUT", logPath(1)+"/drawing", obj{"show": "drawing"})
	again := ama.want(200, "PUT", logPath(1)+"/drawing", obj{"show": "drawing", "again": true})
	work()
	t.Log("still own:", ama.meals().get("own", "meals", 0, "meal", "own"), "answer:", got.Body, again.Body, "asked:", p.asked())
	if got.get("drawing") == nil {
		t.Error("says it is drawn, but there is no drawing and none is coming")
	}
}

// An app from before there were words for the plate leaves them out.
func TestOlderAppKeepsPlateWords(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	m := ourStew(in("tomatoes", 4))
	ama.addMeal(1, but(m, obj{"plate": []obj{{"part": "veg", "words": "Tomato stew", "quarters": 2}}}))
	got := ama.addMeal(1, but(m, obj{"minutes": 50}))
	if _, ok := got.get("own", "meals", 0, "typed").(obj)["plate"]; !ok {
		t.Error("the words for the plate are gone")
	}
}

// An app from before drawings sends back everything it got.
func TestOlderAppSendsLogBack(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	ama.had(1, "2026-03-02", "Fufu")
	log := but(ama.logOf(1).Body.(obj), obj{})
	for _, k := range []string{"id", "photo", "partner_first", "with"} { // what core/sync took out at 2b94db0
		delete(log, k)
	}
	log["amount"] = "half"
	got := ama.call("PUT", logPath(1), log)
	if got.Status != 204 {
		t.Errorf("%d %s", got.Status, got.Raw)
	}
}

// Two kitchens become one again. The newer meal comes with its own photo.
func TestNewerMealKeepsItsPhoto(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, false)
	path := "/v1/kitchen/meals/" + testID(1) + "/photo"
	kofi.addMeal(1, ourStew(in("tomatoes", 4)))
	kofi.sendPhoto(path, picture(t, 100))
	kofi.want(200, "PUT", "/v1/kitchen/ask", nil)
	ama.want(200, "POST", "/v1/kitchen/join", nil)
	ama.want(200, "POST", "/v1/kitchen/leave", nil)
	a.later(time.Hour)
	ama.addMeal(1, but(ourStew(in("tomatoes", 4)), obj{"name": "Ama's newer stew"}))
	tag := ama.sendPhoto(path, picture(t, 300)).str("own", "meals", 0, "photo")
	kofi.want(200, "PUT", "/v1/kitchen/ask", nil)
	got := ama.want(200, "POST", "/v1/kitchen/join", nil)
	t.Log("name:", got.str("own", "meals", 0, "meal", "name"), "her photo:", got.str("own", "meals", 0, "photo") == tag)
	if got.str("own", "meals", 0, "photo") != tag {
		t.Error("her newer photo is gone, the older one is with her newer meal")
	}
}

// A picture someone adds after the link ended is not for who they were linked with.
func TestNoDrawingAfterParting(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, false)
	_, work := a.paints("gemini", 100)
	ama.want(200, "PATCH", "/v1/me", obj{"draw_with": "gemini"})
	ama.had(1, "2026-03-02", "Kelewele", obj{"with_partner": true, "share_photo": true})
	kofi.had(2, "2026-03-02", "Kelewele", obj{"offer": testID(1), "with_partner": true})
	kofi.want(204, "DELETE", "/v1/partner", nil)
	ama.photo(testID(1), picture(t, 200)) // also a picture from after it ended
	work()
	if err := a.store.LetDraw(t.Context(), kofi.id, true); err != nil {
		t.Fatal(err)
	}
	kofi.photo(testID(2), picture(t, 100))
	got := kofi.call("PUT", logPath(2)+"/drawing", obj{"show": "drawing"})
	raw := kofi.call("GET", logPath(2)+"/drawing", nil)
	t.Log(got.Status, string(got.Raw), "GET", raw.Status, len(raw.Raw))
	if raw.Status == 200 {
		t.Error("he sees the drawing of a picture she added after they parted")
	}
}

// The drawing they had stays until there is a new one.
func TestFailedRedrawKeepsDrawing(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	p, work := a.paints("gemini", 100)
	ama.want(200, "PATCH", "/v1/me", obj{"draw_with": "gemini"})
	ama.had(1, "2026-03-02", "Fufu")
	ama.photo(testID(1), picture(t, 200))
	work()
	p.say(400, `{}`)
	ama.want(200, "PUT", logPath(1)+"/drawing", obj{"show": "drawing", "again": true})
	t.Log("meanwhile", ama.call("GET", logPath(1)+"/drawing", nil).Status)
	work()
	if s := ama.call("GET", logPath(1)+"/drawing", nil).Status; s != 200 {
		t.Error("the drawing they had is gone:", s, ama.logOf(1).get("drawing"))
	}
}

// Kofi waits for the drawing of Ama's picture, and she takes hers away.
func TestWaitsForOwnPicture(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, false)
	p, work := a.paints("gemini", 100)
	for _, who := range []person{ama, kofi} {
		if err := a.store.LetDraw(t.Context(), who.id, true); err != nil {
			t.Fatal(err)
		}
		who.want(200, "PATCH", "/v1/me", obj{"draw_with": "gemini"})
	}
	ama.had(1, "2026-03-02", "Kelewele", obj{"with_partner": true, "share_photo": true})
	ama.photo(testID(1), picture(t, 200))
	kofi.had(2, "2026-03-02", "Kelewele", obj{"offer": testID(1), "with_partner": true})
	t.Log("Kofi waits:", kofi.photo(testID(2), picture(t, 220)).get("drawing"))
	ama.want(204, "DELETE", logPath(1)+"/photo", nil)
	work()
	l := kofi.logOf(2)
	t.Log("asked", p.asked(), "drawn", l.get("drawn"), l.get("drawing"))
	if l.get("drawing") == nil {
		t.Error("his own picture is never drawn")
	}
}

// Meat in a food that everyone got.
func TestSharedMeatIsNotVegetarian(t *testing.T) {
	_, ama, kofi, _ := reviewed(t)
	sausage := obj{"name": "Turkey sausage", "category": "Proteins", "count": "piece", "has": []string{"meat"}, "like": "eggs", "grams": 50, "keep": obj{"place": "fridge", "days": 7}}
	kofi.addFood(7, sausage)
	kofi.asks("food", 7)
	rev := ama.review()
	path, version, _ := rev.request(0)
	ama.want(200, "POST", path+"/add", obj{"version": version, "foods": []obj{{"id": testID(7), "food": sausage}}})
	ama.sets(obj{"health_condition": false})
	ama.sets(obj{"eating_plans": []string{"vegetarian"}})
	got := ama.addMeal(8, but(ourStew(in(testID(7), 4), in("tomatoes", 4)), obj{"name": "Sausage stew", "from": "red_red", "instead": true}))
	n := 0
	for _, x := range got.names() {
		if strings.HasSuffix(x, testID(8)) {
			n++
		}
	}
	t.Log("plans:", got.get("own", "meals", 0, "meal", "plans"), "misfit:", got.get("sizes", testID(8), "misfit"), "planned times:", n)
	if got.get("sizes", testID(8), "misfit") == nil {
		t.Error("a vegetarian is told a meal with meat suits them")
	}
}

// A service that is down costs nothing, so it uses nothing up.
func TestOutageIsFree(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	p, work := a.paints("gemini", 3)
	ama.want(200, "PATCH", "/v1/me", obj{"draw_with": "gemini"})
	p.say(503, `{}`)
	for n, name := range []string{"Fufu", "Banku", "Kenkey"} {
		ama.had(n+1, "2026-03-02", name)
		ama.photo(testID(n+1), picture(t, 200))
	}
	ama.had(4, "2026-03-02", "Waakye")
	same(t, "the line counts while it waits", ama.photo(testID(4), picture(t, 200)).get("drawn"), false)
	work()
	for _, d := range []time.Duration{time.Minute, 10 * time.Minute, time.Hour, 6 * time.Hour} {
		a.later(d)
		work()
	}
	same(t, "tried five times each", p.asked(), 15)
	same(t, "and gave up", ama.logOf(1).get("drawing", "state"), "failed")
	p.say(0, "")
	for n := range 3 {
		ama.want(200, "PUT", logPath(n+1)+"/drawing", obj{"show": "drawing"})
	}
	work()
	same(t, "all of them are drawn", []any{p.asked(), ama.logOf(3).get("drawing", "state")}, []any{18, "ready"})
	ama.refused(409, "too_many_drawings", "PUT", logPath(4)+"/drawing", obj{"show": "drawing"})
}

// An answer that was paid for and can't be used counts, so trying again stops at the limit.
func TestPaidTriesCount(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	p, work := a.paints("gemini", 2)
	ama.want(200, "PATCH", "/v1/me", obj{"draw_with": "gemini"})
	p.say(302, `{}`) // neither a no nor busy
	ama.had(1, "2026-03-02", "Fufu")
	ama.photo(testID(1), picture(t, 200))
	work()
	for range 4 {
		a.later(6 * time.Hour)
		work()
	}
	same(t, "no more than the month allows", p.asked(), 2)
	same(t, "over", ama.logOf(1).get("drawing", "state"), "failed")
}

func TestEstimateOutageIsFree(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	p, photo := a.looks("gemini", 1), picture(t, 100)
	ama.want(200, "PATCH", "/v1/me", obj{"estimate_with": "gemini"})
	for _, status := range []int{503, 429, 401} {
		p.say(status, `{}`)
		ama.estimates(502, "", "/v1/meals/estimate", "Eggs", photo)
	}
	p.says(eggsAndRice)
	ama.estimates(200, "", "/v1/meals/estimate", "Eggs", photo)
	ama.estimates(409, "too_many_estimates", "/v1/meals/estimate", "Eggs", photo)
}

// Your part of a plate says that it is an estimate too.
func TestOfferSaysEstimated(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, false)
	ama.had(1, "2026-03-02", "Waakye", obj{"estimated": true, "with_partner": true, "fat_g": 10, "carbs_g": 40, "plate": obj{"part": "half", "kcal": 1000, "protein_g": 60, "carbs_g": 80, "fat_g": 20}})
	same(t, "estimated", kofi.offers()[0].(obj)["estimated"], true)
}
