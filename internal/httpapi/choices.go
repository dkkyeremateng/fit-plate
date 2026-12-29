package httpapi

import (
	"net/http"
	"slices"
	"strings"
	"unicode/utf8"

	"fitplate/internal/store"
	"fitplate/internal/training"
)

const longestNote = 200

type choiceReply struct {
	ExerciseID string `json:"exercise_id"`
	Hidden     bool   `json:"hidden"`
	Note       string `json:"note"`
}

type replacedReply struct {
	Label      string `json:"label"`
	ExerciseID string `json:"exercise_id"`
	Use        string `json:"use"`
}

// getChoices lists what someone said about exercises. Only they ever see it: a reason to avoid one can be about their health.
func (s *server) getChoices(w http.ResponseWriter, r *http.Request, u store.User) error {
	list, err := s.store.ExerciseChoices(r.Context(), u.ID)
	if err != nil {
		return err
	}
	out := struct {
		Exercises []choiceReply `json:"exercises"`
	}{Exercises: []choiceReply{}}
	for _, c := range list {
		out.Exercises = append(out.Exercises, choiceReply(c))
	}
	return reply(w, out)
}

func (s *server) setChoice(w http.ResponseWriter, r *http.Request, u store.User) error {
	e, err := findExercise(r)
	if err != nil {
		return err
	}
	var in struct {
		Hidden *bool   `json:"hidden"`
		Note   *string `json:"note"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	if in.Hidden == nil && in.Note == nil {
		return badRequest("Send hidden, a note, or both.")
	}
	if in.Note != nil {
		note := strings.TrimSpace(*in.Note)
		if utf8.RuneCountInString(note) > longestNote {
			return invalid(fieldError{"note", "Use at most 200 characters."})
		}
		in.Note = &note
	}
	out := struct {
		Exercise choiceReply     `json:"exercise"`
		Replaced []replacedReply `json:"replaced"`
	}{Exercise: choiceReply{ExerciseID: e.ID}, Replaced: []replacedReply{}}
	var swaps training.Swaps
	if in.Hidden != nil && *in.Hidden {
		me, err := s.lifter(r.Context(), u)
		if err != nil {
			return err
		}
		plan, gear := me.record.Plan, me.gear
		gear.Items = me.planItems(plan.BodyweightOnly)
		plan.Hidden = append(slices.Clone(plan.Hidden), e.ID)
		var changed []training.Replaced
		var stuck []string
		swaps, changed, stuck = plan.WithoutHidden(me.record.Swaps, gear, u.Experience)
		if slices.Contains(stuck, e.ID) {
			return problem{Status: http.StatusConflict, Code: "nothing_instead", Title: "Nothing else you can do takes its place. Take it out of your workouts first, then hide it."}
		}
		for _, x := range changed {
			out.Replaced = append(out.Replaced, replacedReply(x))
		}
	}
	if err := s.store.SetExerciseChoice(r.Context(), u.ID, e.ID, in.Hidden, in.Note, swaps); err != nil {
		return err
	}
	list, err := s.store.ExerciseChoices(r.Context(), u.ID)
	if err != nil {
		return err
	}
	for _, c := range list {
		if c.ExerciseID == e.ID {
			out.Exercise = choiceReply(c)
		}
	}
	return reply(w, out)
}
