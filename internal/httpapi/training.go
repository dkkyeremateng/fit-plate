package httpapi

import (
	"cmp"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/http"
	"slices"
	"sync"
	"time"

	"fitplate/internal/store"
	"fitplate/internal/training"
)

type exerciseReply struct {
	ID           string   `json:"id"`
	Name         string   `json:"name"`
	Movement     string   `json:"movement"`
	Experience   string   `json:"experience"`
	Equipment    []string `json:"equipment"`
	LeaveOutTags []string `json:"leave_out_tags"`
	Unit         string   `json:"unit"`
	PerSide      string   `json:"per_side"`
	IsBodyweight bool     `json:"is_bodyweight"`
	OneDumbbell  bool     `json:"one_dumbbell"`
	Sets         int      `json:"default_sets"`
	RepMin       int      `json:"rep_min"`
	RepMax       int      `json:"rep_max"`
	RestSec      int      `json:"rest_sec"`
	Tip          string   `json:"tip"`

	Muscles []training.Worked `json:"muscles"`
}

// catalogueBody is made once, because the list only changes with a new release.
var catalogueBody = sync.OnceValues(func() ([]byte, string) {
	type item struct {
		ID        string `json:"id"`
		Name      string `json:"name"`
		ShortName string `json:"short_name"`
		Phrase    string `json:"phrase"`
	}
	out := struct {
		Equipment []item                `json:"equipment"`
		Muscles   []training.Muscle     `json:"muscles"`
		Exercises []exerciseReply       `json:"exercises"`
		WarmUp    []training.WarmUpMove `json:"warm_up"`
		CoolDown  []training.Stretch    `json:"cool_down"`
	}{Muscles: training.Muscles(), WarmUp: training.WarmUp(), CoolDown: training.Stretches()}
	for _, e := range training.EquipmentItems() {
		out.Equipment = append(out.Equipment, item{e.ID, e.Name, e.ShortName, e.Phrase})
	}
	for _, e := range training.Exercises() {
		out.Exercises = append(out.Exercises, exerciseReply{e.ID, e.Name, e.Movement, experiences[e.Level], e.Equipment, e.LeaveOutTags, e.Unit, e.PerSide, e.IsBodyweight, e.OneDumbbell, e.Sets, e.RepMin, e.RepMax, e.RestSec, e.Tip, e.Muscles})
	}
	raw, err := json.Marshal(out)
	if err != nil {
		panic(err) // plain values always encode
	}
	sum := sha256.Sum256(raw)
	return raw, `"` + hex.EncodeToString(sum[:8]) + `"`
})

func (s *server) getCatalogue(w http.ResponseWriter, r *http.Request, _ store.User) error {
	raw, tag := catalogueBody()
	return replyTagged(w, r, raw, tag)
}

// replyTagged sends what only changes with a release, unless they have it already.
func replyTagged(w http.ResponseWriter, r *http.Request, raw []byte, tag string) error {
	w.Header().Set("ETag", tag)
	w.Header().Set("Cache-Control", "private, no-cache") // keep it, but ask if it is still the newest
	if r.Header.Get("If-None-Match") == tag {
		w.WriteHeader(http.StatusNotModified)
		return nil
	}
	return reply(w, json.RawMessage(raw))
}

type loadReply struct {
	WeightKg *float64 `json:"weight_kg"`
	Reps     int      `json:"reps"`
}

type plannedSet struct {
	loadReply
	PlatesPerEnd []float64 `json:"plates_per_end"`
}

type lastTimeReply struct {
	WorkoutID   string      `json:"workout_id"`
	PerformedOn string      `json:"performed_on"`
	Sets        []loadReply `json:"sets"`
}

type increaseReply struct {
	From []loadReply `json:"from"`
	To   loadReply   `json:"to"`
}

type easierReply struct {
	To       loadReply `json:"to"`
	AfterOne bool      `json:"after_one_workout"`
}

type targetReply struct {
	ExerciseID  string         `json:"exercise_id"`
	Sets        []plannedSet   `json:"sets"`
	TargetReps  int            `json:"target_reps"`
	LastTime    *lastTimeReply `json:"last_time"`
	LastOutcome string         `json:"last_outcome"`
	Guess       bool           `json:"weight_is_a_guess"`
	NextWeight  float64        `json:"next_weight_kg,omitempty"`
	Increase    *increaseReply `json:"increase"`
	EasierOffer *easierReply   `json:"easier_offer"`
}

func replyLoad(e training.Exercise, l training.Load) loadReply {
	if e.IsBodyweight {
		return loadReply{nil, l.Reps}
	}
	return loadReply{&l.Weight, l.Reps}
}

func replyLoads(e training.Exercise, list []training.Load) []loadReply {
	out := []loadReply{}
	for _, l := range list {
		out = append(out, replyLoad(e, l))
	}
	return out
}

func replyPlanned(e training.Exercise, g training.Gear, l training.Load) plannedSet {
	return plannedSet{replyLoad(e, l), g.PlatesPerEnd(e, l.Weight)}
}

func replyTarget(e training.Exercise, g training.Gear, t training.Target) targetReply {
	out := targetReply{ExerciseID: e.ID, Sets: []plannedSet{}, TargetReps: t.Goal, LastOutcome: t.Outcome, Guess: t.Guess, NextWeight: t.NextWeight}
	for _, l := range t.Sets {
		out.Sets = append(out.Sets, replyPlanned(e, g, l))
	}
	if t.Last != nil {
		last := lastTimeReply{WorkoutID: t.Last.ID, PerformedOn: t.Last.Date}
		for _, set := range t.Last.Lifts[e.ID].Sets {
			last.Sets = append(last.Sets, replyLoad(e, training.Load{Weight: set.Weight, Reps: set.Reps}))
		}
		out.LastTime = &last
	}
	if t.From != nil {
		// Better sets may ask for more reps already, so name the fewest.
		fewest := slices.MinFunc(t.Sets, func(a, b training.Load) int { return a.Reps - b.Reps })
		// Someone whose equipment changed may get less weight than last time. That isn't an increase.
		if most := slices.MaxFunc(t.From, func(a, b training.Load) int { return cmp.Compare(a.Weight, b.Weight) }); fewest.Weight >= most.Weight {
			out.Increase = &increaseReply{replyLoads(e, t.From), replyLoad(e, fewest)}
		}
	}
	if t.Easier != nil {
		out.EasierOffer = &easierReply{replyLoad(e, *t.Easier), t.EasierOnce}
	}
	return out
}

// lifter is one person in a training session.
type lifter struct {
	user   store.User
	gear   training.Gear // what they lift with in this session
	record store.Record
	isYou  bool
	shares bool // a partner who shares their workouts with you
}

func (l lifter) target(e training.Exercise) training.Target {
	return training.NextTarget(e, l.gear, l.user.Experience, l.record.History, l.record.Answers)
}

// find gives an exercise the sets and reps it has in this person's workouts.
func (l lifter) find(e training.Exercise) training.Exercise {
	return l.record.Plan.Find(e, l.record.Swaps)
}

func (s *server) lifter(ctx context.Context, u store.User) (lifter, error) {
	gear, err := s.store.Gear(ctx, u.ID)
	if err != nil {
		return lifter{}, err
	}
	record, err := s.store.Record(ctx, u.ID)
	return lifter{user: u, gear: gear, record: record}, err
}

// holds reports whether an exercise is done somewhere in a workout already. It can't be there twice.
func holds(all []training.Exercise, id string) bool {
	return slices.ContainsFunc(all, func(e training.Exercise) bool { return e.ID == id })
}

// alternatives lists what can fill a slot, for people of this experience or more. After a swap, the planned exercise comes first.
func (l lifter) alternatives(plan, doing training.Exercise, all []training.Exercise, level int) []training.Alternative {
	gear := l.gear
	gear.Items = l.planItems(l.record.Plan.BodyweightOnly)
	list := gear.Alternatives(plan, level, l.record.Plan.PlanInputs, all)
	if plan.ID != doing.ID && !l.hides(plan.ID) && !holds(all, plan.ID) {
		list = append([]training.Alternative{{ExerciseID: plan.ID, Reason: "Your planned exercise"}}, list...)
	}
	return list
}

// harder is the exercise to try in place of one they have nothing further to go up to in, or "". They have earned one step above their experience.
func (l lifter) harder(doing training.Exercise, all []training.Exercise, level int) string {
	if !l.target(doing).AtTop {
		return ""
	}
	gear := l.gear
	gear.Items = l.planItems(l.record.Plan.BodyweightOnly)
	return gear.Harder(doing, level, l.record.Plan.PlanInputs, all)
}

// hides reports whether they never want to see an exercise.
func (l lifter) hides(id string) bool { return slices.Contains(l.record.Plan.Hidden, id) }

// bodyOnly reports whether they train without equipment: they chose to, or with a pair each they have none.
func (l lifter) bodyOnly(mode string) bool {
	return l.record.Plan.BodyweightOnly || (mode == "separate" && l.gear.NoKit())
}

type personTarget struct {
	UserID  string        `json:"user_id"`
	Target  targetReply   `json:"target"`
	EasySet *plannedSet   `json:"easy_set"`
	Instead *insteadReply `json:"instead"`
}

// insteadReply is what a partner does in this place, when only one of the two trains with equipment. It has as many sets.
type insteadReply struct {
	ExerciseID string      `json:"exercise_id"`
	RepMin     int         `json:"rep_min"`
	RepMax     int         `json:"rep_max"`
	RestSec    int         `json:"rest_sec"`
	Target     targetReply `json:"target"`
	EasySet    *plannedSet `json:"easy_set"`
}

// does gives what this person does in the place of e: the exercise, its weights, and whether an easy set comes first.
func (t personTarget) does(e training.Exercise) (training.Exercise, []float64, bool) {
	if t.Instead == nil {
		return e, weightsOf(t.Target), t.EasySet != nil
	}
	own, _ := training.ExerciseByID(t.Instead.ExerciseID)
	return own, weightsOf(t.Instead.Target), t.Instead.EasySet != nil
}

type alternativeReply struct {
	ExerciseID string         `json:"exercise_id"`
	Reason     string         `json:"reason"`
	Sets       int            `json:"sets"`
	RepMin     int            `json:"rep_min"`
	RepMax     int            `json:"rep_max"`
	RestSec    int            `json:"rest_sec"`
	Sharing    *string        `json:"sharing"`
	KeepsPair  bool           `json:"keeps_pair"`
	Targets    []personTarget `json:"targets"`
}

type slotReply struct {
	PlannedID    string             `json:"planned_id"`
	ExerciseID   string             `json:"exercise_id"`
	Sets         int                `json:"sets"`
	RepMin       int                `json:"rep_min"`
	RepMax       int                `json:"rep_max"`
	RestSec      int                `json:"rest_sec"`
	Missing      []string           `json:"missing_equipment"`
	TooHardFor   []string           `json:"too_hard_for"`
	Sharing      *string            `json:"sharing"`
	Targets      []personTarget     `json:"targets"`
	Alternatives []alternativeReply `json:"alternatives"`
	Harder       *string            `json:"harder"`
}

type plannedWorkout struct {
	Label     string      `json:"label"`
	Name      string      `json:"name"`
	Minutes   int         `json:"minutes"`
	Exercises []slotReply `json:"exercises"`
	Pairs     [][2]string `json:"pairs"`
	Shorter   []wayReply  `json:"shorter"`
	CoolDown  []string    `json:"cool_down"`
}

// wayReply is a way to do less of a workout today.
type wayReply struct {
	Minutes int   `json:"minutes"`
	Sets    []int `json:"sets"` // for each exercise in order, 0 to leave it out
}

type personReply struct {
	UserID   string    `json:"user_id"`
	Name     string    `json:"name"`
	IsYou    bool      `json:"is_you"`
	Lighter  bool      `json:"starts_lighter"`
	BodyOnly bool      `json:"bodyweight_only"`
	Loads    loadsJSON `json:"loads"`
}

// loadsJSON is every weight someone can train with, so a change during a workout is one they can make.
type loadsJSON struct {
	Dumbbells   []float64  `json:"dumbbell_weights_kg"`
	Kettlebells []float64  `json:"kettlebell_weights_kg"`
	Plates      []loadJSON `json:"plate_loads"`
}

func replyWeights(g training.Gear) loadsJSON {
	all := replyGear(g)
	return loadsJSON{append([]float64{}, all.Dumbbells...), append([]float64{}, all.Kettlebells...), all.Loads}
}

type breakReply struct {
	DaysAway int `json:"days_away"`
	Percent  int `json:"percent_lighter"`
}

type trainingReply struct {
	Mode      string           `json:"mode"`
	Next      string           `json:"next"`
	DoneToday *workoutReply    `json:"done_today"`
	Break     *breakReply      `json:"break_offer"`
	People    []personReply    `json:"people"`
	WarmUp    []string         `json:"warm_up"`
	Workouts  []plannedWorkout `json:"workouts"`
}

// justFinished: a workout that ran past midnight counts for the evening before, but it is still the one they just did.
const justFinished = 3 * time.Hour

func (s *server) getTraining(w http.ResponseWriter, r *http.Request, u store.User) error {
	mode := r.URL.Query().Get("mode")
	if mode == "" {
		mode = "solo"
	}
	if !slices.Contains([]string{"solo", "shared", "separate"}, mode) {
		return invalid(fieldError{"mode", "Use solo, shared or separate."})
	}
	me, err := s.lifter(r.Context(), u)
	if err != nil {
		return err
	}
	me.isYou = true
	people, lighter := []lifter{me}, false
	if mode != "solo" {
		p, err := s.store.Partner(r.Context(), u.ID)
		if errors.Is(err, store.ErrNotFound) || (err == nil && !p.CanLogForThem) {
			return problem{Status: http.StatusConflict, Code: "partner_not_available", Title: "Training together on one phone needs a linked partner who lets you log for them."}
		} else if err != nil {
			return err
		}
		them, err := s.lifter(r.Context(), p.User)
		if err != nil {
			return err
		}
		if them.shares = p.Theirs.Workouts; mode == "shared" {
			them.gear = me.gear
		}
		// They can't be asked on this phone, so they start lighter after a break.
		if away := them.breakOffer(s.store.Now()); away != nil {
			lighter = true
			them.record.Answers = append(them.record.Answers, training.Answer{Kind: training.AnswerBreak, After: them.record.History[len(them.record.History)-1].ID, Accepted: true, DaysAway: away.DaysAway})
		}
		people = append(people, them)
	}
	out := trainingReply{Mode: mode, Next: training.NextLabel(me.record.History), Break: me.breakOffer(s.store.Now())}
	for _, p := range people {
		out.People = append(out.People, personReply{p.user.ID, p.user.Name, p.isYou, lighter && !p.isYou, p.bodyOnly(mode), replyWeights(p.gear)})
	}
	now := s.store.Now()
	if n := len(me.record.History); n > 0 && me.record.History[n-1].Date >= now.Add(-justFinished).In(u.Location()).Format(time.DateOnly) {
		last, err := s.store.Workout(r.Context(), u.ID, me.record.History[n-1].ID)
		if err != nil && !errors.Is(err, store.ErrNotFound) { // deleted a moment ago
			return err
		} else if err == nil && (last.PerformedOn == now.In(u.Location()).Format(time.DateOnly) || last.FinishedAt != nil && now.Sub(*last.FinishedAt) < justFinished) {
			_, fresh := training.Bests(me.record.History)
			done := replyWorkout(last, fresh)
			out.DoneToday = &done
		}
	}
	out.WarmUp = warmUpFor(people)
	for _, label := range training.Labels {
		out.Workouts = append(out.Workouts, planWorkout(label, mode, me, people))
	}
	return reply(w, out)
}

// warmUpFor leaves out moves that anyone training has asked to leave out.
func warmUpFor(people []lifter) []string {
	moves := []string{}
	for _, m := range training.WarmUp() {
		if m.LeaveOutTag == "" || !slices.ContainsFunc(people, func(p lifter) bool { return slices.Contains(p.record.Plan.LeaveOut, m.LeaveOutTag) }) {
			moves = append(moves, m.Move)
		}
	}
	return moves
}

func planWorkout(label, mode string, me lifter, people []lifter) plannedWorkout {
	mine, swaps := me.record.Plan, me.record.Swaps
	plan, doing := mine.Workout(label, swaps)
	out := plannedWorkout{Label: label, Name: mine.Name(label, swaps)}
	level := me.user.Experience
	for _, p := range people {
		level = min(level, p.user.Experience) // a swap has to suit everyone
	}
	beside := besides(label, mode, people, doing)
	for i, e := range doing {
		slot := slotReply{PlannedID: plan[i].ID, ExerciseID: e.ID, Sets: e.Sets, RepMin: e.RepMin, RepMax: e.RepMax, RestSec: e.RestSec, Missing: me.gear.Missing(e), TooHardFor: []string{}, Alternatives: []alternativeReply{}}
		for _, p := range people {
			if !p.isYou && beside.at(i, e).Level > p.user.Experience {
				slot.TooHardFor = append(slot.TooHardFor, p.user.ID)
			}
		}
		slot.Targets = targetsFor(i, me, people, doing, beside)
		slot.Sharing = sharing(e, mode, me, slot.Targets)
		list := me.alternatives(plan[i], e, doing, level)
		up := level
		if len(people) == 1 {
			up++
		}
		if id := me.harder(e, doing, up); id != "" {
			slot.Harder = &id
			list = slices.DeleteFunc(list, func(a training.Alternative) bool { return a.ExerciseID == id })
			list = slices.Insert(list, 0, training.Alternative{ExerciseID: id, Reason: "The next step up"})
		}
		for _, a := range list {
			alt, _ := training.ExerciseByID(a.ExerciseID)
			alt = mine.Shape(alt, plan[i].Sets, swaps)
			swapped := slices.Clone(doing)
			swapped[i] = alt
			targets := targetsFor(i, me, people, swapped, beside.swap(i, alt))
			slot.Alternatives = append(slot.Alternatives, alternativeReply{alt.ID, a.Reason, alt.Sets, alt.RepMin, alt.RepMax, alt.RestSec, sharing(alt, mode, me, targets), false, targets})
		}
		out.Exercises = append(out.Exercises, slot)
	}
	out.Pairs = pairUp(out.Exercises, doing, people)
	minutes := func(sets func(i int) int) int {
		seconds := 0
		for i, e := range doing {
			if e.Sets = sets(i); e.Sets == 0 {
				continue
			}
			if how := out.Exercises[i].Sharing; how != nil {
				seconds += training.SecondsShared(e, *how)
			} else {
				own := beside.at(i, e)
				own.Sets = e.Sets
				seconds += max(training.Seconds(e), training.Seconds(own))
			}
		}
		return int(math.Round(float64(seconds) / 60))
	}
	out.Minutes = minutes(func(i int) int { return doing[i].Sets })
	for _, way := range training.ShorterWays(doing) {
		out.Shorter = append(out.Shorter, wayReply{minutes(func(i int) int { return way[i] }), way})
	}
	var leaveOut []string // whatever anyone training leaves out
	for _, p := range people {
		leaveOut = append(leaveOut, p.record.Plan.LeaveOut...)
	}
	out.CoolDown = []string{}
	for _, s := range training.CoolDown(doing, leaveOut) {
		out.CoolDown = append(out.CoolDown, s.Move)
	}
	return out
}

// pairUp lists the exercises that can be done back to back, by their planned IDs, and marks the swaps that would keep a pair.
func pairUp(slots []slotReply, doing []training.Exercise, people []lifter) [][2]string {
	// Taking turns with one pair of dumbbells already fills the rests, so only lifts everyone does at the same time are paired.
	together := func(how *string) bool { return how == nil || *how == training.ShareEach }
	fits := func(a, b training.Exercise, first, second []personTarget) bool {
		for i, p := range people {
			one, kg, _ := first[i].does(a)
			two, then, easy := second[i].does(b)
			if !p.gear.CanPair(one, two, kg, then, easy) {
				return false
			}
		}
		return true
	}
	out := [][2]string{}
	for _, i := range training.Pairs(doing, func(i int) bool {
		return together(slots[i].Sharing) && together(slots[i+1].Sharing) && fits(doing[i], doing[i+1], slots[i].Targets, slots[i+1].Targets)
	}) {
		first, second := slots[i], slots[i+1]
		out = append(out, [2]string{first.PlannedID, second.PlannedID})
		for n, alt := range first.Alternatives {
			e, _ := training.ExerciseByID(alt.ExerciseID)
			first.Alternatives[n].KeepsPair = together(alt.Sharing) && fits(e, doing[i+1], alt.Targets, second.Targets)
		}
		for n, alt := range second.Alternatives {
			e, _ := training.ExerciseByID(alt.ExerciseID)
			second.Alternatives[n].KeepsPair = together(alt.Sharing) && fits(doing[i], e, first.Targets, alt.Targets)
		}
	}
	return out
}

func weightsOf(t targetReply) []float64 {
	kg := make([]float64, len(t.Sets))
	for i, set := range t.Sets {
		if set.WeightKg != nil {
			kg[i] = *set.WeightKg
		}
	}
	return kg
}

// sharing says how two people use one pair for an exercise, or nil when they don't share.
func sharing(e training.Exercise, mode string, me lifter, targets []personTarget) *string {
	if mode != "shared" {
		return nil
	}
	first := func(p personTarget) float64 {
		if kg := p.Target.Sets[0].WeightKg; kg != nil {
			return *kg
		}
		return 0
	}
	how := me.gear.Sharing(e, first(targets[0]), first(targets[1]))
	return &how
}

// partnerSide is a partner's half of a workout, when only one of the two trains with equipment. Without a partner to fit, list is nil.
type partnerSide struct {
	label string
	who   lifter
	list  []training.Exercise // what they do in each place
}

func besides(label, mode string, people []lifter, doing []training.Exercise) partnerSide {
	if mode != "separate" || people[0].bodyOnly(mode) == people[1].bodyOnly(mode) {
		return partnerSide{}
	}
	side := partnerSide{label, people[1], slices.Clone(doing)}
	side.who.gear.Items = side.who.planItems(side.who.record.Plan.BodyweightOnly)
	// What both can do stays the same for both, unless they have their own version with equipment.
	var open []int
	for i, e := range doing {
		if len(e.Equipment) > 0 || !side.who.bodyOnly(mode) {
			open, side.list[i] = append(open, i), training.Exercise{}
		}
	}
	for _, i := range open {
		side = side.swap(i, doing[i])
	}
	return side
}

// at gives what the partner does in a place: their own version, or the exercise itself.
func (b partnerSide) at(i int, e training.Exercise) training.Exercise {
	if b.list == nil {
		return e
	}
	return b.list[i]
}

// swap works out their side again for another exercise in one place.
func (b partnerSide) swap(i int, lead training.Exercise) partnerSide {
	if b.list == nil {
		return b
	}
	var busy []string
	for n, e := range b.list {
		if n != i && e.ID != "" {
			busy = append(busy, e.ID)
		}
	}
	plan := b.who.record.Plan
	own := plan.Instead(lead, b.label, b.who.record.Swaps, b.who.gear, b.who.user.Experience, busy)
	own.Sets = lead.Sets
	b.list = slices.Clone(b.list)
	b.list[i] = plan.Beside(own)
	return b
}

// targetsFor gives each person's target for one place in a workout. Only you see an offer or an increase to answer, never your partner's.
func targetsFor(i int, me lifter, people []lifter, workout []training.Exercise, beside partnerSide) []personTarget {
	e := workout[i]
	easySet := func(p lifter, e training.Exercise, all []training.Exercise, t training.Target) *plannedSet {
		if !me.user.WarmUp || !training.EasySetFor(all)[e.ID] {
			return nil
		}
		kg := p.gear.EasySet(e, t.Sets[0].Weight)
		if kg <= 0 {
			return nil
		}
		set := replyPlanned(e, p.gear, training.Load{Weight: kg, Reps: 8})
		return &set
	}
	partnerTarget := func(p lifter, e training.Exercise, t training.Target) targetReply {
		out := replyTarget(e, p.gear, t)
		out.EasierOffer, out.Increase = nil, nil
		out.LastOutcome = training.Same // it can tell how a lift felt
		if !p.shares {
			out.LastTime, out.Guess = nil, false
		}
		return out
	}
	var out []personTarget
	for _, p := range people {
		if p.isYou {
			t := p.target(e)
			out = append(out, personTarget{UserID: p.user.ID, Target: replyTarget(e, p.gear, t), EasySet: easySet(p, e, workout, t)})
			continue
		}
		e := p.record.Plan.Beside(e)
		t := p.target(e)
		one := personTarget{UserID: p.user.ID, Target: partnerTarget(p, e, t), EasySet: easySet(p, e, workout, t)}
		if own := beside.at(i, e); own.ID != e.ID {
			t := p.target(own)
			one.Instead = &insteadReply{own.ID, own.RepMin, own.RepMax, own.RestSec, partnerTarget(p, own, t), easySet(p, own, beside.list, t)}
		}
		out = append(out, one)
	}
	return out
}

func (l lifter) lastWorkout() string {
	if n := len(l.record.History); n > 0 {
		return l.record.History[n-1].ID
	}
	return ""
}

// breakOffer is offered from 14 days after the last workout, and once more when the break gets long enough to start lighter still.
func (l lifter) breakOffer(now time.Time) *breakReply {
	n := len(l.record.History)
	if n == 0 {
		return nil
	}
	last := l.record.History[n-1]
	day, err := time.Parse(time.DateOnly, last.Date)
	if err != nil {
		return nil
	}
	today, _ := time.Parse(time.DateOnly, now.In(l.user.Location()).Format(time.DateOnly))
	away := int(today.Sub(day).Hours() / 24)
	answered := slices.ContainsFunc(l.record.Answers, func(a training.Answer) bool {
		return a.Kind == training.AnswerBreak && a.After == last.ID && training.LighterPercent(a.DaysAway) == training.LighterPercent(away)
	})
	if away < training.BreakDays || answered {
		return nil
	}
	return &breakReply{away, training.LighterPercent(away)}
}

func findExercise(r *http.Request) (training.Exercise, error) {
	e, ok := training.ExerciseByID(r.PathValue("exercise_id"))
	if !ok {
		return e, notFound("There is no exercise with that ID.")
	}
	return e, nil
}

// slot finds a planned exercise from the address.
func (l lifter) slot(r *http.Request) (label string, plan, doing training.Exercise, all []training.Exercise, err error) {
	label = r.PathValue("label")
	list, all := l.record.Plan.Workout(label, l.record.Swaps)
	for i, e := range list {
		if e.ID == r.PathValue("exercise_id") {
			return label, e, all[i], all, nil
		}
	}
	return "", plan, doing, nil, notFound("That exercise isn't planned in this workout.")
}

func (s *server) swapExercise(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Use string `json:"use"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	me, err := s.lifter(r.Context(), u)
	if err != nil {
		return err
	}
	label, plan, doing, all, err := me.slot(r)
	if err != nil {
		return err
	}
	offered := in.Use == doing.ID || in.Use == me.harder(doing, all, me.user.Experience+1) || slices.ContainsFunc(me.alternatives(plan, doing, all, me.user.Experience), func(a training.Alternative) bool { return a.ExerciseID == in.Use })
	if !offered {
		return invalid(fieldError{"use", "Choose one of the alternatives listed for this exercise."})
	}
	if in.Use == plan.ID {
		in.Use = ""
	}
	if err := s.store.SetSwap(r.Context(), u.ID, label, plan.ID, in.Use); err != nil {
		return err
	}
	return noContent(w)
}

func (s *server) undoSwap(w http.ResponseWriter, r *http.Request, u store.User) error {
	me, err := s.lifter(r.Context(), u)
	if err != nil {
		return err
	}
	label, plan, doing, all, err := me.slot(r)
	if err != nil {
		return err
	}
	if me.hides(plan.ID) {
		return problem{Status: http.StatusConflict, Code: "exercise_hidden", Title: "You asked never to see the planned exercise. Show it again first."}
	}
	if doing.ID != plan.ID && holds(all, plan.ID) {
		return problem{Status: http.StatusConflict, Code: "already_in_workout", Title: "The planned exercise is in another place of this workout now. Change that one first."}
	}
	if err := s.store.SetSwap(r.Context(), u.ID, label, plan.ID, ""); err != nil {
		return err
	}
	return noContent(w)
}

// saveAnswer stores a choice about targets and sends back the new target.
func (s *server) saveAnswer(w http.ResponseWriter, r *http.Request, me lifter, e training.Exercise, a training.Answer) error {
	a.ExerciseID, a.After = e.ID, me.lastWorkout()
	if err := s.store.AddAnswer(r.Context(), me.user.ID, a); err != nil {
		return err
	}
	me.record.Answers = append(me.record.Answers, a)
	return reply(w, replyTarget(e, me.gear, me.target(e)))
}

func (s *server) setTarget(w http.ResponseWriter, r *http.Request, u store.User) error {
	e, err := findExercise(r)
	if err != nil {
		return err
	}
	var in struct {
		WeightKg *float64 `json:"weight_kg"`
		Reps     *int     `json:"reps"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	me, err := s.lifter(r.Context(), u)
	if err != nil {
		return err
	}
	e = me.find(e)
	a := training.Answer{Kind: training.AnswerTarget, Accepted: true}
	var wrong []fieldError
	switch {
	case e.IsBodyweight && in.WeightKg != nil:
		wrong = append(wrong, fieldError{"weight_kg", "This exercise has no weight."})
	case e.IsBodyweight && in.Reps == nil:
		wrong = append(wrong, fieldError{"reps", "Say how many reps or seconds to aim for."})
	case e.IsBodyweight:
	case in.WeightKg == nil:
		wrong = append(wrong, fieldError{"weight_kg", "Choose a weight."})
	default:
		if a.Weight = cents(*in.WeightKg); a.Weight < 0.5 || a.Weight > 300 {
			wrong = append(wrong, fieldError{"weight_kg", "Use a weight from 0.5 to 300 kg."})
		} else if !me.gear.CanLoad(e, a.Weight) {
			wrong = append(wrong, fieldError{"weight_kg", fmt.Sprintf("You can't make %v kg with what you have. The nearest lighter one is %v kg.", a.Weight, me.gear.Fit(e, a.Weight))})
		}
	}
	if in.Reps != nil {
		if a.Reps = *in.Reps; a.Reps < 1 || a.Reps > 600 {
			wrong = append(wrong, fieldError{"reps", "Use a number from 1 to 600."})
		}
	}
	if len(wrong) > 0 {
		return invalid(wrong...)
	}
	return s.saveAnswer(w, r, me, e, a)
}

func (s *server) undoIncrease(w http.ResponseWriter, r *http.Request, u store.User) error {
	e, err := findExercise(r)
	if err != nil {
		return err
	}
	me, err := s.lifter(r.Context(), u)
	if err != nil {
		return err
	}
	e = me.find(e)
	if me.target(e).From == nil {
		return problem{Status: http.StatusConflict, Code: "nothing_to_undo", Title: "There is no increase to undo."}
	}
	return s.saveAnswer(w, r, me, e, training.Answer{Kind: training.AnswerUndo, Accepted: true})
}

func (s *server) readAnswer(r *http.Request) (bool, error) {
	var in struct {
		Accept *bool `json:"accept"`
	}
	if err := read(r, &in); err != nil {
		return false, err
	}
	if in.Accept == nil {
		return false, invalid(fieldError{"accept", "Send true or false."})
	}
	return *in.Accept, nil
}

var nothingToAnswer = problem{Status: http.StatusConflict, Code: "nothing_to_answer", Title: "There is no offer waiting for an answer."}

func (s *server) answerEasier(w http.ResponseWriter, r *http.Request, u store.User) error {
	e, err := findExercise(r)
	if err != nil {
		return err
	}
	accept, err := s.readAnswer(r)
	if err != nil {
		return err
	}
	me, err := s.lifter(r.Context(), u)
	if err != nil {
		return err
	}
	e = me.find(e)
	offer := me.target(e).Easier
	if offer == nil {
		return nothingToAnswer
	}
	return s.saveAnswer(w, r, me, e, training.Answer{Kind: training.AnswerEasier, Accepted: accept, Weight: offer.Weight, Reps: offer.Reps})
}

func (s *server) answerBreak(w http.ResponseWriter, r *http.Request, u store.User) error {
	accept, err := s.readAnswer(r)
	if err != nil {
		return err
	}
	me, err := s.lifter(r.Context(), u)
	if err != nil {
		return err
	}
	offer := me.breakOffer(s.store.Now())
	if offer == nil {
		return nothingToAnswer
	}
	if err := s.store.AddAnswer(r.Context(), u.ID, training.Answer{Kind: training.AnswerBreak, After: me.lastWorkout(), Accepted: accept, DaysAway: offer.DaysAway}); err != nil {
		return err
	}
	return noContent(w)
}
