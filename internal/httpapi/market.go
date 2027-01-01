package httpapi

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"fitplate/internal/market"
	"fitplate/internal/meals"
	"fitplate/internal/store"
	"fitplate/internal/training"

	"github.com/google/uuid"
)

const (
	mostExtras = 100
	mostTicks  = 500
)

var (
	basicWeeks = []int{0, 1, 2, 4, 8, 12}
	categories = sortedCategories()
	noFood     = notFound("There is no such food.")
)

func sortedCategories() (list []string) {
	for _, f := range meals.BuiltIn().Foods {
		if !slices.Contains(list, f.Category) {
			list = append(list, f.Category)
		}
	}
	return list
}

// marketRow leaves out what is empty: the lists are fetched often, by phones on mobile data.
type marketRow struct {
	ID       string        `json:"id"`
	Name     string        `json:"name,omitempty"`
	Category string        `json:"category,omitempty"`
	List     string        `json:"list"`
	Weekly   bool          `json:"weekly,omitempty"`
	Amount   float64       `json:"amount"`
	Before   float64       `json:"before,omitempty"`
	Bought   float64       `json:"bought,omitempty"`
	Enough   float64       `json:"enough,omitempty"`
	Total    float64       `json:"total,omitempty"`
	BuyOn    string        `json:"buy_on,omitempty"`
	CookBy   string        `json:"cook_by,omitempty"`
	KeepOut  *float64      `json:"keep_out,omitempty"`
	Keep     *keepingReply `json:"keep,omitempty"`
	For      []string      `json:"for,omitempty"`
	Home     float64       `json:"home,omitempty"`
}

type keepingReply struct {
	meals.Keeping
	Own bool `json:"own"`
}

type marketList struct {
	ID       string      `json:"id"`
	TickList string      `json:"tick_list"`
	From     string      `json:"from"`
	To       string      `json:"to"`
	Days     *int        `json:"days"`
	Started  *string     `json:"started_on"`
	RanOut   *string     `json:"ran_out_on"`
	Rows     []marketRow `json:"rows"`
	Covered  []string    `json:"covered"`
	By       []string    `json:"covered_by"`
	Short    *string     `json:"short"`
	Home     []string    `json:"at_home"`
}

type keepReply struct {
	FoodID string         `json:"food_id"`
	Keep   *meals.Keeping `json:"keep"`
	Waits  bool           `json:"waits"`
}

type basicReply struct {
	FoodID string  `json:"food_id"`
	Every  int     `json:"every_weeks"`
	Ticked bool    `json:"ticked"`
	ByMeal bool    `json:"by_meal"`
	NextOn *string `json:"next_on"`
}

type homeReply struct {
	FoodID string  `json:"food_id"`
	Amount float64 `json:"amount"`
	On     string  `json:"on"`
	Left   float64 `json:"left"`
	Pack   bool    `json:"pack"`
}

func replyMarket(w http.ResponseWriter, r *http.Request, m *market.Market) error {
	out := struct {
		Today   string       `json:"today"`
		Shared  bool         `json:"shared"`
		Freezer bool         `json:"has_freezer"`
		ShopFor string       `json:"shop_for"`
		Fewer   bool         `json:"fewer_foods"`
		Lists   []marketList `json:"lists"`
		Keeps   []keepReply  `json:"keeps"`
		Basics  []basicReply `json:"basics"`
		Never   []string     `json:"never"`
		Home    []homeReply  `json:"home"`
	}{Today: m.Today, Shared: len(m.Eaters) > 1, Freezer: m.Freezer, ShopFor: m.ShopFor(), Fewer: m.Fewer, Keeps: []keepReply{}, Basics: []basicReply{}, Never: m.Never(), Home: []homeReply{}}
	for _, l := range m.Lists() {
		list := marketList{ID: l.ID, TickList: l.TickList, From: l.From, To: l.To, Started: orNil(l.Started), RanOut: orNil(l.RanOut), Rows: []marketRow{}, Covered: append([]string{}, l.Covered...), By: append([]string{}, l.By...), Short: orNil(l.Short), Home: append([]string{}, l.Home...)}
		if l.Days > 0 {
			list.Days = &l.Days
		}
		for _, x := range l.Rows {
			row := marketRow{ID: x.ID, List: x.List, Weekly: x.Weekly, Amount: x.Amount, Before: x.Before, Bought: x.Bought, Total: x.Total, BuyOn: x.BuyOn, CookBy: x.CookBy, KeepOut: x.KeepOut, For: x.For, Home: x.Home}
			if x.Enough != x.Amount {
				row.Enough = x.Enough
			}
			if x.Extra != nil {
				row.Name, row.Category = x.Extra.Name, x.Extra.Category
			} else {
				row.Keep = &keepingReply{x.Keep, x.OwnKeep}
			}
			list.Rows = append(list.Rows, row)
		}
		out.Lists = append(out.Lists, list)
	}
	for _, f := range m.Library.Foods {
		if keep, waits, ok := m.Chosen(f); ok {
			out.Keeps = append(out.Keeps, keepReply{f.ID, keep, waits})
		}
		if every := m.Every(f); every > 0 {
			out.Basics = append(out.Basics, basicReply{f.ID, every, m.IsIn(f.ID), m.ByMeal(f), orNil(m.NextBasic(f))})
		}
	}
	for _, x := range m.AtHome() {
		out.Home = append(out.Home, homeReply{x.ID, x.Amount, x.On, x.Left, x.Pack})
	}
	raw, err := json.Marshal(out)
	if err != nil {
		return err
	}
	sum := sha256.Sum256(raw)
	return replyTagged(w, r, raw, `"`+hex.EncodeToString(sum[:8])+`"`)
}

func (s *server) getMarket(w http.ResponseWriter, r *http.Request, u store.User) error {
	m, err := s.store.Market(r.Context(), u.ID, s.today(u))
	if err != nil {
		return err
	}
	return replyMarket(w, r, m)
}

// changeMarket runs one change and answers with the lists after it.
func (s *server) changeMarket(w http.ResponseWriter, r *http.Request, u store.User, change func(*market.Market) error) error {
	m, err := s.store.ChangeMarket(r.Context(), u.ID, s.today(u), change)
	if err != nil {
		return err
	}
	return replyMarket(w, r, m)
}

func (s *server) setMarket(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Freezer *bool   `json:"has_freezer"`
		ShopFor *string `json:"shop_for"`
		Fewer   *bool   `json:"fewer_foods"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	if in.ShopFor != nil && !slices.Contains(market.Rhythms, *in.ShopFor) {
		return invalid(fieldError{"shop_for", "Use week, two or month."})
	}
	return s.changeMarket(w, r, u, func(m *market.Market) error {
		if in.Freezer != nil {
			m.Freezer = *in.Freezer
		}
		if in.Fewer != nil {
			m.Fewer = *in.Fewer
		}
		if in.ShopFor != nil {
			m.ShopEvery(*in.ShopFor)
		}
		return nil
	})
}

// isMonday says if a text is the date of a Monday.
func isMonday(day string) bool {
	d, err := time.Parse(time.DateOnly, day)
	return err == nil && d.Weekday() == time.Monday
}

func (s *server) tickMarket(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Ticks []struct {
			List   string  `json:"list"`
			ID     string  `json:"id"`
			Bought float64 `json:"bought"`
			On     string  `json:"on"`
		} `json:"ticks"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	if len(in.Ticks) == 0 || len(in.Ticks) > mostTicks {
		return invalid(fieldError{"ticks", "Send 1 to 500 ticks."})
	}
	for _, t := range in.Ticks {
		_, err := time.Parse(time.DateOnly, t.On)
		if !market.IsBig(t.List) && !isMonday(t.List) || t.ID == "" || t.Bought < 0 || t.Bought > 1e6 || err != nil {
			return invalid(fieldError{"ticks", "Give each tick a list (a Monday, two or month), an ID, how much was bought in all, and the day."})
		}
	}
	return s.changeMarket(w, r, u, func(m *market.Market) error {
		for _, t := range in.Ticks {
			// Something taken off the list meanwhile, or gone with a new release, must not stop the other ticks of a trip.
			if _, ok := m.Library.FindFood(t.ID); ok || m.HasExtra(t.ID) {
				m.Tick(t.List, t.ID, t.Bought, t.On)
			}
		}
		return nil
	})
}

func (s *server) addExtra(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		List     string `json:"list"`
		Name     string `json:"name"`
		Category string `json:"category"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	id, err := uuid.Parse(r.PathValue("id"))
	if err != nil {
		return notFound("Use a UUID for something you add.")
	}
	var wrong []fieldError
	if in.Name = strings.Join(strings.Fields(in.Name), " "); in.Name == "" || utf8.RuneCountInString(in.Name) > 60 {
		wrong = append(wrong, fieldError{"name", "Use a name of 1 to 60 letters."})
	}
	if !slices.Contains(categories, in.Category) {
		wrong = append(wrong, fieldError{"category", "Use a category of the foods in the library."})
	}
	if !market.IsBig(in.List) && (!isMonday(in.List) || in.List > training.AddDays(s.today(u), 7)) {
		wrong = append(wrong, fieldError{"list", "Use the Monday of this week or the next, two or month."})
	}
	if len(wrong) > 0 {
		return invalid(wrong...)
	}
	return s.changeMarket(w, r, u, func(m *market.Market) error {
		if !m.HasExtra(id.String()) && len(m.Extras) >= mostExtras {
			return problem{Status: http.StatusConflict, Code: "too_many", Title: "You have added 100 things already. Take some off first."}
		}
		m.Add(market.Extra{ID: id.String(), List: in.List, Name: in.Name, Category: in.Category})
		return nil
	})
}

func (s *server) removeExtra(w http.ResponseWriter, r *http.Request, u store.User) error {
	return s.changeMarket(w, r, u, func(m *market.Market) error {
		m.Remove(strings.ToLower(r.PathValue("id")))
		return nil
	})
}

func (s *server) setKeep(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in meals.Keeping
	if err := read(r, &in); err != nil {
		return err
	}
	return s.changeMarket(w, r, u, func(m *market.Market) error {
		f, ok := m.Library.FindFood(r.PathValue("food_id"))
		if !ok {
			return noFood
		}
		if !slices.Contains(m.Places(f), in.Place) {
			return invalid(fieldError{"place", "It can't be kept there. The freezer is only for kitchens that have one."})
		}
		if !m.Fits(f, in) {
			return invalid(fieldError{"days", "Use a number of days for that place. Raw fish and meat never keep longer than 2 days in the fridge."})
		}
		m.SetKeep(f, &in)
		return nil
	})
}

func (s *server) dropKeep(w http.ResponseWriter, r *http.Request, u store.User) error {
	return s.changeMarket(w, r, u, func(m *market.Market) error {
		f, ok := m.Library.FindFood(r.PathValue("food_id"))
		if !ok {
			return noFood
		}
		m.SetKeep(f, nil)
		return nil
	})
}

func (s *server) setHome(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Amount    *float64 `json:"amount"`
		EnoughFor *string  `json:"enough_for"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	if in.Amount == nil == (in.EnoughFor == nil) {
		return invalid(fieldError{"amount", "Send how much there is, or the list there is enough for."})
	}
	if in.Amount != nil && (*in.Amount < 0 || *in.Amount > 1e5) {
		return invalid(fieldError{"amount", "Use an amount from 0 to 100000."})
	}
	if in.EnoughFor != nil && !market.IsBig(*in.EnoughFor) && *in.EnoughFor != market.ThisWeek && *in.EnoughFor != market.NextWeek {
		return invalid(fieldError{"enough_for", "Use week, next, two or month."})
	}
	return s.changeMarket(w, r, u, func(m *market.Market) error {
		f, ok := m.Library.FindFood(r.PathValue("food_id"))
		if !ok {
			return noFood
		}
		if in.EnoughFor != nil {
			m.SetHome(f, m.EnoughFor(f, *in.EnoughFor))
		} else {
			m.SetHome(f, *in.Amount)
		}
		return nil
	})
}

func (s *server) dropHome(w http.ResponseWriter, r *http.Request, u store.User) error {
	return s.changeMarket(w, r, u, func(m *market.Market) error {
		m.DropHome(r.PathValue("food_id"))
		return nil
	})
}

func (s *server) setBasic(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Every json.RawMessage `json:"every_weeks"` // null isn't the same as nothing
	}
	if err := read(r, &in); err != nil {
		return err
	}
	var every *int
	if err := json.Unmarshal(in.Every, &every); err != nil || every != nil && !slices.Contains(basicWeeks, *every) {
		return invalid(fieldError{"every_weeks", "Use 1, 2, 4, 8 or 12 weeks, 0 when you don't buy it, or null to leave it to the app."})
	}
	return s.changeMarket(w, r, u, func(m *market.Market) error {
		f, ok := m.Library.FindFood(r.PathValue("food_id"))
		if !ok || f.UsualWeeks == 0 {
			return notFound("That isn't one of the kitchen basics.")
		}
		if every == nil {
			m.AnyBasic(f.ID)
		} else {
			m.SetBasic(f.ID, *every)
		}
		return nil
	})
}
