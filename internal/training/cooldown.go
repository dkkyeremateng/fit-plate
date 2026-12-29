package training

import (
	"cmp"
	"slices"
)

// Stretch is one stretch of the cool-down.
type Stretch struct {
	Move        string `json:"move"`
	Name        string `json:"name"`
	Seconds     int    `json:"seconds"`  // for each side, when it has sides
	PerSide     string `json:"per_side"` // "leg", "arm" or empty
	Muscle      string `json:"muscle"`
	LeaveOutTag string `json:"leave_out_tag"`
	Tip         string `json:"tip"`
}

func (s Stretch) length() int {
	if s.PerSide != "" {
		return s.Seconds * 2
	}
	return s.Seconds
}

const coolDownSeconds = 180

// Stretches lists every stretch, in the order to do them.
func Stretches() []Stretch { return built.CoolDown }

// CoolDown picks the stretches for one workout. The muscles it works most come first, for as long as there is time.
func CoolDown(workout []Exercise, leaveOut []string) []Stretch {
	worked := map[string]float64{}
	for _, e := range workout {
		for _, m := range e.Muscles {
			worked[m.Muscle] += m.Sets * float64(e.Sets)
		}
	}
	byWork := slices.DeleteFunc(slices.Clone(built.CoolDown), func(s Stretch) bool { return worked[s.Muscle] == 0 || slices.Contains(leaveOut, s.LeaveOutTag) })
	slices.SortStableFunc(byWork, func(a, b Stretch) int { return cmp.Compare(worked[b.Muscle], worked[a.Muscle]) })
	left, chosen := coolDownSeconds, map[string]bool{}
	for _, s := range byWork {
		if s.length() <= left {
			chosen[s.Move], left = true, left-s.length()
		}
	}
	return slices.DeleteFunc(slices.Clone(built.CoolDown), func(s Stretch) bool { return !chosen[s.Move] })
}
