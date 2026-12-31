package httpapi

import (
	"fmt"
	"math/rand/v2"
	"reflect"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"

	"fitplate/internal/training"
)

func TestTrainingToday(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	got := ama.want(200, "GET", "/v1/training", nil)
	if got.str("next") != "A" || got.get("done_today") != nil || got.get("break_offer") != nil || len(got.list("people")) != 1 {
		t.Errorf("a new account: %.300s", got.Raw)
	}
	squat := []any{"workouts", 0, "exercises", 0}
	if got.str("workouts", 0, "name") != "Squat and row" || got.num("workouts", 0, "minutes") != 24 || got.num("workouts", 1, "minutes") != 25 {
		t.Errorf("workout A: %v, %v and %v minutes", got.get("workouts", 0, "name"), got.get("workouts", 0, "minutes"), got.get("workouts", 1, "minutes"))
	}
	if got.num(append(squat, "targets", 0, "target", "sets", 0, "weight_kg")...) != 6 || got.get(append(squat, "targets", 0, "easy_set")...) == nil {
		t.Errorf("squat: %v", got.get(squat...))
	}
	if got.num(append(squat, "alternatives", 0, "targets", 0, "target", "sets", 0, "weight_kg")...) <= 0 {
		t.Error("alternatives need targets, so swapping works offline")
	}

	saved := ama.save(uuid.NewString(), a.finished("A", done("goblet_squat", 6, 12, 12, 12), done("plank_deadbug", 0, 30, 30, 30)))
	if saved.str("next_targets", 0, "last_outcome") != "increase" || saved.num("next_targets", 0, "increase", "to", "weight_kg") != 6.5 || saved.num("next_targets", 1, "sets", 0, "reps") != 35 {
		t.Errorf("next: %s", saved.Raw)
	}
	got = ama.want(200, "GET", "/v1/training", nil)
	if got.str("next") != "B" || got.str("done_today", "id") != saved.str("workout", "id") {
		t.Errorf("after a workout: next %s, done %v", got.str("next"), got.get("done_today"))
	}
	a.later(8 * time.Hour) // past midnight
	if got = ama.want(200, "GET", "/v1/training", nil); got.get("done_today") != nil {
		t.Error("yesterday's workout counts as today's")
	}
	ama.refused(422, "invalid", "GET", "/v1/training?mode=both", nil, "mode")
}

// On a day with little time the phone picks a shorter way, and logs only what was done.
func TestLittleTimeToday(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, true)
	last := map[string]float64{}
	for _, mode := range []string{"solo", "shared"} {
		got := ama.want(200, "GET", "/v1/training?mode="+mode, nil)
		for i := range got.list("workouts") {
			ways, most := got.list("workouts", i, "shorter"), got.num("workouts", i, "minutes")
			if len(ways) == 0 {
				t.Fatalf("%s: no shorter ways", mode)
			}
			for n := range ways {
				if len(got.list("workouts", i, "shorter", n, "sets")) != len(got.list("workouts", i, "exercises")) || got.num("workouts", i, "shorter", n, "minutes") > most {
					t.Errorf("%s, workout %d, way %d: %v", mode, i, n, ways[n])
				}
			}
			last[mode] = got.num("workouts", i, "shorter", len(ways)-1, "minutes")
		}
	}
	if last["solo"] > 10 || last["shared"] <= last["solo"] {
		t.Errorf("shortest: %v", last)
	}

	ama.save(uuid.NewString(), a.finished("A", done("goblet_squat", 6, 12, 12, 12), done("floor_press", 6, 12, 12, 12), done("single_arm_row", 6, 12, 12, 12)))
	before := ama.target("floor_press").get()
	a.later(24 * time.Hour)
	ama.save(uuid.NewString(), a.finished("A", done("goblet_squat", 6.5, 10, 10)))
	if got := ama.target("goblet_squat"); got.num("sets", 2, "weight_kg") != 6.5 || got.get("easier_offer") != nil || got.str("last_outcome") != "same" {
		t.Errorf("two of three sets: %v", got.get())
	}
	if got := ama.target("floor_press").get(); !reflect.DeepEqual(got, before) {
		t.Errorf("a skipped exercise changed: %v", got)
	}
	if got := ama.want(200, "GET", "/v1/training", nil); got.str("next") != "B" {
		t.Error("a shorter workout has to count as done")
	}
}

// pairsOf gives the pairs of a workout by the IDs of what is done today, and checks that they are neighbours.
func pairsOf(t *testing.T, a answer, workout int) [][2]string {
	t.Helper()
	at := map[string]int{}
	for i := range a.list("workouts", workout, "exercises") {
		at[a.str("workouts", workout, "exercises", i, "planned_id")] = i
	}
	var out [][2]string
	for n := range a.list("workouts", workout, "pairs") {
		first, second := at[a.str("workouts", workout, "pairs", n, 0)], at[a.str("workouts", workout, "pairs", n, 1)]
		if second != first+1 {
			t.Errorf("pair %d is exercises %d and %d", n, first, second)
		}
		out = append(out, [2]string{a.str("workouts", workout, "exercises", first, "exercise_id"), a.str("workouts", workout, "exercises", second, "exercise_id")})
	}
	return out
}

func TestPairedExercises(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, true)
	today := func(mode string) answer { return ama.want(200, "GET", "/v1/training?mode="+mode, nil) }

	plates := obj{"items": []string{"dumbbells", "chair"}, "plates": obj{"bar_kg": 0.5, "max_per_end": 4, "plates": []obj{{"plate_kg": 1.25, "quantity": 16}}}}
	ama.want(200, "PUT", "/v1/me/equipment", plates)
	kofi.want(200, "PUT", "/v1/me/equipment", plates)
	// With plates: the squat, press and row need different ones, so only the row and the plank go together.
	got := today("solo")
	if p := pairsOf(t, got, 0); !slices.Equal(p, [][2]string{{"single_arm_row", "plank_deadbug"}}) {
		t.Errorf("with plates: %v", p)
	}
	for i := range got.list("workouts", 0, "exercises") {
		for n, alt := range got.list("workouts", 0, "exercises", i, "alternatives") {
			e, _ := training.ExerciseByID(alt.(obj)["exercise_id"].(string))
			// In the row's place any pull fits, unless it works the core as hard as the plank does.
			works := slices.Contains(e.Muscles, training.Worked{Muscle: "core", Sets: 1})
			if want := i >= 2 && (i == 3 || !works); i != 3 && alt.(obj)["keeps_pair"] != want {
				t.Errorf("exercise %d, swap %d for %s: keeps_pair is %v", i, n, e.ID, alt.(obj)["keeps_pair"])
			}
		}
	}

	// With fixed weights nothing needs loading, so there are two.
	ama.want(200, "PUT", "/v1/me/equipment", obj{"items": []string{"dumbbells", "chair"}, "dumbbell_weights_kg": []float64{5, 7.5, 10}})
	if p := pairsOf(t, today("solo"), 0); !slices.Equal(p, [][2]string{{"goblet_squat", "floor_press"}, {"single_arm_row", "plank_deadbug"}}) {
		t.Errorf("fixed weights: %v", p)
	}
	// Two people with one pair of dumbbells: only what both do at the same time.
	shared := today("shared")
	if p := pairsOf(t, shared, 0); !slices.Equal(p, [][2]string{{"single_arm_row", "plank_deadbug"}}) || shared.str("workouts", 0, "exercises", 2, "sharing") != "each" {
		t.Errorf("sharing: %v", p)
	}
	// With a pair each, it has to suit both. Kofi still has plates.
	if p := pairsOf(t, today("separate"), 0); !slices.Equal(p, [][2]string{{"single_arm_row", "plank_deadbug"}}) {
		t.Errorf("a pair each: %v", p)
	}

	// Swapping the squat for one without weights changes nothing for the press.
	ama.want(204, "PUT", "/v1/training/swaps/A/goblet_squat", obj{"use": "air_squat"})
	if p := pairsOf(t, today("solo"), 0); len(p) != 2 || p[0][0] != "air_squat" {
		t.Errorf("after a swap: %v", p)
	}
}

func TestSetsTheAppLed(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	id, squats := uuid.NewString(), done("goblet_squat", 6, 10, 10, 10)
	for _, set := range squats["sets"].([]obj) {
		set["guided"] = true
	}
	got := ama.save(id, a.finished("A", squats))
	if got.get("workout", "exercises", 0, "sets", 2, "guided") != true || got.str("next_targets", 0, "last_outcome") != "one_more_rep" || got.num("next_targets", 0, "sets", 0, "reps") != 11 {
		t.Errorf("led: %s", got.Raw)
	}
	byHand := a.finished("A", done("goblet_squat", 6, 10, 10, 10))
	byHand["revision"] = 2
	if got := ama.save(id, byHand); got.get("workout", "exercises", 0, "sets", 0, "guided") != false || got.str("next_targets", 0, "last_outcome") != "one_more_rep" {
		t.Errorf("by hand: %s", got.Raw)
	}
	uneven := a.finished("A", done("goblet_squat", 6, 12, 11, 10))
	uneven["revision"] = 3
	if got := ama.save(id, uneven); got.num("next_targets", 0, "sets", 0, "reps") != 12 || got.num("next_targets", 0, "increase", "to", "reps") != 11 {
		t.Errorf("uneven sets: %s", got.Raw)
	}
}

func TestSavingSetBySet(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	id := uuid.NewString()
	w := a.finished("A", done("goblet_squat", 6, 10))
	w["status"] = "in_progress"
	delete(w, "finished_at")
	got := ama.save(id, w)
	if got.str("workout", "status") != "in_progress" || len(got.list("next_targets")) != 0 || got.get("workout", "performed_on") != nil {
		t.Errorf("under way: %s", got.Raw)
	}
	if list := ama.want(200, "GET", "/v1/workouts", nil).list("workouts"); len(list) != 0 {
		t.Error("an unfinished workout is in history")
	}
	if last := ama.target("goblet_squat").get("last_time"); last != nil {
		t.Error("an unfinished workout changed the target")
	}
	end := a.finished("A", done("goblet_squat", 6, 10, 11, 12))
	end["revision"] = 3 // one save never arrived
	ama.save(id, end)
	w["revision"] = 4
	ama.refused(422, "invalid", "PUT", "/v1/workouts/"+id, w, "status")
	if got := ama.want(200, "GET", "/v1/workouts/"+id, nil); got.str("performed_on") != "2026-03-02" || got.num("revision") != 3 || len(got.list("exercises", 0, "sets")) != 3 {
		t.Errorf("finished: %s", got.Raw)
	}
}

// A phone with a bad connection sends things twice, late and out of order, from several requests at once.
func TestEverySetIsSavedExactlyOnce(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	type save struct {
		id string
		w  obj
	}
	var saves []save
	want := map[string]int{}
	for range 8 {
		id := uuid.NewString()
		var reps []int
		for revision := 1; revision <= 6; revision++ {
			reps = append(reps, 7+revision)
			w := a.finished("A", done("goblet_squat", 6, reps...))
			w["revision"] = revision
			if revision < 6 {
				w["status"] = "in_progress"
				delete(w, "finished_at")
			}
			saves = append(saves, save{id, w}, save{id, w}, save{id, w})
		}
		want[id] = len(reps)
	}
	rand.Shuffle(len(saves), func(i, j int) { saves[i], saves[j] = saves[j], saves[i] })
	var all sync.WaitGroup
	for part := range 6 {
		all.Go(func() {
			for i := part; i < len(saves); i += 6 {
				got := ama.call("PUT", "/v1/workouts/"+saves[i].id, saves[i].w)
				if got.Status != 200 && got.Status != 409 {
					t.Errorf("%d: %s", got.Status, got.Raw)
				}
			}
		})
	}
	all.Wait()
	got := ama.want(200, "GET", "/v1/workouts", nil)
	if len(got.list("workouts")) != len(want) {
		t.Fatalf("%d workouts, want %d", len(got.list("workouts")), len(want))
	}
	for i := range got.list("workouts") {
		if n := len(got.list("workouts", i, "exercises", 0, "sets")); n != want[got.str("workouts", i, "id")] || got.num("workouts", i, "revision") != 6 {
			t.Errorf("workout %d has %d sets", i, n)
		}
	}
}

func TestChangedOnTwoDevices(t *testing.T) {
	a := newApp(t)
	phone := a.add("Ama", "Africa/Accra")
	tablet := phone.signIn()
	id := uuid.NewString()
	w := a.finished("A", done("goblet_squat", 6, 10, 10, 10))
	phone.save(id, w)
	phone.save(id, w) // sent again: fine
	if got := phone.want(200, "GET", "/v1/workouts/changes", nil); got.num("next_after") != 1 {
		t.Errorf("sending it again counted as a change: %s", got.Raw)
	}
	edit := a.finished("A", done("goblet_squat", 6, 11, 11, 11))
	edit["revision"] = 2
	tablet.save(id, edit)
	mine := a.finished("A", done("goblet_squat", 6, 12, 12, 12))
	mine["revision"] = 2
	got := phone.refused(409, "revision_conflict", "PUT", "/v1/workouts/"+id, mine)
	if got.num("current", "exercises", 0, "sets", 0, "reps") != 11 {
		t.Errorf("current: %s", got.Raw)
	}
	mine["revision"] = 3
	phone.save(id, mine)
}

func TestPastWorkoutsCanBeAddedMovedAndDeleted(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	add := func(day string, kg float64, reps int) string {
		id := uuid.NewString()
		ama.save(id, obj{"revision": 1, "label": "A", "status": "finished", "performed_on": day, "exercises": []obj{done("goblet_squat", kg, reps, reps, reps)}})
		return id
	}
	weight := func() float64 { t.Helper(); return ama.target("goblet_squat").num("sets", 0, "weight_kg") }
	heavy := add("2026-02-27", 10, 12)
	if weight() != 10.5 {
		t.Fatalf("after 10 kg: %v", weight())
	}
	light := add("2026-02-20", 8, 12) // remembered later, but done earlier
	if weight() != 10.5 {
		t.Errorf("an older workout changed the target to %v", weight())
	}
	bests := ama.want(200, "GET", "/v1/workouts", nil)
	if bests.str("workouts", 0, "id") != heavy || bests.str("workouts", 0, "new_bests", 0) != "goblet_squat" || len(bests.list("workouts", 1, "new_bests")) != 0 {
		t.Errorf("history: %s", bests.Raw)
	}
	// Moving the light one to today makes it the latest.
	ama.save(light, obj{"revision": 2, "label": "A", "status": "finished", "performed_on": "2026-03-02", "exercises": []obj{done("goblet_squat", 8, 12, 12, 12)}})
	if weight() != 8.5 {
		t.Errorf("after moving: %v", weight())
	}
	ama.want(204, "DELETE", "/v1/workouts/"+light, nil)
	ama.want(204, "DELETE", "/v1/workouts/"+light, nil)
	if weight() != 10.5 {
		t.Errorf("after deleting: %v", weight())
	}
	ama.refused(410, "workout_deleted", "PUT", "/v1/workouts/"+light, obj{"revision": 9, "label": "A", "status": "finished", "performed_on": "2026-03-02", "exercises": []obj{done("goblet_squat", 8, 12)}})
	ama.refused(404, "not_found", "GET", "/v1/workouts/"+light, nil)
	if got := ama.want(200, "GET", "/v1/bests", nil); got.str("bests", 0, "workout_id") != heavy || got.num("bests", 0, "set", "weight_kg") != 10 {
		t.Errorf("bests: %s", got.Raw)
	}
	ama.want(204, "DELETE", "/v1/workouts/"+heavy, nil)
	if got := ama.target("goblet_squat"); got.str("last_outcome") != "first_time" || got.num("sets", 0, "weight_kg") != 6 {
		t.Errorf("with nothing left: %v", got.Body)
	}
}

func TestAPhoneCanFollowChanges(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	var ids []string
	for range 5 {
		ids = append(ids, uuid.NewString())
		ama.save(ids[len(ids)-1], a.finished("A", done("goblet_squat", 6, 10)))
	}
	ama.want(204, "DELETE", "/v1/workouts/"+ids[0], nil)
	seen, after := map[string]bool{}, 0.0
	for more := true; more; {
		got := ama.want(200, "GET", fmt.Sprintf("/v1/workouts/changes?limit=2&after=%.0f", after), nil)
		for i := range got.list("changes") {
			seen[got.str("changes", i, "id")] = got.get("changes", i, "deleted").(bool)
		}
		after, more = got.num("next_after"), got.get("has_more").(bool)
	}
	if len(seen) != 5 || !seen[ids[0]] || seen[ids[1]] {
		t.Errorf("saw %v", seen)
	}
	if got := ama.want(200, "GET", fmt.Sprintf("/v1/workouts/changes?after=%.0f", after), nil); len(got.list("changes")) != 0 || got.num("next_after") != after {
		t.Errorf("nothing new, but got %s", got.Raw)
	}
}

func TestHistoryPages(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	for range 5 { // all at the same moment, to test ties
		ama.save(uuid.NewString(), a.finished("A", done("goblet_squat", 6, 10)))
	}
	seen, path := map[string]bool{}, "/v1/workouts?limit=2"
	for pages := 1; ; pages++ {
		got := ama.want(200, "GET", path, nil)
		for i := range got.list("workouts") {
			seen[got.str("workouts", i, "id")] = true
		}
		if got.get("next_cursor") == nil {
			if pages != 3 || len(seen) != 5 {
				t.Errorf("%d workouts on %d pages", len(seen), pages)
			}
			break
		}
		path = "/v1/workouts?limit=2&cursor=" + got.str("next_cursor")
	}
	ama.refused(422, "invalid", "GET", "/v1/workouts?limit=0", nil, "limit")
	ama.refused(422, "invalid", "GET", "/v1/workouts?cursor=abc", nil, "cursor")
}

func TestDaysFollowYourTimeZone(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-02T23:30:00Z")
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Asia/Dubai")
	for _, test := range []struct {
		who person
		day string
	}{{ama, "2026-03-02"}, {kofi, "2026-03-03"}} {
		if got := test.who.save(uuid.NewString(), a.finished("A", done("goblet_squat", 6, 10))); got.str("workout", "performed_on") != test.day {
			t.Errorf("%s: %s, want %s", test.who.email, got.str("workout", "performed_on"), test.day)
		}
	}
	tomorrow := obj{"revision": 1, "label": "A", "status": "finished", "performed_on": "2026-03-03", "exercises": []obj{done("goblet_squat", 6, 10)}}
	ama.refused(422, "invalid", "PUT", "/v1/workouts/"+uuid.NewString(), tomorrow, "performed_on")
	kofi.save(uuid.NewString(), tomorrow)
}

func TestWhatAWorkoutCantContain(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	put := func(change func(obj), fields ...string) {
		t.Helper()
		w := a.finished("A", done("goblet_squat", 6, 10))
		change(w)
		ama.refused(422, "invalid", "PUT", "/v1/workouts/"+uuid.NewString(), w, fields...)
	}
	put(func(w obj) { w["exercises"] = []obj{done("sofa_curl", 6, 10)} }, "exercises[0].exercise_id")
	put(func(w obj) { w["exercises"] = []obj{done("goblet_squat", 6, 10), done("goblet_squat", 6, 10)} }, "exercises[1].exercise_id")
	put(func(w obj) { w["exercises"] = []obj{done("goblet_squat", 0, 10)} }, "exercises[0].sets[0].weight_kg")
	put(func(w obj) { w["exercises"] = []obj{done("plank_deadbug", 5, 30)} }, "exercises[0].sets[0].weight_kg")
	put(func(w obj) { w["exercises"] = []obj{done("goblet_squat", 6, 0)} }, "exercises[0].sets[0].reps")
	put(func(w obj) { w["exercises"] = []obj{done("goblet_squat", 6)} }, "exercises[0].sets")
	put(func(w obj) { w["exercises"] = []obj{} }, "exercises")
	put(func(w obj) { w["exercises"] = []obj{felt(done("goblet_squat", 6, 10), "awful")} }, "exercises[0].felt")
	put(func(w obj) { w["label"], w["mode"], w["status"], w["revision"] = "C", "trio", "", 0 }, "label", "mode", "status", "revision")
	put(func(w obj) { w["finished_at"] = "2026-03-01T00:00:00Z" }, "finished_at")
	put(func(w obj) { w["performed_on"] = "2023-01-01" }, "performed_on")
	put(func(w obj) { w["performed_on"] = "2026-02-30" }, "performed_on")
	put(func(w obj) { w["partner"] = obj{"user_id": ama.id, "exercises": []obj{}} }, "mode")
	ama.refused(422, "invalid", "PUT", "/v1/workouts/42", a.finished("A", done("goblet_squat", 6, 10)), "id")
	if got := ama.want(200, "GET", "/v1/workouts/changes", nil); len(got.list("changes")) != 0 {
		t.Errorf("something was saved: %s", got.Raw)
	}
}

func TestTrainingTogether(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Asia/Dubai")
	ama.refused(409, "partner_not_available", "GET", "/v1/training?mode=shared", nil)
	a.link(ama, kofi, true)
	kofi.want(200, "PATCH", "/v1/me", obj{"experience": "regular"})
	kofi.want(200, "PUT", "/v1/me/equipment", obj{"items": []string{"dumbbells"}, "dumbbell_weights_kg": []float64{7}})
	theirs := func(mode string) float64 {
		got := ama.want(200, "GET", "/v1/training?mode="+mode, nil)
		if got.get("people", 0, "is_you") != true || got.str("people", 1, "user_id") != kofi.id {
			t.Errorf("people: %v", got.get("people"))
		}
		if (got.get("workouts", 0, "exercises", 0, "sharing") != nil) != (mode == "shared") {
			t.Errorf("%s: sharing is %v", mode, got.get("workouts", 0, "exercises", 0, "sharing"))
		}
		return got.num("workouts", 0, "exercises", 0, "targets", 1, "target", "sets", 0, "weight_kg")
	}
	if shared, separate := theirs("shared"), theirs("separate"); shared != 10 || separate != 7 {
		t.Errorf("Kofi's squat: %v with Ama's weights and %v with their own", shared, separate)
	}

	a.at("2026-03-02T21:00:00Z") // already tomorrow for Kofi
	id := uuid.NewString()
	w := a.finished("A", done("goblet_squat", 6, 10, 10, 10))
	w["mode"], w["partner"] = "shared", obj{"user_id": kofi.id, "exercises": []obj{felt(done("goblet_squat", 10, 12, 12, 12), "hard")}}
	got := ama.save(id, w)
	if got.str("partner_result") != "saved" || got.get("workout", "with_partner") != true || strings.Contains(string(got.Raw), "hard") {
		t.Errorf("%s", got.Raw)
	}
	half := kofi.want(200, "GET", "/v1/workouts/"+id, nil)
	if half.num("exercises", 0, "sets", 0, "weight_kg") != 10 || half.str("performed_on") != "2026-03-03" || len(half.list("exercises")) != 1 {
		t.Errorf("Kofi's half: %s", half.Raw)
	}

	// Kofi puts their own half right. Ama's phone can't undo that, and deleting one half leaves the other.
	fix := a.finished("A", done("goblet_squat", 10, 11, 11, 11))
	fix["revision"], fix["mode"] = 2, "shared"
	kofi.save(id, fix)
	w["revision"] = 2
	if got := ama.save(id, w); got.str("partner_result") != "edited_by_partner" {
		t.Errorf("result: %v", got.get("partner_result"))
	}
	if got := kofi.want(200, "GET", "/v1/workouts/"+id, nil); got.num("exercises", 0, "sets", 0, "reps") != 11 {
		t.Errorf("Kofi's fix is gone: %s", got.Raw)
	}
	kofi.want(204, "DELETE", "/v1/workouts/"+id, nil)
	w["revision"] = 3
	if got := ama.save(id, w); got.str("partner_result") != "deleted_by_partner" || got.get("workout", "with_partner") != false {
		t.Errorf("after deleting: %s", got.Raw)
	}
	kofi.refused(404, "not_found", "GET", "/v1/workouts/"+id, nil)
	ama.want(200, "GET", "/v1/workouts/"+id, nil)
}

func TestLoggingForSomeoneNeedsTheirPermission(t *testing.T) {
	a := newApp(t)
	ama, kofi, esi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra"), a.add("Esi", "Africa/Accra")
	together := func(who person) obj {
		w := a.finished("A", done("goblet_squat", 6, 10))
		w["mode"], w["partner"] = "separate", obj{"user_id": who.id, "exercises": []obj{done("goblet_squat", 8, 10)}}
		return w
	}
	result := func(id string, w obj, want string) {
		t.Helper()
		if got := ama.save(id, w); got.str("partner_result") != want {
			t.Errorf("partner_result %v, want %s", got.get("partner_result"), want)
		}
	}
	before := together(kofi)
	a.later(time.Hour)
	a.link(ama, kofi, true)
	result(uuid.NewString(), before, "not_allowed") // from before they were linked
	result(uuid.NewString(), together(esi), "not_allowed")
	result(uuid.NewString(), together(ama), "not_allowed")
	a.later(time.Hour)
	offline := together(kofi)
	if err := a.store.Unlink(t.Context(), ama.id); err != nil {
		t.Fatal(err)
	}
	a.later(24 * time.Hour)
	result(uuid.NewString(), together(kofi), "not_allowed")
	result(uuid.NewString(), offline, "saved") // logged while it was allowed, sent a day late
	a.later(30 * 24 * time.Hour)
	result(uuid.NewString(), offline, "not_allowed")
	if n := len(kofi.want(200, "GET", "/v1/workouts", nil).list("workouts")); n != 1 {
		t.Errorf("Kofi has %d workouts, want 1", n)
	}
	if n := len(esi.want(200, "GET", "/v1/workouts", nil).list("workouts")); n != 0 {
		t.Errorf("Esi has %d workouts, want 0", n)
	}
	ama.refused(409, "partner_not_available", "GET", "/v1/training?mode=separate", nil)
}

func TestNobodyElseCanSeeOrTouchYourWorkouts(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, true) // not even a partner
	id := uuid.NewString()
	ama.save(id, a.finished("A", felt(done("goblet_squat", 6, 10), "hard")))
	kofi.refused(404, "not_found", "GET", "/v1/workouts/"+id, nil)
	kofi.refused(404, "not_found", "DELETE", "/v1/workouts/"+id, nil)
	w := a.finished("A", done("goblet_squat", 6, 5))
	w["revision"] = 9
	kofi.refused(404, "not_found", "PUT", "/v1/workouts/"+id, w)
	for _, path := range []string{"/v1/workouts", "/v1/workouts/changes", "/v1/bests"} {
		if got := kofi.want(200, "GET", path, nil); strings.Contains(string(got.Raw), id) {
			t.Errorf("%s shows it", path)
		}
	}
	if got := ama.want(200, "GET", "/v1/workouts/"+id, nil); got.num("exercises", 0, "sets", 0, "reps") != 10 {
		t.Errorf("changed: %s", got.Raw)
	}
}

// Someone at their heaviest weight is offered a harder exercise. Nothing changes until they swap.
func TestAHarderExerciseIsOffered(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, true)
	slot := func(p person, query string, path ...any) any {
		return p.want(200, "GET", "/v1/training"+query, nil).get(append([]any{"workouts", 0, "exercises", 0}, path...)...)
	}
	at := "/v1/training/swaps/A/goblet_squat"
	ama.refused(422, "invalid", "PUT", at, obj{"use": "front_squat"}, "use") // above their experience, and not earned yet
	if err := a.store.SetGear(t.Context(), ama.id, training.Gear{Items: []string{"dumbbells", "chair"}, Dumbbells: []float64{5, 10, 20}}); err != nil {
		t.Fatal(err)
	}
	ama.save(uuid.NewString(), a.finished("A", done("goblet_squat", 20, 12, 12, 12)))
	if slot(ama, "", "harder") != "front_squat" || slot(ama, "", "alternatives", 0, "exercise_id") != "front_squat" || slot(ama, "", "exercise_id") != "goblet_squat" {
		t.Fatalf("not offered: %v", slot(ama, ""))
	}
	if got := ama.target("goblet_squat"); got.str("last_outcome") != "top_weight" || got.num("sets", 0, "reps") != 13 || got.num("sets", 0, "weight_kg") != 20 {
		t.Errorf("target: %s", got.Raw)
	}
	if slot(kofi, "?mode=shared", "harder") != nil {
		t.Error("shown to a partner")
	}
	if slot(ama, "?mode=shared", "harder") != nil {
		t.Error("offered when it is above the partner's experience")
	}
	ama.want(204, "PUT", at, obj{"use": "front_squat"})
	if slot(ama, "", "exercise_id") != "front_squat" || slot(ama, "", "harder") != nil || slot(ama, "", "alternatives", 0, "exercise_id") != "goblet_squat" {
		t.Errorf("after the swap: %v", slot(ama, ""))
	}
	ama.want(204, "DELETE", at, nil)
	if slot(ama, "", "exercise_id") != "goblet_squat" || slot(ama, "", "harder") != "front_squat" {
		t.Errorf("going back: %v", slot(ama, ""))
	}
}

func TestChoicesAboutTargets(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, true)
	at := "/v1/training/targets/goblet_squat"
	if got := ama.want(200, "PUT", at, obj{"weight_kg": 9}); got.num("sets", 2, "weight_kg") != 9 || got.num("sets", 0, "reps") != 10 {
		t.Errorf("own weight: %s", got.Raw)
	}
	ama.refused(422, "invalid", "PUT", at, obj{"reps": 10}, "weight_kg")
	ama.refused(422, "invalid", "PUT", "/v1/training/targets/plank_deadbug", obj{"weight_kg": 5}, "weight_kg")
	ama.want(200, "PUT", "/v1/training/targets/plank_deadbug", obj{"reps": 40})
	ama.refused(404, "not_found", "PUT", "/v1/training/targets/sofa_curl", obj{"weight_kg": 5})
	ama.refused(409, "nothing_to_undo", "POST", at+"/undo", nil)
	ama.refused(409, "nothing_to_answer", "POST", at+"/easier", obj{"accept": true})
	ama.refused(409, "nothing_to_answer", "POST", "/v1/training/break", obj{"accept": true})

	ama.save(uuid.NewString(), a.finished("A", done("goblet_squat", 9, 12, 12, 12)))
	if got := ama.want(200, "POST", at+"/undo", nil); got.num("sets", 0, "weight_kg") != 9 || got.get("increase") != nil {
		t.Errorf("undo: %s", got.Raw)
	}
	ama.refused(409, "nothing_to_undo", "POST", at+"/undo", nil)

	a.later(48 * time.Hour)
	ama.save(uuid.NewString(), a.finished("A", felt(done("goblet_squat", 9, 8, 7, 6), "hard")))
	offer := ama.target("goblet_squat").num("easier_offer", "to", "weight_kg")
	shared := kofi.want(200, "GET", "/v1/training?mode=shared", nil)
	if shared.get("workouts", 0, "exercises", 0, "targets", 1, "target", "easier_offer") != nil {
		t.Error("a partner can see the offer")
	}
	ama.refused(422, "invalid", "POST", at+"/easier", obj{}, "accept")
	if got := ama.want(200, "POST", at+"/easier", obj{"accept": true}); offer >= 9 || got.num("sets", 0, "weight_kg") != offer || got.get("easier_offer") != nil {
		t.Errorf("easier: offered %v, got %s", offer, got.Raw)
	}

	a.later(13 * 24 * time.Hour)
	if got := ama.want(200, "GET", "/v1/training", nil); got.get("break_offer") != nil {
		t.Error("offered a lighter start after 13 days")
	}
	a.later(24 * time.Hour)
	if got := ama.want(200, "GET", "/v1/training", nil); got.num("break_offer", "days_away") != 14 || got.num("break_offer", "percent_lighter") != 10 {
		t.Errorf("break: %v", got.get("break_offer"))
	}
	ama.want(204, "POST", "/v1/training/break", obj{"accept": true})
	if got := ama.want(200, "GET", "/v1/training", nil); got.get("break_offer") != nil {
		t.Error("asked twice about one break")
	}
	lighter := ama.target("goblet_squat").num("sets", 0, "weight_kg")
	if lighter >= offer {
		t.Errorf("still %v kg after a break", lighter)
	}
	// Still away two weeks later: asked once more, and it takes the place of the first answer.
	a.later(14 * 24 * time.Hour)
	if got := ama.want(200, "GET", "/v1/training", nil); got.num("break_offer", "days_away") != 28 || got.num("break_offer", "percent_lighter") != 20 {
		t.Errorf("a longer break: %v", got.get("break_offer"))
	}
	ama.want(204, "POST", "/v1/training/break", obj{"accept": true})
	if got := ama.want(200, "GET", "/v1/training", nil); got.get("break_offer") != nil {
		t.Error("asked again about the same break")
	}
	if got := ama.target("goblet_squat").num("sets", 0, "weight_kg"); got > lighter || got < offer*0.72 {
		t.Errorf("%v kg after a long break, from %v", got, offer)
	}
}

// An increase that was undone stays undone only for as long as the lift is in that workout.
func TestAnUndoGoesWithItsLift(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	ama.save(uuid.NewString(), a.finished("A", done("goblet_squat", 10, 12, 12, 12)))
	a.later(48 * time.Hour)
	id, w := uuid.NewString(), a.finished("A", done("goblet_squat", 10.5, 12, 12, 12), done("floor_press", 5, 10))
	ama.save(id, w)
	ama.want(200, "POST", "/v1/training/targets/goblet_squat/undo", nil)
	w["revision"], w["exercises"] = 2, []obj{done("floor_press", 5, 10)}
	ama.save(id, w)
	if got := ama.target("goblet_squat"); got.num("sets", 0, "weight_kg") != 10.5 {
		t.Errorf("the undo moved on to an older increase: %s", got.Raw)
	}
}

func TestAWorkoutPastMidnight(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-08T23:00:00Z") // a Sunday
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, true)
	a.later(75 * time.Minute)
	w := a.finished("A", done("goblet_squat", 6, 10))
	w["started_at"], w["mode"], w["partner"] = "2026-03-08T23:40:00Z", "separate", obj{"user_id": kofi.id, "exercises": []obj{done("goblet_squat", 8, 10)}}
	got := ama.save(uuid.NewString(), w)
	same(t, "the evening it was started", got.get("workout", "performed_on"), "2026-03-08")
	same(t, "a partner's half", kofi.want(200, "GET", "/v1/workouts", nil).get("workouts", 0, "performed_on"), "2026-03-08")
	if ama.want(200, "GET", "/v1/training", nil).get("done_today") == nil {
		t.Error("it is no longer the workout they just did")
	}
	a.later(4 * time.Hour)
	same(t, "a new day", ama.want(200, "GET", "/v1/training", nil).get("done_today"), nil)
	w["started_at"], w["finished_at"] = "2026-03-08T04:00:00Z", "2026-03-09T00:10:00Z" // left open all day
	same(t, "left open", kofi.save(uuid.NewString(), but(w, obj{"partner": nil})).get("workout", "performed_on"), "2026-03-09")
}

// After the end, only sets from before it may still come in. What was finished stays as it was.
func TestAPartnerFromBefore(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, true)
	a.later(time.Hour)
	id, w := uuid.NewString(), a.finished("A", done("goblet_squat", 6, 10))
	w["mode"], w["partner"] = "separate", obj{"user_id": kofi.id, "exercises": []obj{done("goblet_squat", 8, 10)}}
	same(t, "while linked", ama.save(id, w).str("partner_result"), "saved")
	if err := a.store.Unlink(t.Context(), kofi.id); err != nil {
		t.Fatal(err)
	}
	a.later(24 * time.Hour)
	same(t, "the same once more", ama.save(id, w).str("partner_result"), "saved")
	w["revision"], w["partner"] = 2, obj{"user_id": kofi.id, "exercises": []obj{}}
	same(t, "emptied", ama.save(id, w).str("partner_result"), "not_allowed")
	late := a.finished("A", done("goblet_squat", 6, 10))
	late["started_at"], late["mode"], late["partner"] = w["started_at"], "separate", obj{"user_id": kofi.id, "exercises": []obj{done("goblet_squat", 300, 600)}}
	same(t, "finished long after", ama.save(uuid.NewString(), late).str("partner_result"), "not_allowed")
	list := kofi.want(200, "GET", "/v1/workouts", nil)
	same(t, "Kofi's workouts", len(list.list("workouts")), 1)
	same(t, "their sets", list.get("workouts", 0, "exercises", 0, "sets", 0, "weight_kg"), 8.0)
}

// An exercise can't get into a workout twice, whatever order the swaps come in.
func TestSwapsNeverRepeatAnExercise(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	slots := func(ids ...string) (list []obj) {
		for _, id := range ids {
			list = append(list, obj{"exercise_id": id, "sets": 3})
		}
		return list
	}
	ama.want(200, "PUT", "/v1/training/plan", with(answers("stay_fit", 60, "some"), "workouts", []obj{
		{"label": "A", "exercises": slots("goblet_squat", "floor_press", "single_arm_row", "ohp", "plank_deadbug")}, {"label": "B", "exercises": slots("rdl", "push_up", "back_raise")}}))
	doing := func() (ids []any) {
		for _, e := range ama.want(200, "GET", "/v1/training", nil).list("workouts", 0, "exercises") {
			ids = append(ids, e.(obj)["exercise_id"])
		}
		return ids
	}
	at := "/v1/training/swaps/A/"
	ama.want(204, "PUT", at+"floor_press", obj{"use": "raised_push_up"})
	ama.want(204, "PUT", at+"ohp", obj{"use": "floor_press"})
	ama.refused(422, "invalid", "PUT", at+"floor_press", obj{"use": "floor_press"}, "use")
	ama.refused(409, "already_in_workout", "DELETE", at+"floor_press", nil)
	same(t, "after swaps", doing(), []any{"goblet_squat", "raised_push_up", "single_arm_row", "floor_press", "plank_deadbug"})
	// What someone got into before this was refused.
	if err := a.store.SetSwap(t.Context(), ama.id, "A", "floor_press", ""); err != nil {
		t.Fatal(err)
	}
	same(t, "put right by itself", doing(), []any{"goblet_squat", "floor_press", "single_arm_row", "ohp", "plank_deadbug"})
}

// Someone who moved up in one exercise can still change their workouts by hand.
func TestEditingAfterAHarderExercise(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	slots := func(ids ...string) (list []obj) {
		for _, id := range ids {
			list = append(list, obj{"exercise_id": id, "sets": 3})
		}
		return list
	}
	plan := func(a, b []obj) obj {
		return with(answers("stay_fit", 60, "new"), "workouts", []obj{{"label": "A", "exercises": a}, {"label": "B", "exercises": b}})
	}
	b := slots("rdl", "ohp", "single_arm_row")
	ama.want(200, "PUT", "/v1/training/plan", plan(slots("goblet_squat", "push_up", "back_raise"), b))
	ama.refused(422, "invalid", "PUT", "/v1/training/plan", plan(slots("goblet_squat", "close_push_up", "back_raise"), b), "workouts[0].exercises[1]")
	push := done("push_up", 0, 17, 17, 17)
	for _, set := range push["sets"].([]obj) {
		set["target_reps"] = 17
	}
	ama.save(uuid.NewString(), a.finished("A", push))
	ama.want(204, "PUT", "/v1/training/swaps/A/push_up", obj{"use": "close_push_up"})
	next := plan(slots("back_raise", "close_push_up", "goblet_squat"), b)
	same(t, "problems", ama.want(200, "POST", "/v1/training/plan/check", next).list("problems"), []any{})
	ama.want(200, "PUT", "/v1/training/plan", next)
	ama.want(200, "PUT", "/v1/training/plan", plan(slots("goblet_squat", "close_push_up", "back_raise"), b)) // and again
}

func TestAChoiceOutlivesADeletedWorkout(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	ama.save(uuid.NewString(), a.finished("A", done("goblet_squat", 10, 10, 10, 10)))
	a.later(48 * time.Hour)
	b := uuid.NewString()
	ama.save(b, a.finished("B", done("rdl", 10, 10, 10, 10)))
	ama.want(200, "PUT", "/v1/training/targets/goblet_squat", obj{"weight_kg": 7})
	ama.want(204, "DELETE", "/v1/workouts/"+b, nil)
	if got := ama.target("goblet_squat").num("sets", 0, "weight_kg"); got != 7 {
		t.Errorf("chose 7 kg, now %v", got)
	}
}

func TestSwappingAnExercise(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	at := "/v1/training/swaps/A/goblet_squat"
	ama.refused(422, "invalid", "PUT", at, obj{"use": "rdl"}, "use")
	ama.refused(404, "not_found", "PUT", "/v1/training/swaps/B/goblet_squat", obj{"use": "glute_bridge"})
	ama.want(204, "PUT", at, obj{"use": "glute_bridge"})
	got := ama.want(200, "GET", "/v1/training", nil)
	first := []any{"workouts", 0, "exercises", 0}
	if got.str(append(first, "planned_id")...) != "goblet_squat" || got.str(append(first, "exercise_id")...) != "glute_bridge" || got.str(append(first, "alternatives", 0, "exercise_id")...) != "goblet_squat" {
		t.Errorf("swapped: %v", got.get(first...))
	}
	id := uuid.NewString()
	name := ama.save(id, a.finished("A", done("glute_bridge", 6, 10))).str("workout", "name")
	if name != got.str("workouts", 0, "name") || name == "Squat and row" {
		t.Errorf("name %q", name)
	}
	ama.want(204, "DELETE", at, nil)
	if got := ama.want(200, "GET", "/v1/training", nil); got.str(append(first, "exercise_id")...) != "goblet_squat" {
		t.Error("the planned exercise isn't back")
	}
	if got := ama.want(200, "GET", "/v1/workouts/"+id, nil); got.str("name") != name {
		t.Error("history changed its name")
	}
}

// Every exercise can be logged and gets a target back, with every kind of equipment.
func TestEveryExerciseWorksEndToEnd(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	for n, gear := range []obj{
		{"items": []string{}},
		{"items": []string{"dumbbells", "chair", "band", "kettlebell", "bar"}, "dumbbell_weights_kg": []float64{5, 10}, "kettlebell_weights_kg": []float64{8, 16}},
		{"items": []string{"dumbbells"}, "plates": obj{"bar_kg": 2, "max_per_end": 8, "plates": []obj{{"plate_kg": 0.25, "quantity": 64}, {"plate_kg": 1.25, "quantity": 16}, {"plate_kg": 5, "quantity": 64}, {"plate_kg": 10, "quantity": 64}}}},
	} {
		ama.want(200, "PUT", "/v1/me/equipment", gear)
		var part []obj
		for i, e := range training.Exercises() {
			kg := 10.0
			if e.IsBodyweight {
				kg = 0
			}
			part = append(part, done(e.ID, kg, e.RepMax, e.RepMax, e.RepMax))
			if len(part) == 20 || i == len(training.Exercises())-1 {
				if got := ama.save(uuid.NewString(), a.finished("A", part...)); len(got.list("next_targets")) != len(part) {
					t.Errorf("gear %d: %d targets for %d exercises", n, len(got.list("next_targets")), len(part))
				}
				part = nil
			}
		}
		ama.want(200, "GET", "/v1/training", nil)
	}
}

func TestABackupHasEverything(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	for range 3 {
		ama.save(uuid.NewString(), a.finished("A", done("goblet_squat", 6, 10, 11)))
		a.later(48 * time.Hour)
	}
	copyAt := a.path + ".backup"
	if err := a.store.Backup(t.Context(), copyAt); err != nil {
		t.Fatal(err)
	}
	if err := a.store.Backup(t.Context(), copyAt); err == nil {
		t.Error("a backup overwrote another one")
	}
	before := ama.want(200, "GET", "/v1/workouts", nil)
	restored := reopen(t, a, copyAt)
	ama.app = restored
	if after := ama.want(200, "GET", "/v1/workouts", nil); !reflect.DeepEqual(before.Body, after.Body) {
		t.Errorf("restored: %s", after.Raw)
	}
}
