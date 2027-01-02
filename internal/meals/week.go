package meals

import (
	"cmp"
	"hash/fnv"
	"maps"
	"math"
	"slices"
	"strconv"

	"fitplate/internal/training"
)

// Days is a plan: the day, then the meal time, then the meal. An empty meal means nothing fits.
type Days map[string]map[string]string

// Keep says how much of a plan stays.
type Keep int

const (
	KeepAll     Keep = iota // only fill what has nothing
	KeepFitting             // also change meals that don't suit someone
	KeepNone                // start again
)

// How often someone wants a meal planned. Without either of these it is as usual.
const (
	More  = "more"
	Never = "never"
)

// Order is a week to plan.
type Order struct {
	Library *Library
	Monday  string
	Today   string // days before it never change
	Now     Days   // what is planned already
	Before  Days   // the week before, so next week isn't the same again
	Eaters  []Eater
	Leads   string // when no meal suits everyone, it suits this person
	Keep    Keep
	Turn    int    // goes up with every new plan, so other meals get their turn
	Seed    string // so two kitchens don't get the same week
	Fewer   bool   // they want to buy fewer different foods
	Rest    Days   // for that: what is planned in the other weeks

	Cooking Cooking
	Cooked  Days               // the day each meal of these weeks was cooked, where that was another day
	Was     Days               // the plan that Cooked belongs to
	Had     map[[2]string]bool // the days and meal times somebody logged already
	Eaten   map[string]bool    // meals somebody had today, so today's pot of them is there
}

// KitchenTime is a meal time in a kitchen, with everyone who eats then.
type KitchenTime struct {
	Time
	Who []Eater
}

// KitchenTimes puts everyone's meal times together, in the order of the day.
func KitchenTimes(eaters []Eater) []KitchenTime {
	var list []KitchenTime
	for _, e := range eaters {
		for _, t := range e.Times {
			i := slices.IndexFunc(list, func(k KitchenTime) bool { return k.ID == t.ID })
			if i < 0 {
				i, list = len(list), append(list, KitchenTime{Time: t})
			}
			list[i].Who = append(list[i].Who, e)
		}
	}
	slices.SortStableFunc(list, func(a, b KitchenTime) int { return a.Order - b.Order })
	return list
}

// Week lists the seven days from a Monday.
func Week(monday string) []string {
	list := make([]string, 7)
	for i := range list {
		list[i] = training.AddDays(monday, i)
	}
	return list
}

// How much each thing counts against a meal when the week is planned.
const (
	costUsed      = 3.0  // each time it is in the week already
	costThird     = 12.0 // more for a third time, and again for a fourth
	costNear      = 10.0 // the day before or after has it
	costSameDay   = 100.0
	costSameFood  = 2.0  // the day has that fish, meat or beans already
	costAgain     = 12.0 // it was planned here before
	costNewFood   = 1.2  // one more thing to buy
	costFewer     = 3.0  // the same, for who wants to buy fewer different foods
	costOffBy     = 60.0 // this many kcal away from the share of the day counts as one
	costMore      = -8.0 // someone wants it more often
	costMood      = 14.0 // how far one week's favourites differ from the next
	costChance    = 4.0
	mostTries     = 2000
	costShort     = 25.0 // each later meal that its pot would not last for
	costOpenPot   = -500.0
	keepWhatIsNow = -1000.0
)

// chance gives the same number from 0 to 1 for the same words.
func chance(words ...string) float64 {
	h := fnv.New64a()
	for _, w := range words {
		_, _ = h.Write([]byte(w + "\x00")) // never fails
	}
	x := h.Sum64()
	x ^= x >> 33
	x *= 0xff51afd7ed558ccd
	x ^= x >> 33
	return float64(x>>11) / (1 << 53)
}

// slot is one meal time of the week being planned, with what may go there.
type slot struct {
	KitchenTime
	pool []Meal
}

type planner struct {
	Order
	plans  map[string]EatingPlan
	slots  map[string][]slot // by day, in the order of the day
	pools  map[string][]Meal // by meal time and who eats then
	uses   map[string]int
	basket map[string]bool
	offBy  map[string]float64
	turn   string
	plan   Days // the week before and the days planned so far
	cooked Days // the days those are cooked
}

// Plan plans a week with fixed rules. It never uses a food that someone eating the meal avoids.
func Plan(o Order) Days {
	p := &planner{Order: o, plans: map[string]EatingPlan{}, slots: map[string][]slot{}, pools: map[string][]Meal{}, uses: map[string]int{}, basket: map[string]bool{}, offBy: map[string]float64{}, turn: o.Seed + strconv.Itoa(o.Turn), plan: maps.Clone(o.Before), cooked: Days{}}
	if p.plan == nil {
		p.plan = Days{}
	}
	for _, e := range o.Eaters {
		p.plans[e.ID] = Combine(e.Plans)
	}
	if o.Fewer {
		for _, all := range o.Rest {
			for _, id := range all {
				if m, ok := o.Library.Find(id); ok {
					p.buy(m)
				}
			}
		}
	}
	days := Week(o.Monday)
	for _, day := range days {
		for _, s := range p.on(day) {
			if m, ok := p.stays(day, s); ok {
				p.uses[m.ID]++
				p.buy(m)
			}
		}
	}
	out := Days{}
	for i, day := range days {
		if o.Cooking.Every > 1 {
			p.cooked = o.Cooking.Link(o.Library, o.Eaters, o.Today, o.Eaten, p.plan, o.Was, o.Cooked)
		}
		out[day] = map[string]string{}
		if day < o.Today {
			for time, meal := range o.Now[day] {
				out[day][time] = meal
			}
			p.plan[day] = out[day]
			continue
		}
		near := map[string]bool{}
		for _, d := range []int{i - 1, i + 1} {
			switch {
			case d < 0:
				for _, id := range o.Before[training.AddDays(day, -1)] {
					near[id] = true
				}
			case d < 7:
				for _, id := range out[days[d]] {
					near[id] = true
				}
				for _, s := range p.on(days[d]) {
					if m, ok := p.stays(days[d], s); ok {
						near[m.ID] = true
					}
				}
			}
		}
		delete(near, "")
		out[day] = p.day(day, near)
		p.plan[day] = out[day]
		for _, s := range p.on(day) {
			id := out[day][s.ID]
			if was, ok := p.stays(day, s); id != "" && (!ok || was.ID != id) {
				p.uses[id]++
				p.buy(p.Library.meal[id])
			}
		}
	}
	return out
}

// on lists the meal times of a day that somebody is home for.
func (p *planner) on(day string) []slot {
	if list, ok := p.slots[day]; ok {
		return list
	}
	list := []slot{}
	for _, t := range KitchenTimesOn(p.Eaters, day) {
		key := t.key()
		if _, ok := p.pools[key]; !ok {
			p.pools[key] = p.pool(t)
		}
		list = append(list, slot{t, p.pools[key]})
	}
	p.slots[day] = list
	return list
}

// key is the meal time with who eats then.
func (t KitchenTime) key() string {
	key := t.ID
	for _, e := range t.Who {
		key += " " + e.ID
	}
	return key
}

// pool is what may go in a meal time: what suits everyone, else what suits the person who leads and nobody has to avoid. When
// there is nothing like that either, what suits someone else who eats then is still better than no meal.
func (p *planner) pool(t KitchenTime) []Meal {
	lead := t.Who
	if i := slices.IndexFunc(t.Who, func(e Eater) bool { return e.ID == p.Leads }); i >= 0 {
		lead = t.Who[i : i+1]
	}
	suited := [][]Eater{t.Who, lead}
	for i := range t.Who {
		suited = append(suited, t.Who[i:i+1])
	}
	groups := []string{t.Size}
	if t.Size == Breakfast {
		groups = append(groups, Main) // when no breakfast fits
	}
	for _, size := range groups {
		for _, who := range suited {
			var list []Meal
			for _, m := range p.Library.Meals {
				if !m.OnlyChosen && m.suits(size) && p.suitsAll(m, who) && !p.isRefused(m, t.Who) {
					list = append(list, m)
				}
			}
			if list = wanted(instead(list), t.Who); len(list) > 0 {
				return list
			}
		}
	}
	return nil
}

// wanted takes out what one of these people never wants planned. When that would be everything, it stays: a meal they would
// rather not have is better than none.
func wanted(list []Meal, who []Eater) []Meal {
	if left := slices.DeleteFunc(slices.Clone(list), func(m Meal) bool { return Unwanted(m.ID, who) }); len(left) > 0 {
		return left
	}
	return list
}

// Unwanted says if one of these people never wants a meal planned.
func Unwanted(meal string, who []Eater) bool {
	return slices.ContainsFunc(who, func(e Eater) bool { return e.Taste[meal] == Never })
}

func wantsMore(meal string, who []Eater) bool {
	return slices.ContainsFunc(who, func(e Eater) bool { return e.Taste[meal] == More })
}

// Left counts the meals the app can still plan at a time when someone leaves this one out, or -1 when it doesn't plan that one then anyway.
func (o Order) Left(time, meal string) int {
	p, list := &planner{Order: o, plans: map[string]EatingPlan{}}, []Meal{}
	p.Eaters = slices.Clone(o.Eaters)
	for i, e := range p.Eaters {
		p.plans[e.ID] = Combine(e.Plans)
		p.Eaters[i].Taste = maps.Clone(e.Taste)
		delete(p.Eaters[i].Taste, meal)
	}
	for _, t := range KitchenTimes(p.Eaters) {
		if t.ID == time {
			list = p.pool(t)
		}
	}
	if !has(list, meal) {
		return -1
	}
	return len(list) - 1
}

// instead takes out every meal that someone's own version in the list took the place of. Where theirs can't be planned, ours still is.
func instead(list []Meal) []Meal {
	return slices.DeleteFunc(list, func(m Meal) bool {
		return slices.ContainsFunc(list, func(x Meal) bool { return x.instead == m.ID })
	})
}

// Refused says if one of the people who eat at that time avoids something in a meal, or is vegetarian and it is not.
func (l *Library) Refused(eaters []Eater, time, meal string) bool {
	return slices.ContainsFunc(eaters, func(e Eater) bool {
		why := e.Misfit(l.meal[meal]).Why
		return e.has(time) && (why == HasAvoided || why == HasMeat)
	})
}

func (p *planner) suitsAll(m Meal, who []Eater) bool {
	return !slices.ContainsFunc(who, func(e Eater) bool { return e.misfit(m, p.plans[e.ID]).Why != "" })
}

// isRefused says if one of these people avoids something in a meal, or is vegetarian and it is not.
func (p *planner) isRefused(m Meal, who []Eater) bool {
	return slices.ContainsFunc(who, func(e Eater) bool {
		why := e.misfit(m, p.plans[e.ID]).Why
		return why == HasAvoided || why == HasMeat
	})
}

func has(list []Meal, id string) bool {
	return slices.ContainsFunc(list, func(m Meal) bool { return m.ID == id })
}

// stays is the meal that keeps its place.
func (p *planner) stays(day string, s slot) (Meal, bool) {
	m, ok := p.Library.Find(p.Now[day][s.ID])
	past := day < p.Today || p.Had[[2]string{day, s.ID}]
	if !ok || p.Keep == KeepNone && !past && !p.isCooked(day, s.ID, m.ID) {
		return Meal{}, false
	}
	return m, p.Keep == KeepAll || past || has(s.pool, m.ID) || p.suitsAll(m, s.Who)
}

// isCooked says if a planned meal comes out of a pot that is there already.
func (p *planner) isCooked(day, time, meal string) bool {
	on := p.Cooked[day][time]
	return on != "" && (on < p.Today || on == p.Today && p.Eaten[meal]) && p.Was[day][time] == meal
}

// openPot is the meal of the last pot at this time that still feeds this day, or empty.
func (p *planner) openPot(day string, s slot) string {
	c := p.Cooking
	if s.Size != Main || !c.Runs(day) {
		return ""
	}
	for d := training.AddDays(day, -c.pots()); d >= c.start(day); d = training.AddDays(d, -c.pots()) {
		on := cmp.Or(p.cooked[d][s.ID], d)
		if m, ok := p.Library.Find(p.plan[d][s.ID]); ok && (on > p.Today || on == p.Today && !p.Eaten[m.ID]) && c.Lasts(m, training.DaysBetween(on, day)) {
			return m.ID
		}
	}
	return ""
}

// short counts what a new pot of a meal leaves without food before the next cooking day, and an extra time in the kitchen.
func (p *planner) short(day string, s slot, m Meal) (n int) {
	c := p.Cooking
	if s.Size != Main || !c.Runs(day) {
		return 0
	}
	start := c.start(day)
	on := start
	if c.Every != Weekly || start < p.Today {
		on = day
	} else if !c.Lasts(m, training.DaysBetween(start, day)) {
		on, n = day, 1
	}
	for d := training.AddDays(day, c.pots()); d < training.AddDays(start, c.Every); d = training.AddDays(d, c.pots()) {
		if !slices.ContainsFunc(p.Eaters, func(e Eater) bool { return e.Eats(d, s.ID) }) {
			continue
		}
		if _, stays := p.stays(d, s); !stays && !c.Lasts(m, training.DaysBetween(on, d)) {
			n++
		}
	}
	return n
}

func (p *planner) buy(m Meal) {
	for _, f := range m.allFoods(p.plans[p.Eaters[0].ID].sideFor(m)) {
		p.basket[f] = true
	}
}

// extra is what a meal adds to the market list. What keeps for weeks hardly counts, unless they want to buy fewer different foods.
func (p *planner) extra(m Meal) float64 {
	var sum float64
	for _, f := range m.allFoods(p.plans[p.Eaters[0].ID].sideFor(m)) {
		switch {
		case p.basket[f]:
		case p.Library.food[f].Keep.Days >= 14 && !p.Fewer:
			sum += 0.5
		default:
			sum++
		}
	}
	return sum
}

// off is how far a meal is from the calories for that time.
func (p *planner) off(m Meal, t KitchenTime) float64 {
	key := m.ID + " " + t.key()
	if x, ok := p.offBy[key]; ok {
		return x
	}
	var sum float64
	for _, e := range t.Who {
		sum += math.Abs(float64(e.plateFor(m, t.Time, p.plans[e.ID]).Kcal) - e.kcal()*e.share(t.Time))
	}
	p.offBy[key] = sum / float64(len(t.Who)) / costOffBy
	return p.offBy[key]
}

type choice struct {
	meal Meal
	cost float64
}

// day picks the meals of one day. Full meals first, so the snacks fit around them.
func (p *planner) day(day string, near map[string]bool) map[string]string {
	order := slices.Clone(p.on(day))
	slices.SortStableFunc(order, func(a, b slot) int {
		return cmp.Compare(btoi(a.Size == Snack), btoi(b.Size == Snack))
	})
	options := make([][]Meal, len(order))
	for i, s := range order {
		m, ok := p.stays(day, s)
		switch {
		case ok && p.Keep == KeepAll:
			options[i] = []Meal{m}
		case ok && !has(s.pool, m.ID):
			options[i] = append([]Meal{m}, s.pool...)
		default:
			options[i] = s.pool
		}
	}
	// Everyone with a carb limit, and the least that the meals still to pick can add to it.
	type limit struct {
		who   Eater
		most  float64
		after []float64
	}
	var limits []limit
	for _, e := range p.Eaters {
		plan := p.plans[e.ID]
		if plan.Carbs == 0 {
			continue
		}
		l, sum := limit{who: e, after: make([]float64, len(order)+1)}, 0.0
		for i := len(order) - 1; i >= 0; i-- {
			l.after[i+1] = sum
			if e.Eats(day, order[i].ID) && len(options[i]) > 0 {
				least := math.Inf(1)
				for _, m := range options[i] {
					least = min(least, plan.leastCarbs(m))
				}
				sum += least
			}
		}
		l.most = max(plan.Carbs*(1-e.outShare(day)), sum) + 0.01
		limits = append(limits, l)
	}
	// What each meal costs here, whatever else the day has.
	newFood := costNewFood
	if p.Fewer {
		newFood = costFewer
	}
	costs, floor := make([][]choice, len(order)), make([]float64, len(order)+1)
	for n := len(order) - 1; n >= 0; n-- {
		s := order[n]
		now, keepIt := p.stays(day, s)
		open := p.openPot(day, s)
		var least float64
		for _, m := range options[n] {
			cost := float64(p.uses[m.ID])*costUsed + float64(max(0, p.uses[m.ID]-1))*costThird + p.off(m, s.KitchenTime) + p.extra(m)*newFood + chance("mood", p.turn, m.ID)*costMood + chance(p.turn, m.ID, day, s.ID)*costChance
			if keepIt && now.ID == m.ID {
				cost += keepWhatIsNow
			}
			if m.ID == open {
				cost += costOpenPot
			} else {
				cost += float64(p.short(day, s, m)) * costShort
			}
			if near[m.ID] {
				cost += costNear
			}
			if wantsMore(m.ID, s.Who) {
				cost += costMore
			}
			if p.Keep == KeepNone && p.Now[day][s.ID] == m.ID || p.Before[training.AddDays(day, -7)][s.ID] == m.ID {
				cost += costAgain
			}
			costs[n], least = append(costs[n], choice{m, cost}), min(least, cost)
		}
		floor[n] = floor[n+1] + least
	}
	// What stays in the rest of the day, so an earlier meal isn't the same.
	later := make([][]Meal, len(order))
	for n := range order {
		for _, s := range order[n+1:] {
			if m, ok := p.stays(day, s); ok {
				later[n] = append(later[n], m)
			}
		}
	}
	// With pots and a carb limit the first meal that fits isn't enough: it can leave so few carbs that no pot goes with it.
	// Then every pair is worth a look.
	thorough := len(limits) > 0 && p.Cooking.Runs(day)
	var best map[string]string
	bestCost, tries := math.Inf(1), 0
	var pick func(n int, chosen map[string]string, today []Meal, used []float64, sum float64, repeat bool) map[string]string
	pick = func(n int, chosen map[string]string, today []Meal, used []float64, sum float64, repeat bool) map[string]string {
		if n == len(order) {
			if best, bestCost = chosen, sum; thorough {
				return nil
			}
			return chosen
		}
		if tries++; tries > mostTries {
			return nil
		}
		s := order[n]
		with := func(id string) map[string]string {
			next := map[string]string{s.ID: id}
			for k, v := range chosen {
				next[k] = v
			}
			return next
		}
		if len(options[n]) == 0 {
			return pick(n+1, with(""), today, used, sum, repeat)
		}
		now, keepIt := p.stays(day, s)
		var list []choice
		for _, c := range costs[n] {
			if has(today, c.meal.ID) {
				c.cost += costSameDay
			}
			if slices.ContainsFunc(today, func(x Meal) bool { return x.main == c.meal.main }) {
				c.cost += costSameFood
			}
			list = append(list, c)
		}
		slices.SortStableFunc(list, func(a, b choice) int { return cmp.Compare(a.cost, b.cost) })
		for _, c := range list {
			if sum+c.cost+floor[n+1] >= bestCost {
				return nil
			}
			if !repeat && (!keepIt || now.ID != c.meal.ID) && (has(today, c.meal.ID) || has(later[n], c.meal.ID)) {
				continue
			}
			next, over := slices.Clone(used), false
			for i, l := range limits {
				if l.who.Eats(day, s.ID) {
					next[i] += p.plans[l.who.ID].leastCarbs(c.meal)
				}
				over = over || next[i]+l.after[n+1] > l.most
			}
			if over {
				continue // a meal that stays is in the limit already, so something always fits
			}
			if done := pick(n+1, with(c.meal.ID), append(slices.Clone(today), c.meal), next, sum+c.cost, repeat); done != nil {
				return done
			}
		}
		return nil
	}
	// The same meal twice in a day only when nothing else works.
	for _, repeat := range []bool{false, true} {
		if pick(0, map[string]string{}, nil, make([]float64, len(limits)), 0, repeat); best != nil {
			return best
		}
		tries = 0
	}
	// Two people with a limit can each need another meal at the same time. Then it is the one with the fewest carbs for both.
	out, today := map[string]string{}, []Meal{}
	for i, s := range order {
		out[s.ID] = ""
		least, found := math.Inf(1), Meal{}
		for _, m := range options[i] {
			var carbs float64
			for _, l := range limits {
				if l.who.Eats(day, s.ID) {
					carbs += p.plans[l.who.ID].leastCarbs(m)
				}
			}
			if now, ok := p.stays(day, s); ok && now.ID == m.ID {
				carbs = -1
			} else if has(today, m.ID) || has(later[i], m.ID) {
				carbs += costSameDay
			}
			if carbs < least {
				least, found = carbs, m
			}
		}
		if found.ID != "" {
			out[s.ID], today = found.ID, append(today, found)
		}
	}
	return out
}

func btoi(b bool) int {
	if b {
		return 1
	}
	return 0
}

// Pick chooses a meal for one time: one that suits everyone, isn't there now and isn't used much. It goes in every place in
// uses, and the first is the one they asked about. For a whole pot it is one that lasts that many days, if there is any, and for
// someone with a carb limit one that the rest of those days leaves room for. Empty when nothing else fits.
func Pick(o Order, plan Days, uses [][2]string, lasts, roll int) string {
	day, time := uses[0][0], uses[0][1]
	p := &planner{Order: o, plans: map[string]EatingPlan{}}
	for _, e := range o.Eaters {
		p.plans[e.ID] = Combine(e.Plans)
	}
	times := KitchenTimesOn(o.Eaters, day)
	i := slices.IndexFunc(times, func(t KitchenTime) bool { return t.ID == time })
	if i < 0 {
		return ""
	}
	who := []Eater{} // a pot can feed somebody at another time too
	for _, e := range o.Eaters {
		if slices.ContainsFunc(uses, func(x [2]string) bool { return e.Eats(x[0], x[1]) }) {
			who = append(who, e)
		}
	}
	planned := func(id string) (n int) {
		for d, all := range o.Now {
			for _, m := range all {
				if m == id && d == day {
					n += 10
				} else if m == id {
					n++
				}
			}
		}
		return n
	}
	fits := []Meal{}
	for _, m := range o.Library.Meals {
		if m.ID != o.Now[day][time] && !m.OnlyChosen && m.suits(times[i].Size) && p.suitsAll(m, who) {
			fits = append(fits, m)
		}
	}
	fits = wanted(instead(fits), who)
	fits = p.withinCarbs(fits, plan, uses)
	tooShort := func(m Meal) bool { return !o.Cooking.Lasts(m, lasts) }
	if lasts > 0 && !slices.ContainsFunc(fits, func(m Meal) bool { return !tooShort(m) }) {
		lasts = 0
	}
	fits = slices.DeleteFunc(fits, tooShort)
	least := math.MaxInt
	for _, m := range fits {
		least = min(least, planned(m.ID))
	}
	fits = slices.DeleteFunc(fits, func(m Meal) bool { return planned(m.ID) > least+1 })
	for _, m := range fits { // what someone wants more often comes up three times as easily
		if wantsMore(m.ID, who) {
			fits = append(fits, m, m)
		}
	}
	if len(fits) == 0 {
		return ""
	}
	return fits[roll%len(fits)].ID
}

// withinCarbs keeps the meals that leave everyone within their carb limit when they go in these places. When a day is over it
// already, those that don't make it more. When there are none, the ones that come closest.
func (p *planner) withinCarbs(list []Meal, plan Days, uses [][2]string) []Meal {
	// by is how much the worst day goes over, and then how much more that is than now.
	by := func(m Meal) (over, more float64) {
		for _, e := range p.Eaters {
			way := p.plans[e.ID]
			if way.Carbs == 0 {
				continue
			}
			for _, x := range uses {
				var before, after float64
				most := way.Carbs * (1 - e.outShare(x[0]))
				for _, t := range e.Times {
					if e.IsOut(x[0], t.ID) {
						continue
					}
					var least float64
					if now, ok := p.Library.Find(plan[x[0]][t.ID]); ok {
						least = way.leastCarbs(now)
					}
					before += least
					if slices.Contains(uses, [2]string{x[0], t.ID}) {
						least = way.leastCarbs(m)
					}
					after += least
				}
				over, more = max(over, after-most), max(more, after-max(most, before))
			}
		}
		return over, more
	}
	closest := math.Inf(1)
	for _, m := range list {
		over, _ := by(m)
		closest = min(closest, over)
	}
	for _, good := range []func(over, more float64) bool{
		func(over, _ float64) bool { return over < 0.01 },
		func(_, more float64) bool { return more < 0.01 },
		func(over, _ float64) bool { return over < closest+3 },
	} {
		if kept := slices.DeleteFunc(slices.Clone(list), func(m Meal) bool { return !good(by(m)) }); len(kept) > 0 {
			return kept
		}
	}
	return list
}

// Fits counts the meals that suit someone, by size.
func (e Eater) Fits(l *Library) (all int, bySize map[string]int) {
	bySize, plan := map[string]int{Breakfast: 0, Main: 0, Snack: 0}, Combine(e.Plans)
	for _, m := range l.Meals {
		if e.misfit(m, plan).Why != "" {
			continue
		}
		all++
		for _, size := range m.Suits {
			bySize[size]++
		}
	}
	return all, bySize
}
