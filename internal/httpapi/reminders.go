package httpapi

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"fitplate/internal/push"
	"fitplate/internal/store"
)

type remindersReply struct {
	Days       []int  `json:"days"`
	Time       string `json:"time"`
	ThisDevice bool   `json:"this_device"`

	KitchenTime string `json:"kitchen_time"`
	KitchenHere bool   `json:"kitchen_here"`

	PublicKey string `json:"public_key"`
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
	if err != nil {
		return r, err
	}
	minute, err := s.store.WorkoutMinute(ctx, u.ID)
	if errors.Is(err, store.ErrNotFound) {
		minute, err = 18*60, nil
	}
	return store.Reminder{Days: days, Minute: minute, Kitchen: store.Evening}, err
}

func (s *server) getReminders(w http.ResponseWriter, r *http.Request, u store.User) error {
	when, err := s.reminder(r.Context(), u)
	if err != nil {
		return err
	}
	token, _ := findToken(r)
	here, err := s.store.PushDevice(r.Context(), tokenHash(token))
	if err != nil && !errors.Is(err, store.ErrNotFound) {
		return err
	}
	at := func(minute int) string { return fmt.Sprintf("%02d:%02d", minute/60, minute%60) }
	return reply(w, remindersReply{when.Days, at(when.Minute), here.Workouts, at(when.Kitchen), here.Kitchen, s.opt.Push.PublicKey()})
}

func (s *server) setReminders(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Days    []int   `json:"days"`
		Time    string  `json:"time"`
		Kitchen *string `json:"kitchen_time"` // came later, so an older app leaves it out
	}
	if err := read(r, &in); err != nil {
		return err
	}
	var wrong []fieldError
	slices.Sort(in.Days)
	if n := len(in.Days); n == 0 || in.Days[0] < 1 || in.Days[n-1] > 7 || len(slices.Compact(slices.Clone(in.Days))) != n {
		wrong = append(wrong, fieldError{"days", "Choose at least one day, each only once."})
	}
	when, err := s.reminder(r.Context(), u)
	if err != nil {
		return err
	}
	clock := func(text, field string) int {
		at, err := time.Parse("15:04", text)
		if err != nil || len(text) != 5 {
			wrong = append(wrong, fieldError{field, "Use a time such as 18:00."})
		}
		return at.Hour()*60 + at.Minute()
	}
	was := when.Minute
	if when.Days, when.Minute = in.Days, clock(in.Time, "time"); in.Kitchen != nil {
		when.Kitchen = clock(*in.Kitchen, "kitchen_time")
	}
	if wrong != nil {
		return invalid(wrong...)
	}
	if err := s.store.SetReminder(r.Context(), u, when); err != nil {
		return err
	}
	if when.Minute != was {
		if err := s.store.MoveWorkouts(r.Context(), u.ID, when.Minute); err != nil {
			return err
		}
	}
	return s.getReminders(w, r, u)
}

func (s *server) addReminderDevice(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Endpoint string `json:"endpoint"`
		Workouts *bool  `json:"workouts"`
		Kitchen  *bool  `json:"kitchen"`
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
	d, err := s.store.PushDevice(r.Context(), tokenHash(token))
	if errors.Is(err, store.ErrNotFound) {
		d.Workouts = true // the only kind there was at first
	} else if err != nil {
		return err
	}
	if d.Endpoint = in.Endpoint; in.Workouts != nil {
		d.Workouts = *in.Workouts
	}
	if in.Kitchen != nil {
		d.Kitchen = *in.Kitchen
	}
	if !d.Workouts && !d.Kitchen {
		return invalid(fieldError{"workouts", "Choose at least one kind of reminder, or turn them off with DELETE."})
	}
	if err := s.store.AddPushDevice(r.Context(), u, tokenHash(token), d, usual); err != nil {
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
	kind := cmp.Or(r.URL.Query().Get("kind"), store.ToTrain)
	if kind != store.ToTrain && kind != store.ToCook {
		return invalid(fieldError{"kind", "Use workouts or kitchen."})
	}
	d, err := s.store.PushDevice(r.Context(), tokenHash(token))
	if errors.Is(err, store.ErrNotFound) {
		return off
	} else if err != nil {
		return err
	}
	if wait := s.logins.wait(map[string]int{"reminder " + u.ID: 5}); wait > 0 {
		w.Header().Set("Retry-After", strconv.Itoa(int(wait.Seconds())+1))
		return problem{Status: http.StatusTooManyRequests, Code: "too_many_tries", Title: "That's a lot of tests. Wait a few minutes, then try again."}
	}
	if err := s.store.Sending(r.Context(), d.Endpoint, kind); err != nil {
		return err
	}
	err = s.opt.Push.Send(r.Context(), d.Endpoint)
	if errors.Is(err, push.ErrGone) {
		return errors.Join(s.store.ForgetEndpoint(r.Context(), d.Endpoint), off)
	} else if err != nil {
		s.opt.Log.WarnContext(r.Context(), "a test reminder wasn't sent", "error", err)
		return problem{Status: http.StatusBadGateway, Code: "reminder_not_sent", Title: "The reminder couldn't be sent. Try again soon."}
	}
	return noContent(w)
}

type noticeReply struct {
	Kind  string `json:"kind"`
	Title string `json:"title"`
	Body  string `json:"body"`
}

// currentReminders has the words for the empty message that just arrived. The phone asks us, so nobody in between can read them.
func (s *server) currentReminders(w http.ResponseWriter, r *http.Request, u store.User) error {
	token, _ := findToken(r)
	kinds, at, err := s.store.WasSent(r.Context(), tokenHash(token))
	if err != nil && !errors.Is(err, store.ErrNotFound) {
		return err
	}
	out := []noticeReply{}
	for _, kind := range kinds {
		notice := noticeReply{kind, "It's a workout day", "Your next workout is ready when you are."}
		if kind == store.ToCook {
			tonight, err := s.store.Tonight(r.Context(), u.ID, at.In(u.Location()).Format(time.DateOnly))
			if err != nil {
				return err
			}
			notice.Title, notice.Body = "For tomorrow's cooking", tonightWords(tonight)
		}
		out = append(out, notice)
	}
	return reply(w, map[string]any{"notices": out})
}

func tonightWords(n store.Tonight) string {
	if n.Nothing() { // a test, or the plan has changed since
		return "Nothing needs doing this evening."
	}
	var words []string
	for _, x := range []struct {
		say  string
		what []string
	}{{"Move to the fridge from the freezer: ", n.Thaw}, {"Soak overnight: ", n.Soak}, {"You cook: ", n.Cook}} {
		if len(x.what) > 0 {
			words = append(words, x.say+strings.Join(x.what, ", ")+".")
		}
	}
	return strings.Join(words, " ")
}
