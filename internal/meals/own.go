package meals

import (
	"cmp"
	"fmt"
	"math"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

// Values are what 100 g of a food has, as a packet says it. Carbs leave out fibre.
type Values struct {
	Kcal    float64 `json:"kcal"`
	Protein float64 `json:"protein"`
	Fat     float64 `json:"fat"`
	Carbs   float64 `json:"carbs"`
}

// OwnFood is a food that someone added to their kitchen, as they typed it.
type OwnFood struct {
	ID       string   `json:"-"`
	Name     string   `json:"name"`
	Category string   `json:"category"`
	Count    string   `json:"count"`            // how it is counted, one of the units below
	Raw      string   `json:"raw,omitempty"`    // as in Food
	Has      []string `json:"has"`              // the foods to avoid that are in it. OtherMeat is any other kind
	Like     string   `json:"like,omitempty"`   // a food in the app with about the same values
	Packet   *Values  `json:"packet,omitempty"` // or what the packet says. With neither, the values aren't known
	Grams    float64  `json:"grams,omitempty"`  // about what one weighs
	Keep     *Keeping `json:"keep,omitempty"`   // not for raw food and kitchen basics
}

// OwnMeal is a meal that someone added to their kitchen, as they typed it.
type OwnMeal struct {
	ID      string      `json:"-"`
	Name    string      `json:"name"`
	Suits   string      `json:"suits"`
	Serves  int         `json:"serves"`
	Foods   []Amount    `json:"foods"` // for that many people
	Side    string      `json:"side,omitempty"`
	Steps   []string    `json:"steps"`
	Minutes int         `json:"minutes"`
	Planned bool        `json:"planned"`           // the app may put it in their weeks
	Look    string      `json:"look,omitempty"`    // the meal in the app whose drawing it has
	Ahead   int         `json:"ahead,omitempty"`   // 0: only fresh, 2: until the next day, 3: three days or from the freezer
	From    string      `json:"from,omitempty"`    // the meal it started from
	Instead bool        `json:"instead,omitempty"` // the app plans it where it would plan that one
	Plate   []PlatePart `json:"plate,omitempty"`   // what is on a plate of it, in words
	Ready   *Ready      `json:"ready,omitempty"`   // bought ready. Then it has no pot, steps or plate
}

// Ready is something nobody cooks, like a bottle of malt or a meat pie. Everyone has one, whatever their calories are.
type Ready struct {
	Values *Values  `json:"values,omitempty"` // what the label says: for 100 g or ml with a size, or else for all of it. Without any, they aren't known
	Size   float64  `json:"size,omitempty"`   // how many g or ml are in one
	Has    []string `json:"has"`              // the foods to avoid that are in it, as in OwnFood
	Keep   Keeping  `json:"keep"`
}

// bought is the food on the market list for it. It has the ID of the meal, because there is never one without the other.
func (m OwnMeal) bought() OwnFood {
	return OwnFood{ID: m.ID, Name: m.Name, Category: DryGoods, Count: "one", Has: m.Ready.Has, Packet: m.Ready.Values, Grams: cmp.Or(m.Ready.Size, 100), Keep: &m.Ready.Keep}
}

// withBought puts what is bought ready with the foods, so it is planned, sized and shopped for like everything else.
func (o Own) withBought() Own {
	o.Foods, o.Meals = slices.Clone(o.Foods), slices.Clone(o.Meals)
	for i := range o.Meals {
		if m := &o.Meals[i]; m.Ready != nil {
			o.Foods, m.Foods, m.Serves = append(o.Foods, m.bought()), []Amount{{m.ID, 1}}, 1
		}
	}
	return o
}

// PlatePart says what one part of a plate looks like.
type PlatePart struct {
	Part     string `json:"part"`
	Words    string `json:"words"`
	Quarters int    `json:"quarters,omitempty"` // of the plate. 0: not said
}

// PlateParts are the parts a plate can have.
var PlateParts = []string{"starch", "protein", "veg"}

// MostPlateWords is how many letters there can be for one part.
const MostPlateWords = 120

// Own is everything a kitchen added.
type Own struct {
	Foods []OwnFood
	Meals []OwnMeal
}

// OtherMeat is for meat that isn't in the list of foods to avoid.
const OtherMeat = "meat"

var (
	units = map[string][]string{
		"one": nil, "g": {"g", "g"}, "cup": {"cup", "cups"}, "tbsp": {"tbsp", "tbsp"}, "tsp": {"tsp", "tsp"}, "piece": {"piece", "pieces"}, "bunch": {"bunch", "bunches"},
		"tin": {"tin", "tins"}, "packet": {"packet", "packets"}, "bottle": {"bottle", "bottles"}, "ball": {"ball", "balls"},
	}
	rawKinds = []string{"fish", "shellfish", "chicken", "meat"}
	animals  = []string{"fish", "shellfish", "snails", "chicken", "beef", "goat", "pork", "game", OtherMeat}
)

const (
	usualBasicWeeks = 4
	rawDays         = 2 // raw fish and meat in the fridge, whatever anyone types
	lasting         = 28
)

// With is this library and what a kitchen added. Their own version of something takes the place of the one for everyone.
func (l *Library) With(own Own) *Library { return l.with(own, true) }

// Wider is this library and what was added for everyone.
func (l *Library) Wider(shared Own) *Library { return l.with(shared, false) }

func (l *Library) with(own Own, theirs bool) *Library {
	if len(own.Foods) == 0 && len(own.Meals) == 0 {
		return l
	}
	own = own.withBought()
	mine := map[string]bool{}
	for _, f := range own.Foods {
		mine[f.ID] = true
	}
	ready := map[string]bool{}
	for _, m := range own.Meals {
		mine[m.ID], ready[m.ID] = true, m.Ready != nil
	}
	out := &Library{Sides: l.Sides, side: l.side, Avoid: slices.Clone(l.Avoid),
		Foods: slices.DeleteFunc(slices.Clone(l.Foods), func(f Food) bool { return mine[f.ID] }), Meals: slices.DeleteFunc(slices.Clone(l.Meals), func(m Meal) bool { return mine[m.ID] })}
	animal := map[string]bool{}
	for _, f := range own.Foods {
		food := l.ownFood(f)
		if food.Own, food.Shared = theirs, !theirs; !theirs {
			food.Like = f.Like
		}
		food.Ready = ready[f.ID]
		food.animal = f.Raw != "" || slices.ContainsFunc(f.Has, func(id string) bool { return slices.Contains(animals, id) })
		out.Foods = append(out.Foods, food)
	}
	for i, a := range out.Avoid {
		a.Foods = slices.DeleteFunc(slices.Clone(a.Foods), func(id string) bool { return mine[id] })
		for _, id := range a.Foods {
			animal[id] = animal[id] || slices.Contains(animals, a.ID)
		}
		for _, f := range own.Foods {
			if slices.Contains(f.Has, a.ID) {
				a.Foods = append(a.Foods, f.ID)
			}
		}
		out.Avoid[i] = a
	}
	for _, f := range out.Foods {
		animal[f.ID] = animal[f.ID] || f.animal || f.Raw != ""
	}
	out.index()
	for _, m := range own.Meals {
		meal := out.ownMeal(m, animal)
		if was, ok := l.Find(m.From); ok && theirs { // still at the same times of the day, and with its starch
			if was.Suits[0] == m.Suits {
				meal.Suits = was.Suits
			}
			meal.StarchFirst = was.StarchFirst && was.Side == m.Side
			meal.SideAhead = was.SideAhead && was.Side == m.Side && was.Ahead == m.Ahead
		}
		if was, ok := l.Find(m.From); ok { // its steps still name them, and they aren't counted
			for _, b := range was.Basics {
				f, _ := l.FindFood(b.Food)
				if f.namedIn(meal.Steps) && !slices.ContainsFunc(meal.Ingredients, func(i Amount) bool { return i.Food == b.Food }) {
					meal.Basics = append(meal.Basics, b)
				}
			}
		}
		if meal.from = m.From; m.Instead && theirs {
			meal.instead = m.From
		}
		if meal.Own, meal.Shared = theirs, !theirs; !theirs {
			meal.Look = m.Look
		}
		out.Meals = append(out.Meals, meal)
	}
	out.index()
	return out
}

func (l *Library) ownFood(f OwnFood) Food {
	out := Food{ID: f.ID, Name: f.Name, Category: f.Category, Unit: units[f.Count], Raw: f.Raw, Freezes: f.Raw != ""}
	switch {
	case f.Raw != "":
		out.Keep = Keeping{Place: "fridge", Days: rawDays}
	case f.Category == Basics:
		out.Keep, out.UsualWeeks = Keeping{Place: "cupboard", Days: lasting}, usualBasicWeeks
	case f.Keep != nil:
		out.Keep = *f.Keep
	}
	grams := f.Grams
	if f.Count == "g" {
		grams = 1
	}
	like, _ := l.FindFood(f.Like)
	switch per := like.inPot(); {
	case grams <= 0:
	case f.Packet != nil:
		out.Per = &Per{grams, f.Packet.Kcal, f.Packet.Protein, f.Packet.Fat, f.Packet.Carbs}
	case per != nil:
		out.Per = &Per{grams, per.Kcal, per.Protein, per.Fat, per.Carbs}
	}
	out.Unknown = out.Per == nil
	return out
}

func (l *Library) ownMeal(m OwnMeal, animal map[string]bool) Meal {
	out := Meal{ID: m.ID, Name: m.Name, ShortName: m.Name, Suits: []string{m.Suits}, Side: m.Side, Minutes: m.Minutes, Ahead: m.Ahead, Freezes: m.Ahead == 3, Steps: m.Steps, Plate: m.Plate, Vegetarian: true, OnlyChosen: !m.Planned, Ready: m.Ready != nil, Ingredients: []Amount{}}
	for _, i := range m.Foods {
		f, ok := l.FindFood(i.Food)
		if !ok { // gone with a new release
			out.OnlyChosen, out.Vegetarian = true, false
			continue
		}
		out.Ingredients = append(out.Ingredients, Amount{i.Food, i.Amount * 2 / float64(m.Serves)}) // recipes are for two servings
		out.Vegetarian = out.Vegetarian && !animal[i.Food]
		if f.Unknown {
			out.Unknown, out.OnlyChosen = append(out.Unknown, i.Food), true
		}
	}
	return out
}

/* ---- Checking what someone typed ---- */

// Wrong is one thing to fix.
type Wrong struct{ Field, Why string }

// Tidy takes out what doesn't belong in a line of text.
func Tidy(text string) string {
	clean := strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || r == utf8.RuneError || strings.ContainsRune("{}", r) {
			return ' '
		}
		return r
	}, text)
	return strings.Join(strings.Fields(clean), " ")
}

func between(n, least, most float64) bool { return n >= least && n <= most } // false for NaN

func named(text string, most int) bool {
	n := utf8.RuneCountInString(text)
	return n >= 2 && n <= most
}

// plain is a name without what is between brackets at the end, to find the same food twice.
func plain(name string) string {
	if i := strings.LastIndex(name, " ("); i > 0 && strings.HasSuffix(name, ")") {
		name = name[:i]
	}
	return strings.ToLower(name)
}

// CheckFood tidies a food someone typed, and lists what is wrong with it.
func (l *Library) CheckFood(f *OwnFood) (wrong []Wrong) {
	check := func(ok bool, field, why string) {
		if !ok {
			wrong = append(wrong, Wrong{field, why})
		}
	}
	f.Name = Tidy(f.Name)
	check(named(f.Name, 40), "name", "Give the food a name of 2 to 40 letters.")
	was, _ := l.FindFood(f.ID)
	for _, x := range l.Foods { // a name it had already may stay, even when everyone got a food with that name since
		if x.ID != f.ID && !x.Ready && plain(x.Name) == plain(f.Name) && plain(was.Name) != plain(f.Name) {
			check(false, "name", x.Name+" is already in the list.")
			break
		}
	}
	check(slices.ContainsFunc(BuiltIn().Foods, func(x Food) bool { return x.Category == f.Category }), "category", "Use a category of the foods in the library.")
	_, counted := units[f.Count]
	check(counted, "count", "Use one, g, cup, tbsp, tsp, piece, bunch, tin, packet, bottle or ball.")
	check(f.Raw == "" || f.Category == Proteins && slices.Contains(rawKinds, f.Raw), "raw", "Use fish, shellfish, chicken or meat, and only for Proteins.")
	slices.Sort(f.Has)
	if f.Has = slices.Compact(f.Has); f.Has == nil {
		f.Has = []string{}
	}
	check(!slices.ContainsFunc(f.Has, func(id string) bool { return id != OtherMeat && !CanAvoid(id) }), "has", "Use the foods to avoid in the library, or meat for any other kind.")
	if f.Raw == "fish" && !slices.Contains(f.Has, "fish") {
		f.Has = append(f.Has, "fish")
	}

	check(f.Like == "" || f.Packet == nil, "packet", "Use a food it is like or the packet, not both.")
	if f.Like != "" {
		like, ok := BuiltIn().FindFood(f.Like)
		check(ok && like.inPot() != nil, "like", "Choose the food it is most like from the ones in the app.")
	}
	if v := f.Packet; v != nil {
		check(between(v.Kcal, 0, 900), "packet.kcal", "Calories for 100 g are between 0 and 900.")
		check(between(v.Protein, 0, 100), "packet.protein", "Type the protein for 100 g, from 0 to 100.")
		check(between(v.Fat, 0, 100), "packet.fat", "Type the fat for 100 g, from 0 to 100.")
		check(between(v.Carbs, 0, 100), "packet.carbs", "Type the carbs for 100 g, from 0 to 100.")
		check(!(v.Protein+v.Fat+v.Carbs > 101), "packet.protein", "Protein, fat and carbs come to more than 100 g. Check the packet again.")
		// The energy has to agree with what it is made of. That also finds kJ typed as kcal.
		made := v.Protein*4 + v.Fat*9 + v.Carbs*4
		check(math.Abs(made-v.Kcal) <= max(60, made*0.35), "packet.kcal", fmt.Sprintf("Those figures don't fit together. That much protein, fat and carbs gives about %.0f kcal. Check that the calories are in kcal, not kJ.", math.Round(made/10)*10))
	}
	if f.Count == "g" || f.Like == "" && f.Packet == nil {
		f.Grams = 0
	} else {
		check(f.Grams > 0 && f.Grams <= 5000, "grams", "Say about how many grams one weighs, so the app can work out the food values.")
	}
	if f.Raw != "" || f.Category == Basics {
		f.Keep = nil
	} else {
		check(f.Keep != nil && slices.Contains([]string{"cupboard", "fridge"}, f.Keep.Place) && slices.Contains([]int{3, 7, 14, lasting}, f.Keep.Days), "keep", "Say if it is kept in the cupboard or the fridge, and for 3, 7, 14 or 28 days.")
	}
	return wrong
}

const (
	mostInPot   = 40
	mostSteps   = 40
	mostLetters = 3000 // in all the steps
)

// CheckMeal tidies a meal someone typed, and lists what is wrong with it.
func (l *Library) CheckMeal(m *OwnMeal) (wrong []Wrong) {
	check := func(ok bool, field, why string) {
		if !ok {
			wrong = append(wrong, Wrong{field, why})
		}
	}
	m.Name = Tidy(m.Name)
	check(named(m.Name, 50), "name", "Give the meal a name of 2 to 50 letters.")
	was, _ := l.Find(m.ID)
	check(strings.EqualFold(was.ShortName, m.Name) || !slices.ContainsFunc(l.Meals, func(x Meal) bool { return x.ID != m.ID && strings.EqualFold(x.ShortName, m.Name) }), "name", "There is already a meal with that name. Give yours another one.")
	_, size := sizes[m.Suits]
	check(size, "suits", "Use breakfast, main or snack.")
	if m.Ready != nil { // only these count
		*m = OwnMeal{ID: m.ID, Name: m.Name, Suits: m.Suits, Foods: []Amount{}, Steps: []string{}, Planned: m.Planned, Ready: m.Ready}
		return append(wrong, m.Ready.check()...)
	}
	check(m.Serves >= 1 && m.Serves <= 50, "serves", "Say how many people it feeds, from 1 to 50.")
	check(len(m.Foods) > 0, "foods", "Add at least one food.")
	check(len(m.Foods) <= mostInPot, "foods", "Use at most 40 foods.")
	seen := map[string]bool{}
	for _, i := range m.Foods {
		f, ok := l.FindFood(i.Food)
		if !ok || f.Ready || seen[i.Food] {
			check(false, "foods", "Use each food once, from the library or your own.")
			break
		}
		seen[i.Food] = true
		check(i.Amount > 0 && i.Amount <= 20000, "foods", "Say how much "+strings.ToLower(f.Name)+" goes in.")
	}
	side, ok := BuiltIn().side[m.Side]
	check(m.Side == "" || ok && !side.InPot, "side", "Use a side from the library that doesn't cook in the pot, or none.")
	steps, letters := []string{}, 0
	for _, step := range m.Steps {
		if step = Tidy(step); step != "" {
			steps, letters = append(steps, step), letters+utf8.RuneCountInString(step)
		}
	}
	m.Steps = steps
	check(len(steps) <= mostSteps && letters <= mostLetters, "steps", "Use at most 40 steps and 3,000 letters.")
	check(m.Minutes >= 1 && m.Minutes <= 24*60, "minutes", "Say how many minutes it takes to make.")
	check(slices.Contains([]int{0, 2, 3}, m.Ahead), "ahead", "Use 0 for only fresh, 2 for until the next day, or 3 for three days or the freezer.")
	_, ok = BuiltIn().Find(cmp.Or(m.Look, BuiltIn().Meals[0].ID))
	check(ok, "look", "Use a meal that comes with the app.")
	_, ok = l.Find(m.From) // one that is gone since may stay
	check(m.From == "" || m.From != m.ID && (ok || m.From == was.from), "from", "Use a meal from the library or your own.")
	check(!m.Instead || m.From != "", "instead", "Say which meal it started from.")
	quarters, parts := 0, map[string]bool{}
	for i := range m.Plate {
		p := &m.Plate[i]
		p.Words = Tidy(p.Words)
		check(slices.Contains(PlateParts, p.Part) && !parts[p.Part], "plate", "Use starch, protein and veg, each once.")
		check(named(p.Words, MostPlateWords), "plate", "Describe each part of the plate in 2 to 120 letters, or leave it empty.")
		check(p.Quarters >= 0 && p.Quarters <= 4, "plate", "Say how many quarters of the plate each part is, from 1 to 4.")
		quarters, parts[p.Part] = quarters+p.Quarters, true
	}
	check(quarters <= 4, "plate", "The parts come to more than one plate. Make one of them smaller.")
	return wrong
}

// OnLabel says if these could be the figures on a label, for 100 g or ml.
func (v Values) OnLabel() bool {
	r := Ready{Values: &v, Size: 100, Keep: Keeping{"cupboard", lasting}}
	return len(r.check()) == 0
}

// check tidies what someone typed about something they buy ready, and lists what is wrong with it.
func (r *Ready) check() (wrong []Wrong) {
	check := func(ok bool, field, why string) {
		if !ok {
			wrong = append(wrong, Wrong{"ready." + field, why})
		}
	}
	slices.Sort(r.Has)
	if r.Has = slices.Compact(r.Has); r.Has == nil {
		r.Has = []string{}
	}
	check(!slices.ContainsFunc(r.Has, func(id string) bool { return id != OtherMeat && !CanAvoid(id) }), "has", "Use the foods to avoid in the library, or meat for any other kind.")
	check(r.Keep == Keeping{"cupboard", lasting} || r.Keep == Keeping{"fridge", 3}, "keep", "Say if it keeps for weeks in the cupboard, or for 3 days in the fridge.")
	v := r.Values
	if v == nil {
		r.Size = 0
		return wrong
	}
	check(r.Size == 0 || between(r.Size, 1, 5000), "size", "Say how many grams or millilitres are in one, from 1 to 5,000.")
	each, of := 100.0, "100 g or ml"
	if r.Size == 0 {
		each, of = 1000, "one"
	}
	check(between(v.Kcal, 0, each*9), "values.kcal", fmt.Sprintf("Calories for %s are between 0 and %.0f.", of, each*9))
	for _, x := range []struct {
		n           float64
		field, name string
	}{{v.Protein, "protein", "protein"}, {v.Fat, "fat", "fat"}, {v.Carbs, "carbs", "carbs"}} {
		check(between(x.n, 0, each), "values."+x.field, fmt.Sprintf("Type the %s for %s in grams, from 0 to %.0f.", x.name, of, each))
	}
	if len(wrong) > 0 {
		return wrong
	}
	sum := v.Protein + v.Fat + v.Carbs
	check(r.Size == 0 || sum <= 101, "values.protein", "Protein, fat and carbs come to more than 100 g. Check the label again.")
	// Alcohol has calories of its own, so there can be more than these three give. Not a lot less.
	made := v.Protein*4 + v.Fat*9 + v.Carbs*4
	check(v.Kcal >= made-max(60, made*0.35), "values.kcal", fmt.Sprintf("Those figures don't fit together. That much protein, fat and carbs gives about %.0f kcal. Check the label again.", math.Round(made/10)*10))
	return wrong
}
