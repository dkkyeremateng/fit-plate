package market

import (
	"cmp"
	"maps"
	"slices"
	"strconv"

	"fitplate/internal/meals"
	"fitplate/internal/training"
)

// Row is one thing to buy. Someone who ticks it has bought Amount in all. Before is the part that belongs to an earlier
// trip, so only the rest is new.
type Row struct {
	ID      string
	Extra   *Extra  // nil for a food
	List    string  // where its tick belongs: a Monday, two or month
	Weekly  bool    // on a bigger list: something to buy again every week
	Amount  float64 // in all, before included
	Before  float64
	Bought  float64
	Enough  float64 // from here on it counts as bought
	Total   float64 // a weekly thing on a bigger list: how much that comes to in all its weeks
	BuyOn   string  // the day of a later trip. Empty is now
	CookBy  string
	KeepOut *float64 // of what goes in the freezer: how much is for the next days
	Keep    meals.Keeping
	OwnKeep bool     // someone chose it
	For     []string // the meals it is for, when a basic is only bought because of them
	Home    float64  // how much less it is, because they have that at home
}

// Done says if it is bought.
func (r Row) Done() bool { return r.Bought >= r.Enough }

func (r Row) key() string { return r.ID + "@" + strconv.FormatFloat(r.Before, 'f', -1, 64) }

// List is one of the four.
type List struct {
	ID       string
	TickList string // where the ticks of its own things belong
	From, To string
	Days     int    // of a bigger shop
	Started  string // a bigger shop that hasn't run out
	RanOut   string // the last day of the one before
	Rows     []Row
	Covered  []string // left out, because a bigger shop has them
	By       []string // which shops those are
	Short    string   // the shop that needs more of something
	Home     []string // left out, because they have enough at home
}

// Lists works out all four.
func (m *Market) Lists() []List {
	week, next := m.weekly(ThisWeek), m.weekly(NextWeek)
	lists := []List{week, next, m.bigger(bigs[0], week), m.bigger(bigs[1], week)}
	if len(m.Home) > 0 {
		m.sayHome(lists, m.without().Lists())
	}
	return lists
}

// span is the days a weekly list is for. Ahead is the seven days from today, for the weekly things on a bigger list.
type span struct {
	first, from, to string
	ahead           bool
}

func (m *Market) spanOf(list string) span {
	switch list {
	case NextWeek:
		return span{first: m.next(), from: m.next(), to: training.AddDays(m.next(), 6)}
	case ahead:
		return span{first: m.monday(), from: m.Today, to: training.AddDays(m.Today, 6), ahead: true}
	}
	return span{first: m.monday(), from: m.Today, to: training.AddDays(m.monday(), 6)}
}

const ahead = "ahead"

// since is the days a list is for, counted from the day something was bought.
func (s span) since(at string) []string {
	to := s.to
	if s.ahead {
		to = training.AddDays(at, 6)
	}
	return datesTo(max(at, s.first), to)
}

// needsFor is what a list needs. Something already bought still covers the days since it was bought, so its amount stays as it was.
func (m *Market) needsFor(s span) map[string]float64 {
	needs := m.sum(s.since(s.from))
	for id := range m.Weeks[s.first] {
		if at := m.boughtOn(s.first, id); at != "" && at < s.from {
			if n := m.sum(s.since(at))[id]; n > 0 {
				needs[id] = n
			}
		}
	}
	for id, h := range m.Home {
		// Enough for the week from the day they counted it, like something bought that day. The days after it ask again shortly
		// before, because not everything gets bought on the same day.
		if s.ahead && needs[id] > 0 && h.On < s.from && training.AddDays(h.On, 5) > s.from && m.sum(s.since(h.On))[id] <= 0 {
			delete(needs, id)
		}
	}
	return needs
}

func (m *Market) row(f meals.Food, exact float64, list string, tick Tick) Row {
	r := Row{ID: f.ID, List: list, Amount: buy(f, exact), Bought: tick.Bought}
	r.Enough = r.Amount
	r.Keep, r.OwnKeep = m.keepOf(f)
	return r
}

// weekRows are the rows of a weekly list, raw fish and meat first.
func (m *Market) weekRows(list string) []Row {
	s, have := m.spanOf(list), m.elsewhere(list)
	needs := m.needsFor(s)
	rows := m.rawRows(s, needs, have)
	m.withBasics(needs, s.first, s.from, len(datesTo(s.from, s.to)))
	for _, f := range m.Library.Foods {
		if needs[f.ID] > 0 && !have[f.ID] && f.Raw == "" {
			r := m.row(f, needs[f.ID], s.first, m.Weeks[s.first][f.ID])
			if m.ByMeal(f) {
				r.For = m.mealsFor(f, s.first, s.from, len(datesTo(s.from, s.to)))
			}
			rows = append(rows, r)
		}
	}
	return append(rows, m.extraRows(ThisWeek, s.first)...)
}

// extraRows are what people added to a list themselves.
func (m *Market) extraRows(list, tickList string) (rows []Row) {
	for _, x := range m.Extras {
		if x.List != list {
			continue
		}
		bought := x.On != ""
		if list != ThisWeek {
			bought = bought && m.running(list, m.Today) && x.On >= m.Shops[list].Start
		} else if waits := x.Monday < tickList && tickList == m.monday() && (!bought || x.On >= tickList); x.Monday != tickList && !waits {
			continue
		}
		r := Row{ID: x.ID, Extra: &x, List: tickList, Amount: 1, Enough: 1}
		if bought {
			r.Bought = 1
		}
		rows = append(rows, r)
	}
	return rows
}

// rawRows are the raw fish and meat of a weekly list. What goes in the freezer has one row, with how much to keep out.
// The rest has a row for every trip, so nothing waits in the fridge longer than it can.
func (m *Market) rawRows(s span, needs map[string]float64, have map[string]bool) []Row {
	ticks := m.Weeks[s.first]
	dayNeeds := func(at, to string) (list []map[string]float64) {
		for _, date := range datesTo(at, to) {
			if date < s.first {
				list = append(list, nil)
			} else {
				list = append(list, m.day(date))
			}
		}
		return list
	}
	cookBy := func(from string, days int) string {
		if by := training.AddDays(from, days); by >= m.Today {
			return by
		}
		return ""
	}
	var rows []Row
	var cool []meals.Food
	start := ""
	for _, f := range m.Library.Foods {
		if f.Raw == "" || have[f.ID] {
			continue
		}
		if keep, _ := m.keepOf(f); keep.Place != Freezer {
			cool = append(cool, f)
			if at := m.boughtOn(s.first, f.ID); at != "" && (start == "" || at < start) {
				start = at
			}
			continue
		}
		if needs[f.ID] <= 0 {
			continue
		}
		r, from := m.row(f, needs[f.ID], s.first, ticks[f.ID]), cmp.Or(m.boughtOn(s.first, f.ID), m.Today)
		var soon float64
		for _, need := range dayNeeds(from, min(s.to, training.AddDays(from, coldDays))) {
			soon += need[f.ID]
		}
		if out := min(r.Amount, buy(f, soon)); out >= r.Amount {
			r.CookBy = cookBy(from, coldDays)
		} else if cookBy(from, coldDays) != "" {
			r.KeepOut = &out
		}
		rows = append(rows, r)
	}

	start = cmp.Or(start, m.Today)
	days := dayNeeds(start, s.to)
	// What is ticked covers the days from then on. What isn't has to be bought for the days from today.
	for _, f := range cool {
		from := cmp.Or(m.boughtOn(s.first, f.ID), m.Today)
		for i, need := range days {
			if training.AddDays(start, i) < from && need[f.ID] > 0 {
				days[i] = maps.Clone(need)
				delete(days[i], f.ID)
			}
		}
	}
	cold := func(f meals.Food) int { k, _ := m.keepOf(f); return k.Days }
	// A new trip whenever something would have waited in the fridge longer than it can.
	var trips []int
	for n, need := range days {
		if slices.ContainsFunc(cool, func(f meals.Food) bool {
			return need[f.ID] > 0 && (len(trips) == 0 || trips[len(trips)-1] < n-cold(f))
		}) {
			// The first can be today when everything keeps until it is cooked.
			if len(trips) == 0 && !slices.ContainsFunc(cool, func(f meals.Food) bool { return need[f.ID] > 0 && n > cold(f) }) {
				n = 0
			}
			trips = append(trips, n)
		}
	}
	for t, at := range trips {
		end := len(days)
		if t+1 < len(trips) {
			end = trips[t+1]
		}
		for _, f := range cool {
			var before, upTo float64
			for i, need := range days[:end] {
				if upTo += need[f.ID]; i < at {
					before += need[f.ID]
				}
			}
			if upTo-before <= 1e-9 {
				continue
			}
			// Amounts are counted from the start, so the trips always add up to the whole.
			r, date := m.row(f, upTo, s.first, ticks[f.ID]), training.AddDays(start, at)
			if t > 0 {
				r.Before = buy(f, before)
			}
			if r.Amount <= r.Before {
				continue // rounding up the trip before covers it
			}
			if r.CookBy = cookBy(date, cold(f)); date > m.Today {
				r.BuyOn = date
			}
			rows = append(rows, r)
		}
	}
	return rows
}

// weekly is the list of a week, without anything a bigger shop covers.
func (m *Market) weekly(id string) List {
	s := m.spanOf(id)
	l := List{ID: id, TickList: s.first, From: s.from, To: s.to, Rows: m.weekRows(id)}
	have := m.elsewhere(id)
	m.cover(&l, m.needsFor(s), func(food meals.Food) bool { return have[food.ID] })
	return l
}

// cover names what a list leaves out, and the shops that have it.
func (m *Market) cover(l *List, needs map[string]float64, covered func(meals.Food) bool) {
	on := m.Today
	if l.ID == NextWeek {
		on = m.next()
	}
	for _, f := range m.Library.Foods {
		if needs[f.ID] > 0 && covered(f) {
			l.Covered = append(l.Covered, f.ID)
		}
	}
	for _, b := range bigs {
		bought := m.boughtBig(b.ID, on)
		if !slices.ContainsFunc(l.Covered, func(id string) bool { return bought[id].Bought > 0 }) {
			continue
		}
		l.By = append(l.By, b.ID)
		if b.ID != l.ID && l.Short == "" && slices.ContainsFunc(m.bigRows(b), func(r Row) bool { return r.Bought > 0 && !r.Done() }) {
			l.Short = b.ID
		}
	}
}

func (m *Market) buysOnce(f meals.Food, b Big) bool {
	k, _ := m.keepOf(f)
	return k.Days >= b.Days
}

// bigSpan is the days of a bigger shop: of the one that is running, or of one that would start today.
func (m *Market) bigSpan(b Big) (from, to string) {
	from = m.Today
	if m.running(b.ID, m.Today) {
		from = m.Shops[b.ID].Start
	}
	return from, training.AddDays(from, b.Days-1)
}

// bigNeeds is what a bigger shop is for, basics included. The days are added up first and rounded later. Whatever wasn't
// bought yet is only for the days that are left.
func (m *Market) bigNeeds(b Big) map[string]float64 {
	from, to := m.bigSpan(b)
	upTo := func(from string) map[string]float64 {
		needs := m.over(from, to)
		m.withBasics(needs, b.ID, from, len(datesTo(from, to)))
		return needs
	}
	needs := upTo(from)
	if from < m.Today {
		left, bought := upTo(m.Today), m.boughtBig(b.ID, m.Today)
		for id := range needs {
			needs[id] = min(needs[id], bought[id].Bought+left[id])
		}
	}
	return needs
}

// bigRows are the things to buy once for all the weeks.
func (m *Market) bigRows(b Big) []Row {
	from, _ := m.bigSpan(b)
	needs, have, other := m.bigNeeds(b), m.boughtBig(b.ID, m.Today), m.elsewhere(b.ID)
	var rows []Row
	for _, f := range m.Library.Foods {
		if needs[f.ID] > 0 && m.buysOnce(f, b) && (have[f.ID].Bought > 0 || !other[f.ID]) {
			r := m.row(f, needs[f.ID], b.ID, have[f.ID])
			if m.ByMeal(f) {
				r.For = m.mealsFor(f, b.ID, from, b.Days)
			}
			rows = append(rows, r)
		}
	}
	return append(rows, m.extraRows(b.ID, b.ID)...)
}

// bigger is a list for two weeks or a month: what keeps, once, and the weekly things for the next seven days.
func (m *Market) bigger(b Big, week List) List {
	l := List{ID: b.ID, TickList: b.ID, Days: b.Days, From: m.Today, To: training.AddDays(m.Today, b.Days-1), Rows: m.bigRows(b)}
	if s := m.Shops[b.ID]; m.running(b.ID, m.Today) {
		l.Started, l.From, l.To = s.Start, s.Start, training.AddDays(s.Start, b.Days-1)
	} else if s != nil {
		l.RanOut = training.AddDays(s.Start, b.Days-1)
	}
	needs, all, parts := m.over(m.bigSpan(b)), m.weekRows(ahead), map[string]float64{}
	for _, r := range all {
		parts[r.ID] += r.Amount - r.Before
	}
	for _, r := range all {
		f, isFood := m.Library.FindFood(r.ID)
		if isFood && m.buysOnce(f, b) {
			continue
		}
		// What is enough on this week's own list is enough here too.
		if i := slices.IndexFunc(week.Rows, func(w Row) bool { return w.key() == r.key() }); i >= 0 {
			r.Enough = min(r.Enough, week.Rows[i].Amount)
		}
		if r.Weekly = true; isFood {
			part := r.Amount - r.Before
			r.Total = tidy(max(part, buy(f, needs[r.ID]*part/parts[r.ID])))
		}
		l.Rows = append(l.Rows, r)
	}
	have, other, here := m.boughtBig(b.ID, m.Today), m.elsewhere(b.ID), m.elsewhere(ahead)
	m.cover(&l, needs, func(f meals.Food) bool {
		if have[f.ID].Bought > 0 {
			return !m.buysOnce(f, b) && here[f.ID]
		}
		return other[f.ID]
	})
	return l
}
