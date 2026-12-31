package training

import (
	"math"
	"slices"
)

const (
	easyJump  = 1.25 // felt easy: no extra reps are needed for a next weight up to 25% heavier
	BreakDays = 14   // away this long: offer a lighter start
	longBreak = 28
)

// Set is one finished set. Weight is 0 for bodyweight. Reps are seconds for timed exercises. Target is the fewest asked for.
type Set struct {
	Weight float64
	Reps   int
	Target int
	Guided bool // the app led it and every rep was done
}

// Lift is every set of one exercise in one workout, and how it felt: easy, good, hard or nothing.
type Lift struct {
	Sets []Set
	Felt string
}

// Workout is one person's half of a finished workout.
type Workout struct {
	ID    string
	Date  string // YYYY-MM-DD, in their own time zone
	Label string
	Lifts map[string]Lift
}

// Kinds of Answer.
const (
	AnswerTarget = "target" // they chose their own weight or reps
	AnswerUndo   = "undo"   // they undid an increase
	AnswerEasier = "easier" // they answered an offer of an easier target
	AnswerBreak  = "break"  // they answered an offer of a lighter start
)

// Answer is a choice someone made about their targets. It belongs right after the workout that was their latest at the time.
type Answer struct {
	Kind       string
	ExerciseID string // empty for a break
	After      string // workout ID, or empty
	Accepted   bool
	Weight     float64
	Reps       int
	DaysAway   int
}

// Load is a weight and a number of reps.
type Load struct {
	Weight float64
	Reps   int
}

// What the last workout led to.
const (
	FirstTime    = "first_time"
	Same         = "same"
	Increased    = "increase"
	EasyMoreReps = "easy_more_reps"
	OneMoreRep   = "one_more_rep"
	LevelSets    = "level_sets"
	BuildReps    = "build_reps"
	Held         = "held"
	TopWeight    = "top_weight"
	TopReps      = "top_reps"
)

// Target is what to aim for next time.
type Target struct {
	Sets       []Load
	Goal       int // the fewest reps or seconds to aim for
	Last       *Workout
	Outcome    string
	Guess      bool    // never done, and nobody chose this weight: ask how the first set was
	NextWeight float64 // for BuildReps
	From       []Load  // before the increase, or nil when there is nothing to undo
	AtTop      bool    // at the heaviest weight or the most reps, so a harder exercise is the next step
	Easier     *Load   // an easier target on offer
	EasierOnce bool    // offered after one hard workout
}

type outcome struct {
	kind       string
	to         *Load
	nextWeight float64
}

// extraReps is how many reps above the range come first when the next weight is a big jump.
// With few plates, 3 kg can be followed by 5.5 kg, which is far more than two extra reps can prepare anyone for.
func extraReps(jump float64) int {
	switch {
	case jump <= 1.1:
		return 0
	case jump <= 1.25:
		return 2
	case jump <= 1.4:
		return 4
	}
	return 8
}

func mostReps(e Exercise) int {
	if e.Unit == "seconds" {
		return max(60, e.RepMax)
	}
	return e.RepMax + 5
}

// earned works out what a finished lift leads to. Easy moves someone on sooner. Hard holds an increase back, but only once.
func earned(e Exercise, g Gear, lift Lift, goal int, heldBefore bool) outcome {
	if len(lift.Sets) < e.enough() {
		return outcome{kind: Same}
	}
	low, top := lift.Sets[0].Reps, lift.Sets[0].Weight
	for _, s := range lift.Sets {
		low, top = min(low, s.Reps), max(top, s.Weight)
	}
	easy, wait := lift.Felt == "easy", lift.Felt == "hard" && !heldBefore
	times := 1
	if easy {
		times = 2
	}
	if e.IsBodyweight {
		more := 1
		if e.Unit == "seconds" {
			more = 5
		}
		switch {
		case low < goal:
			return outcome{kind: Same}
		case goal >= mostReps(e):
			return outcome{kind: TopReps}
		case wait:
			return outcome{kind: Held}
		}
		return outcome{kind: Increased, to: &Load{0, min(mostReps(e), low+more*times)}}
	}
	mixed := slices.ContainsFunc(lift.Sets, func(s Set) bool { return s.Weight != top })
	if low < e.RepMax {
		switch {
		case mixed || low < e.RepMin:
			return outcome{kind: Same}
		case easy:
			return outcome{kind: EasyMoreReps, to: &Load{top, min(e.RepMax, low+2)}}
		case wait:
			return outcome{kind: Held}
		}
		return outcome{kind: OneMoreRep, to: &Load{top, low + 1}}
	}
	if wait {
		return outcome{kind: Held}
	}
	if mixed {
		return outcome{kind: LevelSets, to: &Load{top, e.RepMin}}
	}
	next := g.heavier(e, top)
	if next == top {
		if low >= mostReps(e) {
			return outcome{kind: TopWeight}
		}
		return outcome{kind: TopWeight, to: &Load{top, min(mostReps(e), low+times)}}
	}
	jump := next / top
	needed := e.RepMax + extraReps(jump)
	if easy && jump <= easyJump {
		needed = e.RepMax
	}
	if low < needed {
		return outcome{kind: BuildReps, to: &Load{top, min(needed, low+times)}, nextWeight: next}
	}
	return outcome{kind: Increased, to: &Load{next, e.RepMin}}
}

// firstWeight is a careful guess for someone who has never done the lift.
func firstWeight(e Exercise, g Gear, level int) float64 {
	if e.IsBodyweight {
		return 0
	}
	part := []float64{0.6, 0.8, 1}[min(max(level, 0), 2)]
	return g.Fit(e, max(2, math.Round(e.DefaultWeight*part*2)/2))
}

func repeat(l Load, n int) []Load {
	out := make([]Load, n)
	for i := range out {
		out[i] = l
	}
	return out
}

// settled is for the first time someone does a lift from a guess, when they are still finding their weight.
// Only the last weight counts, as if every set was done with it. The guess they started from never comes back.
func settled(lift Lift) Lift {
	from, n := lift.Sets[len(lift.Sets)-1], len(lift.Sets)
	for n > 0 && lift.Sets[n-1].Weight == from.Weight {
		n--
	}
	if n == 0 {
		return lift
	}
	sets := slices.Clone(lift.Sets[n:])
	for len(sets) < len(lift.Sets) {
		sets = append(sets, from)
	}
	return Lift{sets, lift.Felt}
}

// NextTarget follows one exercise through someone's whole history, oldest first, and gives the next target.
// Because it starts from the workouts themselves, a late sync, an edit or a deleted workout can't leave a wrong target behind.
func NextTarget(e Exercise, g Gear, level int, history []Workout, answers []Answer) Target {
	t := Target{Outcome: FirstTime, Guess: !e.IsBodyweight, Goal: e.RepMin, Sets: repeat(Load{firstWeight(e, g, level), e.RepMin}, e.Sets)}
	var done []Lift         // every time this lift was done
	held, asked := false, 0 // asked: how many times it had been done when they last answered an easier offer

	eased := map[string]int{} // where the last lighter start after each workout is, because a longer break takes the place of a shorter one
	for i, a := range answers {
		if a.Kind == AnswerBreak && a.Accepted {
			eased[a.After] = i
		}
	}
	apply := func(i int, a Answer) {
		switch {
		case a.Kind == AnswerTarget && a.ExerciseID == e.ID:
			to := Load{a.Weight, a.Reps}
			if to.Reps == 0 {
				to.Reps = e.RepMin
			}
			if e.IsBodyweight {
				to.Weight, t.Goal = 0, to.Reps
			}
			t.Sets, t.From, t.AtTop, t.Guess = repeat(to, e.Sets), nil, false, false
		case a.Kind == AnswerUndo && a.ExerciseID == e.ID && t.From != nil:
			t.Sets, t.From = t.From, nil
			t.Goal = e.RepMin
			if e.IsBodyweight {
				t.Goal = t.Sets[0].Reps
			}
		case a.Kind == AnswerEasier && a.ExerciseID == e.ID:
			asked = len(done)
			if a.Accepted {
				t.Sets, t.From, t.AtTop = repeat(Load{a.Weight, a.Reps}, e.Sets), nil, false
				if e.IsBodyweight {
					t.Goal = a.Reps
				}
			}
		case a.Kind == AnswerBreak && a.Accepted && eased[a.After] == i:
			cut := 1 - float64(LighterPercent(a.DaysAway))/100
			reps := e.RepMin
			if e.IsBodyweight {
				reps = min(reps, t.Goal) // it may already have been made easier
			}
			t.Goal, t.From, t.AtTop = reps, nil, false
			sets := slices.Clone(t.Sets)
			for i, s := range sets {
				sets[i].Reps = reps
				if e.IsBodyweight {
					continue
				}
				aim := s.Weight * cut
				weight := math.Floor(aim/step(e)+1e-9) * step(e)
				if len(g.weights(e)) > 0 {
					weight = g.Fit(e, aim)
				}
				if weight > 0 && weight < s.Weight {
					sets[i].Weight = weight
				}
			}
			t.Sets = sets
		}
	}
	known := map[string]bool{}
	for _, w := range history {
		known[w.ID] = true
	}
	// An answer whose workout has gone only still matters if they chose a target themselves.
	for i, a := range answers {
		if a.After == "" || (!known[a.After] && a.Kind == AnswerTarget) {
			apply(i, a)
		}
	}
	for i := range history {
		w := &history[i]
		if lift, ok := w.Lifts[e.ID]; ok && len(lift.Sets) > 0 {
			if t.Guess {
				lift = settled(lift)
			}
			goal := e.RepMin
			if e.IsBodyweight {
				goal = lift.Sets[0].Target
			}
			got := earned(e, g, lift, goal, held)
			if len(lift.Sets) >= e.enough() { // a shorter day changes nothing
				held = got.kind == Held
			}
			logged := make([]Load, max(e.Sets, 1)) // planned sets that weren't logged repeat the last one
			for n := range logged {
				s := lift.Sets[min(n, len(lift.Sets)-1)]
				logged[n] = Load{s.Weight, s.Reps}
			}
			from := logged
			if e.IsBodyweight {
				from = repeat(Load{0, goal}, e.Sets)
			}
			t = Target{Outcome: got.kind, NextWeight: got.nextWeight, Goal: goal, Sets: from, Last: w, AtTop: got.kind == TopWeight || got.kind == TopReps}
			if got.to != nil {
				t.Sets, t.From = repeat(*got.to, e.Sets), from
				for i, s := range from { // a set that already had more reps keeps them
					if !e.IsBodyweight && s.Weight == got.to.Weight && got.kind != LevelSets {
						t.Sets[i].Reps = max(s.Reps, got.to.Reps)
					}
				}
				if e.IsBodyweight {
					t.Goal = got.to.Reps
				}
			}
			done = append(done, lift)
		}
		for i, a := range answers {
			if a.After == w.ID {
				apply(i, a)
			}
		}
	}
	if !e.IsBodyweight {
		sets := slices.Clone(t.Sets)
		for i := range sets {
			sets[i].Weight = g.Fit(e, sets[i].Weight)
		}
		t.Sets = sets
	}
	t.Easier, t.EasierOnce = easier(e, g, t, done[min(asked, len(done)):])
	return t
}

// easier offers a lighter target after falling short twice running, or once if it felt hard.
func easier(e Exercise, g Gear, t Target, since []Lift) (*Load, bool) {
	if len(since) == 0 {
		return nil, false
	}
	weight := t.Sets[0].Weight
	fellShort := func(l Lift) bool {
		return slices.ContainsFunc(l.Sets, func(s Set) bool {
			if e.IsBodyweight {
				return s.Reps < s.Target && s.Target <= t.Goal
			}
			return s.Reps < s.Target && s.Reps < e.RepMin && s.Weight <= weight
		})
	}
	last := since[len(since)-1]
	once := last.Felt == "hard" && fellShort(last)
	if !once && (len(since) < 2 || !fellShort(last) || !fellShort(since[len(since)-2])) {
		return nil, false
	}
	if e.IsBodyweight {
		least := last.Sets[0].Reps
		for _, s := range last.Sets {
			least = min(least, s.Reps)
		}
		return &Load{0, least}, once
	}
	for _, s := range last.Sets { // they may have gone down already, and still fallen short
		if s.Reps < s.Target && s.Reps < e.RepMin && s.Weight > 0 {
			weight = min(weight, s.Weight)
		}
	}
	if lighter := g.lighter(e, weight); lighter > 0 && lighter < weight {
		return &Load{lighter, e.RepMin}, once
	}
	return nil, false
}

// LighterPercent is how much lighter to start after a break.
func LighterPercent(daysAway int) int {
	if daysAway >= longBreak {
		return 20
	}
	return 10
}

// NextLabel is the workout due: the opposite of the last one finished.
func NextLabel(history []Workout) string {
	if len(history) == 0 {
		return "A"
	}
	return OtherLabel(history[len(history)-1].Label)
}

// Best is someone's strongest set of one exercise.
type Best struct {
	ExerciseID string
	Set        Load
	WorkoutID  string
	Date       string
}

// strength combines weight and reps with the Epley formula.
func strength(e Exercise, l Load) float64 {
	if e.IsBodyweight {
		return float64(l.Reps)
	}
	return l.Weight * (1 + float64(l.Reps)/30)
}

func strongest(e Exercise, lift Lift) Load {
	top := Load{lift.Sets[0].Weight, lift.Sets[0].Reps}
	for _, s := range lift.Sets[1:] {
		if l := (Load{s.Weight, s.Reps}); strength(e, l) > strength(e, top) {
			top = l
		}
	}
	return top
}

// NewBest is a best set in one workout, and the one it beat.
type NewBest struct{ Now, Before Best }

// Bests gives the best set for each exercise, and the new bests of each workout.
// The first time doing a lift doesn't count as a new best.
func Bests(history []Workout) (map[string]Best, map[string][]NewBest) {
	best, fresh := map[string]Best{}, map[string][]NewBest{}
	for _, w := range history {
		for _, e := range built.Exercises { // in catalogue order, so answers never shuffle
			lift, ok := w.Lifts[e.ID]
			if !ok || len(lift.Sets) == 0 {
				continue
			}
			top := strongest(e, lift)
			before, had := best[e.ID]
			if had && strength(e, top) <= strength(e, before.Set) {
				continue
			}
			now := Best{e.ID, top, w.ID, w.Date}
			if had {
				fresh[w.ID] = append(fresh[w.ID], NewBest{now, before})
			}
			best[e.ID] = now
		}
	}
	return best, fresh
}
