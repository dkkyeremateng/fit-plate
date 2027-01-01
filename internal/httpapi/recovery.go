package httpapi

import (
	"net/http"
	"slices"
	"time"

	"fitplate/internal/store"
	"fitplate/internal/training"
)

// recoveryDays is how far back recovery goes: a week on the screen, also on a phone that was offline a few days.
const recoveryDays = 14

var feelings = []string{"tired", "all_right", "fresh"}

type recoveryReply struct {
	On        string         `json:"logged_on"`
	Sleep     *int           `json:"sleep_hours"`
	Feels     *string        `json:"feels"`
	Sore      map[string]int `json:"sore"`
	Stretch   *int           `json:"stretch_minutes"`
	EasyMoves *int           `json:"easy_moves_minutes"`
	RestDay   bool           `json:"rest_day"`
	TrainAt   *int           `json:"train_at"`
}

// getRecovery lists someone's own days. There is no way to ask for a partner's: sleep and soreness are health details.
func (s *server) getRecovery(w http.ResponseWriter, r *http.Request, u store.User) error {
	list, err := s.store.Recovery(r.Context(), u.ID, training.AddDays(s.today(u), -recoveryDays))
	if err != nil {
		return err
	}
	joined, err := s.store.Joined(r.Context(), u.ID)
	if err != nil {
		return err
	}
	out := struct {
		Joined string          `json:"joined_on"`
		Days   []recoveryReply `json:"days"`
	}{joined.In(u.Location()).Format(time.DateOnly), []recoveryReply{}}
	for _, d := range list {
		out.Days = append(out.Days, recoveryReply{d.Date, d.SleepHours, d.Feels, d.Sore, d.Stretch, d.EasyMoves, *d.RestDay, d.TrainAt})
	}
	return reply(w, out)
}

func (s *server) changeRecovery(w http.ResponseWriter, r *http.Request, u store.User) error {
	day, err := s.day(r, u)
	if err != nil {
		return err
	}
	var in struct {
		Sleep     *int           `json:"sleep_hours"`
		Feels     *string        `json:"feels"`
		Sore      map[string]int `json:"sore"`
		Stretch   *int           `json:"stretch_minutes"`
		EasyMoves *int           `json:"easy_moves_minutes"`
		RestDay   *bool          `json:"rest_day"`
		TrainAt   *int           `json:"train_at"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	var wrong []fieldError
	check := func(ok bool, field, why string) {
		if !ok {
			wrong = append(wrong, fieldError{field, why})
		}
	}
	check(in.Sleep == nil || *in.Sleep >= 5 && *in.Sleep <= 9, "sleep_hours", "Use 5 to 9. 5 means five or less, 9 means nine or more.")
	check(in.Feels == nil || slices.Contains(feelings, *in.Feels), "feels", "Use tired, all_right or fresh.")
	check(in.Stretch == nil || *in.Stretch >= 1 && *in.Stretch <= 60, "stretch_minutes", "Use 1 to 60 minutes.")
	check(in.EasyMoves == nil || *in.EasyMoves >= 1 && *in.EasyMoves <= 60, "easy_moves_minutes", "Use 1 to 60 minutes.")
	check(in.TrainAt == nil || *in.TrainAt >= 0 && *in.TrainAt < 24*60, "train_at", "Use minutes after midnight, from 0 to 1439.")
	for muscle, level := range in.Sore {
		check(slices.ContainsFunc(training.Muscles(), func(m training.Muscle) bool { return m.ID == muscle }) && level >= 0 && level <= 2, "sore", "Use the muscles in the catalogue, each with 0, 1 or 2.")
	}
	if len(wrong) > 0 {
		return invalid(wrong...)
	}
	if in.Sleep == nil && in.Feels == nil && len(in.Sore) == 0 && in.Stretch == nil && in.EasyMoves == nil && in.RestDay == nil && in.TrainAt == nil {
		return badRequest("Send at least one thing to save.")
	}
	if err := s.store.ChangeRecovery(r.Context(), u, store.RecoveryDay{Date: day, SleepHours: in.Sleep, Feels: in.Feels, Sore: in.Sore, Stretch: in.Stretch, EasyMoves: in.EasyMoves, RestDay: in.RestDay, TrainAt: in.TrainAt}); err != nil {
		return err
	}
	return noContent(w)
}
