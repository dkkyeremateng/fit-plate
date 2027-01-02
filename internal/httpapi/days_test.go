package httpapi

import (
	"testing"
	"time"
)

func TestTrainingDays(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra") // Monday 18:00
	plan := func() []any {
		p := ama.want(200, "GET", "/v1/training/plan", nil)
		return []any{p.get("workouts_a_week"), p.list("training_days"), p.get("days_chosen")}
	}
	goal := func() any { return ama.progress().get("activity", "weekly_goals", "workouts") }
	days := func(list ...int) { ama.want(200, "PUT", "/v1/training/plan/days", obj{"days": list}) }
	same(t, "a suggestion at first", plan(), []any{3.0, []any{1.0, 3.0, 5.0}, false})
	before := ama.want(200, "GET", "/v1/training", nil).list("workouts")

	days(6, 2, 4, 7)
	same(t, "chosen, in order", plan(), []any{4.0, []any{2.0, 4.0, 6.0, 7.0}, true})
	same(t, "the goal of this week", goal(), 4.0)
	same(t, "the workouts stay", ama.want(200, "GET", "/v1/training", nil).list("workouts"), before)
	same(t, "the reminder suggests them", ama.want(200, "GET", "/v1/me/reminders", nil).list("days"), []any{2.0, 4.0, 6.0, 7.0})

	// A plan with as many workouts keeps the days, and another number takes its usual ones.
	in := with(answers("stay_fit", 30, "some"), "workouts_a_week", 4)
	ama.accept(in, ama.draft(in))
	same(t, "the same number", plan(), []any{4.0, []any{2.0, 4.0, 6.0, 7.0}, true})
	a.at("2026-03-11T18:00:00Z")
	in = with(in, "workouts_a_week", 2)
	ama.accept(in, ama.draft(in))
	same(t, "another number", plan(), []any{2.0, []any{1.0, 4.0}, true})
	same(t, "and its goal", goal(), 2.0)
	ama.want(204, "DELETE", "/v1/training/plan", nil)
	same(t, "the standard workouts keep the days", plan(), []any{2.0, []any{1.0, 4.0}, true})
	planned, err := a.store.PlannedDays(t.Context(), ama.id)
	if err != nil {
		t.Fatal(err)
	}
	for end, want := range map[string]int{"2026-03-02": 3, "2026-03-09": 4, "2026-03-16": 2} {
		at, _ := time.Parse(time.DateOnly, end)
		same(t, "the week that ends before "+end, planned(at), want)
	}

	for _, bad := range []obj{{"days": []int{}}, {"days": []int{1}}, {"days": []int{1, 2, 3, 4, 5}}, {"days": []int{0, 1}}, {"days": []int{7, 8}}, {"days": []int{1, 1}}, {}} {
		ama.refused(422, "invalid", "PUT", "/v1/training/plan/days", bad, "days")
	}
}

func TestRemindersFollowTheTrainingDays(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra") // Monday 18:00
	ama.reminded(phoneAddress)
	ama.want(200, "PUT", "/v1/me/reminders", obj{"days": []int{1, 3}, "time": "18:30"})
	same(t, "other days than the plan has are only for the reminder", ama.want(200, "GET", "/v1/training/plan", nil).list("training_days"), []any{1.0, 3.0, 5.0})
	ama.want(200, "PUT", "/v1/training/plan/days", obj{"days": []int{2, 4}})
	a.later(35 * time.Minute)
	a.sends(0, "Monday isn't one of them any more")
	a.later(24 * time.Hour)
	a.sends(1, "Tuesday is")
	ama.want(200, "PUT", "/v1/me/reminders", obj{"time": "19:30"})
	same(t, "a new time keeps the days", ama.want(200, "GET", "/v1/me/reminders", nil).list("days"), []any{2.0, 4.0})
	a.at("2026-03-04T19:00:00Z") // Wednesday
	ama.want(200, "PUT", "/v1/training/plan/days", obj{"days": []int{3, 5}})
	a.later(35 * time.Minute)
	a.sends(1, "today was added before its time")
	a.at("2026-03-05T19:00:00Z") // Thursday, moved to the usual time
	ama.want(204, "PATCH", "/v1/recovery/2026-03-05", obj{"train_at": 19*60 + 30})
	a.later(35 * time.Minute)
	a.sends(1, "training on another day")
	a.at("2026-03-06T20:00:00Z") // Friday, after its time
	a.sends(1, "a little late")
	a.at("2026-03-07T20:00:00Z")
	ama.want(200, "PUT", "/v1/training/plan/days", obj{"days": []int{3, 6}})
	a.sends(0, "added after its time")
}
