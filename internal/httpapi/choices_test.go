package httpapi

import (
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"fitplate/internal/training"
)

// slotOf finds a planned exercise in a workout: what they do there now, and what they could do instead.
func slotOf(t *testing.T, a answer, label, planned string) (string, []string) {
	t.Helper()
	for _, w := range a.list("workouts") {
		for _, e := range w.(obj)["exercises"].([]any) {
			if e := e.(obj); w.(obj)["label"] == label && e["planned_id"] == planned {
				var others []string
				for _, x := range e["alternatives"].([]any) {
					others = append(others, x.(obj)["exercise_id"].(string))
				}
				return e["exercise_id"].(string), others
			}
		}
	}
	t.Fatalf("no %s in workout %s", planned, label)
	return "", nil
}

func TestNeverShowAnExercise(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, true)
	if got := ama.want(200, "GET", "/v1/me/exercises", nil); len(got.list("exercises")) != 0 {
		t.Errorf("a new account: %s", got.Raw)
	}
	hide := func(id string, yes bool) answer {
		return ama.want(200, "PATCH", "/v1/me/exercises/"+id, obj{"hidden": yes})
	}
	ama.save(uuid.NewString(), a.finished("A", done("goblet_squat", 10, 12, 12, 12)))
	a.later(48 * time.Hour)
	_, others := slotOf(t, ama.want(200, "GET", "/v1/training", nil), "A", "goblet_squat")

	got := hide("goblet_squat", true)
	if got.get("exercise", "hidden") != true || len(got.list("replaced")) != 1 || got.str("replaced", 0, "label") != "A" || got.str("replaced", 0, "use") != others[0] {
		t.Errorf("hiding: %s, want %s instead", got.Raw, others[0])
	}
	now := ama.want(200, "GET", "/v1/training", nil)
	use, left := slotOf(t, now, "A", "goblet_squat")
	if use != others[0] || slices.Contains(left, "goblet_squat") {
		t.Errorf("does %s, could do %v", use, left)
	}
	if again := hide("goblet_squat", true); len(again.list("replaced")) != 0 {
		t.Errorf("hiding it twice: %s", again.Raw)
	}
	ama.refused(422, "invalid", "PUT", "/v1/training/swaps/A/goblet_squat", obj{"use": "goblet_squat"}, "use")
	ama.refused(409, "exercise_hidden", "DELETE", "/v1/training/swaps/A/goblet_squat", nil)
	if list := ama.want(200, "GET", "/v1/workouts", nil); !strings.Contains(string(list.Raw), "goblet_squat") {
		t.Error("it is gone from the history")
	}

	// The one that took its place can go too, and so on.
	if got := hide(use, true); got.str("replaced", 0, "exercise_id") != use || got.str("replaced", 0, "use") == "goblet_squat" {
		t.Errorf("hiding the next one: %s", got.Raw)
	}
	hidden := []string{"goblet_squat", use}
	for _, kind := range []string{"usual", "another", "fresh"} {
		for _, list := range ids(ama.draft(with(answers("stay_fit", 30, "some"), "kind", kind))) {
			for _, id := range list {
				if slices.Contains(hidden, id) {
					t.Errorf("a %s draft has %s", kind, id)
				}
			}
		}
	}
	// Neither trips nor the standard workouts bring them back.
	trip := with(answers("stay_fit", 30, "new"), "bodyweight_only", true)
	ama.accept(trip, ama.draft(trip))
	hide("floor_press", true)
	hidden = append(hidden, "floor_press")
	clean := func(when string) {
		t.Helper()
		for _, list := range ids(ama.want(200, "GET", "/v1/training", nil)) {
			for _, id := range list {
				if slices.Contains(hidden, id) {
					t.Errorf("%s: %s is back", when, id)
				}
			}
		}
	}
	clean("on a trip")
	a.later(time.Hour)
	ama.want(204, "POST", "/v1/training/plan/usual", nil)
	clean("after the trip")
	own := answers("stay_fit", 30, "new")
	ama.accept(own, ama.draft(own))
	clean("in a new plan")
	ama.want(204, "DELETE", "/v1/training/plan", nil)
	clean("in the standard workouts")
	bad := accepted(ama.draft(own))
	bad[0]["exercises"] = append([]obj{{"exercise_id": "goblet_squat", "sets": 2}}, bad[0]["exercises"].([]obj)[1:]...)
	ama.refused(422, "invalid", "PUT", "/v1/training/plan", with(own, "workouts", bad), "workouts[0].exercises[0]")

	// Showing it again changes nothing by itself, but it can be chosen.
	before := ids(ama.want(200, "GET", "/v1/training", nil))
	hide("goblet_squat", false)
	after := ama.want(200, "GET", "/v1/training", nil)
	if !slices.EqualFunc(before, ids(after), slices.Equal) {
		t.Errorf("workouts %v, want %v", ids(after), before)
	}
	if _, list := slotOf(t, after, "A", "goblet_squat"); !slices.Contains(list, "goblet_squat") {
		t.Errorf("can't go back to it: %v", list)
	}
	ama.want(204, "DELETE", "/v1/training/swaps/A/goblet_squat", nil)

	// It is private.
	if got := kofi.want(200, "GET", "/v1/me/exercises", nil); len(got.list("exercises")) != 0 {
		t.Errorf("Kofi sees %s", got.Raw)
	}
	if use, _ := slotOf(t, kofi.want(200, "GET", "/v1/training", nil), "B", "ohp"); use != "ohp" {
		t.Errorf("Kofi does %s", use)
	}
	ama.want(404, "PATCH", "/v1/me/exercises/moonwalk", obj{"hidden": true})
	ama.want(400, "PATCH", "/v1/me/exercises/plank_deadbug", obj{})
}

// Someone can't hide so much that a workout has a hole in it, and what stays is still a good workout.
func TestHidingUntilNothingIsLeft(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	hidden := []string{}
	for range 40 {
		id, _ := slotOf(t, ama.want(200, "GET", "/v1/training", nil), "A", "goblet_squat")
		got := ama.call("PATCH", "/v1/me/exercises/"+id, obj{"hidden": true})
		if got.Status == 200 {
			hidden = append(hidden, id)
			continue
		}
		if got.Status != 409 || got.str("code") != "nothing_instead" || len(hidden) == 0 {
			t.Fatalf("after %v: %s", hidden, got.Raw)
		}
		if saved := ama.want(200, "GET", "/v1/me/exercises", nil); len(saved.list("exercises")) != len(hidden) {
			t.Errorf("saved %s, want %v", saved.Raw, hidden)
		}
		now := ids(ama.want(200, "GET", "/v1/training", nil))
		if now[0][0] != id || len(now[0]) != 4 {
			t.Errorf("workout %v", now[0])
		}
		return
	}
	t.Fatal("never ran out")
}

func TestNotesOnExercises(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, true)
	path := "/v1/me/exercises/goblet_squat"
	if got := ama.want(200, "PATCH", path, obj{"note": "  Heels on a plate  "}); got.str("exercise", "note") != "Heels on a plate" || got.get("exercise", "hidden") != false {
		t.Errorf("note: %s", got.Raw)
	}
	ama.want(200, "PATCH", path, obj{"hidden": true})
	if got := ama.want(200, "PATCH", path, obj{"note": strings.Repeat("ɛ", 200)}); got.get("exercise", "hidden") != true {
		t.Errorf("a new note showed it again: %s", got.Raw)
	}
	if got := ama.want(200, "PATCH", path, obj{"hidden": false}); len([]rune(got.str("exercise", "note"))) != 200 {
		t.Errorf("showing it lost the note: %s", got.Raw)
	}
	ama.refused(422, "invalid", "PATCH", path, obj{"note": strings.Repeat("a", 201)}, "note")
	for _, mode := range []string{"shared", "separate"} {
		if got := kofi.want(200, "GET", "/v1/training?mode="+mode, nil); strings.Contains(string(got.Raw), "ɛɛ") {
			t.Error("a note went to the partner")
		}
	}
	if got := kofi.want(200, "GET", "/v1/me/exercises", nil); len(got.list("exercises")) != 0 {
		t.Errorf("Kofi sees %s", got.Raw)
	}
	ama.want(200, "PATCH", path, obj{"note": ""})
	if got := ama.want(200, "GET", "/v1/me/exercises", nil); len(got.list("exercises")) != 0 {
		t.Errorf("left over: %s", got.Raw)
	}
}

func TestChangingWorkoutsByHand(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	ama.save(uuid.NewString(), a.finished("A", done("goblet_squat", 10, 12, 12, 12)))
	a.later(48 * time.Hour)
	kg := ama.target("goblet_squat").num("sets", 0, "weight_kg")
	in, now := answers("stay_fit", 30, "new"), ama.want(200, "GET", "/v1/training", nil)
	check := func(workouts []obj) answer {
		t.Helper()
		return ama.want(200, "POST", "/v1/training/plan/check", with(in, "workouts", workouts))
	}
	list := accepted(now)
	got := check(list)
	if len(got.list("problems")) != 0 || got.num("new_exercises") != 0 || got.num("most_sets") != 3 || got.get("longer_minutes") != nil || !slices.EqualFunc(ids(got), ids(now), slices.Equal) {
		t.Fatalf("the workouts they do now: %s", got.Raw)
	}

	// Everything on offer really can be added.
	first := list[0]["exercises"].([]obj)
	var add []string
	for _, id := range got.list("can_add", "A") {
		add = append(add, id.(string))
		if e, _ := training.ExerciseByID(id.(string)); e.Level > 0 || slices.Contains(ids(now)[0], e.ID) {
			t.Errorf("offers %s", e.ID)
		}
		list[0]["exercises"] = append(slices.Clone(first[:2]), obj{"exercise_id": id, "sets": 2})
		if one := check(list); len(one.list("problems")) != 0 {
			t.Errorf("adding %s: %v", id, one.get("problems"))
		}
	}
	if len(add) < 5 {
		t.Fatalf("only offers %v", add)
	}

	// Too many for 30 minutes, but not for longer.
	long := slices.Clone(first)
	for _, id := range add[:3] {
		long = append(long, obj{"exercise_id": id, "sets": 2})
	}
	list[0]["exercises"] = long
	got = check(list)
	if len(got.list("problems")) != 1 || got.get("problems", 0, "place") != nil || got.str("problems", 0, "label") != "A" || got.get("longer_minutes") == nil {
		t.Fatalf("too long: %s", got.Raw)
	}
	ama.refused(422, "invalid", "PUT", "/v1/training/plan", with(in, "workouts", list), "workouts[0].exercises")
	longer := with(in, "minutes", int(got.num("longer_minutes")))
	if one := ama.want(200, "POST", "/v1/training/plan/check", with(longer, "workouts", list)); len(one.list("problems")) != 0 {
		t.Errorf("with more time: %s", one.Raw)
	}

	// Too few, twice, and too many sets each say where.
	list[0]["exercises"] = []obj{first[0], {"exercise_id": first[0]["exercise_id"], "sets": 4}}
	got = check(list)
	if len(got.list("problems")) != 3 || got.get("longer_minutes") != nil || got.num("problems", 1, "place") != 1 {
		t.Errorf("a bad workout: %s", got.Raw)
	}
	list[0]["exercises"] = []obj{}
	check(list)
	list[0]["exercises"] = []obj{{"exercise_id": "moonwalk", "sets": 2}}
	ama.refused(422, "invalid", "POST", "/v1/training/plan/check", with(in, "workouts", list), "workouts[0].exercises[0]")
	if same := ama.want(200, "GET", "/v1/training", nil); string(same.Raw) != string(now.Raw) {
		t.Error("checking changed the workouts")
	}

	// Another order, one out and one in. A swap made before becomes part of the workouts.
	_, others := slotOf(t, now, "B", "rdl")
	ama.want(204, "PUT", "/v1/training/swaps/B/rdl", obj{"use": others[0]})
	list = accepted(ama.want(200, "GET", "/v1/training", nil))
	list[0]["exercises"] = []obj{first[2], first[0], {"exercise_id": add[0], "sets": 2}, {"exercise_id": first[1]["exercise_id"], "sets": 2}}
	ama.want(200, "PUT", "/v1/training/plan", with(in, "workouts", list))
	after := ama.want(200, "GET", "/v1/training", nil)
	want := []string{first[2]["exercise_id"].(string), "goblet_squat", add[0], first[1]["exercise_id"].(string)}
	if !slices.Equal(ids(after)[0], want) || ids(after)[1][0] != others[0] {
		t.Errorf("workouts %v, want %v", ids(after), want)
	}
	if after.num("workouts", 0, "exercises", 3, "sets") != 2 {
		t.Error("the sets weren't saved")
	}
	if got := ama.target("goblet_squat").num("sets", 0, "weight_kg"); got != kg {
		t.Errorf("%v kg, want %v", got, kg)
	}
}
