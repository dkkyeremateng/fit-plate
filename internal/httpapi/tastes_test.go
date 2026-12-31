package httpapi

import (
	"slices"
	"strings"
	"testing"

	"fitplate/internal/meals"
)

func (p person) taste(meal, plan string, change bool) answer {
	p.t.Helper()
	return p.want(200, "PUT", "/v1/meals/tastes/"+meal, obj{"plan": plan, "change_planned": change})
}

// where lists the days and times that have a meal.
func (a answer) where(meal string) (list []string) {
	for _, x := range a.names() {
		if at, ok := strings.CutSuffix(x, " "+meal); ok {
			list = append(list, at)
		}
	}
	return list
}

func TestTastes(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-02T06:00:00Z") // a Monday
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	first := ama.meals()
	same(t, "nothing said yet", len(first.get("tastes").(obj)), 0)
	id := first.planned("2026-03-04", "dinner")["meal_id"].(string)
	// It is there twice, and one of them was eaten.
	ama.want(200, "PUT", "/v1/meals/plan/2026-03-02/lunch", obj{"meal_id": id})
	ama.want(204, "PUT", "/v1/meals/logs/"+testID(1), but(ate("2026-03-02", "lunch", "It"), obj{"meal_id": id, "planned": true}))

	kept := ama.taste(id, "never", false)
	same(t, "said", kept.get("tastes", id, "me"), "never")
	if at := kept.where(id); !slices.Contains(at, "2026-03-04 dinner") {
		t.Errorf("it left the plan without being asked to: %v", at)
	}
	// Meals that don't suit someone get changed, but this one was kept.
	if at := ama.want(200, "POST", "/v1/meals/plan", obj{"monday": "2026-03-02", "how": "fix"}).where(id); !slices.Contains(at, "2026-03-04 dinner") {
		t.Errorf("a kept meal went: %v", at)
	}
	was := kept.names()
	gone := ama.taste(id, "never", true)
	same(t, "only what was eaten", strings.Join(gone.where(id), ","), "2026-03-02 lunch")
	for i, x := range gone.names() {
		if x != was[i] && !strings.HasSuffix(was[i], " "+id) {
			t.Errorf("%s became %s", was[i], x)
		}
	}
	for _, x := range gone.names() {
		if strings.HasSuffix(x, " ") {
			t.Errorf("nothing at %s", x)
		}
	}
	for range 8 { // no new plan and no pick brings it back
		ama.want(200, "POST", "/v1/meals/plan", obj{"monday": "2026-03-09", "how": "again"})
		if at := ama.want(200, "PUT", "/v1/meals/plan/2026-03-05/dinner", obj{"meal_id": nil}).where(id); len(at) != 1 {
			t.Fatalf("it is back: %v", at)
		}
	}
	// Choosing it by hand still works, and a copy of the week leaves it out.
	same(t, "by hand", len(ama.want(200, "PUT", "/v1/meals/plan/2026-03-05/dinner", obj{"meal_id": id}).where(id)), 2)
	same(t, "not in the copy", len(ama.want(200, "POST", "/v1/meals/plan", obj{"monday": "2026-03-09", "how": "copy"}).where(id)), 2)

	same(t, "as usual again", len(ama.taste(id, "usual", false).get("tastes").(obj)), 0)
	same(t, "more often", ama.taste(id, "more", true).get("tastes", id, "me"), "more")
	ama.refused(422, "invalid", "PUT", "/v1/meals/tastes/"+id, obj{"plan": "often"}, "plan")

	// Nobody else sees it, until they plan together.
	a.link(ama, kofi, false)
	same(t, "his own", len(kofi.meals().get("tastes").(obj)), 0)
	ama.want(200, "PUT", "/v1/kitchen/ask", nil)
	kofi.want(200, "POST", "/v1/kitchen/join", nil)
	same(t, "hers", kofi.meals().get("tastes", id, "partner"), "more")
	same(t, "not his", kofi.meals().get("tastes", id, "me"), nil)
	theirs := kofi.taste(id, "never", true)
	same(t, "both", theirs.get("tastes", id, "me").(string)+theirs.get("tastes", id, "partner").(string), "nevermore")
	for range 5 {
		if at := ama.want(200, "POST", "/v1/meals/plan", obj{"monday": "2026-03-09", "how": "again"}).where(id); slices.ContainsFunc(at, func(x string) bool { return x > "2026-03-09" }) {
			t.Fatalf("one of them never wants it: %v", at)
		}
	}
	ama.refused(404, "not_found", "PUT", "/v1/meals/tastes/no_such_meal", obj{"plan": "never"})
	ama.want(204, "POST", "/v1/me/delete", obj{"password": password})
	same(t, "gone with her account", kofi.meals().get("tastes", id, "partner"), nil)
	if left := a.find(ama.id); len(left) > 0 {
		t.Errorf("still there: %v", left)
	}
}

// Someone can't leave out so much that nothing is left to plan.
func TestTooFewMeals(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	list := []string{}
	for _, m := range meals.BuiltIn().Meals {
		if slices.Contains(m.Suits, meals.Breakfast) && !m.OnlyChosen {
			list = append(list, m.ID)
		}
	}
	for _, id := range list[2:] {
		ama.taste(id, "never", false)
	}
	ama.refused(409, "too_few_meals", "PUT", "/v1/meals/tastes/"+list[0], obj{"plan": "never"})
	if _, ok := ama.meals().get("tastes").(obj)[list[0]]; ok {
		t.Error("it was saved all the same")
	}
	ama.taste(list[2], "usual", false)
	ama.taste(list[0], "never", false)
}

// What was typed in weeks ago can be logged again, each thing once.
func TestHadBefore(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-30T12:00:00Z")
	ama := a.add("Ama", "Africa/Accra")
	put := func(n int, day, name string, more obj) {
		ama.want(204, "PUT", "/v1/meals/logs/"+testID(n), but(ate(day, nil, name), more))
	}
	put(1, "2026-03-01", "Kelewele", obj{"kcal": 300})
	put(2, "2026-03-08", "kelewele", obj{"kcal": 350})
	put(3, "2026-03-05", "Fried rice", nil)
	put(4, "2026-03-29", "Meat pie", nil)
	put(5, "2026-03-06", "Waakye", obj{"meal_id": "waakye_bowl", "planned": true})
	put(6, "2025-12-01", "Bofrot", nil)
	put(7, "2026-03-07", "Dinner", obj{"skipped": true, "time_id": "dinner", "kcal": 0, "protein_g": 0, "carbs_g": 0, "fat_g": 0})
	got := ama.meals()
	same(t, "two things", len(got.list("had_before")), 2)
	same(t, "the newest first", got.get("had_before", 0, "kcal"), 350.0)
	same(t, "and the older one", got.get("had_before", 1, "name"), "Fried rice")
	same(t, "the last two weeks are in the logs", got.get("logs", 0, "name"), "Meat pie")
}
