package httpapi

import (
	"fmt"
	"net/http"
	"slices"
	"time"

	"fitplate/internal/store"
	"fitplate/internal/training"
)

type offerReply struct {
	Kind      string   `json:"kind"`
	Equipment []string `json:"equipment"`
	Exercises []string `json:"exercises"`
	Weeks     int      `json:"weeks"`
	Workouts  int      `json:"workouts"`
	Next      *string  `json:"next_experience"`
	Harder    bool     `json:"harder_exercises"`
}

type planReply struct {
	Source    string      `json:"source"`
	Goal      string      `json:"goal"`
	Minutes   int         `json:"minutes"`
	Days      int         `json:"workouts_a_week"`
	Weekdays  []int       `json:"training_days"`
	Chosen    bool        `json:"days_chosen"`
	LeaveOut  []string    `json:"leave_out"`
	BodyOnly  bool        `json:"bodyweight_only"`
	StartedOn *string     `json:"started_on"`
	Offer     *offerReply `json:"offer"`
}

const (
	offerRemoved  = "equipment_removed"
	offerAdded    = "equipment_added"
	offerSixWeeks = "six_weeks"
)

// planItems is the equipment to make workouts for.
func (l lifter) planItems(bodyweightOnly bool) []string {
	if bodyweightOnly {
		return []string{}
	}
	return l.gear.Items
}

// planOffer is the reason to make new workouts, or nil. What can't be done matters most.
func (l lifter) planOffer(now time.Time) *offerReply {
	out, plan := offerReply{Equipment: []string{}, Exercises: []string{}}, l.record.Plan
	for _, id := range plan.Doing(l.record.Swaps) {
		e, _ := training.ExerciseByID(id)
		missing := l.gear.Missing(e)
		if len(missing) == 0 || slices.Contains(out.Exercises, id) {
			continue
		}
		out.Kind, out.Exercises = offerRemoved, append(out.Exercises, id)
		for _, item := range missing {
			if !slices.Contains(out.Equipment, item) {
				out.Equipment = append(out.Equipment, item)
			}
		}
	}
	if out.Kind != "" {
		return &out
	}
	if added := plan.AddedEquipment(l.planItems(plan.BodyweightOnly), l.user.Experience, true); len(added) > 0 {
		out.Kind, out.Equipment = offerAdded, added
		return &out
	}
	r := plan.Review(l.record.History, l.record.Swaps, l.planItems(plan.BodyweightOnly), l.user.Experience, now, l.user.Location())
	if r == nil {
		return nil
	}
	out.Kind, out.Weeks, out.Workouts, out.Harder = offerSixWeeks, r.Weeks, r.Workouts, r.Harder
	if r.NextLevel > 0 {
		out.Next = &experiences[r.NextLevel]
	}
	return &out
}

func (s *server) replyPlan(w http.ResponseWriter, r *http.Request, u store.User) error {
	me, err := s.lifter(r.Context(), u)
	if err != nil {
		return err
	}
	p := me.record.Plan
	days, chosen, err := s.trainingDays(r.Context(), u.ID, p.Days)
	if err != nil {
		return err
	}
	out := planReply{Source: p.Source, Goal: p.Goal, Minutes: p.Minutes, Days: len(days), Weekdays: days, Chosen: chosen, LeaveOut: p.LeaveOut, BodyOnly: p.BodyweightOnly, Offer: me.planOffer(s.store.Now())}
	if !p.MadeAt.IsZero() {
		day := p.MadeAt.In(u.Location()).Format(time.DateOnly)
		out.StartedOn = &day
	}
	return reply(w, out)
}

func (s *server) getPlan(w http.ResponseWriter, r *http.Request, u store.User) error {
	return s.replyPlan(w, r, u)
}

// setTrainingDays chooses the days of the week to train. How many they are is the goal for the week, so the workouts stay the same.
func (s *server) setTrainingDays(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Days []int `json:"days"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	if !weekdays(in.Days) || !slices.Contains(training.WorkoutsAWeek, len(in.Days)) {
		return invalid(fieldError{"days", "Choose 2, 3 or 4 days, each only once."})
	}
	if err := s.store.SetTrainingDays(r.Context(), u, in.Days); err != nil {
		return err
	}
	return s.replyPlan(w, r, u)
}

// planAnswers is what someone wants from their workouts.
type planAnswers struct {
	Goal       string   `json:"goal"`
	Minutes    int      `json:"minutes"`
	Days       int      `json:"workouts_a_week"`
	Experience string   `json:"experience"`
	LeaveOut   []string `json:"leave_out"`
	BodyOnly   bool     `json:"bodyweight_only"`
}

func (in planAnswers) check(c *checker, me lifter) training.PlanInputs {
	level := slices.Index(experiences, in.Experience)
	c.must(slices.Contains(training.Goals, in.Goal), "goal", "Use get_stronger, lose_weight or stay_fit.")
	c.must(slices.Contains(training.PlanMinutes, in.Minutes), "minutes", "Use 15, 30, 45 or 60.")
	c.must(slices.Contains(training.WorkoutsAWeek, in.Days), "workouts_a_week", "Use 2, 3 or 4.")
	c.must(level >= 0, "experience", "Use new, some or regular.")
	c.must(in.LeaveOut != nil, "leave_out", "Send a list. It can be empty.")
	for i, tag := range in.LeaveOut {
		c.must(slices.Contains(training.LeaveOuts, tag) && !slices.Contains(in.LeaveOut[:i], tag), fmt.Sprintf("leave_out[%d]", i), "Use lunge, overhead or floor, once each.")
	}
	return training.PlanInputs{Goal: in.Goal, Level: level, Minutes: in.Minutes, Days: in.Days, LeaveOut: in.LeaveOut, Equipment: me.planItems(in.BodyOnly), BodyweightOnly: in.BodyOnly, Hidden: me.record.Plan.Hidden}
}

func (s *server) draftPlan(w http.ResponseWriter, r *http.Request, u store.User) error {
	in := struct {
		planAnswers
		Kind string `json:"kind"`
		Turn int    `json:"turn"`
	}{Kind: "usual"}
	if err := read(r, &in); err != nil {
		return err
	}
	me, err := s.lifter(r.Context(), u)
	if err != nil {
		return err
	}
	var c checker
	want := in.planAnswers.check(&c, me)
	c.must(slices.Contains([]string{"usual", "another", "fresh"}, in.Kind), "kind", "Use usual, another or fresh.")
	c.must(in.Turn >= 0 && in.Turn <= 100000, "turn", "Use the turn of the draft on screen.")
	if len(c.wrong) > 0 {
		return invalid(c.wrong...)
	}
	current, swaps, err := s.planBefore(r, me, want)
	if err != nil {
		return err
	}
	doing := current.Doing(swaps)
	added := current.AddedEquipment(want.Equipment, want.Level, false)
	// The standard exercises only count as theirs once they have done them.
	var now []string
	for _, id := range current.Doing(nil) {
		done := slices.ContainsFunc(me.record.History, func(w training.Workout) bool { return len(w.Lifts[id].Sets) > 0 })
		if current.Source != training.Standard || done {
			now = append(now, id)
		}
	}
	plan, turn := training.Plan{}, 0
	switch in.Kind {
	case "another":
		plan, turn, _ = training.AnotherPlan(want, added, now, in.Turn)
	case "fresh":
		plan, turn, _ = training.FreshPlan(want, added, now, current, want.Level > u.Experience)
	default:
		plan = training.MakePlan(want, added, now, 0)
	}
	if len(plan.Check()) > 0 {
		return problem{Status: http.StatusUnprocessableEntity, Code: "no_plan", Title: "There aren't enough exercises for that. Leave out less, or add equipment."}
	}

	out := struct {
		Turn     int           `json:"turn"`
		New      int           `json:"new_exercises"`
		Workouts []lookWorkout `json:"workouts"`
	}{Turn: turn}
	out.Workouts, out.New = look(plan, doing)
	return reply(w, out)
}

type lookExercise struct {
	ExerciseID string `json:"exercise_id"`
	Sets       int    `json:"sets"`
	RepMin     int    `json:"rep_min"`
	RepMax     int    `json:"rep_max"`
	RestSec    int    `json:"rest_sec"`
	IsNew      bool   `json:"is_new"`
}

type lookWorkout struct {
	Label     string         `json:"label"`
	Name      string         `json:"name"`
	Minutes   int            `json:"minutes"`
	Exercises []lookExercise `json:"exercises"`
}

// look shows workouts nobody has started yet, and counts the exercises that aren't in the ones they do now.
func look(plan training.Plan, doing []string) ([]lookWorkout, int) {
	var out []lookWorkout
	fresh := map[string]bool{}
	for _, label := range training.Labels {
		_, list := plan.Workout(label, nil)
		one := lookWorkout{Label: label, Name: plan.Name(label, nil), Minutes: training.Minutes(list), Exercises: []lookExercise{}}
		for _, e := range list {
			isNew := !slices.Contains(doing, e.ID)
			if isNew {
				fresh[e.ID] = true
			}
			one.Exercises = append(one.Exercises, lookExercise{e.ID, e.Sets, e.RepMin, e.RepMax, e.RestSec, isNew})
		}
		out = append(out, one)
	}
	return out, len(fresh)
}

// ownPlan reads workouts someone sends, and their place in the request.
func (s *server) ownPlan(r *http.Request, u store.User) (training.Plan, map[string]int, lifter, error) {
	var in struct {
		planAnswers
		Workouts []struct {
			Label     string `json:"label"`
			Exercises []struct {
				ExerciseID string `json:"exercise_id"`
				Sets       int    `json:"sets"`
			} `json:"exercises"`
		} `json:"workouts"`
	}
	at := map[string]int{}
	if err := read(r, &in); err != nil {
		return training.Plan{}, at, lifter{}, err
	}
	me, err := s.lifter(r.Context(), u)
	if err != nil {
		return training.Plan{}, at, me, err
	}
	var c checker
	plan := training.Plan{PlanInputs: in.planAnswers.check(&c, me), Source: training.Rules, Workouts: map[string][]training.Slot{}}
	for i, x := range in.Workouts {
		_, twice := at[x.Label]
		c.must(slices.Contains(training.Labels, x.Label) && !twice, fmt.Sprintf("workouts[%d].label", i), "Send workout A and workout B, once each.")
		c.must(len(x.Exercises) <= 12, fmt.Sprintf("workouts[%d].exercises", i), "Send at most 12 exercises.")
		at[x.Label] = i
		for _, e := range x.Exercises {
			plan.Workouts[x.Label] = append(plan.Workouts[x.Label], training.Slot{ExerciseID: e.ExerciseID, Sets: e.Sets})
		}
	}
	c.must(len(in.Workouts) == len(training.Labels), "workouts", "Send workout A and workout B.")
	if len(c.wrong) > 0 {
		return plan, at, me, invalid(c.wrong...)
	}
	for _, id := range me.record.Plan.Doing(me.record.Swaps) {
		if e, ok := training.ExerciseByID(id); ok && e.Level > plan.Level {
			plan.Earned = append(plan.Earned, id)
		}
	}
	return plan, at, me, nil
}

func (s *server) usePlan(w http.ResponseWriter, r *http.Request, u store.User) error {
	plan, at, me, err := s.ownPlan(r, u)
	if err != nil {
		return err
	}
	var c checker
	for _, fault := range plan.Check() {
		field := fmt.Sprintf("workouts[%d].exercises", at[fault.Label])
		if fault.At >= 0 {
			field += fmt.Sprintf("[%d]", fault.At)
		}
		c.must(false, field, fault.Why)
	}
	if len(c.wrong) > 0 {
		return invalid(c.wrong...)
	}
	if err := s.startPlan(r, me, plan, nil); err != nil {
		return err
	}
	u.Experience = plan.Level
	// Another number of workouts than the days they chose takes the usual days for that number.
	if days, chosen, err := s.trainingDays(r.Context(), u.ID, plan.Days); err != nil {
		return err
	} else if chosen && len(days) != plan.Days {
		if err := s.store.SetTrainingDays(r.Context(), u, usualDays[plan.Days]); err != nil {
			return err
		}
	}
	return s.replyPlan(w, r, u)
}

// checkPlan looks over workouts someone is changing by hand. Nothing is saved, and problems aren't an error.
func (s *server) checkPlan(w http.ResponseWriter, r *http.Request, u store.User) error {
	plan, at, me, err := s.ownPlan(r, u)
	if err != nil {
		return err
	}
	var c checker
	for label, slots := range plan.Workouts {
		for i, slot := range slots {
			_, known := training.ExerciseByID(slot.ExerciseID)
			c.must(known, fmt.Sprintf("workouts[%d].exercises[%d]", at[label], i), "There is no exercise with that ID.")
			c.must(slot.Sets >= 2 && slot.Sets <= 4, fmt.Sprintf("workouts[%d].exercises[%d]", at[label], i), "Use 2 to 4 sets.")
		}
	}
	if len(c.wrong) > 0 {
		return invalid(c.wrong...)
	}
	before, swaps, err := s.planBefore(r, me, plan.PlanInputs)
	if err != nil {
		return err
	}
	type fault struct {
		Label string `json:"label"`
		Place *int   `json:"place"`
		Title string `json:"title"`
	}
	out := struct {
		New      int                 `json:"new_exercises"`
		MostSets int                 `json:"most_sets"`
		Workouts []lookWorkout       `json:"workouts"`
		CanAdd   map[string][]string `json:"can_add"`
		Problems []fault             `json:"problems"`
		Longer   *int                `json:"longer_minutes"`
	}{MostSets: training.MostSets(plan.Level), CanAdd: map[string][]string{}, Problems: []fault{}}
	out.Workouts, out.New = look(plan, before.Doing(swaps))
	for _, label := range training.Labels {
		out.CanAdd[label] = plan.CanAdd(label)
	}
	for _, x := range plan.Check() {
		one := fault{Label: x.Label, Title: x.Why}
		if x.At >= 0 {
			one.Place = &x.At
		}
		out.Problems = append(out.Problems, one)
	}
	if longer := plan.LongerMinutes(); longer > 0 && len(out.Problems) > 0 {
		out.Longer = &longer
	}
	return reply(w, out)
}

// planBefore is the plan that a new one follows. Someone back with their equipment carries on from what they did with it.
func (s *server) planBefore(r *http.Request, me lifter, next training.PlanInputs) (training.Plan, training.Swaps, error) {
	if me.record.Plan.BodyweightOnly && !next.BodyweightOnly {
		return s.store.UsualPlan(r.Context(), me.user.ID)
	}
	return me.record.Plan, me.record.Swaps, nil
}

// startPlan begins new workouts. next are lasting swaps in them, if any.
func (s *server) startPlan(r *http.Request, me lifter, plan training.Plan, next training.Swaps) error {
	before, swaps, err := s.planBefore(r, me, plan.PlanInputs)
	if err != nil {
		return err
	}
	keep := training.Carry(before, plan, swaps, me.gear, me.user.Experience, me.record.History, me.record.Answers)
	return s.store.UsePlan(r.Context(), me.user.ID, plan, next, keep)
}

func (s *server) dropPlan(w http.ResponseWriter, r *http.Request, u store.User) error {
	me, err := s.lifter(r.Context(), u)
	if err != nil {
		return err
	}
	if me.record.Plan.Source != training.Standard { // otherwise there is nothing to go back from
		plan := training.StandardPlan()
		plan.PlanInputs = me.record.Plan.PlanInputs                // their answers, for the next time they make a plan
		plan.Equipment, plan.BodyweightOnly = me.gear.Items, false // they know what they have, so don't offer straight away
		swaps, _, _ := plan.WithoutHidden(nil, me.gear, me.user.Experience)
		if err := s.startPlan(r, me, plan, swaps); err != nil {
			return err
		}
	}
	return noContent(w)
}

// usualPlan goes back from bodyweight workouts to the ones someone did before, with their swaps.
func (s *server) usualPlan(w http.ResponseWriter, r *http.Request, u store.User) error {
	me, err := s.lifter(r.Context(), u)
	if err != nil {
		return err
	}
	if !me.record.Plan.BodyweightOnly {
		return problem{Status: http.StatusConflict, Code: "nothing_to_undo", Title: "You are already on your usual workouts."}
	}
	plan, swaps, err := s.store.UsualPlan(r.Context(), u.ID)
	if err != nil {
		return err
	}
	plan.Hidden = me.record.Plan.Hidden // some may be from the time away
	swaps, _, _ = plan.WithoutHidden(swaps, me.gear, plan.Level)
	if err := s.store.RestorePlan(r.Context(), u.ID, plan, swaps); err != nil {
		return err
	}
	return noContent(w)
}

func (s *server) keepPlan(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Offer string `json:"offer"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	if in.Offer != offerAdded && in.Offer != offerSixWeeks {
		return invalid(fieldError{"offer", "Use equipment_added or six_weeks."})
	}
	me, err := s.lifter(r.Context(), u)
	if err != nil {
		return err
	}
	if offer := me.planOffer(s.store.Now()); offer == nil || offer.Kind != in.Offer {
		return nothingToAnswer
	}
	var equipment []string
	if in.Offer == offerAdded {
		equipment = me.gear.Items
	}
	if err := s.store.KeepPlan(r.Context(), u.ID, equipment); err != nil {
		return err
	}
	return noContent(w)
}
