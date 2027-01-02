// Package market works out what a kitchen has to buy from what it plans to eat, and remembers what was bought.
// Only the sums. It saves nothing, so every app gets the same lists from the API.
package market

import (
	"cmp"
	"maps"
	"math"
	"slices"

	"fitplate/internal/meals"
	"fitplate/internal/training"
)

// The lists. A week is also named by its Monday, so a tick made without a connection lands in the right one.
const (
	ThisWeek = "week"
	NextWeek = "next"
	TwoWeeks = "two"
	Month    = "month"
)

// Big is a bigger shop: what keeps that long is bought once for all of it.
type Big struct {
	ID   string
	Days int
}

var bigs = []Big{{TwoWeeks, 14}, {Month, 28}}

func bigOf(id string) (Big, bool) {
	i := slices.IndexFunc(bigs, func(b Big) bool { return b.ID == id })
	if i < 0 {
		return Big{}, false
	}
	return bigs[i], true
}

// IsBig says if a list is a bigger shop.
func IsBig(id string) bool { _, ok := bigOf(id); return ok }

// Rhythms are how often people can choose to shop.
var Rhythms = []string{ThisWeek, TwoWeeks, Month}

// ShopFor is the shop a kitchen chose. A week has two lists, this one and the next.
func (m *Market) ShopFor() string { return cmp.Or(m.Shop, ThisWeek) }

// ShopEvery changes how often they shop. What people added and haven't bought comes along, so it is still in sight.
func (m *Market) ShopEvery(id string) {
	m.Shop = id
	for i, x := range m.Extras {
		if x.On == "" && x.List != ThisWeek && x.List != id {
			if m.Extras[i].List = id; id == ThisWeek {
				m.Extras[i].Monday = m.monday()
			}
		}
	}
}

// The places food is kept.
const (
	Cupboard = "cupboard"
	Fridge   = "fridge"
	Freezer  = "freezer"
)

const (
	coldDays = 2 // raw fish and meat in the fridge: never longer, whatever someone is used to
	lasting  = 28
)

// Tick is how much of something was bought, and when.
type Tick struct {
	Bought float64 `json:"bought"`
	On     string  `json:"on"`
}

// Shop is a bigger shop, from the day the first thing was ticked.
type Shop struct {
	Start  string          `json:"start"`
	Bought map[string]Tick `json:"bought"`
}

// Own is what a kitchen chose for a food. Was is how the one they already have is kept, until their next shop.
type Own struct {
	Keep *meals.Keeping `json:"keep,omitempty"`
	Was  *meals.Keeping `json:"was,omitempty"`
}

// Basic is something for the whole house. Every is nil until someone chooses, and 0 when they don't buy it.
type Basic struct {
	Every *int   `json:"every,omitempty"`
	Got   string `json:"got,omitempty"` // the last time, from lists that are over
}

// Extra is something people added themselves.
type Extra struct {
	ID       string `json:"id"`
	List     string `json:"list"` // week, two or month
	Monday   string `json:"monday,omitempty"`
	Name     string `json:"name"`
	Category string `json:"category"`
	On       string `json:"on,omitempty"` // when it was bought
}

// State is what a kitchen remembers. The lists themselves are worked out each time.
type State struct {
	Freezer bool                       `json:"freezer,omitempty"`
	Fewer   bool                       `json:"fewer,omitempty"` // plan meals that share more of the same foods
	Shop    string                     `json:"shop,omitempty"`  // how often they shop: two or month. Empty is every week
	Seen    string                     `json:"seen,omitempty"`  // the last Monday the lists moved on
	Weeks   map[string]map[string]Tick `json:"weeks,omitempty"`
	Shops   map[string]*Shop           `json:"shops,omitempty"`
	Keeps   map[string]*Own            `json:"keeps,omitempty"`
	Basics  map[string]*Basic          `json:"basics,omitempty"`
	Extras  []Extra                    `json:"extras,omitempty"`
	Home    map[string]Home            `json:"home,omitempty"`

	// Used is what the cooking of a day that is over took, from before someone changed who eats what. Without it that day
	// would be worked out again with the new answers, and food that is eaten would count as still there.
	Used map[string]map[string]float64 `json:"used,omitempty"`
}

// Market is a kitchen's lists on one day.
type Market struct {
	State
	Library *meals.Library
	Today   string
	Eaters  []meals.Eater
	Plan    meals.Days                     // from last week, or the start of a bigger shop, to the last week that is planned
	Cooked  meals.Days                     // the day a planned meal is cooked, where that is another day
	needs   map[string]map[string]float64  // what each day takes
	net     map[string]map[string]float64  // the same, without what they have at home
	uses    map[string]map[string][]string // the basics of each day, with their meals
}

// New puts what a kitchen remembers next to what it plans to eat.
func New(l *meals.Library, state State, today string, eaters []meals.Eater, plan, cooked meals.Days) *Market {
	m := &Market{Library: l, State: state, Today: today, Eaters: eaters, Plan: plan, Cooked: cooked, needs: map[string]map[string]float64{}, net: map[string]map[string]float64{}, uses: map[string]map[string][]string{}}
	if m.Weeks == nil {
		m.Weeks = map[string]map[string]Tick{}
	}
	if m.Shops == nil {
		m.Shops = map[string]*Shop{}
	}
	if m.Keeps == nil {
		m.Keeps = map[string]*Own{}
	}
	if m.Basics == nil {
		m.Basics = map[string]*Basic{}
	}
	if m.Home == nil {
		m.Home = map[string]Home{}
	}
	return m
}

func (m *Market) monday() string { return training.Monday(m.Today) }
func (m *Market) next() string   { return training.AddDays(m.monday(), 7) }

/* ---- How long food lasts ---- */

// Usual is how a food is kept until someone says otherwise.
func (m *Market) Usual(f meals.Food) meals.Keeping {
	if f.Freezes && m.Freezer {
		return meals.Keeping{Place: Freezer, Days: lasting}
	}
	return f.Keep
}

// Places lists where a food can be kept.
func (m *Market) Places(f meals.Food) []string {
	var list []string
	if f.Raw == "" && !f.Chilled {
		list = append(list, Cupboard)
	}
	if list = append(list, Fridge); m.Freezer {
		list = append(list, Freezer)
	}
	return list
}

// DaysIn lists how long a food can last in a place. Raw fish and meat never get more than two days in the fridge.
func DaysIn(f meals.Food, place string) []int {
	switch {
	case place == Freezer:
		return []int{7, 14, lasting}
	case f.Raw != "":
		return []int{1, coldDays}
	}
	return []int{3, 7, 14, lasting}
}

// Fits says if a food can be kept like that here.
func (m *Market) Fits(f meals.Food, k meals.Keeping) bool {
	return slices.Contains(m.Places(f), k.Place) && slices.Contains(DaysIn(f, k.Place), k.Days)
}

// Chosen is what someone chose for a food, if anything, and whether that waits until what they have runs out.
func (m *Market) Chosen(f meals.Food) (keep *meals.Keeping, waits, ok bool) {
	o := m.Keeps[f.ID]
	if o == nil {
		return nil, false, false
	}
	if now, own := m.chosen(f); own {
		keep = &now
	}
	waits = o.Was != nil && m.IsIn(f.ID) && m.Fits(f, *o.Was)
	return keep, waits, keep != nil || waits
}

// chosen is what someone chose for their next shop, or how it is usually kept.
func (m *Market) chosen(f meals.Food) (keep meals.Keeping, own bool) {
	if o := m.Keeps[f.ID]; o != nil && o.Keep != nil && m.Fits(f, *o.Keep) {
		return *o.Keep, true
	}
	return m.Usual(f), false
}

// keepOf is how a food is kept now. Something already bought keeps its place on the lists, and a change starts at the next shop.
func (m *Market) keepOf(f meals.Food) (keep meals.Keeping, own bool) {
	if o := m.Keeps[f.ID]; o != nil && o.Was != nil && m.IsIn(f.ID) && m.Fits(f, *o.Was) {
		return *o.Was, *o.Was != m.Usual(f)
	}
	return m.chosen(f)
}

// IsIn says if something was bought and hasn't run out.
func (m *Market) IsIn(id string) bool {
	for _, monday := range []string{m.monday(), m.next()} {
		if m.Weeks[monday][id].Bought > 0 {
			return true
		}
	}
	for _, b := range bigs {
		if m.boughtBig(b.ID, m.Today)[id].Bought > 0 {
			return true
		}
	}
	return false
}

// SetKeep changes how a food is kept. Nil goes back to the usual.
func (m *Market) SetKeep(f meals.Food, keep *meals.Keeping) {
	o := &Own{}
	if m.IsIn(f.ID) {
		now, _ := m.keepOf(f)
		o.Was = &now
	}
	if keep != nil && *keep != m.Usual(f) {
		o.Keep = keep
	}
	if m.Keeps[f.ID] = o; o.Keep == nil && (o.Was == nil || *o.Was == m.Usual(f)) {
		delete(m.Keeps, f.ID)
	}
	clear(m.net)
}

/* ---- The bigger shops ---- */

func (m *Market) running(id, on string) bool {
	b, _ := bigOf(id)
	s := m.Shops[id]
	return s != nil && on < training.AddDays(s.Start, b.Days)
}

func (m *Market) boughtBig(id, on string) map[string]Tick {
	if m.running(id, on) {
		return m.Shops[id].Bought
	}
	return nil
}

// elsewhere is what the bigger shops other than this list cover, so nothing is bought twice.
func (m *Market) elsewhere(list string) map[string]bool {
	have, on := map[string]bool{}, m.Today
	if list == NextWeek {
		on = m.next()
	}
	for _, b := range bigs {
		if b.ID != list {
			for id := range m.boughtBig(b.ID, on) {
				// What they bought for all those weeks is gone when the freezer is.
				if f, ok := m.Library.FindFood(id); !ok || !f.Freezes || m.buysOnce(f, b) {
					have[id] = true
				}
			}
		}
	}
	return have
}

// Reach is the last day a kitchen needs a plan for: the end of the bigger shop that is running, or of the one they would
// start today. Empty when this week and the next are enough.
func (s State) Reach(today string) string {
	end := ""
	for _, b := range bigs {
		if shop := s.Shops[b.ID]; shop != nil && today < training.AddDays(shop.Start, b.Days) {
			end = max(end, training.AddDays(shop.Start, b.Days-1))
		} else if s.Shop == b.ID {
			end = max(end, training.AddDays(today, b.Days-1))
		}
	}
	return end
}

// Since is the first day of the bigger shops that are running. Empty when there are none.
func (s State) Since(today string) string {
	first := ""
	for _, b := range bigs {
		if shop := s.Shops[b.ID]; shop != nil && today < training.AddDays(shop.Start, b.Days) && (first == "" || shop.Start < first) {
			first = shop.Start
		}
	}
	return first
}

/* ---- What the plan needs ---- */

// day is what has to be bought for the cooking of one day.
func (m *Market) day(date string) map[string]float64 {
	if len(m.Home) == 0 {
		return m.whole(date)
	}
	if m.net[date] == nil {
		m.net[date] = maps.Clone(m.whole(date))
		m.lessHome(m.net[date], date, date, func(id, _, _ string) float64 { return m.whole(date)[id] })
	}
	return m.net[date]
}

// whole is what the cooking of one day takes, also what they have at home.
func (m *Market) whole(date string) map[string]float64 {
	if m.needs[date] == nil {
		needs := maps.Clone(m.takes(date))
		maps.DeleteFunc(needs, func(id string, _ float64) bool { f, _ := m.Library.FindFood(id); return m.fromPack(f) })
		m.needs[date] = needs
	}
	return m.needs[date]
}

// takes is everything the cooking of a day uses. A day that is over keeps what it took then.
func (m *Market) takes(date string) map[string]float64 {
	if used, ok := m.Used[date]; ok && date < m.Today {
		return used
	}
	return meals.Needs(m.Library, m.Eaters, m.Plan, m.Cooked, date)
}

// Past is what every day took that is over and still counts for a list, or for what is left at home.
func (m *Market) Past() map[string]map[string]float64 {
	from := m.monday()
	for _, day := range []string{m.Since(m.Today), m.HomeSince()} {
		if day != "" {
			from = min(from, day)
		}
	}
	past := map[string]map[string]float64{}
	for _, date := range datesTo(from, training.AddDays(m.Today, -1)) {
		past[date] = m.takes(date)
	}
	return past
}

// KeepPast holds on to what those days took, and says if anything would have been different without it.
func (m *Market) KeepPast(past map[string]map[string]float64) bool {
	if maps.EqualFunc(past, m.Past(), maps.Equal) {
		return false
	}
	if m.Used == nil {
		m.Used = map[string]map[string]float64{}
	}
	maps.Copy(m.Used, past)
	m.again()
	return true
}

// fromPack says if a meal takes something out of a packet that is bought now and then, like sugar. Then the meals of a
// week don't put it on the list.
func (m *Market) fromPack(f meals.Food) bool {
	return f.Spoon != nil || (f.Own || f.Shared) && m.Every(f) > 0
}

func (m *Market) sum(dates []string) map[string]float64 {
	all := map[string]float64{}
	for _, date := range dates {
		for id, n := range m.day(date) {
			all[id] += n
		}
	}
	return all
}

func datesTo(from, to string) (list []string) {
	for ; from <= to; from = training.AddDays(from, 1) {
		list = append(list, from)
	}
	return list
}

// over is what the cooking of some days takes. Days without a whole plan count like the others: a kitchen that shops every
// week only has this week and the next, and someone may have started later.
func (m *Market) over(from, to string) map[string]float64 {
	var planned []string
	dates := datesTo(from, to)
	for _, date := range dates {
		n, home := len(m.Plan[date]), len(meals.KitchenTimesOn(m.Eaters, date))
		if home == 0 || n > 0 && (date < m.Today || n >= home) { // a day that everyone eats out is planned too
			planned = append(planned, date)
		}
	}
	all, scale := map[string]float64{}, float64(len(dates))/float64(len(planned))
	for _, date := range planned {
		for id, n := range m.whole(date) {
			all[id] += n * scale
		}
	}
	m.lessHome(all, from, to, func(id, from, to string) (n float64) {
		for _, date := range planned {
			if date >= from && date <= to {
				n += m.whole(date)[id] * scale
			}
		}
		return n
	})
	return all
}

// buy rounds an amount up to what can be bought: whole ones of what is counted, quarter cups, 5 g.
func buy(f meals.Food, amount float64) float64 {
	if amount <= 0 {
		return 0
	}
	up := func(step float64) float64 { return math.Ceil(amount/step-1e-6) * step }
	unit := ""
	if len(f.Unit) > 0 {
		unit = f.Unit[0]
	}
	switch {
	case len(unit) >= 3 && unit[:3] == "cup":
		return up(0.25)
	case unit == "g":
		return up(5)
	case unit == "tsp" || unit == "tbsp":
		return tidy(amount)
	}
	return up(1)
}

func tidy(n float64) float64 { return math.Round(n*100) / 100 }

/* ---- Kitchen basics ---- */

// Every is how many weeks lie between two shops for a basic. 0 means they don't buy it.
func (m *Market) Every(f meals.Food) int {
	if b := m.Basics[f.ID]; b != nil && b.Every != nil {
		return *b.Every
	}
	from := m.monday()
	if shop := m.Since(m.Today); shop != "" {
		from = min(from, shop) // what was bought for the whole shop stays on its list
	}
	if len(m.cooked(f, from, "")) > 0 {
		return f.UsualWeeks
	}
	return 0
}

// ByMeal says if a basic is only bought because a planned meal has it: nobody chose how often.
func (m *Market) ByMeal(f meals.Food) bool {
	b := m.Basics[f.ID]
	return (b == nil || b.Every == nil) && m.Every(f) > 0
}

// Never lists the basics someone said they don't buy.
func (m *Market) Never() []string {
	list := []string{}
	for _, f := range m.Library.Foods {
		if b := m.Basics[f.ID]; f.UsualWeeks > 0 && b != nil && b.Every != nil && *b.Every == 0 {
			list = append(list, f.ID)
		}
	}
	return list
}

// cooked lists the planned meals that use a basic, from one day up to another, or to the end of the plan.
func (m *Market) cooked(f meals.Food, from, end string) []string {
	var list []string
	if f.UsualWeeks == 0 {
		return nil
	}
	for _, date := range slices.Sorted(maps.Keys(m.Plan)) {
		if date < from || end != "" && date >= end {
			continue
		}
		if m.uses[date] == nil {
			m.uses[date] = meals.BasicsOn(m.Library, m.Eaters, m.Plan, date)
		}
		for _, id := range m.uses[date][f.ID] {
			if !slices.Contains(list, id) {
				list = append(list, id)
			}
		}
	}
	return list
}

// SetBasic changes how often a basic is bought. AnyBasic goes back to how it was before someone chose.
func (m *Market) SetBasic(id string, every int) {
	if m.Basics[id] == nil {
		m.Basics[id] = &Basic{}
	}
	m.Basics[id].Every = &every
	m.again()
}

func (m *Market) AnyBasic(id string) {
	if b := m.Basics[id]; b != nil {
		b.Every = nil
	}
	m.again()
}

// again forgets the sums, because what comes out of a packet isn't counted.
func (m *Market) again() {
	clear(m.needs)
	clear(m.net)
}

// lastGot is the last time a basic was bought, apart from the tick on one list. While it is ticked there, that list
// counts from the time before, so it stays on it.
func (m *Market) lastGot(id, except string) string {
	got := ""
	if b := m.Basics[id]; b != nil {
		got = b.Got
	}
	got = max(got, m.Home[id].On)
	for monday, ticks := range m.Weeks {
		if monday != except {
			got = max(got, ticks[id].On)
		}
	}
	for list, shop := range m.Shops {
		if list != except {
			got = max(got, shop.Bought[id].On)
		}
	}
	return got
}

// NextBasic is the day a basic is due again. Empty means it is due already.
func (m *Market) NextBasic(f meals.Food) string {
	if got := m.lastGot(f.ID, ""); got != "" {
		if next := training.AddDays(got, m.Every(f)*7); next > m.Today {
			return next
		}
	}
	return ""
}

// withBasics adds the packs that fall in the days a list covers.
func (m *Market) withBasics(needs map[string]float64, tickList, from string, days int) {
	end := training.AddDays(from, days)
	for _, f := range m.Library.Foods {
		every := m.Every(f)
		if every == 0 {
			continue
		}
		at := from
		if got := m.lastGot(f.ID, tickList); got != "" {
			at = max(at, training.AddDays(got, every*7))
		}
		if m.ByMeal(f) && len(m.mealsFor(f, tickList, from, days)) == 0 {
			continue
		}
		for ; at < end; at = training.AddDays(at, every*7) {
			needs[f.ID]++
		}
	}
}

// mealsFor are the meals a list buys a basic for. One that is ticked stays on its list when those days are over.
func (m *Market) mealsFor(f meals.Food, tickList, from string, days int) []string {
	end := training.AddDays(from, days)
	if at := m.Weeks[tickList][f.ID].On; at != "" {
		from = min(from, at)
	}
	return m.cooked(f, from, end)
}

/* ---- Changes ---- */

// boughtOn is the day something was ticked on a weekly list, so the days it lasts don't move along with today.
func (m *Market) boughtOn(monday, id string) string {
	at := m.Weeks[monday][id].On
	if at == "" || at > m.Today || training.AddDays(at, 7) <= m.Today {
		return ""
	}
	return at
}

// Tick remembers how much of something was bought in all. 0 takes the tick away. The list is a Monday, two or month.
// A tick that comes too late, for a week or a shop that is over, changes nothing.
func (m *Market) Tick(list, item string, bought float64, on string) {
	defer clear(m.net) // how long something keeps can change with it
	if on == "" || on > m.Today {
		on = m.Today
	}
	extra := slices.IndexFunc(m.Extras, func(x Extra) bool { return x.ID == item })
	if extra >= 0 {
		list = m.Extras[extra].List
	}
	b, big := bigOf(list)
	if big && !m.running(list, m.Today) && (bought <= 0 || training.AddDays(on, b.Days) <= m.Today) {
		return
	}
	if big && !m.running(list, m.Today) {
		m.fold(list)
		m.Shops[list] = &Shop{Start: on, Bought: map[string]Tick{}}
	}
	if extra >= 0 {
		if m.Extras[extra].On = ""; bought > 0 {
			m.Extras[extra].On = on
		}
		m.closeEmpty(list)
		return
	}
	if !m.IsIn(item) && m.Keeps[item] != nil {
		if m.Keeps[item].Was = nil; m.Keeps[item].Keep == nil { // it ran out, so this is the next shop
			delete(m.Keeps, item)
		}
	}
	if !big && list != m.monday() && list != m.next() {
		return
	}
	var ticks map[string]Tick
	if big {
		ticks = m.Shops[list].Bought
	} else {
		if at := m.boughtOn(list, item); at != "" {
			on = at
		}
		if ticks = m.Weeks[list]; ticks == nil {
			ticks = map[string]Tick{}
			m.Weeks[list] = ticks
		}
	}
	if bought > 0 {
		ticks[item] = Tick{bought, on}
	} else {
		delete(ticks, item)
	}
	m.closeEmpty(list)
}

// closeEmpty ends a bigger shop when its last tick is taken away.
func (m *Market) closeEmpty(list string) {
	s := m.Shops[list]
	if s != nil && len(s.Bought) == 0 && !slices.ContainsFunc(m.Extras, func(x Extra) bool { return x.List == list && x.On >= s.Start }) {
		delete(m.Shops, list)
	}
}

// fold remembers when basics were bought from a list that is over.
func (m *Market) fold(list string) {
	ticks := m.Weeks[list]
	if s := m.Shops[list]; s != nil {
		ticks = s.Bought
	}
	for id, t := range ticks {
		if f, ok := m.Library.FindFood(id); ok && f.UsualWeeks > 0 {
			if m.Basics[id] == nil {
				m.Basics[id] = &Basic{}
			}
			m.Basics[id].Got = max(m.Basics[id].Got, t.On)
		}
	}
}

// Forget takes away everything about a food that is gone.
func (m *Market) Forget(id string) {
	for _, ticks := range m.Weeks {
		delete(ticks, id)
	}
	for list, s := range m.Shops {
		delete(s.Bought, id)
		m.closeEmpty(list)
	}
	delete(m.Keeps, id)
	delete(m.Basics, id)
	delete(m.Home, id)
	m.again()
}

// HasExtra says if someone added that.
func (m *Market) HasExtra(id string) bool {
	return slices.ContainsFunc(m.Extras, func(x Extra) bool { return x.ID == id })
}

// Add puts something people thought of themselves on a list, or changes it.
func (m *Market) Add(x Extra) {
	if !IsBig(x.List) {
		x.List, x.Monday = ThisWeek, max(x.List, m.monday())
	}
	if i := slices.IndexFunc(m.Extras, func(old Extra) bool { return old.ID == x.ID }); i >= 0 {
		x.On = m.Extras[i].On
		m.Extras[i] = x
		return
	}
	m.Extras = append(m.Extras, x)
}

// Remove takes it off again.
func (m *Market) Remove(id string) {
	i := slices.IndexFunc(m.Extras, func(x Extra) bool { return x.ID == id })
	if i < 0 {
		return
	}
	list := m.Extras[i].List
	m.Extras = slices.Delete(m.Extras, i, i+1)
	m.closeEmpty(list)
}

// Bring adds what somebody who joins the kitchen chose for the foods they added, and what they still want to buy.
func (m *Market) Bring(from State, foods []string) {
	for _, id := range foods {
		if b := from.Basics[id]; b != nil && m.Basics[id] == nil {
			if m.Basics == nil {
				m.Basics = map[string]*Basic{}
			}
			m.Basics[id] = b
		}
		if k := from.Keeps[id]; k != nil && k.Keep != nil && m.Keeps[id] == nil {
			if m.Keeps == nil {
				m.Keeps = map[string]*Own{}
			}
			m.Keeps[id] = &Own{Keep: k.Keep}
		}
	}
	for _, x := range from.Extras {
		if x.On != "" || m.HasExtra(x.ID) {
			continue
		}
		if x.List != ThisWeek && x.List != m.ShopFor() { // a list they don't use here
			if x.List = m.ShopFor(); x.List == ThisWeek {
				x.Monday = from.Seen
			}
		}
		m.Extras = append(m.Extras, x)
	}
}

// Behind says if a new week began since the lists last moved on.
func (m *Market) Behind() bool { return m.Seen < m.monday() }

// MoveOn starts a new week. What was ticked for next week is this week's now, because ticks go by their Monday.
func (m *Market) MoveOn() {
	if !m.Behind() {
		return
	}
	now := m.monday()
	m.bringHome(now)
	for monday := range m.Weeks {
		if monday < training.AddDays(now, -7) { // where the partner lives it can still be last week
			m.fold(monday)
			delete(m.Weeks, monday)
		}
	}
	m.Extras = slices.DeleteFunc(m.Extras, func(x Extra) bool { return x.List == ThisWeek && x.On != "" && x.Monday < now && x.On < now })
	for i, x := range m.Extras {
		if x.List == ThisWeek && x.On == "" {
			m.Extras[i].Monday = max(x.Monday, now)
		}
	}
	first := training.AddDays(now, -7)
	if shop := m.Since(m.Today); shop != "" {
		first = min(first, shop)
	}
	m.tidyHome(first)
	if home := m.HomeSince(); home != "" {
		first = min(first, home)
	}
	maps.DeleteFunc(m.Used, func(day string, _ map[string]float64) bool { return day < first })
	m.Seen = now
}
