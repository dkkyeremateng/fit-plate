package httpapi

import (
	"cmp"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"math"
	"math/rand/v2"
	"net/http"
	"regexp"
	"slices"
	"strings"
	"unicode/utf8"

	"fitplate/internal/meals"
	"fitplate/internal/store"
	"fitplate/internal/training"
)

const (
	mostTimes  = 8  // meals in a day
	logDays    = 14 // days of logs that come with the plan
	weightDays = 183
	beforeDays = 90 // how far back something can be logged again
	mostBefore = 20
	fewest     = 2         // meals that stay for a meal time when someone leaves some out
	workoutAt  = "workout" // has an hour of the day too
)

var (
	needsHealth  = problem{Status: http.StatusConflict, Code: "health_question", Title: "Answer the health question first."}
	forClinician = problem{Status: http.StatusConflict, Code: "clinician_only", Title: "Because of your health answer, only a target from your clinician fits you."}
	ownTime      = regexp.MustCompile(`^own_[a-z0-9]{1,12}$`)
)

type nutritionReply struct {
	Kcal    int `json:"kcal"`
	Protein int `json:"protein_g"`
	Fat     int `json:"fat_g"`
	Carbs   int `json:"carbs_g"`
}

func replyNutrition(n meals.Nutrition) nutritionReply {
	whole := func(x float64) int { return int(math.Round(x)) }
	return nutritionReply{whole(n.Kcal), whole(n.Protein), whole(n.Fat), whole(n.Carbs)}
}

/* ---- The library ---- */

type mealReply struct {
	meals.Meal
	Base  nutritionReply `json:"base"`
	Plans []meals.Fit    `json:"plans"` // the ways of eating it suits
}

func replyMeal(m meals.Meal) mealReply {
	return mealReply{m, replyNutrition(m.Base()), meals.PlansFor(m)}
}

// foodBody is the library as everyone gets it, made again when something was added for everyone.
type foodBody struct {
	library *meals.Library
	raw     []byte
	tag     string
}

func newFoodBody(l *meals.Library) *foodBody {
	out := struct {
		Foods []meals.Food       `json:"foods"`
		Sides []meals.Side       `json:"sides"`
		Avoid []meals.AvoidFood  `json:"avoid"`
		Meals []mealReply        `json:"meals"`
		Plans []meals.EatingPlan `json:"eating_plans"`
		Times []meals.Time       `json:"usual_times"`
		Fasts []meals.Fast       `json:"fasts"`
	}{l.Foods, l.Sides, l.Avoid, nil, meals.EatingPlans(), meals.UsualTimes(), meals.Fasts()}
	for _, m := range l.Meals {
		out.Meals = append(out.Meals, replyMeal(m))
	}
	raw, err := json.Marshal(out)
	if err != nil {
		panic(err) // plain values always encode
	}
	sum := sha256.Sum256(raw)
	return &foodBody{l, raw, `"` + hex.EncodeToString(sum[:8]) + `"`}
}

func (s *server) getFood(w http.ResponseWriter, r *http.Request, _ store.User) error {
	body, now := s.food.Load(), s.store.Library()
	if body == nil || body.library != now {
		body = newFoodBody(now)
		s.food.Store(body)
	}
	return replyTagged(w, r, body.raw, body.tag)
}

/* ---- Everything about someone's meals ---- */

type plateReply struct {
	Side   *string `json:"side"` // nil: eaten as it is
	Amount float64 `json:"amount"`
	Scale  float64 `json:"scale"`
	nutritionReply
}

// potReply is what someone who shares the pot needs to dish up. It has no figures: those stay with the person who eats it.
type potReply struct {
	Side   *string `json:"side"`
	Amount float64 `json:"amount"`
	Scale  float64 `json:"scale"`
}

func sideOf(p meals.Plate) *string {
	if p.Side == "" {
		return nil
	}
	return &p.Side
}

func replyPlate(p meals.Plate) *plateReply {
	return &plateReply{sideOf(p), p.Amount, p.Scale, nutritionReply{p.Kcal, p.Protein, p.Fat, p.Carbs}}
}

func replyMisfit(m meals.Misfit) *meals.Misfit {
	if m.Why == "" {
		return nil
	}
	return &m
}

type settingsReply struct {
	Health     *bool          `json:"health_condition"`
	Sex        *string        `json:"sex"`
	BirthYear  *int           `json:"birth_year"`
	HeightCm   *int           `json:"height_cm"`
	Activity   *string        `json:"activity"`
	Goal       string         `json:"weight_goal"`
	Kcal       *int           `json:"kcal_target"`
	ByHand     bool           `json:"kcal_by_hand"`
	Floor      int            `json:"kcal_floor"`
	HideKcal   bool           `json:"hide_kcal"`
	Plans      []string       `json:"eating_plans"`
	Avoid      []string       `json:"avoid"`
	Times      []meals.Time   `json:"meal_times"`
	Hours      map[string]int `json:"hours"`
	FastHours  *int           `json:"fast_hours"`
	EatingFrom *int           `json:"eating_from"`
	Later      *laterStart    `json:"later_start"`
	Out        []usualOut     `json:"usual_out"`
}

// laterStart is one day someone starts eating later, after a late meal the evening before.
type laterStart struct {
	Date string `json:"date"`
	From int    `json:"from"`
}

// laterOf still has the one of yesterday, because the fast after that day counts from it.
func laterOf(p store.FoodProfile, today string) *laterStart {
	if p.LaterOn == nil || p.LaterFrom == nil || *p.LaterOn < training.AddDays(today, -1) {
		return nil
	}
	return &laterStart{*p.LaterOn, *p.LaterFrom}
}

type plannedMeal struct {
	TimeID  string        `json:"time_id"`
	MealID  *string       `json:"meal_id"`
	Plate   *plateReply   `json:"plate"`
	Partner *potReply     `json:"partner_plate"`
	Misfit  *meals.Misfit `json:"misfit"`
	CookOn  *string       `json:"cook_on"` // nil: on the day itself

	Out        *outReply `json:"out"`         // they eat this one somewhere else
	PartnerOut bool      `json:"partner_out"` // so does the partner they share a kitchen with
}

type plannedDay struct {
	Date  string        `json:"date"`
	Meals []plannedMeal `json:"meals"`
	Less  int           `json:"less_kcal"` // how much smaller their meals at home are for meals out
}

type mealWeek struct {
	Monday  string       `json:"monday"`
	Days    []plannedDay `json:"days"`
	Misfits int          `json:"misfits"`
}

type kitchenTime struct {
	meals.Time
	Me      bool `json:"me"`
	Partner bool `json:"partner"`
}

type kitchenReply struct {
	Shared bool          `json:"shared"`
	Ask    *string       `json:"ask"` // who asked to share one: me or partner
	Times  []kitchenTime `json:"times"`

	Cooking cookingReply `json:"cooking"`
}

type cookingReply struct {
	Every   int     `json:"every"`
	From    *string `json:"from"` // the first cooking day
	Next    *string `json:"next"` // and the next one from today on
	Freezer bool    `json:"has_freezer"`
}

// batchReply is a pot that feeds more than the meal it is cooked for.
type batchReply struct {
	MealID string     `json:"meal_id"`
	CookOn string     `json:"cook_on"`
	Scale  float64    `json:"scale"` // servings in the pot, for everyone together
	Uses   []useReply `json:"uses"`
}

type useReply struct {
	Date   string `json:"date"`
	TimeID string `json:"time_id"`
	From   string `json:"from"` // fresh, fridge or freezer
}

func replyPots(t *store.Table) []batchReply {
	out := []batchReply{}
	for _, p := range meals.Pots(t.Library, t.Eaters(), t.Plan, t.Cooked) {
		m, _ := t.Library.Find(p.MealID)
		pot := batchReply{p.MealID, p.On, p.Scale, []useReply{}}
		for _, x := range p.Uses {
			from := "freezer"
			if x.Date == p.On {
				from = "fresh"
			} else if meals.Fresh(m, p.On, x.Date) {
				from = "fridge"
			}
			pot.Uses = append(pot.Uses, useReply{x.Date, x.Time, from})
		}
		out = append(out, pot)
	}
	return out
}

type checkInReply struct {
	State   string  `json:"state"`
	Due     *string `json:"due_on"`
	Recent  int     `json:"recent_days"`
	Earlier int     `json:"earlier_days"`
	Rate    float64 `json:"weekly_kg"`
	From    int     `json:"from_kcal"`
	To      int     `json:"to_kcal"`
	Why     *string `json:"why"`
	See     *string `json:"see"`
}

type sizeReply struct {
	Plates       map[string]*plateReply `json:"plates"`
	Misfit       *meals.Misfit          `json:"misfit"`
	SuitsPartner *bool                  `json:"suits_partner"`
}

type mealsReply struct {
	Today    string                `json:"today"`
	Settings settingsReply         `json:"settings"`
	Numbers  bool                  `json:"numbers"` // may calories and grams be shown?
	Day      *nutritionReply       `json:"day"`
	Carbs    *int                  `json:"carb_limit_g"`
	CheckIn  checkInReply          `json:"check_in"`
	Kitchen  kitchenReply          `json:"kitchen"`
	Weeks    []mealWeek            `json:"weeks"`
	Pots     []batchReply          `json:"pots"`
	Sizes    map[string]sizeReply  `json:"sizes"`
	Logs     []mealLogReply        `json:"logs"`
	Before   []mealLogReply        `json:"had_before"`
	Tastes   map[string]tasteReply `json:"tastes"`
	Own      ownReply              `json:"own"`
}

func orNil(text string) *string {
	if text == "" {
		return nil
	}
	return &text
}

// age is how old someone turns this year, or 0 when they didn't say.
func (s *server) age(u store.User, p store.FoodProfile) int {
	if p.BirthYear == nil {
		return 0
	}
	return s.store.Now().In(u.Location()).Year() - *p.BirthYear
}

func value[T any](p *T) (v T) {
	if p != nil {
		v = *p
	}
	return v
}

func (s *server) latestKg(r *http.Request, u store.User) (kg float64, list []training.DayWeight, err error) {
	list, err = s.store.Weights(r.Context(), u.ID, training.AddDays(s.today(u), -weightDays))
	for _, w := range list {
		kg = w.Kg // oldest first
	}
	return kg, list, err
}

func (s *server) getMeals(w http.ResponseWriter, r *http.Request, u store.User) error {
	t, err := s.store.Table(r.Context(), u.ID, s.today(u))
	if err != nil {
		return err
	}
	return s.replyMeals(w, r, u, t)
}

func (s *server) replyMeals(w http.ResponseWriter, r *http.Request, u store.User, t *store.Table) error {
	p, me := t.Me, t.Me.Eater()
	kg, weights, err := s.latestKg(r, u)
	if err != nil {
		return err
	}
	out := mealsReply{Today: t.Today, Numbers: !value(p.Health) && !p.HideKcal, Weeks: []mealWeek{}, Sizes: map[string]sizeReply{},
		Settings: settingsReply{p.Health, p.Sex, p.BirthYear, p.HeightCm, p.Activity, p.Goal, p.Kcal, p.ByHand, meals.Floor(p.Male(), 0), p.HideKcal, p.Plans, p.Avoid, p.Times, p.Hours, p.FastHours, p.EatingFrom, laterOf(p, t.Today), usualOuts(p)}}
	if limit := meals.Combine(p.Plans).Carbs; limit > 0 {
		n := int(limit)
		out.Carbs = &n
	}
	if p.Kcal != nil && !value(p.Health) && kg > 0 && p.HeightCm != nil {
		day := replyNutrition(meals.Grams(p.Plans, *p.Kcal, kg, float64(*p.HeightCm), value(p.Activity)))
		out.Day = &day
	}
	check, err := s.checkIn(r, u, p, kg, weights)
	if err != nil {
		return err
	}
	out.CheckIn = checkInReply{check.State, orNil(check.Due), check.Recent, check.Earlier, check.Rate, check.From, check.To, orNil(check.Why), orNil(check.See)}
	if check.State != meals.CheckWaiting {
		out.CheckIn.Due = nil
	}

	var partner *meals.Eater
	if t.Partner != nil {
		e := t.Partner.Eater()
		partner, out.Kitchen.Shared = &e, true
	} else if other, err := s.store.Partner(r.Context(), u.ID); err == nil {
		ask, err := s.store.KitchenAsk(r.Context(), u.ID, other.User.ID)
		if err != nil {
			return err
		}
		out.Kitchen.Ask = orNil(ask)
	}
	out.Kitchen.Cooking = cookingReply{t.Cooking.Every, orNil(t.Cooking.From), orNil(t.Cooking.Next(t.Today)), t.Freezer}
	out.Pots = replyPots(t)
	times := meals.KitchenTimes(t.Eaters())
	for _, x := range times {
		eats := func(id string) bool {
			return slices.ContainsFunc(x.Who, func(e meals.Eater) bool { return e.ID == id })
		}
		out.Kitchen.Times = append(out.Kitchen.Times, kitchenTime{x.Time, eats(me.ID), partner != nil && eats(partner.ID)})
	}
	for _, monday := range t.Mondays() {
		week := mealWeek{Monday: monday}
		for _, date := range meals.Week(monday) {
			mine, theirs := me.Day(t.Library, date, t.Plan[date]), map[string]meals.Plate{}
			day := plannedDay{date, []plannedMeal{}, lessOn(t, me, date, mine)}
			if partner != nil {
				theirs = partner.Day(t.Library, date, t.Plan[date])
			}
			for _, x := range times {
				id, ok := t.Plan[date][x.ID]
				meal := plannedMeal{TimeID: x.ID, MealID: orNil(id), CookOn: orNil(t.Cooked[date][x.ID]), PartnerOut: partner != nil && partner.IsOut(date, x.ID)}
				if me.IsOut(date, x.ID) {
					kcal, known := me.OutKcal(date, x.Time)
					meal.Out = &outReply{kcal, known}
				}
				if !ok && meal.Out == nil && !meal.PartnerOut {
					continue
				}
				if m, ok := t.Library.Find(id); ok {
					if plate, ok := mine[x.ID]; ok {
						meal.Plate, meal.Misfit = replyPlate(plate), replyMisfit(me.Misfit(m))
						if meal.Misfit != nil && date >= t.Today {
							week.Misfits++
						}
					}
					if plate, ok := theirs[x.ID]; ok {
						meal.Partner = &potReply{sideOf(plate), plate.Amount, plate.Scale}
					}
				} else {
					meal.MealID = nil // a meal that a new release took out
				}
				day.Meals = append(day.Meals, meal)
			}
			week.Days = append(week.Days, day)
		}
		out.Weeks = append(out.Weeks, week)
	}
	for _, m := range t.Library.Meals {
		size := sizeReply{Plates: map[string]*plateReply{}, Misfit: replyMisfit(me.Misfit(m))}
		for _, kind := range m.Suits {
			size.Plates[kind] = replyPlate(me.PlateFor(m, me.TimeOf(kind)))
		}
		if partner != nil {
			ok := partner.Misfit(m).Why == ""
			size.SuitsPartner = &ok
		}
		out.Sizes[m.ID] = size
	}
	logs, err := s.store.MealLogs(r.Context(), u.ID, training.AddDays(t.Today, 1-logDays), training.AddDays(t.Today, 2))
	if err != nil {
		return err
	}
	before, err := s.store.HadBefore(r.Context(), u.ID, training.AddDays(t.Today, -beforeDays), training.AddDays(t.Today, 1-logDays), mostBefore)
	if err != nil {
		return err
	}
	out.Logs, out.Before, out.Own, out.Tastes = replyLogs(logs), replyLogs(before), replyOwn(u, t), replyTastes(t)
	return reply(w, out)
}

/* ---- Settings ---- */

type settingsInput struct {
	Health     *bool           `json:"health_condition"`
	BirthYear  *int            `json:"birth_year"`
	HideKcal   *bool           `json:"hide_kcal"`
	Plans      *[]string       `json:"eating_plans"`
	Avoid      *[]string       `json:"avoid"`
	Times      *[]meals.Time   `json:"meal_times"`
	Hours      *map[string]int `json:"hours"`
	FastHours  *int            `json:"fast_hours"` // 0 stops it
	EatingFrom *int            `json:"eating_from"`
	Later      json.RawMessage `json:"later_start"` // null takes it away
	Out        *[]usualOut     `json:"usual_out"`
}

// put changes a profile, and lists what can't be used.
func (s *server) put(in settingsInput, u store.User, p *store.FoodProfile, kg float64) (wrong []fieldError) {
	check := func(ok bool, field, why string) bool {
		if !ok {
			wrong = append(wrong, fieldError{field, why})
		}
		return ok
	}
	if in.Health != nil {
		p.Health = in.Health
	}
	if in.HideKcal != nil {
		p.HideKcal = *in.HideKcal
	}
	if in.BirthYear != nil && check(s.goodYear(u, *in.BirthYear), "birth_year", "Use the year you were born. The app is for adults.") {
		p.BirthYear = in.BirthYear
	}
	age, known := s.age(u, *p), p.Health != nil && !*p.Health
	adult := known && age >= 18 && age < meals.OldFrom // may use what a clinician should look at first
	low := p.HeightCm != nil && kg > 0 && meals.BMI(kg, float64(*p.HeightCm)) < meals.LowBMI
	if in.Plans != nil {
		plans := unique(*in.Plans)
		good := !slices.ContainsFunc(plans, func(id string) bool { _, ok := meals.FindPlan(id); return !ok || id == meals.Balanced })
		if check(good, "eating_plans", "Use the eating plans in the library. None is Balanced.") && check(!meals.Clash(plans), "eating_plans", "Keto can't be used with another plan.") {
			all := meals.Combine(plans)
			if check((!all.HealthCheck || known) && (!all.Under65 || adult), "eating_plans", "That plan is for adults under 65 who said no to the health question.") {
				p.Plans = plans
			}
		}
	}
	if in.Avoid != nil {
		avoid := unique(*in.Avoid)
		if check(!slices.ContainsFunc(avoid, func(id string) bool { return !meals.CanAvoid(id) }), "avoid", "Use the foods to avoid in the library.") {
			p.Avoid = avoid
		}
	}
	if in.Times != nil {
		if times, why := cleanTimes(*in.Times); check(why == "", "meal_times", why) {
			p.Times = times
		}
	}
	if in.Hours != nil {
		good := len(*in.Hours) <= mostTimes+1
		for id, minute := range *in.Hours {
			good = good && minute >= 0 && minute < 24*60 && (id == workoutAt || slices.ContainsFunc(p.Times, func(t meals.Time) bool { return t.ID == id }))
		}
		if check(good, "hours", "Use your meal times or workout, each with the minutes after midnight.") {
			p.Hours = *in.Hours
		}
	}
	if in.FastHours != nil && *in.FastHours == 0 {
		p.FastHours, p.EatingFrom = nil, nil
	} else if in.FastHours != nil {
		fast, ok := meals.FindFast(*in.FastHours)
		if check(ok, "fast_hours", "Use a fast from the library, or 0 to stop.") && check(adult && !low, "fast_hours", "Fasting is for adults under 65 who said no to the health question and whose weight isn't low.") &&
			check(!fast.Strict || !strictClash(*p), "fast_hours", "A 20 hour fast doesn't go with losing weight, low carb or keto.") {
			p.FastHours = in.FastHours
			if in.EatingFrom == nil {
				p.EatingFrom = &fast.From
			}
		}
	}
	if in.EatingFrom != nil && check(p.FastHours != nil && *in.EatingFrom >= 4*60 && *in.EatingFrom <= 20*60, "eating_from", "Use minutes after midnight from 240 to 1200, with a fast.") {
		p.EatingFrom = in.EatingFrom
	}
	if in.FastHours != nil || in.EatingFrom != nil {
		p.LaterOn, p.LaterFrom = nil, nil
	}
	if in.Later != nil {
		var later *laterStart
		err, today := json.Unmarshal(in.Later, &later), s.today(u)
		if p.LaterOn, p.LaterFrom = nil, nil; later != nil || err != nil {
			// Never longer than the fast they chose. A meal at midnight is the latest one it can count from.
			good := err == nil && p.FastHours != nil && p.EatingFrom != nil && (later.Date == today || later.Date == training.AddDays(today, 1)) && later.From > *p.EatingFrom && later.From < *p.FastHours*60
			if check(good, "later_start", "Use today or tomorrow, and minutes after midnight between your usual start and the end of a full fast.") {
				p.LaterOn, p.LaterFrom = &later.Date, &later.From
			}
		}
	}
	settle(p, known, adult, low)
	return wrong
}

func (s *server) goodYear(u store.User, year int) bool {
	now := s.store.Now().In(u.Location()).Year()
	return year >= now-110 && year <= now-18
}

func strictClash(p store.FoodProfile) bool {
	return p.Goal == meals.Lose && p.Kcal != nil || meals.Combine(p.Plans).Carbs > 0
}

// settle takes away what no longer goes with someone's answers.
func settle(p *store.FoodProfile, known, adult, low bool) {
	if !known && !p.ByHand {
		p.Kcal = nil
	}
	p.Plans = slices.DeleteFunc(p.Plans, func(id string) bool {
		plan, _ := meals.FindPlan(id)
		return plan.HealthCheck && !known || plan.Under65 && !adult
	})
	if p.FastHours != nil {
		if fast, _ := meals.FindFast(*p.FastHours); !adult || low || fast.Strict && strictClash(*p) {
			p.FastHours, p.EatingFrom = nil, nil
		}
	}
	if p.FastHours == nil {
		p.LaterOn, p.LaterFrom = nil, nil
	}
	for id := range p.Hours {
		if id != workoutAt && !slices.ContainsFunc(p.Times, func(t meals.Time) bool { return t.ID == id }) {
			delete(p.Hours, id)
		}
	}
}

func unique(list []string) []string {
	out := []string{}
	for _, x := range list {
		if !slices.Contains(out, x) {
			out = append(out, x)
		}
	}
	return out
}

// cleanTimes puts meal times in the order of the day. The usual ones keep their own name and size.
func cleanTimes(in []meals.Time) (out []meals.Time, why string) {
	if len(in) == 0 || len(in) > mostTimes {
		return nil, "Have 1 to 8 meals a day."
	}
	full := false
	for _, t := range in {
		if i := slices.IndexFunc(meals.UsualTimes(), func(x meals.Time) bool { return x.ID == t.ID }); i >= 0 {
			t = meals.UsualTimes()[i]
		} else {
			t.Name = strings.Join(strings.Fields(t.Name), " ")
			if !ownTime.MatchString(t.ID) || t.Name == "" || utf8.RuneCountInString(t.Name) > 24 || !slices.Contains([]string{meals.Breakfast, meals.Main, meals.Snack}, t.Size) || t.Order < 1 || t.Order > 99 {
				return nil, "Give your own meal an ID that starts with own_, a name of up to 24 letters, a size, and a place in the day from 1 to 99."
			}
		}
		if slices.ContainsFunc(out, func(x meals.Time) bool { return x.ID == t.ID }) {
			return nil, "Name each meal once."
		}
		full = full || t.Size != meals.Snack
		out = append(out, t)
	}
	if !full {
		return nil, "Keep at least one full meal."
	}
	slices.SortStableFunc(out, func(a, b meals.Time) int { return a.Order - b.Order })
	return out, ""
}

func (s *server) setMeals(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in settingsInput
	if err := read(r, &in); err != nil {
		return err
	}
	kg, _, err := s.latestKg(r, u)
	if err != nil {
		return err
	}
	moved := false
	t, err := s.store.ChangeTable(r.Context(), u.ID, s.today(u), func(t *store.Table) (*store.Checked, error) {
		before, known := t.Me.Hours[workoutAt]
		plans, avoid, times := slices.Clone(t.Me.Plans), slices.Clone(t.Me.Avoid), slices.Clone(t.Me.Times)
		if wrong := s.put(in, u, &t.Me, kg); len(wrong) > 0 {
			return nil, invalid(wrong...)
		}
		after, has := t.Me.Hours[workoutAt]
		moved = has && (!known || after != before)
		s.watchCarbs(t)
		if in.Out != nil {
			list, why := readUsualOut(*in.Out, t.Me.Times)
			if why != "" {
				return nil, invalid(fieldError{"usual_out", why})
			}
			t.SetUsualOut(list)
		}
		if !slices.Equal(plans, t.Me.Plans) || !slices.Equal(avoid, t.Me.Avoid) {
			for _, monday := range t.Mondays() {
				t.Replan(monday, meals.KeepFitting)
			}
		} else {
			t.NewTimes(times)
		}
		return nil, nil
	})
	if err != nil {
		return err
	}
	if moved { // the reminder of the workout goes with it
		if err := s.store.MoveReminder(r.Context(), u, t.Me.Hours[workoutAt]); err != nil {
			return err
		}
	}
	return s.replyMeals(w, r, u, t)
}

// watchCarbs remembers when low carb or keto started, because the first weight someone loses on it is mostly water.
func (s *server) watchCarbs(t *store.Table) {
	switch limited := meals.Combine(t.Me.Plans).Carbs > 0; {
	case !limited:
		t.Me.CarbsSince = nil
	case t.Me.CarbsSince == nil:
		t.Me.CarbsSince = &t.Today
	}
}

// checkMeals says what new settings would do. It saves nothing.
func (s *server) checkMeals(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in settingsInput
	if err := read(r, &in); err != nil {
		return err
	}
	kg, _, err := s.latestKg(r, u)
	if err != nil {
		return err
	}
	t, err := s.store.Table(r.Context(), u.ID, s.today(u))
	if err != nil {
		return err
	}
	if wrong := s.put(in, u, &t.Me, kg); len(wrong) > 0 {
		return invalid(wrong...)
	}
	type fits struct {
		All       int `json:"all"`
		Breakfast int `json:"breakfast"`
		Main      int `json:"main"`
		Snack     int `json:"snack"`
	}
	all, by := t.Me.Eater().Fits(t.Library)
	out := struct {
		Fits    fits            `json:"fits"`
		Changes int             `json:"changes"` // planned meals that would change
		Day     *nutritionReply `json:"day"`
	}{Fits: fits{all, by[meals.Breakfast], by[meals.Main], by[meals.Snack]}}
	for _, monday := range t.Mondays() {
		for day, planned := range meals.Plan(t.Order(monday, meals.KeepFitting)) {
			for time, id := range planned {
				if was, ok := t.Plan[day][time]; ok && was != id {
					out.Changes++
				}
			}
		}
	}
	if p := t.Me; p.Kcal != nil && !value(p.Health) && kg > 0 && p.HeightCm != nil {
		day := replyNutrition(meals.Grams(p.Plans, *p.Kcal, kg, float64(*p.HeightCm), value(p.Activity)))
		out.Day = &day
	}
	return reply(w, out)
}

/* ---- Calories ---- */

type caloriesInput struct {
	Kcal      *int     `json:"kcal"` // by hand, and then nothing else is needed
	Sex       *string  `json:"sex"`
	BirthYear *int     `json:"birth_year"`
	HeightCm  *int     `json:"height_cm"`
	WeightKg  *float64 `json:"weight_kg"`
	Activity  *string  `json:"activity"`
	Goal      *string  `json:"weight_goal"`
}

func (s *server) checkBody(in caloriesInput, u store.User) (b meals.Body, err error) {
	var wrong []fieldError
	check := func(ok bool, field, why string) {
		if !ok {
			wrong = append(wrong, fieldError{field, why})
		}
	}
	_, active := meals.Activities[value(in.Activity)]
	check(in.Kcal == nil, "kcal", "Leave this out to have it worked out.")
	check(slices.Contains([]string{"female", "male"}, value(in.Sex)), "sex", "Use female or male. The formula needs one of them.")
	check(s.goodYear(u, value(in.BirthYear)), "birth_year", "Use the year you were born. The app is for adults.")
	check(value(in.HeightCm) >= 120 && value(in.HeightCm) <= 220, "height_cm", "Use a height from 120 to 220 cm.")
	check(value(in.WeightKg) >= 35 && value(in.WeightKg) <= 250, "weight_kg", "Use a weight from 35 to 250 kg.")
	check(active, "activity", "Use low, light, medium or high.")
	check(slices.Contains([]string{meals.Lose, meals.Hold, meals.Gain}, value(in.Goal)), "weight_goal", "Use lose, hold or gain.")
	if len(wrong) > 0 {
		return b, invalid(wrong...)
	}
	return meals.Body{Male: *in.Sex == "male", Age: s.store.Now().In(u.Location()).Year() - *in.BirthYear, HeightCm: float64(*in.HeightCm), WeightKg: *in.WeightKg, Activity: *in.Activity, Goal: *in.Goal}, nil
}

// checkCalories works out a target without saving anything.
func (s *server) checkCalories(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in caloriesInput
	if err := read(r, &in); err != nil {
		return err
	}
	b, err := s.checkBody(in, u)
	if err != nil {
		return err
	}
	t, err := s.store.Table(r.Context(), u.ID, s.today(u))
	if err != nil {
		return err
	}
	type answer struct {
		Need  int            `json:"need_kcal"`
		Kcal  int            `json:"kcal"`
		Floor int            `json:"floor_kcal"`
		Rate  float64        `json:"weekly_kg"`
		Day   nutritionReply `json:"day"`
	}
	out := struct {
		Answer *answer `json:"answer"`
		Why    *string `json:"why"`
	}{}
	if got, why := meals.WorkOut(b); why != "" {
		out.Why = &why
	} else {
		out.Answer = &answer{got.Need, got.Kcal, got.Floor, got.Rate, replyNutrition(meals.Grams(t.Me.Plans, got.Kcal, b.WeightKg, b.HeightCm, b.Activity))}
	}
	return reply(w, out)
}

func (s *server) setCalories(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in caloriesInput
	if err := read(r, &in); err != nil {
		return err
	}
	var b meals.Body
	if in.Kcal == nil {
		var err error
		if b, err = s.checkBody(in, u); err != nil {
			return err
		}
	} else if in.Sex != nil || in.BirthYear != nil || in.HeightCm != nil || in.WeightKg != nil || in.Activity != nil || in.Goal != nil {
		return invalid(fieldError{"kcal", "Send only kcal, or everything else to have it worked out."})
	}
	kg, _, err := s.latestKg(r, u)
	if err != nil {
		return err
	}
	t, err := s.store.ChangeTable(r.Context(), u.ID, s.today(u), func(t *store.Table) (*store.Checked, error) {
		p := &t.Me
		done := &store.Checked{Source: "by_hand", From: p.Kcal}
		if in.Kcal != nil {
			if floor := meals.Floor(p.Male(), 0); *in.Kcal < floor || *in.Kcal > meals.MostKcal {
				return nil, invalid(fieldError{"kcal", "Use a target from 1,200 to 4,500 kcal, and at least 1,500 for men."})
			}
			done.To, p.ByHand = *in.Kcal, true
		} else {
			if p.Health == nil {
				return nil, needsHealth
			} else if *p.Health {
				return nil, forClinician
			}
			got, why := meals.WorkOut(b)
			if why != "" {
				return nil, invalid(fieldError{"weight_goal", "Losing weight isn't something the app can help with at your weight or age. Choose hold, or see a clinician."})
			}
			done.Source, done.To, kg = "calculator", got.Kcal, b.WeightKg
			p.Sex, p.BirthYear, p.HeightCm, p.Activity, p.Goal, p.ByHand = in.Sex, in.BirthYear, in.HeightCm, in.Activity, *in.Goal, false
		}
		p.Kcal = &done.To
		s.put(settingsInput{}, u, p, kg) // a new age, goal or weight may rule something out
		s.watchCarbs(t)
		return done, nil
	})
	if err != nil {
		return err
	}
	if in.WeightKg != nil {
		if err := s.store.SetWeight(r.Context(), u.ID, t.Today, math.Round(*in.WeightKg*10)/10); err != nil {
			return err
		}
	}
	return s.replyMeals(w, r, u, t)
}

func (s *server) dropCalories(w http.ResponseWriter, r *http.Request, u store.User) error {
	t, err := s.store.ChangeTable(r.Context(), u.ID, s.today(u), func(t *store.Table) (*store.Checked, error) {
		t.Me.Kcal, t.Me.ByHand = nil, false
		return nil, nil
	})
	if err != nil {
		return err
	}
	return s.replyMeals(w, r, u, t)
}

func (s *server) checkIn(r *http.Request, u store.User, p store.FoodProfile, kg float64, weights []training.DayWeight) (meals.CheckIn, error) {
	if value(p.Health) {
		return meals.CheckIn{State: meals.CheckCare}, nil
	}
	last, err := s.store.LastChecked(r.Context(), u.ID)
	if err != nil {
		return meals.CheckIn{}, err
	}
	x := meals.Watched{Today: s.today(u), Goal: p.Goal, Kcal: value(p.Kcal), Floor: meals.Floor(p.Male(), 0), Age: s.age(u, p), HeightCm: float64(value(p.HeightCm)), CarbsSince: value(p.CarbsSince), Last: last, Weights: weights}
	if p.Sex != nil && p.HeightCm != nil && p.Activity != nil && x.Age > 0 && kg > 0 {
		x.Need = meals.Body{Male: p.Male(), Age: x.Age, HeightCm: x.HeightCm, WeightKg: kg, Activity: *p.Activity}.Need()
	}
	return meals.WeeklyCheckIn(x), nil
}

// answerCheckIn keeps the target or takes the suggestion.
func (s *server) answerCheckIn(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Kcal *int `json:"kcal"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	kg, weights, err := s.latestKg(r, u)
	if err != nil {
		return err
	}
	now, err := s.store.Table(r.Context(), u.ID, s.today(u))
	if err != nil {
		return err
	}
	check, err := s.checkIn(r, u, now.Me, kg, weights)
	if err != nil {
		return err
	}
	t, err := s.store.ChangeTable(r.Context(), u.ID, s.today(u), func(t *store.Table) (*store.Checked, error) {
		if check.State != meals.CheckReady || in.Kcal == nil || *in.Kcal != check.From && *in.Kcal != check.To || value(t.Me.Kcal) != check.From {
			return nil, problem{Status: http.StatusConflict, Code: "check_in_changed", Title: "This check-in has changed. Look at it again."}
		}
		t.Me.Kcal = in.Kcal
		return &store.Checked{Source: "check_in", From: &check.From, To: *in.Kcal, Weekly: &check.Rate}, nil
	})
	if err != nil {
		return err
	}
	return s.replyMeals(w, r, u, t)
}

/* ---- The plan ---- */

func (s *server) planWeek(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Monday string `json:"monday"`
		How    string `json:"how"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	t, err := s.store.ChangeTable(r.Context(), u.ID, s.today(u), func(t *store.Table) (*store.Checked, error) {
		weeks := t.Mondays()
		at := slices.Index(weeks, in.Monday)
		if at < 0 {
			return nil, invalid(fieldError{"monday", "Use the Monday of a week that has a plan."})
		}
		switch in.How {
		case "again":
			t.Turns[in.Monday]++
			t.Replan(in.Monday, meals.KeepNone)
		case "fix":
			t.Replan(in.Monday, meals.KeepFitting)
		case "copy":
			if at == 0 {
				return nil, invalid(fieldError{"monday", "This week can't be a copy of the one before."})
			}
			for i, day := range meals.Week(in.Monday) {
				if t.Plan[day] == nil {
					t.Plan[day] = map[string]string{}
				}
				for time, id := range t.Plan[meals.Week(weeks[at-1])[i]] {
					t.Plan[day][time] = id
				}
				for _, x := range meals.KitchenTimes(t.Eaters()) { // what was left out since then doesn't come again
					if meals.Unwanted(t.Plan[day][x.ID], x.Who) {
						delete(t.Plan[day], x.ID)
					}
				}
			}
		default:
			return nil, invalid(fieldError{"how", "Use again, fix or copy."})
		}
		return nil, nil
	})
	if err != nil {
		return err
	}
	return s.replyMeals(w, r, u, t)
}

// pickMeal puts a meal in the plan. Without one the app picks something else that fits.
func (s *server) pickMeal(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		MealID   *string `json:"meal_id"`
		WholePot bool    `json:"whole_pot"` // also everywhere else this pot feeds
	}
	if err := read(r, &in); err != nil {
		return err
	}
	day, time := r.PathValue("date"), r.PathValue("time_id")
	t, err := s.store.ChangeTable(r.Context(), u.ID, s.today(u), func(t *store.Table) (*store.Checked, error) {
		if _, ok := t.Plan[day][time]; !ok || day < t.Today || day > t.LastDay() {
			return nil, notFound("There is no such meal to change. Choose one from today to the end of your plan.")
		}
		if in.MealID != nil {
			if _, ok := t.Library.Find(*in.MealID); !ok {
				return nil, invalid(fieldError{"meal_id", "Use a meal from the library or your own."})
			}
		}
		uses, lasts := [][2]string{{day, time}}, 0
		if _, all := t.Pot(day, time); in.WholePot { // what is still to come of it is a new pot, from its first day
			uses = all
			lasts = training.DaysBetween(uses[0][0], uses[len(uses)-1][0])
		}
		put := func(id string) {
			for _, x := range uses {
				t.Plan[x[0]][x[1]] = id
			}
		}
		if in.MealID != nil {
			put(*in.MealID)
			return nil, nil
		}
		id := meals.Pick(t.Order(training.Monday(day), meals.KeepAll), t.Plan, uses, lasts, rand.IntN(1000))
		if id == "" {
			return nil, problem{Status: http.StatusConflict, Code: "nothing_else", Title: "Nothing else in the app fits this meal."}
		}
		put(id)
		return nil, nil
	})
	if err != nil {
		return err
	}
	return s.replyMeals(w, r, u, t)
}

// tasteReply is who wants a meal more often or never. The partner's is there in a shared kitchen, because it changes both plans.
type tasteReply struct {
	Me      *string `json:"me"`
	Partner *string `json:"partner"`
}

func replyTastes(t *store.Table) map[string]tasteReply {
	out := map[string]tasteReply{}
	put := func(p store.FoodProfile, set func(*tasteReply, *string)) {
		for id, taste := range p.Tastes {
			if _, ok := t.Library.Find(id); ok {
				x := out[id]
				set(&x, &taste)
				out[id] = x
			}
		}
	}
	put(t.Me, func(x *tasteReply, taste *string) { x.Me = taste })
	if t.Partner != nil {
		put(*t.Partner, func(x *tasteReply, taste *string) { x.Partner = taste })
	}
	return out
}

// setTaste says how often someone wants a meal planned.
func (s *server) setTaste(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Plan   string `json:"plan"`
		Change bool   `json:"change_planned"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	id, taste := r.PathValue("meal_id"), in.Plan
	if taste == "usual" {
		taste = ""
	} else if taste != meals.More && taste != meals.Never {
		return invalid(fieldError{"plan", "Use more, usual or never."})
	}
	t, err := s.store.SetTaste(r.Context(), u.ID, s.today(u), id, taste, in.Change, func(t *store.Table) error {
		if _, ok := t.Library.Find(id); !ok {
			return notFound("There is no such meal.")
		}
		if taste != meals.Never {
			return nil
		}
		order := t.Order(training.Monday(t.Today), meals.KeepAll)
		for _, x := range t.Me.Times {
			if n := order.Left(x.ID, id); n >= 0 && n < fewest {
				return problem{Status: http.StatusConflict, Code: "too_few_meals", Title: "Too few meals would be left for " + strings.ToLower(x.Name) + ". Add another one of your own first, or use one you left out again."}
			}
		}
		return nil
	})
	if err != nil {
		return err
	}
	return s.replyMeals(w, r, u, t)
}

// setCooking says how often lunch and dinner get cooked, and from which day.
func (s *server) setCooking(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Every int     `json:"every"`
		From  *string `json:"from"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	today := s.today(u)
	if !slices.Contains([]int{1, 2, 3, meals.Weekly}, in.Every) {
		return invalid(fieldError{"every", "Use 1, 2, 3 or 7 days."})
	}
	c := meals.Cooking{Every: in.Every, From: value(in.From)}
	if c.Every == 1 {
		c.From = ""
	} else if c.From = cmp.Or(c.From, today); !slices.Contains(meals.Week(today), c.From) || c.From > training.AddDays(today, c.Every-1) {
		return invalid(fieldError{"from", "Use a day from today to the last one before you would cook again."})
	}
	t, err := s.store.ChangeTable(r.Context(), u.ID, today, func(t *store.Table) (*store.Checked, error) {
		if c.Every == meals.Weekly && !t.Freezer {
			return nil, problem{Status: http.StatusConflict, Code: "no_freezer", Title: "Cooking for a whole week needs a freezer. Say you have one first."}
		}
		if c != t.Cooking {
			t.SetCooking(c)
		}
		return nil, nil
	})
	if err != nil {
		return err
	}
	return s.replyMeals(w, r, u, t)
}

/* ---- Two people in one kitchen ---- */

// kitchen runs one change to who shares a kitchen, and answers with the meals after it.
func (s *server) kitchen(w http.ResponseWriter, r *http.Request, u store.User, change func() error) error {
	switch err := change(); {
	case err == nil:
	case errors.Is(err, store.ErrNotFound):
		return notFound("There is no partner, or they didn't ask.")
	case errors.Is(err, store.ErrTaken):
		return problem{Status: http.StatusConflict, Code: "already_shared", Title: "You share a kitchen already."}
	default:
		return err
	}
	return s.getMeals(w, r, u)
}

func (s *server) askKitchen(w http.ResponseWriter, r *http.Request, u store.User) error {
	return s.kitchen(w, r, u, func() error { return s.store.AskKitchen(r.Context(), u.ID, true) })
}

func (s *server) unaskKitchen(w http.ResponseWriter, r *http.Request, u store.User) error {
	return s.kitchen(w, r, u, func() error { return s.store.AskKitchen(r.Context(), u.ID, false) })
}

func (s *server) joinKitchen(w http.ResponseWriter, r *http.Request, u store.User) error {
	return s.kitchen(w, r, u, func() error { return s.store.JoinKitchen(r.Context(), u.ID) })
}

func (s *server) leaveKitchen(w http.ResponseWriter, r *http.Request, u store.User) error {
	return s.kitchen(w, r, u, func() error { return s.store.LeaveKitchen(r.Context(), u.ID) })
}

// partnerMeals is what a partner plans to eat: only the names. Never portions, targets or what they really had.
func (s *server) partnerMeals(w http.ResponseWriter, r *http.Request, u store.User) error {
	p, err := s.sees(r, u)
	if err != nil {
		return err
	}
	if !p.Theirs.Meals {
		return notShared
	}
	type meal struct {
		Time   string  `json:"time_name"`
		MealID *string `json:"meal_id"` // nil: they eat out
		Name   string  `json:"name"`
	}
	type day struct {
		Date  string `json:"date"`
		Meals []meal `json:"meals"`
	}
	out := struct {
		Today string `json:"today"`
		Days  []day  `json:"days"`
	}{s.today(p.User), []day{}}
	if ok, err := s.store.HasMeals(r.Context(), p.User.ID); err != nil {
		return err
	} else if !ok {
		return reply(w, out)
	}
	t, err := s.store.Table(r.Context(), p.User.ID, out.Today)
	if err != nil {
		return err
	}
	me := t.Me.Eater()
	for _, monday := range t.Mondays() {
		for _, date := range meals.Week(monday) {
			d := day{date, []meal{}}
			for _, x := range t.Me.Times {
				if me.IsOut(date, x.ID) {
					d.Meals = append(d.Meals, meal{x.Name, nil, "Eating out"})
				} else if m, ok := t.Library.Find(t.Plan[date][x.ID]); ok {
					d.Meals = append(d.Meals, meal{x.Name, &m.ID, m.ShortName})
				}
			}
			out.Days = append(out.Days, d)
		}
	}
	return reply(w, out)
}
