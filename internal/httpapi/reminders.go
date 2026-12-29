package httpapi

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"time"

	"fitplate/internal/push"
	"fitplate/internal/store"
)

type remindersReply struct {
	Days       []int  `json:"days"`
	Time       string `json:"time"`
	ThisDevice bool   `json:"this_device"`
	PublicKey  string `json:"public_key"`
}

// usualDays spreads a week's workouts out, with rest between them where it can.
var usualDays = map[int][]int{2: {1, 4}, 3: {1, 3, 5}, 4: {1, 2, 4, 5}}

// reminder is when to remind someone. Until they say, it is a suggestion that suits their workouts.
func (s *server) reminder(ctx context.Context, u store.User) (store.Reminder, error) {
	r, err := s.store.Reminder(ctx, u.ID)
	if !errors.Is(err, store.ErrNotFound) {
		return r, err
	}
	plan, err := s.store.Plan(ctx, u.ID)
	days := usualDays[plan.Days]
	if days == nil {
		days = usualDays[3]
	}
	return store.Reminder{Days: days, Minute: 18 * 60}, err
}

func (s *server) getReminders(w http.ResponseWriter, r *http.Request, u store.User) error {
	when, err := s.reminder(r.Context(), u)
	if err != nil {
		return err
	}
	token, _ := findToken(r)
	_, err = s.store.PushDevice(r.Context(), tokenHash(token))
	on := err == nil
	if err != nil && !errors.Is(err, store.ErrNotFound) {
		return err
	}
	return reply(w, remindersReply{when.Days, fmt.Sprintf("%02d:%02d", when.Minute/60, when.Minute%60), on, s.opt.Push.PublicKey()})
}

func (s *server) setReminders(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Days []int  `json:"days"`
		Time string `json:"time"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	var wrong []fieldError
	slices.Sort(in.Days)
	if n := len(in.Days); n == 0 || in.Days[0] < 1 || in.Days[n-1] > 7 || len(slices.Compact(slices.Clone(in.Days))) != n {
		wrong = append(wrong, fieldError{"days", "Choose at least one day, each only once."})
	}
	at, err := time.Parse("15:04", in.Time)
	if err != nil || len(in.Time) != 5 {
		wrong = append(wrong, fieldError{"time", "Use a time such as 18:00."})
	}
	if wrong != nil {
		return invalid(wrong...)
	}
	if err := s.store.SetReminder(r.Context(), u, store.Reminder{Days: in.Days, Minute: at.Hour()*60 + at.Minute()}); err != nil {
		return err
	}
	return s.getReminders(w, r, u)
}

func (s *server) addReminderDevice(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Endpoint string `json:"endpoint"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	if !push.Allowed(in.Endpoint) {
		return invalid(fieldError{"endpoint", "FitPlate can't send reminders to this browser."})
	}
	usual, err := s.reminder(r.Context(), u)
	if err != nil {
		return err
	}
	token, _ := findToken(r)
	if err := s.store.AddPushDevice(r.Context(), u, tokenHash(token), in.Endpoint, usual); err != nil {
		return err
	}
	return noContent(w)
}

func (s *server) removeReminderDevice(w http.ResponseWriter, r *http.Request, _ store.User) error {
	token, _ := findToken(r)
	if err := s.store.RemovePushDevice(r.Context(), tokenHash(token)); err != nil {
		return err
	}
	return noContent(w)
}

func (s *server) testReminder(w http.ResponseWriter, r *http.Request, u store.User) error {
	off := problem{Status: http.StatusConflict, Code: "reminders_off", Title: "Reminders are off on this phone. Turn them on first."}
	token, _ := findToken(r)
	endpoint, err := s.store.PushDevice(r.Context(), tokenHash(token))
	if errors.Is(err, store.ErrNotFound) {
		return off
	} else if err != nil {
		return err
	}
	if wait := s.logins.wait(map[string]int{"reminder " + u.ID: 5}); wait > 0 {
		w.Header().Set("Retry-After", strconv.Itoa(int(wait.Seconds())+1))
		return problem{Status: http.StatusTooManyRequests, Code: "too_many_tries", Title: "That's a lot of tests. Wait a few minutes, then try again."}
	}
	err = s.opt.Push.Send(r.Context(), endpoint)
	if errors.Is(err, push.ErrGone) {
		return errors.Join(s.store.ForgetEndpoint(r.Context(), endpoint), off)
	} else if err != nil {
		s.opt.Log.WarnContext(r.Context(), "a test reminder wasn't sent", "error", err)
		return problem{Status: http.StatusBadGateway, Code: "reminder_not_sent", Title: "The reminder couldn't be sent. Try again soon."}
	}
	return noContent(w)
}
