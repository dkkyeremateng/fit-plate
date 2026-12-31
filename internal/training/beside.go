package training

import "slices"

// needsKit reports whether an exercise needs more than a chair, which every home has.
func needsKit(e Exercise) bool {
	return slices.ContainsFunc(e.Equipment, func(item string) bool { return item != "chair" })
}

// NoKit reports whether someone has nothing to train with but a chair.
func (g Gear) NoKit() bool {
	return !slices.ContainsFunc(g.Items, func(item string) bool { return item != "chair" })
}

// Instead gives what someone does while the person next to them does lead, when only one of the two trains with equipment.
// It is for the same movement: from their own workouts first, then the best that can take the place of lead. g has only the
// equipment they use, and busy is what they do in the rest of this workout. It gives lead itself when nothing else fits.
func (p Plan) Instead(lead Exercise, label string, swaps Swaps, g Gear, level int, busy []string) Exercise {
	can := func(e Exercise) bool {
		return len(g.Missing(e)) == 0 && !p.refuses(e) && !slices.Contains(busy, e.ID)
	}
	var own []Exercise
	for _, l := range []string{label, OtherLabel(label)} {
		_, doing := p.Workout(l, swaps)
		own = append(own, doing...)
	}
	pick := func(fits func(e Exercise) bool) (Exercise, bool) {
		i := slices.IndexFunc(own, func(e Exercise) bool { return can(e) && fits(e) })
		if i < 0 {
			return Exercise{}, false
		}
		return exercises[own[i].ID], true
	}
	same := func(e Exercise) bool { return e.Movement == lead.Movement }
	if len(g.Missing(lead)) == 0 { // they could do it too, but they train with equipment
		if e, ok := pick(func(e Exercise) bool { return same(e) && needsKit(e) }); ok && !needsKit(lead) {
			return e
		}
		return lead
	}
	if e, ok := pick(same); ok {
		return e
	}
	taken := make([]Exercise, len(busy))
	for i, id := range busy {
		taken[i] = exercises[id]
	}
	if others := g.Alternatives(lead, level, p.PlanInputs, taken); len(others) > 0 {
		return exercises[others[0].ExerciseID]
	}
	if e, ok := pick(func(Exercise) bool { return true }); ok {
		return e
	}
	return lead
}
