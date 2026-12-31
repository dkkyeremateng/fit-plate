package meals

import (
	"cmp"
	"slices"
	"strings"
	"unicode"
)

// Finding what may be the same thing under another name, for the person who checks it.

const (
	mostAlike = 5
	near      = 0.5 // from 0 to 1
)

// These say nothing about which food it is.
var emptyWords = []string{"with", "and", "in", "of", "the", "a", "or", "our", "my", "way", "style", "fresh", "dried", "stew", "soup", "sauce"}

func wordsOf(name string) (list []string) {
	for _, w := range strings.FieldsFunc(strings.ToLower(name), func(r rune) bool { return !unicode.IsLetter(r) }) {
		if len(w) > 3 {
			w = strings.TrimSuffix(w, "s")
		}
		if len(w) > 1 && !slices.Contains(emptyWords, w) && !slices.Contains(list, w) {
			list = append(list, w)
		}
	}
	return list
}

// oneOff says if two words are the same, or differ by one letter, as names do that are written the way they sound.
func oneOff(a, b string) bool {
	x, y := []rune(a), []rune(b)
	if len(x) > len(y) {
		x, y = y, x
	}
	if len(y)-len(x) > 1 || len(y) < 5 {
		return a == b
	}
	i := 0
	for i < len(x) && x[i] == y[i] {
		i++
	}
	if len(x) == len(y) {
		return i == len(x) || slices.Equal(x[i+1:], y[i+1:])
	}
	return slices.Equal(x[i:], y[i+1:])
}

func sameWords(a, b []string) float64 {
	n := 0
	for _, w := range a {
		if slices.ContainsFunc(b, func(x string) bool { return oneOff(w, x) }) {
			n++
		}
	}
	return ratio(n, len(a)+len(b))
}

func ratio(both, all int) float64 { return 2 * float64(both) / max(float64(all), 1) }

type alike struct {
	id    string
	score float64
}

func closest(list []alike) []string {
	slices.SortStableFunc(list, func(a, b alike) int { return cmp.Compare(b.score, a.score) })
	ids := []string{}
	for _, x := range list[:min(len(list), mostAlike)] {
		ids = append(ids, x.id)
	}
	return ids
}

// AlikeFoods finds foods with almost the same name as this one, the closest first.
func (l *Library) AlikeFoods(f OwnFood) []string {
	var list []alike
	for _, x := range l.Foods {
		if score := sameWords(wordsOf(f.Name), wordsOf(x.Name)); x.ID != f.ID && score >= near {
			list = append(list, alike{x.ID, score})
		}
	}
	return closest(list)
}

// AlikeMeals finds meals with almost the same name as this one, or with mostly the same foods in the pot.
func (l *Library) AlikeMeals(m OwnMeal) []string {
	var list []alike
	for _, x := range l.Meals {
		both := 0
		for _, i := range x.Ingredients {
			if slices.ContainsFunc(m.Foods, func(f Amount) bool { return f.Food == i.Food }) {
				both++
			}
		}
		score := max(sameWords(wordsOf(m.Name), wordsOf(x.ShortName)), ratio(both, len(x.Ingredients)+len(m.Foods))-0.2)
		if x.ID != m.ID && score >= near {
			list = append(list, alike{x.ID, score})
		}
	}
	return closest(list)
}
