package httpapi

import (
	"crypto/rand"
	"errors"
	"net/http"
	"strings"
	"time"

	"fitplate/internal/store"
	"fitplate/internal/training"
)

const (
	inviteLasts = 7 * 24 * time.Hour
	codeLetters = "ABCDEFGHJKMNPQRSTUVWXYZ23456789" // nothing that looks like something else, such as O and 0
	codeLength  = 8
)

var (
	noPartner     = notFound("You aren't linked with anyone.")
	alreadyLinked = problem{Status: http.StatusConflict, Code: "already_linked", Title: "One of you already has a partner. Unlink first to link with someone else."}
	badInvite     = problem{Status: http.StatusNotFound, Code: "invite_not_found", Title: "That code doesn't work. It may be used or older than 7 days. Check it with your partner, or ask for a new one."}
	notShared     = problem{Status: http.StatusForbidden, Code: "not_shared", Title: "Your partner isn't sharing this."}
)

type sharingJSON struct {
	Workouts bool `json:"workouts"`
	Weight   bool `json:"weight"`
	Waist    bool `json:"waist"`
	Meals    bool `json:"meals"`
	LogForMe bool `json:"log_for_me"`
}

type sharingInput struct {
	Workouts *bool `json:"workouts"`
	Weight   *bool `json:"weight"`
	Waist    *bool `json:"waist"` // apps from before it don't send this one or the next, and then they aren't shared
	Meals    *bool `json:"meals"`
	LogForMe *bool `json:"log_for_me"`
}

// check wants every switch, so nothing is shared by leaving one out.
func (in sharingInput) check() (store.Sharing, error) {
	if in.Workouts == nil || in.Weight == nil || in.LogForMe == nil {
		return store.Sharing{}, invalid(fieldError{"sharing", "Say yes or no for workouts, weight and log_for_me."})
	}
	return store.Sharing{Workouts: *in.Workouts, Weight: *in.Weight, Waist: in.Waist != nil && *in.Waist, Meals: in.Meals != nil && *in.Meals, LogForMe: *in.LogForMe}, nil
}

func (s *server) getPartner(w http.ResponseWriter, r *http.Request, u store.User) error {
	type shares struct {
		Workouts bool `json:"workouts"`
		Weight   bool `json:"weight"`
		Waist    bool `json:"waist"`
		Meals    bool `json:"meals"`
	}
	type partnerReply struct {
		UserID           string `json:"user_id"`
		Name             string `json:"name"`
		LinkedOn         string `json:"linked_on"`
		CanLogForThem    bool   `json:"can_log_for_them"`
		TheyCanLogForYou bool   `json:"they_can_log_for_you"`
		Shares           shares `json:"shares"`
	}
	type inviteReply struct {
		Expires time.Time `json:"expires_at"`
	}
	out := struct {
		Partner *partnerReply `json:"partner"`
		Sharing *sharingJSON  `json:"sharing"`
		Invite  *inviteReply  `json:"invite"`
	}{}
	p, err := s.store.Partner(r.Context(), u.ID)
	switch {
	case err == nil:
		out.Partner = &partnerReply{p.User.ID, p.User.Name, p.LinkedAt.In(u.Location()).Format(time.DateOnly), p.CanLogForThem, p.TheyCanLogForYou, shares{p.Theirs.Workouts, p.Theirs.Weight, p.Theirs.Waist, p.Theirs.Meals}}
		if p.Mine != nil {
			mine := sharingJSON(*p.Mine)
			out.Sharing = &mine
		}
	case errors.Is(err, store.ErrNotFound):
		ends, err := s.store.InviteEnds(r.Context(), u.ID)
		if err != nil {
			return err
		}
		if ends != nil {
			out.Invite = &inviteReply{*ends}
		}
	default:
		return err
	}
	return reply(w, out)
}

func (s *server) setSharing(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in sharingInput
	if err := read(r, &in); err != nil {
		return err
	}
	x, err := in.check()
	if err != nil {
		return err
	}
	if err := s.store.SetSharing(r.Context(), u.ID, x); errors.Is(err, store.ErrNotFound) {
		return noPartner
	} else if err != nil {
		return err
	}
	return s.getPartner(w, r, u)
}

func (s *server) unlink(w http.ResponseWriter, r *http.Request, u store.User) error {
	if err := s.store.Unlink(r.Context(), u.ID); err != nil && !errors.Is(err, store.ErrNotFound) {
		return err
	}
	return noContent(w)
}

/* ---- Invites ---- */

func newCode() string {
	raw := make([]byte, 0, codeLength)
	for len(raw) < codeLength {
		var b [1]byte
		_, _ = rand.Read(b[:])                            // never fails
		if n := int(b[0]); n < 256-256%len(codeLetters) { // so every letter is as likely
			raw = append(raw, codeLetters[n%len(codeLetters)])
		}
	}
	return string(raw[:4]) + "-" + string(raw[4:])
}

// codeHash ignores how a code was typed: small letters, spaces and dashes.
func codeHash(code string) []byte {
	return tokenHash("invite " + strings.Map(func(c rune) rune {
		if strings.ContainsRune(codeLetters, c) {
			return c
		}
		return -1
	}, strings.ToUpper(code)))
}

func (s *server) invite(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Sharing sharingInput `json:"sharing"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	x, err := in.Sharing.check()
	if err != nil {
		return err
	}
	code, ends := newCode(), s.store.Now().Add(inviteLasts).UTC().Truncate(time.Second)
	if err := s.store.AddInvite(r.Context(), u.ID, codeHash(code), ends, x); errors.Is(err, store.ErrTaken) {
		return alreadyLinked
	} else if err != nil {
		return err
	}
	return reply(w, map[string]any{"code": code, "expires_at": ends})
}

func (s *server) cancelInvite(w http.ResponseWriter, r *http.Request, u store.User) error {
	if err := s.store.CancelInvite(r.Context(), u.ID); err != nil {
		return err
	}
	return noContent(w)
}

// guessing slows down someone trying codes.
func (s *server) guessing(w http.ResponseWriter, r *http.Request, u store.User) error {
	return s.tooMany(w, map[string]int{"code " + u.ID: 20, "code from " + s.address(r): 40})
}

func (s *server) checkInvite(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Code string `json:"code"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	if err := s.guessing(w, r, u); err != nil {
		return err
	}
	x, err := s.store.Invite(r.Context(), codeHash(in.Code))
	if errors.Is(err, store.ErrNotFound) {
		return badInvite
	} else if err != nil {
		return err
	}
	if x.From.ID == u.ID {
		return problem{Status: http.StatusConflict, Code: "own_invite", Title: "This is your own code. Your partner enters it in their app."}
	}
	return reply(w, map[string]any{"name": x.From.Name, "expires_at": x.Expires, "shares": sharingJSON(x.Shares)})
}

func (s *server) acceptInvite(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Code    string       `json:"code"`
		Sharing sharingInput `json:"sharing"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	x, err := in.Sharing.check()
	if err != nil {
		return err
	}
	if err := s.guessing(w, r, u); err != nil {
		return err
	}
	switch err := s.store.AcceptInvite(r.Context(), u.ID, codeHash(in.Code), x); {
	case errors.Is(err, store.ErrNotFound):
		return badInvite
	case errors.Is(err, store.ErrTaken):
		return alreadyLinked
	case err != nil:
		return err
	}
	return s.getPartner(w, r, u)
}

/* ---- What a partner sees ---- Everything about someone else goes through sees, which asks the database each time. */

func (s *server) sees(r *http.Request, u store.User) (store.Partner, error) {
	p, err := s.store.Partner(r.Context(), u.ID)
	if errors.Is(err, store.ErrNotFound) {
		return p, noPartner
	}
	return p, err
}

type toGoReply struct {
	Workouts int `json:"workouts"`
	Walks    int `json:"walks"`
}

type streakReply struct {
	Weeks    int       `json:"weeks"`
	Best     int       `json:"best"`
	StartsOn string    `json:"starts_on"`
	You      toGoReply `json:"you_to_go"`
	Partner  toGoReply `json:"partner_to_go"`
}

func (s *server) partnerProgress(w http.ResponseWriter, r *http.Request, u store.User) error {
	p, err := s.sees(r, u)
	if err != nil {
		return err
	}
	out := struct {
		Weight   *weightReply   `json:"weight"`
		Waist    *waistReply    `json:"waist"`
		Activity *activityReply `json:"activity"`
		Streak   *streakReply   `json:"streak"`
	}{}
	if p.Theirs.Weight {
		if out.Weight, err = s.weights(r, p.User); err != nil {
			return err
		}
	}
	if p.Theirs.Waist {
		if out.Waist, err = s.waists(r, p.User); err != nil {
			return err
		}
	}
	if p.Theirs.Workouts {
		if out.Activity, err = s.activity(r, p.User); err != nil {
			return err
		}
		if p.Mine != nil && p.Mine.Workouts {
			if out.Streak, err = s.streak(r, u, p); err != nil {
				return err
			}
		}
	}
	return reply(w, out)
}

func (s *server) streak(r *http.Request, u store.User, p store.Partner) (*streakReply, error) {
	side := func(who store.User) (training.StreakSide, string, error) {
		first := training.FirstFullWeek(p.LinkedAt.In(who.Location()).Format(time.DateOnly))
		x, from := training.StreakSide{Today: s.today(who)}, min(first, training.Monday(s.today(who)))
		planned, err := s.store.PlannedDays(r.Context(), who.ID)
		if err != nil {
			return x, first, err
		}
		x.Goal = func(monday string) int { return planned(weekEnd(who, monday)) }
		if x.Workouts, err = s.store.WorkoutDays(r.Context(), who.ID, from); err != nil {
			return x, first, err
		}
		x.Walks, err = s.store.Walks(r.Context(), who.ID, from)
		return x, first, err
	}
	mine, first, err := side(u)
	if err != nil {
		return nil, err
	}
	theirs, firstForThem, err := side(p.User)
	if err != nil {
		return nil, err
	}
	out := &streakReply{StartsOn: max(first, firstForThem)}
	out.Weeks, out.Best = training.SharedStreak(mine, theirs, out.StartsOn)
	out.You.Workouts, out.You.Walks = mine.ToGo()
	out.Partner.Workouts, out.Partner.Walks = theirs.ToGo()
	return out, nil
}

// partnerWorkouts lists the partner's finished workouts. How hard they found them stays with them.
func (s *server) partnerWorkouts(w http.ResponseWriter, r *http.Request, u store.User) error {
	p, err := s.sees(r, u)
	if err != nil {
		return err
	}
	if !p.Theirs.Workouts {
		return notShared
	}
	out, err := s.history(r, p.User)
	if err != nil {
		return err
	}
	for _, x := range out.Workouts {
		for i := range x.Exercises {
			x.Exercises[i].Felt = nil
		}
	}
	return reply(w, out)
}

// partnerWalk saves a walk together for the partner. It needs the same permission as recording their sets.
func (s *server) partnerWalk(w http.ResponseWriter, r *http.Request, u store.User) error {
	day, err := s.day(r, u)
	if err != nil {
		return err
	}
	p, err := s.sees(r, u)
	if err != nil {
		return err
	}
	if !p.CanLogForThem {
		return problem{Status: http.StatusConflict, Code: "partner_not_available", Title: "Your partner doesn't let you log for them."}
	}
	if err := s.store.SetWalk(r.Context(), p.User.ID, min(day, s.today(p.User))); err != nil { // it may still be yesterday where they live
		return err
	}
	return noContent(w)
}
