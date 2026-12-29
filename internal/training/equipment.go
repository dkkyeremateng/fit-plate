package training

import (
	"cmp"
	"math"
	"slices"
	"strings"
)

const (
	dumbbellStep   = 0.5 // kg, when someone hasn't listed their weights
	kettlebellStep = 4.0
	secondsPerSwap = 15 // to hand over a shared pair
)

// Plates is a number of plates of one size.
type Plates struct {
	Kg       float64
	Quantity int
}

// PlateSet is the plates for one pair of dumbbells. BarKg includes both collars.
type PlateSet struct {
	BarKg     float64
	MaxPerEnd int
	Plates    []Plates
}

// HomeSet is what a new account starts with: one pair of spin-lock dumbbells with 39 kg of plates.
func HomeSet() PlateSet {
	return PlateSet{BarKg: 0.5, MaxPerEnd: 4, Plates: []Plates{{3, 8}, {2.5, 4}, {1.25, 4}}}
}

// PlateLoad is a weight both dumbbells can be loaded to at once.
type PlateLoad struct {
	Kg  float64
	End []float64 // plates on each end, heaviest first
}

func round2(x float64) float64 { return math.Round(x*100) / 100 }

// Loads lists every weight the set can make with both dumbbells the same, lightest first.
// When several mixes give one weight, it keeps the one with the fewest plates.
func (s PlateSet) Loads() []PlateLoad {
	sizes := slices.Clone(s.Plates)
	slices.SortStableFunc(sizes, func(a, b Plates) int { return cmp.Compare(b.Kg, a.Kg) })
	ends := [][]float64{{}}
	for _, p := range sizes {
		var next [][]float64
		for _, end := range ends {
			for n := 0; n <= p.Quantity/4 && len(end)+n <= s.MaxPerEnd; n++ { // four ends share the plates
				more := slices.Clone(end)
				for range n {
					more = append(more, p.Kg)
				}
				next = append(next, more)
			}
		}
		ends = next
	}
	best := map[float64][]float64{}
	for _, end := range ends {
		if len(end) == 0 {
			continue
		}
		sum := 0.0
		for _, kg := range end {
			sum += kg
		}
		kg := round2(s.BarKg + 2*sum)
		if had, ok := best[kg]; !ok || len(end) < len(had) {
			best[kg] = end
		}
	}
	loads := make([]PlateLoad, 0, len(best))
	for kg, end := range best {
		loads = append(loads, PlateLoad{kg, end})
	}
	slices.SortFunc(loads, func(a, b PlateLoad) int { return cmp.Compare(a.Kg, b.Kg) })
	return loads
}

// Gear is what someone has to train with. Empty weight lists mean even steps.
type Gear struct {
	Items       []string
	Dumbbells   []float64 // lightest first
	Kettlebells []float64
	Plates      *PlateSet // nil for fixed or dial dumbbells. Set it with UsePlates
	loads       []PlateLoad
}

// UsePlates switches to plate-loaded dumbbells and works out every weight they can be.
func (g *Gear) UsePlates(set PlateSet) {
	g.Plates, g.loads, g.Dumbbells = &set, set.Loads(), []float64{}
	for _, load := range g.loads {
		g.Dumbbells = append(g.Dumbbells, load.Kg)
	}
}

// Loads lists the plates for every weight. It is empty without plates.
func (g Gear) Loads() []PlateLoad { return g.loads }

// Missing lists the equipment an exercise needs that isn't here.
func (g Gear) Missing(e Exercise) []string {
	missing := []string{}
	for _, item := range e.Equipment {
		if !slices.Contains(g.Items, item) {
			missing = append(missing, item)
		}
	}
	return missing
}

func (g Gear) weights(e Exercise) []float64 {
	if e.Uses("kettlebell") {
		return g.Kettlebells
	}
	return g.Dumbbells
}

func step(e Exercise) float64 {
	if e.Uses("kettlebell") {
		return kettlebellStep
	}
	return dumbbellStep
}

// Fit gives the nearest weight they have that isn't heavier, or their lightest.
func (g Gear) Fit(e Exercise, kg float64) float64 {
	own := g.weights(e)
	if len(own) == 0 {
		return kg
	}
	fit := own[0]
	for _, w := range own {
		if w <= kg {
			fit = w
		}
	}
	return fit
}

// forReps gives a lighter weight when these reps are far more than what they last did says they can do with this one,
// by the same formula as personal bests. A rep or two too many changes nothing.
func (g Gear) forReps(e Exercise, last Lift, weight float64, reps int) float64 {
	can := math.Inf(1)
	for _, s := range last.Sets {
		can = min(can, strength(e, Load{s.Weight, s.Reps}))
	}
	if can >= strength(e, Load{weight, reps - 2}) {
		return weight
	}
	aim := can / (1 + float64(reps)/30)
	if len(g.weights(e)) == 0 {
		return max(step(e), math.Floor(aim/step(e)+1e-9)*step(e))
	}
	// The nearest they have. With few plates, the next one down can be far too light.
	low := g.Fit(e, aim)
	if up := g.heavier(e, low); up <= weight && up/aim < aim/low {
		return up
	}
	return low
}

// CanLoad reports whether they can set this exact weight.
func (g Gear) CanLoad(e Exercise, kg float64) bool {
	own := g.weights(e)
	return len(own) == 0 || slices.Contains(own, kg)
}

func (g Gear) heavier(e Exercise, kg float64) float64 {
	own := g.weights(e)
	if len(own) == 0 {
		return math.Round((kg+step(e))*10) / 10
	}
	for _, w := range own {
		if w > kg {
			return w
		}
	}
	return kg
}

func (g Gear) lighter(e Exercise, kg float64) float64 {
	own := g.weights(e)
	if len(own) == 0 {
		return max(0, math.Round((kg-step(e))*10)/10)
	}
	for _, w := range slices.Backward(own) {
		if w < kg {
			return w
		}
	}
	return kg
}

// PlatesPerEnd gives the plates that make this weight, or nil when no plates are used.
func (g Gear) PlatesPerEnd(e Exercise, kg float64) []float64 {
	if g.Plates == nil || !e.Uses("dumbbells") {
		return nil
	}
	for _, load := range g.loads {
		if load.Kg == kg {
			return load.End
		}
	}
	return nil
}

// EasySet picks a light set of 8 to do before a weighted lift, about 60% of the planned weight.
// With plates it only uses a load that can be built up without taking any off. It gives 0 when nothing fits.
func (g Gear) EasySet(e Exercise, kg float64) float64 {
	if e.IsBodyweight {
		return 0
	}
	own := g.weights(e)
	if len(own) == 0 {
		return math.Floor(kg*0.6/step(e)) * step(e)
	}
	full, light := g.PlatesPerEnd(e, kg), 0.0
	for _, w := range own {
		if w <= kg*0.65 && (full == nil || contains(full, g.PlatesPerEnd(e, w))) {
			light = w
		}
	}
	return light
}

func contains(full, part []float64) bool {
	left := slices.Clone(full)
	for _, kg := range part {
		at := slices.Index(left, kg)
		if at < 0 {
			return false
		}
		left = slices.Delete(left, at, at+1)
	}
	return true
}

// EasySetFor says which exercises in a workout get an easy set: the first weighted leg lift and the first weighted upper-body lift.
func EasySetFor(workout []Exercise) map[string]bool {
	first := map[string]bool{}
	seen := map[bool]bool{}
	for _, e := range workout {
		legs := slices.Contains([]string{"squat", "hinge", "lunge"}, e.Movement)
		if !e.IsBodyweight && e.Movement != "core" && !seen[legs] {
			seen[legs] = true
			first[e.ID] = true
		}
	}
	return first
}

// How two people share one person's equipment.
const (
	ShareEach   = "each"   // one dumbbell or none each, so both lift at the same time
	ShareTurns  = "turns"  // swap after every set, because nothing needs reloading
	ShareBlocks = "blocks" // one person finishes all their sets, then the plates are changed once
)

// Sharing picks the quickest way for two people to share, given both of their weights.
func (g Gear) Sharing(e Exercise, mine, theirs float64) string {
	var main []string
	for _, item := range e.Equipment {
		if item != "chair" {
			main = append(main, item)
		}
	}
	switch {
	case len(main) == 0, main[0] == "dumbbells" && e.OneDumbbell:
		return ShareEach
	case main[0] != "dumbbells", g.Plates == nil, mine == theirs:
		return ShareTurns
	}
	return ShareBlocks
}

// Seconds is a rough length for one person: 4 seconds a rep, the rests, and a minute to set up.
func Seconds(e Exercise) int {
	work := e.RepMax * 4
	if e.PerSide != "" {
		work *= 2
	}
	if e.Unit == "seconds" {
		work = e.RepMax
	}
	return e.Sets*work + (e.Sets-1)*e.RestSec + 60
}

// SecondsShared is the same for two people sharing.
func SecondsShared(e Exercise, sharing string) int {
	alone := Seconds(e)
	switch sharing {
	case ShareBlocks:
		return alone*2 + 60
	case ShareTurns:
		return (alone-60-(e.Sets-1)*e.RestSec)*2 + e.Sets*2*secondsPerSwap + 60
	}
	return alone
}

// Alternatives lists up to five exercises that can fill a planned slot: hand-picked ones first, then others for the same movement.
// in holds what they asked to leave out, and the exercises they never want to see.
func (g Gear) Alternatives(planned Exercise, level int, in PlanInputs, inWorkout []Exercise) []Alternative {
	picked := built.Alternatives[planned.ID]
	var similar []Exercise
	for _, e := range built.Exercises {
		if e.Movement == planned.Movement && e.Level <= level && e.ID != planned.ID && !slices.ContainsFunc(picked, func(a Alternative) bool { return a.ExerciseID == e.ID }) {
			similar = append(similar, e)
		}
	}
	slices.SortStableFunc(similar, func(a, b Exercise) int { return b.Level - a.Level })
	all := slices.Clone(picked)
	for _, e := range similar {
		reason := "Uses " + phrase(e.Equipment)
		if e.Level > planned.Level {
			reason = "Harder. " + reason
		}
		all = append(all, Alternative{e.ID, reason})
	}
	out := []Alternative{}
	for _, a := range all {
		used := slices.ContainsFunc(inWorkout, func(e Exercise) bool { return e.ID == a.ExerciseID })
		if !used && len(g.Missing(exercises[a.ExerciseID])) == 0 && !in.refuses(exercises[a.ExerciseID]) && len(out) < 5 {
			out = append(out, a)
		}
	}
	return out
}

func phrase(items []string) string {
	var words []string
	for _, id := range items {
		for _, item := range built.Equipment {
			if item.ID == id {
				words = append(words, item.Phrase)
			}
		}
	}
	switch len(words) {
	case 0:
		return "no equipment"
	case 1:
		return words[0]
	}
	return strings.Join(words[:len(words)-1], ", ") + " and " + words[len(words)-1]
}

// Harder is the exercise to try once someone has nothing further to go up to in this one, or "" when none fits.
func (g Gear) Harder(e Exercise, level int, in PlanInputs, inWorkout []Exercise) string {
	for _, id := range built.Harder[e.ID] {
		used := slices.ContainsFunc(inWorkout, func(x Exercise) bool { return x.ID == id })
		if to := exercises[id]; !used && to.Level <= level && len(g.Missing(to)) == 0 && !in.refuses(to) {
			return id
		}
	}
	return ""
}
