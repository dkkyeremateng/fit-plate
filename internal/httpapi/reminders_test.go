package httpapi

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"io"
	"log/slog"
	"math/big"
	"net/http"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"fitplate/internal/push"
)

const phoneAddress = "https://web.push.apple.com/a-secret-address"

// round sends what is due now, and says how many phones were reached.
func (a *app) round() int {
	a.t.Helper()
	before := len(a.phone.got)
	push.Round(a.t.Context(), a.store, a.sender, slog.New(slog.NewTextHandler(io.Discard, nil)))
	return len(a.phone.got) - before
}

func (a *app) sends(want int, why string) {
	a.t.Helper()
	if got := a.round(); got != want {
		a.t.Errorf("%s: %d sent, want %d", why, got, want)
	}
}

func (p person) reminded(address string) {
	p.t.Helper()
	p.want(204, "PUT", "/v1/me/reminders/device", obj{"endpoint": address})
}

func TestRemindersAreOffUntilTurnedOn(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra") // Monday 18:00
	got := ama.want(200, "GET", "/v1/me/reminders", nil)
	if got.get("this_device") != false || got.str("time") != "18:00" || !strings.Contains(string(got.Raw), `"days":[1,3,5]`) {
		t.Errorf("a new account: %s", got.Raw)
	}
	a.sends(0, "nobody asked")
	ama.want(200, "PUT", "/v1/me/reminders", obj{"days": []int{1, 2}, "time": "18:30"})
	a.later(35 * time.Minute)
	a.sends(0, "days alone turn nothing on")
	ama.refused(409, "reminders_off", "POST", "/v1/me/reminders/test", nil)

	ama.reminded(phoneAddress)
	if ama.want(200, "GET", "/v1/me/reminders", nil).get("this_device") != true {
		t.Error("still off")
	}
	a.sends(0, "18:30 had already passed")
	a.at("2026-03-03T18:29:59Z")
	a.sends(0, "a moment early")
	a.later(time.Second)
	a.sends(1, "Tuesday 18:30")
	a.later(time.Minute)
	a.sends(0, "once a day")
	a.at("2026-03-04T18:30:00Z")
	a.sends(0, "not on Wednesday")
	a.at("2026-03-09T20:29:00Z")
	a.sends(1, "late, after the server was off")
	a.at("2026-03-10T20:30:00Z")
	a.sends(0, "too late to be useful")
}

func TestRemindersSuitThePlan(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	in := with(answers("get_stronger", 30, "new"), "workouts_a_week", 4)
	ama.accept(in, ama.draft(in))
	if got := ama.want(200, "GET", "/v1/me/reminders", nil); !strings.Contains(string(got.Raw), `"days":[1,2,4,5]`) {
		t.Errorf("four workouts a week: %s", got.Raw)
	}
}

func TestReminderTimesFollowTheClockAtHome(t *testing.T) {
	a := newApp(t)
	kofi := a.add("Kofi", "America/New_York")
	kofi.reminded(phoneAddress)
	every := []int{1, 2, 3, 4, 5, 6, 7}
	kofi.want(200, "PUT", "/v1/me/reminders", obj{"days": every, "time": "21:00"})
	a.at("2026-03-03T01:59:00Z") // still Monday there
	a.sends(0, "20:59 at home")
	a.later(time.Minute)
	a.sends(1, "21:00 at home")
	// Clocks go forward on Sunday 8 March, and 02:30 doesn't exist that day.
	kofi.want(200, "PUT", "/v1/me/reminders", obj{"days": every, "time": "02:30"})
	a.at("2026-03-08T06:59:00Z")
	a.sends(0, "01:59")
	a.later(time.Minute)
	a.sends(1, "03:00, the first minute after 02:30")
}

func TestNoReminderAfterTraining(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	for i, p := range []person{ama, kofi} {
		p.want(200, "PUT", "/v1/me/reminders", obj{"days": []int{2, 3, 4}, "time": "18:00"})
		p.reminded(phoneAddress + string(rune('a'+i)))
	}
	a.at("2026-03-03T17:00:00Z")
	id := uuid.NewString()
	w := a.finished("A", done("goblet_squat", 6, 10))
	ama.save(id, w)
	a.at("2026-03-03T18:00:00Z")
	a.sends(1, "only Kofi hasn't trained")
	if !strings.HasSuffix(a.phone.got[len(a.phone.got)-1].URL.Path, "b") {
		t.Error("the wrong person was reminded")
	}
	// Someone in the middle of a workout needs no reminder either.
	a.at("2026-03-04T17:50:00Z")
	under := a.finished("B", done("goblet_squat", 6, 10))
	under["status"] = "in_progress"
	delete(under, "finished_at")
	kofi.save(uuid.NewString(), under)
	a.at("2026-03-04T18:00:00Z")
	a.sends(1, "only Ama isn't training")
	// A deleted workout doesn't count.
	a.at("2026-03-05T17:00:00Z")
	id = uuid.NewString()
	ama.save(id, a.finished("B", done("goblet_squat", 6, 10)))
	ama.want(204, "DELETE", "/v1/workouts/"+id, nil)
	a.at("2026-03-05T18:00:00Z")
	a.sends(2, "nobody trained")
}

func TestReminderMessages(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	ama.reminded(phoneAddress)
	ama.want(204, "POST", "/v1/me/reminders/test", nil)
	ama.want(204, "POST", "/v1/me/reminders/test", nil)
	sent := a.phone.got[0]
	if sent.Method != "POST" || sent.URL.String() != phoneAddress || sent.Body != nil || sent.ContentLength != 0 || sent.Header.Get("TTL") != "7200" {
		t.Errorf("sent %s %s %v", sent.Method, sent.URL, sent.Header)
	}
	public := ama.want(200, "GET", "/v1/me/reminders", nil).str("public_key")
	auth := sent.Header.Get("Authorization")
	if auth != a.phone.got[1].Header.Get("Authorization") {
		t.Error("a new signature each time, which the push services ask not to do")
	}
	token, key, _ := strings.Cut(strings.TrimPrefix(auth, "vapid t="), ", k=")
	if key != public {
		t.Error("signed with another key than phones are given")
	}
	parts := strings.Split(token, ".")
	raw := func(s string) []byte {
		b, err := base64.RawURLEncoding.DecodeString(s)
		if err != nil {
			t.Fatal(err)
		}
		return b
	}
	pub, err := ecdsa.ParseUncompressedPublicKey(elliptic.P256(), raw(public))
	if err != nil {
		t.Fatal(err)
	}
	sum, sig := sha256.Sum256([]byte(parts[0]+"."+parts[1])), raw(parts[2])
	if len(sig) != 64 || !ecdsa.Verify(pub, sum[:], new(big.Int).SetBytes(sig[:32]), new(big.Int).SetBytes(sig[32:])) {
		t.Error("the signature is wrong")
	}
	var claims struct {
		Aud, Sub string
		Exp      int64
	}
	if err := json.Unmarshal(raw(parts[1]), &claims); err != nil {
		t.Fatal(err)
	}
	if lasts := time.Unix(claims.Exp, 0).Sub(a.store.Now()); claims.Aud != "https://web.push.apple.com" || claims.Sub != push.UsualContact || lasts <= 0 || lasts > 24*time.Hour {
		t.Errorf("claims: %+v", claims)
	}
	// Tests are limited, and the key is the same after a restart.
	for range 3 {
		ama.want(204, "POST", "/v1/me/reminders/test", nil)
	}
	ama.refused(429, "too_many_tries", "POST", "/v1/me/reminders/test", nil)
	a.open()
	if ama.want(200, "GET", "/v1/me/reminders", nil).str("public_key") != public {
		t.Error("a restart changed the key, so every phone would stop getting reminders")
	}
}

func TestPhonesThatStopTakingReminders(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	on := func(p person) bool { return p.want(200, "GET", "/v1/me/reminders", nil).get("this_device") == true }
	ama.reminded(phoneAddress)
	a.phone.answer = http.StatusForbidden
	ama.refused(502, "reminder_not_sent", "POST", "/v1/me/reminders/test", nil)
	if !on(ama) {
		t.Error("one refusal turned it off")
	}
	a.phone.answer = http.StatusGone
	ama.refused(409, "reminders_off", "POST", "/v1/me/reminders/test", nil)
	if on(ama) {
		t.Error("the app was removed from this phone, but reminders are still on")
	}
	a.phone.answer = 0

	ama.reminded(phoneAddress)
	ama.want(204, "DELETE", "/v1/me/reminders/device", nil)
	if on(ama) {
		t.Error("still on after turning it off")
	}
	// Someone else signs in on the same phone: it is theirs now.
	ama.reminded(phoneAddress)
	kofi.reminded(phoneAddress)
	if on(ama) || !on(kofi) {
		t.Error("one phone reminds two people")
	}
	// Signing out ends it for that phone only, and a new password for every other phone.
	other := kofi.signIn()
	other.reminded(phoneAddress + "2")
	third := kofi.signIn()
	third.reminded(phoneAddress + "3")
	kofi.want(204, "POST", "/v1/auth/logout", nil)
	a.at("2026-03-04T18:00:00Z")
	a.sends(2, "two phones left")
	third.want(204, "PUT", "/v1/me/password", obj{"current_password": password, "new_password": "another long password"})
	a.at("2026-03-06T18:00:00Z")
	a.sends(1, "after a new password")
	a.at("2026-09-11T18:00:00Z")
	a.sends(0, "the sign-in ran out")
}

func TestReminderMistakes(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	for _, bad := range []obj{{"days": []int{}, "time": "18:00"}, {"days": []int{0}, "time": "18:00"}, {"days": []int{8}, "time": "18:00"}, {"days": []int{1, 1}, "time": "18:00"}, {"time": "18:00"}} {
		ama.refused(422, "invalid", "PUT", "/v1/me/reminders", bad, "days")
	}
	for _, bad := range []string{"", "6pm", "24:00", "18:60", "9:00", "18:00:00"} {
		ama.refused(422, "invalid", "PUT", "/v1/me/reminders", obj{"days": []int{1}, "time": bad}, "time")
	}
	// The server calls this address, so it must only ever be a push service.
	for _, bad := range []string{
		"", "http://web.push.apple.com/x", "https://localhost/x", "https://127.0.0.1/x", "https://169.254.169.254/latest", "https://push.apple.com.evil.example/x",
		"https://evilpush.apple.com/x", "https://web.push.apple.com:8443/x", "https://me@web.push.apple.com/x", "https://evil.example/fcm.googleapis.com/x", "https://fcm.googleapis.com@evil.example/x",
		"https://fcm.googleapis.com", "file:///etc/passwd", "https://fcm.googleapis.com/" + strings.Repeat("x", 1000),
	} {
		ama.refused(422, "invalid", "PUT", "/v1/me/reminders/device", obj{"endpoint": bad}, "endpoint")
	}
	for _, good := range []string{"https://fcm.googleapis.com/fcm/send/abc:def", "https://updates.push.services.mozilla.com/wpush/v2/abc", "https://web.push.apple.com/abc", "https://wns2-par02p.notify.windows.com/w/?token=abc"} {
		ama.reminded(good)
	}
}

func TestOneReminderADayWhateverTheTime(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	set := func(at string) {
		t.Helper()
		ama.want(200, "PUT", "/v1/me/reminders", obj{"days": []int{1, 2}, "time": at})
	}
	set("18:30")
	ama.reminded(phoneAddress)
	a.at("2026-03-02T18:30:00Z")
	a.sends(1, "Monday")
	set("19:00")
	ama.want(204, "DELETE", "/v1/me/reminders/device", nil)
	ama.reminded(phoneAddress)
	a.at("2026-03-02T19:00:00Z")
	a.sends(0, "already reminded today")
	a.at("2026-03-03T18:50:00Z")
	set("18:30")
	set("19:00") // a slip, put right before anything was sent
	a.at("2026-03-03T19:00:00Z")
	a.sends(1, "Tuesday, not reminded yet")
}

func TestOnePersonsTroubleDoesNotStopTheOthers(t *testing.T) {
	a := newApp(t)
	for i, name := range []string{"Ama", "Kofi", "Esi"} {
		p := a.add(name, "Africa/Accra")
		p.want(200, "PUT", "/v1/me/reminders", obj{"days": []int{1}, "time": "18:30"})
		p.reminded(phoneAddress + string(rune('a'+i)))
	}
	db, err := sql.Open("sqlite", a.path)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close() //nolint:errcheck // only for this test
	if _, err := db.ExecContext(t.Context(), `CREATE TRIGGER trouble BEFORE UPDATE ON reminders WHEN OLD.user_id = (SELECT min(user_id) FROM reminders) BEGIN SELECT RAISE(ABORT, 'trouble'); END`); err != nil {
		t.Fatal(err)
	}
	a.at("2026-03-02T18:30:00Z")
	a.sends(2, "one of the three has trouble")
	if _, err := db.ExecContext(t.Context(), "DROP TRIGGER trouble"); err != nil {
		t.Fatal(err)
	}
	a.later(time.Minute)
	a.sends(1, "the third, once it works again")
}

func TestTheReminderFollowsTheWorkout(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-02T01:00:00Z") // a Monday
	ama := a.add("Ama", "Africa/Accra")
	when := func() []any {
		t.Helper()
		return []any{ama.want(200, "GET", "/v1/me/reminders", nil).str("time"), ama.want(200, "GET", "/v1/meals", nil).get("settings", "hours", "workout")}
	}
	ama.want(200, "PATCH", "/v1/meals/settings", obj{"hours": obj{"workout": 330}})
	same(t, "the suggestion is when they train", when(), []any{"05:30", 330.0})
	ama.want(200, "PUT", "/v1/me/reminders", obj{"days": []int{1, 2, 3}, "time": "05:30"})
	ama.reminded(phoneAddress)
	a.at("2026-03-02T05:30:00Z")
	a.sends(1, "the usual time")

	// Moved to the afternoon after the first one came.
	a.at("2026-03-02T08:00:00Z")
	ama.recovers("2026-03-02", obj{"train_at": 990})
	same(t, "saved", ama.recovery().get("days", 0, "train_at"), 990.0)
	a.at("2026-03-02T16:29:00Z")
	a.sends(0, "a moment early")
	a.later(time.Minute)
	a.sends(1, "the time they asked for")
	a.later(time.Minute)
	a.sends(0, "once")

	// Moved before the usual time: only one. Another day is as usual.
	a.at("2026-03-03T01:00:00Z")
	ama.recovers("2026-03-03", obj{"train_at": 990})
	a.at("2026-03-03T05:30:00Z")
	a.sends(0, "not at the usual time")
	a.at("2026-03-03T16:30:00Z")
	a.sends(1, "Tuesday afternoon")
	a.at("2026-03-04T05:30:00Z")
	a.sends(1, "Wednesday as usual")

	// Thursday has no reminder, until they move the workout themselves.
	a.at("2026-03-05T08:00:00Z")
	a.sends(0, "not a workout day")
	ama.recovers("2026-03-05", obj{"train_at": 330})
	a.sends(0, "gone by")
	ama.recovers("2026-03-05", obj{"train_at": 600})
	ama.recovers("2026-03-05", obj{"rest_day": true})
	a.at("2026-03-05T10:00:00Z")
	ama.recovers("2026-03-05", obj{"rest_day": false})
	a.sends(1, "training after all")

	// For every day, from either side.
	ama.want(200, "PATCH", "/v1/meals/settings", obj{"hours": obj{"workout": 1080, "lunch": 800}})
	same(t, "moved with the workout", when(), []any{"18:00", 1080.0})
	ama.want(200, "PUT", "/v1/me/reminders", obj{"days": []int{1}, "time": "06:15"})
	same(t, "moved with the reminder", when(), []any{"06:15", 375.0})
	same(t, "lunch stays", ama.want(200, "GET", "/v1/meals", nil).get("settings", "hours", "lunch"), 800.0)
	ama.want(200, "PATCH", "/v1/meals/settings", obj{"hours": obj{"lunch": 790, "workout": 375}})
	same(t, "another meal leaves it alone", when(), []any{"06:15", 375.0})
}
