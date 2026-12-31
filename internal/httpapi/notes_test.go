package httpapi

import (
	"strings"
	"testing"
)

// A cheer needs a workout you may see. A sent workout shows only that one, whatever else is shared, and nobody else gets either.
func TestCheersAndSentWorkouts(t *testing.T) {
	a := newApp(t)
	ama, kofi, esi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra"), a.add("Esi", "Africa/Accra")
	first, second := testID(1), testID(2)
	kofi.save(first, a.finished("A", done("goblet_squat", 10, 12, 12)))
	a.later(48 * 3600e9)
	kofi.save(second, a.finished("A", felt(done("goblet_squat", 12, 12, 12), "hard")))
	same(t, "the best it beat", kofi.want(200, "GET", "/v1/workouts/"+second, nil).get("bests_before", 0, "weight_kg"), 10.0)

	ama.refused(404, "not_found", "GET", "/v1/partner/notes", nil)
	kofi.refused(404, "not_found", "PUT", "/v1/workouts/"+second+"/share", nil)
	a.link(ama, kofi, false)
	ama.refused(403, "not_shared", "PUT", "/v1/partner/workouts/"+second+"/cheer", nil)
	kofi.refused(404, "not_found", "PUT", "/v1/workouts/"+testID(3)+"/share", nil)

	for range 2 { // twice is harmless
		same(t, "sent", kofi.want(200, "PUT", "/v1/workouts/"+second+"/share", nil).get("shared", 0), second)
	}
	got := ama.want(200, "GET", "/v1/partner/notes", nil)
	same(t, "one sent", len(got.list("workouts")), 1)
	same(t, "its sets", got.num("workouts", 0, "sets"), 2.0)
	same(t, "its new best", got.get("workouts", 0, "new_bests", 0, "weight_kg"), 12.0)
	if strings.Contains(string(got.Raw), "hard") || strings.Contains(string(got.Raw), first) {
		t.Errorf("more than the workout that was sent: %s", got.Raw)
	}
	ama.refused(403, "not_shared", "PUT", "/v1/partner/workouts/"+first+"/cheer", nil)

	got = ama.want(200, "PUT", "/v1/partner/workouts/"+second+"/cheer", nil)
	same(t, "cheered", got.get("cheered", 0), second)
	same(t, "a cheer counts as looking", len(got.list("workouts")), 0)
	got = kofi.want(200, "GET", "/v1/partner/notes", nil)
	same(t, "new cheer", got.get("cheers", 0, "seen"), false)
	same(t, "looked at", kofi.want(200, "POST", "/v1/partner/notes/seen", nil).get("cheers", 0, "seen"), true)

	kofi.shares(true, false, false)
	ama.want(200, "PUT", "/v1/partner/workouts/"+first+"/cheer", nil)
	kofi.want(204, "DELETE", "/v1/workouts/"+first, nil)
	same(t, "a deleted workout takes its cheer along", len(kofi.want(200, "GET", "/v1/partner/notes", nil).list("cheers")), 1)

	// Neither a stranger nor a later partner sees any of it.
	esi.refused(404, "not_found", "PUT", "/v1/partner/workouts/"+second+"/cheer", nil)
	ama.want(204, "DELETE", "/v1/partner", nil)
	kofi.refused(404, "not_found", "GET", "/v1/partner/notes", nil)
	a.link(kofi, esi, false)
	got = esi.want(200, "GET", "/v1/partner/notes", nil)
	same(t, "nothing from before", len(got.list("workouts"))+len(got.list("cheers")), 0)
}
