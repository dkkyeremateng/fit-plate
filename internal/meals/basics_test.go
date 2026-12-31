package meals

import (
	"slices"
	"testing"
)

// What a recipe only names in its steps, like salt, has to be in its basics too. Otherwise nobody sees it on the meal, and
// it never gets on a market list.
func TestRecipesNameTheirBasics(t *testing.T) {
	l := BuiltIn()
	check := func(id string, steps []string, basics []Pinch, counted []Amount) {
		for _, f := range l.Foods {
			listed := slices.ContainsFunc(basics, func(b Pinch) bool { return b.Food == f.ID })
			switch {
			case f.Category != Basics:
			case f.namedIn(steps) && !listed && !slices.ContainsFunc(counted, func(a Amount) bool { return a.Food == f.ID }):
				t.Errorf("%s: its steps have %s, and its basics don't", id, f.ID)
			case !f.namedIn(steps) && listed:
				t.Errorf("%s: its basics have %s, and its steps don't", id, f.ID)
			}
		}
		for _, b := range basics {
			if f, ok := l.FindFood(b.Food); !ok || f.Category != Basics || f.UsualWeeks == 0 || b.Much == "" {
				t.Errorf("%s: %+v", id, b)
			}
		}
	}
	salty := []string{"koobi_abom", "angwamo_sardine", "corned_beef_stew"} // their tips say to add none
	for _, m := range l.Meals {
		check(m.ID, m.Steps, m.Basics, m.Ingredients)
		if salted := slices.ContainsFunc(m.Basics, func(b Pinch) bool { return b.Food == "salt" }); slices.Contains(m.Suits, "main") && salted == slices.Contains(salty, m.ID) {
			t.Errorf("%s: a pot of food says when to add salt, unless what is in it is salty enough: %v", m.ID, m.Basics)
		}
	}
	for _, s := range l.Sides {
		check(s.ID, []string{s.How}, s.Basics, s.Takes)
		for _, b := range s.Basics { // the market only looks for the others in meals
			if f, _ := l.FindFood(b.Food); !f.FirstBasic {
				t.Errorf("%s: not every kitchen has %s", s.ID, b.Food)
			}
		}
	}
}

func TestOwnVersionKeepsBasics(t *testing.T) {
	jollof, _ := BuiltIn().Find("jollof_chicken")
	basics := func(steps []string, foods ...Amount) (list []string) {
		l := BuiltIn().With(Own{Meals: []OwnMeal{{ID: "ours", Name: "Ours", Suits: "main", Serves: 2, From: jollof.ID, Foods: append(foods, Amount{"rice", 2}), Steps: steps}}})
		m, _ := l.Find("ours")
		for _, b := range m.Basics {
			list = append(list, b.Food)
		}
		return list
	}
	for name, x := range map[string][2][]string{
		"the same steps":   {basics(jollof.Steps), {"salt", "vinegar"}},
		"counted":          {basics(jollof.Steps, Amount{"vinegar", 4}), {"salt"}},
		"without the wash": {basics([]string{"Cook the rice with salt."}), {"salt"}},
		"no steps":         {basics(nil), nil},
	} {
		if !slices.Equal(x[0], x[1]) {
			t.Errorf("%s: %v, want %v", name, x[0], x[1])
		}
	}
}
