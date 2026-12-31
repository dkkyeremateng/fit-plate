package httpapi

import (
	"bytes"
	"database/sql"
	"fmt"
	"os"
	"strings"
	"testing"
	"time"
)

func (p person) newLink(label string) (code, id string) {
	p.t.Helper()
	got := p.want(200, "POST", "/v1/invites", obj{"label": label})
	return got.str("code"), got.str("invite", "id")
}

func joining(code, name string) obj {
	return obj{"code": code, "name": name, "email": strings.ToLower(name) + "@example.com", "password": password, "timezone": "Europe/London", "adult": true, "agrees": true}
}

// join makes an account with a link.
func (a *app) join(code, name string) person {
	a.t.Helper()
	got := person{app: a}.want(200, "POST", "/v1/auth/signup", joining(code, name))
	return person{a, got.str("user", "id"), got.str("user", "email"), got.str("token")}
}

func TestSignUpWithALink(t *testing.T) {
	a := newApp(t)
	ama, kofi, nobody := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra"), person{app: a}
	same(t, "the first account can invite", ama.want(200, "GET", "/v1/me", nil).get("can_invite"), true)
	same(t, "others can't", kofi.want(200, "GET", "/v1/me", nil).get("can_invite"), false)
	kofi.refused(403, "not_allowed", "POST", "/v1/invites", obj{})
	nobody.refused(401, "not_signed_in", "POST", "/v1/invites", obj{})
	ama.refused(422, "invalid", "POST", "/v1/invites", obj{"label": strings.Repeat("a", 41)}, "label")

	code, _ := ama.newLink(" Esi ")
	list := ama.want(200, "GET", "/v1/invites", nil)
	same(t, "the label", list.get("invites", 0, "label"), "Esi")
	same(t, "it lasts a week", list.get("invites", 0, "expires_at"), "2026-03-09T18:00:00Z")
	same(t, "not used", list.get("invites", 0, "used_at"), nil)
	if strings.Contains(string(list.Raw), code) {
		t.Error("the list gives the code away")
	}
	same(t, "someone else's list", len(kofi.want(200, "GET", "/v1/invites", nil).list("invites")), 0)
	for range 2 { // looking doesn't use it up
		same(t, "who it is from", nobody.want(200, "POST", "/v1/auth/signup/check", obj{"code": code}).str("name"), "Ama")
	}
	nobody.refused(404, "invite_not_found", "POST", "/v1/auth/signup/check", obj{"code": code + "x"})
	nobody.refused(404, "invite_not_found", "POST", "/v1/auth/signup", joining("", "Esi"))

	bad := joining(code, "Esi")
	for field, value := range map[string]any{"name": " ", "email": "esi", "password": "short", "timezone": "Accra", "adult": false, "agrees": false, "device_name": strings.Repeat("a", 61)} {
		nobody.refused(422, "invalid", "POST", "/v1/auth/signup", with(bad, field, value), field)
	}
	nobody.refused(422, "invalid", "POST", "/v1/auth/signup", with(bad, "email", "Esi <esi@example.com>"), "email")
	nobody.refused(409, "email_taken", "POST", "/v1/auth/signup", with(bad, "email", "KOFI@example.com"))

	esi := a.join(code, "Esi")
	me := esi.want(200, "GET", "/v1/me", nil)
	same(t, "the setup is still to do", me.get("set_up"), false)
	same(t, "they can't invite", me.get("can_invite"), false)
	same(t, "their time zone", me.get("timezone"), "Europe/London")
	same(t, "no equipment yet", len(esi.want(200, "GET", "/v1/me/equipment", nil).list("items")), 0)
	same(t, "nobody's partner", esi.partner().get("partner"), nil)
	esi.signIn()
	nobody.refused(404, "invite_not_found", "POST", "/v1/auth/signup", joining(code, "Yaw"))
	nobody.refused(404, "invite_not_found", "POST", "/v1/auth/signup/check", obj{"code": code})
	same(t, "used", ama.want(200, "GET", "/v1/invites", nil).get("invites", 0, "used_at"), "2026-03-02T18:00:00Z")

	// The setup ends with the first workouts.
	esi.want(200, "PUT", "/v1/me/equipment", obj{"items": []string{"band"}})
	answers := obj{"goal": "stay_fit", "minutes": 30, "workouts_a_week": 3, "experience": "some", "leave_out": []string{}, "bodyweight_only": false}
	draft := esi.want(200, "POST", "/v1/training/plan/drafts", answers)
	same(t, "looking at workouts isn't enough", esi.want(200, "GET", "/v1/me", nil).get("set_up"), false)
	workouts := []obj{}
	for _, w := range draft.list("workouts") {
		list := []obj{}
		for _, e := range w.(obj)["exercises"].([]any) {
			list = append(list, obj{"exercise_id": e.(obj)["exercise_id"], "sets": e.(obj)["sets"]})
		}
		workouts = append(workouts, obj{"label": w.(obj)["label"], "exercises": list})
	}
	same(t, "nothing to offer after it", esi.want(200, "PUT", "/v1/training/plan", with(answers, "workouts", workouts)).get("offer"), nil)
	me = esi.want(200, "GET", "/v1/me", nil)
	same(t, "set up", me.get("set_up"), true)
	same(t, "their experience", me.get("experience"), "some")

	a.later(31 * 24 * time.Hour)
	same(t, "used links leave the list", len(ama.want(200, "GET", "/v1/invites", nil).list("invites")), 0)
}

func TestLinksThatStopWorking(t *testing.T) {
	a := newApp(t)
	ama, nobody := a.add("Ama", "Africa/Accra"), person{app: a}
	gone := func(what, code string) {
		t.Helper()
		same(t, what, nobody.call("POST", "/v1/auth/signup", joining(code, "Esi")).str("code"), "invite_not_found")
	}
	code, id := ama.newLink("")
	kofi := a.add("Kofi", "Africa/Accra")
	kofi.want(204, "DELETE", "/v1/invites/"+id, nil)
	nobody.want(200, "POST", "/v1/auth/signup/check", obj{"code": code}) // only its maker can cancel it
	ama.want(204, "DELETE", "/v1/invites/"+id, nil)
	gone("cancelled", code)
	ama.refused(422, "invalid", "DELETE", "/v1/invites/7", nil, "id")

	code, _ = ama.newLink("")
	a.later(7 * 24 * time.Hour)
	gone("too old", code)

	code, _ = ama.newLink("")
	if err := a.store.LetInvite(t.Context(), ama.id, false); err != nil {
		t.Fatal(err)
	}
	gone("from someone who can't invite any more", code)
	if err := a.store.LetInvite(t.Context(), ama.id, true); err != nil {
		t.Fatal(err)
	}
	gone("and it doesn't come back", code)
	for range 20 {
		ama.newLink("")
	}
	ama.refused(409, "too_many_invites", "POST", "/v1/invites", obj{})
	a.later(15 * time.Minute)
	for range 60 {
		nobody.call("POST", "/v1/auth/signup/check", obj{"code": "x"})
	}
	if nobody.refused(429, "too_many_tries", "POST", "/v1/auth/signup", joining("x", "Esi")).Header.Get("Retry-After") == "" {
		t.Error("no Retry-After")
	}
}

func TestALinkForAGroup(t *testing.T) {
	a := newApp(t)
	ama, nobody := a.add("Ama", "Africa/Accra"), person{app: a}
	for _, places := range []int{0, -1, 21} {
		ama.refused(422, "invalid", "POST", "/v1/invites", obj{"places": places}, "places")
	}
	got := ama.want(200, "POST", "/v1/invites", obj{"label": "Gym group", "places": 3})
	code := got.str("code")
	link := func(places, joined float64, used any) {
		t.Helper()
		list := ama.want(200, "GET", "/v1/invites", nil)
		same(t, "places", list.num("invites", 0, "places"), places)
		same(t, "joined", list.num("invites", 0, "joined"), joined)
		same(t, "last used", list.get("invites", 0, "used_at"), used)
	}
	link(3, 0, nil)
	a.join(code, "Esi")
	nobody.refused(409, "email_taken", "POST", "/v1/auth/signup", joining(code, "Esi")) // takes no place
	link(3, 1, "2026-03-02T18:00:00Z")
	a.later(6 * 24 * time.Hour)
	a.join(code, "Yaw")
	link(3, 2, "2026-03-08T18:00:00Z")
	a.later(24 * time.Hour)
	nobody.refused(404, "invite_not_found", "POST", "/v1/auth/signup", joining(code, "Efua")) // a place left, but too old
	link(3, 2, "2026-03-08T18:00:00Z")
	ama = ama.signIn()
	ama.newLink("") // clears out old ones, but not one that says who joined lately
	same(t, "both are listed", len(ama.want(200, "GET", "/v1/invites", nil).list("invites")), 2)

	id := ama.want(200, "GET", "/v1/invites", nil).str("invites", 0, "id")
	ama.want(204, "DELETE", "/v1/invites/"+id, nil)
	link(3, 2, "2026-03-08T18:00:00Z")
	got = ama.want(200, "POST", "/v1/invites", obj{"places": 2})
	a.join(got.str("code"), "Kojo")
	ama.want(204, "DELETE", "/v1/invites/"+got.str("invite", "id"), nil)
	nobody.refused(404, "invite_not_found", "POST", "/v1/auth/signup", joining(got.str("code"), "Efua")) // cancelled halfway
	person{a, "", "kojo@example.com", ""}.signIn()                                                       // who joined before that stays
}

// Two people who open the same link at the same moment don't both get in.
func TestNoMoreAccountsThanPlaces(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	for _, places := range []int{1, 3} {
		code := ama.want(200, "POST", "/v1/invites", obj{"places": places}).str("code")
		same(t, "accounts made", a.rush(code, fmt.Sprintf("Esi%d", places)), places)
	}
}

// rush has six people use a link at the same moment, and counts who got in.
func (a *app) rush(code, name string) int {
	got := make(chan int, 6)
	for i := range cap(got) {
		go func() {
			got <- person{app: a}.call("POST", "/v1/auth/signup", joining(code, fmt.Sprintf("%s%d", name, i))).Status
		}()
	}
	made := 0
	for range cap(got) {
		if <-got == 200 {
			made++
		}
	}
	return made
}

// find looks for some words in every column of every table.
func (a *app) find(words ...string) []string {
	a.t.Helper()
	db, err := sql.Open("sqlite", "file:"+a.path)
	if err != nil {
		a.t.Fatal(err)
	}
	defer db.Close() //nolint:errcheck // only read
	read := func(query string, args ...any) []string {
		rows, err := db.QueryContext(a.t.Context(), query, args...)
		if err != nil {
			a.t.Fatal(query, err)
		}
		defer rows.Close() //nolint:errcheck // only read
		var out []string
		for rows.Next() {
			var s string
			if err := rows.Scan(&s); err != nil {
				a.t.Fatal(err)
			}
			out = append(out, s)
		}
		if err := rows.Err(); err != nil {
			a.t.Fatal(err)
		}
		return out
	}
	var found []string
	for _, table := range read("SELECT name FROM sqlite_schema WHERE type = 'table'") {
		for _, column := range read("SELECT name FROM pragma_table_info(?)", table) {
			for _, word := range words {
				if len(read(fmt.Sprintf(`SELECT 'x' FROM %q WHERE instr(CAST(%q AS TEXT), ?) > 0`, table, column), word)) > 0 {
					found = append(found, table+"."+column+" has "+word)
				}
			}
		}
	}
	if _, err := db.ExecContext(a.t.Context(), "PRAGMA wal_checkpoint(TRUNCATE)"); err != nil {
		a.t.Fatal(err)
	}
	raw, err := os.ReadFile(a.path)
	if err != nil {
		a.t.Fatal(err)
	}
	for _, word := range words {
		if bytes.Contains(raw, []byte(word)) {
			found = append(found, "the file has "+word)
		}
	}
	return found
}

func TestDeletingAnAccount(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, true)
	kofi.shares(true, true, true)
	a.later(time.Hour)
	const together, theirs, open, hers = "0b8f5a52-6f0e-4a43-9a53-0c1f4f7a2f01", "0b8f5a52-6f0e-4a43-9a53-0c1f4f7a2f02", "0b8f5a52-6f0e-4a43-9a53-0c1f4f7a2f03", "0b8f5a52-6f0e-4a43-9a53-0c1f4f7a2f04"
	shared := func(other person, w obj) obj {
		w["mode"] = "shared"
		w["partner"] = obj{"user_id": other.id, "exercises": []obj{done("goblet_squat", 12, 10, 9)}}
		return w
	}
	ama.save(together, shared(kofi, a.finished("A", done("goblet_squat", 8, 10, 10))))
	a.later(time.Hour)
	kofi.save(theirs, shared(ama, a.finished("B", done("rdl", 20, 10, 10))))
	a.later(time.Hour)
	unfinished := shared(kofi, a.finished("A", done("goblet_squat", 8, 10)))
	unfinished["status"] = "in_progress"
	delete(unfinished, "finished_at")
	ama.save(open, unfinished)
	ama.save(hers, a.finished("A", done("goblet_squat", 8, 10)))
	ama.weigh("2026-03-02", 61.5)
	ama.waist("2026-03-02", 80)
	ama.walk("2026-03-02")
	ama.want(200, "PATCH", "/v1/me/exercises/goblet_squat", obj{"note": "a private note of hers"})
	ama.want(200, "PUT", "/v1/me/reminders", obj{"days": []int{1}, "time": "07:00"})
	ama.want(204, "PUT", "/v1/me/reminders/device", obj{"endpoint": "https://fcm.googleapis.com/fcm/send/her-phone"})
	code, _ := ama.newLink("for a friend of hers")
	before := kofi.want(200, "GET", "/v1/workouts/changes", nil).num("next_after")
	mine := func() string { return string(kofi.want(200, "GET", "/v1/workouts/"+together, nil).Raw) }
	was := mine()

	private := []string{ama.id, "ama@example.com", "a private note of hers", "for a friend of hers", "her-phone"}
	if len(a.find(private...)) < 10 {
		t.Fatal("the search doesn't find what is there")
	}
	ama.refused(403, "wrong_password", "POST", "/v1/me/delete", obj{"password": "not the password"})
	other := ama.signIn()
	ama.want(204, "POST", "/v1/me/delete", obj{"password": password})
	if left := a.find(private...); len(left) > 0 {
		t.Errorf("still there: %v", left)
	}
	for _, p := range []person{ama, other} {
		p.refused(401, "not_signed_in", "GET", "/v1/me", nil)
	}
	person{app: a}.refused(401, "wrong_login", "POST", "/v1/auth/login", obj{"email": ama.email, "password": password})
	person{app: a}.refused(404, "invite_not_found", "POST", "/v1/auth/signup/check", obj{"code": code})

	// Kofi keeps every set, from both phones, and is free to link with someone else.
	same(t, "Kofi's half", mine(), strings.Replace(was, `"with_partner":true`, `"with_partner":false`, 1))
	list := kofi.want(200, "GET", "/v1/workouts", nil)
	same(t, "Kofi's workouts", len(list.list("workouts")), 2)
	same(t, "the sets", len(list.list("workouts", 0, "exercises", 0, "sets"))+len(list.list("workouts", 1, "exercises", 0, "sets")), 4)
	same(t, "no partner", kofi.partner().get("partner"), nil)
	changes := kofi.want(200, "GET", fmt.Sprintf("/v1/workouts/changes?after=%.0f", before), nil)
	same(t, "other phones hear about it", len(changes.list("changes")), 3)
	for _, c := range changes.list("changes") {
		same(t, "what was only half done goes", c.(obj)["deleted"], c.(obj)["id"] == open)
	}
	kofi.want(200, "GET", "/v1/progress", nil)
	// Kofi's phone may still have a workout with her in it.
	a.later(time.Hour)
	late := kofi.save("0b8f5a52-6f0e-4a43-9a53-0c1f4f7a2f05", shared(ama, a.finished("A", done("goblet_squat", 12, 10))))
	same(t, "her sets", late.get("partner_result"), "not_allowed")
	kofi.want(204, "DELETE", "/v1/workouts/"+together, nil)
	esi := a.add("Esi", "Africa/Accra")
	a.link(kofi, esi, false)
	a.add("Ama", "Africa/Accra") // the email is free again
}
