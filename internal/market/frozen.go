package market

import (
	"slices"

	"fitplate/internal/meals"
	"fitplate/internal/training"
)

// Before is what the cooking of one day needs done the evening before.
func (m *Market) Before(day string) (thaw, soak []meals.Food) {
	needs := m.whole(day)
	for _, f := range m.Library.Foods {
		if needs[f.ID] <= 0 {
			continue
		}
		if m.isFrozen(f, day) {
			thaw = append(thaw, f)
		}
		if f.Soak != "" {
			soak = append(soak, f)
		}
	}
	return thaw, soak
}

// isFrozen says if they have raw fish or meat that is in the freezer by a day. What was bought in the last days before it
// was kept out, and what nobody ticked or counted may not be there at all.
func (m *Market) isFrozen(f meals.Food, day string) bool {
	if keep, _ := m.keepOf(f); f.Raw == "" || keep.Place != Freezer {
		return false
	}
	var bought []string
	for _, monday := range []string{m.monday(), m.next()} {
		bought = append(bought, m.Weeks[monday][f.ID].On)
	}
	for _, b := range bigs {
		bought = append(bought, m.boughtBig(b.ID, day)[f.ID].On)
	}
	if m.homeAt(f, day) > 0 {
		bought = append(bought, m.Home[f.ID].On)
	}
	on := slices.Max(bought)
	return on != "" && training.AddDays(on, coldDays) < day
}
