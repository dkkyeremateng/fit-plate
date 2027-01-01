package httpapi

import (
	"fmt"
	"math"
	"net/http"
	"slices"
	"strings"
	"time"
	"unicode"

	"fitplate/internal/draw"
	"fitplate/internal/store"
	"fitplate/internal/training"
)

var experiences = []string{"new", "some", "regular"}

type userReply struct {
	ID         string          `json:"id"`
	Name       string          `json:"name"`
	Email      string          `json:"email"`
	Timezone   string          `json:"timezone"`
	Experience string          `json:"experience"`
	WarmUp     bool            `json:"warm_up"`
	Follow     bool            `json:"follow_along"`
	Voice      bool            `json:"voice"`
	Pair       bool            `json:"pair_exercises"`
	CoolDown   bool            `json:"cool_down"`
	Countdowns map[string]*int `json:"countdowns"`
	SetUp      bool            `json:"set_up"`
	CanInvite  bool            `json:"can_invite"`
	CanReview  bool            `json:"can_review"`
	DrawWith   *string         `json:"draw_with"`
	Drawer     *string         `json:"drawing_service"`
	LookWith   *string         `json:"estimate_with"`
	Looker     *string         `json:"estimate_service"`
}

// countdowns are the ones people can change, and how short and long each can be in seconds.
var countdowns = []struct {
	name        string
	least, most int
}{{"rest", 10, 300}, {"swap", 5, 120}, {"plates", 0, 180}, {"start", 10, 180}, {"warm_up", 5, 30}, {"side", 5, 60}, {"rep", 0, 5}, {"pair", 5, 120}}

func (s *server) replyUser(u store.User) userReply {
	out := userReply{u.ID, u.Name, u.Email, u.Timezone, experiences[u.Experience], u.WarmUp, u.FollowAlong, u.Voice, u.PairExercises, u.CoolDown, map[string]*int{}, u.SetUp, u.CanInvite, u.CanReview, u.DrawWith, s.drawingService(u), u.EstimateWith, s.estimateService(u)}
	for _, c := range countdowns {
		out.Countdowns[c.name] = nil
		if sec, ok := u.Countdowns[c.name]; ok {
			out.Countdowns[c.name] = &sec
		}
	}
	return out
}

func (s *server) getMe(w http.ResponseWriter, _ *http.Request, u store.User) error {
	return reply(w, s.replyUser(u))
}

// CheckName tidies a name and says what is wrong with it, or nothing.
func CheckName(name string) (string, string) {
	name = strings.TrimSpace(name)
	if n := len([]rune(name)); n < 1 || n > 40 || strings.ContainsFunc(name, unicode.IsControl) {
		return name, "Use 1 to 40 characters."
	}
	return name, ""
}

// CheckTimezone says what is wrong with a time zone name, or nothing.
func CheckTimezone(name string) string {
	if _, err := time.LoadLocation(name); err != nil || name == "" || name == "Local" {
		return "Use a time zone name such as Africa/Accra."
	}
	return ""
}

func (s *server) updateMe(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Name       *string         `json:"name"`
		Timezone   *string         `json:"timezone"`
		Experience *string         `json:"experience"`
		WarmUp     *bool           `json:"warm_up"`
		Follow     *bool           `json:"follow_along"`
		Voice      *bool           `json:"voice"`
		Pair       *bool           `json:"pair_exercises"`
		CoolDown   *bool           `json:"cool_down"`
		DrawWith   *string         `json:"draw_with"`
		LookWith   *string         `json:"estimate_with"`
		Countdowns map[string]*int `json:"countdowns"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	u, err := s.store.ChangeProfile(r.Context(), u.ID, func(u *store.User) error {
		var wrong []fieldError
		check := func(field, why string) {
			if why != "" {
				wrong = append(wrong, fieldError{field, why})
			}
		}
		if in.Name != nil {
			name, why := CheckName(*in.Name)
			u.Name = name
			check("name", why)
		}
		if in.Timezone != nil {
			u.Timezone = *in.Timezone
			check("timezone", CheckTimezone(u.Timezone))
		}
		if in.Experience != nil {
			if u.Experience = slices.Index(experiences, *in.Experience); u.Experience < 0 {
				check("experience", "Use new, some or regular.")
			}
		}
		if in.WarmUp != nil {
			u.WarmUp = *in.WarmUp
		}
		if in.Follow != nil {
			u.FollowAlong = *in.Follow
		}
		if in.Voice != nil {
			u.Voice = *in.Voice
		}
		if in.Pair != nil {
			u.PairExercises = *in.Pair
		}
		if in.CoolDown != nil {
			u.CoolDown = *in.CoolDown
		}
		agreed := func(to *string) bool { return *to == store.NoDrawings || slices.Contains(draw.Services, *to) }
		if in.DrawWith != nil {
			if u.DrawWith = in.DrawWith; !agreed(in.DrawWith) {
				check("draw_with", "Use the picture service they agreed to, or no.")
			}
		}
		if in.LookWith != nil {
			if u.EstimateWith = in.LookWith; !agreed(in.LookWith) {
				check("estimate_with", "Use the picture service they agreed to, or no.")
			}
		}
		for _, c := range countdowns {
			sec, sent := in.Countdowns[c.name]
			delete(in.Countdowns, c.name)
			switch {
			case !sent:
			case sec == nil:
				delete(u.Countdowns, c.name)
			case *sec < c.least || *sec > c.most:
				check("countdowns."+c.name, fmt.Sprintf("Use a whole number from %d to %d, or null for the usual time.", c.least, c.most))
			default:
				u.Countdowns[c.name] = *sec
			}
		}
		for name := range in.Countdowns {
			check("countdowns."+name, "There is no countdown with that name.")
		}
		if len(wrong) > 0 {
			return invalid(wrong...)
		}
		return nil
	})
	if err != nil {
		return err
	}
	return reply(w, s.replyUser(u))
}

type plateJSON struct {
	Kg       float64 `json:"plate_kg"`
	Quantity int     `json:"quantity"`
}

type plateSetJSON struct {
	BarKg     float64     `json:"bar_kg"`
	MaxPerEnd int         `json:"max_per_end"`
	Plates    []plateJSON `json:"plates"`
}

type loadJSON struct {
	Kg  float64   `json:"weight_kg"`
	End []float64 `json:"end"`
}

type equipmentReply struct {
	Items       []string      `json:"items"`
	Dumbbells   []float64     `json:"dumbbell_weights_kg"`
	Plates      *plateSetJSON `json:"plates"`
	Kettlebells []float64     `json:"kettlebell_weights_kg"`
	Loads       []loadJSON    `json:"plate_loads"`
}

func replyGear(g training.Gear) equipmentReply {
	out := equipmentReply{Items: g.Items, Dumbbells: g.Dumbbells, Kettlebells: g.Kettlebells, Loads: []loadJSON{}}
	if g.Plates != nil {
		out.Plates = &plateSetJSON{BarKg: g.Plates.BarKg, MaxPerEnd: g.Plates.MaxPerEnd}
		for _, p := range g.Plates.Plates {
			out.Plates.Plates = append(out.Plates.Plates, plateJSON{p.Kg, p.Quantity})
		}
		for _, l := range g.Loads() {
			out.Loads = append(out.Loads, loadJSON{l.Kg, l.End})
		}
	}
	return out
}

func (s *server) getEquipment(w http.ResponseWriter, r *http.Request, u store.User) error {
	g, err := s.store.Gear(r.Context(), u.ID)
	if err != nil {
		return err
	}
	return reply(w, replyGear(g))
}

func (s *server) setEquipment(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Items       []string      `json:"items"`
		Dumbbells   []float64     `json:"dumbbell_weights_kg"`
		Plates      *plateSetJSON `json:"plates"`
		Kettlebells []float64     `json:"kettlebell_weights_kg"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	var wrong []fieldError
	bad := func(field, why string) { wrong = append(wrong, fieldError{field, why}) }
	if in.Items == nil {
		bad("items", "Say what you have. Use an empty list for nothing.")
	}
	g := training.Gear{}
	for i, id := range in.Items {
		known := slices.ContainsFunc(training.EquipmentItems(), func(e training.EquipmentItem) bool { return e.ID == id })
		if !known || slices.Contains(g.Items, id) {
			bad(fmt.Sprintf("items[%d]", i), "This isn't on the list, or is there twice.")
		}
		g.Items = append(g.Items, id)
	}
	weights := func(field string, list []float64, least float64, most int) []float64 {
		var out []float64
		if len(list) > most {
			bad(field, fmt.Sprintf("List at most %d weights.", most))
		}
		for i, kg := range list {
			if kg = cents(kg); kg < least || kg > 100 {
				bad(fmt.Sprintf("%s[%d]", field, i), fmt.Sprintf("Use a weight from %v to 100 kg.", least))
			}
			out = append(out, kg)
		}
		slices.Sort(out)
		return slices.Compact(out)
	}
	g.Dumbbells = weights("dumbbell_weights_kg", in.Dumbbells, 0.5, 60)
	g.Kettlebells = weights("kettlebell_weights_kg", in.Kettlebells, 1, 30)
	if p := in.Plates; p != nil {
		set := training.PlateSet{BarKg: cents(p.BarKg), MaxPerEnd: p.MaxPerEnd}
		if len(in.Dumbbells) > 0 {
			bad("dumbbell_weights_kg", "Leave this out with plates. It is worked out from them.")
		}
		if set.BarKg < 0 || set.BarKg > 20 {
			bad("plates.bar_kg", "Use a weight from 0 to 20 kg.")
		}
		if set.MaxPerEnd < 1 || set.MaxPerEnd > 8 {
			bad("plates.max_per_end", "Use a number from 1 to 8.")
		}
		if len(p.Plates) < 1 || len(p.Plates) > 10 {
			bad("plates.plates", "List 1 to 10 sizes of plate.")
		}
		pairs := false // at least one size with a plate for each of the four ends
		for i, x := range p.Plates {
			kg := cents(x.Kg)
			if kg < 0.25 || kg > 50 || x.Quantity < 1 || x.Quantity > 64 || slices.ContainsFunc(set.Plates, func(had training.Plates) bool { return had.Kg == kg }) {
				bad(fmt.Sprintf("plates.plates[%d]", i), "Use a size from 0.25 to 50 kg, 1 to 64 of them, and list each size once.")
			}
			pairs = pairs || x.Quantity >= 4
			set.Plates = append(set.Plates, training.Plates{Kg: kg, Quantity: x.Quantity})
		}
		if len(wrong) == 0 && !pairs {
			bad("plates.plates", "To load two dumbbells the same, you need at least 4 plates of one size.")
		}
		if len(wrong) == 0 {
			g.UsePlates(set)
		}
	}
	if len(wrong) > 0 {
		return invalid(wrong...)
	}
	me, err := s.lifter(r.Context(), u)
	if err != nil {
		return err
	}
	keep := training.SamePlates(me.record.Plan, me.record.Swaps, me.gear, g, u.Experience, me.record.History, me.record.Answers)
	if err := s.store.SetGear(r.Context(), u.ID, g, keep...); err != nil {
		return err
	}
	return s.getEquipment(w, r, u)
}

// cents rounds a weight to 10 g, so the same weight always compares equal.
func cents(kg float64) float64 { return math.Round(kg*100) / 100 }
