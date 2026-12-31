package httpapi

import (
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"fitplate/internal/meals"
	"fitplate/internal/store"
)

// Asking to add something for everyone, and the pages of the people who check it.

const mostReason = 300

var (
	notReviewer = problem{Status: http.StatusForbidden, Code: "not_allowed", Title: "Your account can't check what people send."}
	outOfDate   = problem{Status: http.StatusConflict, Code: "request_changed", Title: "This was changed, taken back or answered a moment ago. Look at it again."}
	noRequest   = notFound("They took this request back.")
	noShared    = notFound("Nobody has this any more.")
)

func onDay(u store.User, at time.Time) string { return at.In(u.Location()).Format(time.DateOnly) }

func dayOrNil(u store.User, at *time.Time) *string {
	if at == nil {
		return nil
	}
	day := onDay(u, *at)
	return &day
}

/* ---- Asking ---- */

type askReply struct {
	State   string  `json:"state"`
	Mine    bool    `json:"mine"`
	Asked   string  `json:"asked_on"`
	Decided *string `json:"answered_on"`
	Reason  *string `json:"reason"`
}

func replyAsk(u store.User, t *store.Table, id string) *askReply {
	a, ok := t.Asks[id]
	if !ok {
		return nil
	}
	return &askReply{a.State, a.From == u.ID, onDay(u, a.Asked), dayOrNil(u, a.Decided), orNil(a.Reason)}
}

func (s *server) askFood(w http.ResponseWriter, r *http.Request, u store.User) error {
	return s.ask(w, r, u, func(t *store.Table, id string) bool { _, ok := t.OwnFood(id); return ok })
}

func (s *server) askMeal(w http.ResponseWriter, r *http.Request, u store.User) error {
	return s.ask(w, r, u, func(t *store.Table, id string) bool { _, ok := t.OwnMeal(id); return ok })
}

func (s *server) ask(w http.ResponseWriter, r *http.Request, u store.User, has func(*store.Table, string) bool) error {
	return s.changeOwn(w, r, u, func(id, today string) (*store.Table, error) {
		t, err := s.store.AskForAll(r.Context(), u.ID, today, id, func(t *store.Table) error {
			if !has(t, id) {
				return notFound("Save it before you ask.")
			}
			_, food := t.Shared.FindFood(id)
			if _, meal := t.Shared.Find(id); food || meal {
				return problem{Status: http.StatusConflict, Code: "already_added", Title: "Everyone has it already."}
			}
			return unfit(t.Library, id, "")
		})
		switch {
		case errors.Is(err, store.ErrTaken):
			return nil, problem{Status: http.StatusConflict, Code: "already_asked", Title: "It is already waiting to be checked."}
		case errors.Is(err, store.ErrTooMany):
			return nil, problem{Status: http.StatusConflict, Code: "too_many", Title: "You have 20 requests waiting, which is the most. Wait for an answer first."}
		case errors.Is(err, store.ErrNotFound): // a food in it went with a new release
			return nil, invalid(fieldError{"foods", "A food in it is gone. Take it out first."})
		}
		return t, err
	})
}

// unfit says what is still missing before everyone can have it.
func unfit(l *meals.Library, id, at string) error {
	var fields []fieldError
	for _, need := range store.Unfit(l, id) {
		if need == "steps" {
			fields = append(fields, fieldError{at + "steps", "Add at least two steps, so other people can cook it."})
		} else {
			fields = append(fields, fieldError{at + "values", "Add the food values of everything in it."})
		}
	}
	if fields == nil {
		return nil
	}
	return invalid(fields...)
}

func (s *server) unaskOwn(w http.ResponseWriter, r *http.Request, u store.User) error {
	return s.changeOwn(w, r, u, func(id, today string) (*store.Table, error) {
		return s.store.Unask(r.Context(), u.ID, today, id)
	})
}

/* ---- Checking ---- */

// reviewer keeps everybody out who doesn't check for this app.
func (s *server) reviewer(h userHandler) userHandler {
	return func(w http.ResponseWriter, r *http.Request, u store.User) error {
		if !u.CanReview {
			return notReviewer
		}
		return h(w, r, u)
	}
}

type alikeReply struct {
	ID   string `json:"id"`
	Name string `json:"name"`
}

type checkFoodReply struct {
	Food  meals.Food    `json:"food"`
	Typed meals.OwnFood `json:"typed"`
	Alike []alikeReply  `json:"alike"`
}

type checkMealReply struct {
	Meal  mealReply     `json:"meal"`
	Typed meals.OwnMeal `json:"typed"`
	Alike []alikeReply  `json:"alike"`
}

type requestReply struct {
	ID      string           `json:"id"`
	Version int              `json:"version"`
	From    string           `json:"from"`
	Asked   string           `json:"asked_on"`
	Meal    *checkMealReply  `json:"meal"`
	Foods   []checkFoodReply `json:"foods"`
}

type answerReply struct {
	ID      string  `json:"id"`
	Kind    string  `json:"kind"`
	Name    string  `json:"name"`
	From    string  `json:"from"`
	Asked   string  `json:"asked_on"`
	Decided *string `json:"answered_on"`
	By      *string `json:"answered_by"`
	State   string  `json:"state"`
	Reason  *string `json:"reason"`
}

type sharedReply struct {
	Added   string          `json:"added_on"`
	By      *string         `json:"added_by"`
	Changed *string         `json:"changed_on"`
	Meal    *checkMealReply `json:"meal"`
	Food    *checkFoodReply `json:"food"`
}

type reviewReply struct {
	Waiting  []requestReply `json:"waiting"`
	Answered []answerReply  `json:"answered"`
	Shared   []sharedReply  `json:"shared"`
}

// checkFood is a food next to the ones that look like it. The library has it already.
func checkFood(l, now *meals.Library, f meals.OwnFood) checkFoodReply {
	food, _ := now.FindFood(f.ID)
	out := checkFoodReply{food, f, []alikeReply{}}
	for _, id := range l.AlikeFoods(f) {
		x, _ := l.FindFood(id)
		out.Alike = append(out.Alike, alikeReply{id, x.Name})
	}
	return out
}

func checkMeal(l, now *meals.Library, m meals.OwnMeal) *checkMealReply {
	meal, _ := now.Find(m.ID)
	out := &checkMealReply{mealReply{meal, replyNutrition(meal.Base())}, m, []alikeReply{}}
	for _, id := range l.AlikeMeals(m) {
		x, _ := l.Find(id)
		out.Alike = append(out.Alike, alikeReply{id, x.ShortName})
	}
	return out
}

func (s *server) getReview(w http.ResponseWriter, r *http.Request, u store.User) error {
	l := s.store.Library()
	waiting, answered, shared, err := s.store.Review(r.Context())
	if err != nil {
		return err
	}
	out := reviewReply{[]requestReply{}, []answerReply{}, []sharedReply{}}
	for _, q := range waiting {
		one := requestReply{ID: q.ID, Version: q.Version, From: q.From, Asked: onDay(u, q.Ask.Asked), Foods: []checkFoodReply{}}
		own := meals.Own{Foods: q.News()}
		if q.Meal != nil {
			own.Meals = []meals.OwnMeal{*q.Meal}
		}
		now := l.Wider(own)
		for _, f := range own.Foods {
			one.Foods = append(one.Foods, checkFood(l, now, f))
		}
		if q.Meal != nil {
			one.Meal = checkMeal(l, now, *q.Meal)
		}
		out.Waiting = append(out.Waiting, one)
	}
	for _, q := range answered {
		kind := "food"
		if q.Meal != nil {
			kind = "meal"
		}
		out.Answered = append(out.Answered, answerReply{q.ID, kind, q.Name(), q.From, onDay(u, q.Ask.Asked), dayOrNil(u, q.Decided), orNil(q.By), q.State, orNil(q.Reason)})
	}
	for _, x := range shared {
		one := sharedReply{Added: onDay(u, x.Added), By: orNil(x.By), Changed: dayOrNil(u, x.Changed)}
		if x.Food != nil {
			f := checkFood(l, l, *x.Food)
			one.Food = &f
		} else {
			one.Meal = checkMeal(l, l, *x.Meal)
		}
		out.Shared = append(out.Shared, one)
	}
	return reply(w, out)
}

// decided answers with what is left to check.
func (s *server) decided(w http.ResponseWriter, r *http.Request, u store.User, err error, gone problem) error {
	switch {
	case errors.Is(err, store.ErrNotFound):
		return gone
	case errors.Is(err, store.ErrRevision):
		return outOfDate
	case err != nil:
		return err
	}
	return s.getReview(w, r, u)
}

func readReason(text string) (string, error) {
	text = meals.Tidy(text)
	if n := utf8.RuneCountInString(text); n < 2 || n > mostReason {
		return "", invalid(fieldError{"reason", "Say why, in at most 300 letters. They see what you write."})
	}
	return text, nil
}

// checked looks at a food or a meal as it will be for everyone, and gives back the library with it. The fields start with at.
func checked(l *meals.Library, f *meals.OwnFood, m *meals.OwnMeal, at string) (*meals.Library, error) {
	var wrong []meals.Wrong
	var own meals.Own
	id := ""
	if f != nil {
		wrong, id = l.CheckFood(f), f.ID
		own.Foods = []meals.OwnFood{*f}
	} else {
		m.From, m.Instead = "", false // only for a kitchen
		wrong, id = l.CheckMeal(m), m.ID
		own.Meals = []meals.OwnMeal{*m}
	}
	for i := range wrong {
		wrong[i].Field = at + wrong[i].Field
	}
	if err := wrongs(wrong); err != nil {
		return l, err
	}
	now := l.Wider(own)
	return now, unfit(now, id, at)
}

func (s *server) addForAll(w http.ResponseWriter, r *http.Request, u store.User) error {
	id, err := logID(r)
	if err != nil {
		return err
	}
	var in struct {
		Version int            `json:"version"`
		Meal    *meals.OwnMeal `json:"meal"`
		Foods   []struct {
			ID   string        `json:"id"`
			Food meals.OwnFood `json:"food"`
		} `json:"foods"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	err = s.store.Decide(r.Context(), u.ID, id, in.Version, func(q *store.Request, l *meals.Library) (add meals.Own, _ string, err error) {
		if (q.Meal != nil) != (in.Meal != nil) {
			return add, "", invalid(fieldError{"meal", "Send the meal for a meal, and only the food for a food."})
		}
		news := q.News()
		for i, x := range in.Foods {
			at := fmt.Sprintf("foods[%d]", i)
			if !slices.ContainsFunc(news, func(f meals.OwnFood) bool { return f.ID == x.ID }) || slices.ContainsFunc(add.Foods, func(f meals.OwnFood) bool { return f.ID == x.ID }) {
				return add, "", invalid(fieldError{at + ".id", "Send each new food of the request at most once."})
			}
			if in.Meal != nil && !slices.ContainsFunc(in.Meal.Foods, func(a meals.Amount) bool { return a.Food == x.ID }) {
				continue // one of ours took its place
			}
			x.Food.ID = x.ID
			if l, err = checked(l, &x.Food, nil, at+".food."); err != nil {
				return add, "", err
			}
			add.Foods = append(add.Foods, x.Food)
		}
		if in.Meal == nil {
			if len(add.Foods) == 0 {
				return add, "", invalid(fieldError{"foods", "Send the food."})
			}
			return add, "", nil
		}
		in.Meal.ID = q.Item
		if _, err = checked(l, nil, in.Meal, "meal."); err != nil {
			return add, "", err
		}
		add.Meals = []meals.OwnMeal{*in.Meal}
		return add, "", nil
	})
	return s.decided(w, r, u, err, noRequest)
}

func (s *server) refuseRequest(w http.ResponseWriter, r *http.Request, u store.User) error {
	id, err := logID(r)
	if err != nil {
		return err
	}
	var in struct {
		Version int    `json:"version"`
		Reason  string `json:"reason"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	reason, err := readReason(in.Reason)
	if err != nil {
		return err
	}
	err = s.store.Decide(r.Context(), u.ID, id, in.Version, func(*store.Request, *meals.Library) (meals.Own, string, error) { return meals.Own{}, reason, nil })
	return s.decided(w, r, u, err, noRequest)
}

func (s *server) changeShared(w http.ResponseWriter, r *http.Request, u store.User) error {
	id, err := logID(r)
	if err != nil {
		return err
	}
	var in struct {
		Food *meals.OwnFood `json:"food"`
		Meal *meals.OwnMeal `json:"meal"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	err = s.store.ChangeShared(r.Context(), u.ID, id, func(x *store.Shared, l *meals.Library) error {
		if (x.Food != nil) != (in.Food != nil) || (x.Meal != nil) != (in.Meal != nil) {
			return invalid(fieldError{"meal", "Send a food for a food, and a meal for a meal."})
		}
		at := "meal."
		if x.Food = in.Food; in.Food != nil {
			at, in.Food.ID = "food.", id
		}
		if x.Meal = in.Meal; in.Meal != nil {
			in.Meal.ID = id
		}
		_, err := checked(l, in.Food, in.Meal, at)
		return err
	})
	return s.decided(w, r, u, err, noShared)
}

func (s *server) removeShared(w http.ResponseWriter, r *http.Request, u store.User) error {
	id, err := logID(r)
	if err != nil {
		return err
	}
	var in struct {
		Reason string `json:"reason"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	reason, err := readReason(in.Reason)
	if err != nil {
		return err
	}
	err = s.store.RemoveShared(r.Context(), u.ID, id, reason, func(l *meals.Library) error {
		if in := store.Uses(l, id); len(in) > 0 {
			return problem{Status: http.StatusConflict, Code: "in_a_meal", Title: "It is in " + strings.Join(in, ", ") + ". Take it out there first."}
		}
		return nil
	})
	return s.decided(w, r, u, err, noShared)
}
