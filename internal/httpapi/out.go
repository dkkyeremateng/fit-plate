package httpapi

import (
	"net/http"
	"slices"

	"fitplate/internal/meals"
	"fitplate/internal/store"
	"fitplate/internal/training"
)

const outLate = 6 // how many days later a log can still say that a meal was eaten out

// usualOut is a meal someone eats out every week, and on which days.
type usualOut struct {
	TimeID string `json:"time_id"`
	Days   []int  `json:"days"`
}

// outReply is what a meal out counts as.
type outReply struct {
	Kcal  int  `json:"kcal"`
	Known bool `json:"known"` // from their log. Else it is an average
}

func usualOuts(p store.FoodProfile) []usualOut {
	out := []usualOut{}
	for _, t := range p.Times {
		x := usualOut{t.ID, []int{}}
		for _, u := range p.Out.Usual {
			if u.Time == t.ID {
				x.Days = append(x.Days, u.Weekday)
			}
		}
		if len(x.Days) > 0 {
			out = append(out, x)
		}
	}
	return out
}

func readUsualOut(in []usualOut, times []meals.Time) (list []meals.Usual, why string) {
	seen := map[string]bool{}
	for _, x := range in {
		if !slices.ContainsFunc(times, func(t meals.Time) bool { return t.ID == x.TimeID }) || seen[x.TimeID] || !weekdays(x.Days) {
			return nil, "Use each of your meal times once, with days from 1 for Monday to 7 for Sunday."
		}
		seen[x.TimeID] = true
		for _, day := range x.Days {
			list = append(list, meals.Usual{Weekday: day, Time: x.TimeID})
		}
	}
	return list, ""
}

// lessOn is how much smaller someone's plates of a day are than they would be without meals out on other days.
func lessOn(t *store.Table, e meals.Eater, date string, plates map[string]meals.Plate) (kcal int) {
	e.Away.Least = 0
	for _, p := range e.Day(t.Library, date, t.Plan[date]) {
		kcal += p.Kcal
	}
	for _, p := range plates {
		kcal -= p.Kcal
	}
	return max(0, kcal)
}

// setOut says that someone eats out on a day, or that they are home after all. In a shared kitchen it can be for both.
func (s *server) setOut(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Times []string `json:"time_ids"`
		Out   bool     `json:"out"`
		Both  bool     `json:"both"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	day := r.PathValue("date")
	t, err := s.store.ChangeTable(r.Context(), u.ID, s.today(u), func(t *store.Table) (*store.Checked, error) {
		if training.AddDays(day, 0) != day || day < t.Today || day > t.LastDay() {
			return nil, notFound("Choose a day from today to the end of your plan.")
		}
		if in.Both && t.Partner == nil {
			return nil, invalid(fieldError{"both", "Only for two people who share a kitchen."})
		}
		who := []*store.FoodProfile{&t.Me}
		if in.Both {
			who = append(who, t.Partner)
		}
		for _, id := range in.Times {
			if !slices.ContainsFunc(who, func(p *store.FoodProfile) bool {
				return slices.ContainsFunc(p.Times, func(x meals.Time) bool { return x.ID == id })
			}) {
				return nil, invalid(fieldError{"time_ids", "Use your meal times."})
			}
		}
		if len(in.Times) == 0 {
			return nil, invalid(fieldError{"time_ids", "Name at least one meal."})
		}
		for _, p := range who {
			t.SetOut(p, day, in.Times, in.Out)
		}
		return nil, nil
	})
	if err != nil {
		return err
	}
	return s.replyMeals(w, r, u, t)
}
