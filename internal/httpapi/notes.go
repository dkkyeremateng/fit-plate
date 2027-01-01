package httpapi

import (
	"context"
	"errors"
	"net/http"

	"fitplate/internal/store"
	"fitplate/internal/training"
)

type cheerReply struct {
	WorkoutID   string `json:"workout_id"`
	Name        string `json:"name"`
	PerformedOn string `json:"performed_on"`
	Seen        bool   `json:"seen"`
}

// sentReply is a workout someone chose to send. It shows what they did and nothing else, whatever they share.
type sentReply struct {
	WorkoutID   string      `json:"workout_id"`
	Name        string      `json:"name"`
	PerformedOn string      `json:"performed_on"`
	Sets        int         `json:"sets"`
	NewBests    []bestReply `json:"new_bests"`
}

// togetherReply is a meal the partner says you had together. It leaves out how much they had and every figure,
// unless they ate from one plate. Then it has the part that was left for you.
type togetherReply struct {
	ID       string         `json:"id"`
	Date     string         `json:"date"`
	TimeID   *string        `json:"time_id"`
	TimeName string         `json:"time_name"`
	MealID   *string        `json:"meal_id"`
	Name     string         `json:"name"`
	Photo    *string        `json:"photo"`
	Figures  *store.Figures `json:"figures"`
	// Estimated says those figures were worked out from a picture.
	Estimated bool `json:"estimated"`
}

// correctionReply is new figures for a meal you added already, because your partner corrected the plate you shared.
type correctionReply struct {
	ID      string         `json:"id"`
	LogID   string         `json:"log_id"`
	Date    string         `json:"date"`
	Name    string         `json:"name"`
	Figures *store.Figures `json:"figures"`
}

type notesReply struct {
	Cheered     []string          `json:"cheered"`
	Shared      []string          `json:"shared"`
	Cheers      []cheerReply      `json:"cheers"`
	Workouts    []sentReply       `json:"workouts"`
	Meals       []togetherReply   `json:"meals"`
	Corrections []correctionReply `json:"corrections"`
}

// offersFrom is the first day of the meals you are asked about: a week, like the days you can log for.
func (s *server) offersFrom(u store.User) string { return training.AddDays(s.today(u), -6) }

func (s *server) getNotes(w http.ResponseWriter, r *http.Request, u store.User) error {
	p, err := s.sees(r, u)
	if err != nil {
		return err
	}
	list, err := s.store.Notes(r.Context(), u.ID)
	if err != nil {
		return err
	}
	offers, err := s.store.MealOffers(r.Context(), u.ID, s.offersFrom(u))
	if errors.Is(err, store.ErrNotFound) {
		return noPartner // unlinked a moment ago
	} else if err != nil {
		return err
	}
	fixes, err := s.store.Corrections(r.Context(), u.ID, s.offersFrom(u))
	if errors.Is(err, store.ErrNotFound) {
		return noPartner
	} else if err != nil {
		return err
	}
	out := notesReply{[]string{}, []string{}, []cheerReply{}, []sentReply{}, []togetherReply{}, []correctionReply{}}
	for _, c := range fixes {
		out.Corrections = append(out.Corrections, correctionReply(c))
	}
	for _, o := range offers {
		out.Meals = append(out.Meals, togetherReply(o))
	}
	var fresh map[string][]training.NewBest
	for _, n := range list {
		x := n.Workout
		switch {
		case n.From == u.ID && n.Kind == store.Cheer:
			out.Cheered = append(out.Cheered, x.ID)
		case n.From == u.ID:
			out.Shared = append(out.Shared, x.ID)
		case n.Kind == store.Cheer:
			out.Cheers = append(out.Cheers, cheerReply{x.ID, x.Name, x.PerformedOn, n.Seen})
		case !n.Seen:
			if fresh == nil {
				record, err := s.store.Record(r.Context(), p.User.ID)
				if err != nil {
					return err
				}
				_, fresh = training.Bests(record.History)
			}
			sent := sentReply{WorkoutID: x.ID, Name: x.Name, PerformedOn: x.PerformedOn, NewBests: []bestReply{}}
			for _, e := range x.Exercises {
				sent.Sets += len(e.Sets)
			}
			for _, b := range fresh[x.ID] {
				sent.NewBests = append(sent.NewBests, replyBest(b.Now))
			}
			out.Workouts = append(out.Workouts, sent)
		}
	}
	return reply(w, out)
}

// cheer needs a workout you may see: one they share with everything else, or one they sent.
func (s *server) cheer(w http.ResponseWriter, r *http.Request, u store.User) error {
	id, err := workoutID(r)
	if err != nil {
		return err
	}
	p, err := s.sees(r, u)
	if err != nil {
		return err
	}
	if !p.Theirs.Workouts {
		sent, err := s.store.Notes(r.Context(), u.ID)
		if err != nil {
			return err
		}
		ok := false
		for _, n := range sent {
			ok = ok || n.From == p.User.ID && n.Kind == store.Share && n.Workout.ID == id
		}
		if !ok {
			return notShared
		}
	}
	return s.addNote(w, r, u, store.Cheer, id, "Your partner has no workout with that ID.")
}

func (s *server) shareWorkout(w http.ResponseWriter, r *http.Request, u store.User) error {
	id, err := workoutID(r)
	if err != nil {
		return err
	}
	if _, err := s.sees(r, u); err != nil {
		return err
	}
	return s.addNote(w, r, u, store.Share, id, "You have no finished workout with that ID.")
}

func (s *server) addNote(w http.ResponseWriter, r *http.Request, u store.User, kind, id, missing string) error {
	if err := s.store.AddNote(r.Context(), u.ID, kind, id); errors.Is(err, store.ErrNotFound) {
		return notFound(missing)
	} else if err != nil {
		return err
	}
	return s.getNotes(w, r, u)
}

func (s *server) seeNotes(w http.ResponseWriter, r *http.Request, u store.User) error {
	if err := s.store.SeeNotes(r.Context(), u.ID); errors.Is(err, store.ErrNotFound) {
		return noPartner
	} else if err != nil {
		return err
	}
	return s.getNotes(w, r, u)
}

// declineMeal keeps a meal had together out of your day. Your partner isn't told.
func (s *server) declineMeal(w http.ResponseWriter, r *http.Request, u store.User) error {
	return s.answerMeal(w, r, u, s.store.AnswerMealOffer)
}

// reopenMeal is for someone who said no too fast.
func (s *server) reopenMeal(w http.ResponseWriter, r *http.Request, u store.User) error {
	return s.answerMeal(w, r, u, s.store.ReopenMealOffer)
}

func (s *server) answerMeal(w http.ResponseWriter, r *http.Request, u store.User, answer func(ctx context.Context, userID, id string) error) error {
	id, err := logID(r)
	if err != nil {
		return err
	}
	if err := answer(r.Context(), u.ID, id); errors.Is(err, store.ErrNotFound) {
		return noPartner
	} else if err != nil {
		return err
	}
	return s.getNotes(w, r, u)
}

func (s *server) offerPhoto(w http.ResponseWriter, r *http.Request, u store.User) error {
	id, err := logID(r)
	if err != nil {
		return err
	}
	raw, tag, err := s.store.OfferPhoto(r.Context(), u.ID, id, s.offersFrom(u))
	return replyPicture(w, r, raw, tag, err)
}
