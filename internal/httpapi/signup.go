package httpapi

import (
	"context"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"net/http"
	"net/mail"
	"strconv"
	"strings"
	"time"
	"unicode"

	"github.com/google/uuid"

	"fitplate/internal/store"
)

var (
	badLink   = problem{Status: http.StatusNotFound, Code: "invite_not_found", Title: "This link doesn't work any more. It is full, cancelled or older than 7 days. Ask for a new one."}
	notInvite = problem{Status: http.StatusForbidden, Code: "not_allowed", Title: "Your account can't invite people."}
)

// linkHash keeps codes for new accounts apart from the ones partners type.
func linkHash(code string) []byte { return tokenHash("account " + code) }

// CheckEmail tidies an email address and says what is wrong with it, or nothing.
func CheckEmail(email string) (string, string) {
	email = strings.ToLower(strings.TrimSpace(email))
	if a, err := mail.ParseAddress(email); err != nil || a.Address != email || len(email) > 254 {
		return email, "Use a full email address, such as ama@example.com."
	}
	return email, ""
}

// tooMany counts a try, and refuses it when there were too many.
func (s *server) tooMany(w http.ResponseWriter, limits map[string]int) error {
	if wait := s.logins.wait(limits); wait > 0 {
		w.Header().Set("Retry-After", strconv.Itoa(int(wait.Seconds())+1))
		return problem{Status: http.StatusTooManyRequests, Code: "too_many_tries", Title: "Too many tries. Wait a few minutes, then try again."}
	}
	return nil
}

func (s *server) checkLink(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Code string `json:"code"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	if err := s.tooMany(w, map[string]int{"join " + s.address(r): 60}); err != nil {
		return err
	}
	name, expires, err := s.store.AccountInviteFrom(r.Context(), linkHash(in.Code))
	if errors.Is(err, store.ErrNotFound) {
		return badLink
	} else if err != nil {
		return err
	}
	return reply(w, map[string]any{"name": name, "expires_at": expires})
}

func (s *server) signUp(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Code       string `json:"code"`
		Name       string `json:"name"`
		Email      string `json:"email"`
		Password   string `json:"password"`
		Timezone   string `json:"timezone"`
		Adult      bool   `json:"adult"`
		Agrees     bool   `json:"agrees"`
		DeviceName string `json:"device_name"`
		UseCookie  bool   `json:"use_cookie"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	if err := s.tooMany(w, map[string]int{"join " + s.address(r): 60}); err != nil {
		return err
	}
	var c checker
	u := store.User{Timezone: in.Timezone, WarmUp: true}
	var name, email string
	u.Name, name = CheckName(in.Name)
	u.Email, email = CheckEmail(in.Email)
	password, zone := CheckPassword(in.Password), CheckTimezone(in.Timezone)
	c.must(name == "", "name", name)
	c.must(email == "", "email", email)
	c.must(password == "", "password", password)
	c.must(zone == "", "timezone", zone)
	c.must(in.Adult, "adult", "FitPlate is for people who are 18 or over.")
	c.must(in.Agrees, "agrees", "To make an account, agree to what FitPlate keeps about you.")
	c.must(len([]rune(in.DeviceName)) <= 60, "device_name", "Use at most 60 characters.")
	if len(c.wrong) > 0 {
		return invalid(c.wrong...)
	}
	// Before the slow hashing, so nobody without a link can keep the server busy.
	if _, _, err := s.store.AccountInviteFrom(r.Context(), linkHash(in.Code)); errors.Is(err, store.ErrNotFound) {
		return badLink
	} else if err != nil {
		return err
	}
	u.PasswordHash = HashPassword(in.Password)
	u, err := s.store.SignUp(context.WithoutCancel(r.Context()), linkHash(in.Code), u)
	switch {
	case errors.Is(err, store.ErrNotFound):
		return badLink
	case errors.Is(err, store.ErrTaken):
		return problem{Status: http.StatusConflict, Code: "email_taken", Title: "There is already an account with that email. Sign in instead."}
	case err != nil:
		return err
	}
	return s.startLogin(w, r, u, in.DeviceName, in.UseCookie)
}

func (s *server) deleteMe(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Password string `json:"password"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	if err := s.tooMany(w, map[string]int{"change " + u.ID: 10}); err != nil {
		return err
	}
	if len(in.Password) > 200 || !passwordMatches(in.Password, u.PasswordHash) {
		return problem{Status: http.StatusForbidden, Code: "wrong_password", Title: "That password isn't right."}
	}
	if err := s.store.DeleteUser(context.WithoutCancel(r.Context()), u.ID); err != nil {
		return err
	}
	if _, cookie := findToken(r); cookie {
		s.setCookie(w, "", -time.Second)
	}
	return noContent(w)
}

/* ---- Making links ---- */

type linkReply struct {
	ID      string     `json:"id"`
	Label   string     `json:"label"`
	Expires time.Time  `json:"expires_at"`
	Used    *time.Time `json:"used_at"`
	Places  int        `json:"places"`
	Joined  int        `json:"joined"`
}

func (s *server) listLinks(w http.ResponseWriter, r *http.Request, u store.User) error {
	list, err := s.store.AccountInvites(r.Context(), u.ID)
	if err != nil {
		return err
	}
	out := []linkReply{}
	for _, x := range list {
		out = append(out, linkReply(x))
	}
	return reply(w, map[string]any{"invites": out})
}

func (s *server) addLink(w http.ResponseWriter, r *http.Request, u store.User) error {
	in := struct {
		Label  string `json:"label"`
		Places int    `json:"places"`
	}{Places: 1}
	if err := read(r, &in); err != nil {
		return err
	}
	if !u.CanInvite {
		return notInvite
	}
	in.Label = strings.TrimSpace(in.Label)
	if len([]rune(in.Label)) > 40 || strings.ContainsFunc(in.Label, unicode.IsControl) {
		return invalid(fieldError{"label", "Use at most 40 characters."})
	}
	if in.Places < 1 || in.Places > 20 {
		return invalid(fieldError{"places", "Use a whole number from 1 to 20."})
	}
	raw := make([]byte, 18)
	_, _ = rand.Read(raw) // never fails
	code := base64.RawURLEncoding.EncodeToString(raw)
	x, err := s.store.AddAccountInvite(r.Context(), u.ID, in.Label, in.Places, linkHash(code), s.store.Now().Add(inviteLasts).UTC().Truncate(time.Second))
	if errors.Is(err, store.ErrTooMany) {
		return problem{Status: http.StatusConflict, Code: "too_many_invites", Title: "You have 20 open links. Cancel one to make another."}
	} else if err != nil {
		return err
	}
	return reply(w, map[string]any{"code": code, "invite": linkReply(x)})
}

func (s *server) cancelLink(w http.ResponseWriter, r *http.Request, u store.User) error {
	if err := uuid.Validate(r.PathValue("id")); err != nil {
		return invalid(fieldError{"id", "Use a UUID."})
	}
	if err := s.store.CancelAccountInvite(r.Context(), u.ID, r.PathValue("id")); err != nil {
		return err
	}
	return noContent(w)
}
