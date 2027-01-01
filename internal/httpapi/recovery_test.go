package httpapi

import (
	"strings"
	"testing"
	"time"
)

func (p person) recovers(day string, change obj) {
	p.t.Helper()
	p.want(204, "PATCH", "/v1/recovery/"+day, change)
}

func (p person) recovery() answer {
	p.t.Helper()
	return p.want(200, "GET", "/v1/recovery", nil)
}

func TestRecovery(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-02T23:30:00Z") // Tuesday morning in Tokyo
	ama, yuki := a.add("Ama", "Africa/Accra"), a.add("Yuki", "Asia/Tokyo")
	none := ama.recovery()
	same(t, "days at first", none.list("days"), []any{})
	same(t, "joined in Accra", none.get("joined_on"), "2026-03-02")
	same(t, "joined in Tokyo", yuki.recovery().get("joined_on"), "2026-03-03")

	// Only what is sent changes, so two phones don't undo each other.
	ama.recovers("2026-03-02", obj{"sleep_hours": 5, "sore": obj{"chest": 2, "core": 1}})
	ama.recovers("2026-03-02", obj{"feels": "tired"})
	ama.recovers("2026-03-02", obj{"stretch_minutes": 5, "rest_day": true, "sore": obj{"chest": 0}})
	want := obj{"logged_on": "2026-03-02", "sleep_hours": 5.0, "feels": "tired", "sore": obj{"chest": 0.0, "core": 1.0}, "stretch_minutes": 5.0, "easy_moves_minutes": nil, "rest_day": true, "train_at": nil}
	same(t, "the day", ama.recovery().list("days"), []any{want})
	ama.recovers("2026-03-02", obj{"rest_day": false, "sleep_hours": 8, "easy_moves_minutes": 3})
	same(t, "training after all", ama.recovery().get("days", 0, "rest_day"), false)
	same(t, "a new answer", ama.recovery().get("days", 0, "sleep_hours"), 8.0)
	same(t, "someone else's days", yuki.recovery().list("days"), []any{})
	a.later(20 * 24 * time.Hour)
	same(t, "weeks later", ama.recovery().list("days"), []any{})

	for field, value := range map[string]any{"sleep_hours": 4, "feels": "great", "stretch_minutes": 0, "easy_moves_minutes": 61, "train_at": 1440} {
		ama.refused(422, "invalid", "PATCH", "/v1/recovery/2026-03-10", obj{field: value}, field)
	}
	ama.refused(422, "invalid", "PATCH", "/v1/recovery/2026-03-10", obj{"sore": obj{"chest": 3}}, "sore")
	ama.refused(422, "invalid", "PATCH", "/v1/recovery/2026-03-10", obj{"sore": obj{"nose": 1}}, "sore")
	ama.refused(422, "invalid", "PATCH", "/v1/recovery/2026-04-01", obj{"rest_day": true}, "date")
	ama.refused(400, "bad_request", "PATCH", "/v1/recovery/2026-03-10", obj{})
	same(t, "nothing refused was saved", ama.recovery().list("days"), []any{})
}

// Whatever Ama shares, not one answer that Kofi can get changes when she says how she is. This asks everything there is to ask,
// so it also covers what is added later.
func TestNobodyElseGetsRecovery(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, true)
	ama.shares(true, true, true)
	ama.save(testID(1), a.finished("A", done("goblet_squat", 10, 12, 12)))
	paths := []string{"/v1/training?mode=shared", "/v1/training?mode=separate"}
	for path, item := range contract().Paths.Map() {
		if item.Get != nil && strings.HasPrefix(path, "/v1/") && !strings.Contains(path, "{") {
			paths = append(paths, path)
		}
	}
	if len(paths) < 15 {
		t.Fatalf("only %d addresses to ask", len(paths))
	}
	all := func() map[string]string {
		got := map[string]string{}
		for _, path := range paths {
			got[path] = string(kofi.call("GET", path, nil).Raw)
		}
		return got
	}
	before := all()
	ama.recovers("2026-03-02", obj{"sleep_hours": 5, "feels": "tired", "sore": obj{"chest": 2}, "stretch_minutes": 5, "easy_moves_minutes": 3, "rest_day": true})
	for path, got := range all() {
		if got != before[path] {
			t.Errorf("%s tells Kofi something: %s", path, got)
		}
	}
	same(t, "Kofi's own", kofi.recovery().list("days"), []any{})

	there := strings.Join(a.find(ama.id), " ")
	if !strings.Contains(there, "recovery_days") || !strings.Contains(there, "sore_muscles") {
		t.Fatalf("the search doesn't find what is there: %s", there)
	}
	ama.want(204, "POST", "/v1/me/delete", obj{"password": password})
	if left := a.find(ama.id); len(left) > 0 {
		t.Errorf("still there after deleting the account: %v", left)
	}
}

func TestNoReminderOnARestDay(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	ama.want(200, "PUT", "/v1/me/reminders", obj{"days": []int{2, 3, 4}, "time": "18:30"})
	ama.reminded(phoneAddress)
	ama.recovers("2026-03-02", obj{"rest_day": true})
	a.at("2026-03-03T18:30:00Z")
	ama.recovers("2026-03-03", obj{"rest_day": true})
	a.sends(0, "she chose to rest today")
	a.at("2026-03-04T18:30:00Z")
	ama.recovers("2026-03-04", obj{"rest_day": true})
	ama.recovers("2026-03-04", obj{"rest_day": false})
	a.sends(1, "she changed her mind")
	a.at("2026-03-05T18:30:00Z")
	a.sends(1, "a rest day is for that day only")
}
