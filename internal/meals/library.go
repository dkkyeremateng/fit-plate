// Package meals works out what someone eats: the calories for a day, the size of every plate and the meals of a week.
// Only the sums. It saves nothing, so every app gets the same answers from the API.
package meals

import (
	_ "embed"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"sync"
	"unicode"
)

//go:embed library.json
var libraryJSON []byte

// Per is what one unit of a food gives: the grams you eat, and kcal and grams in each 100 g. Carbs leave out fibre.
type Per struct {
	Grams   float64 `json:"grams"`
	Kcal    float64 `json:"kcal"`
	Protein float64 `json:"protein"`
	Fat     float64 `json:"fat"`
	Carbs   float64 `json:"carbs"`
}

// Food is one thing to buy. Per is nil for basics such as salt, which count for nothing.
type Food struct {
	ID       string   `json:"id"`
	Name     string   `json:"name"`
	Category string   `json:"category"`
	Unit     []string `json:"unit"` // one and many. Nil means it is simply counted
	Per      *Per     `json:"per,omitempty"`
	Keep     Keeping  `json:"keep"`              // the usual place without a freezer
	Raw      string   `json:"raw,omitempty"`     // fish, shellfish, chicken or meat that goes bad within days
	Freezes  bool     `json:"freezes,omitempty"` // goes in the freezer in a kitchen that has one
	Chilled  bool     `json:"chilled,omitempty"` // never in the cupboard
	Dry      bool     `json:"dry,omitempty"`     // needs a dry place
	Soak     string   `json:"soak,omitempty"`    // what goes in water the evening before it is cooked
	Bulk     *Bulk    `json:"bulk,omitempty"`    // the rough size of one unit
	// Kitchen basics are bought for the whole house, whatever is planned.
	UsualWeeks int    `json:"usual_weeks,omitempty"` // how long one lasts two people
	Limit      *Limit `json:"limit,omitempty"`
	Spoon      *Spoon `json:"spoon,omitempty"`   // a basic that is bought by the packet and cooked by the spoon
	Unknown    bool   `json:"unknown,omitempty"` // nobody knows its food values
	Own        bool   `json:"own,omitempty"`     // a kitchen added it
	Shared     bool   `json:"shared,omitempty"`  // someone added it, and it was checked for everyone
	Like       string `json:"like,omitempty"`    // for those: the food of ours it is most like, for its drawing
	Ready      bool   `json:"ready,omitempty"`   // a meal that is bought ready, so it doesn't go in a pot
	animal     bool   // someone said there is meat or fish in it
}

// Spoon is how a recipe counts something that is bought by the packet, and what one of those gives.
type Spoon struct {
	Unit []string `json:"unit"`
	Per  Per      `json:"per"`
}

// inPot is what one unit of a food gives in a recipe. Nil counts for nothing.
func (f Food) inPot() *Per {
	if f.Spoon != nil {
		return &f.Spoon.Per
	}
	return f.Per
}

// Keeping is where a food is kept and how many days it lasts there. 28 is a month or more.
type Keeping struct {
	Place string `json:"place"` // cupboard, fridge or freezer
	Days  int    `json:"days"`
}

// Bulk is a rough weight or volume.
type Bulk struct {
	Size float64 `json:"size"`
	Unit string  `json:"unit"` // g or ml
}

// Limit is the most of something a person should have in a day, by the national guidelines, and how much is in one pack.
type Limit struct {
	PackG float64 `json:"pack_g"`
	DayG  float64 `json:"day_g"`
}

// Amount is how many units of a food.
type Amount struct {
	Food   string  `json:"food"`
	Amount float64 `json:"amount"`
}

// namedIn says if a recipe names a food.
func (f Food) namedIn(steps []string) bool {
	name, _, _ := strings.Cut(strings.ToLower(f.Name), ",")
	name, _, _ = strings.Cut(name, " (")
	name = strings.TrimSuffix(strings.TrimPrefix(name, "iodised "), " bags")
	return slices.ContainsFunc(steps, func(step string) bool {
		words := strings.FieldsFunc(strings.ToLower(step), func(r rune) bool { return !unicode.IsLetter(r) })
		return strings.Contains(" "+strings.Join(words, " ")+" ", " "+name+" ")
	})
}

// Side is the cooked part of a plate that each person gets their own amount of.
type Side struct {
	ID    string   `json:"id"`
	Name  string   `json:"name"`
	Title string   `json:"title"`
	Short string   `json:"short"`
	Unit  []string `json:"unit"`
	Per   Per      `json:"per"`
	Takes []Amount `json:"takes"`            // from the market, for one unit
	Most  float64  `json:"most"`             // the biggest portion
	InPot bool     `json:"in_pot,omitempty"` // cooks in the stew, so it only goes with its own meal
	How   string   `json:"how"`

	Basics []Pinch `json:"basics,omitempty"`
}

// Pinch is a kitchen basic that the steps use without counting it, such as salt.
type Pinch struct {
	Food string `json:"food"`
	Much string `json:"much"` // in words
}

// AvoidFood is something people can say they don't eat, with every food that has it or may have it.
type AvoidFood struct {
	ID    string   `json:"id"`
	Name  string   `json:"name"`
	Words string   `json:"words"` // "It has ..."
	Foods []string `json:"foods"`
	Note  string   `json:"note,omitempty"` // what else can cause the same reaction
}

// Meal is a recipe for two servings. Without a side, the whole portion gets bigger or smaller.
type Meal struct {
	ID          string      `json:"id"`
	Name        string      `json:"name"` // {side} is where the side's title goes
	ShortName   string      `json:"short_name"`
	Suits       []string    `json:"suits"` // breakfast, main or snack, the best one first
	Side        string      `json:"side"`
	StarchFirst bool        `json:"starch_first,omitempty"` // makes no sense without its starch
	Vegetarian  bool        `json:"vegetarian,omitempty"`
	OnlyChosen  bool        `json:"only_chosen,omitempty"` // never planned by itself: not everyone eats it or can find it
	Minutes     int         `json:"minutes"`
	Ahead       int         `json:"ahead,omitempty"`      // how many days a pot of it feeds from the fridge, counting the day it is cooked. 0 is only fresh
	Freezes     bool        `json:"freezes,omitempty"`    // and what is left can go in the freezer
	SideAhead   bool        `json:"side_ahead,omitempty"` // its own side cooks with it and keeps as long
	Oil         string      `json:"oil"`
	Tip         string      `json:"tip"`
	Veg         string      `json:"veg"`             // the veg half of the plate, in words
	Protein     string      `json:"protein"`         // and the protein quarter
	Plate       []PlatePart `json:"plate,omitempty"` // for a meal someone added: what is on the plate, in words
	Ingredients []Amount    `json:"ingredients"`
	Basics      []Pinch     `json:"basics,omitempty"` // every one the steps name, so it gets bought
	Steps       []string    `json:"steps"`
	Unknown     []string    `json:"unknown,omitempty"` // foods in it that nobody knows the food values of, so its figures leave them out
	Own         bool        `json:"own,omitempty"`     // a kitchen added it
	Shared      bool        `json:"shared,omitempty"`  // someone added it, and it was checked for everyone
	Ready       bool        `json:"ready,omitempty"`   // bought ready: nobody cooks it, and everyone has one
	Look        string      `json:"look,omitempty"`    // for those: the meal of ours whose drawing it has

	// Worked out from what is in it.
	base  Nutrition
	main  string   // what it is about, so one day doesn't have the same thing twice
	avoid []string // every food to avoid that is in the pot

	from    string // for an own meal: the one it started from
	instead string // and the one whose place it takes
}

// Library is everything to cook with: what comes with the app, what was added for everyone, and what a kitchen added.
type Library struct {
	Foods []Food      `json:"foods"`
	Sides []Side      `json:"sides"`
	Avoid []AvoidFood `json:"avoid"`
	Meals []Meal      `json:"meals"`

	food map[string]Food
	meal map[string]Meal
	side map[string]Side
}

// The file comes with each release, so a mistake in it is a mistake in the program.
var builtIn = sync.OnceValue(func() *Library {
	l := &Library{side: map[string]Side{}}
	if err := json.Unmarshal(libraryJSON, l); err != nil {
		panic(fmt.Errorf("library.json: %w", err))
	}
	for _, s := range l.Sides {
		l.side[s.ID] = s
	}
	l.index()
	return l
})

// BuiltIn is what comes with the app. The caller must not change it.
func BuiltIn() *Library { return builtIn() }

// index makes everything easy to find, and works out what each meal has in it.
func (l *Library) index() {
	l.food, l.meal = map[string]Food{}, map[string]Meal{}
	for _, f := range l.Foods {
		l.food[f.ID] = f
	}
	for n, m := range l.Meals {
		m.base, m.main, m.avoid = Nutrition{}, "", nil
		for _, i := range m.Ingredients {
			f := l.food[i.Food]
			if per := f.inPot(); per != nil {
				m.base = m.base.plus(per.times(i.Amount / 2))
			}
			if m.main == "" && f.Category == Proteins {
				m.main = i.Food
			}
		}
		if m.main == "" && len(m.Ingredients) > 0 {
			m.main = m.Ingredients[0].Food
		}
		for _, a := range l.Avoid {
			if slices.ContainsFunc(m.Ingredients, func(i Amount) bool { return slices.Contains(a.Foods, i.Food) }) {
				m.avoid = append(m.avoid, a.ID)
			}
		}
		l.Meals[n], l.meal[m.ID] = m, m
	}
}

// FindFood finds a food.
func (l *Library) FindFood(id string) (Food, bool) { f, ok := l.food[id]; return f, ok }

// Find finds a meal.
func (l *Library) Find(id string) (Meal, bool) { m, ok := l.meal[id]; return m, ok }

// CanAvoid says if a food to avoid exists.
func CanAvoid(id string) bool {
	return slices.ContainsFunc(BuiltIn().Avoid, func(a AvoidFood) bool { return a.ID == id })
}

// The categories of food, in the order of a market list.
const (
	Proteins = "Proteins"
	Basics   = "Basics"
	DryGoods = "Dry Goods & Oils"
)

// Nutrition is kcal, and grams of protein, fat and carbs.
type Nutrition struct{ Kcal, Protein, Fat, Carbs float64 }

func (p Per) times(units float64) Nutrition {
	by := p.Grams * units / 100
	return Nutrition{p.Kcal * by, p.Protein * by, p.Fat * by, p.Carbs * by}
}

func (n Nutrition) plus(o Nutrition) Nutrition {
	return Nutrition{n.Kcal + o.Kcal, n.Protein + o.Protein, n.Fat + o.Fat, n.Carbs + o.Carbs}
}

func (n Nutrition) by(x float64) Nutrition {
	return Nutrition{n.Kcal * x, n.Protein * x, n.Fat * x, n.Carbs * x}
}

// Base is one serving without its side, worked out from the recipe.
func (m Meal) Base() Nutrition { return m.base }

func (m Meal) suits(size string) bool { return slices.Contains(m.Suits, size) }

// allFoods is everything a meal takes from the market with a side.
func (m Meal) allFoods(side *Side) []string {
	var list []string
	for _, i := range m.Ingredients {
		list = append(list, i.Food)
	}
	if side != nil {
		for _, i := range side.Takes {
			list = append(list, i.Food)
		}
	}
	return list
}
