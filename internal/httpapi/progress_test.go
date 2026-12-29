package httpapi

import (
	"fmt"
	"reflect"
	"testing"
	"time"
)

func (p person) progress() answer {
	p.t.Helper()
	return p.want(200, "GET", "/v1/progress", nil)
}

func (p person) weigh(day string, kg float64) {
	p.t.Helper()
	p.want(204, "PUT", "/v1/weights/"+day, obj{"weight_kg": kg})
}

func (p person) walk(days ...string) {
	p.t.Helper()
	for _, day := range days {
		p.want(204, "PUT", "/v1/walks/"+day, nil)
	}
}

func same(t *testing.T, what string, got, want any) {
	t.Helper()
	if !reflect.DeepEqual(got, want) {
		t.Errorf("%s: got %v, want %v", what, got, want)
	}
}

func TestWeights(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-15T09:00:00Z")
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	none := ama.progress()
	same(t, "days at first", none.list("weight", "days"), []any{})
	same(t, "average at first", none.get("weight", "average_kg"), nil)

	// Two in the week before is too few to say how the weight changed.
	for day, kg := range map[string]float64{"2026-03-02": 74, "2026-03-04": 74, "2026-03-09": 72, "2026-03-12": 71.04, "2026-03-15": 71} {
		ama.weigh(day, kg)
	}
	got := ama.progress()
	same(t, "average", got.get("weight", "average_kg"), 71.33)
	same(t, "change with two weights before", got.get("weight", "change_kg"), nil)
	same(t, "first day", got.get("weight", "days", 0), obj{"logged_on": "2026-03-02", "weight_kg": 74.0, "average_kg": 74.0})
	same(t, "rounded to 0.1 kg, with its own seven days", got.get("weight", "days", 3), obj{"logged_on": "2026-03-12", "weight_kg": 71.0, "average_kg": 71.5})
	ama.weigh("2026-03-08", 73)
	same(t, "change", ama.progress().get("weight", "change_kg"), -2.3)

	ama.weigh("2026-03-15", 80) // a second one that day takes its place
	got = ama.progress()
	same(t, "number of days", len(got.list("weight", "days")), 6)
	same(t, "newest", got.get("weight", "days", 5, "weight_kg"), 80.0)
	ama.want(204, "DELETE", "/v1/weights/2026-03-15", nil)
	ama.want(204, "DELETE", "/v1/weights/2026-03-15", nil)
	same(t, "after removing one", len(ama.progress().list("weight", "days")), 5)

	a.at("2026-03-29T09:00:00Z") // old weights stay on the chart, but aren't this week's average
	same(t, "average two weeks later", ama.progress().get("weight", "average_kg"), nil)
	same(t, "someone else's weights", kofi.progress().list("weight", "days"), []any{})

	for _, kg := range []any{34.9, 250.1, nil} {
		ama.refused(422, "invalid", "PUT", "/v1/weights/2026-03-29", obj{"weight_kg": kg}, "weight_kg")
	}
	for _, day := range []string{"2026-03-30", "2024-03-01", "2026-02-30", "today"} {
		ama.refused(422, "invalid", "PUT", "/v1/weights/"+day, obj{"weight_kg": 70}, "date")
		ama.refused(422, "invalid", "PUT", "/v1/walks/"+day, nil, "date")
	}
}

// Days follow the person's own time zone, so tomorrow starts earlier in some places.
func TestWalksAndTimeZones(t *testing.T) {
	a := newApp(t)
	a.at("2026-03-01T23:30:00Z") // Sunday night in Accra, Monday morning in Tokyo
	ama, yuki := a.add("Ama", "Africa/Accra"), a.add("Yuki", "Asia/Tokyo")
	ama.refused(422, "invalid", "PUT", "/v1/walks/2026-03-02", nil, "date")
	yuki.walk("2026-03-02", "2026-03-02", "2026-02-27")
	same(t, "walks", yuki.progress().list("activity", "walk_days"), []any{"2026-02-27", "2026-03-02"})
	yuki.want(204, "DELETE", "/v1/walks/2026-02-27", nil)
	same(t, "walks after taking one back", yuki.progress().list("activity", "walk_days"), []any{"2026-03-02"})
	same(t, "someone else's walks", ama.progress().list("activity", "walk_days"), []any{})
}

func TestWeeklyGoals(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	goal := func() any { t.Helper(); return ama.progress().get("activity", "weekly_goals", "workouts") }
	same(t, "standard goal", goal(), 3.0)
	same(t, "walks", ama.progress().get("activity", "weekly_goals", "walks"), 4.0)
	a.at("2026-03-04T18:00:00Z")
	in := with(answers("stay_fit", 30, "some"), "workouts_a_week", 2)
	ama.accept(in, ama.draft(in))
	same(t, "a new plan counts from this week", goal(), 2.0)
	a.at("2026-03-11T18:00:00Z")
	in = with(in, "workouts_a_week", 4)
	ama.accept(in, ama.draft(in))
	same(t, "and so does the next", goal(), 4.0)
	// The week before keeps what was planned then.
	end := func(day string) time.Time { at, _ := time.Parse(time.DateOnly, day); return at }
	for monday, want := range map[string]int{"2026-03-02": 3, "2026-03-09": 2, "2026-03-16": 4} {
		if n, err := a.store.PlannedDays(t.Context(), ama.id, end(monday)); err != nil || n != want {
			t.Errorf("the week that ends before %s: %d workouts (%v), want %d", monday, n, err, want)
		}
	}
}

func TestStrength(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	id := func(n int) string { return fmt.Sprintf("0b8f5a52-6f0e-4a43-9a53-0c1f4f7a2f%02d", n) }
	ama.save(id(1), a.finished("A", done("goblet_squat", 10, 9, 12), done("plank_deadbug", 0, 30, 40)))
	a.later(time.Hour)
	ama.save(id(2), a.finished("B", done("goblet_squat", 12, 15))) // the best that day counts
	a.later(48 * time.Hour)
	ama.save(id(3), a.finished("A", done("goblet_squat", 10, 12)))
	got := ama.progress()
	same(t, "workouts", got.get("activity", "workouts_done"), 3.0)
	same(t, "workout days", got.list("activity", "workout_days"), []any{"2026-03-02", "2026-03-04"})
	lifts := map[string]any{}
	for _, l := range got.list("activity", "lifts") {
		lifts[l.(obj)["exercise_id"].(string)] = l
	}
	same(t, "squat", lifts["goblet_squat"], obj{"exercise_id": "goblet_squat", "best": obj{"weight_kg": 12.0, "reps": 15.0}, "best_on": "2026-03-02",
		"strength": []any{obj{"performed_on": "2026-03-02", "value": 18.0}, obj{"performed_on": "2026-03-04", "value": 14.0}}})
	same(t, "side_plank", lifts["plank_deadbug"], obj{"exercise_id": "plank_deadbug", "best": obj{"weight_kg": nil, "reps": 40.0}, "best_on": "2026-03-02",
		"strength": []any{obj{"performed_on": "2026-03-02", "value": 40.0}}})
	ama.want(204, "DELETE", "/v1/workouts/"+id(2), nil)
	same(t, "days after deleting one of two that day", ama.progress().list("activity", "workout_days"), []any{"2026-03-02", "2026-03-04"})
	ama.want(204, "DELETE", "/v1/workouts/"+id(1), nil)
	same(t, "days after deleting the other", ama.progress().list("activity", "workout_days"), []any{"2026-03-04"})
	a.later(500 * 24 * time.Hour)
	got = ama.signIn().progress()
	same(t, "days a long time later", got.list("activity", "workout_days"), []any{})
	same(t, "the best stays", got.get("activity", "lifts", 0, "best_on"), "2026-03-04")
	same(t, "the chart goes back a year", got.list("activity", "lifts", 0, "strength"), []any{})
}
