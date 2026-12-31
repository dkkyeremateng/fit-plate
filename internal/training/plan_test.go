package training

import (
	"encoding/json"
	"fmt"
	"os"
	"slices"
	"testing"
	"time"
)

// The prototype's own code made these plans.
func TestPlansMatchThePrototype(t *testing.T) {
	raw, err := os.ReadFile("testdata/plans.json")
	if err != nil {
		t.Fatal(err)
	}
	type slot struct {
		ID     string `json:"exercise_id"`
		Sets   int    `json:"sets"`
		RepMin int    `json:"rep_min"`
		RepMax int    `json:"rep_max"`
		Rest   int    `json:"rest_sec"`
	}
	var list []struct {
		Goal      string            `json:"goal"`
		Level     int               `json:"level"`
		Minutes   int               `json:"minutes"`
		LeaveOut  []string          `json:"leave_out"`
		Hidden    []string          `json:"hidden"`
		Equipment []string          `json:"equipment"`
		MadeFor   []string          `json:"made_for"`
		Turn      int               `json:"turn"`
		Now       []string          `json:"now"`
		Workouts  map[string][]slot `json:"workouts"`
		Each      []int             `json:"minutes_each"`
		OK        bool              `json:"ok"`
		Pairs     [][][]int         `json:"pairs"` // with fixed weights and with plates
		CoolDown  [][]string        `json:"cool_down"`
		Shorter   [][][]int         `json:"shorter"`
	}
	if err := json.Unmarshal(raw, &list); err != nil {
		t.Fatal(err)
	}
	if len(list) < 1500 {
		t.Fatalf("only %d plans", len(list))
	}
	plates := Gear{}
	plates.UsePlates(HomeSet())
	for n, c := range list {
		in := PlanInputs{Goal: c.Goal, Level: c.Level, Minutes: c.Minutes, Days: 3, LeaveOut: c.LeaveOut, Equipment: c.Equipment, Hidden: c.Hidden}
		added := Plan{PlanInputs: PlanInputs{Equipment: c.MadeFor}}.AddedEquipment(c.Equipment, c.Level, false)
		p := MakePlan(in, added, c.Now, c.Turn)
		for i, label := range Labels {
			_, doing := p.Workout(label, nil)
			var got []slot
			for _, e := range doing {
				got = append(got, slot{e.ID, e.Sets, e.RepMin, e.RepMax, e.RestSec})
			}
			if !slices.Equal(got, c.Workouts[label]) || Minutes(doing) != c.Each[i] {
				t.Fatalf("plan %d, workout %s: %v (%d min), want %v (%d min)", n, label, got, Minutes(doing), c.Workouts[label], c.Each[i])
			}
			for with, gear := range []Gear{{}, plates} {
				kg := func(e Exercise) []float64 { return []float64{e.DefaultWeight} }
				fits := func(i int) bool {
					return gear.CanPair(doing[i], doing[i+1], kg(doing[i]), kg(doing[i+1]), false)
				}
				if got := Pairs(doing, fits); !slices.Equal(got, c.Pairs[with][i]) {
					t.Fatalf("plan %d, workout %s: pairs start at %v, want %v", n, label, got, c.Pairs[with][i])
				}
			}
			moves := []string{}
			for _, s := range CoolDown(doing, c.LeaveOut) {
				moves = append(moves, s.Move)
			}
			if !slices.Equal(moves, c.CoolDown[i]) {
				t.Fatalf("plan %d, workout %s: the cool-down is %v, want %v", n, label, moves, c.CoolDown[i])
			}
			if len(c.Shorter) > 0 && !slices.EqualFunc(ShorterWays(doing), c.Shorter[i], slices.Equal[[]int]) {
				t.Fatalf("plan %d, workout %s: shorter ways are %v, want %v", n, label, ShorterWays(doing), c.Shorter[i])
			}
		}
		if ok := len(p.Check()) == 0; ok != c.OK {
			t.Fatalf("plan %d: ok is %v, want %v: %v", n, ok, c.OK, p.Check())
		}
	}
}

func everyInput(f func(PlanInputs)) {
	items := EquipmentItems()
	for have := range 1 << len(items) {
		for avoid := range 1 << len(LeaveOuts) {
			in := PlanInputs{Days: 3}
			for i, item := range items {
				if have&(1<<i) != 0 {
					in.Equipment = append(in.Equipment, item.ID)
				}
			}
			for i, tag := range LeaveOuts {
				if avoid&(1<<i) != 0 {
					in.LeaveOut = append(in.LeaveOut, tag)
				}
			}
			for level := range 3 {
				for _, goal := range Goals {
					for _, minutes := range PlanMinutes {
						in.Level, in.Goal, in.Minutes = level, goal, minutes
						f(in)
					}
				}
			}
		}
	}
}

// Whatever someone owns or leaves out, there is a good plan, and another one to try.
func TestEveryMixGivesAGoodPlan(t *testing.T) {
	everyInput(func(in PlanInputs) {
		p := MakePlan(in, nil, nil, 0)
		for turn := range 3 {
			if wrong := MakePlan(in, nil, nil, turn).Check(); len(wrong) > 0 {
				t.Fatalf("%+v, turn %d: %v", in, turn, wrong)
			}
		}
		if again := MakePlan(in, nil, nil, 0); !sameExercises(p, again) {
			t.Fatal("the same answers gave another plan")
		}
		if other, turn, found := AnotherPlan(in, nil, nil, 0); !found || sameExercises(other, p) || len(other.Check()) > 0 || turn == 0 {
			t.Fatalf("%+v: no other plan, or a poor one", in)
		}
	})
}

// Light moves are for people without equipment, or for a movement that has nothing else left.
func TestLightMovesComeLast(t *testing.T) {
	everyInput(func(in PlanInputs) {
		if !slices.Contains(in.Equipment, "dumbbells") {
			return
		}
		p := MakePlan(in, nil, nil, 0)
		for _, label := range Labels {
			_, doing := p.Workout(label, nil)
			for _, e := range doing {
				fuller := func(o Exercise) bool {
					if e.mainly("chest") && !o.mainly("chest") {
						return false // a wall push-up is better than no chest work at all
					}
					return o.Movement == e.Movement && !o.IsBodyweight && suits(o, in) && !slices.ContainsFunc(doing, func(d Exercise) bool { return d.ID == o.ID })
				}
				if e.Gentle && slices.ContainsFunc(built.Exercises, fuller) {
					t.Fatalf("%+v: %s, but there are lifts with weights", in, e.ID)
				}
			}
		}
	})
}

func without(list []string, item string) []string {
	return slices.DeleteFunc(slices.Clone(list), func(s string) bool { return s == item })
}

func uses(p Plan, item string) bool {
	return slices.ContainsFunc(p.Doing(nil), func(id string) bool { return exercises[id].Uses(item) })
}

// Each item is added to, and taken away from, every mix that can have it.
func TestChangingEquipmentGivesAPlanThatFits(t *testing.T) {
	crowded := 0
	offers, unused := 0, map[string]int{}
	everyInput(func(in PlanInputs) {
		for _, item := range in.Equipment {
			less := in
			less.Equipment = without(in.Equipment, item)
			before := MakePlan(less, nil, nil, 0)
			added := before.AddedEquipment(in.Equipment, in.Level, true)
			after := MakePlan(in, added, before.Doing(nil), 0)
			if wrong := after.Check(); len(wrong) > 0 {
				t.Fatalf("adding %s to %+v: %v", item, less, wrong)
			}
			if len(added) > 0 {
				offers++
				for _, label := range Labels {
					harder := 0
					for _, s := range after.Workouts[label] {
						harder += exercises[s.ExerciseID].Level
					}
					if in.Level == 1 && harder*2 > len(after.Workouts[label])+1 {
						crowded++
					}
				}
				if !uses(after, item) {
					unused[fmt.Sprint(item, " ", in.Minutes, " ", in.LeaveOut, " ", in.Level)]++
				}
			}
			back := MakePlan(less, nil, after.Doing(nil), 0)
			if wrong := back.Check(); len(wrong) > 0 || uses(back, item) {
				t.Fatalf("taking %s from %+v: %v", item, in, wrong)
			}
		}
	})
	if crowded*50 > offers { // it is an aim, not a promise: keeping what they do now can win
		t.Errorf("%d of %d plans at the middle level are mostly harder exercises", crowded, offers)
	}
	for k, n := range unused {
		t.Error("offered but not used:", k, n)
	}
	if offers < 10000 {
		t.Errorf("only %d offers checked", offers)
	}
}

func TestTheStandardPlanChangesNothing(t *testing.T) {
	p := StandardPlan()
	for _, label := range Labels {
		plan, doing := p.Workout(label, nil)
		for i, e := range Planned(label) {
			e.fullSets = e.Sets
			if fmt.Sprint(plan[i]) != fmt.Sprint(e) || fmt.Sprint(doing[i]) != fmt.Sprint(e) {
				t.Errorf("workout %s: %v, want %v", label, doing[i], e)
			}
		}
	}
}

func liftDay(n int, date, label, id string, weight float64, reps ...int) Workout {
	lift := Lift{}
	for _, r := range reps {
		lift.Sets = append(lift.Sets, Set{Weight: weight, Reps: r, Target: reps[0]})
	}
	return Workout{ID: fmt.Sprint("w", n), Date: date, Label: label, Lifts: map[string]Lift{id: lift}}
}

// An exercise in both workouts can have 4 sets in one and 3 in the other. Doing all of either counts.
func TestAnExerciseInBothWorkoutsMovesOn(t *testing.T) {
	p := Plan{Source: Rules, PlanInputs: PlanInputs{Goal: "stay_fit", Level: 1, Minutes: 45}, Workouts: map[string][]Slot{"A": {{"goblet_squat", 4}}, "B": {{"goblet_squat", 3}}}}
	history := []Workout{liftDay(1, "2026-03-02", "B", "goblet_squat", 10, 12, 12, 12)}
	for _, label := range Labels {
		_, doing := p.Workout(label, nil)
		got := NextTarget(doing[0], Gear{}, 1, history, nil)
		if got.Outcome != Increased || len(got.Sets) != doing[0].Sets || got.Sets[0] != (Load{10.5, 8}) {
			t.Errorf("workout %s: %s %v", label, got.Outcome, got.Sets)
		}
	}
	history[0].Lifts["goblet_squat"] = Lift{Sets: history[0].Lifts["goblet_squat"].Sets[:2]}
	_, doing := p.Workout("A", nil)
	if got := NextTarget(doing[0], Gear{}, 1, history, nil); got.Outcome != Same {
		t.Errorf("two sets were enough: %s", got.Outcome)
	}
}

func TestLiftsKeepTheirWeightsInANewPlan(t *testing.T) {
	standard, g := StandardPlan(), Gear{Items: []string{"dumbbells", "chair"}}
	history := []Workout{
		liftDay(1, "2026-03-02", "A", "goblet_squat", 10, 12, 12, 12), // on to 10.5 kg
		liftDay(2, "2026-03-04", "B", "deadbug_birddog", 0, 14, 14, 14),
	}
	for _, goal := range Goals {
		to := Plan{Source: Rules, PlanInputs: PlanInputs{Goal: goal, Level: 1, Minutes: 45}, Workouts: map[string][]Slot{"A": {{"goblet_squat", 4}, {"deadbug_birddog", 2}}, "B": {{"floor_press", 3}}}}
		answers := Carry(standard, to, nil, g, 1, history, nil)
		if len(answers) != 2 {
			t.Fatalf("carried %v", answers)
		}
		squat := to.Find(exercises["goblet_squat"], nil)
		if got := NextTarget(squat, g, 1, history, answers); len(got.Sets) != 4 || got.Sets[0] != (Load{10.5, goals[goal].repMin}) || got.From != nil {
			t.Errorf("%s: squat %v", goal, got.Sets)
		}
		bug := to.Find(exercises["deadbug_birddog"], nil)
		if got := NextTarget(bug, g, 1, history, answers); len(got.Sets) != 2 || got.Goal != 15 {
			t.Errorf("%s: dead bug %v, goal %d", goal, got.Sets, got.Goal)
		}
		// And back again, without training in between.
		back := append(answers, Carry(to, standard, nil, g, 1, history, answers)...)
		if got := NextTarget(standard.Find(exercises["goblet_squat"], nil), g, 1, history, back); len(got.Sets) != 3 || got.Sets[0] != (Load{10.5, 10}) {
			t.Errorf("%s: back to %v", goal, got.Sets)
		}
	}
}

func TestReviewAfterSixSteadyWeeks(t *testing.T) {
	p, items := StandardPlan(), []string{"dumbbells", "chair"}
	begin := time.Date(2026, 1, 5, 18, 0, 0, 0, time.UTC)
	day := func(n int) time.Time { return begin.AddDate(0, 0, n) }
	train := func(every, days int, better bool) []Workout {
		var list []Workout
		for n := 0; n*every < days; n++ {
			w := Workout{ID: fmt.Sprint(n), Date: day(n * every).Format(time.DateOnly), Label: Labels[n%2], Lifts: map[string]Lift{}}
			for _, s := range p.Workouts[w.Label] {
				reps := 10
				if better {
					reps += n
				}
				w.Lifts[s.ExerciseID] = Lift{Sets: []Set{{Weight: 10, Reps: reps, Target: 10}}}
			}
			list = append(list, w)
		}
		return list
	}
	steady := train(3, 42, true)
	if r := p.Review(steady, nil, items, 0, day(41), time.UTC); r != nil {
		t.Errorf("a day early: %+v", r)
	}
	if r := p.Review(steady, nil, items, 0, day(42), time.UTC); r == nil || *r != (Review{Weeks: 6, Workouts: 14, NextLevel: 1, Harder: true}) {
		t.Errorf("after six weeks: %+v", r)
	}
	if r := p.Review(steady, nil, nil, 2, day(42), time.UTC); r == nil || r.NextLevel != 0 {
		t.Errorf("there is nothing above regular: %+v", r)
	}
	if r := p.Review(train(3, 42, false), nil, items, 0, day(42), time.UTC); r == nil || r.NextLevel != 0 {
		t.Errorf("no lift is stronger: %+v", r)
	}
	if r := p.Review(train(4, 42, true), nil, items, 0, day(42), time.UTC); r == nil || r.NextLevel != 0 {
		t.Errorf("only 11 workouts: %+v", r)
	}
	if r := p.Review(steady, nil, items, 0, day(60), time.UTC); r != nil {
		t.Errorf("while away: %+v", r)
	}
	// Three weeks, a break, then three more isn't six steady ones.
	broken := slices.Clone(steady[:7])
	for _, w := range steady[7:] {
		at, _ := time.Parse(time.DateOnly, w.Date)
		w.Date = at.AddDate(0, 0, 14).Format(time.DateOnly)
		broken = append(broken, w)
	}
	if r := p.Review(broken, nil, items, 0, day(57), time.UTC); r != nil {
		t.Errorf("after a break: %+v", r)
	}
	kept, made := p, p
	kept.KeptAt, made.MadeAt = day(30), day(20)
	if kept.Review(steady, nil, items, 0, day(43), time.UTC) != nil || made.Review(steady, nil, items, 0, day(43), time.UTC) != nil {
		t.Error("asked again too soon")
	}
}

func TestMovingUpALevel(t *testing.T) {
	now := StandardPlan()
	for level := 1; level <= 2; level++ {
		in := PlanInputs{Goal: "stay_fit", Level: level, Minutes: 45, Equipment: []string{"dumbbells", "chair"}}
		p, turn, ok := FreshPlan(in, nil, now.Doing(nil), now, true)
		if !ok || turn < 1 || len(p.Check()) > 0 || sameExercises(p, now) {
			t.Fatalf("level %d: %v", level, p)
		}
		for _, label := range Labels {
			harder := 0
			for _, s := range p.Workouts[label] {
				if exercises[s.ExerciseID].Level == level {
					harder++
				}
			}
			if harder == 0 || harder*2 > len(p.Workouts[label]) {
				t.Errorf("level %d, workout %s: %d harder of %d", level, label, harder, len(p.Workouts[label]))
			}
		}
	}
}

func TestPoorPlansAreRefused(t *testing.T) {
	good := MakePlan(PlanInputs{Goal: "stay_fit", Level: 1, Minutes: 30, Equipment: []string{"dumbbells"}}, nil, nil, 0)
	if wrong := good.Check(); len(wrong) > 0 {
		t.Fatal(wrong)
	}
	for name, spoil := range map[string]func(p *Plan){
		"unknown":   func(p *Plan) { p.Workouts["A"][0].ExerciseID = "nope" },
		"repeated":  func(p *Plan) { p.Workouts["A"][0] = p.Workouts["A"][1] },
		"too few":   func(p *Plan) { p.Workouts["B"] = p.Workouts["B"][:2] },
		"equipment": func(p *Plan) { p.Workouts["A"][0].ExerciseID = "kb_squat" },
		"level":     func(p *Plan) { p.Workouts["A"][0].ExerciseID = "pike_push_up" },
		"left out":  func(p *Plan) { p.LeaveOut = []string{"floor"}; p.Workouts["A"][0].ExerciseID = "push_up" },
		"sets":      func(p *Plan) { p.Workouts["A"][0].Sets = 5 },
		"time":      func(p *Plan) { p.Minutes = 15 },
	} {
		p := good
		p.Workouts = map[string][]Slot{"A": slices.Clone(good.Workouts["A"]), "B": slices.Clone(good.Workouts["B"])}
		spoil(&p)
		if len(p.Check()) == 0 {
			t.Errorf("%s passes", name)
		}
	}
}

// Every exercise counts for something, so the week can be added up.
func TestEveryExerciseHasAMainMuscle(t *testing.T) {
	var ids []string
	for _, m := range Muscles() {
		ids = append(ids, m.ID)
	}
	for _, e := range Exercises() {
		if !slices.ContainsFunc(e.Muscles, func(m Worked) bool { return m.Sets == 1 }) {
			t.Errorf("%s has no main muscle", e.ID)
		}
		for _, m := range e.Muscles {
			if !slices.Contains(ids, m.Muscle) || (m.Sets != 1 && m.Sets != 0.5) {
				t.Errorf("%s: %+v", e.ID, m)
			}
		}
	}
}

// With 30 minutes or more, no large muscle group is left out of a plan, whatever someone owns.
func TestPlansWorkEveryLargeMuscle(t *testing.T) {
	everyInput(func(in PlanInputs) {
		if in.Minutes < 30 || len(in.LeaveOut) > 0 {
			return
		}
		for turn := range 3 {
			p := MakePlan(in, nil, nil, turn)
			for _, muscle := range []string{"chest", "back", "shoulders", "glutes", "front_legs", "back_legs"} {
				if n := setsFor(muscle, p.Workouts["A"], p.Workouts["B"]); n < 2 {
					t.Fatalf("%+v, turn %d: %v sets for %s: %v", in, turn, n, muscle, p.Workouts)
				}
			}
		}
	})
}

// Shoulder lifts with weights used to fill every other place for a press, which left the chest behind.
func TestPressesAreSharedBetweenChestAndShoulders(t *testing.T) {
	everyInput(func(in PlanInputs) {
		if in.Minutes < 30 || slices.Contains(in.LeaveOut, "floor") || slices.Contains(in.LeaveOut, "overhead") {
			return
		}
		press := slices.ContainsFunc(built.Exercises, func(e Exercise) bool { return e.mainly("shoulders") && !e.Gentle && suits(e, in) })
		for turn := range 3 {
			p := MakePlan(in, nil, []string{"floor_press", "ohp", "lateral_raise"}, turn)
			chest, shoulders := 0, 0
			for _, s := range slices.Concat(p.Workouts["A"], p.Workouts["B"]) {
				if e := exercises[s.ExerciseID]; e.Movement == "push" && e.mainly("chest") {
					chest++
				} else if e.mainly("shoulders") {
					shoulders++
				}
			}
			if sets := setsFor("chest", p.Workouts["A"], p.Workouts["B"]); chest < 2 || (press && shoulders < 1) || chest < shoulders || sets < 4 {
				t.Fatalf("%+v, turn %d: %d for the chest (%v sets), %d for the shoulders: %v", in, turn, chest, sets, shoulders, p.Workouts)
			}
		}
	})
}

func TestShorterWaysKeepTheFirstExercises(t *testing.T) {
	ways := ShorterWays(Planned("A"))
	want := [][]int{{3, 3, 3, 2}, {3, 3, 2, 2}, {3, 2, 2, 2}, {2, 2, 2, 2}, {3, 3, 3, 0}, {3, 3, 2, 0}, {3, 2, 2, 0}, {2, 2, 2, 0}, {3, 3, 0, 0}, {3, 2, 0, 0}, {2, 2, 0, 0}}
	if !slices.EqualFunc(ways, want, slices.Equal[[]int]) {
		t.Errorf("got %v", ways)
	}
}

// Doing less on a busy day must not cost anyone a weight, or bring an easier target.
func TestAShorterDayKeepsTheTarget(t *testing.T) {
	e, _ := ExerciseByID("rdl")
	g := Gear{Items: []string{"dumbbells"}, Dumbbells: []float64{8, 9, 10, 11, 12}}
	did := func(id, felt string, reps ...int) Workout {
		lift := Lift{Felt: felt}
		for _, n := range reps {
			lift.Sets = append(lift.Sets, Set{Weight: 10, Reps: n, Target: 10})
		}
		return Workout{ID: id, Date: "2026-12-0" + id, Label: "B", Lifts: map[string]Lift{e.ID: lift}}
	}
	short := NextTarget(e, g, 0, []Workout{did("1", "", 11, 11, 11), did("2", "", 12, 12)}, nil)
	if len(short.Sets) != 3 || short.Sets[2].Weight != 10 || short.Easier != nil || short.From != nil {
		t.Errorf("after a shorter day: %+v", short)
	}
	// Hard holds an increase back only once, even with a shorter day in between.
	after := NextTarget(e, g, 0, []Workout{did("1", "hard", 12, 12, 12), did("2", "", 12, 12), did("3", "hard", 12, 12, 12)}, nil)
	if after.Outcome != Increased || after.Sets[0].Weight != 11 {
		t.Errorf("held back twice: %+v", after)
	}
}

func TestANewGoalNeverAsksForFarTooMuch(t *testing.T) {
	in := func(goal string) Plan {
		return Plan{Source: Rules, PlanInputs: PlanInputs{Goal: goal, Minutes: 45}, Workouts: map[string][]Slot{"A": {{"goblet_squat", 3}, {"push_up", 3}}, "B": {{"floor_press", 3}}}}
	}
	strong, lose := in("get_stronger"), in("lose_weight")
	home := Gear{Items: []string{"dumbbells"}}
	home.UsePlates(HomeSet())
	for _, test := range []struct {
		gear       Gear
		kg, want   float64
		reps, most int
	}{
		{home, 17.5, 15, 7, 6}, // 17.5 kg for 12 is out of reach
		{home, 17.5, 17.5, 12, 11},
		{home, 5.5, 5.5, 8, 8}, // 3 kg would be far too light
		{Gear{}, 20, 17, 6, 6},
		{Gear{Dumbbells: []float64{20}}, 20, 20, 6, 6},
	} {
		history := []Workout{liftDay(1, "2026-03-02", "A", "goblet_squat", test.kg, test.reps, test.reps, test.most)}
		for _, a := range Carry(strong, lose, nil, test.gear, 1, history, nil) {
			if a.Weight != test.want {
				t.Errorf("%v kg for %d reps became %v, want %v", test.kg, test.most, a.Weight, test.want)
			}
		}
	}
	// An easier target stays easier.
	history := []Workout{liftDay(1, "2026-03-02", "A", "push_up", 0, 3, 3, 3)}
	eased := []Answer{{Kind: AnswerEasier, ExerciseID: "push_up", After: "w1", Accepted: true, Reps: 3}}
	if got := Carry(strong, lose, nil, home, 1, history, eased); len(got) != 1 || got[0].Reps != 3 {
		t.Errorf("push-ups: %v", got)
	}
	away := append(eased, Answer{Kind: AnswerBreak, After: "w1", Accepted: true, DaysAway: 40})
	if got := NextTarget(strong.Find(exercises["push_up"], nil), home, 1, history, away); got.Goal != 3 || got.Sets[0].Reps != 3 {
		t.Errorf("after a break: %+v", got)
	}
}

func TestTheRightBarWeightKeepsThePlates(t *testing.T) {
	p, was, now := StandardPlan(), Gear{Items: []string{"dumbbells", "chair"}}, Gear{Items: []string{"dumbbells", "chair"}}
	was.UsePlates(HomeSet())
	set := HomeSet()
	set.BarKg = 1.2
	now.UsePlates(set)
	history := []Workout{liftDay(1, "2026-03-02", "A", "goblet_squat", 12.5, 10, 10, 10), liftDay(2, "2026-03-04", "B", "deadbug_birddog", 0, 10, 10, 10)}
	keep := SamePlates(p, nil, was, now, 0, history, nil)
	if len(keep) != 1 {
		t.Fatalf("kept %v", keep)
	}
	squat := p.Find(exercises["goblet_squat"], nil)
	if got := NextTarget(squat, now, 0, history, keep).Sets[0]; got != (Load{13.2, 11}) || !slices.Equal(now.PlatesPerEnd(squat, got.Weight), was.PlatesPerEnd(squat, 12.5)) {
		t.Errorf("squat: %v", got)
	}
	set.Plates = set.Plates[:1] // the plates are gone, so there is nothing to keep
	now.UsePlates(set)
	for _, a := range SamePlates(p, nil, was, now, 0, []Workout{liftDay(1, "2026-03-02", "A", "goblet_squat", 5.5, 10, 10, 10)}, nil) {
		t.Errorf("kept %v", a)
	}
	if got := SamePlates(p, nil, was, was, 0, history, nil); got != nil {
		t.Errorf("nothing changed, but kept %v", got)
	}
}

func TestDoingFarMoreRaisesTheTarget(t *testing.T) {
	e := exercises["push_up"]
	for _, test := range []struct{ goal, did, want int }{{6, e.RepMax + 5, e.RepMax + 5}, {6, 40, e.RepMax + 5}, {e.RepMax + 5, 40, e.RepMax + 5}, {6, 5, 6}} {
		lift := Lift{}
		for range e.Sets {
			lift.Sets = append(lift.Sets, Set{Reps: test.did, Target: test.goal})
		}
		if got := NextTarget(e, Gear{}, 0, []Workout{{ID: "1", Lifts: map[string]Lift{e.ID: lift}}}, nil); got.Goal != test.want {
			t.Errorf("asked %d, did %d: next %d, want %d", test.goal, test.did, got.Goal, test.want)
		}
	}
}

func TestLastingSwapsCountTowardsTheNextLevel(t *testing.T) {
	p, swaps := StandardPlan(), Swaps{"A": {"goblet_squat": "box_squat", "floor_press": "push_up"}, "B": {"ohp": "lateral_raise", "rdl": "glute_bridge"}}
	begin := time.Date(2026, 1, 5, 18, 0, 0, 0, time.UTC)
	var history []Workout
	for n := range 15 {
		w := Workout{ID: fmt.Sprint(n), Date: begin.AddDate(0, 0, n*3).Format(time.DateOnly), Label: Labels[n%2], Lifts: map[string]Lift{}}
		for _, s := range p.Workouts[w.Label] {
			w.Lifts[swaps.doing(w.Label, s.ExerciseID)] = Lift{Sets: []Set{{Weight: 10, Reps: 10 + n, Target: 10}}}
		}
		history = append(history, w)
	}
	if r := p.Review(history, swaps, []string{"dumbbells", "chair"}, 0, begin.AddDate(0, 0, 43), time.UTC); r == nil || r.NextLevel != 1 {
		t.Errorf("review: %+v", r)
	}
}

// Changing something else in a plan leaves the reps someone has built up as they are.
func TestRepsStayWhenTheRangeDoes(t *testing.T) {
	p := Plan{Source: Rules, PlanInputs: PlanInputs{Goal: "stay_fit", Level: 1, Minutes: 45}, Workouts: map[string][]Slot{"A": {{"goblet_squat", 3}, {"floor_press", 3}}, "B": {{"rdl", 3}}}}
	g := Gear{Items: []string{"dumbbells"}, Dumbbells: []float64{5, 10, 15}}
	history := []Workout{liftDay(1, "2026-03-02", "A", "goblet_squat", 10, 18, 18, 18)}
	squat := p.Find(exercises["goblet_squat"], nil)
	before := NextTarget(squat, g, 1, history, nil).Sets
	if got := NextTarget(squat, g, 1, history, Carry(p, p, nil, g, 1, history, nil)).Sets; !slices.Equal(got, before) || got[0].Reps < 18 {
		t.Errorf("from %v to %v", before, got)
	}
}
