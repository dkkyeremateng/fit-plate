package meals

import (
	"math"
	"slices"

	"fitplate/internal/training"
)

// The limits of a daily target.
const (
	LeastKcal    = 1200
	LeastKcalMen = 1500
	MostKcal     = 4500
	LowBMI       = 18.5
	NearLowBMI   = 20   // nobody is helped to lose weight below this
	OldFrom      = 65   // from this age losing weight, low carb, keto and fasting need a clinician
	MostUnder    = 750  // the check-in never suggests eating this much less than someone uses
	kcalInKg     = 7700 // roughly, and only for a first week. Loss slows down as someone gets lighter
)

// Someone's goal for their weight.
const (
	Lose = "lose"
	Hold = "hold"
	Gain = "gain"
)

// Activities is how active someone is, and what their resting calories are multiplied by. Work, walking and housework count too.
var Activities = map[string]float64{"low": 1.2, "light": 1.375, "medium": 1.55, "high": 1.725}

// Grams of protein for each kg someone weighs: more for those who move more.
func usualProtein(activity string) float64 {
	if activity == "medium" || activity == "high" {
		return 1.4
	}
	return 1.2
}

// Reasons not to help someone eat less.
const (
	LowWeight     = "low_weight"      // their weight is low for their height
	NearLowWeight = "near_low_weight" // it is close to that
	Over65        = "over_65"
)

// NoLosing says why someone shouldn't be helped to lose weight, or nothing. A height or an age of 0 is not known.
func NoLosing(age int, kg, cm float64) string {
	switch {
	case cm > 0 && kg > 0 && BMI(kg, cm) < LowBMI:
		return LowWeight
	case cm > 0 && kg > 0 && BMI(kg, cm) < NearLowBMI:
		return NearLowWeight
	case age >= OldFrom:
		return Over65
	}
	return ""
}

// Body is what the calculator needs.
type Body struct {
	Male     bool
	Age      int
	HeightCm float64
	WeightKg float64
	Activity string
	Goal     string
	OwnFloor int // their own lowest. It only counts when it is higher
}

// Answer is a worked-out target.
type Answer struct {
	Need  int     // what they use in a day
	Kcal  int     // the target
	Floor int     // it never goes below this
	Rate  float64 // kg a week, less than zero when losing
}

// BMI is weight for height.
func BMI(kg, cm float64) float64 { return kg / (cm * cm / 10000) }

// Floor is the lowest daily target for someone.
func Floor(male bool, own int) int {
	if male {
		return max(LeastKcalMen, own)
	}
	return max(LeastKcal, own)
}

// Need is what someone uses in a day: resting calories by Mifflin-St Jeor, times activity.
func (b Body) Need() float64 {
	sex := -161.0
	if b.Male {
		sex = 5
	}
	return (10*b.WeightKg + 6.25*b.HeightCm - 5*float64(b.Age) + sex) * Activities[b.Activity]
}

func near50(x float64) int { return int(math.Round(x/50)) * 50 }

// WorkOut gives a daily target: what someone uses, with a small change for the goal. When they want to lose weight and
// shouldn't be helped to, why says so and there is no answer.
func WorkOut(b Body) (a Answer, why string) {
	if b.Goal == Lose {
		if why := NoLosing(b.Age, b.WeightKg, b.HeightCm); why != "" {
			return a, why
		}
	}
	need, change := b.Need(), 0.0
	switch {
	case b.Goal == Lose:
		change = -min(500, need*0.25)
	case b.Goal == Gain && BMI(b.WeightKg, b.HeightCm) < LowBMI:
		change = 300
	case b.Goal == Gain:
		change = 250
	}
	a.Need, a.Floor = near50(need), Floor(b.Male, b.OwnFloor)
	a.Kcal = min(MostKcal, max(a.Floor, near50(need+change)))
	a.Rate = math.Round((float64(a.Kcal)-need)*7/kcalInKg*100) / 100
	return a, ""
}

// Grams is what a day comes to on an eating plan. Protein uses the weight at BMI 25 for anyone heavier, and is at most
// 35% of the calories. Without a carb limit fat is 30%, the most the WHO advises.
func Grams(plans []string, kcal int, kg, cm float64, activity string) Nutrition {
	p, all := Combine(plans), float64(kcal)
	per := max(p.ProteinPer, usualProtein(activity))
	out := Nutrition{Kcal: all, Protein: min(per*min(kg, 25*cm*cm/10000), all*0.35/4), Carbs: p.Carbs}
	if p.Carbs == 0 {
		out.Carbs = (all*0.7 - out.Protein*4) / 4
	}
	out.Fat = (all - out.Protein*4 - out.Carbs*4) / 9
	return out
}

// Check-in states.
const (
	CheckCare    = "care"    // a health condition: only their clinician sets a target
	CheckNone    = "none"    // no target yet
	CheckLow     = "low"     // they want to lose weight and shouldn't be helped to. Why says the reason
	CheckWaiting = "waiting" // too soon after the last one
	CheckData    = "data"    // not enough weights
	CheckReady   = "ready"
)

// Past is the last time someone's target was set or kept.
type Past struct {
	On    string
	From  int
	To    int
	First bool
	Rate  float64 // the kg a week the check-in saw then
}

// Things a check-in found that a clinician should look at.
const (
	FastLoss      = "fast_loss"      // over 1 kg a week, twice running
	UnplannedLoss = "unplanned_loss" // 5% lighter within half a year without wanting to lose
)

// Watched is what the weekly check-in looks at. A need, an age or a height of 0 is not known.
type Watched struct {
	Today      string
	Goal       string
	Kcal       int // 0 is no target
	Floor      int
	Need       float64
	Age        int
	HeightCm   float64
	CarbsSince string // when low carb or keto started. Empty: not on it
	Last       *Past
	Weights    []training.DayWeight // half a year of them
}

// CheckIn compares this week's average weight with two weeks ago.
type CheckIn struct {
	State   string
	Due     string  // the next one, when waiting
	Recent  int     // days weighed in the last 7
	Earlier int     // and in the 7 days two weeks ago
	Rate    float64 // kg a week
	From    int
	To      int
	Why     string // for CheckLow
	See     string // what a clinician should look at
}

// Someone who starts low carb loses water first. The check-in looks back three weeks, so it waits until that is over.
const carbsSettle = 28

// WeeklyCheckIn suggests a small change to a target. Nothing changes until they accept it.
func WeeklyCheckIn(w Watched) CheckIn {
	if w.Kcal == 0 {
		return CheckIn{State: CheckNone}
	}
	average := func(end string) (kg float64, days int) {
		from := training.AddDays(end, -6)
		for _, x := range w.Weights {
			if x.Date >= from && x.Date <= end {
				kg, days = kg+x.Kg, days+1
			}
		}
		return kg / float64(max(1, days)), days
	}
	now, recent := average(w.Today)
	then, earlier := average(training.AddDays(w.Today, -14))
	out := CheckIn{State: CheckWaiting, Recent: recent, Earlier: earlier, From: w.Kcal, To: w.Kcal}
	if w.Goal != Lose && recent >= 3 {
		for _, x := range w.Weights {
			if was, days := average(x.Date); days >= 3 && x.Date > training.AddDays(w.Today, -183) && now <= was*0.95 {
				out.See = UnplannedLoss
			}
		}
	}
	// After a change, wait two weeks so the weight shows it.
	if w.Last != nil {
		wait := 14
		if w.Last.From == w.Last.To && !w.Last.First {
			wait = 7
		}
		out.Due = training.AddDays(w.Last.On, wait)
	}
	if w.CarbsSince != "" {
		out.Due = max(out.Due, training.AddDays(w.CarbsSince, carbsSettle))
	}
	if w.Today < out.Due {
		return out
	}
	out.Due = ""
	if recent < 3 || earlier < 3 {
		out.State = CheckData
		return out
	}
	noLosing := NoLosing(w.Age, now, w.HeightCm)
	if w.Goal == Lose && noLosing != "" {
		out.State, out.Why = CheckLow, noLosing
		return out
	}
	rate := (now - then) / 2
	out.State, out.Rate = CheckReady, math.Round(rate*100)/100
	change := 0
	switch {
	case w.Goal == Hold && rate < -0.25:
		change = 100
	case w.Goal == Hold && rate > 0.25:
		change = -100
	case w.Goal == Gain && rate < -0.25:
		change = 200
	case w.Goal == Gain && rate < 0.1:
		change = 100
	case w.Goal == Gain && rate > 0.4:
		change = -100
	case w.Goal == Lose && rate < -1:
		change = 200
	case w.Goal == Lose && rate < -0.75:
		change = 100
	case w.Goal == Lose && rate > -0.25:
		change = -100
	}
	if rate < -1 && w.Last != nil && w.Last.Rate < -1 {
		out.See = FastLoss
	}
	least := w.Floor
	if change < 0 {
		least = max(least, near50(w.Need-MostUnder))
		if noLosing != "" {
			least = w.Kcal
		}
		least = min(least, w.Kcal) // a cut that isn't allowed leaves the target alone
	}
	out.To = max(least, min(MostKcal, w.Kcal+change))
	return out
}

// Fast is a daily fast someone can choose. Longer ones are left out on purpose.
type Fast struct {
	Hours  int    `json:"hours"`
	About  string `json:"about"`
	Eat    int    `json:"eating_hours"`
	From   int    `json:"from_minute"` // the suggested start
	Fits   int    `json:"meals_that_fit"`
	Strict bool   `json:"strict"` // not with low carb or keto, or to lose weight
}

var fasts = []Fast{
	{12, "Eat within 12 hours. Mostly overnight, and the easiest start.", 12, 7 * 60, 6, false},
	{14, "Eat within 10 hours.", 10, 9 * 60, 5, false},
	{16, "Eat within 8 hours. Usually two meals and a snack.", 8, 12 * 60, 3, false},
	{20, "Eat within 4 hours. Two meals close together, and the hardest to keep up. Studies found it no better than a shorter fast.", 4, 16 * 60, 2, true},
}

// Fasts lists the daily fasts.
func Fasts() []Fast { return fasts }

// FindFast finds a daily fast.
func FindFast(hours int) (Fast, bool) {
	i := slices.IndexFunc(fasts, func(f Fast) bool { return f.Hours == hours })
	if i < 0 {
		return Fast{}, false
	}
	return fasts[i], true
}
