package httpapi

import (
	"math"
	"net/http"
	"time"

	"fitplate/internal/store"
	"fitplate/internal/training"
)

const (
	progressDays = 366 // how far back the charts go
	recentDays   = 49  // how far back single days go, enough for six weeks even on a phone that was offline a few days
)

type dayWeightReply struct {
	On      string  `json:"logged_on"`
	Kg      float64 `json:"weight_kg"`
	Average float64 `json:"average_kg"`
}

type weightReply struct {
	Average *float64         `json:"average_kg"`
	Change  *float64         `json:"change_kg"`
	Days    []dayWeightReply `json:"days"`
}

type dayWaistReply struct {
	On string  `json:"logged_on"`
	Cm float64 `json:"waist_cm"`
}

type waistReply struct {
	Days []dayWaistReply `json:"days"`
}

type strengthReply struct {
	On    string  `json:"performed_on"`
	Value float64 `json:"value"`
}

type liftReply struct {
	ExerciseID string          `json:"exercise_id"`
	Best       loadReply       `json:"best"`
	BestOn     string          `json:"best_on"`
	Strength   []strengthReply `json:"strength"`
}

type activityReply struct {
	Goals struct {
		Workouts int `json:"workouts"`
		Walks    int `json:"walks"`
	} `json:"weekly_goals"`
	Workouts    int         `json:"workouts_done"`
	WorkoutDays []string    `json:"workout_days"`
	WalkDays    []string    `json:"walk_days"`
	Lifts       []liftReply `json:"lifts"`
}

func (s *server) weights(r *http.Request, u store.User) (*weightReply, error) {
	today := s.today(u)
	list, err := s.store.Weights(r.Context(), u.ID, training.AddDays(today, -progressDays))
	if err != nil {
		return nil, err
	}
	out := &weightReply{Days: []dayWeightReply{}}
	out.Average, out.Change = training.WeightTrend(list, today)
	for _, w := range list {
		out.Days = append(out.Days, dayWeightReply{w.Date, w.Kg, w.Average})
	}
	return out, nil
}

func (s *server) waists(r *http.Request, u store.User) (*waistReply, error) {
	list, err := s.store.Waists(r.Context(), u.ID, training.AddDays(s.today(u), -progressDays))
	out := &waistReply{Days: []dayWaistReply{}}
	for _, w := range list {
		out.Days = append(out.Days, dayWaistReply{w.Date, w.Cm})
	}
	return out, err
}

func (s *server) activity(r *http.Request, u store.User) (*activityReply, error) {
	today, out := s.today(u), &activityReply{Lifts: []liftReply{}}
	out.Goals.Walks = training.WalksAWeek
	planned, err := s.store.PlannedDays(r.Context(), u.ID)
	if err != nil {
		return nil, err
	}
	out.Goals.Workouts = planned(weekEnd(u, today))
	from := training.AddDays(today, -recentDays)
	if out.WorkoutDays, err = s.store.WorkoutDays(r.Context(), u.ID, from); err != nil {
		return nil, err
	}
	if out.WalkDays, err = s.store.Walks(r.Context(), u.ID, from); err != nil {
		return nil, err
	}
	record, err := s.store.Record(r.Context(), u.ID)
	if err != nil {
		return nil, err
	}
	out.Workouts = len(record.History)
	bests, _ := training.Bests(record.History)
	strengths := training.Strengths(record.History, training.AddDays(today, -progressDays))
	for _, e := range training.Exercises() {
		best, ok := bests[e.ID]
		if !ok {
			continue
		}
		lift := liftReply{e.ID, replyLoad(e, best.Set), best.Date, []strengthReply{}}
		for _, p := range strengths[e.ID] {
			lift.Strength = append(lift.Strength, strengthReply{p.Date, p.Value})
		}
		out.Lifts = append(out.Lifts, lift)
	}
	return out, nil
}

// today is the day it is where someone lives.
func (s *server) today(u store.User) string {
	return s.store.Now().In(u.Location()).Format(time.DateOnly)
}

// weekEnd is the moment the week around a day is over, where someone lives.
func weekEnd(u store.User, day string) time.Time {
	end, _ := time.ParseInLocation(time.DateOnly, training.AddDays(training.Monday(day), 7), u.Location())
	return end
}

func (s *server) getProgress(w http.ResponseWriter, r *http.Request, u store.User) error {
	weight, err := s.weights(r, u)
	if err != nil {
		return err
	}
	waist, err := s.waists(r, u)
	if err != nil {
		return err
	}
	activity, err := s.activity(r, u)
	if err != nil {
		return err
	}
	return reply(w, map[string]any{"weight": weight, "waist": waist, "activity": activity})
}

// day reads the day in an address: today, or one in the last two years.
func (s *server) day(r *http.Request, u store.User) (string, error) {
	day, today := r.PathValue("date"), s.today(u)
	if _, err := time.Parse(time.DateOnly, day); err != nil || day > today || day < training.AddDays(today, -2*365) {
		return "", invalid(fieldError{"date", "Choose today or a day in the last two years."})
	}
	return day, nil
}

func (s *server) setWeight(w http.ResponseWriter, r *http.Request, u store.User) error {
	day, err := s.day(r, u)
	if err != nil {
		return err
	}
	var in struct {
		Kg *float64 `json:"weight_kg"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	if in.Kg == nil || *in.Kg < 35 || *in.Kg > 250 {
		return invalid(fieldError{"weight_kg", "Use a weight from 35 to 250 kg."})
	}
	if err := s.store.SetWeight(r.Context(), u.ID, day, math.Round(*in.Kg*10)/10); err != nil {
		return err
	}
	return noContent(w)
}

func (s *server) setWaist(w http.ResponseWriter, r *http.Request, u store.User) error {
	day, err := s.day(r, u)
	if err != nil {
		return err
	}
	var in struct {
		Cm *float64 `json:"waist_cm"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	if in.Cm == nil || *in.Cm < 40 || *in.Cm > 200 {
		return invalid(fieldError{"waist_cm", "Use a waist from 40 to 200 cm."})
	}
	if err := s.store.SetWaist(r.Context(), u.ID, day, math.Round(*in.Cm*10)/10); err != nil {
		return err
	}
	return noContent(w)
}

// change runs one saved change to a day.
func (s *server) change(save func(*store.Store, *http.Request, store.User, string) error) userHandler {
	return func(w http.ResponseWriter, r *http.Request, u store.User) error {
		day, err := s.day(r, u)
		if err != nil {
			return err
		}
		if err := save(s.store, r, u, day); err != nil {
			return err
		}
		return noContent(w)
	}
}

func removeWeight(st *store.Store, r *http.Request, u store.User, day string) error {
	return st.RemoveWeight(r.Context(), u.ID, day)
}

func removeWaist(st *store.Store, r *http.Request, u store.User, day string) error {
	return st.RemoveWaist(r.Context(), u.ID, day)
}

func setWalk(st *store.Store, r *http.Request, u store.User, day string) error {
	return st.SetWalk(r.Context(), u.ID, day)
}

func removeWalk(st *store.Store, r *http.Request, u store.User, day string) error {
	return st.RemoveWalk(r.Context(), u.ID, day)
}
