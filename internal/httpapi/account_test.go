package httpapi

import (
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"fitplate/internal/store"
)

func TestSigningIn(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	nobody := person{app: a}

	if got := ama.want(200, "GET", "/v1/me", nil); got.str("name") != "Ama" || got.str("id") != ama.id || strings.Contains(string(got.Raw), "argon2") {
		t.Errorf("wrong account: %s", got.Raw)
	}
	if got := nobody.want(200, "POST", "/v1/auth/login", obj{"email": " AMA@example.com ", "password": password}); !strings.HasPrefix(got.str("token"), "fp_") {
		t.Errorf("no token: %s", got.Raw)
	}
	wrong := nobody.refused(401, "wrong_login", "POST", "/v1/auth/login", obj{"email": ama.email, "password": "not the password"})
	unknown := nobody.refused(401, "wrong_login", "POST", "/v1/auth/login", obj{"email": "kofi@example.com", "password": password})
	if string(wrong.Raw) != string(unknown.Raw) {
		t.Error("the answer gives away who has an account")
	}
	nobody.refused(401, "not_signed_in", "GET", "/v1/me", nil)
	forged := ama
	forged.token += "x"
	forged.refused(401, "not_signed_in", "GET", "/v1/me", nil)

	// Signing out ends one device. "Everywhere" ends them all.
	second, third := ama.signIn(), ama.signIn()
	second.want(204, "POST", "/v1/auth/logout", nil)
	second.refused(401, "not_signed_in", "GET", "/v1/me", nil)
	third.want(204, "POST", "/v1/auth/logout", obj{"everywhere": true})
	ama.refused(401, "not_signed_in", "GET", "/v1/me", nil)
}

func TestASignInLastsWhileItIsUsed(t *testing.T) {
	a := newApp(t)
	used, unused := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	for range 3 {
		a.later(60 * 24 * time.Hour)
		used.want(200, "GET", "/v1/me", nil)
	}
	unused.refused(401, "not_signed_in", "GET", "/v1/me", nil)
}

func TestGuessingPasswordsIsSlowedDown(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	nobody := person{app: a}
	for range 10 {
		nobody.refused(401, "wrong_login", "POST", "/v1/auth/login", obj{"email": ama.email, "password": "not the password"})
	}
	got := nobody.refused(429, "too_many_tries", "POST", "/v1/auth/login", obj{"email": ama.email, "password": password})
	if got.Header.Get("Retry-After") == "" {
		t.Error("no Retry-After")
	}
	ama.want(200, "GET", "/v1/me", nil) // phones already signed in carry on
	a.later(16 * time.Minute)
	ama.signIn()
}

func TestCookieForWebsites(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	got := person{app: a}.want(200, "POST", "/v1/auth/login", obj{"email": ama.email, "password": password, "use_cookie": true})
	if _, there := got.Body.(obj)["token"]; there {
		t.Error("scripts can see the token")
	}
	cookies := (&http.Response{Header: got.Header}).Cookies()
	if len(cookies) != 1 || !cookies[0].HttpOnly || cookies[0].SameSite != http.SameSiteLaxMode {
		t.Fatalf("cookie: %v", got.Header)
	}
	try := func(site string) answer {
		r := httptest.NewRequest("POST", "/v1/auth/logout", nil)
		r.AddCookie(cookies[0])
		r.Header.Set("Sec-Fetch-Site", site)
		return a.send(r)
	}
	if got := try("cross-site"); got.Status != 403 || got.str("code") != "cross_site" {
		t.Errorf("another website got %d", got.Status)
	}
	if got := try("same-origin"); got.Status != 204 {
		t.Errorf("our own website got %d: %s", got.Status, got.Raw)
	}
	if got := try("same-origin"); got.Status != 401 {
		t.Errorf("still signed in after signing out: %d", got.Status)
	}
}

func TestChangingYourAccount(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	got := ama.want(200, "PATCH", "/v1/me", obj{"name": " Ama Serwaa ", "experience": "regular", "warm_up": false})
	if got.str("name") != "Ama Serwaa" || got.str("experience") != "regular" || got.get("warm_up") != false || got.str("timezone") != "Africa/Accra" {
		t.Errorf("%s", got.Raw)
	}
	ama.refused(422, "invalid", "PATCH", "/v1/me", obj{"name": " ", "timezone": "Accra", "experience": "expert"}, "name", "timezone", "experience")

	other := ama.signIn()
	ama.refused(403, "wrong_password", "PUT", "/v1/me/password", obj{"current_password": "nope", "new_password": "another long password"})
	ama.refused(422, "invalid", "PUT", "/v1/me/password", obj{"current_password": password, "new_password": "short"}, "new_password")
	ama.want(204, "PUT", "/v1/me/password", obj{"current_password": password, "new_password": "another long password"})
	ama.want(200, "GET", "/v1/me", nil)
	other.refused(401, "not_signed_in", "GET", "/v1/me", nil)
	person{app: a}.refused(401, "wrong_login", "POST", "/v1/auth/login", obj{"email": ama.email, "password": password})
}

func TestFollowAlongSettings(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	if got := ama.want(200, "GET", "/v1/me", nil); got.get("follow_along") != true || got.get("voice") != true || got.get("countdowns", "rest") != nil || len(got.get("countdowns").(obj)) != 8 || got.get("pair_exercises") != false || got.get("cool_down") != false {
		t.Errorf("a new account: %s", got.Raw)
	}
	ama.want(200, "PATCH", "/v1/me", obj{"countdowns": obj{"rest": 90, "rep": 0, "pair": 20}, "voice": false, "pair_exercises": true, "cool_down": true})
	ama.want(200, "PATCH", "/v1/me", obj{"countdowns": obj{"rest": nil, "swap": 20}, "follow_along": false})
	got := ama.want(200, "GET", "/v1/me", nil)
	if got.get("countdowns", "rest") != nil || got.num("countdowns", "rep") != 0 || got.get("countdowns", "rep") == nil || got.num("countdowns", "swap") != 20 || got.get("voice") != false || got.get("follow_along") != false || got.get("pair_exercises") != true || got.get("cool_down") != true || got.num("countdowns", "pair") != 20 {
		t.Errorf("saved: %s", got.Raw)
	}
	ama.refused(422, "invalid", "PATCH", "/v1/me", obj{"countdowns": obj{"rest": 5, "nap": 60, "pair": 4}}, "countdowns.rest", "countdowns.pair", "countdowns.nap")
	if again := ama.want(200, "GET", "/v1/me", nil); string(again.Raw) != string(got.Raw) {
		t.Errorf("a refused change was partly saved: %s", again.Raw)
	}
}

func TestEquipment(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	if got := ama.want(200, "GET", "/v1/me/equipment", nil); len(got.list("items")) != 2 {
		t.Errorf("start: %s", got.Raw)
	}
	plates := obj{"bar_kg": 0.5, "max_per_end": 4, "plates": []obj{{"plate_kg": 3, "quantity": 8}, {"plate_kg": 2.5, "quantity": 4}, {"plate_kg": 1.25, "quantity": 4}}}
	got := ama.want(200, "PUT", "/v1/me/equipment", obj{"items": []string{"dumbbells", "chair"}, "plates": plates})
	if len(got.list("plate_loads")) != len(got.list("dumbbell_weights_kg")) || got.num("plate_loads", 0, "weight_kg") != 3 {
		t.Errorf("loads: %s", got.Raw)
	}
	// Targets then use only what the plates can make.
	squat := ama.target("goblet_squat")
	if squat.num("sets", 0, "weight_kg") != 5.5 || len(squat.list("sets", 0, "plates_per_end")) != 1 {
		t.Errorf("squat: %v", squat.Body)
	}
	ama.refused(422, "invalid", "PUT", "/v1/training/targets/goblet_squat", obj{"weight_kg": 6}, "weight_kg")

	got = ama.want(200, "PUT", "/v1/me/equipment", obj{"items": []string{"dumbbells"}, "dumbbell_weights_kg": []float64{10, 5, 5, 7.5}})
	if len(got.list("dumbbell_weights_kg")) != 3 || got.get("plates") != nil || len(got.list("plate_loads")) != 0 {
		t.Errorf("fixed weights: %s", got.Raw)
	}
	ama.refused(422, "invalid", "PUT", "/v1/me/equipment", obj{"items": []string{"sofa"}, "dumbbell_weights_kg": []float64{0}}, "items[0]", "dumbbell_weights_kg[0]")
	ama.refused(422, "invalid", "PUT", "/v1/me/equipment", obj{"items": []string{"dumbbells"}, "plates": obj{"bar_kg": 1, "max_per_end": 2, "plates": []obj{{"plate_kg": 5, "quantity": 2}}}}, "plates.plates")
	ama.refused(422, "invalid", "PUT", "/v1/me/equipment", obj{}, "items")
}

func TestANewAccountStartsWithTheHomeSet(t *testing.T) {
	a := newApp(t)
	u, err := a.store.AddUser(t.Context(), store.User{Name: "Esi", Email: "esi@example.com", PasswordHash: passwordHash(), Timezone: "Africa/Accra"})
	if err != nil {
		t.Fatal(err)
	}
	esi := person{a, u.ID, u.Email, ""}.signIn()
	got := esi.want(200, "GET", "/v1/me/equipment", nil)
	if want := "[3 5.5 6.5 8 9 11.5 12.5 14 15 17.5 20]"; fmt.Sprint(got.list("dumbbell_weights_kg")) != want {
		t.Errorf("weights: %s, want %s", got.Raw, want)
	}
	if squat := esi.target("goblet_squat"); squat.num("sets", 0, "weight_kg") != 5.5 || len(squat.list("sets", 0, "plates_per_end")) != 1 {
		t.Errorf("squat: %v", squat.Body)
	}
}

func TestPartner(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Europe/London")
	if got := ama.want(200, "GET", "/v1/partner", nil); got.get("partner") != nil {
		t.Errorf("%s", got.Raw)
	}
	a.link(ama, kofi, true)
	got := ama.want(200, "GET", "/v1/partner", nil)
	if got.str("partner", "name") != "Kofi" || got.get("partner", "can_log_for_them") != true || strings.Contains(string(got.Raw), "@") {
		t.Errorf("%s", got.Raw)
	}
}

func TestBadRequests(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	ama.refused(400, "bad_request", "PATCH", "/v1/me", `{"name":`)
	ama.refused(400, "bad_request", "PATCH", "/v1/me", `{"nme": "Ama"}`)
	ama.refused(400, "bad_request", "PATCH", "/v1/me", `{"name": "Ama"} {}`)
	ama.refused(400, "bad_request", "PATCH", "/v1/me", "")
	ama.refused(422, "invalid", "PATCH", "/v1/me", `{"name": 5}`, "name")
	ama.refused(413, "too_large", "PATCH", "/v1/me", `{"name": "`+strings.Repeat("a", maxBody)+`"}`)
	ama.refused(404, "not_found", "GET", "/v1/nothing", nil)
	if got := ama.refused(405, "method_not_allowed", "DELETE", "/v1/me", nil); !strings.Contains(got.Header.Get("Allow"), "PATCH") {
		t.Errorf("Allow: %q", got.Header.Get("Allow"))
	}
	form := httptest.NewRequest("PATCH", "/v1/me", strings.NewReader("name=Ama"))
	form.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	form.Header.Set("Authorization", "Bearer "+ama.token)
	if got := a.send(form); got.Status != 400 {
		t.Errorf("a form got %d", got.Status)
	}
}

func TestService(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	nobody := person{app: a}
	nobody.want(200, "GET", "/healthz", nil)
	if got := nobody.want(200, "GET", "/openapi.yaml", nil); !strings.HasPrefix(string(got.Raw), "openapi:") {
		t.Error("that isn't the contract")
	}
	got := ama.want(200, "GET", "/v1/catalogue", nil)
	if len(got.list("exercises")) != 70 || got.Header.Get("ETag") == "" {
		t.Errorf("%d exercises, tag %q", len(got.list("exercises")), got.Header.Get("ETag"))
	}
	again := httptest.NewRequest("GET", "/v1/catalogue", nil)
	again.Header.Set("Authorization", "Bearer "+ama.token)
	again.Header.Set("If-None-Match", got.Header.Get("ETag"))
	if got := a.send(again); got.Status != 304 || len(got.Raw) != 0 {
		t.Errorf("same catalogue sent again: %d", got.Status)
	}
	if got := ama.want(200, "GET", "/v1/me", nil); got.Header.Get("Cache-Control") != "no-store" {
		t.Error("private answers can be cached")
	}
}

func TestAddressBehindAProxy(t *testing.T) {
	r := httptest.NewRequest("GET", "/", nil)
	r.RemoteAddr = "10.0.0.1:999"
	r.Header.Set("X-Forwarded-For", "1.1.1.1, 2001:db8:1:2:3::4")
	if got := (&server{}).address(r); got != "10.0.0.1" {
		t.Errorf("trusted a header anyone can send: %s", got)
	}
	if got := (&server{opt: Options{BehindProxy: true}}).address(r); got != "2001:db8:1:2::/64" {
		t.Errorf("behind a proxy: %s", got)
	}
}

// Two phones changing different settings at the same moment both get their way.
func TestSettingsChangedAtTheSameMoment(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	for range 5 {
		ama.want(200, "PATCH", "/v1/me", obj{"voice": false, "cool_down": false, "follow_along": false, "pair_exercises": false})
		var all sync.WaitGroup
		for _, name := range []string{"voice", "cool_down", "follow_along", "pair_exercises"} {
			all.Go(func() { ama.want(200, "PATCH", "/v1/me", obj{name: true}) })
		}
		all.Wait()
		got := ama.want(200, "GET", "/v1/me", nil)
		for _, name := range []string{"voice", "cool_down", "follow_along", "pair_exercises"} {
			same(t, name, got.get(name), true)
		}
	}
}

// The old password was right when it was checked, and then it was changed on another phone.
func TestSignInWhileThePasswordChanges(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	u, err := a.store.UserByEmail(t.Context(), ama.email)
	if err != nil {
		t.Fatal(err)
	}
	if err := a.store.SetPassword(t.Context(), ama.id, HashPassword("another long password"), nil); err != nil {
		t.Fatal(err)
	}
	if err := a.store.AddLogin(t.Context(), []byte("late"), u, "", a.store.Now().Add(time.Hour)); !errors.Is(err, store.ErrNotFound) {
		t.Errorf("signed in with the old password: %v", err)
	}
}
