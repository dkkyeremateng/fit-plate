package httpapi

import (
	"strings"
	"testing"
)

func (p person) offers() []any {
	p.t.Helper()
	return p.want(200, "GET", "/v1/partner/notes", nil).list("meals")
}

func both(x obj, more obj) obj { return but(but(x, obj{"with_partner": true, "fat_g": 12}), more) }

// A meal had together asks the partner, and shows them nothing but its name and time.
func TestMealTogether(t *testing.T) {
	a := newApp(t)
	ama, kofi, esi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra"), a.add("Esi", "Africa/Accra")
	log := func(n int) string { return "/v1/meals/logs/" + testID(n) }

	// Without a partner there is nobody to ask, and the meal is kept all the same.
	ama.want(204, "PUT", log(1), both(ate("2026-03-02", "breakfast", "Koko"), nil))
	same(t, "nobody", ama.meals().get("logs", 0, "with"), nil)
	same(t, "its fat", ama.meals().get("logs", 0, "fat_g"), 12.0)
	ama.refused(404, "not_found", "DELETE", "/v1/partner/notes/meals/"+testID(1), nil)
	ama.refused(404, "not_found", "GET", "/v1/partner/notes/meals/"+testID(1)+"/photo", nil)

	a.link(ama, kofi, false)
	same(t, "not asked about a meal from before", len(kofi.offers()), 0)
	ama.want(204, "PUT", log(2), both(ate("2026-03-02", "lunch", "Jollof and chicken"), obj{"amount": "half", "kcal": 777, "protein_g": 55}))
	ama.want(204, "PUT", log(3), ate("2026-03-02", "dinner", "Something private"))
	got := kofi.want(200, "GET", "/v1/partner/notes", nil)
	same(t, "one offer", len(got.list("meals")), 1)
	same(t, "its name", got.get("meals", 0, "name"), "Jollof and chicken")
	same(t, "its time", got.get("meals", 0, "time_id"), "lunch")
	for _, secret := range []string{"777", "55", "half", "private", "kcal"} {
		if strings.Contains(string(got.Raw), secret) {
			t.Errorf("the partner can see %q: %s", secret, got.Raw)
		}
	}
	same(t, "you aren't asked about your own", len(ama.offers()), 0)

	// The picture stays private until it is shown.
	same(t, "a picture", ama.photo(testID(2), picture(t, 200)).Status, 200)
	photo := "/v1/partner/notes/meals/" + testID(2) + "/photo"
	same(t, "no word of it", kofi.want(200, "GET", "/v1/partner/notes", nil).get("meals", 0, "photo"), nil)
	kofi.refused(404, "not_found", "GET", photo, nil)
	kofi.refused(404, "not_found", "GET", log(2)+"/photo", nil)
	ama.want(204, "PUT", log(2), both(ate("2026-03-02", "lunch", "Jollof and chicken"), obj{"share_photo": true}))
	if kofi.want(200, "GET", "/v1/partner/notes", nil).get("meals", 0, "photo") == nil {
		t.Error("the picture they chose to show is missing")
	}
	kofi.want(200, "GET", photo, nil)
	esi.refused(404, "not_found", "GET", photo, nil)
	kofi.refused(404, "not_found", "GET", "/v1/partner/notes/meals/"+testID(3)+"/photo", nil)

	// An older app knows nothing of this, so what it leaves out stays.
	ama.want(204, "PUT", log(2), ate("2026-03-02", "lunch", "Jollof"))
	same(t, "still with", ama.meals().get("logs", 1, "with"), "Kofi")
	same(t, "still shown", ama.meals().get("logs", 1, "share_photo"), true)

	// Adding it answers the offer, and asks nothing back.
	kofi.meals()
	kofi.want(204, "PUT", log(20), both(ate("2026-03-02", nil, "Jollof with Ama"), obj{"offer": testID(2)}))
	same(t, "answered", len(kofi.offers()), 0)
	same(t, "nothing back", len(ama.offers()), 0)
	same(t, "his own entry", kofi.meals().get("logs", 0, "with"), "Ama")
	same(t, "she was first", kofi.meals().get("logs", 0, "partner_first"), true)
	same(t, "not on hers", ama.meals().get("logs", 1, "partner_first"), false)
	kofi.refused(404, "not_found", "GET", photo, nil)
	kofi.want(204, "DELETE", log(20), nil)
	same(t, "deleting it doesn't ask again", len(kofi.offers()), 0)
	kofi.refused(422, "invalid", "PUT", log(21), both(ate("2026-03-02", nil, "x"), obj{"offer": "two"}), "offer")
	kofi.refused(422, "invalid", "PUT", log(21), but(ate("2026-03-02", nil, "x"), obj{"fat_g": 501}), "fat_g")

	ama.want(204, "PUT", log(6), both(ate("2026-03-01", "dinner", "Waakye"), nil))
	kofi.want(204, "PUT", log(22), but(ate("2026-03-01", nil, "Waakye by myself"), obj{"with_partner": false, "offer": testID(6)}))
	same(t, "added without her name also answers", len(kofi.offers()), 0)

	// "Not now" is final, also after a change.
	ama.want(204, "PUT", log(3), both(ate("2026-03-02", "dinner", "Banku"), nil))
	same(t, "asked", len(kofi.offers()), 1)
	same(t, "not now", len(kofi.want(200, "DELETE", "/v1/partner/notes/meals/"+testID(3), nil).list("meals")), 0)
	ama.want(204, "PUT", log(3), both(ate("2026-03-02", "dinner", "Banku and tilapia"), nil))
	same(t, "not asked again", len(kofi.offers()), 0)
}

// An offer goes by itself when it no longer makes sense.
func TestMealOffersGo(t *testing.T) {
	a := newApp(t)
	ama, kofi, esi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra"), a.add("Esi", "Africa/Accra")
	a.link(ama, kofi, false)
	log := func(n int) string { return "/v1/meals/logs/" + testID(n) }
	ask := func(n int, time any, name string) {
		t.Helper()
		ama.want(204, "PUT", log(n), both(ate("2026-03-02", time, name), nil))
		same(t, "asked", len(kofi.offers()), 1)
	}
	ask(1, "lunch", "Banku")
	ama.want(204, "PUT", log(1), but(ate("2026-03-02", "lunch", "Banku"), obj{"with_partner": false}))
	same(t, "switched off", len(kofi.offers()), 0)
	same(t, "nobody", ama.meals().get("logs", 0, "with"), nil)
	ask(1, "lunch", "Banku")
	ama.want(204, "DELETE", log(1), nil)
	same(t, "deleted", len(kofi.offers()), 0)

	ask(2, "lunch", "Banku")
	kofi.want(204, "PUT", log(20), ate("2026-03-02", "lunch", "Something else"))
	same(t, "another meal doesn't answer it", len(kofi.offers()), 1)
	kofi.want(204, "PUT", log(20), both(ate("2026-03-02", "lunch", "Banku and okro"), nil))
	same(t, "both logged it", len(kofi.offers())+len(ama.offers()), 0)

	same1 := obj{"meal_id": "jollof_chicken"}
	kofi.want(204, "PUT", log(21), but(ate("2026-03-02", "dinner", "Jollof"), same1))
	ama.want(204, "PUT", log(3), both(ate("2026-03-02", "dinner", "Jollof"), same1))
	same(t, "he logged the same meal", len(kofi.offers()), 0)

	ask(4, nil, "Kelewele")
	ama.want(204, "DELETE", "/v1/partner", nil)
	same(t, "her diary keeps the name", ama.meals().get("logs", len(ama.meals().list("logs"))-1, "with") != nil, true)
	a.link(kofi, esi, false)
	same(t, "a new partner starts empty", len(kofi.offers())+len(esi.offers()), 0)

	// The entry with an earlier partner stays with them, also when there is a new one.
	yaw := a.add("Yaw", "Africa/Accra")
	a.link(ama, yaw, false)
	ama.want(204, "PUT", log(4), both(ate("2026-03-02", nil, "Kelewele and nuts"), nil))
	same(t, "not for the new one", len(yaw.offers()), 0)

	ama.want(204, "PUT", log(5), both(ate("2026-03-02", nil, "Bofrot"), nil))
	same(t, "asked", len(yaw.offers()), 1)
	a.later(7 * 24 * 3600e9)
	same(t, "after a week it is too late", len(yaw.offers()), 0)
}

// Two people who ate from one plate each get their part of its figures.
func TestSharedPlate(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, false)
	log := func(n int) string { return "/v1/meals/logs/" + testID(n) }
	plate := obj{"part": "third", "kcal": 1151, "protein_g": 50, "carbs_g": 140, "fat_g": nil}
	hers := obj{"kcal": 384, "protein_g": 17, "carbs_g": 47, "fat_g": nil, "plate": plate}
	ama.want(204, "PUT", log(1), both(ate("2026-03-02", "lunch", "Jollof"), hers))
	same(t, "the whole plate is kept", ama.meals().get("logs", 0, "plate", "kcal"), 1151.0)
	same(t, "and her part", ama.meals().get("logs", 0, "kcal"), 384.0)
	his := kofi.want(200, "GET", "/v1/partner/notes", nil)
	same(t, "what is left", his.get("meals", 0, "figures", "kcal"), 767.0)
	same(t, "protein", his.get("meals", 0, "figures", "protein_g"), 33.0)
	same(t, "carbs", his.get("meals", 0, "figures", "carbs_g"), 93.0)
	same(t, "not known", his.get("meals", 0, "figures", "fat_g"), nil)

	// Someone who sees no figures gets none.
	kofi.sets(obj{"health_condition": true})
	same(t, "with a health condition", kofi.want(200, "GET", "/v1/partner/notes", nil).get("meals", 0, "figures"), nil)
	kofi.sets(obj{"health_condition": false, "hide_kcal": true})
	same(t, "hidden by choice", kofi.want(200, "GET", "/v1/partner/notes", nil).get("meals", 0, "figures"), nil)
	kofi.sets(obj{"hide_kcal": false})

	// An older app leaves the plate out, and then there is nothing to divide.
	ama.want(204, "PUT", log(1), ate("2026-03-02", "lunch", "Jollof"))
	same(t, "no plate", ama.meals().get("logs", 0, "plate"), nil)
	same(t, "no figures", kofi.want(200, "GET", "/v1/partner/notes", nil).get("meals", 0, "figures"), nil)

	for _, wrong := range []obj{{"kcal": 1152}, {"fat_g": 3}, {"protein_g": 51}, {"carbs_g": nil}, {"meal_id": "jollof_chicken"}, {"plate": but(plate, obj{"part": "most"})}, {"plate": but(plate, obj{"kcal": 5001})}} {
		ama.refused(422, "invalid", "PUT", log(1), both(ate("2026-03-02", "lunch", "Jollof"), but(hers, wrong)), "plate")
	}
}

// She corrects the plate after he added his part.
func TestCorrectedPlate(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, false)
	log := func(n int) string { return "/v1/meals/logs/" + testID(n) }
	plate := func(whole, hers int) obj {
		return both(ate("2026-03-02", "lunch", "Jollof"), obj{"kcal": hers, "plate": obj{"part": "half", "kcal": whole, "protein_g": 60, "carbs_g": nil, "fat_g": 24}})
	}
	his := func(kcal int) obj {
		return both(ate("2026-03-02", "lunch", "Jollof"), obj{"kcal": kcal, "offer": testID(1)})
	}
	fixes := func() []any { return kofi.want(200, "GET", "/v1/partner/notes", nil).list("corrections") }
	ama.want(204, "PUT", log(1), plate(1000, 500))
	kofi.want(204, "PUT", log(2), his(500))
	same(t, "nothing to correct", len(fixes()), 0)
	ama.want(204, "PUT", log(1), plate(1200, 600))
	got := kofi.want(200, "GET", "/v1/partner/notes", nil)
	same(t, "his new part", []any{got.get("corrections", 0, "id"), got.get("corrections", 0, "log_id"), got.get("corrections", 0, "figures", "kcal")}, []any{testID(1), testID(2), 600.0})
	same(t, "no new question", len(got.list("meals")), 0)
	same(t, "she isn't told anything", len(ama.want(200, "GET", "/v1/partner/notes", nil).list("corrections")), 0)
	kofi.want(204, "PUT", log(2), his(600))
	same(t, "taken over", len(fixes()), 0)
	ama.want(204, "PUT", log(1), plate(800, 400))
	same(t, "once more", len(fixes()), 1)
	kofi.sets(obj{"health_condition": false, "hide_kcal": true})
	same(t, "no figures for him", len(fixes()), 0)
	kofi.sets(obj{"hide_kcal": false})
	kofi.want(200, "DELETE", "/v1/partner/notes/meals/"+testID(1), nil)
	same(t, "he keeps his", []any{len(fixes()), kofi.meals().get("logs", 0, "kcal")}, []any{0, 600.0})
}

func TestTakingBackANo(t *testing.T) {
	a := newApp(t)
	ama, kofi, esi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra"), a.add("Esi", "Africa/Accra")
	a.link(ama, kofi, false)
	path, meal := "/v1/partner/notes/meals/"+testID(1), ate("2026-03-02", "lunch", "Jollof")
	ama.want(204, "PUT", "/v1/meals/logs/"+testID(1), both(meal, nil))
	no := func() { t.Helper(); same(t, "no", len(kofi.want(200, "DELETE", path, nil).list("meals")), 0) }
	no()
	same(t, "asked again", len(kofi.want(200, "PUT", path, nil).list("meals")), 1)
	esi.refused(404, "not_found", "PUT", path, nil)
	no()
	// She turns it off and on again.
	ama.want(204, "PUT", "/v1/meals/logs/"+testID(1), but(meal, obj{"with_partner": false}))
	ama.want(204, "PUT", "/v1/meals/logs/"+testID(1), both(meal, nil))
	same(t, "she asks again", len(kofi.offers()), 1)
	kofi.want(204, "PUT", "/v1/meals/logs/"+testID(2), but(meal, obj{"with_partner": true, "offer": testID(1)}))
	same(t, "a yes is a yes", len(kofi.want(200, "PUT", path, nil).list("meals")), 0)
}
