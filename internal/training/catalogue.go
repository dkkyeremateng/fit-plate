// Package training holds the workout rules: what to do next, with which weights, and how two people share equipment.
// It has no database or network code, so every rule can be tested on its own.
package training

import (
	_ "embed"
	"encoding/json"
	"slices"
	"strings"
)

// Exercise is one entry in the built-in list. IDs are stored with people's workouts, so never rename or remove one.
type Exercise struct {
	ID            string   `json:"id"`
	Name          string   `json:"name"`
	Movement      string   `json:"movement"`
	Level         int      `json:"level"`
	Equipment     []string `json:"equipment"`
	LeaveOutTags  []string `json:"leave_out_tags"`
	Unit          string   `json:"unit"`
	PerSide       string   `json:"per_side"`
	IsBodyweight  bool     `json:"is_bodyweight"`
	OneDumbbell   bool     `json:"one_dumbbell"`
	Sets          int      `json:"default_sets"`
	RepMin        int      `json:"rep_min"`
	RepMax        int      `json:"rep_max"`
	RestSec       int      `json:"rest_sec"`
	DefaultWeight float64  `json:"default_weight_kg"`
	KeepsOwnReps  bool     `json:"keeps_own_reps"`
	Gentle        bool     `json:"gentle"` // light: plans use it mainly when nothing harder fits
	Tip           string   `json:"tip"`
	Muscles       []Worked `json:"muscles"`
	fullSets      int      // how many sets count as all of them, when a plan says so
}

func (e Exercise) enough() int {
	if e.fullSets > 0 {
		return e.fullSets
	}
	return e.Sets
}

// Uses reports whether the exercise needs this piece of equipment.
func (e Exercise) Uses(item string) bool { return slices.Contains(e.Equipment, item) }

// Worked is a muscle an exercise works. One finished set counts as this many sets for it: 1 for a main muscle, 0.5 for a helper.
type Worked struct {
	Muscle string  `json:"id"`
	Sets   float64 `json:"sets"`
}

func (e Exercise) mainly(muscle string) bool { return slices.Contains(e.Muscles, Worked{muscle, 1}) }

// Muscle is a group of muscles, under a name people know.
type Muscle struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

// EquipmentItem is something a person can own.
type EquipmentItem struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	ShortName string `json:"short_name"`
	Phrase    string `json:"phrase"`
}

// Alternative is an exercise that can take the place of a planned one.
type Alternative struct {
	ExerciseID string `json:"exercise_id"`
	Reason     string `json:"reason"`
}

// WarmUpMove is one move of the warm-up.
type WarmUpMove struct {
	Move        string `json:"move"`
	Name        string `json:"name"`
	Seconds     int    `json:"seconds"`
	LeaveOutTag string `json:"leave_out_tag"`
	Tip         string `json:"tip"`
}

type catalogue struct {
	Equipment []EquipmentItem `json:"equipment"`
	Muscles   []Muscle        `json:"muscles"`
	Exercises []Exercise      `json:"exercises"`
	Workouts  []struct {
		Label     string   `json:"label"`
		Exercises []string `json:"exercises"`
	} `json:"workouts"`
	Alternatives map[string][]Alternative `json:"alternatives"`
	Harder       map[string][]string      `json:"harder"`
	WarmUp       []WarmUpMove             `json:"warm_up"`
	CoolDown     []Stretch                `json:"cool_down"`
}

//go:embed catalogue.json
var catalogueJSON []byte

var (
	built     = readCatalogue()
	exercises = func() map[string]Exercise {
		m := map[string]Exercise{}
		for _, e := range built.Exercises {
			m[e.ID] = e
		}
		return m
	}()
)

func readCatalogue() catalogue {
	var c catalogue
	if err := json.Unmarshal(catalogueJSON, &c); err != nil {
		panic("training: catalogue.json: " + err.Error()) // built into the program, so tests catch this
	}
	return c
}

// ExerciseByID finds an exercise in the built-in list.
func ExerciseByID(id string) (Exercise, bool) { e, ok := exercises[id]; return e, ok }

// Exercises lists every built-in exercise.
func Exercises() []Exercise { return built.Exercises }

// Muscles lists the muscle groups, in the order to show them.
func Muscles() []Muscle { return built.Muscles }

// EquipmentItems lists everything a person can say they own.
func EquipmentItems() []EquipmentItem { return built.Equipment }

// WarmUp lists the warm-up moves in order.
func WarmUp() []WarmUpMove { return built.WarmUp }

// Labels are the two alternating workouts.
var Labels = []string{"A", "B"}

// OtherLabel gives the workout that follows this one.
func OtherLabel(label string) string {
	if label == "A" {
		return "B"
	}
	return "A"
}

// Planned gives the exercises in one of the standard workouts.
func Planned(label string) []Exercise {
	var list []Exercise
	for _, w := range built.Workouts {
		if w.Label == label {
			for _, id := range w.Exercises {
				list = append(list, exercises[id])
			}
		}
	}
	return list
}

var (
	movementWords = map[string]string{"squat": "squat", "hinge": "deadlift", "lunge": "lunge", "push": "press", "pull": "row", "core": "core"}
	ownWords      = map[string]string{
		"glute_bridge": "bridge", "hip_bridge": "bridge", "kb_swing": "swing", "raised_push_up": "push-up", "push_up": "push-up", "lateral_raise": "shoulder raise",
		"close_push_up": "push-up", "feet_raised_push_up": "push-up", "pike_push_up": "pike push-up",
		"single_leg_bridge": "bridge", "superman_pull": "back pull", "pull_up": "pull-up", "dead_hang": "hang", "back_raise": "back raise", "band_pull_apart": "pull-apart",
		"wall_sit": "wall sit", "standing_hinge": "hinge", "single_leg_reach": "hinge", "bridge_march": "bridge", "side_leg_raise": "leg raise", "calf_raise": "calf raise",
		"wall_push_up": "push-up", "knee_push_up": "push-up", "archer_push_up": "push-up", "floor_dip": "dip", "elbow_press": "back press", "wall_slide": "wall slide", "y_raise": "back raise",
	}
)

// WorkoutName makes the name people see, such as "Squat and row". It leads with what the other workout doesn't have.
func WorkoutName(mine, other []Exercise) string {
	words := func(list []Exercise) []string {
		sorted := slices.Clone(list)
		slices.SortStableFunc(sorted, func(a, b Exercise) int { return order(a.Movement == "core") - order(b.Movement == "core") })
		var out []string
		for _, e := range sorted {
			word := ownWords[e.ID]
			if word == "" {
				word = movementWords[e.Movement]
			}
			if !slices.Contains(out, word) {
				out = append(out, word)
			}
		}
		return out
	}
	theirs := words(other)
	var own, both []string
	for _, w := range words(mine) {
		if slices.Contains(theirs, w) {
			both = append(both, w)
		} else {
			own = append(own, w)
		}
	}
	list := append(own, both...)
	if len(list) == 0 {
		return "Workout"
	}
	name := strings.Join(list[:min(2, len(list))], " and ")
	return strings.ToUpper(name[:1]) + name[1:]
}

func order(last bool) int {
	if last {
		return 1
	}
	return 0
}
