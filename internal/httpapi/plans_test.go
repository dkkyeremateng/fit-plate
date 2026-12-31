package httpapi

import (
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"fitplate/internal/training"
)

func answers(goal string, minutes int, experience string, leaveOut ...string) obj {
	if leaveOut == nil {
		leaveOut = []string{}
	}
	return obj{"goal": goal, "minutes": minutes, "workouts_a_week": 3, "experience": experience, "leave_out": leaveOut}
}

func with(o obj, key string, value any) obj {
	out := obj{key: value}
	for k, v := range o {
		if k != key {
			out[k] = v
		}
	}
	return out
}

func (p person) draft(in obj) answer {
	p.t.Helper()
	return p.want(200, "POST", "/v1/training/plan/drafts", in)
}

// accept uses a draft, as an app does.
func (p person) accept(in obj, draft answer) answer {
	p.t.Helper()
	return p.want(200, "PUT", "/v1/training/plan", with(in, "workouts", accepted(draft)))
}

func accepted(draft answer) []obj {
	var workouts []obj
	for _, w := range draft.list("workouts") {
		list := []obj{}
		for _, e := range w.(obj)["exercises"].([]any) {
			list = append(list, obj{"exercise_id": e.(obj)["exercise_id"], "sets": e.(obj)["sets"]})
		}
		workouts = append(workouts, obj{"label": w.(obj)["label"], "exercises": list})
	}
	return workouts
}

func ids(a answer) [][]string {
	var out [][]string
	for _, w := range a.list("workouts") {
		var list []string
		for _, e := range w.(obj)["exercises"].([]any) {
			list = append(list, e.(obj)["exercise_id"].(string))
		}
		out = append(out, list)
	}
	return out
}

func TestMakingAPlan(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	got := ama.want(200, "GET", "/v1/training/plan", nil)
	if got.str("source") != "standard" || got.get("offer") != nil || got.get("started_on") != nil || got.num("minutes") != 30 {
		t.Errorf("a new account: %s", got.Raw)
	}
	standard := ama.want(200, "GET", "/v1/training", nil)
	want := answers("get_stronger", 45, "some", "lunge")
	draft := ama.draft(want)
	if draft.num("turn") != 0 || draft.num("new_exercises") < 1 || len(draft.list("workouts")) != 2 {
		t.Errorf("draft: %s", draft.Raw)
	}
	if now := ama.want(200, "GET", "/v1/training", nil); string(now.Raw) != string(standard.Raw) {
		t.Error("a draft changed the workouts")
	}
	if again := ama.draft(want); string(again.Raw) != string(draft.Raw) {
		t.Error("the same request gave another draft")
	}
	seen := [][][]string{ids(draft)}
	for turn := 0.0; len(seen) < 4; {
		next := ama.draft(with(with(want, "kind", "another"), "turn", turn))
		if turn >= next.num("turn") || slices.EqualFunc(seen[len(seen)-1], ids(next), slices.Equal) {
			t.Fatalf("another draft is the same: %s", next.Raw)
		}
		turn, seen = next.num("turn"), append(seen, ids(next))
	}

	plan := ama.accept(want, draft)
	if plan.str("source") != "rules" || plan.str("goal") != "get_stronger" || plan.str("started_on") != "2026-03-02" || plan.get("offer") != nil {
		t.Errorf("plan: %s", plan.Raw)
	}
	now := ama.want(200, "GET", "/v1/training", nil)
	if !slices.EqualFunc(ids(now), ids(draft), slices.Equal) {
		t.Errorf("workouts %v, want %v", ids(now), ids(draft))
	}
	for i, w := range draft.list("workouts") {
		if now.str("workouts", i, "name") != w.(obj)["name"] || now.num("workouts", i, "minutes") != w.(obj)["minutes"] || now.num("workouts", i, "minutes") > 45 {
			t.Errorf("workout %d is %v, %v min", i, now.get("workouts", i, "name"), now.get("workouts", i, "minutes"))
		}
		for n, e := range w.(obj)["exercises"].([]any) {
			at := []any{"workouts", i, "exercises", n}
			for _, key := range []string{"sets", "rep_min", "rep_max", "rest_sec"} {
				if now.get(append(at, key)...) != e.(obj)[key] {
					t.Errorf("%v: %s is %v, want %v", e.(obj)["exercise_id"], key, now.get(append(at, key)...), e.(obj)[key])
				}
			}
			if sets := now.list(append(at, "targets", 0, "target", "sets")...); float64(len(sets)) != e.(obj)["sets"] {
				t.Errorf("%v: %d sets to do", e.(obj)["exercise_id"], len(sets))
			}
			for _, alt := range now.list(append(at, "alternatives")...) {
				found, _ := training.ExerciseByID(alt.(obj)["exercise_id"].(string))
				if slices.Contains(found.LeaveOutTags, "lunge") || alt.(obj)["sets"] != e.(obj)["sets"] {
					t.Errorf("offers %v instead of %v", alt.(obj)["exercise_id"], e.(obj)["exercise_id"])
				}
			}
		}
	}
	if len(now.list("warm_up")) != len(training.WarmUp())-1 {
		t.Errorf("warm-up: %v", now.get("warm_up"))
	}
	if me := ama.want(200, "GET", "/v1/me", nil); me.str("experience") != "some" {
		t.Error("the experience wasn't saved")
	}

	ama.want(204, "DELETE", "/v1/training/plan", nil)
	ama.want(204, "DELETE", "/v1/training/plan", nil)
	if back := ama.want(200, "GET", "/v1/training", nil); !slices.EqualFunc(ids(back), ids(standard), slices.Equal) {
		t.Errorf("standard workouts: %v", ids(back))
	}
	if got := ama.want(200, "GET", "/v1/training/plan", nil); got.str("source") != "standard" || got.str("goal") != "get_stronger" {
		t.Errorf("their answers are gone: %s", got.Raw)
	}
}

func TestPlansThatCantBeUsed(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	const drafts, plan = "/v1/training/plan/drafts", "/v1/training/plan"
	ama.refused(422, "invalid", "POST", drafts, obj{"goal": "bulk", "minutes": 20, "workouts_a_week": 7, "experience": "expert"}, "goal", "minutes", "workouts_a_week", "experience", "leave_out")
	ama.refused(422, "invalid", "POST", drafts, with(answers("stay_fit", 30, "new", "floor", "floor", "arms"), "kind", "best"), "leave_out[1]", "leave_out[2]", "kind")
	ama.refused(422, "invalid", "POST", drafts, with(answers("stay_fit", 30, "new"), "turn", -1), "turn")

	want := answers("stay_fit", 30, "new")
	good := accepted(ama.draft(want))
	ama.refused(422, "invalid", "PUT", plan, want, "workouts")
	ama.refused(422, "invalid", "PUT", plan, with(want, "workouts", []obj{good[0], good[0]}), "workouts[1].label")
	slot := func(id string, sets int) obj { return obj{"exercise_id": id, "sets": sets} }
	poor := []obj{good[0], {"label": "B", "exercises": []obj{slot("kb_squat", 2), slot("pike_push_up", 2), slot("nope", 2), slot("goblet_squat", 4), slot("goblet_squat", 2)}}}
	ama.refused(422, "invalid", "PUT", plan, with(want, "workouts", poor), "workouts[1].exercises[0]", "workouts[1].exercises[1]", "workouts[1].exercises[2]", "workouts[1].exercises[3]", "workouts[1].exercises[4]")
	ama.refused(422, "invalid", "PUT", plan, with(with(want, "minutes", 15), "workouts", good), "workouts[0].exercises")

	// The draft they were looking at no longer fits what they have.
	ama.want(200, "PUT", "/v1/me/equipment", obj{"items": []string{}})
	ama.refused(422, "invalid", "PUT", plan, with(want, "workouts", good), "workouts[0].exercises[0]")
	if got := ama.want(200, "GET", plan, nil); got.str("source") != "standard" {
		t.Errorf("something was saved: %s", got.Raw)
	}
}

func TestNoEquipment(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	ama.want(200, "PUT", "/v1/me/equipment", obj{"items": []string{}})
	want := answers("stay_fit", 30, "new", "lunge", "overhead", "floor") // the least anyone can have
	ama.accept(want, ama.draft(want))
	for _, id := range slices.Concat(ids(ama.draft(want))...) {
		e, known := training.ExerciseByID(id)
		if !known || !e.IsBodyweight || len(e.Equipment) > 0 || len(e.LeaveOutTags) > 0 {
			t.Errorf("%s doesn't suit them", id)
		}
	}
}

// Someone with equipment trains without it for a while, such as on a trip, and goes back to exactly what they had.
func TestBodyweightOnlyAndBack(t *testing.T) {
	trip := with(answers("lose_weight", 30, "some"), "bodyweight_only", true)
	for name, own := range map[string]obj{"standard workouts": nil, "own plan": answers("get_stronger", 45, "some", "lunge")} {
		t.Run(name, func(t *testing.T) {
			a := newApp(t)
			ama := a.add("Ama", "Africa/Accra")
			if own != nil {
				ama.accept(own, ama.draft(own))
				a.later(24 * time.Hour)
			}
			training0 := ama.want(200, "GET", "/v1/training", nil)
			lift := ids(training0)[0][0]
			reps := int(training0.num("workouts", 0, "exercises", 0, "rep_min")) + 1 // part of the way up its range
			for range 2 {
				ama.save(uuid.NewString(), a.finished("A", done(lift, 10, reps, reps, reps, reps)))
				a.later(48 * time.Hour)
			}
			first := ids(ama.want(200, "GET", "/v1/training", nil))
			swapped := first[1][0]
			use := ""
			for _, w := range ama.want(200, "GET", "/v1/training", nil).list("workouts") {
				for _, e := range w.(obj)["exercises"].([]any) {
					if e.(obj)["exercise_id"] == swapped {
						use = e.(obj)["alternatives"].([]any)[0].(obj)["exercise_id"].(string)
					}
				}
			}
			ama.want(204, "PUT", "/v1/training/swaps/B/"+swapped, obj{"use": use})
			ama.refused(409, "nothing_to_undo", "POST", "/v1/training/plan/usual", nil)
			before, plan, gear := ama.want(200, "GET", "/v1/training", nil), ama.want(200, "GET", "/v1/training/plan", nil), ama.want(200, "GET", "/v1/me/equipment", nil)
			target := ama.target(lift)

			ama.accept(trip, ama.draft(trip))
			away := ama.want(200, "GET", "/v1/training/plan", nil)
			if away.get("bodyweight_only") != true || away.get("offer") != nil {
				t.Errorf("on the trip: %s", away.Raw)
			}
			now := ama.want(200, "GET", "/v1/training", nil)
			for _, w := range now.list("workouts") {
				for _, e := range w.(obj)["exercises"].([]any) {
					list := []string{e.(obj)["exercise_id"].(string)}
					for _, x := range e.(obj)["alternatives"].([]any) {
						list = append(list, x.(obj)["exercise_id"].(string))
					}
					for _, id := range list {
						if e, _ := training.ExerciseByID(id); len(e.Equipment) > 0 {
							t.Errorf("%s needs %v", id, e.Equipment)
						}
					}
				}
			}
			if got := ama.want(200, "GET", "/v1/me/equipment", nil); string(got.Raw) != string(gear.Raw) {
				t.Errorf("equipment changed: %s", got.Raw)
			}
			ama.refused(422, "invalid", "PUT", "/v1/training/plan", with(trip, "workouts", []obj{
				{"label": "A", "exercises": []obj{{"exercise_id": "goblet_squat", "sets": 3}, {"exercise_id": "pushup", "sets": 3}, {"exercise_id": "plank", "sets": 3}}},
				{"label": "B", "exercises": accepted(ama.draft(trip))[1]["exercises"]}}), "workouts[0].exercises[0]")

			// A second set of workouts on the trip doesn't lose the way back.
			a.later(48 * time.Hour)
			next := with(with(trip, "kind", "another"), "turn", 0)
			ama.accept(trip, ama.draft(next))
			a.later(48 * time.Hour)
			// Made with the equipment again, a plan follows the usual workouts: only what they didn't do there is new.
			home := ama.draft(answers("get_stronger", 45, "some"))
			for _, w := range home.list("workouts") {
				for _, e := range w.(obj)["exercises"].([]any) {
					if e.(obj)["exercise_id"] == lift && e.(obj)["is_new"] == true {
						t.Errorf("%s is called new", lift)
					}
				}
			}

			ama.want(204, "POST", "/v1/training/plan/usual", nil)
			after := ama.want(200, "GET", "/v1/training", nil)
			if !slices.EqualFunc(ids(after), ids(before), slices.Equal) {
				t.Errorf("workouts %v, want %v", ids(after), ids(before))
			}
			if got := ama.target(lift); string(got.Raw) != string(target.Raw) {
				t.Errorf("target\n%s, want\n%s", got.Raw, target.Raw)
			}
			got := ama.want(200, "GET", "/v1/training/plan", nil)
			if got.get("bodyweight_only") != false || got.get("offer") != nil || got.str("source") != plan.str("source") || got.str("goal") != plan.str("goal") || got.num("minutes") != plan.num("minutes") {
				t.Errorf("plan: %s", got.Raw)
			}
			// The swap is a swap again, so it can be taken back.
			ama.want(204, "DELETE", "/v1/training/swaps/B/"+swapped, nil)
			if got := ids(ama.want(200, "GET", "/v1/training", nil)); !slices.EqualFunc(got, first, slices.Equal) {
				t.Errorf("without the swap: %v, want %v", got, first)
			}
			ama.refused(409, "nothing_to_undo", "POST", "/v1/training/plan/usual", nil)

			// An experience they change on their account during a trip is theirs to keep.
			ama.accept(trip, ama.draft(trip))
			ama.want(200, "PATCH", "/v1/me", obj{"experience": "regular"})
			ama.want(204, "POST", "/v1/training/plan/usual", nil)
			if got := ama.want(200, "GET", "/v1/me", nil).str("experience"); got != "regular" {
				t.Errorf("experience %q", got)
			}
		})
	}
}

// Weights reached before a trip carry over to a new plan made after it.
func TestWeightsOutliveATrip(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	ama.save(uuid.NewString(), a.finished("A", done("goblet_squat", 10, 12, 12, 12)))
	a.later(48 * time.Hour)
	trip, home := with(answers("lose_weight", 30, "new"), "bodyweight_only", true), answers("stay_fit", 30, "new")
	ama.accept(trip, ama.draft(trip))
	a.later(48 * time.Hour)
	ama.want(200, "PUT", "/v1/me/equipment", obj{"items": []string{"dumbbells", "chair", "band"}})
	if got := ama.want(200, "GET", "/v1/training/plan", nil); got.get("offer") != nil {
		t.Errorf("offered equipment on a trip: %s", got.Raw)
	}
	ama.accept(home, ama.draft(home))
	if kg := ama.target("goblet_squat").num("sets", 0, "weight_kg"); kg != 10.5 {
		t.Errorf("%v kg, want 10.5", kg)
	}
}

func TestEquipmentChangesOfferNewWorkouts(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	have := func(items ...string) { ama.want(200, "PUT", "/v1/me/equipment", obj{"items": items}) }
	offer := func() answer {
		t.Helper()
		got := ama.want(200, "GET", "/v1/training/plan", nil)
		if got.get("offer") == nil {
			return answer{t: t, Raw: got.Raw, Body: obj{"kind": ""}}
		}
		return answer{t: t, Raw: got.Raw, Body: got.get("offer")}
	}
	ama.refused(409, "nothing_to_answer", "POST", "/v1/training/plan/keep", obj{"offer": "equipment_added"})
	have("dumbbells", "chair", "band")
	if got := offer(); got.str("kind") != "equipment_added" || len(got.list("equipment")) != 1 || got.str("equipment", 0) != "band" {
		t.Fatalf("offer: %s", got.Raw)
	}
	ama.refused(409, "nothing_to_answer", "POST", "/v1/training/plan/keep", obj{"offer": "six_weeks"})
	ama.want(204, "POST", "/v1/training/plan/keep", obj{"offer": "equipment_added"})
	if got := offer(); got.str("kind") != "" {
		t.Errorf("asked again: %s", got.Raw)
	}

	have("dumbbells", "chair", "band", "kettlebell")
	want := answers("stay_fit", 30, "new")
	draft := ama.draft(want)
	if !strings.Contains(string(draft.Raw), `"kb_`) {
		t.Errorf("the kettlebell isn't used: %v", ids(draft))
	}
	ama.accept(want, draft)
	if got := offer(); got.str("kind") != "" {
		t.Errorf("after a new plan: %s", got.Raw)
	}

	have("chair", "band")
	got := offer()
	if got.str("kind") != "equipment_removed" || !slices.Contains(got.list("equipment"), any("kettlebell")) || len(got.list("exercises")) < 2 {
		t.Fatalf("offer: %s", got.Raw)
	}
	ama.refused(422, "invalid", "POST", "/v1/training/plan/keep", obj{"offer": "equipment_removed"}, "offer")
	draft = ama.draft(want)
	ama.accept(want, draft)
	if got := offer(); got.str("kind") != "" {
		t.Errorf("after a new plan: %s", got.Raw)
	}
	for _, w := range ama.want(200, "GET", "/v1/training", nil).list("workouts") {
		for _, e := range w.(obj)["exercises"].([]any) {
			if len(e.(obj)["missing_equipment"].([]any)) > 0 {
				t.Errorf("%v can't be done", e.(obj)["exercise_id"])
			}
		}
	}
}

func TestWeightsAndHistoryOutliveAPlan(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	first := uuid.NewString()
	ama.save(first, a.finished("A", done("goblet_squat", 10, 12, 12, 12)))
	if kg := ama.target("goblet_squat").num("sets", 0, "weight_kg"); kg != 10.5 {
		t.Fatalf("%v kg", kg)
	}
	oldName := ama.want(200, "GET", "/v1/training", nil).str("workouts", 0, "name")
	ama.want(204, "PUT", "/v1/training/swaps/B/ohp", obj{"use": "lateral_raise"})
	history, bests := ama.want(200, "GET", "/v1/workouts", nil), ama.want(200, "GET", "/v1/bests", nil)

	a.later(48 * time.Hour)
	started := a.finished("A", done("rdl", 10, 10, 10, 10)) // under way on a phone without a connection
	a.later(time.Hour)
	want := answers("lose_weight", 60, "new")
	draft := ama.draft(want)
	ama.accept(want, draft)
	target := ama.target("goblet_squat")
	if target.num("sets", 0, "weight_kg") != 10.5 || target.num("sets", 0, "reps") != 12 || target.str("last_time", "workout_id") != first {
		t.Errorf("target: %v", target.Body)
	}
	if got := ama.want(200, "GET", "/v1/workouts", nil); string(got.Raw) != string(history.Raw) {
		t.Error("history changed")
	}
	if got := ama.want(200, "GET", "/v1/bests", nil); string(got.Raw) != string(bests.Raw) {
		t.Error("bests changed")
	}
	if now := ama.want(200, "GET", "/v1/training", nil); !slices.EqualFunc(ids(now), ids(draft), slices.Equal) {
		t.Errorf("an old swap is still there: %v", ids(now))
	}

	// A workout started before the new plan keeps the name it had.
	if got := ama.save(uuid.NewString(), started); got.str("workout", "name") != oldName {
		t.Errorf("name %q, want %q", got.str("workout", "name"), oldName)
	}
	// New workouts follow the plan: its reps, its sets and its name.
	a.later(48 * time.Hour)
	sets := len(ama.target("goblet_squat").list("sets"))
	got := ama.save(uuid.NewString(), a.finished("A", done("goblet_squat", 10.5, slices.Repeat([]int{15}, sets)...)))
	if got.num("next_targets", 0, "sets", 0, "weight_kg") != 11 || got.num("next_targets", 0, "target_reps") != 12 || got.str("workout", "name") != draft.str("workouts", 0, "name") {
		t.Errorf("after training with the plan: %s", got.Raw)
	}
	// Choices go by the plan too.
	if got := ama.want(200, "POST", "/v1/training/targets/goblet_squat/undo", nil); len(got.list("sets")) != sets || got.num("sets", 0, "weight_kg") != 10.5 {
		t.Errorf("undo: %s", got.Raw)
	}
	if got := ama.want(200, "PUT", "/v1/training/targets/goblet_squat", obj{"weight_kg": 9}); got.num("sets", 0, "reps") != 12 || len(got.list("sets")) != sets {
		t.Errorf("own target: %s", got.Raw)
	}
}

func TestNewWorkoutsAfterSixWeeks(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	reps := 6
	for n := range 15 {
		a.at(time.Date(2026, 3, 2, 18, 0, 0, 0, time.UTC).AddDate(0, 0, n*3).Format(time.RFC3339))
		if n%2 == 0 {
			reps++
			ama.save(uuid.NewString(), a.finished("A", done("goblet_squat", 10, reps), done("floor_press", 10, reps), done("single_arm_row", 10, reps), done("plank_deadbug", 0, reps+20)))
		} else {
			ama.save(uuid.NewString(), a.finished("B", done("rdl", 10, reps), done("ohp", 10, reps), done("reverse_lunge", 10, reps), done("deadbug_birddog", 0, reps)))
		}
	}
	got := ama.want(200, "GET", "/v1/training/plan", nil)
	if got.str("offer", "kind") != "six_weeks" || got.num("offer", "weeks") != 6 || got.num("offer", "workouts") != 15 || got.str("offer", "next_experience") != "some" || got.get("offer", "harder_exercises") != true {
		t.Fatalf("offer: %s", got.Raw)
	}
	fresh := ama.draft(with(answers("stay_fit", 45, "some"), "kind", "fresh"))
	if slices.EqualFunc(ids(fresh), ids(ama.want(200, "GET", "/v1/training", nil)), slices.Equal) || fresh.num("new_exercises") < 1 {
		t.Errorf("not fresh: %v", ids(fresh))
	}
	ama.want(204, "POST", "/v1/training/plan/keep", obj{"offer": "six_weeks"})
	if got := ama.want(200, "GET", "/v1/training/plan", nil); got.get("offer") != nil || got.str("source") != "standard" || got.get("started_on") != nil {
		t.Errorf("after keeping: %s", got.Raw)
	}
}

func TestAPlanEach(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, true)
	hard, easy := answers("get_stronger", 45, "regular"), answers("lose_weight", 30, "new", "lunge")
	ama.accept(hard, ama.draft(hard))
	kofi.accept(easy, kofi.draft(easy))
	mine, theirs := ama.want(200, "GET", "/v1/training", nil), kofi.want(200, "GET", "/v1/training", nil)
	if slices.EqualFunc(ids(mine), ids(theirs), slices.Equal) {
		t.Error("both have the same workouts")
	}
	// Together they do the workouts of whoever starts. Each keeps the reps for their own goal, and their weights with them.
	both := ama.want(200, "GET", "/v1/training?mode=shared", nil)
	if !slices.EqualFunc(ids(both), ids(mine), slices.Equal) || len(both.list("warm_up")) != len(training.WarmUp())-1 {
		t.Errorf("together: %v", ids(both))
	}
	tooHard, weighted := 0, 0
	for i := range 2 {
		for n := range both.list("workouts", i, "exercises") {
			at := []any{"workouts", i, "exercises", n}
			e, _ := training.ExerciseByID(both.str(append(at, "exercise_id")...))
			if want := e.Level > 0; want != (len(both.list(append(at, "too_hard_for")...)) == 1) {
				t.Errorf("%s: too hard for %v", e.ID, both.get(append(at, "too_hard_for")...))
			} else if want {
				tooHard++
				for _, alt := range both.list(append(at, "alternatives")...) {
					if x, _ := training.ExerciseByID(alt.(obj)["exercise_id"].(string)); x.Level > 0 {
						t.Errorf("offers %s, which is as hard", x.ID)
					}
				}
			}
			if !e.IsBodyweight && !e.KeepsOwnReps {
				weighted++
				if my, their := both.num(append(at, "targets", 0, "target", "target_reps")...), both.num(append(at, "targets", 1, "target", "target_reps")...); my != 6 || their != 12 {
					t.Errorf("%s: %v and %v reps", e.ID, my, their)
				}
			}
			if x, y := both.list(append(at, "targets", 0, "target", "sets")...), both.list(append(at, "targets", 1, "target", "sets")...); len(x) != len(y) {
				t.Errorf("%s: %d and %d sets", e.ID, len(x), len(y))
			}
		}
	}
	if tooHard == 0 || weighted == 0 {
		t.Errorf("%d too hard, %d with weights", tooHard, weighted)
	}
	if got := theirs; len(got.list("workouts", 0, "exercises", 0, "too_hard_for")) != 0 {
		t.Error("too hard for themselves")
	}
}

// One of two people trains with body weight only. Each does their own version, whoever holds the phone.
func TestOneOfTwoWithoutEquipment(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, true)
	trip := with(answers("stay_fit", 30, "new"), "bodyweight_only", true)
	kofi.accept(trip, kofi.draft(trip))
	kofi.want(200, "PUT", "/v1/partner/sharing", obj{"workouts": true, "weight": false, "log_for_me": true, "meals": false})

	// look checks every place of both workouts, and gives what the partner does in the first one.
	look := func(me person, theyHaveKit bool) string {
		got := me.want(200, "GET", "/v1/training?mode=separate", nil)
		if got.get("people", 0, "bodyweight_only") != theyHaveKit || got.get("people", 1, "bodyweight_only") == theyHaveKit {
			t.Errorf("people: %v", got.list("people"))
		}
		others := 0
		check := func(lead string, targets []any) string {
			if targets[0].(obj)["instead"] != nil {
				t.Errorf("%s: something else for the person with the phone", lead)
			}
			does := lead
			if own, ok := targets[1].(obj)["instead"].(obj); ok {
				others++
				does = own["exercise_id"].(string)
				e, _ := training.ExerciseByID(does)
				for _, set := range own["target"].(obj)["sets"].([]any) {
					if (set.(obj)["weight_kg"] == nil) != e.IsBodyweight {
						t.Errorf("%s: %v", does, set)
					}
				}
				if mine, theirs := targets[0].(obj)["target"].(obj)["sets"].([]any), own["target"].(obj)["sets"].([]any); len(mine) != len(theirs) {
					t.Errorf("%s: %d and %d sets", does, len(mine), len(theirs))
				}
			}
			if e, _ := training.ExerciseByID(does); !theyHaveKit && len(e.Equipment) > 0 {
				t.Errorf("%s with body weight only, next to %s", does, lead)
			}
			return does
		}
		for i := range got.list("workouts") {
			seen := map[string]bool{}
			for n := range got.list("workouts", i, "exercises") {
				at := []any{"workouts", i, "exercises", n}
				does := check(got.str(append(at, "exercise_id")...), got.list(append(at, "targets")...))
				if seen[does] {
					t.Errorf("%s twice", does)
				}
				seen[does] = true
				for _, alt := range got.list(append(at, "alternatives")...) {
					check(alt.(obj)["exercise_id"].(string), alt.(obj)["targets"].([]any))
				}
			}
		}
		if others == 0 {
			t.Error("the same for both")
		}
		return got.str("workouts", 0, "exercises", 0, "targets", 1, "instead", "exercise_id")
	}
	squat := look(ama, false)
	if got := look(kofi, true); got != "goblet_squat" {
		t.Errorf("next to Kofi, Ama does %s", got)
	}
	// Sharing one pair needs both to lift it, so nothing changes there. It only says that the two differ.
	if got := ama.want(200, "GET", "/v1/training?mode=shared", nil); got.get("people", 1, "bodyweight_only") != true || got.get("workouts", 0, "exercises", 0, "targets", 1, "instead") != nil {
		t.Errorf("shared: %v", got.list("people"))
	}
	// Both halves are saved as they were done, and each counts for the next time.
	a.later(time.Hour) // a partner's sets count from when they allowed it
	w := a.finished("A", done("goblet_squat", 10, 10, 10, 10))
	w["mode"], w["partner"] = "separate", obj{"user_id": kofi.id, "exercises": []obj{done(squat, 0, 15, 15, 15)}}
	ama.save(uuid.NewString(), w)
	if got := kofi.want(200, "GET", "/v1/workouts?limit=1", nil); got.str("workouts", 0, "exercises", 0, "exercise_id") != squat {
		t.Errorf("Kofi's half: %s", got.Raw)
	}
	next := ama.want(200, "GET", "/v1/training?mode=separate", nil)
	if last := next.list("workouts", 0, "exercises", 0, "targets", 1, "instead", "target", "last_time", "sets"); len(last) != 3 {
		t.Errorf("Kofi's last time: %v", last)
	}
	// With body weight only for both, they do the same again.
	ama.accept(trip, ama.draft(trip))
	both := ama.want(200, "GET", "/v1/training?mode=separate", nil)
	for n := range both.list("workouts", 0, "exercises") {
		if both.get("workouts", 0, "exercises", n, "targets", 1, "instead") != nil {
			t.Error("something else, when neither has equipment")
		}
	}
}
