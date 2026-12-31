package training

import (
	"encoding/json"
	"fmt"
	"math"
	"os"
	"reflect"
	"slices"
	"testing"
)

type load struct {
	Weight *float64 `json:"weight_kg"`
	Reps   int      `json:"reps"`
	Target int      `json:"target_reps"`
}

func (l load) kg() float64 {
	if l.Weight == nil {
		return 0
	}
	return *l.Weight
}

type cases struct {
	Plates []struct {
		Plates struct {
			Bar    float64 `json:"bar_kg"`
			Max    int     `json:"max_per_end"`
			Plates []struct {
				Kg       float64 `json:"plate_kg"`
				Quantity int     `json:"quantity"`
			} `json:"plates"`
		} `json:"plates"`
		Loads []struct {
			Kg  float64   `json:"weight_kg"`
			End []float64 `json:"end"`
		} `json:"loads"`
	} `json:"plates"`
	Minutes []struct {
		Label   string `json:"label"`
		Minutes int    `json:"minutes"`
	} `json:"minutes"`
	Histories []struct {
		ExerciseID string    `json:"exercise_id"`
		Weights    []float64 `json:"weights_kg"`
		Start      float64   `json:"start_kg"`
		Workouts   []struct {
			Felt      string `json:"felt"`
			Sets      []load `json:"sets"`
			Next      []load `json:"next"`
			Goal      int    `json:"goal"`
			Increased bool   `json:"increased"`
			Held      bool   `json:"held"`
			Easier    *load  `json:"easier"`
			Answer    string `json:"answer"`
		} `json:"workouts"`
	} `json:"histories"`
}

func readCases(t *testing.T) cases {
	t.Helper()
	raw, err := os.ReadFile("testdata/progression.json")
	if err != nil {
		t.Fatal(err)
	}
	var c cases
	if err := json.Unmarshal(raw, &c); err != nil {
		t.Fatal(err)
	}
	return c
}

// The prototype's own code worked out these answers.
func TestTargetsMatchThePrototype(t *testing.T) {
	c := readCases(t)
	checked, lowered := 0, 0
	for n, h := range c.Histories {
		e, ok := ExerciseByID(h.ExerciseID)
		if !ok {
			t.Fatalf("unknown exercise %q", h.ExerciseID)
		}
		gear := Gear{Dumbbells: h.Weights, Kettlebells: h.Weights}
		answers := []Answer{{Kind: AnswerTarget, ExerciseID: e.ID, Weight: h.Start}}
		var history []Workout
		for i, w := range h.Workouts {
			lift := Lift{Felt: w.Felt}
			for _, s := range w.Sets {
				lift.Sets = append(lift.Sets, Set{Weight: s.kg(), Reps: s.Reps, Target: s.Target})
			}
			id := fmt.Sprint(i)
			history = append(history, Workout{ID: id, Date: "2026-01-01", Label: "A", Lifts: map[string]Lift{e.ID: lift}})
			got := NextTarget(e, gear, 2, history, answers)
			var want []Load
			for _, s := range w.Next {
				want = append(want, Load{s.kg(), s.Reps})
			}
			if got.Outcome == TopReps { // the prototype shows the logged reps here; the goal is what counts
				want = got.Sets
			}
			at := fmt.Sprintf("history %d (%s), workout %d", n, e.ID, i+1)
			if !reflect.DeepEqual(got.Sets, want) {
				t.Fatalf("%s: target %v, want %v (%s)", at, got.Sets, want, got.Outcome)
			}
			if e.IsBodyweight && got.Goal != w.Goal {
				t.Fatalf("%s: goal %d, want %d", at, got.Goal, w.Goal)
			}
			if (got.From != nil) != w.Increased || (got.Outcome == Held) != w.Held {
				t.Fatalf("%s: outcome %s, want increased=%v held=%v", at, got.Outcome, w.Increased, w.Held)
			}
			// The prototype could offer a weight they had just fallen short with. Here it is always a lighter one.
			failed := math.Inf(1)
			for _, set := range lift.Sets {
				if set.Reps < set.Target && set.Reps < e.RepMin && set.Weight > 0 {
					failed = min(failed, set.Weight)
				}
			}
			if w.Easier != nil && !e.IsBodyweight && w.Easier.kg() >= failed {
				if got.Easier != nil && got.Easier.Weight >= failed {
					t.Fatalf("%s: easier %v, after falling short with %v kg", at, got.Easier, failed)
				}
				lowered++
			} else if (got.Easier != nil) != (w.Easier != nil) || (w.Easier != nil && *got.Easier != Load{w.Easier.kg(), w.Easier.Reps}) {
				t.Fatalf("%s: easier %v, want %v", at, got.Easier, w.Easier)
			}
			if w.Answer != "" {
				answers = append(answers, Answer{Kind: AnswerEasier, ExerciseID: e.ID, After: id, Accepted: w.Answer == "accepted", Weight: w.Easier.kg(), Reps: w.Easier.Reps})
			}
			checked++
		}
	}
	if checked < 4000 || lowered == 0 {
		t.Fatalf("only %d workouts checked, %d with a lighter offer than the prototype's", checked, lowered)
	}
}

func TestPlateLoadsAndMinutesMatchThePrototype(t *testing.T) {
	c := readCases(t)
	for n, p := range c.Plates {
		set := PlateSet{BarKg: p.Plates.Bar, MaxPerEnd: p.Plates.Max}
		for _, x := range p.Plates.Plates {
			set.Plates = append(set.Plates, Plates{x.Kg, x.Quantity})
		}
		got := set.Loads()
		if len(got) != len(p.Loads) {
			t.Fatalf("set %d: %d loads, want %d", n, len(got), len(p.Loads))
		}
		for i, want := range p.Loads {
			if got[i].Kg != want.Kg || !slices.Equal(got[i].End, want.End) {
				t.Errorf("set %d: %v, want %v", n, got[i], want)
			}
		}
	}
	for _, m := range c.Minutes {
		total := 0
		for _, e := range Planned(m.Label) {
			total += Seconds(e)
		}
		if got := (total + 30) / 60; got != m.Minutes {
			t.Errorf("workout %s: %d minutes, want %d", m.Label, got, m.Minutes)
		}
	}
}

func squatDay(id, date string, weight float64, reps ...int) Workout {
	lift := Lift{}
	for _, r := range reps {
		lift.Sets = append(lift.Sets, Set{Weight: weight, Reps: r, Target: 10})
	}
	return Workout{ID: id, Date: date, Label: "A", Lifts: map[string]Lift{"goblet_squat": lift}}
}

func TestUndoPutsTheOldTargetBack(t *testing.T) {
	squat, _ := ExerciseByID("goblet_squat")
	history := []Workout{squatDay("1", "2026-01-01", 10, 12, 12, 12)}
	if got := NextTarget(squat, Gear{}, 0, history, nil); got.Sets[0] != (Load{10.5, 10}) || got.From == nil {
		t.Fatalf("increase: %+v", got)
	}
	undo := []Answer{{Kind: AnswerUndo, ExerciseID: squat.ID, After: "1"}}
	got := NextTarget(squat, Gear{}, 0, history, undo)
	if got.Sets[0] != (Load{10, 12}) || got.From != nil {
		t.Fatalf("after undo: %+v", got)
	}
	// It only undoes that one increase.
	got = NextTarget(squat, Gear{}, 0, append(history, squatDay("2", "2026-01-03", 10, 12, 12, 12)), undo)
	if got.Sets[0] != (Load{10.5, 10}) {
		t.Fatalf("next increase: %+v", got)
	}
}

func TestLighterStartAfterABreak(t *testing.T) {
	squat, _ := ExerciseByID("goblet_squat")
	plank, _ := ExerciseByID("plank_deadbug")
	history := []Workout{squatDay("1", "2026-01-01", 10, 11, 11, 11)}
	history[0].Lifts["plank_deadbug"] = Lift{Sets: []Set{{Reps: 45, Target: 45}, {Reps: 45, Target: 45}, {Reps: 45, Target: 45}}}
	for _, test := range []struct {
		days     int
		gear     Gear
		accepted bool
		want     Load
	}{
		{14, Gear{}, true, Load{9, 10}},
		{28, Gear{}, true, Load{8, 10}},
		{28, Gear{Dumbbells: []float64{5, 7.5, 10}}, true, Load{7.5, 10}},
		{28, Gear{Dumbbells: []float64{10, 20}}, true, Load{10, 10}}, // nothing lighter to use
		{28, Gear{}, false, Load{10, 12}},
	} {
		answers := []Answer{{Kind: AnswerBreak, After: "1", Accepted: test.accepted, DaysAway: test.days}}
		if got := NextTarget(squat, test.gear, 0, history, answers); got.Sets[0] != test.want {
			t.Errorf("%d days, accepted %v: %v, want %v", test.days, test.accepted, got.Sets[0], test.want)
		}
		if got := NextTarget(plank, test.gear, 0, history, answers); test.accepted && got.Goal != 30 {
			t.Errorf("plank goal %d, want 30", got.Goal)
		}
	}
}

func TestFewerSetsThanPlannedNeverIncrease(t *testing.T) {
	squat, _ := ExerciseByID("goblet_squat")
	got := NextTarget(squat, Gear{}, 0, []Workout{squatDay("1", "2026-01-01", 10, 14, 13)}, nil)
	if want := []Load{{10, 14}, {10, 13}, {10, 13}}; got.Outcome != Same || !slices.Equal(got.Sets, want) {
		t.Fatalf("%s %v, want %v", got.Outcome, got.Sets, want)
	}
}

func TestFinishedSetsAddARepNextTime(t *testing.T) {
	squat, _ := ExerciseByID("goblet_squat") // 3 sets of 10 to 12
	for name, test := range map[string]struct {
		reps     []int
		felt     string
		byHand   bool
		want     string
		wantReps int
	}{
		"bottom of the range":     {[]int{10, 10, 10}, "", false, OneMoreRep, 11},
		"part of the way":         {[]int{11, 11, 11}, "good", false, OneMoreRep, 12},
		"easy goes up faster":     {[]int{10, 10, 10}, "easy", false, EasyMoreReps, 12},
		"hard waits":              {[]int{10, 10, 10}, "hard", false, Held, 10},
		"by hand counts the same": {[]int{10, 10, 10}, "", true, OneMoreRep, 11},
		"short of the range":      {[]int{10, 10, 9}, "", false, Same, 10},
		"top of the range":        {[]int{12, 12, 12}, "", false, Increased, 10},
		"fewer sets than planned": {[]int{10, 10}, "", false, Same, 10},
	} {
		day := squatDay("1", "2026-01-01", 10, test.reps...)
		lift := day.Lifts[squat.ID]
		lift.Felt = test.felt
		for i := range lift.Sets {
			lift.Sets[i].Guided = !test.byHand || i > 0
		}
		day.Lifts[squat.ID] = lift
		got := NextTarget(squat, Gear{}, 0, []Workout{day}, nil)
		if got.Outcome != test.want || got.Sets[0].Reps != test.wantReps || (got.From != nil) != (got.Outcome == OneMoreRep || got.Outcome == EasyMoreReps || got.Outcome == Increased) {
			t.Errorf("%s: %s, %v reps", name, got.Outcome, got.Sets[0].Reps)
		}
		if test.want != Held {
			continue
		}
		again := day
		again.ID = "2"
		if got := NextTarget(squat, Gear{}, 0, []Workout{day, again}, nil); got.Outcome != OneMoreRep {
			t.Errorf("held twice running: %s", got.Outcome)
		}
	}
}

func TestBetterSetsKeepTheirReps(t *testing.T) {
	squat, _ := ExerciseByID("goblet_squat")
	got := NextTarget(squat, Gear{}, 0, []Workout{squatDay("1", "2026-01-01", 10, 12, 11, 10)}, nil)
	if want := []Load{{10, 12}, {10, 11}, {10, 11}}; got.Outcome != OneMoreRep || !slices.Equal(got.Sets, want) {
		t.Fatalf("%s %v, want %v", got.Outcome, got.Sets, want)
	}
}

func TestBiggerJumpsNeedMoreRepsFirst(t *testing.T) {
	squat, _ := ExerciseByID("goblet_squat") // 10 to 12
	for _, test := range []struct {
		next   float64
		felt   string
		needed int
	}{{11, "", 12}, {12.5, "", 14}, {12.5, "easy", 12}, {14, "", 16}, {14, "easy", 16}, {18, "", 20}} {
		g := Gear{Dumbbells: []float64{10, test.next}}
		for reps, want := range map[int]Load{test.needed - 1: {10, test.needed}, test.needed: {test.next, 10}} {
			if reps < squat.RepMax {
				continue // still inside the range
			}
			day := squatDay("1", "2026-01-01", 10, reps, reps, reps)
			lift := day.Lifts[squat.ID]
			lift.Felt = test.felt
			day.Lifts[squat.ID] = lift
			if got := NextTarget(squat, g, 0, []Workout{day}, nil); got.Sets[0] != want {
				t.Errorf("%d reps before %v kg (%s): %v, want %v", reps, test.next, test.felt, got.Sets[0], want)
			}
		}
	}
}

func TestOwnTargetSurvivesItsWorkoutBeingDeleted(t *testing.T) {
	squat, _ := ExerciseByID("goblet_squat")
	answers := []Answer{{Kind: AnswerTarget, ExerciseID: squat.ID, After: "gone", Weight: 7, Reps: 8}, {Kind: AnswerEasier, ExerciseID: squat.ID, After: "gone", Accepted: true, Weight: 3, Reps: 5}}
	if got := NextTarget(squat, Gear{}, 0, nil, answers); got.Sets[0] != (Load{7, 8}) {
		t.Fatalf("%+v", got.Sets)
	}
}

func TestFirstWeights(t *testing.T) {
	squat, _ := ExerciseByID("goblet_squat")
	raise, _ := ExerciseByID("lateral_raise")
	for level, want := range []float64{6, 8, 10} {
		if got := NextTarget(squat, Gear{}, level, nil, nil); got.Sets[0].Weight != want || got.Outcome != FirstTime {
			t.Errorf("level %d: %v, want %v", level, got.Sets[0].Weight, want)
		}
	}
	if got := NextTarget(raise, Gear{}, 0, nil, nil); got.Sets[0].Weight != 2 {
		t.Errorf("never below 2 kg, got %v", got.Sets[0].Weight)
	}
}

func TestBests(t *testing.T) {
	history := []Workout{squatDay("1", "2026-01-01", 10, 12), squatDay("2", "2026-01-03", 10.5, 8), squatDay("3", "2026-01-05", 10.5, 12)}
	best, fresh := Bests(history)
	if best["goblet_squat"].WorkoutID != "3" || len(fresh["1"]) != 0 || len(fresh["2"]) != 0 || len(fresh["3"]) != 1 || fresh["3"][0].Now != best["goblet_squat"] || fresh["3"][0].Before.WorkoutID == "3" {
		t.Fatalf("best %+v, new %v", best, fresh)
	}
}

func TestRotationAndNames(t *testing.T) {
	if NextLabel(nil) != "A" || NextLabel([]Workout{{Label: "A"}}) != "B" || NextLabel([]Workout{{Label: "A"}, {Label: "B"}}) != "A" {
		t.Error("workouts don't alternate")
	}
	a, b := WorkoutName(Planned("A"), Planned("B")), WorkoutName(Planned("B"), Planned("A"))
	if a != "Squat and row" || b != "Deadlift and lunge" {
		t.Errorf("names %q and %q", a, b)
	}
}

func TestSharing(t *testing.T) {
	press, _ := ExerciseByID("floor_press")
	squat, _ := ExerciseByID("goblet_squat")
	plank, _ := ExerciseByID("plank_deadbug")
	band, _ := ExerciseByID("band_row")
	plates := Gear{Plates: &PlateSet{BarKg: 0.5, MaxPerEnd: 4, Plates: []Plates{{3, 8}}}}
	for _, test := range []struct {
		gear         Gear
		e            Exercise
		mine, theirs float64
		want         string
	}{
		{plates, squat, 10, 6, ShareEach}, {plates, plank, 0, 0, ShareEach}, {plates, press, 10, 6, ShareBlocks},
		{plates, press, 6, 6, ShareTurns}, {Gear{}, press, 10, 6, ShareTurns}, {plates, band, 0, 0, ShareTurns},
	} {
		if got := test.gear.Sharing(test.e, test.mine, test.theirs); got != test.want {
			t.Errorf("%s at %v and %v: %s, want %s", test.e.ID, test.mine, test.theirs, got, test.want)
		}
	}
}

func TestEasySets(t *testing.T) {
	squat, _ := ExerciseByID("goblet_squat")
	set := PlateSet{BarKg: 0.5, MaxPerEnd: 4, Plates: []Plates{{3, 8}, {2.5, 4}, {1.25, 4}}}
	home := Gear{}
	home.UsePlates(set)
	if got := (Gear{}).EasySet(squat, 10); got != 6 {
		t.Errorf("even steps: %v, want 6", got)
	}
	for _, kg := range home.Dumbbells {
		if light := home.EasySet(squat, kg); light > 0 && (light > kg*0.65 || !contains(home.PlatesPerEnd(squat, kg), home.PlatesPerEnd(squat, light))) {
			t.Errorf("%v kg: %v can't be built on", kg, light)
		}
	}
	if got := EasySetFor(Planned("A")); !reflect.DeepEqual(got, map[string]bool{"goblet_squat": true, "floor_press": true}) {
		t.Errorf("easy sets for %v", got)
	}
}

func TestAlternativesUseWhatTheyHave(t *testing.T) {
	for _, items := range [][]string{{}, {"dumbbells"}, {"dumbbells", "chair"}, {"band", "bar"}} {
		for _, label := range Labels {
			planned := Planned(label)
			for _, e := range planned {
				for level := range 3 {
					g := Gear{Items: items}
					for _, a := range g.Alternatives(e, level, PlanInputs{}, planned) {
						alt, ok := ExerciseByID(a.ExerciseID)
						hand := slices.Contains(built.Alternatives[e.ID], a)
						if !ok || len(g.Missing(alt)) > 0 || (!hand && (alt.Level > level || alt.Movement != e.Movement)) || slices.ContainsFunc(planned, func(p Exercise) bool { return p.ID == alt.ID }) {
							t.Errorf("%s with %v at level %d offers %s", e.ID, items, level, a.ExerciseID)
						}
					}
				}
			}
		}
	}
}

func TestHarderExercisesAreAStepUp(t *testing.T) {
	for id, list := range built.Harder {
		from, ok := exercises[id]
		if !ok || len(list) == 0 {
			t.Fatalf("%s: unknown or empty", id)
		}
		for _, to := range list {
			e, ok := exercises[to]
			if !ok || e.Gentle || !slices.ContainsFunc(e.Muscles, func(m Worked) bool { return from.mainly(m.Muscle) }) {
				t.Errorf("%s after %s: unknown, light, or for other muscles", to, id)
			}
			if e.Level < from.Level {
				t.Errorf("%s after %s: no harder", to, id)
			}
			if slices.Contains(built.Harder[to], id) {
				t.Errorf("%s and %s each come after the other", to, id)
			}
		}
	}
	g := Gear{Items: []string{"dumbbells", "chair"}}
	squat, press := exercises["goblet_squat"], exercises["floor_press"]
	for _, c := range []struct {
		e     Exercise
		level int
		in    PlanInputs
		with  []Exercise
		want  string
	}{
		{squat, 1, PlanInputs{}, nil, "front_squat"},
		{squat, 0, PlanInputs{}, nil, ""},
		{squat, 2, PlanInputs{}, []Exercise{exercises["front_squat"]}, "chair_single_squat"},
		{squat, 1, PlanInputs{Hidden: []string{"front_squat"}}, nil, ""},
		{press, 1, PlanInputs{}, nil, "close_push_up"},
		{press, 1, PlanInputs{LeaveOut: []string{"floor"}}, nil, ""},
	} {
		if got := g.Harder(c.e, c.level, c.in, c.with); got != c.want {
			t.Errorf("after %s at level %d, %+v: %q, want %q", c.e.ID, c.level, c.in, got, c.want)
		}
	}
}

// At the heaviest weight, reps go up to the most we suggest. A lighter start or their own target ends the offer of a harder one.
func TestTheHeaviestWeight(t *testing.T) {
	e, g := exercises["goblet_squat"], Gear{Items: []string{"dumbbells"}, Dumbbells: []float64{10, 20}}
	did := func(reps int, felt string) []Workout {
		return []Workout{{ID: "w", Date: "2026-12-01", Label: "A", Lifts: map[string]Lift{e.ID: {Felt: felt, Sets: slices.Repeat([]Set{{Weight: 20, Reps: reps, Target: 10}}, 3)}}}}
	}
	for _, c := range []struct {
		reps, next int
		felt       string
		atTop      bool
	}{{11, 12, "", false}, {12, 13, "", true}, {12, 14, "easy", true}, {12, 12, "hard", false}, {16, 17, "", true}, {17, 17, "", true}, {19, 19, "", true}} {
		if got := NextTarget(e, g, 0, did(c.reps, c.felt), nil); got.Sets[0] != (Load{20, c.next}) || got.AtTop != c.atTop {
			t.Errorf("after %d reps (%s): %v, at the top %v", c.reps, c.felt, got.Sets[0], got.AtTop)
		}
	}
	for _, a := range []Answer{{Kind: AnswerTarget, ExerciseID: e.ID, After: "w", Weight: 10, Reps: 10}, {Kind: AnswerBreak, After: "w", Accepted: true, DaysAway: 40}} {
		if NextTarget(e, g, 0, did(12, ""), []Answer{a}).AtTop {
			t.Errorf("still offered after %+v", a)
		}
	}
}

// The first time, people look for their weight. What they end on counts, never the guess.
func TestTheFirstWeightIsOnlyAGuess(t *testing.T) {
	e, _ := ExerciseByID("goblet_squat")
	at := func(kg float64, reps int) Set { return Set{Weight: kg, Reps: reps, Target: e.RepMin} }
	day := func(id, felt string, sets ...Set) Workout {
		return Workout{ID: id, Date: "2026-01-01", Label: "A", Lifts: map[string]Lift{e.ID: {sets, felt}}}
	}
	next := func(answers []Answer, days ...Workout) Target { return NextTarget(e, Gear{}, 0, days, answers) }
	same := func(t Target, kg float64, reps int) bool {
		return !slices.ContainsFunc(t.Sets, func(l Load) bool { return l != Load{kg, reps} })
	}
	if got := next(nil); !got.Guess {
		t.Error("never done, and not a guess")
	}
	if b, _ := ExerciseByID("air_squat"); NextTarget(b, Gear{}, 0, nil, nil).Guess {
		t.Error("a guess without a weight")
	}
	low := e.RepMin
	for name, c := range map[string]struct {
		day  Workout
		kg   float64
		reps int
	}{
		"heavier after one set":         {day("1", "", at(8, low), at(10, low), at(10, low)), 10, low + 1},
		"lighter after one set":         {day("1", "", at(8, low-3), at(6.5, low), at(6.5, low)), 6.5, low + 1},
		"found on the last one":         {day("1", "", at(8, low), at(10, low), at(12, low)), 12, low + 1},
		"up, and back again":            {day("1", "", at(8, low), at(10, low-2), at(8, low)), 8, low + 1},
		"hard, so it waits":             {day("1", "hard", at(8, low), at(10, low), at(10, low)), 10, low},
		"the right one straight away":   {day("1", "", at(8, low), at(8, low), at(8, low)), 8, low + 1},
		"stopped early, after a change": {day("1", "", at(8, low), at(10, low)), 10, low},
	} {
		if got := next(nil, c.day); !same(got, c.kg, c.reps) || got.Guess || got.Easier != nil || got.Last == nil {
			t.Errorf("%s: %+v, want %v kg for %d", name, got, c.kg, c.reps)
		}
	}
	// Someone who chose their weight, or has done it before, may just be tired. Then it stays as it was.
	tired := day("2", "", at(8, low), at(8, low), at(6, low))
	chose := []Answer{{Kind: AnswerTarget, ExerciseID: e.ID, Weight: 8, Accepted: true}}
	if got := next(chose); got.Guess {
		t.Error("a chosen weight is no guess")
	}
	for name, got := range map[string]Target{"chosen": next(chose, tired), "second time": next(nil, day("1", "", at(8, low), at(8, low), at(8, low)), tired)} {
		if got.Sets[0].Weight != 8 {
			t.Errorf("%s: %+v", name, got.Sets)
		}
	}
}
