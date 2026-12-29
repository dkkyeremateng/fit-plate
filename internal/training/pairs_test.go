package training

import "testing"

func TestWhatGoesBackToBack(t *testing.T) {
	plates, fixed := Gear{}, Gear{Dumbbells: []float64{5, 10}}
	plates.UsePlates(HomeSet())
	for _, c := range []struct {
		a, b           string
		kgA, kgB       []float64
		easy           bool
		fixed, homeSet bool
		why            string
	}{
		{"floor_press", "single_arm_row", []float64{10, 10}, []float64{10, 10}, false, true, true, "opposite muscles at the same weight"},
		{"floor_press", "single_arm_row", []float64{7.5, 7.5}, []float64{10, 10}, false, true, false, "plates to change after every set"},
		{"floor_press", "single_arm_row", []float64{10, 10}, []float64{10, 12}, false, true, false, "plates to change for the last set"},
		{"floor_press", "single_arm_row", []float64{10, 10}, []float64{10, 10}, true, true, false, "an easy set between the two"},
		{"single_arm_row", "plank_deadbug", []float64{10}, []float64{0}, true, true, true, "nothing to load for the second"},
		{"goblet_squat", "rdl", []float64{10}, []float64{10}, false, false, false, "both are heavy work for the glutes"},
		{"push_up", "close_push_up", []float64{0}, []float64{0}, false, false, false, "the same muscles"},
	} {
		a, b := exercises[c.a], exercises[c.b]
		if got := fixed.CanPair(a, b, c.kgA, c.kgB, c.easy); got != c.fixed {
			t.Errorf("%s with %s and fixed weights is %v: %s", c.a, c.b, got, c.why)
		}
		if got := plates.CanPair(a, b, c.kgA, c.kgB, c.easy); got != c.homeSet {
			t.Errorf("%s with %s and plates is %v: %s", c.a, c.b, got, c.why)
		}
	}
}
