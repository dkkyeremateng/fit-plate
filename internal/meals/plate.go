package meals

import (
	"cmp"
	"maps"
	"math"
	"slices"

	"fitplate/internal/training"
)

// EatingPlan is a way of eating. Zero means there is no such limit.
type EatingPlan struct {
	ID          string  `json:"id"`
	Name        string  `json:"name"`
	About       string  `json:"about"`
	ProteinPer  float64 `json:"protein_g_per_kg"` // 0 means it goes by how active someone is
	MealProtein float64 `json:"meal_protein_g"`   // the least in a main meal, before the starch
	Carbs       float64 `json:"carbs_g"`          // the most in a day
	MealCarbs   float64 `json:"meal_carbs_g"`     // the most in a main meal
	Side        string  `json:"-"`                // takes the place of the starch
	Vegetarian  bool    `json:"vegetarian"`
	HealthCheck bool    `json:"health_check"` // only for people who said no to the health question
	Under65     bool    `json:"under_65"`     // and only from 18 to 64
}

// Balanced is what everyone starts with.
const Balanced = "balanced"

var eatingPlans = []EatingPlan{
	{ID: Balanced, Name: "Balanced", About: "Any meal, with starch sized to your calories."},
	{ID: "protein", Name: "High protein", About: "Meals with at least 25 g of protein before the starch, for people who do strength training.", ProteinPer: 1.8, MealProtein: 25, HealthCheck: true},
	{ID: "lowcarb", Name: "Low carb", About: "Up to 100 g of carbs a day. Small starch portions, more veg.", Carbs: 100, MealCarbs: 45, HealthCheck: true, Under65: true},
	{ID: "keto", Name: "Keto", About: "Up to 30 g of carbs a day. No banku, rice, yam or plantain. Avocado takes their place.", Carbs: 30, MealCarbs: 18, Side: "avocado", HealthCheck: true, Under65: true},
	{ID: "vegetarian", Name: "Vegetarian", About: "No meat or fish. Eggs, beans, wagashi and groundnuts instead.", Vegetarian: true},
}

// EatingPlans lists the ways of eating.
func EatingPlans() []EatingPlan { return eatingPlans }

// FindPlan finds a way of eating.
func FindPlan(id string) (EatingPlan, bool) {
	i := slices.IndexFunc(eatingPlans, func(p EatingPlan) bool { return p.ID == id })
	if i < 0 {
		return EatingPlan{}, false
	}
	return eatingPlans[i], true
}

// Combine puts plans together. The strictest limit of each kind counts. No plans is Balanced.
func Combine(ids []string) EatingPlan {
	least := func(a, b float64) float64 {
		if a == 0 || b == 0 {
			return a + b
		}
		return min(a, b)
	}
	out := eatingPlans[0]
	for _, id := range ids {
		p, ok := FindPlan(id)
		if !ok {
			continue
		}
		out.ProteinPer, out.MealProtein = max(out.ProteinPer, p.ProteinPer), max(out.MealProtein, p.MealProtein)
		out.Carbs, out.MealCarbs = least(out.Carbs, p.Carbs), least(out.MealCarbs, p.MealCarbs)
		out.Side = cmp.Or(out.Side, p.Side)
		out.Vegetarian, out.HealthCheck = out.Vegetarian || p.Vegetarian, out.HealthCheck || p.HealthCheck
		out.Under65 = out.Under65 || p.Under65
	}
	return out
}

// Clash says if plans can't be used together. Keto stays on its own: too few meals are keto and something else as well,
// and those come to more carbs in a day than keto allows.
func Clash(ids []string) bool { return slices.Contains(ids, "keto") && len(ids) > 1 }

// The sizes a meal time can have.
const (
	Breakfast = "breakfast"
	Main      = "main"
	Snack     = "snack"
)

// A meal's share of the day is its part divided by all parts, up to the most it can be.
var sizes = map[string]struct{ part, most float64 }{Breakfast: {25, 0.35}, Main: {32, 0.5}, Snack: {10, 0.15}}

// Time is one of the meals in someone's day.
type Time struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Size  string `json:"size"`
	Order int    `json:"order"` // where it comes in the day
}

var usualTimes = []Time{
	{"breakfast", "Breakfast", Breakfast, 10},
	{"snack_am", "Morning snack", Snack, 20},
	{"lunch", "Lunch", Main, 30},
	{"snack_pm", "Afternoon snack", Snack, 40},
	{"dinner", "Dinner", Main, 50},
	{"snack_eve", "Evening snack", Snack, 60},
}

// UsualTimes lists the meal times everyone can tick.
func UsualTimes() []Time { return usualTimes }

// FirstTimes is what someone has until they choose.
func FirstTimes() []Time { return []Time{usualTimes[0], usualTimes[2], usualTimes[4]} }

// StandardKcal sizes a standard portion for someone without a target. It is never shown as theirs.
const StandardKcal = 2000

// Eater is someone to plan and size meals for.
type Eater struct {
	ID    string
	Kcal  int // their target. 0 is none, and then portions are standard
	Plans []string
	Avoid []string
	Times []Time
	Taste map[string]string // meals they want More of or Never, by ID
	Away  Away              // when they eat out
}

func (e Eater) kcal() float64 { return float64(cmp.Or(e.Kcal, StandardKcal)) }

func (e Eater) has(time string) bool {
	return slices.ContainsFunc(e.Times, func(t Time) bool { return t.ID == time })
}

// share is the part of someone's day that belongs to a meal time.
func (e Eater) share(t Time) float64 {
	var sum float64
	for _, x := range e.Times {
		sum += sizes[x.Size].part
	}
	if !e.has(t.ID) {
		sum += sizes[t.Size].part
	}
	return min(sizes[t.Size].most, sizes[t.Size].part/sum)
}

// TimeOf is a meal time of a size, to size a meal that isn't on a plan: one of their own, or the usual one.
func (e Eater) TimeOf(size string) Time {
	for _, list := range [][]Time{e.Times, usualTimes} {
		if i := slices.IndexFunc(list, func(t Time) bool { return t.Size == size }); i >= 0 {
			return list[i]
		}
	}
	return usualTimes[2]
}

// sideFor is the side someone has with a meal. Nil means it is eaten as it is.
func (p EatingPlan) sideFor(m Meal) *Side {
	id := m.Side
	if id == "" {
		return nil
	}
	if p.Side != "" && !m.StarchFirst {
		id = p.Side
	}
	s := BuiltIn().side[id] // nobody adds sides
	return &s
}

// Plate is what one person gets: quarters of the side, or halves of the whole portion when there is no side.
type Plate struct {
	MealID                    string
	Side                      string  // empty: eaten as it is
	Amount                    float64 // units of the side, or portions of the whole
	Scale                     float64 // how much of the recipe's serving
	Kcal, Protein, Fat, Carbs int
	step                      float64
	stepKcal, stepCarbs       float64
}

func plateOf(m Meal, p EatingPlan, amount float64) Plate {
	side, base := p.sideFor(m), m.Base()
	out := Plate{MealID: m.ID, Amount: amount, Scale: amount, step: 0.5}
	if m.Ready {
		out.step = 1
	}
	one, all := base, base.by(amount)
	if side != nil {
		out.Side, out.Scale, out.step = side.ID, 1, 0.25
		one, all = side.Per.times(1), base.plus(side.Per.times(amount))
	}
	whole := func(x float64) int { return int(math.Round(x)) }
	out.Kcal, out.Protein, out.Fat, out.Carbs = whole(all.Kcal/10)*10, whole(all.Protein), whole(all.Fat), whole(all.Carbs)
	out.stepKcal, out.stepCarbs = one.Kcal*out.step, one.Carbs*out.step
	return out
}

func leastOf(m Meal) float64 {
	if m.Ready {
		return 1
	}
	if m.Side == "" {
		return 0.5
	}
	return 0.25
}

// carbLimit is the most carbs one meal may have on a plan that limits them.
func (p EatingPlan) carbLimit(m Meal) float64 {
	switch m.Suits[0] {
	case Main:
		return p.MealCarbs
	case Breakfast:
		return math.Round(p.Carbs * 0.35)
	}
	return math.Round(p.Carbs * 0.2)
}

// leastCarbs is what the smallest portion the app gives has.
func (p EatingPlan) leastCarbs(m Meal) float64 { return float64(plateOf(m, p, leastOf(m)).Carbs) }

// PlateFor sizes a meal to fill a meal time's share of someone's day, to the nearest step.
func (e Eater) PlateFor(m Meal, t Time) Plate { return e.plateFor(m, t, Combine(e.Plans)) }

func (e Eater) plateFor(m Meal, t Time, p EatingPlan) Plate {
	if m.Ready { // nobody has one and a half bottles to fill their plate
		return plateOf(m, p, 1)
	}
	side, base := p.sideFor(m), m.Base()
	one, fixed, step, most := base, Nutrition{}, 0.5, 2.0
	if side != nil {
		one, fixed, step, most = side.Per.times(1), base, 0.25, side.Most
	}
	room := e.kcal()*e.share(t) - fixed.Kcal
	if len(m.Unknown) > 0 {
		room = e.kcal() * e.share(t) / 2 // the rest of the plate fills the other half, as far as anyone knows
	}
	amount := min(most, math.Round(room/one.Kcal/step)*step)
	if side == nil && (one.Kcal <= 0 || len(m.Unknown) > 0) {
		amount = 1 // nothing to go by
	}
	if p.Carbs > 0 && one.Carbs > 0 {
		amount = min(amount, math.Floor((p.carbLimit(m)-fixed.Carbs)/one.Carbs/step)*step)
	}
	return plateOf(m, p, max(step, amount))
}

// Day sizes everything someone has at home on a day: meal time to meal. Portions shrink when the day would go over their
// calories or a carb limit. A meal out keeps its share of both, and what it has more than that comes off the other meals of
// its week, a bit from each day.
func (e Eater) Day(l *Library, date string, planned map[string]string) map[string]Plate {
	p := Combine(e.Plans)
	type item struct {
		time  string
		meal  Meal
		plate Plate
	}
	var list []*item
	for _, t := range e.Times {
		if m, ok := l.Find(planned[t.ID]); ok && !e.IsOut(date, t.ID) {
			list = append(list, &item{t.ID, m, e.plateFor(m, t, p)})
		}
	}
	smaller := func(x *item) { x.plate = plateOf(x.meal, p, x.plate.Amount-x.plate.step) }
	biggest := func(can func(Plate) bool, size func(Plate) float64) *item {
		var best *item
		for _, x := range list {
			if x.plate.Amount > x.plate.step && can(x.plate) && (best == nil || size(x.plate) > size(best.plate)) {
				best = x
			}
		}
		return best
	}
	// trim makes the biggest smaller while that brings the day nearer to its calories. It leaves the least it is given.
	trim := func(room, near, least float64, can func(Plate) bool) {
		for {
			var sum float64
			for _, x := range list {
				sum += float64(x.plate.Kcal)
			}
			over := sum - room
			if over < near {
				return
			}
			big := biggest(func(q Plate) bool { return can(q) && q.stepKcal > 0 && over > q.stepKcal/2 && sum-q.stepKcal >= least }, func(q Plate) float64 { return float64(q.Kcal) })
			if big == nil {
				return
			}
			smaller(big)
		}
	}
	all, home := func(Plate) bool { return true }, 1-e.outShare(date)
	trim(e.kcal()*home, 50, 0, all) // many small meals round up
	if less := e.less(date); less > 0 {
		room, least := e.kcal()*home-less, float64(e.Away.Least)*home
		trim(room, 1, least, func(q Plate) bool { return q.Side != "" }) // the side first, because most of the protein isn't in there
		trim(room, 1, least, all)
	}
	for p.Carbs > 0 {
		var carbs float64
		for _, x := range list {
			carbs += float64(x.plate.Carbs)
		}
		if carbs <= p.Carbs*home {
			break
		}
		big := biggest(func(q Plate) bool { return q.stepCarbs > 0.2 }, func(q Plate) float64 { return q.stepCarbs * q.Amount })
		if big == nil {
			break
		}
		smaller(big)
	}
	plates := map[string]Plate{}
	for _, x := range list {
		plates[x.time] = x.plate
	}
	return plates
}

// Needs is what cooking on one day takes from the market for everyone who eats: food to amount, before any rounding. A pot
// for more days is counted on the day it is cooked, and what is made fresh beside it on the day it is eaten.
func Needs(l *Library, eaters []Eater, plan, cooked Days, on string) map[string]float64 {
	need := map[string]float64{}
	for n := range Weekly {
		day := training.AddDays(on, n)
		if n > 0 && !slices.Contains(slices.Collect(maps.Values(cooked[day])), on) {
			continue
		}
		for _, e := range eaters {
			plates := e.Day(l, day, plan[day])
			for _, t := range e.Times {
				plate, ok := plates[t.ID]
				if !ok {
					continue
				}
				m, side := l.meal[plate.MealID], l.side[plate.Side]
				inPot := cmp.Or(cooked[day][t.ID], day) == on
				if inPot {
					for _, i := range m.Ingredients { // recipes are for two servings
						need[i.Food] += i.Amount / 2 * plate.Scale
					}
				}
				if ahead := m.SideAhead && m.Side == plate.Side; ahead && inPot || !ahead && n == 0 {
					for _, i := range side.Takes {
						need[i.Food] += i.Amount * plate.Amount
					}
				}
			}
		}
	}
	return need
}

// BasicsOn is what the meals of one day use from a packet that lasts for weeks, with the meals that use it. Recipes name it
// in their steps, like vinegar to wash a salad, or have it by the spoon, like honey.
func BasicsOn(l *Library, eaters []Eater, plan Days, date string) map[string][]string {
	uses := map[string][]string{}
	for _, e := range eaters {
		plates := e.Day(l, date, plan[date])
		for _, t := range e.Times {
			plate, ok := plates[t.ID]
			if !ok {
				continue
			}
			m := l.meal[plate.MealID]
			add := func(food string) {
				if !slices.Contains(uses[food], m.ID) {
					uses[food] = append(uses[food], m.ID)
				}
			}
			for _, b := range slices.Concat(m.Basics, l.side[plate.Side].Basics) {
				add(b.Food)
			}
			for _, i := range m.Ingredients {
				if l.food[i.Food].Spoon != nil {
					add(i.Food)
				}
			}
		}
	}
	return uses
}

// Reasons a meal doesn't suit someone.
const (
	HasAvoided   = "avoided" // has a food they avoid
	HasMeat      = "meat"    // meat or fish, for a vegetarian
	NeedsStarch  = "starch"  // built around a starch they don't eat
	TooLittle    = "protein"
	TooManyCarbs = "carbs"
	NotKnown     = "unknown" // some food values aren't known, so nobody can say
)

// Misfit is why a meal doesn't suit someone. The zero value means it does.
type Misfit struct {
	Why   string   `json:"why"`
	Foods []string `json:"foods,omitempty"` // what they avoid that it has
	Grams int      `json:"grams,omitempty"` // the protein it has, or the most carbs it may have
}

const breakfastProtein = 15 // on the high protein plan

func (e Eater) avoided(m Meal, p EatingPlan) []string {
	var found []string
	side := p.sideFor(m)
	for _, a := range BuiltIn().Avoid {
		beside := side != nil && slices.ContainsFunc(side.Takes, func(i Amount) bool { return slices.Contains(a.Foods, i.Food) })
		if slices.Contains(e.Avoid, a.ID) && (beside || slices.Contains(m.avoid, a.ID)) {
			found = append(found, a.ID)
		}
	}
	return found
}

// Misfit says why a meal doesn't suit someone, if so.
func (e Eater) Misfit(m Meal) Misfit { return e.misfit(m, Combine(e.Plans)) }

func (e Eater) misfit(m Meal, p EatingPlan) Misfit {
	if found := e.avoided(m, p); len(found) > 0 {
		return Misfit{Why: HasAvoided, Foods: found}
	}
	if p.Vegetarian && !m.Vegetarian {
		return Misfit{Why: HasMeat}
	}
	if p.Side != "" && m.StarchFirst {
		return Misfit{Why: NeedsStarch}
	}
	if (p.MealProtein > 0 || p.Carbs > 0) && len(m.Unknown) > 0 {
		return Misfit{Why: NotKnown}
	}
	if p.MealProtein > 0 {
		enough := map[string]float64{Main: p.MealProtein, Breakfast: breakfastProtein}[m.Suits[0]]
		if has := math.Round(m.Base().Protein); has < enough {
			return Misfit{Why: TooLittle, Grams: int(has)}
		}
	}
	if p.Carbs > 0 && p.leastCarbs(m) > p.carbLimit(m) {
		return Misfit{Why: TooManyCarbs, Grams: int(p.carbLimit(m))}
	}
	return Misfit{}
}

// Fit is a way of eating that a meal suits, and how.
type Fit struct {
	ID   string `json:"id"`
	With string `json:"with,omitempty"` // Small or InPlace, when it only suits that way
}

// How a meal suits a plan that limits carbs.
const (
	Small   = "small"   // in a smaller portion than someone without a plan gets
	InPlace = "avocado" // with the side of the plan instead of its starch
)

// snackProtein is the least a snack has to be called high in protein. Main meals and breakfasts have the limits of the plan.
const snackProtein = 10

// PlansFor lists the ways of eating a meal suits, worked out from what is in it and the portions the app gives. Every meal is
// Balanced. Without all its food values nobody can say if it suits a plan that counts protein or carbs.
func PlansFor(m Meal) []Fit {
	out, usual := []Fit{}, Eater{Times: FirstTimes()}
	for _, p := range eatingPlans {
		if usual.misfit(m, p).Why != "" || p.MealProtein > 0 && m.Suits[0] == Snack && math.Round(m.Base().Protein) < snackProtein {
			continue
		}
		fit := Fit{ID: p.ID}
		switch {
		case p.Carbs == 0:
		case p.Side != "" && m.Side != "" && m.Side != p.Side:
			fit.With = InPlace
		case float64(usual.PlateFor(m, usual.TimeOf(m.Suits[0])).Carbs) > p.carbLimit(m):
			fit.With = Small
		}
		out = append(out, fit)
	}
	return out
}
