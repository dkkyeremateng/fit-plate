package market

import (
	"cmp"
	"slices"

	"fitplate/internal/meals"
	"fitplate/internal/training"
)

// Home is how much of a food they said they have, and when. The planned meals use it up from that day on, so the lists
// only ask for the rest. Of something that comes out of a packet it only says there is one.
type Home struct {
	Amount float64 `json:"amount"`
	On     string  `json:"on"`
}

// HomeSince is the first day someone counted something they still have. Empty when nobody did.
func (s State) HomeSince() string {
	first := ""
	for _, h := range s.Home {
		if first == "" || h.On < first {
			first = h.On
		}
	}
	return first
}

// goodUntil is the last day what they have can still be cooked. The lists buy a week of anything but raw fish and meat at
// once, so it counts for a week at least.
func (m *Market) goodUntil(f meals.Food, on string) string {
	keep, _ := m.keepOf(f)
	switch {
	case keep.Days >= lasting:
		return "9999"
	case f.Raw != "" && keep.Place != Freezer:
		return training.AddDays(on, keep.Days)
	}
	return training.AddDays(on, max(keep.Days, 7))
}

// homeAt is how much of it is left when a day starts.
func (m *Market) homeAt(f meals.Food, day string) float64 {
	h, ok := m.Home[f.ID]
	if !ok || m.fromPack(f) || day > m.goodUntil(f, h.On) {
		return 0
	}
	left := h.Amount
	for at := h.On; at < day; at = training.AddDays(at, 1) {
		if left -= m.whole(at)[f.ID]; left < 1e-9 {
			return 0
		}
	}
	return left
}

// lessHome takes what they have off what some days take, where part says how much of that is for the days from the first
// one on which they have it.
func (m *Market) lessHome(needs map[string]float64, from, to string, part func(id, from, to string) float64) {
	for id, h := range m.Home {
		f, ok := m.Library.FindFood(id)
		if !ok || needs[id] <= 0 {
			continue
		}
		first, last := max(from, h.On), min(to, m.goodUntil(f, h.On))
		if first > last {
			continue
		}
		if needs[id] -= min(m.homeAt(f, first), part(id, first, last)); needs[id] < 0.005 { // less than a list can show
			delete(needs, id)
		}
	}
}

// SetHome remembers how much they have now. What was ticked is part of that, so those ticks go. 0 is nothing.
func (m *Market) SetHome(f meals.Food, amount float64) {
	for _, monday := range []string{m.monday(), m.next()} {
		delete(m.Weeks[monday], f.ID)
	}
	for _, b := range bigs {
		delete(m.boughtBig(b.ID, m.Today), f.ID) // the shop itself goes on
	}
	if o := m.Keeps[f.ID]; o != nil {
		if o.Was = nil; o.Keep == nil {
			delete(m.Keeps, f.ID)
		}
	}
	if m.Home[f.ID] = (Home{amount, m.Today}); amount <= 0 {
		delete(m.Home, f.ID)
	}
	clear(m.net)
}

// DropHome forgets that they have something.
func (m *Market) DropHome(id string) {
	delete(m.Home, id)
	clear(m.net)
}

// EnoughFor is how much of a food a list is for, counted from today and with nothing at home.
func (m *Market) EnoughFor(f meals.Food, list string) float64 {
	if m.fromPack(f) {
		return 1
	}
	from, to := m.Today, m.spanOf(list).to
	if b, big := bigOf(list); big {
		if _, to = m.bigSpan(b); !m.buysOnce(f, b) {
			to = training.AddDays(from, 6)
		}
	}
	return cmp.Or(buy(f, m.without().over(from, to)[f.ID]), 1)
}

// AtHome is something they have.
type AtHome struct {
	ID string
	Home
	Left float64 // before the cooking of today
	Pack bool    // it comes out of a packet, so nobody counts how much
}

// AtHome lists what they said they have and haven't used up.
func (m *Market) AtHome() (list []AtHome) {
	for _, f := range m.Library.Foods {
		h, ok := m.Home[f.ID]
		if !ok {
			continue
		}
		x := AtHome{ID: f.ID, Home: h, Left: tidy(m.homeAt(f, max(m.Today, h.On))), Pack: m.fromPack(f)}
		if x.Pack && training.AddDays(h.On, max(m.Every(f), 1)*7) > m.Today {
			x.Left = 1
		}
		if x.Left > 0 {
			list = append(list, x)
		}
	}
	return list
}

// without is the same kitchen with nothing at home.
func (m *Market) without() *Market {
	bare := *m
	bare.Home, bare.net = nil, map[string]map[string]float64{}
	return &bare
}

// sayHome puts on each list what it leaves out because they have it.
func (m *Market) sayHome(lists, bare []List) {
	for i := range lists {
		l, sums := &lists[i], map[string]float64{}
		for _, r := range l.Rows {
			sums[r.ID] += r.Amount - r.Before
		}
		var order []string
		full := map[string]float64{}
		for _, r := range bare[i].Rows {
			if full[r.ID] += r.Amount - r.Before; r.Extra == nil && !slices.Contains(order, r.ID) {
				order = append(order, r.ID)
			}
		}
		for _, id := range order {
			if _, ok := m.Home[id]; !ok || slices.Contains(l.Covered, id) {
				continue
			}
			if n := slices.IndexFunc(l.Rows, func(r Row) bool { return r.ID == id }); n < 0 {
				l.Home = append(l.Home, id)
			} else if less := tidy(full[id] - sums[id]); less > 0 {
				l.Rows[n].Home = less
			}
		}
	}
}

// bringHome is for who buys for two weeks or a month. They buy what doesn't keep that long for seven days from the day they
// shop, not for the week, so when a new week begins they still have the rest of it.
func (m *Market) bringHome(now string) {
	last := training.AddDays(now, -7)
	if !IsBig(m.ShopFor()) {
		return
	}
	for id, t := range m.Weeks[last] {
		f, ok := m.Library.FindFood(id)
		if !ok || t.Bought <= 0 || f.UsualWeeks > 0 || m.fromPack(f) || training.AddDays(t.On, 7) <= m.Today {
			continue
		}
		m.Home[id] = Home{m.homeAt(f, t.On) + t.Bought, t.On}
		delete(m.Weeks[last], id)
	}
	clear(m.net)
}

// tidyHome moves what they counted long ago on to the first day a list can still ask about, and drops what is used up.
func (m *Market) tidyHome(first string) {
	for id, h := range m.Home {
		f, ok := m.Library.FindFood(id)
		if ok && h.On >= first {
			continue
		}
		switch left := m.homeAt(f, first); {
		case ok && m.fromPack(f):
			if m.Basics[id] == nil {
				m.Basics[id] = &Basic{}
			}
			m.Basics[id].Got = max(m.Basics[id].Got, h.On)
			delete(m.Home, id)
		case left > 0 && m.goodUntil(f, h.On) == "9999":
			m.Home[id] = Home{left, first}
		case left <= 0:
			delete(m.Home, id)
		}
	}
	clear(m.net)
}
