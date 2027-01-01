package meals

import (
	"math"
	"slices"
	"strings"
	"testing"
)

func ownFood(id, name string, change func(*OwnFood)) OwnFood {
	f := OwnFood{ID: id, Name: name, Category: "Greens & Veg", Count: "one", Like: "tomatoes", Grams: 50, Keep: &Keeping{Place: "fridge", Days: 7}}
	if change != nil {
		change(&f)
	}
	return f
}

func ownMeal(id, name string, foods ...Amount) OwnMeal {
	return OwnMeal{ID: id, Name: name, Suits: Main, Serves: 4, Foods: foods, Side: "rice", Steps: []string{"Cook it."}, Minutes: 30, Planned: true}
}

func TestVegetarianIsWhatIsInThePot(t *testing.T) {
	// Meals that come with the app say it themselves. The same foods in an own meal have to give the same answer.
	var own Own
	for _, m := range BuiltIn().Meals {
		own.Meals = append(own.Meals, OwnMeal{ID: "own " + m.ID, Name: m.ShortName, Suits: m.Suits[0], Serves: 2, Foods: m.Ingredients, Side: m.Side, Minutes: 1, Planned: true})
	}
	l := BuiltIn().With(own)
	for _, m := range BuiltIn().Meals {
		got, _ := l.Find("own " + m.ID)
		if got.Vegetarian != m.Vegetarian {
			t.Errorf("%s: vegetarian %v, and its own copy %v", m.ID, m.Vegetarian, got.Vegetarian)
		}
		if got.Base() != m.Base() {
			t.Errorf("%s: %+v, and its own copy %+v", m.ID, m.Base(), got.Base())
		}
	}
}

func TestOwnLibrary(t *testing.T) {
	own := Own{
		Foods: []OwnFood{
			ownFood("a", "Dawadawa", func(f *OwnFood) { f.Has = []string{"soya"} }),
			ownFood("b", "Prekese syrup", func(f *OwnFood) { f.Like, f.Grams = "", 0 }),
			ownFood("c", "Kpanla", func(f *OwnFood) { f.Category, f.Raw, f.Has, f.Keep = Proteins, "fish", []string{"fish"}, nil }),
			ownFood("d", "Bush meat", func(f *OwnFood) { f.Category, f.Has = Proteins, []string{OtherMeat} }),
			ownFood("e", "Shea butter", func(f *OwnFood) {
				f.Category, f.Count, f.Like, f.Packet, f.Grams, f.Keep = Basics, "tbsp", "", &Values{880, 0, 98, 0}, 14, nil
			}),
		},
		Meals: []OwnMeal{
			ownMeal("m1", "Dawadawa stew", Amount{"a", 4}, Amount{"tomatoes", 8}, Amount{"sugar", 2}, Amount{"e", 4}),
			ownMeal("m2", "Prekese soup", Amount{"b", 4}, Amount{"tomatoes", 8}),
			ownMeal("m3", "Kpanla stew", Amount{"c", 4}),
			ownMeal("m4", "Bush meat stew", Amount{"d", 4}),
		},
	}
	l := BuiltIn().With(own)
	if l.Avoid[0].Foods[0] != BuiltIn().Avoid[0].Foods[0] || len(BuiltIn().Meals) != len(l.Meals)-4 || slices.ContainsFunc(BuiltIn().Avoid, func(a AvoidFood) bool { return slices.Contains(a.Foods, "a") }) {
		t.Fatal("a kitchen changed what comes with the app")
	}
	m1, _ := l.Find("m1")
	// By hand, one of four servings: 1 dawadawa and 2 tomatoes at 22 kcal, half a teaspoon of sugar, 1 tbsp shea butter.
	if want := 0.5*22 + 2*0.9*22 + 0.5*0.04*400 + 0.14*880; math.Abs(m1.Base().Kcal-want) > 0.01 {
		t.Errorf("%.2f kcal, want %.2f", m1.Base().Kcal, want)
	}
	m2, _ := l.Find("m2")
	if !slices.Equal(m2.Unknown, []string{"b"}) || !m2.OnlyChosen || !m2.Vegetarian {
		t.Errorf("a meal with something nobody knows the values of: %+v", m2)
	}
	kpanla, _ := l.FindFood("c")
	if kpanla.Keep != (Keeping{"fridge", 2}) || !kpanla.Freezes {
		t.Errorf("raw fish: %+v", kpanla)
	}

	why := func(meal, plan string, avoid ...string) string {
		m, _ := l.Find(meal)
		e := eater("x", 2000, FirstTimes(), plan)
		e.Avoid = avoid
		return e.Misfit(m).Why
	}
	for _, x := range []struct{ meal, plan, avoid, want string }{
		{"m1", Balanced, "soya", HasAvoided}, {"m1", Balanced, "fish", ""}, {"m1", "vegetarian", "", ""}, {"m1", "protein", "", TooLittle},
		{"m2", Balanced, "", ""}, {"m2", "protein", "", NotKnown}, {"m2", "keto", "", NotKnown}, {"m2", "vegetarian", "", ""},
		{"m3", Balanced, "fish", HasAvoided}, {"m3", "vegetarian", "", HasMeat}, {"m4", "vegetarian", "", HasMeat},
	} {
		if got := why(x.meal, x.plan, x.avoid); got != x.want {
			t.Errorf("%s on %s without %q: %q, want %q", x.meal, x.plan, x.avoid, got, x.want)
		}
	}

	// Figures that leave something out must not make the rest of the plate bigger.
	e := eater("x", 2400, FirstTimes())
	plate := e.PlateFor(m2, e.TimeOf(Main))
	if most := 2400.0 * 32 / 89 / 2; float64(plate.Kcal)-m2.Base().Kcal > most+0.25*0.5*1.8*118+5 {
		t.Errorf("%.2f cups of rice, %d kcal next to a soup nobody knows the figures of", plate.Amount, plate.Kcal)
	}
	alone := ownMeal("m5", "Prekese tea", Amount{"b", 4})
	alone.Side = ""
	water := ownMeal("m6", "Salt water", Amount{"salt", 1})
	water.Side = ""
	odd := BuiltIn().With(Own{own.Foods, []OwnMeal{alone, water}})
	for _, id := range []string{"m5", "m6"} {
		m, _ := odd.Find(id)
		if plate := e.PlateFor(m, e.TimeOf(Main)); plate.Amount != 1 {
			t.Errorf("%s: %+v", id, plate)
		}
	}
}

// Own meals get into weeks when their people say so, and never where they don't belong.
func TestOwnInWeeks(t *testing.T) {
	quiet := ownMeal("quiet", "Only when asked", Amount{"tomatoes", 4}, Amount{"beans", 1})
	quiet.Planned = false
	own := Own{Foods: []OwnFood{ownFood("f", "Kpanla", func(f *OwnFood) { f.Category, f.Raw, f.Has, f.Keep = Proteins, "fish", []string{"fish"}, nil })}, Meals: []OwnMeal{quiet}}
	for _, id := range []string{"1", "2", "3", "4", "5", "6", "7", "8"} {
		own.Meals = append(own.Meals, ownMeal("beans"+id, "Beans "+id, Amount{"beans", 1.5}, Amount{"tomatoes", 4}, Amount{"palm_oil", 4}), ownMeal("fish"+id, "Fish "+id, Amount{"f", 4}, Amount{"tomatoes", 4}))
	}
	l, got := BuiltIn().With(own), map[string]int{}
	for turn := range 30 {
		e := eater("x", 2200, FirstTimes())
		if e.Avoid = nil; turn%2 == 1 {
			e.Avoid = []string{"fish"}
		}
		for _, all := range Plan(Order{Library: l, Monday: monday, Today: monday, Eaters: []Eater{e}, Leads: "x", Turn: turn}) {
			for _, id := range all {
				if got[id]++; turn%2 == 1 && strings.HasPrefix(id, "fish") {
					t.Fatalf("%s for someone who avoids fish", id)
				}
			}
		}
	}
	if got["quiet"] > 0 || got["beans1"] == 0 || got["fish1"] == 0 {
		t.Errorf("planned: %v", got)
	}
}

func TestCheckOwn(t *testing.T) {
	l := BuiltIn().With(Own{[]OwnFood{ownFood("a", "Dawadawa", nil)}, []OwnMeal{ownMeal("m", "Our stew", Amount{"a", 1})}})
	fields := func(list []Wrong) (out []string) {
		for _, w := range list {
			out = append(out, w.Field)
		}
		return out
	}
	for name, x := range map[string]struct {
		change func(*OwnFood)
		want   []string
	}{
		"fine":                 {func(*OwnFood) {}, nil},
		"no name":              {func(f *OwnFood) { f.Name = " \n " }, []string{"name"}},
		"ours, in brackets":    {func(f *OwnFood) { f.Name = "kontomire" }, []string{"name"}},
		"their own":            {func(f *OwnFood) { f.Name = "DAWADAWA" }, []string{"name"}},
		"no such place":        {func(f *OwnFood) { f.Category = "Snacks" }, []string{"category"}},
		"no such unit":         {func(f *OwnFood) { f.Count = "olonka" }, []string{"count"}},
		"raw veg":              {func(f *OwnFood) { f.Raw = "fish" }, []string{"raw"}},
		"no such thing in it":  {func(f *OwnFood) { f.Has = []string{"stones"} }, []string{"has"}},
		"like and packet":      {func(f *OwnFood) { f.Packet = &Values{} }, []string{"packet"}},
		"like their own":       {func(f *OwnFood) { f.Like = "a" }, []string{"like"}},
		"no weight":            {func(f *OwnFood) { f.Grams = 0 }, []string{"grams"}},
		"kJ":                   {func(f *OwnFood) { f.Like, f.Packet = "", &Values{Kcal: 836, Protein: 10, Fat: 5, Carbs: 28} }, []string{"packet.kcal"}},
		"more than all of it":  {func(f *OwnFood) { f.Like, f.Packet = "", &Values{Kcal: 500, Protein: 50, Fat: 10, Carbs: 60} }, []string{"packet.protein"}},
		"raw for a week":       {func(f *OwnFood) { f.Category, f.Raw, f.Keep = Proteins, "meat", &Keeping{"fridge", 7} }, nil}, // it is left out
		"no keeping":           {func(f *OwnFood) { f.Keep = nil }, []string{"keep"}},
		"freezer":              {func(f *OwnFood) { f.Keep = &Keeping{"freezer", 28} }, []string{"keep"}},
		"values nobody knows":  {func(f *OwnFood) { f.Like = "" }, nil},
		"by weight, no weight": {func(f *OwnFood) { f.Count, f.Grams = "g", 0 }, nil},
	} {
		f := ownFood("new", "Abemudro", nil)
		x.change(&f)
		if got := fields(l.CheckFood(&f)); !slices.Equal(got, x.want) {
			t.Errorf("%s: %v, want %v", name, got, x.want)
		}
		if f.Raw != "" && f.Keep != nil {
			t.Errorf("%s: kept for %+v", name, f.Keep)
		}
	}
	for name, x := range map[string]struct {
		change func(*OwnMeal)
		want   []string
	}{
		"fine":              {func(*OwnMeal) {}, nil},
		"their own again":   {func(m *OwnMeal) { m.Name = "our  STEW" }, []string{"name"}},
		"ours":              {func(m *OwnMeal) { m.Name = BuiltIn().Meals[0].ShortName }, []string{"name"}},
		"no such size":      {func(m *OwnMeal) { m.Suits = "brunch" }, []string{"suits"}},
		"for nobody":        {func(m *OwnMeal) { m.Serves = 0 }, []string{"serves"}},
		"nothing in it":     {func(m *OwnMeal) { m.Foods = nil }, []string{"foods"}},
		"no such food":      {func(m *OwnMeal) { m.Foods[0].Food = "stones" }, []string{"foods"}},
		"twice":             {func(m *OwnMeal) { m.Foods = append(m.Foods, m.Foods[0]) }, []string{"foods"}},
		"none of it":        {func(m *OwnMeal) { m.Foods[0].Amount = 0 }, []string{"foods"}},
		"cooks in the stew": {func(m *OwnMeal) { m.Side = "jollof" }, []string{"side"}},
		"no time":           {func(m *OwnMeal) { m.Minutes = 0 }, []string{"minutes"}},
		"a long story":      {func(m *OwnMeal) { m.Steps = []string{strings.Repeat("a", 3001)} }, []string{"steps"}},
		"looks like itself": {func(m *OwnMeal) { m.Look = "m" }, []string{"look"}},
		"empty steps":       {func(m *OwnMeal) { m.Steps = []string{"", " \t"} }, nil},
	} {
		m := ownMeal("new", "Another stew", Amount{"a", 1})
		x.change(&m)
		if got := fields(l.CheckMeal(&m)); !slices.Equal(got, x.want) {
			t.Errorf("%s: %v, want %v", name, got, x.want)
		}
	}
	m := ownMeal("new", " A{side}\u0000 <b>stew</b> ", Amount{"a", 1})
	if m.Steps = []string{"One\u2028 two\n", ""}; len(l.CheckMeal(&m)) > 0 || m.Name != "A side <b>stew</b>" || len(m.Steps) != 1 {
		t.Errorf("tidied: %q %q", m.Name, m.Steps)
	}
}

func TestInsteadOfOurs(t *testing.T) {
	waakye, _ := BuiltIn().Find("waakye_bowl")
	mine := OwnMeal{ID: "mine", Name: "Waakye, my way", Suits: Main, Serves: 2, Foods: waakye.Ingredients, Side: waakye.Side, Minutes: 30, Ahead: waakye.Ahead, Planned: true, From: waakye.ID}
	count := func(m OwnMeal, e Eater) (ours, theirs int) {
		l := BuiltIn().With(Own{Meals: []OwnMeal{m}, Foods: []OwnFood{ownFood("odd", "Prekese", func(f *OwnFood) { f.Like, f.Grams = "", 0 }), ownFood("shell", "Periwinkle", func(f *OwnFood) { f.Has = []string{"shellfish"} })}})
		for turn := range 60 {
			days := Plan(Order{Library: l, Monday: "2026-03-02", Today: "2026-03-02", Eaters: []Eater{e}, Leads: e.ID, Keep: KeepNone, Turn: turn, Seed: "x"})
			for _, all := range days {
				for time, id := range all {
					switch id {
					case waakye.ID:
						ours++
					case "mine":
						theirs++
					}
					if got := Pick(Order{Library: l, Eaters: []Eater{e}, Now: days}, days, [][2]string{{"2026-03-03", time}}, 0, turn); mine.Instead && m.Planned && len(m.Foods) == len(mine.Foods) && got == waakye.ID {
						t.Fatal("picked the one that hers took the place of")
					}
				}
			}
		}
		return ours, theirs
	}
	e := eater("x", 2000, FirstTimes())
	if ours, theirs := count(mine, e); ours == 0 || theirs == 0 {
		t.Errorf("both should come up: %d and %d", ours, theirs)
	}
	mine.Instead = true
	if ours, theirs := count(mine, e); ours > 0 || theirs == 0 {
		t.Errorf("only hers should come up: %d and %d", ours, theirs)
	}
	// Where hers can't be planned, ours still is.
	odd := mine
	odd.Foods = append(slices.Clone(mine.Foods), Amount{"odd", 1})
	if ours, theirs := count(odd, e); ours == 0 || theirs > 0 {
		t.Errorf("with values nobody knows: %d and %d", ours, theirs)
	}
	shell := mine
	shell.Foods, e.Avoid = append(slices.Clone(mine.Foods), Amount{"shell", 1}), []string{"shellfish"}
	if ours, theirs := count(shell, e); ours == 0 || theirs > 0 {
		t.Errorf("with something she avoids: %d and %d", ours, theirs)
	}
	got, _ := BuiltIn().With(Own{Meals: []OwnMeal{mine}}).Find("mine")
	if !got.StarchFirst || got.SideAhead != waakye.SideAhead || got.Base() != waakye.Base() {
		t.Errorf("not the same meal any more: %+v", got)
	}
	egg, _ := BuiltIn().Find("egg_kontomire")
	if got, _ := BuiltIn().With(Own{Meals: []OwnMeal{{ID: "e", Name: "Eggs", Suits: Main, Serves: 2, Foods: egg.Ingredients, Side: egg.Side, Minutes: 9, From: egg.ID}}}).Find("e"); !slices.Equal(got.Suits, egg.Suits) {
		t.Errorf("at other times than ours: %v", got.Suits)
	}
}

func TestPlansFor(t *testing.T) {
	said := func(m Meal) (out []string) {
		for _, f := range PlansFor(m) {
			out = append(out, strings.TrimSuffix(f.ID+" "+f.With, " "))
		}
		return out
	}
	own := OwnFood{ID: "x", Name: "Something", Category: Proteins, Count: "one", Has: []string{}, Keep: &Keeping{"fridge", 7}}
	l := BuiltIn().With(Own{Foods: []OwnFood{own}, Meals: []OwnMeal{
		{ID: "fried", Name: "Fried yam and chicken", Suits: Main, Serves: 2, Minutes: 45, Foods: []Amount{{"chicken", 350}, {"yam", 1}, {"cooking_oil", 6}}},
		{ID: "bowl", Name: "Chicken and cabbage", Suits: Main, Serves: 2, Minutes: 30, Foods: []Amount{{"chicken", 350}, {"cabbage", 0.5}}},
		{ID: "odd", Name: "Something else", Suits: Main, Serves: 2, Minutes: 30, Foods: []Amount{{"x", 2}, {"tomatoes", 2}}},
	}})
	for id, want := range map[string][]string{
		"grilled_tilapia": {"balanced", "protein", "lowcarb small", "keto avocado"},
		"red_red":         {"balanced", "protein", "vegetarian"},
		"fruit_cup":       {"balanced", "lowcarb small", "vegetarian"}, // suits high protein weeks, and isn't high in protein
		"boiled_eggs":     {"balanced", "protein", "lowcarb", "keto", "vegetarian"},
		"fried":           {"balanced", "protein"},
		"bowl":            {"balanced", "protein", "lowcarb", "keto"},
		"odd":             {"balanced", "vegetarian"}, // nobody knows what is in it, apart from no meat
	} {
		m, _ := l.Find(id)
		if got := said(m); !slices.Equal(got, want) {
			t.Errorf("%s suits %q, want %q", id, got, want)
		}
	}
	// What it says is what the planner goes by.
	for _, m := range BuiltIn().Meals {
		for _, p := range EatingPlans() {
			says := slices.ContainsFunc(PlansFor(m), func(f Fit) bool { return f.ID == p.ID })
			if fits := (Eater{Plans: []string{p.ID}}).Misfit(m).Why == ""; says && !fits || !says && fits && !(p.ID == "protein" && m.Suits[0] == Snack) {
				t.Errorf("%s: says %v for %s, and the planner %v", m.ID, says, p.ID, fits)
			}
		}
	}
}

// A portion is only called small when it is smaller than what someone without a plan gets on a usual day.
func TestSmallPortions(t *testing.T) {
	usual := Eater{Times: FirstTimes()}
	for _, m := range BuiltIn().Meals {
		for _, f := range PlansFor(m) {
			if p, _ := FindPlan(f.ID); p.Carbs > 0 && f.With != InPlace {
				if small := float64(usual.PlateFor(m, usual.TimeOf(m.Suits[0])).Carbs) > p.carbLimit(m); small != (f.With == Small) {
					t.Errorf("%s: %+v, and the usual portion is small: %v", m.ID, f, small)
				}
			}
		}
	}
}

func TestSharedMeat(t *testing.T) {
	everyone := BuiltIn().Wider(Own{Foods: []OwnFood{{ID: "f", Name: "Turkey sausage", Category: Proteins, Count: "piece", Has: []string{OtherMeat}, Like: "eggs", Grams: 50, Keep: &Keeping{"fridge", 7}}}})
	m, _ := everyone.With(Own{Meals: []OwnMeal{{ID: "m", Name: "Sausage stew", Suits: Main, Serves: 2, Minutes: 5, Foods: []Amount{{"f", 2}, {"tomatoes", 2}}}}}).Find("m")
	if m.Vegetarian {
		t.Error("a meal with meat is called vegetarian")
	}
}
