package httpapi

import (
	"database/sql"
	"strings"
	"testing"
	"time"

	"fitplate/internal/training"

	"github.com/google/uuid"
)

func share(workouts, weight, log bool) obj {
	return obj{"workouts": workouts, "weight": weight, "waist": false, "meals": false, "log_for_me": log}
}

func (p person) shares(workouts, weight, log bool) {
	p.t.Helper()
	p.want(200, "PUT", "/v1/partner/sharing", share(workouts, weight, log))
}

func (p person) partner() answer {
	p.t.Helper()
	return p.want(200, "GET", "/v1/partner", nil)
}

const squatID = "0b8f5a52-6f0e-4a43-9a53-0c1f4f7a2f11"

// Every switch hides its data when it is off, nothing is shared before someone chooses, and unlinking hides everything.
func TestSharing(t *testing.T) {
	a := newApp(t)
	ama, kofi, esi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra"), a.add("Esi", "Africa/Accra")
	kofi.weigh("2026-03-01", 86.4)
	kofi.walk("2026-03-02")
	kofi.save(squatID, a.finished("A", felt(done("goblet_squat", 10, 12, 12), "hard")))
	a.link(ama, kofi, false)

	see := func(workouts, weight, streak bool) {
		t.Helper()
		got := ama.want(200, "GET", "/v1/partner/progress", nil)
		same(t, "workouts shown", got.get("activity") != nil, workouts)
		same(t, "weight shown", got.get("weight") != nil, weight)
		same(t, "streak shown", got.get("streak") != nil, streak)
		same(t, "told workouts are shared", ama.partner().get("partner", "shares", "workouts"), workouts)
		same(t, "told weight is shared", ama.partner().get("partner", "shares", "weight"), weight)
		if raw := string(got.Raw); strings.Contains(raw, "86.4") != weight || strings.Contains(raw, "goblet_squat") != workouts {
			t.Errorf("workouts %v and weight %v, but the answer is %s", workouts, weight, raw)
		}
		if !workouts {
			ama.refused(403, "not_shared", "GET", "/v1/partner/workouts", nil)
			return
		}
		list := ama.want(200, "GET", "/v1/partner/workouts", nil)
		same(t, "the workout", list.get("workouts", 0, "id"), squatID)
		same(t, "how hard it felt stays private", list.get("workouts", 0, "exercises", 0, "felt"), nil)
	}
	see(false, false, false)
	same(t, "nothing chosen yet", kofi.partner().get("sharing"), nil)
	kofi.shares(false, false, false)
	see(false, false, false)
	kofi.shares(true, false, false)
	see(true, false, false) // the streak needs both
	ama.shares(false, true, false)
	see(true, false, false)
	ama.shares(true, false, false)
	see(true, false, true)
	kofi.shares(false, true, false)
	see(false, true, false)
	kofi.shares(true, true, true)
	see(true, true, true)
	same(t, "what Kofi chose", kofi.partner().get("sharing"), share(true, true, true))
	same(t, "Kofi sees no weight", kofi.want(200, "GET", "/v1/partner/progress", nil).get("weight"), nil)

	// Looking isn't editing, and nobody else gets in.
	ama.refused(404, "not_found", "GET", "/v1/workouts/"+squatID, nil)
	ama.refused(404, "not_found", "DELETE", "/v1/workouts/"+squatID, nil)
	esi.refused(404, "not_found", "GET", "/v1/partner/progress", nil)
	esi.refused(404, "not_found", "GET", "/v1/partner/workouts", nil)
	esi.refused(404, "not_found", "PUT", "/v1/partner/walks/2026-03-02", nil)
	esi.refused(404, "not_found", "PUT", "/v1/partner/sharing", share(true, true, true))
	ama.refused(422, "invalid", "PUT", "/v1/partner/sharing", obj{"workouts": true}, "sharing")

	ama.want(204, "DELETE", "/v1/partner", nil)
	ama.want(204, "DELETE", "/v1/partner", nil)
	for _, p := range []person{ama, kofi} {
		same(t, "partner after unlinking", p.partner().get("partner"), nil)
		same(t, "sharing after unlinking", p.partner().get("sharing"), nil)
		p.refused(404, "not_found", "GET", "/v1/partner/progress", nil)
		p.refused(404, "not_found", "GET", "/v1/partner/workouts", nil)
		p.refused(404, "not_found", "PUT", "/v1/partner/walks/2026-03-02", nil)
	}
	same(t, "Kofi keeps their workouts", len(kofi.want(200, "GET", "/v1/workouts", nil).list("workouts")), 1)
	same(t, "and weights", len(kofi.progress().list("weight", "days")), 1)
	a.later(time.Minute)
	a.link(ama, kofi, false) // linking again doesn't bring the old choices back
	see(false, false, false)
}

func TestLogForMe(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "America/New_York")
	a.link(ama, kofi, false)
	ama.refused(409, "partner_not_available", "PUT", "/v1/partner/walks/2026-03-02", nil)
	kofi.shares(false, false, true)
	ama.want(200, "GET", "/v1/training?mode=shared", nil)
	ama.want(204, "PUT", "/v1/partner/walks/2026-03-02", nil)
	same(t, "Kofi's walks", kofi.progress().list("activity", "walk_days"), []any{"2026-03-02"})
	same(t, "Ama's walks", ama.progress().list("activity", "walk_days"), []any{})
	a.at("2026-03-04T02:00:00Z") // still the 3rd in New York
	ama = ama.signIn()
	ama.want(204, "PUT", "/v1/partner/walks/2026-03-04", nil)
	same(t, "a day that hasn't started there", kofi.progress().list("activity", "walk_days"), []any{"2026-03-02", "2026-03-03"})
	kofi.shares(false, false, false)
	kofi.shares(false, false, false)
	ama.refused(409, "partner_not_available", "PUT", "/v1/partner/walks/2026-03-02", nil)
	ama.refused(409, "partner_not_available", "GET", "/v1/training?mode=shared", nil)
	kofi.shares(false, false, true) // off and on in the same moment
	same(t, "allowed again", ama.partner().get("partner", "can_log_for_them"), true)
}

func TestInvites(t *testing.T) {
	a := newApp(t)
	ama, kofi, esi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra"), a.add("Esi", "Africa/Accra")
	invite := func(p person, x obj) string {
		t.Helper()
		return p.want(200, "POST", "/v1/partner/invite", obj{"sharing": x}).str("code")
	}
	ama.refused(422, "invalid", "POST", "/v1/partner/invite", obj{"sharing": obj{"workouts": true, "weight": true}}, "sharing")
	first := invite(ama, share(true, true, true))
	code := invite(ama, share(true, false, false))
	if len(code) != 9 || code[4] != '-' {
		t.Errorf("code %q", code)
	}
	same(t, "the invite", ama.partner().get("invite", "expires_at"), "2026-03-09T18:00:00Z")
	check := func(p person, code string) answer {
		return p.call("POST", "/v1/partner/invite/check", obj{"code": code})
	}
	same(t, "the earlier code", check(kofi, first).str("code"), "invite_not_found")
	same(t, "a wrong code", check(kofi, "ABCD-2345").str("code"), "invite_not_found")
	same(t, "an empty code", check(kofi, "").str("code"), "invite_not_found")
	same(t, "your own code", check(ama, code).str("code"), "own_invite")
	got := check(kofi, " "+strings.ToLower(strings.ReplaceAll(code, "-", " "))+" ")
	same(t, "who it is from", got.get("name"), "Ama")
	same(t, "what they share", got.get("shares"), share(true, false, false))
	same(t, "looking doesn't link", kofi.partner().get("partner"), nil)

	accept := func(p person, code string, x obj) answer {
		return p.call("POST", "/v1/partner/invite/accept", obj{"code": code, "sharing": x})
	}
	same(t, "accepting your own", accept(ama, code, share(true, true, true)).str("code"), "invite_not_found")
	kofis := invite(kofi, obj{"workouts": true, "weight": true, "log_for_me": true}) // as phones from before Meals send it
	got = accept(kofi, code, share(false, true, true))
	same(t, "status", got.Status, 200)
	same(t, "Kofi's partner", got.get("partner", "name"), "Ama")
	same(t, "Kofi's choices", got.get("sharing"), share(false, true, true))
	same(t, "what Kofi can see", got.get("partner", "shares"), obj{"workouts": true, "weight": false, "waist": false, "meals": false})
	same(t, "Ama's choices", ama.partner().get("sharing"), share(true, false, false))
	same(t, "Ama can log for Kofi", ama.partner().get("partner", "can_log_for_them"), true)
	same(t, "Kofi can't log for Ama", got.get("partner", "can_log_for_them"), false)

	same(t, "a used code", check(esi, code).str("code"), "invite_not_found")
	same(t, "Kofi's own invite went too", check(esi, kofis).str("code"), "invite_not_found")
	ama.refused(409, "already_linked", "POST", "/v1/partner/invite", obj{"sharing": share(true, true, true)})
	esis := invite(esi, share(true, true, true))
	same(t, "a third person", accept(kofi, esis, share(true, true, true)).str("code"), "already_linked")

	kofi.want(204, "DELETE", "/v1/partner", nil)
	esi.want(204, "DELETE", "/v1/partner/invite", nil)
	same(t, "a cancelled code", check(kofi, esis).str("code"), "invite_not_found")
	same(t, "no invite", esi.partner().get("invite"), nil)
	code = invite(esi, share(true, true, true))
	a.later(7 * 24 * time.Hour)
	same(t, "after 7 days", accept(kofi, code, share(true, true, true)).str("code"), "invite_not_found")
	same(t, "the old invite isn't shown", esi.partner().get("invite"), nil)

	for range 30 {
		got = check(kofi, "ABCD-2345")
	}
	same(t, "guessing", got.str("code"), "too_many_tries")
}

func TestStreak(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-04T18:00:00Z") // a Wednesday, so the first full week starts on the 9th
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, false)
	ama.shares(true, false, false)
	kofi.shares(true, false, false)
	n := 0
	week := func(p person, monday string, workouts int) {
		t.Helper()
		for i := range 4 {
			p.walk(training.AddDays(monday, i))
		}
		for i := range workouts {
			n++
			w := a.finished("A", done("goblet_squat", 10, 12))
			delete(w, "finished_at")
			w["performed_on"] = training.AddDays(monday, i)
			p.save(testID(n), w)
		}
	}
	streak := func() any {
		t.Helper()
		return ama.want(200, "GET", "/v1/partner/progress", nil).get("streak")
	}
	toGo := func(workouts, walks float64) obj { return obj{"workouts": workouts, "walks": walks} }
	want := func(weeks, best float64, you, them obj) obj {
		return obj{"weeks": weeks, "best": best, "starts_on": "2026-03-09", "you_to_go": you, "partner_to_go": them}
	}
	same(t, "before it starts", streak(), want(0, 0, toGo(3, 4), toGo(3, 4)))
	a.at("2026-03-15T18:00:00Z")
	week(ama, "2026-03-09", 3)
	week(kofi, "2026-03-09", 2)
	same(t, "one workout short", streak(), want(0, 0, toGo(0, 0), toGo(1, 0)))
	a.at("2026-03-16T18:00:00Z") // adding the missing one later still counts
	week(kofi, "2026-03-09", 3)
	same(t, "next Monday", streak(), want(1, 1, toGo(3, 4), toGo(3, 4)))
	a.at("2026-03-25T18:00:00Z")
	same(t, "after a missed week", streak(), want(0, 1, toGo(3, 4), toGo(3, 4)))
	kofi.shares(false, false, false)
	same(t, "hidden", streak(), nil)
	kofi.shares(true, false, false)
	same(t, "and back, not reset", streak(), want(0, 1, toGo(3, 4), toGo(3, 4)))
}

func testID(n int) string {
	return "0b8f5a52-6f0e-4a43-9a53-0c1f4f7a2" + string("0123456789abcdef"[n/16]) + string("0123456789abcdef"[n%16]) + "0"
}

// The first weight is a guess until someone has lifted it. What only the lifter should know stays with them.
func TestTheFirstWeightIsAskedAbout(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, false)
	guess := func(who int, mode string) any {
		return ama.want(200, "GET", "/v1/training?mode="+mode, nil).get("workouts", 0, "exercises", 0, "targets", who, "target", "weight_is_a_guess")
	}
	if ama.target("goblet_squat").get("weight_is_a_guess") != true {
		t.Error("Ama has never done it")
	}
	ama.save(uuid.NewString(), a.finished("A", done("goblet_squat", 8, 10, 10, 10)))
	if ama.target("goblet_squat").get("weight_is_a_guess") != false {
		t.Error("Ama has done it now")
	}
	for _, workouts := range []bool{false, true} {
		kofi.shares(workouts, false, true)
		if got := guess(1, "separate"); got != workouts {
			t.Errorf("Kofi's first time, workouts shared %v: %v", workouts, got)
		}
	}
	// Each person's weights are listed, so their first set can change to one they really have.
	kofi.want(200, "PUT", "/v1/me/equipment", obj{"items": []string{"dumbbells"}, "dumbbell_weights_kg": []float64{7, 9}})
	for mode, want := range map[string]int{"separate": 2, "shared": 0} {
		got := ama.want(200, "GET", "/v1/training?mode="+mode, nil)
		mine, theirs := got.list("people", 0, "loads", "dumbbell_weights_kg"), got.list("people", 1, "loads", "dumbbell_weights_kg")
		if want == 0 {
			want = len(mine) // together they use what is in the room
		}
		if len(theirs) != want {
			t.Errorf("%s: %v for Kofi, %v for Ama", mode, theirs, mine)
		}
	}
}

// Recording someone's sets shows what they do next, and only what they share of what they did.
func TestTrainingTogetherKeepsWhatIsPrivate(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, false)
	kofi.save(uuid.NewString(), a.finished("A", felt(done("goblet_squat", 10, 12, 12, 12), "hard")))
	for _, workouts := range []bool{false, true} {
		kofi.shares(workouts, false, true)
		for _, mode := range []string{"shared", "separate"} {
			got := ama.want(200, "GET", "/v1/training?mode="+mode, nil).get("workouts", 0, "exercises", 0, "targets", 1, "target").(obj)
			if (got["last_time"] != nil) != workouts || got["last_outcome"] != "same" || got["sets"] == nil {
				t.Errorf("%s with workouts shared %v: last time %v, outcome %v", mode, workouts, got["last_time"], got["last_outcome"])
			}
		}
	}
	if got := kofi.target("goblet_squat"); got.str("last_outcome") != "held" || got.get("last_time") == nil {
		t.Errorf("Kofi's own: %v", got.Body)
	}
}

func TestLeavingAWorkoutTogether(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, true)
	a.later(45 * time.Minute)
	kofi.want(200, "PUT", "/v1/me/reminders", obj{"days": []int{1}, "time": "19:00"})
	kofi.reminded(phoneAddress + "k")
	w := a.finished("A", done("goblet_squat", 6, 10))
	w["mode"], w["partner"] = "shared", obj{"user_id": kofi.id, "exercises": []obj{done("goblet_squat", 8, 10)}}
	finished := uuid.NewString()
	ama.save(finished, w)
	ama.want(204, "DELETE", "/v1/workouts/"+finished, nil)
	kofi.want(200, "GET", "/v1/workouts/"+finished, nil) // done is done, for Kofi
	kofi.want(204, "DELETE", "/v1/workouts/"+finished, nil)

	w["status"] = "in_progress"
	delete(w, "finished_at")
	left := uuid.NewString()
	ama.save(left, w)
	kofi.want(200, "GET", "/v1/workouts/"+left, nil)
	ama.want(204, "DELETE", "/v1/workouts/"+left, nil)
	kofi.refused(404, "not_found", "GET", "/v1/workouts/"+left, nil)
	a.at("2026-03-02T19:00:00Z")
	a.sends(1, "Kofi hasn't trained")

	// Kofi leaving their half says nothing about Ama's.
	other := uuid.NewString()
	ama.save(other, w)
	kofi.want(204, "DELETE", "/v1/workouts/"+other, nil)
	ama.want(200, "GET", "/v1/workouts/"+other, nil)
}

// The person holding the phone can't answer for their partner, so a partner back from a break starts lighter by themselves.
func TestAPartnerBackFromABreak(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, true)
	kofi.save(uuid.NewString(), a.finished("A", done("goblet_squat", 20, 11, 11, 11)))
	squat := func(days int) (float64, any) {
		a.at("2026-03-02T18:00:00Z")
		a.later(time.Duration(days) * 24 * time.Hour)
		got := ama.want(200, "GET", "/v1/training?mode=shared", nil)
		if got.get("people", 0, "starts_lighter") != false {
			t.Error("Ama has done nothing to come back to")
		}
		return got.num("workouts", 0, "exercises", 0, "targets", 1, "target", "sets", 0, "weight_kg"), got.get("people", 1, "starts_lighter")
	}
	for _, want := range []struct {
		days    int
		kg      float64
		lighter bool
	}{{13, 20, false}, {14, 18, true}, {30, 16, true}} {
		if kg, lighter := squat(want.days); kg != want.kg || lighter != want.lighter {
			t.Errorf("after %d days: %v kg, lighter %v", want.days, kg, lighter)
		}
	}
	kofi.want(204, "POST", "/v1/training/break", obj{"accept": false})
	if kg, lighter := squat(30); kg != 20 || lighter != false {
		t.Errorf("Kofi kept their weights, but got %v kg, lighter %v", kg, lighter)
	}
}

func TestCorrectingTheBarWeight(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	plates := func(bar float64) obj {
		return obj{"items": []string{"dumbbells", "chair"}, "plates": obj{"bar_kg": bar, "max_per_end": 4, "plates": []obj{{"plate_kg": 3, "quantity": 8}, {"plate_kg": 2.5, "quantity": 4}, {"plate_kg": 1.25, "quantity": 4}}}}
	}
	ama.want(200, "PUT", "/v1/me/equipment", plates(0.5))
	ama.save(uuid.NewString(), a.finished("A", done("goblet_squat", 12.5, 10, 10, 10)))
	ama.want(200, "PUT", "/v1/me/equipment", plates(1))
	if got := ama.target("goblet_squat"); got.num("sets", 0, "weight_kg") != 13 || got.num("sets", 0, "plates_per_end", 0) != 3 || got.num("sets", 0, "plates_per_end", 1) != 3 {
		t.Errorf("squat: %v", got.Body)
	}
}

// Holding the phone while a partner trains isn't training.
func TestOnlyThePartnerTrained(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, true)
	a.later(time.Hour)
	ama.want(200, "PUT", "/v1/me/reminders", obj{"days": []int{1}, "time": "19:30"})
	ama.reminded(phoneAddress)
	w := a.finished("A")
	w["exercises"], w["mode"], w["partner"] = []obj{}, "shared", obj{"user_id": kofi.id, "exercises": []obj{done("goblet_squat", 8, 10)}}
	// A phone whose clock is a few hours fast finishes "tomorrow".
	w["finished_at"] = "2026-03-03T02:00:00Z"
	ama.save(uuid.NewString(), w)
	same(t, "Ama's days", ama.progress().list("activity", "workout_days"), []any{})
	same(t, "Kofi's days", kofi.progress().list("activity", "workout_days"), []any{"2026-03-02"})
	a.at("2026-03-02T19:30:00Z")
	a.sends(1, "Ama hasn't trained")
}

// A question to an earlier partner isn't one to the next.
func TestAnOldKitchenQuestion(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, false)
	ama.want(200, "PUT", "/v1/kitchen/ask", nil)
	if err := a.store.Unlink(t.Context(), ama.id); err != nil {
		t.Fatal(err)
	}
	// Left behind by an account that was deleted, or an older version.
	db, err := sql.Open("sqlite", a.path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	if _, err := db.Exec("INSERT INTO kitchen_asks (from_user_id, asked_at) VALUES (?, 1)", ama.id); err != nil {
		t.Fatal(err)
	}
	a.link(ama, kofi, false)
	kofi.refused(404, "not_found", "POST", "/v1/kitchen/join", nil)
}
