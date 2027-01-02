package httpapi

import (
	"bytes"
	"encoding/json"
	"io"
	"log/slog"
	"mime/multipart"
	"net/http/httptest"
	"net/textproto"
	"strings"
	"testing"
	"time"

	"fitplate/internal/draw"
)

// looks sets up a service that answers with these words.
func (a *app) looks(service string, month int) *painter {
	a.t.Helper()
	p := &painter{}
	at := httptest.NewServer(p)
	a.t.Cleanup(at.Close)
	s, err := draw.New(service, "a-secret-key", at.URL)
	if err != nil {
		a.t.Fatal(err)
	}
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	a.http = New(a.store, Options{Log: log, Push: a.sender, Look: draw.NewReader(s, month, log)})
	return p
}

// says is an answer of the service in the form of both of them.
func (p *painter) says(what any) {
	raw, _ := json.Marshal(what)
	all, _ := json.Marshal(obj{"steps": []obj{{"type": "thought"}, {"type": "model_output", "content": []obj{{"type": "text", "text": string(raw)}}}},
		"output": []obj{{"type": "reasoning"}, {"type": "message", "content": []obj{{"type": "output_text", "text": string(raw)}}}}})
	p.say(200, string(all))
}

// sendsPhoto sends a picture of a meal with its name, when it has one.
func (p person) sendsPhoto(path, name string, picture []byte) answer {
	p.t.Helper()
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	if name != "" {
		_ = form.WriteField("name", name)
	}
	w, _ := form.CreatePart(textproto.MIMEHeader{"Content-Disposition": {`form-data; name="picture"; filename="meal.jpg"`}, "Content-Type": {"image/jpeg"}})
	_, _ = w.Write(picture)
	_ = form.Close()
	r := httptest.NewRequest("POST", path, &body)
	r.Header.Set("Content-Type", form.FormDataContentType())
	r.Header.Set("Authorization", "Bearer "+p.token)
	return p.send(r)
}

func (p person) estimates(status int, code, path, name string, picture []byte) answer {
	p.t.Helper()
	got := p.sendsPhoto(path, name, picture)
	if got.Status != status || code != "" && got.str("code") != code {
		p.t.Fatalf("%s: %d, want %d %s\n%s", path, got.Status, status, code, got.Raw)
	}
	return got
}

var eggsAndRice = obj{"food_in_picture": true, "size_from": "the fork", "questions": []string{"How many eggs?", "", " How many  eggs?"}, "foods": []obj{
	{"name": "Boiled eggs", "grams": 100.4, "missing": []string{}, "made_of": []obj{{"id": "eggs", "grams": 100}, {"id": "no_such_food", "grams": 50}}},
	{"name": "Boiled rice", "grams": 200, "missing": []string{"salad {cream}"}, "made_of": []obj{{"id": "cooked_rice", "grams": 200}}},
	{"name": "Nothing", "grams": 0, "missing": []string{}, "made_of": []obj{}},
}}

func TestEstimates(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	const path, fix = "/v1/meals/estimate", "/v1/meals/estimate/correct"
	same(t, "no service, no offer", ama.want(200, "GET", "/v1/me", nil).get("estimate_service"), nil)
	p, photo := a.looks("gemini", 100), picture(t, 300)
	p.says(eggsAndRice)
	same(t, "the first account can", ama.want(200, "GET", "/v1/me", nil).get("estimate_service"), "gemini")
	same(t, "and was not asked", ama.want(200, "GET", "/v1/me", nil).get("estimate_with"), nil)
	same(t, "the next can't", kofi.want(200, "GET", "/v1/me", nil).get("estimate_service"), nil)
	ama.refused(422, "invalid", "PATCH", "/v1/me", obj{"estimate_with": "someone"}, "estimate_with")

	// Nothing leaves before they agreed to this. Drawings are another question.
	ama.estimates(409, "estimates_off", path, "Eggs and rice", photo)
	for _, answer := range []obj{{"draw_with": "gemini"}, {"estimate_with": "no"}, {"estimate_with": "openai"}} {
		ama.want(200, "PATCH", "/v1/me", answer)
		ama.estimates(409, "estimates_off", path, "Eggs and rice", photo)
		ama.estimates(409, "estimates_off", "/v1/kitchen/recipe", "Eggs and rice", photo)
	}
	kofi.want(200, "PATCH", "/v1/me", obj{"estimate_with": "gemini"})
	kofi.estimates(409, "estimates_off", path, "Eggs and rice", photo)
	same(t, "nothing was sent", p.asked(), 0)

	ama.want(200, "PATCH", "/v1/me", obj{"estimate_with": "gemini"})
	ama.estimates(422, "invalid", path, " ", photo)
	ama.estimates(422, "invalid", path, "Eggs", []byte("not a picture"))
	same(t, "nothing was sent for a mistake", p.asked(), 0)
	got := ama.estimates(200, "", path, "Eggs \"and\" rice", photo)
	same(t, "foods", len(got.list("foods")), 2)
	same(t, "the figures are ours", []any{got.get("foods", 0, "grams"), got.get("foods", 0, "kcal"), got.get("foods", 0, "protein_g"), got.get("foods", 0, "fat_g")}, []any{100.0, 150.0, 13.5, 10.6})
	same(t, "only what we know", len(got.get("foods", 0, "parts").([]any)), 1)
	same(t, "what is left out is named", got.get("foods", 1, "left_out", 0), "salad cream")
	same(t, "one question", len(got.list("questions")), 1)
	sent := p.got[0]
	for _, want := range []string{`/v1beta/interactions a-secret-key`, `"store":false`, `"model":"gemini-helium"`, `They call it: \"Eggs and rice\".`, `cooked_rice`, `"mime_type":"image/jpeg"`} {
		if !strings.Contains(sent, want) {
			t.Errorf("%s wasn't sent", want)
		}
	}
	for _, private := range []string{"Ama", "ama@", ama.id, "2026"} {
		if strings.Contains(sent, private) {
			t.Errorf("%s was sent", private)
		}
	}

	// A correction sends words, no picture, and the grams as they are now.
	foods := got.Body.(obj)["foods"].([]any)
	foods[0].(obj)["grams"] = 50
	p.says(obj{"food_in_picture": true, "size_from": "", "questions": []string{}, "foods": []obj{{"name": "Boiled egg", "grams": 75, "missing": []string{}, "made_of": []obj{{"id": "eggs", "grams": 75}}}}})
	fixed := ama.want(200, "POST", fix, obj{"name": "Eggs and rice", "foods": foods, "said": strings.Repeat("Question: How many eggs? ", 20) + "Answer: one and a half eggs"})
	same(t, "one and a half", fixed.get("foods", 0, "kcal"), 112.5)
	if s := p.got[1]; strings.Contains(s, "image/jpeg") || !strings.Contains(s, "one and a half eggs") || !strings.Contains(s, `\"grams\":50`) {
		t.Error("the correction was sent in another way:", s[len(s)-900:])
	}
	ama.refused(422, "invalid", "POST", fix, obj{"name": "Eggs", "foods": foods, "said": " "}, "said")
	ama.refused(422, "invalid", "POST", fix, obj{"name": "Eggs", "foods": foods, "said": strings.Repeat("egg ", 301)}, "said")
	ama.refused(422, "invalid", "POST", fix, obj{"name": "Eggs", "foods": []any{}, "said": "no eggs"}, "foods")

	// No food, an answer that can't be read, and a service that is down.
	p.says(obj{"food_in_picture": false, "size_from": "", "questions": []string{}, "foods": []obj{}})
	ama.estimates(422, "no_food", path, "Eggs", photo)
	p.say(200, `{"steps":[{"type":"model_output","content":[{"type":"text","text":"I can't"}]}]}`)
	ama.estimates(502, "estimate_failed", path, "Eggs", photo)
	p.say(500, "{}")
	ama.estimates(502, "estimate_failed", path, "Eggs", photo)

	// Who sees no figures gets none, but can have a recipe.
	before := p.asked()
	ama.want(200, "PATCH", "/v1/meals/settings", obj{"health_condition": true})
	ama.estimates(409, "figures_off", path, "Eggs", photo)
	ama.refused(409, "figures_off", "POST", fix, obj{"name": "Eggs", "foods": foods, "said": "no eggs"})
	same(t, "nothing was sent for her", p.asked(), before)
}

// What is in a packet or bottle goes by its label, and the grams they change go with it.
func TestEstimateByLabel(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	p, photo := a.looks("gemini", 100), picture(t, 300)
	const path = "/v1/meals/estimate"
	ama.want(200, "PATCH", "/v1/me", obj{"estimate_with": "gemini"})
	coke := obj{"from": "known", "unit": "ml", "kcal": 42, "protein_g": 0, "carbs_g": 10.6, "fat_g": 0}
	bottle := func(label obj) obj {
		return obj{"name": "Coca-Cola", "grams": 330, "missing": []string{"cola"}, "made_of": []obj{{"id": "sugar", "grams": 35}}, "label": label}
	}
	answer := func(foods ...obj) {
		p.says(obj{"food_in_picture": true, "size_from": "the bottle", "questions": []string{}, "foods": foods})
	}
	answer(bottle(coke), obj{"name": "Boiled eggs", "grams": 100, "missing": []string{}, "made_of": []obj{{"id": "eggs", "grams": 100}}, "label": but(coke, obj{"from": "none"})})
	got := ama.estimates(200, "", path, "Coke and eggs", photo)
	same(t, "the bottle", []any{got.get("foods", 0, "kcal"), got.get("foods", 0, "carbs_g"), got.get("foods", 0, "label", "from"), len(got.get("foods", 0, "parts").([]any)), len(got.get("foods", 0, "left_out").([]any))}, []any{138.6, 35.0, "known", 0, 0})
	if _, has := got.Body.(obj)["foods"].([]any)[1].(obj)["label"]; has {
		t.Error("eggs have no label")
	}

	// Half of it, and back to the service in words.
	foods := got.Body.(obj)["foods"].([]any)
	foods[0].(obj)["grams"] = 165
	ama.want(200, "POST", path+"/correct", obj{"name": "Coke and eggs", "foods": foods, "said": "three eggs"})
	if s := p.got[1]; !strings.Contains(s, `\"grams\":165`) || !strings.Contains(s, `\"carbs_g\":10.6`) {
		t.Error("the label wasn't sent along")
	}
	foods[0].(obj)["label"] = but(coke, obj{"carbs_g": 90})
	ama.refused(422, "invalid", "POST", path+"/correct", obj{"name": "Coke", "foods": foods, "said": "three eggs"}, "foods")

	// Figures that can't be on a label count for nothing.
	for _, wrong := range []obj{{"kcal": 1800}, {"carbs_g": 101}, {"carbs_g": 80}, {"from": "a guess"}, {"unit": "oz"}} {
		answer(bottle(but(coke, wrong)))
		if got := ama.estimates(200, "", path, "Coke", photo); got.get("foods", 0, "kcal") != 140.0 {
			t.Errorf("%v: %s", wrong, got.Raw)
		}
	}
}

func TestNameFromPicture(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	p, photo := a.looks("gemini", 15), picture(t, 300)
	p.says(obj{"food_in_picture": true, "names": []string{"Palm nut soup", " palm nut soup", "", "Light  soup", "Groundnut soup", "Okro soup", "Fifth"}})
	const path = "/v1/meals/name"
	ama.estimates(409, "estimates_off", path, "", photo)
	same(t, "nothing was sent", p.asked(), 0)
	ama.want(200, "PATCH", "/v1/me", obj{"estimate_with": "gemini"})
	ama.estimates(422, "invalid", path, "", []byte("not a picture"))
	same(t, "four, once each", ama.estimates(200, "", path, "", photo).Body, obj{"names": []any{"Palm nut soup", "Light soup", "Groundnut soup", "Okro soup"}})
	for _, private := range []string{"Ama", ama.id} {
		if strings.Contains(p.got[0], private) {
			t.Errorf("%s was sent", private)
		}
	}
	// Names have limits of their own, also for who sees no figures.
	ama.want(200, "PATCH", "/v1/meals/settings", obj{"health_condition": true})
	for range 15*draw.NamesForALook - 1 {
		ama.estimates(200, "", path, "", photo)
	}
	ama.estimates(409, "too_many_estimates", path, "", photo)
	p.says(obj{"food_in_picture": false, "names": []string{"A cat"}})
	ama.estimates(422, "no_food", "/v1/kitchen/recipe", "Soup", photo)
	a.later(31 * 24 * time.Hour)
	ama.signIn().estimates(422, "no_food", path, "", photo)
}

func TestRecipeFromPicture(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	p, photo := a.looks("openai", 100), picture(t, 300)
	ama.want(200, "PATCH", "/v1/me", obj{"estimate_with": "openai"})
	p.says(obj{"food_in_picture": true, "suits": "main", "minutes": 45, "side": "jollof", "missing": []string{"1 tbsp soy sauce"}, "unsure": []string{},
		"plate": []obj{{"part": "starch", "words": "Jollof  rice", "quarters": 2}, {"part": "gold", "words": "Gold", "quarters": 1}, {"part": "starch", "words": "Fried plantain", "quarters": 1}, {"part": "veg", "words": "Salad", "quarters": 1}},
		"foods": []obj{{"food": "rice", "amount": 1.25}, {"food": "rice", "amount": 2}, {"food": "gold", "amount": 1}, {"food": "eggs", "amount": 0}, {"food": "tomatoes", "amount": 2.3333}}, "steps": []string{"Wash the rice.", " ", "Cook it."}})
	got := ama.estimates(200, "", "/v1/kitchen/recipe", "Jollof", photo)
	same(t, "foods we have, once each", got.Body.(obj)["foods"], []any{obj{"food": "rice", "amount": 1.25}, obj{"food": "tomatoes", "amount": 2.33}})
	same(t, "a side that cooks in the pot is none", got.get("side"), "")
	same(t, "steps", got.Body.(obj)["steps"], []any{"Wash the rice.", "Cook it."})
	same(t, "one line for each part", got.Body.(obj)["plate"], []any{obj{"part": "starch", "words": "Jollof rice, and fried plantain", "quarters": 3.}, obj{"part": "veg", "words": "Salad", "quarters": 1.}})
	for _, want := range []string{"/v1/responses Bearer a-secret-key", `"store":false`, "data:image/jpeg;base64,", `"strict":true`} {
		if !strings.Contains(p.got[0], want) {
			t.Errorf("%s wasn't sent", want)
		}
	}
	// It fits the form of an own meal as it is.
	d := got.Body.(obj)
	ama.want(200, "PUT", "/v1/kitchen/meals/"+testID(1), obj{"name": "Sunday jollof", "suits": d["suits"], "serves": d["serves"], "foods": d["foods"], "steps": d["steps"], "minutes": d["minutes"], "planned": false, "plate": d["plate"]})
	kept := ama.want(200, "GET", "/v1/meals", nil).get("own", "meals").([]any)[0].(obj)
	same(t, "the words for the plate are kept", []any{kept["meal"].(obj)["plate"], kept["typed"].(obj)["plate"]}, []any{d["plate"], d["plate"]})
	p.says(obj{"food_in_picture": true, "suits": "main", "minutes": 45, "side": "none", "missing": []string{}, "unsure": []string{}, "plate": []obj{}, "foods": []obj{}, "steps": []string{"Cook it."}})
	ama.estimates(422, "no_food", "/v1/kitchen/recipe", "Jollof", photo)
}

func TestPlateFromPicture(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	p, photo := a.looks("gemini", 15), picture(t, 300)
	const path = "/v1/meals/plate"
	ama.estimates(409, "estimates_off", path, "Fried yam", photo)
	ama.want(200, "PATCH", "/v1/me", obj{"estimate_with": "gemini"})
	ama.estimates(422, "invalid", path, "", photo)
	same(t, "nothing was sent", p.asked(), 0)
	p.says(obj{"food_in_picture": true, "plate": []obj{{"part": "starch", "words": "Fried yam", "quarters": 2}, {"part": "protein", "words": "Fried chicken", "quarters": 1}}})
	same(t, "no shares when they aren't a whole plate", ama.estimates(200, "", path, "Fried yam", photo).Body, obj{"plate": []any{obj{"part": "starch", "words": "Fried yam"}, obj{"part": "protein", "words": "Fried chicken"}}})
	p.says(obj{"food_in_picture": true, "plate": []obj{}})
	ama.estimates(422, "no_food", path, "Fried yam", photo)
}

func TestEstimateLimits(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	p, photo := a.looks("gemini", draw.LooksADay+1), picture(t, 100)
	p.says(eggsAndRice)
	if err := a.store.LetEstimate(t.Context(), kofi.id, true); err != nil {
		t.Fatal(err)
	}
	for _, who := range []person{ama, kofi} {
		who.want(200, "PATCH", "/v1/me", obj{"estimate_with": "gemini"})
	}
	for range draw.LooksADay {
		ama.estimates(200, "", "/v1/meals/estimate", "Eggs", photo)
	}
	ama.estimates(409, "too_many_estimates", "/v1/meals/estimate", "Eggs", photo)
	kofi.estimates(200, "", "/v1/meals/estimate", "Eggs", photo)
	kofi.estimates(409, "too_many_estimates", "/v1/meals/estimate", "Eggs", photo) // everyone together
	a.later(25 * time.Hour)
	ama.estimates(409, "too_many_estimates", "/v1/meals/estimate", "Eggs", photo)
	a.later(30 * 24 * time.Hour)
	ama = ama.signIn()
	ama.estimates(200, "", "/v1/meals/estimate", "Eggs", photo)
	same(t, "asked", p.asked(), draw.LooksADay+2)
}

func TestEstimatedLog(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	log := but(ate("2026-03-02", nil, "Eggs and rice"), obj{"kcal": 400, "estimated": true})
	ama.want(204, "PUT", logPath(1), log)
	same(t, "kept", ama.logOf(1).get("estimated"), true)
	ama.want(204, "PUT", logPath(1), but(log, obj{"estimated": false, "kcal": 380}))
	same(t, "changed by hand", ama.logOf(1).get("estimated"), false)
	ama.refused(422, "invalid", "PUT", logPath(2), but(log, obj{"kcal": nil, "protein_g": nil, "carbs_g": nil, "fat_g": nil}), "estimated")
}

// What a label said goes with the log, so it can be kept as something ready.
func TestLogWithLabel(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	label := obj{"from": "known", "unit": "ml", "size": 330.0, "kcal": 42.0, "protein_g": 0.0, "carbs_g": 10.6, "fat_g": 0.0}
	log := but(ate("2026-03-02", nil, "Coca-Cola"), obj{"kcal": 140, "estimated": true, "label": label})
	ama.want(204, "PUT", logPath(1), log)
	same(t, "kept", ama.logOf(1).get("label"), label)
	ama.want(204, "PUT", logPath(1), but(log, obj{"label": nil}))
	same(t, "taken away", ama.logOf(1).get("label"), nil)
	for _, wrong := range []obj{{"size": 0}, {"kcal": 1800}, {"carbs_g": 90}, {"from": "guess"}, {"unit": "oz"}} {
		ama.refused(422, "invalid", "PUT", logPath(2), but(log, obj{"label": but(label, wrong)}), "label")
	}
	ama.refused(422, "invalid", "PUT", logPath(2), but(log, obj{"meal_id": "waakye_bowl", "estimated": false}), "label")
}
