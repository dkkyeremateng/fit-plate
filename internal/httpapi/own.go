package httpapi

import (
	"errors"
	"net/http"
	"slices"
	"strings"

	"fitplate/internal/meals"
	"fitplate/internal/store"
)

// The most a kitchen can add. Two that become one may have more.
const (
	mostOwnFoods = 200
	mostOwnMeals = 100
)

// ownReply is what a kitchen added: each as it is in the library, and as they typed it.
type ownReply struct {
	Foods []ownFoodReply `json:"foods"`
	Meals []ownMealReply `json:"meals"`
}

type ownFoodReply struct {
	Food  meals.Food    `json:"food"`
	Typed meals.OwnFood `json:"typed"`
	Ask   *askReply     `json:"request"`
}

type ownMealReply struct {
	Meal  mealReply      `json:"meal"`
	Typed meals.OwnMeal  `json:"typed"`
	Photo *string        `json:"photo"`
	Drawn bool           `json:"drawn"`
	Draw  *store.Drawing `json:"drawing"`
	Ask   *askReply      `json:"request"`
	Food  *meals.Food    `json:"food,omitempty"` // what goes on the market list for something they buy ready
}

func replyOwn(u store.User, t *store.Table) ownReply {
	out := ownReply{[]ownFoodReply{}, []ownMealReply{}}
	for _, typed := range t.Own.Foods {
		f, _ := t.Library.FindFood(typed.ID)
		out.Foods = append(out.Foods, ownFoodReply{f, typed, replyAsk(u, t, typed.ID)})
	}
	for _, typed := range t.Own.Meals {
		m, _ := t.Library.Find(typed.ID)
		p := t.Photos[typed.ID]
		one := ownMealReply{replyMeal(m), typed, orNil(p.Tag), p.Drawn, p.Drawing, replyAsk(u, t, typed.ID), nil}
		if f, ok := t.Library.FindFood(typed.ID); ok && m.Ready {
			one.Food = &f
		}
		out.Meals = append(out.Meals, one)
	}
	return out
}

func wrongs(list []meals.Wrong) error {
	if len(list) == 0 {
		return nil
	}
	var fields []fieldError
	for _, w := range list {
		fields = append(fields, fieldError{w.Field, w.Why})
	}
	return invalid(fields...)
}

var idTaken = problem{Status: http.StatusConflict, Code: "id_taken", Title: "That ID is in use. Make a new one."}

// changeOwn answers with someone's meals after a change to what their kitchen added.
func (s *server) changeOwn(w http.ResponseWriter, r *http.Request, u store.User, change func(id, today string) (*store.Table, error)) error {
	id, err := logID(r)
	if err != nil {
		return err
	}
	t, err := change(id, s.today(u))
	if err != nil {
		return err
	}
	return s.replyMeals(w, r, u, t)
}

func (s *server) setOwnFood(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		meals.OwnFood
		Every *int `json:"every_weeks"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	every := value(in.Every)
	if in.Every != nil && (in.Category != meals.Basics || !slices.Contains(basicWeeks, every)) {
		return invalid(fieldError{"every_weeks", "Use 0, 1, 2, 4, 8 or 12 weeks, and only for Basics."})
	}
	return s.changeOwn(w, r, u, func(id, today string) (*store.Table, error) {
		in.ID = id
		return s.store.SetOwnFood(r.Context(), u.ID, today, in.OwnFood, every, func(t *store.Table, f *meals.OwnFood) error {
			_, old := t.OwnFood(id)
			if _, meal := t.OwnMeal(id); meal {
				return idTaken
			}
			if !old && len(t.Own.Foods) >= mostOwnFoods {
				return problem{Status: http.StatusConflict, Code: "too_many", Title: "You have added 200 foods, which is the most. Delete some first."}
			}
			return wrongs(t.Library.CheckFood(f))
		})
	})
}

func (s *server) removeOwnFood(w http.ResponseWriter, r *http.Request, u store.User) error {
	return s.changeOwn(w, r, u, func(id, today string) (*store.Table, error) {
		return s.store.RemoveOwnFood(r.Context(), u.ID, today, id, func(t *store.Table) error {
			if _, meal := t.OwnMeal(id); meal {
				return notFound("There is no such food.")
			}
			var in []string
			for _, m := range t.Own.Meals {
				if slices.ContainsFunc(m.Foods, func(i meals.Amount) bool { return i.Food == id }) {
					in = append(in, m.Name)
				}
			}
			if len(in) > 0 {
				return problem{Status: http.StatusConflict, Code: "in_a_meal", Title: "It is in " + strings.Join(in, ", ") + ". Take it out there first."}
			}
			return nil
		})
	})
}

func (s *server) setOwnMeal(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		meals.OwnMeal
		InPot bool `json:"in_pot"` // it is what they cooked where the meal it started from was planned
	}
	if err := read(r, &in); err != nil {
		return err
	}
	return s.changeOwn(w, r, u, func(id, today string) (*store.Table, error) {
		in.ID = id
		return s.store.SetOwnMeal(r.Context(), u.ID, today, in.OwnMeal, in.InPot, func(t *store.Table, m *meals.OwnMeal) error {
			if in.InPot && in.From == "" {
				return invalid(fieldError{"in_pot", "Say which meal it started from."})
			}
			was, old := t.OwnMeal(id)
			if _, food := t.OwnFood(id); food {
				return idTaken
			}
			if !old && len(t.Own.Meals) >= mostOwnMeals {
				return problem{Status: http.StatusConflict, Code: "too_many", Title: "You have added 100 meals, which is the most. Delete some first."}
			}
			if m.Plate == nil { // an app from before there were words for the plate. To take them away, send an empty list
				m.Plate = was.Plate
			}
			return wrongs(t.Library.CheckMeal(m))
		})
	})
}

func (s *server) removeOwnMeal(w http.ResponseWriter, r *http.Request, u store.User) error {
	return s.changeOwn(w, r, u, func(id, today string) (*store.Table, error) {
		return s.store.RemoveOwnMeal(r.Context(), u.ID, today, id)
	})
}

func (s *server) getOwnPhoto(w http.ResponseWriter, r *http.Request, u store.User) error {
	id, err := logID(r)
	if err != nil {
		return err
	}
	raw, tag, err := s.store.OwnPhoto(r.Context(), u.ID, id)
	return replyPicture(w, r, raw, tag, err)
}

func (s *server) setOwnPhoto(w http.ResponseWriter, r *http.Request, u store.User) error {
	picture, err := readPicture(r)
	if err != nil {
		return err
	}
	return s.changeOwn(w, r, u, func(id, today string) (*store.Table, error) {
		t, err := s.store.SetOwnPhoto(r.Context(), u.ID, today, id, picture)
		if errors.Is(err, store.ErrNotFound) {
			return nil, notFound("Save the meal before its picture.")
		} else if err != nil {
			return nil, err
		}
		if m, _ := t.OwnMeal(id); m.Ready != nil {
			return t, nil // a bottle isn't a plate of food, so it keeps its photo
		}
		err = s.drawNew(r, u, func(ask store.DrawAsk) (started bool, err error) {
			now, started, err := s.store.DrawOwn(r.Context(), u.ID, today, id, ask)
			if err == nil {
				t = now
			}
			return started, err
		})
		return t, err
	})
}

func (s *server) removeOwnPhoto(w http.ResponseWriter, r *http.Request, u store.User) error {
	return s.changeOwn(w, r, u, func(id, today string) (*store.Table, error) {
		return s.store.RemoveOwnPhoto(r.Context(), u.ID, today, id)
	})
}
