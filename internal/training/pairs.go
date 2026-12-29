package training

import "slices"

// Paired exercises are two neighbours done back to back: a set of each, then one rest.
// Neither may tire what the other needs, and nobody should stop to change plates halfway.

// How good two exercises are together. A push with a pull comes first, because they work opposite muscles.
const (
	pairNone = iota
	pairFine = 2
	pairBest = 3
)

func pairScore(a, b Exercise) int {
	shared := 0.0
	for _, x := range a.Muscles {
		for _, y := range b.Muscles {
			if x.Muscle == y.Muscle {
				shared += min(x.Sets, y.Sets)
			}
		}
	}
	switch {
	case shared > 0.5:
		return pairNone
	case a.Movement == "push" && b.Movement == "pull", a.Movement == "pull" && b.Movement == "push":
		return pairBest
	}
	return pairFine
}

// Pairs gives the place of the first exercise in each pair. As many as possible are paired, and fits has the last word on each.
func Pairs(workout []Exercise, fits func(first int) bool) []int {
	best, paired := make([]int, len(workout)+2), make([]bool, len(workout))
	for i := len(workout) - 2; i >= 0; i-- {
		best[i] = best[i+1]
		if score := pairScore(workout[i], workout[i+1]); score != pairNone && fits(i) && score+best[i+2] > best[i+1] {
			best[i], paired[i] = score+best[i+2], true
		}
	}
	first := []int{}
	for i := 0; i < len(workout); i++ {
		if paired[i] {
			first = append(first, i)
			i++
		}
	}
	return first
}

// CanPair reports whether someone can go from a to b and back at these weights without changing plates.
// An easy set before the second one would need other plates too.
func (g Gear) CanPair(a, b Exercise, first, second []float64, easySecond bool) bool {
	if pairScore(a, b) == pairNone {
		return false
	}
	if g.Plates == nil || !a.Uses("dumbbells") || !b.Uses("dumbbells") {
		return true
	}
	other := func(kg float64) bool { return kg != first[0] }
	return !easySecond && !slices.ContainsFunc(first, other) && !slices.ContainsFunc(second, other)
}
