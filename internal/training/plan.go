package training

import (
	"cmp"
	"fmt"
	"math"
	"slices"
	"time"
)

// Where a plan came from.
const (
	Standard = "standard"
	Rules    = "rules"
)

type goal struct{ repMin, repMax, restSec int }

// goals give the reps and rest for lifts with weights.
var goals = map[string]goal{
	"get_stronger": {6, 10, 90},
	"stay_fit":     {8, 12, 60},
	"lose_weight":  {12, 15, 45},
}

// What people can choose from.
var (
	Goals          = []string{"get_stronger", "lose_weight", "stay_fit"}
	PlanMinutes    = []int{15, 30, 45, 60}
	WorkoutsAWeek  = []int{2, 3, 4}
	LeaveOuts      = []string{"lunge", "overhead", "floor"}
	mostExercises  = map[int]int{15: 3, 30: 5, 45: 6, 60: 8}
	secondsByLevel = []int{20, 30, 45} // for holds
	// moveOrder is the order movements are added in. Short workouts stop early.
	moveOrder = map[string][]string{
		"A": {"squat", "push", "pull", "core", "push", "hinge", "pull", "lunge"},
		"B": {"hinge", "push", "pull", "core", "lunge", "pull", "push", "squat"},
	}
)

const (
	fewestExercises = 3
	tries           = 20 // how many plans to make when looking for a different one
	reviewDays      = 42 // steady training this long: offer new workouts
	levelUpWorkouts = 12
	coreRestSec     = 45
	shortRestSec    = 60 // the longest rest in a 15-minute workout
	fewestSets      = 2
	fewestWhenShort = 2 // exercises, on a day with little time
)

// PlanInputs are the answers a plan is made from.
type PlanInputs struct {
	Goal      string
	Level     int
	Minutes   int
	Days      int      // workouts a week
	LeaveOut  []string // see LeaveOuts
	Equipment []string
	// BodyweightOnly is for someone who has equipment but won't use it now. Equipment is then empty.
	BodyweightOnly bool
	// Hidden are the exercises they never want to see. This is theirs now, not something a plan was made with, so it isn't saved with it.
	Hidden []string
}

// refuses reports whether they asked not to do an exercise.
func (in PlanInputs) refuses(e Exercise) bool {
	return leftOut(e, in.LeaveOut) || slices.Contains(in.Hidden, e.ID)
}

// Slot is one exercise in a plan.
type Slot struct {
	ExerciseID string
	Sets       int
}

// Plan is someone's two workouts, and what they were made for.
type Plan struct {
	PlanInputs
	Source   string
	MadeAt   time.Time // zero for the standard workouts someone started with
	KeptAt   time.Time // when they last chose to keep these after a review
	Workouts map[string][]Slot
	Earned   []string // what they do one step above their level, after having nothing left to go up to. Not saved
}

// StandardPlan is what everyone starts with.
func StandardPlan() Plan {
	p := Plan{Source: Standard, PlanInputs: PlanInputs{Goal: "stay_fit", Minutes: 30, Days: 3, LeaveOut: []string{}, Equipment: []string{"dumbbells", "chair"}}, Workouts: map[string][]Slot{}}
	for _, label := range Labels {
		for _, e := range Planned(label) {
			p.Workouts[label] = append(p.Workouts[label], Slot{e.ID, e.Sets})
		}
	}
	return p
}

// tune fits an exercise to the goal. Bodyweight, band and light exercises keep their own reps.
func (p Plan) tune(e Exercise, sets int) Exercise {
	if p.Source == Standard {
		return e
	}
	g := goals[p.Goal]
	switch {
	case e.Unit == "seconds" && !e.KeepsOwnReps:
		e.RepMin, e.RepMax = secondsByLevel[p.Level], secondsByLevel[p.Level]
	case !e.IsBodyweight && !e.KeepsOwnReps:
		e.RepMin, e.RepMax = g.repMin, g.repMax
	}
	e.Sets, e.RestSec = sets, g.restSec
	if e.Movement == "core" {
		e.RestSec = coreRestSec
	}
	if p.Minutes == 15 {
		e.RestSec = min(shortRestSec, e.RestSec)
	}
	return e
}

// Beside gives an exercise from someone else's workout to the person training with them: as many sets, but reps for their own goal,
// because that is what their weights are for.
func (p Plan) Beside(e Exercise) Exercise {
	own := p.Shape(exercises[e.ID], e.Sets, nil)
	own.Sets, own.fullSets = e.Sets, min(own.fullSets, e.Sets)
	return own
}

// Swaps are lasting swaps: workout, planned exercise, the one used instead.
type Swaps map[string]map[string]string

func (s Swaps) doing(label, id string) string {
	if to := s[label][id]; to != "" {
		if _, known := ExerciseByID(to); known {
			return to
		}
	}
	return id
}

// Sound leaves out swaps that would put one exercise in a workout twice. Its sets couldn't be told apart.
func (p Plan) Sound(swaps Swaps) Swaps {
	out := Swaps{}
	for _, label := range Labels {
		out[label] = map[string]string{}
		for planned, use := range swaps[label] {
			out[label][planned] = use
		}
		for again := true; again; { // taking one swap back can bring another exercise in twice
			again = false
			seen := map[string]string{} // what is done, and the place it is done in
			for _, s := range p.Workouts[label] {
				id := out.doing(label, s.ExerciseID)
				first, twice := seen[id]
				if seen[id] = s.ExerciseID; !twice {
					continue
				}
				if id == s.ExerciseID {
					delete(out[label], first)
				} else {
					delete(out[label], s.ExerciseID)
				}
				again = true
				break
			}
		}
	}
	return out
}

// Shape is an exercise with the sets, reps and rest it has in this plan.
func (p Plan) Shape(e Exercise, sets int, swaps Swaps) Exercise {
	e = p.tune(e, sets)
	// An exercise in both workouts can have fewer sets in one. Doing all of those counts there too.
	e.fullSets = e.Sets
	for _, label := range Labels {
		for _, s := range p.Workouts[label] {
			if swaps.doing(label, s.ExerciseID) == e.ID {
				e.fullSets = min(e.fullSets, s.Sets)
			}
		}
	}
	return e
}

// Workout lists a workout's exercises as planned, and as done after any lasting swaps.
func (p Plan) Workout(label string, swaps Swaps) (plan, doing []Exercise) {
	for _, s := range p.Workouts[label] {
		planned, _ := ExerciseByID(s.ExerciseID)
		now, _ := ExerciseByID(swaps.doing(label, s.ExerciseID))
		plan, doing = append(plan, p.Shape(planned, s.Sets, swaps)), append(doing, p.Shape(now, s.Sets, swaps))
	}
	return plan, doing
}

// Name is what people see for one of the workouts.
func (p Plan) Name(label string, swaps Swaps) string {
	_, mine := p.Workout(label, swaps)
	_, other := p.Workout(OtherLabel(label), swaps)
	return WorkoutName(mine, other)
}

// Find shapes any exercise: as they do it now, or as it would be in the slot it could fill.
func (p Plan) Find(e Exercise, swaps Swaps) Exercise {
	fits := []func(label string, s Slot) bool{
		func(label string, s Slot) bool { return swaps.doing(label, s.ExerciseID) == e.ID },
		func(_ string, s Slot) bool { return s.ExerciseID == e.ID },
		func(_ string, s Slot) bool { return exercises[s.ExerciseID].Movement == e.Movement },
	}
	for _, fit := range fits {
		for _, label := range Labels {
			for _, s := range p.Workouts[label] {
				if fit(label, s) {
					return p.Shape(e, s.Sets, swaps)
				}
			}
		}
	}
	return p.Shape(e, e.Sets, swaps)
}

// Doing lists the IDs of everything they do now, in both workouts.
func (p Plan) Doing(swaps Swaps) []string {
	var ids []string
	for _, label := range Labels {
		for _, s := range p.Workouts[label] {
			ids = append(ids, swaps.doing(label, s.ExerciseID))
		}
	}
	return ids
}

// Minutes is a rough length for one person, without the warm-up.
func Minutes(workout []Exercise) int { return int(math.Round(float64(totalSeconds(workout)) / 60)) }

func totalSeconds(workout []Exercise) int {
	sum := 0
	for _, e := range workout {
		sum += Seconds(e)
	}
	return sum
}

func suits(e Exercise, in PlanInputs) bool {
	return e.Level <= in.Level && len(Gear{Items: in.Equipment}.Missing(e)) == 0 && !in.refuses(e)
}

func leftOut(e Exercise, tags []string) bool {
	return slices.ContainsFunc(e.LeaveOutTags, func(tag string) bool { return slices.Contains(tags, tag) })
}

// jitter is a repeatable shuffle, so each turn gives a different plan and the same turn always gives the same one.
func jitter(id string, turn int) float64 {
	h := 7
	for _, c := range fmt.Sprintf("%s%d", id, turn) {
		h = (h*31 + int(c)) % 9973
	}
	return float64(h%100) / 100
}

// MakePlan builds two workouts by fixed rules. Turn 0 keeps the exercises they do now where it can; other turns mix them up.
// added is equipment their workouts don't use yet. Run Check on the result before showing it.
func MakePlan(in PlanInputs, added, now []string, turn int) Plan {
	p := makePlan(in, added, now, turn, false)
	if min(len(p.Workouts["A"]), len(p.Workouts["B"])) < fewestExercises {
		return makePlan(in, added, now, turn, true)
	}
	return p
}

// makePlan with quick leaves out exercises so long that three of them wouldn't fit.
func makePlan(in PlanInputs, added, now []string, turn int, quick bool) Plan {
	p := Plan{PlanInputs: in, Source: Rules, Workouts: map[string][]Slot{}}
	most := mostExercises[in.Minutes]
	var usable []Exercise
	for _, e := range built.Exercises {
		if suits(e, in) && (!quick || Seconds(p.tune(e, 2))*fewestExercises <= in.Minutes*60) {
			usable = append(usable, e)
		}
	}
	firm := slices.ContainsFunc(usable, func(e Exercise) bool { return e.mainly("chest") && !e.Gentle })
	chest := func(e Exercise) bool { return e.mainly("chest") && !(firm && e.Gentle) }
	var taken []string
	for _, label := range Labels {
		var slots []Slot
		fits := func() bool {
			sum := 0
			for _, s := range slots {
				sum += Seconds(p.tune(exercises[s.ExerciseID], s.Sets))
			}
			return sum <= in.Minutes*60
		}
		// workFor is how many sets, in both workouts so far, there are for the main muscle of this exercise that has had the least.
		workFor := func(id string) float64 {
			least := math.Inf(1)
			for _, m := range exercises[id].Muscles {
				if m.Sets == 1 {
					least = min(least, setsFor(m.Muscle, p.Workouts["A"], slots))
				}
			}
			return least
		}
		// lifts is how many exercises, in both workouts so far, are mainly for this muscle.
		lifts := func(muscle string) int {
			n := 0
			for _, s := range slices.Concat(p.Workouts["A"], slots) {
				if exercises[s.ExerciseID].mainly(muscle) {
					n++
				}
			}
			return n
		}
		score := func(e Exercise) float64 {
			points := 2.5
			if e.IsBodyweight {
				points = 0
				if e.Uses("band") {
					points = 1.5
				}
			}
			if e.Level > 0 {
				points++
				if e.Level == in.Level {
					points += 0.5
				}
				// At the middle level, only about half of a workout should be harder exercises.
				harder := 0
				for _, s := range slots {
					harder += min(1, exercises[s.ExerciseID].Level)
				}
				if in.Level == 1 && harder >= most/2 {
					points -= 5
				}
			}
			bonus := 0.0
			for _, item := range e.Equipment {
				if !slices.Contains(added, item) {
					continue
				}
				bonus = max(bonus, 2)
				if !slices.ContainsFunc(slots, func(s Slot) bool { return exercises[s.ExerciseID].Uses(item) }) {
					bonus = 9 // enough to win over any exercise they do now
				}
			}
			points += bonus
			if e.Gentle {
				points -= 6 // so a lift with weights can come twice before one of these
			}
			if slices.Contains(taken, e.ID) {
				points -= 7
			}
			if !e.Gentle && workFor(e.ID) == 0 {
				points += 2 // a muscle nothing else has worked yet
			}
			// Chest and shoulders take turns, or lifts with weights for the shoulders would fill every place.
			if chest(e) && lifts("chest") <= lifts("shoulders") || !e.Gentle && e.mainly("shoulders") && lifts("shoulders") < lifts("chest") {
				points += 9
			}
			switch {
			case turn > 0:
				mixed := float64(jitter(e.ID, turn) * 6) // the conversion stops arm64 from rounding differently
				points += mixed
			case slices.Contains(now, e.ID):
				points += 4
			}
			return points
		}
		for _, movement := range moveOrder[label] {
			if len(slots) >= most {
				break
			}
			best, top := "", 0.0
			for _, e := range usable {
				if e.Movement != movement || slices.ContainsFunc(slots, func(s Slot) bool { return s.ExerciseID == e.ID }) {
					continue
				}
				if s := score(e); best == "" || s > top {
					best, top = e.ID, s
				}
			}
			if best == "" {
				continue
			}
			slots = append(slots, Slot{best, fewestSets})
			if !fits() {
				slots = slots[:len(slots)-1]
			}
		}
		// Spend what time is left on extra sets. Each one goes to the exercise whose main muscles have had the least work.
		full := make([]bool, len(slots))
		for {
			next, least := -1, 0.0
			for i, s := range slots {
				if full[i] || s.Sets >= MostSets(in.Level) {
					continue
				}
				if work := workFor(s.ExerciseID); next < 0 || work < least {
					next, least = i, work
				}
			}
			if next < 0 {
				break
			}
			if slots[next].Sets++; !fits() {
				slots[next].Sets--
				full[next] = true
			}
		}
		slices.SortStableFunc(slots, func(a, b Slot) int {
			return cmp.Compare(order(exercises[a.ExerciseID].Movement == "core"), order(exercises[b.ExerciseID].Movement == "core"))
		})
		for _, s := range slots {
			taken = append(taken, s.ExerciseID)
		}
		p.Workouts[label] = slots
	}
	return p
}

// setsFor adds up the sets for one muscle.
func setsFor(muscle string, workouts ...[]Slot) float64 {
	sum := 0.0
	for _, slots := range workouts {
		for _, s := range slots {
			for _, m := range exercises[s.ExerciseID].Muscles {
				if m.Muscle == muscle {
					sum += float64(s.Sets) * m.Sets
				}
			}
		}
	}
	return sum
}

// ShorterWays lists ways to do less of a workout on a day with little time, the ones that keep most first. Each gives the
// sets for every exercise in order, 0 to leave it out. Sets go before exercises, and the last exercises go first.
func ShorterWays(workout []Exercise) [][]int {
	ways := [][]int{}
	for keep := len(workout); keep >= fewestWhenShort; keep-- {
		sets := make([]int, len(workout))
		for i, e := range workout[:keep] {
			sets[i] = e.Sets
		}
		if keep < len(workout) {
			ways = append(ways, slices.Clone(sets))
		}
		for {
			last := 0
			for i, n := range sets {
				if n >= sets[last] {
					last = i
				}
			}
			if sets[last] <= fewestSets {
				break
			}
			sets[last]--
			ways = append(ways, slices.Clone(sets))
		}
	}
	return ways
}

// MostSets is the most sets of one exercise at a level.
func MostSets(level int) int {
	if level == 0 {
		return 3
	}
	return 4
}

// Fault is one thing wrong with a plan.
type Fault struct {
	Label string
	At    int // place in the workout, or -1 for all of it
	Why   string
}

// Check says what is wrong with a plan. Every plan must pass before anyone sees or saves it, whoever made it.
func (p Plan) Check() []Fault {
	var wrong []Fault
	for _, label := range Labels {
		slots, before := p.Workouts[label], len(wrong)
		if len(slots) < fewestExercises {
			wrong = append(wrong, Fault{label, -1, "A workout needs at least 3 exercises."})
		}
		seen, list := map[string]bool{}, []Exercise{}
		for i, s := range slots {
			e, known := ExerciseByID(s.ExerciseID)
			for _, rule := range []struct {
				broken bool
				why    string
			}{
				{!known, "There is no exercise with that ID."},
				{seen[s.ExerciseID], "This exercise is in the workout twice."},
				{known && len(Gear{Items: p.Equipment}.Missing(e)) > 0, "This needs equipment you haven't got."},
				{known && e.Level > p.Level && !(e.Level == p.Level+1 && slices.Contains(p.Earned, e.ID)), "This is above the chosen experience."},
				{known && leftOut(e, p.LeaveOut), "This is something you asked to leave out."},
				{slices.Contains(p.Hidden, s.ExerciseID), "You asked never to see this exercise."},
				{s.Sets < fewestSets || s.Sets > MostSets(p.Level), fmt.Sprintf("Use 2 to %d sets.", MostSets(p.Level))},
			} {
				if rule.broken {
					wrong = append(wrong, Fault{label, i, rule.why})
				}
			}
			seen[s.ExerciseID] = true
			list = append(list, p.tune(e, s.Sets))
		}
		if len(wrong) == before && totalSeconds(list) > p.Minutes*60 {
			wrong = append(wrong, Fault{label, -1, "This takes longer than the chosen time."})
		}
	}
	return wrong
}

// CanAdd lists the exercises that suit someone and aren't in the workout yet.
func (p Plan) CanAdd(label string) []string {
	ids := []string{}
	for _, e := range built.Exercises {
		if suits(e, p.PlanInputs) && !slices.ContainsFunc(p.Workouts[label], func(s Slot) bool { return s.ExerciseID == e.ID }) {
			ids = append(ids, e.ID)
		}
	}
	return ids
}

// LongerMinutes is the shortest choice of time that makes a plan good, for one that is only too long. 0 means there is none.
func (p Plan) LongerMinutes() int {
	now := p.Minutes
	for _, p.Minutes = range PlanMinutes {
		if p.Minutes > now && len(p.Check()) == 0 {
			return p.Minutes
		}
	}
	return 0
}

// Replaced is an exercise that made way for another.
type Replaced struct{ Label, ExerciseID, Use string }

// WithoutHidden swaps out the exercises someone never wants to see. It gives new lasting swaps, what changed, and
// the exercises that stay because nothing else can take their place.
func (p Plan) WithoutHidden(swaps Swaps, g Gear, level int) (Swaps, []Replaced, []string) {
	out, changed, stuck := Swaps{}, []Replaced{}, []string{}
	for _, label := range Labels {
		out[label] = map[string]string{}
		for planned, use := range swaps[label] {
			out[label][planned] = use
		}
		for _, s := range p.Workouts[label] {
			id := out.doing(label, s.ExerciseID)
			if !slices.Contains(p.Hidden, id) {
				continue
			}
			planned := exercises[s.ExerciseID]
			_, doing := p.Workout(label, out)
			use := ""
			if id != planned.ID && !p.refuses(planned) && len(g.Missing(planned)) == 0 && !slices.ContainsFunc(doing, func(e Exercise) bool { return e.ID == planned.ID }) {
				use = planned.ID
			} else if list := g.Alternatives(planned, level, p.PlanInputs, doing); len(list) > 0 {
				use = list[0].ExerciseID
			}
			if use == "" {
				stuck = append(stuck, id)
				continue
			}
			if out[label][planned.ID] = use; use == planned.ID {
				delete(out[label], planned.ID)
			}
			changed = append(changed, Replaced{label, id, use})
		}
	}
	return out, changed, stuck
}

// sameExercises reports whether two plans have the same exercises in each workout.
func sameExercises(a, b Plan) bool {
	for _, label := range Labels {
		ids := func(p Plan) []string {
			var out []string
			for _, s := range p.Workouts[label] {
				out = append(out, s.ExerciseID)
			}
			slices.Sort(out)
			return out
		}
		if !slices.Equal(ids(a), ids(b)) {
			return false
		}
	}
	return true
}

// AnotherPlan looks for a plan with other exercises than the one from this turn. False means there is no other.
func AnotherPlan(in PlanInputs, added, now []string, turn int) (Plan, int, bool) {
	was := MakePlan(in, added, now, turn)
	for next := turn + 1; next <= turn+tries; next++ {
		if p := MakePlan(in, added, now, next); len(p.Check()) == 0 && !sameExercises(p, was) {
			return p, next, true
		}
	}
	return was, turn, false
}

// FreshPlan makes workouts that differ from the ones they do now. When they move up a level it looks for one with
// something harder in each workout, but no more than half of it.
func FreshPlan(in PlanInputs, added, now []string, current Plan, movingUp bool) (Plan, int, bool) {
	type made struct {
		plan Plan
		turn int
	}
	var all []made
	for turn := 1; turn <= tries; turn++ {
		if p := MakePlan(in, added, now, turn); len(p.Check()) == 0 && !sameExercises(p, current) {
			all = append(all, made{p, turn})
		}
	}
	if len(all) == 0 {
		return Plan{}, 0, false
	}
	harder := func(p Plan, label string) int {
		n := 0
		for _, s := range p.Workouts[label] {
			if exercises[s.ExerciseID].Level == in.Level {
				n++
			}
		}
		return n
	}
	pick := 0
	if movingUp {
		balanced := func(m made) bool {
			return !slices.ContainsFunc(Labels, func(label string) bool {
				n := harder(m.plan, label)
				return n == 0 || n*2 > len(m.plan.Workouts[label])
			})
		}
		some := func(m made) bool { return harder(m.plan, "A")+harder(m.plan, "B") > 0 }
		if at := slices.IndexFunc(all, balanced); at >= 0 {
			pick = at
		} else if at := slices.IndexFunc(all, some); at >= 0 {
			pick = at
		}
	}
	return all[pick].plan, all[pick].turn, true
}

// AddedEquipment lists what they have that their workouts weren't made for. usableOnly leaves out what no exercise could use,
// going by their level and what they leave out.
func (p Plan) AddedEquipment(items []string, level int, usableOnly bool) []string {
	added, in := []string{}, p.PlanInputs
	in.Level, in.Equipment = level, items
	for _, item := range items {
		uses := func(e Exercise) bool { return e.Uses(item) && suits(e, in) }
		if !slices.Contains(p.Equipment, item) && (!usableOnly || slices.ContainsFunc(built.Exercises, uses)) {
			added = append(added, item)
		}
	}
	return added
}

// Carry keeps the weights and reps someone has reached when their workouts change. Each lift they have a target for gets
// an answer that sets it again, because the new plan may have other sets and reps than the ones it was reached with.
// Bodyweight workouts leave lifts with weights alone, so they are just as they were when someone goes back to them.
func Carry(from, to Plan, swaps Swaps, g Gear, level int, history []Workout, answers []Answer) []Answer {
	after, own := reached(history, answers)
	var out []Answer
	for _, e := range built.Exercises {
		if !own[e.ID] || (to.BodyweightOnly && !e.IsBodyweight) {
			continue
		}
		was, will := from.Find(e, swaps), to.Find(e, nil)
		t := NextTarget(was, g, level, history, answers)
		a := Answer{Kind: AnswerTarget, ExerciseID: e.ID, After: after, Accepted: true}
		switch {
		case !e.IsBodyweight:
			var last Lift
			if t.Last != nil {
				last = t.Last.Lifts[e.ID]
			}
			a.Weight = g.forReps(e, last, t.Sets[0].Weight, will.RepMin) // with no reps, it starts at the bottom of the range
			if was.RepMin == will.RepMin && was.RepMax == will.RepMax && a.Weight == t.Sets[0].Weight {
				a.Reps = fewest(t.Sets)
			}
		case t.Goal < was.RepMin: // it was made easier, so it stays easier
			a.Reps = t.Goal
		default:
			a.Reps = max(will.RepMin, t.Goal)
		}
		out = append(out, a)
	}
	return out
}

// reached lists the lifts someone has a target for, and their latest workout.
func reached(history []Workout, answers []Answer) (after string, own map[string]bool) {
	own = map[string]bool{}
	for _, w := range history {
		after = w.ID
		for id := range w.Lifts {
			own[id] = true
		}
	}
	for _, a := range answers {
		if a.Kind == AnswerTarget {
			own[a.ExerciseID] = true
		}
	}
	return after, own
}

func fewest(sets []Load) int {
	reps := sets[0].Reps
	for _, s := range sets {
		reps = min(reps, s.Reps)
	}
	return reps
}

// SamePlates keeps the plates on every dumbbell lift when someone corrects the weight of the bar. Only the number was wrong.
func SamePlates(p Plan, swaps Swaps, was, now Gear, level int, history []Workout, answers []Answer) []Answer {
	if was.Plates == nil || now.Plates == nil || was.Plates.BarKg == now.Plates.BarKg {
		return nil
	}
	after, own := reached(history, answers)
	var out []Answer
	for _, e := range built.Exercises {
		if !own[e.ID] || !e.Uses("dumbbells") {
			continue
		}
		sets := NextTarget(p.Find(e, swaps), was, level, history, answers).Sets
		end := was.PlatesPerEnd(e, sets[0].Weight)
		for _, load := range now.loads {
			if end != nil && slices.Equal(load.End, end) {
				out = append(out, Answer{Kind: AnswerTarget, ExerciseID: e.ID, After: after, Accepted: true, Weight: load.Kg, Reps: fewest(sets)})
			}
		}
	}
	return out
}

// Review is an offer of new workouts after six steady weeks.
type Review struct {
	Weeks     int
	Workouts  int
	NextLevel int  // 0 when it is too soon to move up
	Harder    bool // the next level has exercises they could do
}

// Review looks at the current stretch of training, without a break of two weeks. It gives nil when there is nothing to offer.
func (p Plan) Review(history []Workout, swaps Swaps, items []string, level int, now time.Time, zone *time.Location) *Review {
	day := func(date string) time.Time { t, _ := time.Parse(time.DateOnly, date); return t }
	local := func(t time.Time) time.Time {
		if t.IsZero() {
			return time.Time{}
		}
		return day(t.In(zone).Format(time.DateOnly))
	}
	days := func(from, to time.Time) int { return int(to.Sub(from).Hours() / 24) }
	n, today := len(history), local(now)
	if n == 0 || days(day(history[n-1].Date), today) >= BreakDays {
		return nil
	}
	first := n - 1
	for first > 0 && days(day(history[first-1].Date), day(history[first].Date)) < BreakDays {
		first--
	}
	since := day(history[first].Date)
	if made := local(p.MadeAt); made.After(since) {
		since = made
	}
	if days(since, today) < reviewDays || (!p.KeptAt.IsZero() && days(local(p.KeptAt), today) < reviewDays) {
		return nil
	}
	var done []Workout
	for _, w := range history {
		if !day(w.Date).Before(since) {
			done = append(done, w)
		}
	}
	r := Review{Weeks: days(since, today) / 7, Workouts: len(done)}
	lifts := p.Doing(swaps)
	slices.Sort(lifts)
	lifts = slices.Compact(lifts)
	better := 0
	for _, id := range lifts {
		var each []float64
		for _, w := range done {
			if lift := w.Lifts[id]; len(lift.Sets) > 0 {
				each = append(each, strength(exercises[id], strongest(exercises[id], lift)))
			}
		}
		if len(each) > 1 && each[len(each)-1] > each[0] {
			better++
		}
	}
	if level < 2 && len(done) >= levelUpWorkouts && better*2 >= len(lifts) {
		r.NextLevel = level + 1
		in := p.PlanInputs
		in.Level, in.Equipment = level+1, items
		r.Harder = slices.ContainsFunc(built.Exercises, func(e Exercise) bool { return e.Level == level+1 && suits(e, in) })
	}
	return &r
}
