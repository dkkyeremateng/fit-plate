package httpapi

import (
	"slices"
	"testing"
)

// The stretches follow what a workout trains, take three minutes at most, and leave out what anyone training leaves out.
func TestCoolDown(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, true)
	stretches := map[string]obj{}
	for _, s := range ama.want(200, "GET", "/v1/catalogue", nil).list("cool_down") {
		stretches[s.(obj)["move"].(string)] = s.(obj)
	}
	check := func(got answer) (all []string) {
		t.Helper()
		for i, w := range got.list("workouts") {
			moves, seconds := w.(obj)["cool_down"].([]any), 0.0
			for _, m := range moves {
				s := stretches[m.(string)]
				if s == nil {
					t.Fatalf("%v isn't in the catalogue", m)
				}
				seconds += s["seconds"].(float64)
				if s["per_side"] != "" {
					seconds += s["seconds"].(float64)
				}
				all = append(all, m.(string))
			}
			if len(moves) < 3 || seconds > 180 {
				t.Errorf("workout %d: %v takes %v s", i, moves, seconds)
			}
		}
		return all
	}
	hard := answers("get_stronger", 45, "regular")
	ama.accept(hard, ama.draft(hard))
	if alone := check(ama.want(200, "GET", "/v1/training", nil)); !slices.Contains(alone, "triceps_stretch") {
		t.Fatalf("this test needs a workout with the overhead stretch: %v", alone)
	}
	easy := answers("lose_weight", 30, "new", "overhead")
	kofi.accept(easy, kofi.draft(easy))
	if both := check(ama.want(200, "GET", "/v1/training?mode=shared", nil)); slices.Contains(both, "triceps_stretch") {
		t.Errorf("Kofi leaves out arms overhead, but together they get %v", both)
	}
}
