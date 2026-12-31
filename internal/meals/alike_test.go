package meals

import (
	"slices"
	"testing"
)

func TestAlike(t *testing.T) {
	l := BuiltIn()
	for name, want := range map[string]string{"Tilapias": "tilapia", "Tomatos (fresh)": "tomatoes", "Red tilapia": "tilapia", "Abemudro": "", "Fresh stew": ""} {
		got := l.AlikeFoods(OwnFood{Name: name})
		if want == "" && len(got) > 0 || want != "" && (len(got) == 0 || got[0] != want) || len(got) > mostAlike {
			t.Errorf("%s looks like %v, want %q first", name, got, want)
		}
	}
	for _, m := range l.Meals {
		if got := l.AlikeMeals(OwnMeal{ID: "x", Name: "Something else", Foods: m.Ingredients}); !slices.Contains(got, m.ID) {
			t.Errorf("the same pot as %s gives %v", m.ID, got)
		}
		if got := l.AlikeMeals(OwnMeal{ID: "x", Name: m.ShortName}); len(got) == 0 || got[0] != m.ID && l.meal[got[0]].ShortName != m.ShortName {
			t.Errorf("the same name as %s gives %v", m.ID, got)
		}
		if got := l.AlikeMeals(OwnMeal{ID: m.ID, Name: m.ShortName, Foods: m.Ingredients}); slices.Contains(got, m.ID) {
			t.Errorf("%s looks like itself", m.ID)
		}
	}
	for _, x := range []struct {
		a, b string
		same bool
	}{{"kpanla", "kpanlla", true}, {"tilapia", "telapia", true}, {"abomu", "abom", true}, {"rice", "mice", false}, {"yam", "ham", false}, {"kontomire", "kontomire", true}, {"beans", "bread", false}} {
		if oneOff(x.a, x.b) != x.same || oneOff(x.b, x.a) != x.same {
			t.Errorf("%s and %s: want %v", x.a, x.b, x.same)
		}
	}
}

// What everyone has gets a place in the library, and a kitchen's own version hides it.
func TestWider(t *testing.T) {
	fish := OwnFood{ID: "f", Name: "Kpanla", Category: Proteins, Count: "piece", Raw: "fish", Has: []string{"fish"}, Like: "tilapia", Grams: 150}
	stew := OwnMeal{ID: "m", Name: "Kpanla stew", Suits: Main, Serves: 2, Foods: []Amount{{"f", 2}, {"tomatoes", 4}}, Side: "rice", Steps: []string{"One.", "Two."}, Minutes: 30, Planned: true, Look: "waakye_bowl"}
	all := BuiltIn().Wider(Own{[]OwnFood{fish}, []OwnMeal{stew}})
	f, _ := all.FindFood("f")
	m, _ := all.Find("m")
	if !f.Shared || f.Own || f.Like != "tilapia" || !m.Shared || m.Own || m.Look != "waakye_bowl" || m.OnlyChosen || m.Vegetarian || !slices.Contains(m.avoid, "fish") {
		t.Errorf("%+v\n%+v", f, m)
	}
	fish.Name, fish.Has, fish.Raw = "Plastic fish", []string{}, ""
	fish.Keep = &Keeping{"fridge", 7}
	theirs := all.With(Own{Foods: []OwnFood{fish}})
	f, _ = theirs.FindFood("f")
	m, _ = theirs.Find("m")
	if !f.Own || f.Shared || f.Name != "Plastic fish" || len(theirs.Foods) != len(all.Foods) || slices.Contains(m.avoid, "fish") {
		t.Errorf("their version: %+v\n%+v", f, m)
	}
	if again, _ := all.Find("m"); !slices.Contains(again.avoid, "fish") {
		t.Error("one kitchen changed it for everyone")
	}

	// Two with the same name can live next to each other, and each can still be changed.
	twin := OwnFood{ID: "x", Name: "Kpanla", Category: "Greens & Veg", Count: "one", Has: []string{}, Keep: &Keeping{"fridge", 7}}
	if wrong := all.CheckFood(&twin); len(wrong) != 1 || wrong[0].Field != "name" {
		t.Errorf("a new one: %v", wrong)
	}
	if wrong := all.With(Own{Foods: []OwnFood{twin}}).CheckFood(&twin); len(wrong) > 0 {
		t.Errorf("one that was there first: %v", wrong)
	}
}
