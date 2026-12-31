package httpapi

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"time"

	"github.com/google/uuid"

	"fitplate/internal/store"
	"fitplate/internal/training"
)

type setReply struct {
	WeightKg   *float64 `json:"weight_kg"`
	Reps       int      `json:"reps"`
	TargetReps int      `json:"target_reps"`
	Guided     bool     `json:"guided"`
}

type exerciseLogReply struct {
	ExerciseID string     `json:"exercise_id"`
	Felt       *string    `json:"felt"`
	Sets       []setReply `json:"sets"`
}

type workoutReply struct {
	ID          string             `json:"id"`
	Revision    int64              `json:"revision"`
	Label       string             `json:"label"`
	Name        string             `json:"name"`
	Mode        string             `json:"mode"`
	Status      string             `json:"status"`
	StartedAt   *time.Time         `json:"started_at"`
	FinishedAt  *time.Time         `json:"finished_at"`
	PerformedOn *string            `json:"performed_on"`
	WithPartner bool               `json:"with_partner"`
	Exercises   []exerciseLogReply `json:"exercises"`
	NewBests    []string           `json:"new_bests"`
	BestsBefore []bestReply        `json:"bests_before"`
}

// bestReply is a best set and the day it was done.
type bestReply struct {
	ExerciseID string `json:"exercise_id"`
	loadReply
	PerformedOn string `json:"performed_on"`
}

func replyBest(b training.Best) bestReply {
	e, _ := training.ExerciseByID(b.ExerciseID)
	return bestReply{b.ExerciseID, replyLoad(e, b.Set), b.Date}
}

func replyWorkout(w store.Workout, fresh map[string][]training.NewBest) workoutReply {
	out := workoutReply{ID: w.ID, Revision: w.Revision, Label: w.Label, Name: w.Name, Mode: w.Mode, Status: "in_progress", StartedAt: w.StartedAt, FinishedAt: w.FinishedAt,
		WithPartner: w.WithPartner, Exercises: []exerciseLogReply{}, NewBests: []string{}, BestsBefore: []bestReply{}}
	if w.Finished() {
		out.Status, out.PerformedOn = "finished", &w.PerformedOn
	}
	for _, b := range fresh[w.ID] {
		out.NewBests = append(out.NewBests, b.Now.ExerciseID)
		out.BestsBefore = append(out.BestsBefore, replyBest(b.Before))
	}
	for _, e := range w.Exercises {
		log := exerciseLogReply{ExerciseID: e.ExerciseID}
		if e.Felt != "" {
			log.Felt = &e.Felt
		}
		for _, set := range e.Sets {
			log.Sets = append(log.Sets, setReply(set))
		}
		out.Exercises = append(out.Exercises, log)
	}
	return out
}

func number(r *http.Request, name string, usual, least, most int64) (int64, error) {
	raw := r.URL.Query().Get(name)
	if raw == "" {
		return usual, nil
	}
	n, err := strconv.ParseInt(raw, 10, 64)
	if err != nil || n < least || n > most {
		return 0, invalid(fieldError{name, fmt.Sprintf("Use a whole number from %d to %d.", least, most)})
	}
	return n, nil
}

type workoutsReply struct {
	Workouts []workoutReply `json:"workouts"`
	Next     *string        `json:"next_cursor"`
}

func (s *server) listWorkouts(w http.ResponseWriter, r *http.Request, u store.User) error {
	out, err := s.history(r, u)
	if err != nil {
		return err
	}
	return reply(w, out)
}

// history reads a page of someone's finished workouts.
func (s *server) history(r *http.Request, u store.User) (*workoutsReply, error) {
	limit, err := number(r, "limit", 20, 1, 100)
	if err != nil {
		return nil, err
	}
	var after *store.Place
	if raw := r.URL.Query().Get("cursor"); raw != "" {
		text, err := base64.RawURLEncoding.DecodeString(raw)
		if err != nil || json.Unmarshal(text, &after) != nil || after == nil {
			return nil, invalid(fieldError{"cursor", "Use next_cursor from the page before."})
		}
	}
	list, err := s.store.History(r.Context(), u.ID, after, int(limit)+1)
	if err != nil {
		return nil, err
	}
	record, err := s.store.Record(r.Context(), u.ID)
	if err != nil {
		return nil, err
	}
	out := &workoutsReply{Workouts: []workoutReply{}}
	if len(list) > int(limit) {
		list = list[:limit]
		raw, err := json.Marshal(list[limit-1].Place())
		if err != nil {
			return nil, err
		}
		next := base64.RawURLEncoding.EncodeToString(raw)
		out.Next = &next
	}
	_, fresh := training.Bests(record.History)
	for _, x := range list {
		out.Workouts = append(out.Workouts, replyWorkout(x, fresh))
	}
	return out, nil
}

func (s *server) listChanges(w http.ResponseWriter, r *http.Request, u store.User) error {
	after, err := number(r, "after", 0, 0, 1<<53)
	if err != nil {
		return err
	}
	limit, err := number(r, "limit", 100, 1, 200)
	if err != nil {
		return err
	}
	list, err := s.store.Changes(r.Context(), u.ID, after, int(limit)+1)
	if err != nil {
		return err
	}
	record, err := s.store.Record(r.Context(), u.ID)
	if err != nil {
		return err
	}
	type change struct {
		ID      string        `json:"id"`
		Deleted bool          `json:"deleted"`
		Workout *workoutReply `json:"workout"`
	}
	out := struct {
		Changes []change `json:"changes"`
		Next    int64    `json:"next_after"`
		More    bool     `json:"has_more"`
	}{Changes: []change{}, Next: after, More: len(list) > int(limit)}
	_, fresh := training.Bests(record.History)
	for _, x := range list[:min(len(list), int(limit))] {
		c := change{ID: x.ID, Deleted: x.Deleted}
		if !x.Deleted {
			body := replyWorkout(x, fresh)
			c.Workout = &body
		}
		out.Changes, out.Next = append(out.Changes, c), x.ChangeNo
	}
	return reply(w, out)
}

func workoutID(r *http.Request) (string, error) {
	id, err := uuid.Parse(r.PathValue("id"))
	if err != nil || len(r.PathValue("id")) != 36 {
		return "", invalid(fieldError{"id", "Use a UUID."})
	}
	return id.String(), nil
}

// oneWorkout reads a workout with its new bests.
func (s *server) oneWorkout(r *http.Request, u store.User, id string) (workoutReply, store.Record, error) {
	found, err := s.store.Workout(r.Context(), u.ID, id)
	if errors.Is(err, store.ErrNotFound) {
		return workoutReply{}, store.Record{}, notFound("You have no workout with that ID.")
	} else if err != nil {
		return workoutReply{}, store.Record{}, err
	}
	record, err := s.store.Record(r.Context(), u.ID)
	_, fresh := training.Bests(record.History)
	return replyWorkout(found, fresh), record, err
}

func (s *server) getWorkout(w http.ResponseWriter, r *http.Request, u store.User) error {
	id, err := workoutID(r)
	if err != nil {
		return err
	}
	out, _, err := s.oneWorkout(r, u, id)
	if err != nil {
		return err
	}
	return reply(w, out)
}

func (s *server) deleteWorkout(w http.ResponseWriter, r *http.Request, u store.User) error {
	id, err := workoutID(r)
	if err != nil {
		return err
	}
	if err := s.store.DeleteWorkout(r.Context(), u.ID, id); errors.Is(err, store.ErrNotFound) {
		return notFound("You have no workout with that ID.")
	} else if err != nil {
		return err
	}
	return noContent(w)
}

type setInput struct {
	WeightKg   *float64 `json:"weight_kg"`
	Reps       int      `json:"reps"`
	TargetReps *int     `json:"target_reps"`
	Guided     bool     `json:"guided"`
}

type exerciseInput struct {
	ExerciseID string     `json:"exercise_id"`
	Felt       *string    `json:"felt"`
	Sets       []setInput `json:"sets"`
}

type workoutInput struct {
	Revision    int64           `json:"revision"`
	Label       string          `json:"label"`
	Mode        string          `json:"mode"`
	Status      string          `json:"status"`
	StartedAt   *time.Time      `json:"started_at"`
	FinishedAt  *time.Time      `json:"finished_at"`
	PerformedOn *string         `json:"performed_on"`
	Exercises   []exerciseInput `json:"exercises"`
	Partner     *struct {
		UserID    string          `json:"user_id"`
		Exercises []exerciseInput `json:"exercises"`
	} `json:"partner"`
}

type checker struct{ wrong []fieldError }

func (c *checker) must(ok bool, field, why string) {
	if !ok {
		c.wrong = append(c.wrong, fieldError{field, why})
	}
}

// exercises checks what was logged and gets it ready to save.
func (c *checker) exercises(at string, list []exerciseInput) []store.ExerciseLog {
	c.must(list != nil, at, "Send a list. It can be empty.")
	c.must(len(list) <= 20, at, "Send at most 20 exercises.")
	var out []store.ExerciseLog
	seen := map[string]bool{}
	for i, in := range list {
		here := fmt.Sprintf("%s[%d]", at, i)
		e, ok := training.ExerciseByID(in.ExerciseID)
		c.must(ok, here+".exercise_id", "There is no exercise with that ID.")
		c.must(!seen[in.ExerciseID], here+".exercise_id", "This exercise is listed twice.")
		seen[in.ExerciseID] = true
		log := store.ExerciseLog{ExerciseID: in.ExerciseID}
		if in.Felt != nil {
			log.Felt = *in.Felt
			c.must(slices.Contains([]string{"easy", "good", "hard"}, log.Felt), here+".felt", "Use easy, good, hard or null.")
		}
		c.must(len(in.Sets) >= 1 && len(in.Sets) <= 12, here+".sets", "Send 1 to 12 sets, or leave the exercise out.")
		for n, set := range in.Sets {
			where := fmt.Sprintf("%s.sets[%d]", here, n)
			target := e.RepMin
			if set.TargetReps != nil {
				target = *set.TargetReps
			}
			c.must(set.Reps >= 1 && set.Reps <= 600, where+".reps", "Use a whole number from 1 to 600.")
			c.must(!ok || (target >= 1 && target <= 600), where+".target_reps", "Use a whole number from 1 to 600.")
			if ok && e.IsBodyweight {
				c.must(set.WeightKg == nil, where+".weight_kg", "This exercise has no weight.")
			} else if ok {
				c.must(set.WeightKg != nil && *set.WeightKg >= 0.25 && *set.WeightKg <= 300, where+".weight_kg", "Use a weight from 0.25 to 300 kg.")
			}
			if set.WeightKg != nil {
				kg := cents(*set.WeightKg)
				set.WeightKg = &kg
			}
			log.Sets = append(log.Sets, store.LoggedSet{WeightKg: set.WeightKg, Reps: set.Reps, TargetReps: target, Guided: set.Guided})
		}
		out = append(out, log)
	}
	return out
}

// check turns a request into a workout, or says everything that is wrong with it.
func (in workoutInput) check(id string, u store.User, now time.Time) (store.Workout, *store.PartnerHalf, error) {
	var c checker
	if in.Mode == "" {
		in.Mode = "solo"
	}
	c.must(in.Revision >= 1 && in.Revision <= 1e9, "revision", "Start at 1 and go up by 1 with each change.")
	c.must(slices.Contains(training.Labels, in.Label), "label", "Use A or B.")
	c.must(slices.Contains([]string{"solo", "shared", "separate"}, in.Mode), "mode", "Use solo, shared or separate.")
	c.must(in.Status == "in_progress" || in.Status == "finished", "status", "Use in_progress or finished.")
	w := store.Workout{ID: id, Revision: in.Revision, Label: in.Label, Mode: in.Mode, Exercises: c.exercises("exercises", in.Exercises)}
	// Whole milliseconds, which is what gets saved. A phone's clock may be a little fast.
	for _, t := range []struct {
		field string
		from  *time.Time
		to    **time.Time
	}{{"started_at", in.StartedAt, &w.StartedAt}, {"finished_at", in.FinishedAt, &w.FinishedAt}} {
		if t.from != nil {
			at := t.from.UTC().Truncate(time.Millisecond)
			*t.to = &at
			c.must(at.Before(now.Add(24*time.Hour)) && at.After(now.AddDate(-3, 0, 0)), t.field, "This time is too far away. Check the phone's clock.")
		}
	}
	c.must(w.StartedAt == nil || w.FinishedAt == nil || !w.FinishedAt.Before(*w.StartedAt), "finished_at", "This is before the start.")
	var partner *store.PartnerHalf
	if in.Partner != nil {
		partner = &store.PartnerHalf{UserID: in.Partner.UserID, Exercises: c.exercises("partner.exercises", in.Partner.Exercises)}
		c.must(uuid.Validate(partner.UserID) == nil, "partner.user_id", "Use a UUID.")
		c.must(in.Mode != "solo", "mode", "Use shared or separate when sending a partner's sets.")
		c.must(w.StartedAt != nil, "started_at", "This is needed when sending a partner's sets.")
		c.must(in.Status != "finished" || w.FinishedAt != nil, "finished_at", "This is needed when sending a partner's sets.")
	}
	today := now.In(u.Location())
	if in.Status == "finished" {
		c.must(len(w.Exercises) > 0 || (partner != nil && len(partner.Exercises) > 0), "exercises", "A finished workout needs at least one set.")
		switch {
		case in.PerformedOn != nil:
			w.PerformedOn = *in.PerformedOn
		case w.FinishedAt != nil:
			// A fast clock can't push a workout into tomorrow.
			w.PerformedOn = min(w.FinishedAt.In(u.Location()).Format(time.DateOnly), today.Format(time.DateOnly))
		}
		_, err := time.Parse(time.DateOnly, w.PerformedOn)
		c.must(err == nil, "performed_on", "Send the day, or finished_at.")
		c.must(err != nil || (w.PerformedOn <= today.Format(time.DateOnly) && w.PerformedOn >= today.AddDate(-2, 0, 0).Format(time.DateOnly)), "performed_on", "Choose today or a day in the last two years.")
	} else {
		c.must(in.PerformedOn == nil, "performed_on", "Leave this out until the workout is finished.")
		c.must(in.FinishedAt == nil, "finished_at", "Leave this out until the workout is finished.")
	}
	if len(c.wrong) > 0 {
		return w, nil, invalid(c.wrong...)
	}
	return w, partner, nil
}

func (s *server) saveWorkout(w http.ResponseWriter, r *http.Request, u store.User) error {
	id, err := workoutID(r)
	if err != nil {
		return err
	}
	var in workoutInput
	if err := read(r, &in); err != nil {
		return err
	}
	workout, partner, err := in.check(id, u, s.store.Now())
	if err != nil {
		return err
	}
	before, err := s.store.Record(r.Context(), u.ID)
	if err != nil {
		return err
	}
	// A workout can arrive after its plan was replaced. Its name comes from the plan it was started with.
	plan, swaps := before.Plan, before.Swaps
	if workout.StartedAt != nil && workout.StartedAt.Before(plan.MadeAt) {
		if plan, err = s.store.PlanAt(r.Context(), u.ID, *workout.StartedAt); err != nil {
			return err
		}
		swaps = nil
	}
	workout.Name = plan.Name(workout.Label, swaps)
	partnerResult, err := s.store.SaveWorkout(r.Context(), u.ID, workout, partner)
	switch {
	case errors.Is(err, store.ErrNotFound):
		return notFound("You have no workout with that ID.")
	case errors.Is(err, store.ErrDeleted):
		return problem{Status: http.StatusGone, Code: "workout_deleted", Title: "This workout was deleted."}
	case errors.Is(err, store.ErrUnfinished):
		return invalid(fieldError{"status", "A finished workout can't go back to in progress."})
	case errors.Is(err, store.ErrRevision):
		current, _, err := s.oneWorkout(r, u, id)
		if err != nil {
			return err
		}
		return problem{Status: http.StatusConflict, Code: "revision_conflict", Title: "This workout was changed somewhere else.", Current: &current}
	case err != nil:
		return err
	}
	saved, record, err := s.oneWorkout(r, u, id)
	if err != nil {
		return err
	}
	out := struct {
		Workout workoutReply  `json:"workout"`
		Partner *string       `json:"partner_result"`
		Next    []targetReply `json:"next_targets"`
	}{Workout: saved, Next: []targetReply{}}
	if partnerResult != "" {
		out.Partner = &partnerResult
	}
	if workout.Finished() {
		gear, err := s.store.Gear(r.Context(), u.ID)
		if err != nil {
			return err
		}
		me := lifter{user: u, gear: gear, record: record}
		for _, log := range workout.Exercises {
			e, _ := training.ExerciseByID(log.ExerciseID)
			e = me.find(e)
			out.Next = append(out.Next, replyTarget(e, gear, me.target(e)))
		}
	}
	return reply(w, out)
}

func (s *server) listBests(w http.ResponseWriter, r *http.Request, u store.User) error {
	record, err := s.store.Record(r.Context(), u.ID)
	if err != nil {
		return err
	}
	type best struct {
		ExerciseID  string    `json:"exercise_id"`
		Set         loadReply `json:"set"`
		WorkoutID   string    `json:"workout_id"`
		PerformedOn string    `json:"performed_on"`
	}
	list := []best{}
	bests, _ := training.Bests(record.History)
	for _, e := range training.Exercises() {
		if b, ok := bests[e.ID]; ok {
			list = append(list, best{e.ID, replyLoad(e, b.Set), b.WorkoutID, b.Date})
		}
	}
	return reply(w, map[string]any{"bests": list})
}
