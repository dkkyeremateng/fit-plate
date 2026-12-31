package httpapi

import (
	"bytes"
	"encoding/json"
	"image"
	"image/color"
	"image/jpeg"
	"io"
	"net/http/httptest"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"fitplate/internal/meals"
)

func (p person) meals() answer { p.t.Helper(); return p.want(200, "GET", "/v1/meals", nil) }

func (p person) sets(change obj) answer {
	p.t.Helper()
	return p.want(200, "PATCH", "/v1/meals/settings", change)
}

// planned is the meal at a time of a day.
func (a answer) planned(date, time string) obj {
	a.t.Helper()
	for _, w := range a.list("weeks") {
		for _, d := range w.(obj)["days"].([]any) {
			if d.(obj)["date"] == date {
				for _, m := range d.(obj)["meals"].([]any) {
					if m.(obj)["time_id"] == time {
						return m.(obj)
					}
				}
			}
		}
	}
	a.t.Fatalf("nothing for %s on %s", time, date)
	return nil
}

// names lists every planned meal as "2026-03-02 lunch waakye_bowl".
func (a answer) names() (list []string) {
	a.t.Helper()
	for _, w := range a.list("weeks") {
		for _, d := range w.(obj)["days"].([]any) {
			for _, m := range d.(obj)["meals"].([]any) {
				id, _ := m.(obj)["meal_id"].(string)
				list = append(list, d.(obj)["date"].(string)+" "+m.(obj)["time_id"].(string)+" "+id)
			}
		}
	}
	return list
}

func body(goal string, kg float64) obj {
	return obj{"sex": "female", "birth_year": 1994, "height_cm": 165, "weight_kg": kg, "activity": "light", "weight_goal": goal}
}

func TestFood(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	got := ama.want(200, "GET", "/v1/food", nil)
	if len(got.list("meals")) < 60 || len(got.list("avoid")) < 25 || len(got.list("fasts")) != 4 {
		t.Errorf("%d meals, %d foods to avoid", len(got.list("meals")), len(got.list("avoid")))
	}
	r := httptest.NewRequest("GET", "/v1/food", nil)
	r.Header.Set("Authorization", "Bearer "+ama.token)
	r.Header.Set("If-None-Match", got.Header.Get("ETag"))
	if again := ama.send(r); again.Status != 304 {
		t.Errorf("the newest again: %d", again.Status)
	}
}

func TestMealsPlan(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-04T12:00:00Z") // a Wednesday
	ama := a.add("Ama", "Africa/Accra")
	first := ama.meals()
	same(t, "today", first.get("today"), "2026-03-04")
	same(t, "no target", first.get("settings", "kcal_target"), nil)
	same(t, "no figures for a day", first.get("day"), nil)
	same(t, "the health question", first.get("settings", "health_condition"), nil)
	same(t, "check-in", first.get("check_in", "state"), "none")
	if n := len(first.names()); n != 12*3 { // nothing for Monday and Tuesday
		t.Errorf("%d meals planned: %v", n, first.names())
	}
	if first.get("weeks", 0, "days", 2, "meals", 0, "plate", "kcal") == nil {
		t.Error("no figures on a plate")
	}
	same(t, "the same when asked again", ama.meals().names(), first.names())

	// Pick a meal, and let the app pick one.
	ama.want(200, "PUT", "/v1/meals/plan/2026-03-05/dinner", obj{"meal_id": "waakye_bowl"})
	same(t, "picked", ama.meals().planned("2026-03-05", "dinner")["meal_id"], "waakye_bowl")
	if got := ama.want(200, "PUT", "/v1/meals/plan/2026-03-05/dinner", obj{"meal_id": nil}).planned("2026-03-05", "dinner")["meal_id"]; got == "waakye_bowl" || got == nil {
		t.Errorf("picked for me: %v", got)
	}
	for _, x := range []string{"2026-03-03/dinner", "2026-03-16/dinner", "2026-03-05/snack_pm"} {
		ama.refused(404, "not_found", "PUT", "/v1/meals/plan/"+x, obj{"meal_id": "waakye_bowl"})
	}
	ama.refused(422, "invalid", "PUT", "/v1/meals/plan/2026-03-05/dinner", obj{"meal_id": "pizza"}, "meal_id")

	// Plan next week again, then copy this week, then follow the days.
	before := ama.meals().names()
	again := ama.want(200, "POST", "/v1/meals/plan", obj{"monday": "2026-03-09", "how": "again"}).names()
	same(t, "this week stays", again[:15], before[:15])
	if changed := slices.Compare(again[15:], before[15:]); changed == 0 {
		t.Error("next week is still the same")
	}
	copied := ama.want(200, "POST", "/v1/meals/plan", obj{"monday": "2026-03-09", "how": "copy"})
	same(t, "copied", copied.planned("2026-03-13", "dinner")["meal_id"], copied.planned("2026-03-06", "dinner")["meal_id"])
	same(t, "nothing to copy, so it stays", copied.planned("2026-03-09", "dinner")["meal_id"] != nil, true)
	ama.refused(422, "invalid", "POST", "/v1/meals/plan", obj{"monday": "2026-03-02", "how": "copy"}, "monday")
	ama.refused(422, "invalid", "POST", "/v1/meals/plan", obj{"monday": "2026-03-16", "how": "again"}, "monday")
	ama.refused(422, "invalid", "POST", "/v1/meals/plan", obj{"monday": "2026-03-09", "how": "better"}, "how")
	a.later(7 * 24 * time.Hour)
	later := ama.meals()
	same(t, "next week became this week", later.names()[:21], copied.names()[15:])
	same(t, "and a new one follows", later.get("weeks", 1, "monday"), "2026-03-16")
}

func TestMealSettings(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	was := ama.meals()

	// Foods to avoid change only the meals that have them.
	check := ama.want(200, "POST", "/v1/meals/settings/check", obj{"avoid": []string{"fish", "eggs"}})
	got := ama.sets(obj{"avoid": []string{"fish", "eggs"}})
	changes := 0
	for i, name := range got.names() {
		if name != was.names()[i] {
			changes++
		}
	}
	same(t, "it says how many change", check.num("changes"), float64(changes))
	same(t, "and none is left", got.num("weeks", 0, "misfits")+got.num("weeks", 1, "misfits"), 0.0)
	same(t, "why not", got.get("sizes", "grilled_tilapia", "misfit"), obj{"why": "avoided", "foods": []any{"fish"}})
	chosen := ama.want(200, "PUT", "/v1/meals/plan/2026-03-03/lunch", obj{"meal_id": "grilled_tilapia"})
	same(t, "their own choice stays", chosen.planned("2026-03-03", "lunch")["meal_id"], "grilled_tilapia")
	same(t, "and is counted", chosen.num("weeks", 0, "misfits"), 1.0)
	fixed := ama.want(200, "POST", "/v1/meals/plan", obj{"monday": "2026-03-02", "how": "fix"})
	same(t, "until they fix it", fixed.num("weeks", 0, "misfits"), 0.0)

	// More meals in a day, one with a name of its own.
	times := []obj{{"id": "dinner", "name": "x", "size": "snack", "order": 1}, {"id": "breakfast", "name": "Breakfast", "size": "breakfast", "order": 10}, {"id": "own_gym", "name": "  After the   gym ", "size": "snack", "order": 45}}
	got = ama.sets(obj{"meal_times": times, "hours": obj{"own_gym": 1020, "workout": 960}})
	same(t, "in order, and the usual ones as they are", got.get("settings", "meal_times"), []any{
		obj{"id": "breakfast", "name": "Breakfast", "size": "breakfast", "order": 10.0}, obj{"id": "own_gym", "name": "After the gym", "size": "snack", "order": 45.0}, obj{"id": "dinner", "name": "Dinner", "size": "main", "order": 50.0}})
	same(t, "each has a meal", got.planned("2026-03-04", "own_gym")["meal_id"] != nil, true)
	same(t, "14 days of three", len(got.names()), 42)
	got = ama.sets(obj{"meal_times": times[:2]})
	same(t, "its hour goes with it", got.get("settings", "hours"), obj{"workout": 960.0})

	for field, value := range map[string]any{
		"meal_times": []obj{{"id": "snack_am", "name": "Morning snack", "size": "snack", "order": 20}}, "avoid": []string{"stones"}, "eating_plans": []string{"keto", "vegetarian"},
		"hours": obj{"lunch": 700}, "birth_year": 2015, "eating_from": 700,
	} {
		ama.refused(422, "invalid", "PATCH", "/v1/meals/settings", obj{field: value}, field)
	}
	ama.refused(422, "invalid", "PATCH", "/v1/meals/settings", obj{"meal_times": []obj{{"id": "dinner", "name": "a", "size": "main", "order": 1}, {"id": "dinner", "name": "a", "size": "main", "order": 1}}}, "meal_times")
	ama.refused(422, "invalid", "PATCH", "/v1/meals/settings", obj{"fast_hours": 18}, "fast_hours")
}

// What the health question, age and weight allow.
func TestWhoMayUseWhat(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	for _, plan := range []string{"protein", "lowcarb", "keto"} {
		ama.refused(422, "invalid", "PATCH", "/v1/meals/settings", obj{"eating_plans": []string{plan}}, "eating_plans")
	}
	ama.refused(409, "health_question", "PUT", "/v1/meals/calories", body("lose", 80))
	ama.sets(obj{"health_condition": false})
	ama.sets(obj{"eating_plans": []string{"protein"}})
	ama.refused(422, "invalid", "PATCH", "/v1/meals/settings", obj{"eating_plans": []string{"keto"}}, "eating_plans") // no age yet
	ama.refused(422, "invalid", "PATCH", "/v1/meals/settings", obj{"fast_hours": 16}, "fast_hours")

	check := ama.want(200, "POST", "/v1/meals/calories/check", body("lose", 80))
	same(t, "nothing is saved", ama.meals().get("settings", "kcal_target"), nil)
	got := ama.want(200, "PUT", "/v1/meals/calories", body("lose", 80))
	same(t, "the same target", got.get("settings", "kcal_target"), check.get("answer", "kcal"))
	same(t, "and day", got.get("day"), check.get("answer", "day"))
	same(t, "the weight is saved", ama.want(200, "GET", "/v1/progress", nil).get("weight", "days", 0, "weight_kg"), 80.0)
	same(t, "first wait", got.get("check_in", "due_on"), "2026-03-16")

	got = ama.sets(obj{"eating_plans": []string{"keto"}, "fast_hours": 16})
	same(t, "carbs", got.get("carb_limit_g"), 30.0)
	same(t, "the usual start", got.get("settings", "eating_from"), 720.0)
	same(t, "keto waits longer", got.get("check_in", "due_on"), "2026-03-30")
	ama.refused(422, "invalid", "PATCH", "/v1/meals/settings", obj{"fast_hours": 20}, "fast_hours")
	ama.sets(obj{"fast_hours": 14, "eating_from": 600})

	// A yes takes away what a clinician should look at first, and every figure.
	got = ama.sets(obj{"health_condition": true})
	for _, x := range []string{"kcal_target", "fast_hours", "eating_from"} {
		same(t, x+" after a yes", got.get("settings", x), nil)
	}
	same(t, "plans after a yes", got.list("settings", "eating_plans"), []any{})
	same(t, "numbers after a yes", got.get("numbers"), false)
	same(t, "check-in after a yes", got.get("check_in", "state"), "care")
	ama.refused(409, "clinician_only", "PUT", "/v1/meals/calories", body("hold", 80))
	got = ama.want(200, "PUT", "/v1/meals/calories", obj{"kcal": 1900}) // from their clinician
	same(t, "by hand", got.get("settings", "kcal_target"), 1900.0)
	same(t, "still no figures", got.get("day"), nil)
	same(t, "still not shown", got.get("numbers"), false)
	ama.refused(422, "invalid", "PUT", "/v1/meals/calories", obj{"kcal": 1100}, "kcal")
	same(t, "and gone again", ama.want(200, "DELETE", "/v1/meals/calories", nil).get("settings", "kcal_target"), nil)

	// Nobody is helped to eat less when their weight is low, or from 65.
	yaa := a.add("Yaa", "Africa/Accra")
	yaa.sets(obj{"health_condition": false, "hide_kcal": true})
	same(t, "hidden by choice", yaa.meals().get("numbers"), false)
	thin, old := body("lose", 50), body("lose", 80)
	old["birth_year"] = 1958
	same(t, "low weight", yaa.want(200, "POST", "/v1/meals/calories/check", thin).get("why"), "low_weight")
	same(t, "from 65", yaa.want(200, "POST", "/v1/meals/calories/check", old).get("why"), "over_65")
	yaa.refused(422, "invalid", "PUT", "/v1/meals/calories", old, "weight_goal")
	old["weight_goal"] = "hold"
	yaa.want(200, "PUT", "/v1/meals/calories", old)
	yaa.refused(422, "invalid", "PATCH", "/v1/meals/settings", obj{"fast_hours": 12}, "fast_hours")
	yaa.refused(422, "invalid", "PATCH", "/v1/meals/settings", obj{"eating_plans": []string{"lowcarb"}}, "eating_plans")
	yaa.sets(obj{"eating_plans": []string{"vegetarian"}})
	yaa.refused(422, "invalid", "PUT", "/v1/meals/calories", obj{"kcal": 1900, "sex": "female"})
	yaa.refused(422, "invalid", "PUT", "/v1/meals/calories", obj{}, "sex", "birth_year", "height_cm", "weight_kg", "activity", "weight_goal")
}

func TestCheckInAnswers(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	ama.sets(obj{"health_condition": false})
	ama.want(200, "PUT", "/v1/meals/calories", body("lose", 80))
	ama.refused(409, "check_in_changed", "POST", "/v1/meals/check-in", obj{"kcal": 1500})
	for _, day := range []string{"2026-03-03", "2026-03-04"} {
		a.later(24 * time.Hour)
		ama.want(204, "PUT", "/v1/weights/"+day, obj{"weight_kg": 80})
	}
	a.at("2026-03-18T10:00:00Z")
	same(t, "too few weights", ama.meals().get("check_in", "state"), "data")
	for _, day := range []string{"2026-03-16", "2026-03-17", "2026-03-18"} {
		ama.want(204, "PUT", "/v1/weights/"+day, obj{"weight_kg": 80})
	}
	// The first weights are from the 2nd to the 4th, two weeks ago.
	ready := ama.meals()
	same(t, "ready", ready.get("check_in", "state"), "ready")
	from, to := ready.num("check_in", "from_kcal"), ready.num("check_in", "to_kcal")
	same(t, "a small cut", from-to, 100.0)
	ama.refused(409, "check_in_changed", "POST", "/v1/meals/check-in", obj{"kcal": from + 50})
	got := ama.want(200, "POST", "/v1/meals/check-in", obj{"kcal": to})
	same(t, "taken", got.get("settings", "kcal_target"), to)
	same(t, "two weeks to the next", got.get("check_in", "due_on"), "2026-04-01")
}

func picture(t *testing.T, side int) []byte {
	t.Helper()
	img := image.NewRGBA(image.Rect(0, 0, side, side/2))
	for x := range side {
		img.Set(x, x/2, color.RGBA{uint8(x), 90, 40, 255})
	}
	var out bytes.Buffer
	if err := jpeg.Encode(&out, img, nil); err != nil {
		t.Fatal(err)
	}
	// A place and time, as phones add them.
	secret := []byte("Exif\x00\x00GPS 5.6037 -0.1870 2026:03:02")
	return slices.Concat(out.Bytes()[:2], []byte{0xff, 0xe1, 0, byte(len(secret) + 2)}, secret, out.Bytes()[2:])
}

func (p person) photo(id string, raw []byte) answer {
	p.t.Helper()
	return p.sendPhoto("/v1/meals/logs/"+id+"/photo", raw)
}

func (p person) sendPhoto(path string, raw []byte) answer {
	p.t.Helper()
	r := httptest.NewRequest("PUT", path, bytes.NewReader(raw))
	r.Header.Set("Content-Type", "image/jpeg")
	r.Header.Set("Authorization", "Bearer "+p.token)
	return p.send(r)
}

func ate(date string, time any, name string) obj {
	return obj{"date": date, "time_id": time, "time_name": "Lunch", "planned": false, "meal_id": nil, "name": name, "amount": "all", "kcal": 500, "protein_g": 30, "carbs_g": nil}
}

func TestMealLogs(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	path := "/v1/meals/logs/" + testID(1)
	ama.want(204, "PUT", path, ate("2026-03-02", "lunch", "Kenkey"))
	ama.want(204, "PUT", path, ate("2026-03-02", "lunch", "Kenkey and fish"))
	same(t, "sent twice", len(ama.meals().list("logs")), 1)
	same(t, "the newest words", ama.meals().get("logs", 0, "name"), "Kenkey and fish")
	ama.want(204, "PUT", "/v1/meals/logs/"+testID(2), ate("2026-03-02", nil, "Groundnuts"))
	ama.want(204, "PUT", "/v1/meals/logs/"+testID(3), ate("2026-03-02", nil, "Orange"))
	same(t, "extras add up", len(ama.meals().list("logs")), 3)
	ama.want(204, "PUT", "/v1/meals/logs/"+testID(4), ate("2026-03-02", "lunch", "From another phone"))
	got := ama.meals().list("logs")
	same(t, "one for each meal time", len(got), 3)
	if raw, _ := json.Marshal(got); strings.Contains(string(raw), "Kenkey") {
		t.Errorf("the old lunch is still there: %s", raw)
	}
	kofi.refused(409, "id_taken", "PUT", "/v1/meals/logs/"+testID(4), ate("2026-03-02", "lunch", "Mine"))
	kofi.want(204, "DELETE", "/v1/meals/logs/"+testID(4), nil)
	same(t, "nobody else removes it", len(ama.meals().list("logs")), 3)

	// Pictures lose the place and time.
	pic := picture(t, 400)
	if !bytes.Contains(pic, []byte("GPS")) {
		t.Fatal("the picture has no place to lose")
	}
	up := ama.photo(testID(4), pic)
	same(t, "saved", up.Status, 200)
	down := ama.want(200, "GET", "/v1/meals/logs/"+testID(4)+"/photo", nil)
	if bytes.Contains(down.Raw, []byte("GPS")) || bytes.Contains(down.Raw, []byte("Exif")) {
		t.Error("the picture still says where it was taken")
	}
	if size, kind, err := image.DecodeConfig(bytes.NewReader(down.Raw)); err != nil || kind != "jpeg" || size.Width != 400 {
		t.Errorf("%v %s %v", size, kind, err)
	}
	for _, l := range ama.meals().list("logs") {
		if l.(obj)["id"] == testID(4) {
			same(t, "the log knows its picture", l.(obj)["photo"], up.get("photo"))
		}
	}
	kofi.refused(404, "not_found", "GET", "/v1/meals/logs/"+testID(4)+"/photo", nil)
	same(t, "a picture on someone else's log", kofi.photo(testID(4), pic).Status, 404)
	same(t, "not a picture", ama.photo(testID(4), []byte("<svg/>")).Status, 422)
	same(t, "too many dots", ama.photo(testID(4), picture(t, 1300)).Status, 422)
	// Every scan draws the whole picture again, so thousands of them would keep the server busy for seconds.
	scan := []byte{0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, 0}
	same(t, "too many scans", ama.photo(testID(4), slices.Concat(pic[:len(pic)-2], bytes.Repeat(scan, 40), pic[len(pic)-2:])).Status, 422)
	same(t, "too heavy", ama.photo(testID(4), make([]byte, maxBody+1)).Status, 413)
	ama.want(204, "DELETE", "/v1/meals/logs/"+testID(4)+"/photo", nil)
	ama.refused(404, "not_found", "GET", "/v1/meals/logs/"+testID(4)+"/photo", nil)

	// Pages go back in time and skip months with nothing in them.
	ama.want(204, "PUT", "/v1/meals/logs/"+testID(5), ate("2025-06-01", nil, "Long ago"))
	page := ama.want(200, "GET", "/v1/meals/logs", nil)
	same(t, "the first page", len(page.list("logs")), 3)
	page = ama.want(200, "GET", "/v1/meals/logs?before="+page.str("next_before"), nil)
	same(t, "the next", page.get("logs", 0, "name"), "Long ago")
	same(t, "and no more", page.get("next_before"), nil)
	ama.want(204, "DELETE", "/v1/meals/logs/"+testID(5), nil)
	ama.refused(422, "invalid", "GET", "/v1/meals/logs?before=yesterday", nil, "before")

	for field, value := range map[string]any{"date": "2026-03-09", "time_id": "tea", "time_name": "", "name": strings.Repeat("a", 121), "amount": "double", "kcal": 9000, "protein_g": -1, "carbs_g": 2000} {
		x := ate("2026-03-02", nil, "x")
		x[field] = value
		ama.refused(422, "invalid", "PUT", "/v1/meals/logs/"+testID(9), x, field)
	}
	ama.refused(422, "invalid", "PUT", "/v1/meals/logs/nine", ate("2026-03-02", nil, "x"), "id")
}

func TestSharedKitchen(t *testing.T) {
	a := newApp(t)
	ama, kofi, esi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra"), a.add("Esi", "Africa/Accra")
	ama.refused(404, "not_found", "PUT", "/v1/kitchen/ask", nil)
	a.link(ama, kofi, true)
	ama.sets(obj{"avoid": []string{"fish"}})
	kofi.sets(obj{"meal_times": []obj{{"id": "lunch", "name": "Lunch", "size": "main", "order": 30}, {"id": "snack_pm", "name": "", "size": "snack", "order": 1}}})
	kofi.refused(404, "not_found", "POST", "/v1/kitchen/join", nil)
	same(t, "asked", ama.want(200, "PUT", "/v1/kitchen/ask", nil).get("kitchen", "ask"), "me")
	same(t, "he sees it", kofi.meals().get("kitchen", "ask"), "partner")
	kofi.want(200, "DELETE", "/v1/kitchen/ask", nil) // no thanks
	same(t, "she sees that", ama.meals().get("kitchen", "ask"), nil)
	ama.want(200, "PUT", "/v1/kitchen/ask", nil)
	was := ama.meals().names()
	both := kofi.want(200, "POST", "/v1/kitchen/join", nil)
	same(t, "shared", both.get("kitchen", "shared"), true)
	same(t, "four times in all", len(both.list("kitchen", "times")), 4)
	mine := ama.meals()
	same(t, "one plan", mine.names(), both.names())
	for _, x := range was {
		if !slices.Contains(mine.names(), x) {
			t.Errorf("her plan lost %s", x)
		}
	}
	lunch, snack, dinner := both.planned("2026-03-03", "lunch"), both.planned("2026-03-03", "snack_pm"), both.planned("2026-03-03", "dinner")
	if lunch["plate"] == nil || lunch["partner_plate"] == nil || snack["partner_plate"] != nil || dinner["plate"] != nil {
		t.Errorf("who eats when: %v %v %v", lunch, snack, dinner)
	}
	if raw, _ := json.Marshal(lunch["partner_plate"]); strings.Contains(string(raw), "kcal") {
		t.Errorf("he sees her figures: %s", raw)
	}
	same(t, "tilapia doesn't suit her", both.get("sizes", "grilled_tilapia", "suits_partner"), false)
	same(t, "but him", both.get("sizes", "grilled_tilapia", "misfit"), nil)
	kofi.refused(409, "already_shared", "PUT", "/v1/kitchen/ask", nil)

	// A change by one is a change for both, and a new meal never has what the other avoids.
	kofi.want(200, "PUT", "/v1/meals/plan/2026-03-03/lunch", obj{"meal_id": "waakye_bowl"})
	same(t, "she has it too", ama.meals().planned("2026-03-03", "lunch")["meal_id"], "waakye_bowl")
	again := kofi.want(200, "POST", "/v1/meals/plan", obj{"monday": "2026-03-09", "how": "again"})
	same(t, "nothing with fish", ama.meals().num("weeks", 1, "misfits"), 0.0)

	// Leaving gives each their own copy. So does ending the link.
	alone := kofi.want(200, "POST", "/v1/kitchen/leave", nil)
	same(t, "on his own", alone.get("kitchen", "shared"), false)
	same(t, "with his meals", alone.planned("2026-03-10", "lunch")["meal_id"], again.planned("2026-03-10", "lunch")["meal_id"])
	kofi.want(200, "PUT", "/v1/meals/plan/2026-03-03/lunch", obj{"meal_id": "red_red"})
	same(t, "hers stays", ama.meals().planned("2026-03-03", "lunch")["meal_id"], "waakye_bowl")
	kofi.want(200, "PUT", "/v1/kitchen/ask", nil)
	ama.want(200, "POST", "/v1/kitchen/join", nil)
	ama.want(204, "DELETE", "/v1/partner", nil)
	same(t, "unlinked", ama.meals().get("kitchen", "shared"), false)
	same(t, "for both", kofi.meals().get("kitchen", "shared"), false)
	same(t, "with a copy", ama.meals().planned("2026-03-03", "lunch")["meal_id"], "red_red")
	esi.refused(404, "not_found", "POST", "/v1/kitchen/join", nil)
}

func TestPartnerMeals(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	kofi.refused(404, "not_found", "GET", "/v1/partner/meals", nil)
	a.link(ama, kofi, true)
	ama.shares(true, true, true) // an app from before Meals doesn't say
	kofi.refused(403, "not_shared", "GET", "/v1/partner/meals", nil)
	got := ama.want(200, "PUT", "/v1/partner/sharing", obj{"workouts": false, "weight": false, "meals": true, "log_for_me": false})
	same(t, "her switch", got.get("sharing", "meals"), true)
	same(t, "he sees that", kofi.want(200, "GET", "/v1/partner", nil).get("partner", "shares", "meals"), true)
	same(t, "nothing yet", kofi.want(200, "GET", "/v1/partner/meals", nil).list("days"), []any{})
	hers := ama.meals()
	theirs := kofi.want(200, "GET", "/v1/partner/meals", nil)
	same(t, "two weeks", len(theirs.list("days")), 14)
	lunch, _ := meals.BuiltIn().Find(hers.planned("2026-03-03", "lunch")["meal_id"].(string))
	same(t, "her lunch", theirs.get("days", 1, "meals", 1), obj{"time_name": "Lunch", "meal_id": hers.planned("2026-03-03", "lunch")["meal_id"], "name": lunch.ShortName})
}

// Nothing that Kofi can ask for changes when Ama answers the health question, sets a target, fasts, or saves what she ate. Only how much of a
// side to dish up changes, and only in a shared kitchen. This asks everything there is to ask, so it also covers what is added later.
func TestNobodyElseGetsMeals(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, true)
	ama.want(200, "PUT", "/v1/partner/sharing", obj{"workouts": true, "weight": false, "meals": true, "log_for_me": true})
	ama.meals()
	kofi.meals()
	ama.want(204, "PUT", "/v1/meals/logs/"+testID(1), ate("2026-03-02", "lunch", "Before"))
	ama.photo(testID(1), picture(t, 100))
	paths := []string{"/v1/training?mode=shared", "/v1/training?mode=separate", "/v1/meals/logs/" + testID(1) + "/photo"}
	for path, item := range contract().Paths.Map() {
		if item.Get != nil && strings.HasPrefix(path, "/v1/") && !strings.Contains(path, "{") {
			paths = append(paths, path)
		}
	}
	all := func() map[string]string {
		got := map[string]string{}
		for _, path := range paths {
			got[path] = string(kofi.call("GET", path, nil).Raw)
		}
		return got
	}
	private := func() {
		ama.sets(obj{"health_condition": false, "hide_kcal": true, "hours": obj{"dinner": 1200}})
		ama.want(200, "PUT", "/v1/meals/calories", obj{"kcal": 2000}) // a standard portion, so a shared pot stays the same
		ama.want(204, "PUT", "/v1/meals/logs/"+testID(1), ate("2026-03-02", "lunch", "Something private"))
		ama.photo(testID(1), picture(t, 200))
		ama.sets(obj{"health_condition": true})
	}
	for _, step := range []string{"in her own kitchen", "in a shared kitchen"} {
		before := all()
		private()
		for path, got := range all() {
			if got != before[path] {
				t.Errorf("%s, %s tells Kofi something: %s", step, path, got)
			}
			if strings.Contains(got, "Something private") {
				t.Errorf("%s, %s has her log", step, path)
			}
		}
		if step == "in her own kitchen" {
			ama.want(200, "DELETE", "/v1/meals/calories", nil)
			ama.want(200, "PUT", "/v1/kitchen/ask", nil)
			kofi.want(200, "POST", "/v1/kitchen/join", nil)
		}
	}

	there := strings.Join(a.find(ama.id), " ")
	for _, table := range []string{"food_profiles", "kitchen_members", "meal_logs", "check_ins"} {
		if !strings.Contains(there, table) {
			t.Errorf("the search doesn't find %s: %s", table, there)
		}
	}
	ama.want(204, "POST", "/v1/me/delete", obj{"password": password})
	if left := a.find(ama.id); len(left) > 0 {
		t.Errorf("still there after deleting the account: %v", left)
	}
	alone := kofi.meals()
	same(t, "he has the kitchen for himself", alone.get("kitchen", "shared"), false)
	same(t, "with a plan", len(alone.names()), 42)
}

// broken is a connection that stops halfway.
type broken struct{ io.Reader }

func (b broken) Read(p []byte) (int, error) {
	n, err := b.Reader.Read(p)
	if err == io.EOF {
		err = os.ErrDeadlineExceeded
	}
	return n, err
}

// An app throws away what the server calls wrong, so a slow connection must not look like that.
func TestCutShort(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	ama.want(204, "PUT", "/v1/meals/logs/"+testID(1), ate("2026-03-02", "lunch", "Kenkey"))
	for path, kind := range map[string]string{"/v1/meals/logs/" + testID(1): "application/json", "/v1/meals/logs/" + testID(1) + "/photo": "image/jpeg"} {
		r := httptest.NewRequest("PUT", path, broken{strings.NewReader(`{"date":"2026-`)})
		r.Header.Set("Content-Type", kind)
		r.Header.Set("Authorization", "Bearer "+ama.token)
		w := httptest.NewRecorder()
		a.http.ServeHTTP(w, r)
		same(t, kind, w.Code, 503)
	}
}

func skips(date, time string, meal any, name string) obj {
	return but(ate(date, time, name), obj{"meal_id": meal, "planned": true, "kcal": 0, "protein_g": 0, "carbs_g": 0, "fat_g": 0, "skipped": true})
}

func TestSkippedMeal(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, false)
	path := "/v1/meals/logs/" + testID(1)
	lunch := ama.meals().at("2026-03-02", "lunch")

	// She had it with him, with a picture. Then it turns out she skipped it.
	ama.want(204, "PUT", path, both(ate("2026-03-02", "lunch", "Jollof"), nil))
	same(t, "a picture", ama.photo(testID(1), picture(t, 40)).Status, 200)
	same(t, "he is asked", len(kofi.offers()), 1)
	ama.want(204, "PUT", path, but(skips("2026-03-02", "lunch", lunch, "Lunch"), obj{"with_partner": true}))
	got := ama.meals()
	same(t, "skipped", []any{got.get("logs", 0, "skipped"), got.get("logs", 0, "kcal"), got.get("logs", 0, "photo"), got.get("logs", 0, "with")}, []any{true, 0.0, nil, nil})
	same(t, "he isn't asked", len(kofi.offers()), 0)
	same(t, "the plan stays", got.at("2026-03-02", "lunch"), lunch)

	// He says they had it together after all, so she is still asked.
	kofi.want(204, "PUT", "/v1/meals/logs/"+testID(2), but(ate("2026-03-02", "lunch", "Lunch"), obj{"meal_id": lunch, "with_partner": true}))
	same(t, "she is asked", len(ama.offers()), 1)

	// A log without the word is a meal again, also from an older app.
	ama.want(204, "PUT", path, ate("2026-03-02", "lunch", "Kenkey"))
	same(t, "she had it", ama.meals().get("logs", 0, "skipped"), false)

	for _, wrong := range []obj{{"kcal": 10}, {"fat_g": nil}, {"time_id": nil}, {"plate": obj{"part": "half", "kcal": 0, "protein_g": 0, "carbs_g": 0, "fat_g": 0}, "meal_id": nil}} {
		ama.refused(422, "invalid", "PUT", path, but(skips("2026-03-02", "lunch", lunch, "Lunch"), wrong), "skipped")
	}
}

// A meal somebody skipped isn't cooked because of it, and holds nothing in the kitchen still.
func TestSkippedMealInTheKitchen(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-03T08:00:00Z")
	ama := a.add("Ama", "Africa/Accra")
	const old = "kontomire_agushi"
	ama.meals()
	ama.cooks(3, "2026-03-03")
	ama.want(200, "PUT", "/v1/meals/plan/2026-03-03/lunch", obj{"meal_id": old, "whole_pot": true})
	ama.want(204, "PUT", "/v1/meals/logs/"+testID(9), skips("2026-03-03", "lunch", old, "Kontomire"))
	mine := but(ourStew(in("kontomire", 1), in("agushi", 0.25)), obj{"name": "Kontomire, my way", "from": old, "instead": true, "ahead": 3})
	got := ama.addMeal(1, mine)
	same(t, "the pot is still to come", []any{got.at("2026-03-03", "lunch"), got.at("2026-03-04", "lunch")}, []any{testID(1), testID(1)})
	same(t, "what she skipped stays", got.get("logs", 0, "meal_id"), old)
}

// When someone who fasts ate late, and the one day they start later because of it.
func TestLateMeal(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-02T18:00:00Z")
	ama := a.add("Ama", "Africa/Accra")
	ama.sets(obj{"health_condition": false, "birth_year": 1992, "hide_kcal": false})
	late := func(date string, from int) obj { return obj{"later_start": obj{"date": date, "from": from}} }
	ama.refused(422, "invalid", "PATCH", "/v1/meals/settings", late("2026-03-03", 810), "later_start")
	got := ama.sets(obj{"fast_hours": 20, "eating_from": 720})
	same(t, "as usual", got.get("settings", "later_start"), nil)

	dinner := obj{"date": "2026-03-02", "time_id": "dinner", "time_name": "Dinner", "planned": false, "meal_id": nil, "name": "Jollof", "amount": "all", "kcal": nil, "protein_g": nil, "carbs_g": nil}
	path := "/v1/meals/logs/" + testID(1)
	ama.want(204, "PUT", path, but(dinner, obj{"eaten_at": 1050}))
	same(t, "half past five", ama.meals().get("logs", 0, "eaten_at"), 1050.0)
	ama.refused(422, "invalid", "PUT", path, but(dinner, obj{"eaten_at": 1440}), "eaten_at")
	ama.want(204, "PUT", path, dinner)
	same(t, "not said", ama.meals().get("logs", 0, "eaten_at"), nil)
	ama.want(204, "PUT", path, but(dinner, obj{"skipped": true, "eaten_at": 1050, "kcal": 0, "protein_g": 0, "carbs_g": 0, "fat_g": 0}))
	same(t, "nothing was eaten", ama.meals().get("logs", 0, "eaten_at"), nil)

	for name, x := range map[string]obj{"earlier than usual": late("2026-03-03", 720), "longer than the fast": late("2026-03-03", 1200), "too far ahead": late("2026-03-04", 810), "yesterday": late("2026-03-01", 810), "a word": {"later_start": "13:30"}, "half": {"later_start": obj{"date": "2026-03-03"}}} {
		t.Run(name, func(t *testing.T) { ama.refused(422, "invalid", "PATCH", "/v1/meals/settings", x, "later_start") })
	}
	want := obj{"date": "2026-03-03", "from": 810.0}
	same(t, "tomorrow at half past one", ama.sets(late("2026-03-03", 810)).get("settings", "later_start"), want)
	same(t, "other settings leave it", ama.sets(obj{"hide_kcal": true}).get("settings", "later_start"), want)
	same(t, "the usual start stays", ama.meals().get("settings", "eating_from"), 720.0)
	a.at("2026-03-04T08:00:00Z")
	same(t, "the fast after that day counts from it", ama.meals().get("settings", "later_start"), want)
	a.at("2026-03-05T08:00:00Z")
	same(t, "over", ama.meals().get("settings", "later_start"), nil)
	for name, x := range map[string]obj{"taken back": {"later_start": nil}, "another start": {"eating_from": 780}, "another fast": {"fast_hours": 16, "eating_from": 720}, "no fast": {"fast_hours": 0}} {
		ama.sets(obj{"fast_hours": 20, "eating_from": 720})
		ama.sets(late("2026-03-05", 810))
		same(t, name, ama.sets(x).get("settings", "later_start"), nil)
	}
}
