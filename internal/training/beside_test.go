package training

import (
	"slices"
	"testing"
)

// Whatever one person does with equipment, the person next to them who uses none gets something else for it, and never one move twice.
func TestInsteadWithoutEquipment(t *testing.T) {
	for _, leaveOut := range [][]string{{}, {"lunge"}, {"overhead", "floor"}, LeaveOuts} {
		for level := range 3 {
			own := MakePlan(PlanInputs{Goal: "stay_fit", Level: level, Minutes: 30, Days: 3, LeaveOut: leaveOut, BodyweightOnly: true}, nil, nil, 0)
			for _, e := range Exercises() {
				if len(e.Equipment) == 0 {
					continue
				}
				got := own.Instead(e, "A", nil, Gear{}, level, nil)
				if len(got.Equipment) > 0 || leftOut(got, leaveOut) || got.Level > level {
					t.Errorf("level %d without %v: %s next to %s", level, leaveOut, got.ID, e.ID)
				}
				if again := own.Instead(e, "A", nil, Gear{}, level, []string{got.ID}); again.ID == got.ID {
					t.Errorf("%s twice next to %s", got.ID, e.ID)
				}
			}
		}
	}
}

func TestInsteadWithEquipment(t *testing.T) {
	plan, home := StandardPlan(), Gear{Items: []string{"dumbbells", "chair"}}
	for lead, want := range map[string]string{"squat": "goblet_squat", "push_up": "floor_press", "plank_deadbug": "plank_deadbug"} {
		e, ok := ExerciseByID(lead)
		if !ok { // the plainest bodyweight move for the movement
			at := slices.IndexFunc(Exercises(), func(e Exercise) bool { return e.Movement == lead && len(e.Equipment) == 0 })
			e = Exercises()[at]
		}
		if got := plan.Instead(e, "A", nil, home, 0, nil); got.ID != want {
			t.Errorf("next to %s: %s, want %s", e.ID, got.ID, want)
		}
	}
	// Their own swap counts, and a move that is taken makes room for the one in their other workout.
	push, _ := ExerciseByID("push_up")
	if got := plan.Instead(push, "A", nil, home, 0, []string{"floor_press"}); got.ID != "ohp" {
		t.Errorf("with the press taken: %s", got.ID)
	}
	plan.Hidden = []string{"floor_press", "ohp"}
	if got := plan.Instead(push, "A", nil, home, 0, nil); got.ID != "push_up" {
		t.Errorf("with both hidden: %s", got.ID)
	}
}
