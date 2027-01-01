package httpapi

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/netip"
	"strings"
	"sync"
	"time"

	"golang.org/x/crypto/argon2"

	"fitplate/internal/store"
)

const (
	cookieName    = "fitplate_session"
	loginLasts    = 90 * 24 * time.Hour // moves forward with use
	hashMemoryKiB = 19 * 1024           // OWASP's suggested argon2id settings
	hashTime      = 2
)

// Hashing is slow and memory-hungry on purpose, so only a few run at once.
var hashing = make(chan struct{}, 4)

// HashPassword prepares a password for saving.
func HashPassword(password string) string {
	salt := make([]byte, 16)
	_, _ = rand.Read(salt) // never fails
	enc := base64.RawStdEncoding
	return fmt.Sprintf("$argon2id$v=%d$m=%d,t=%d,p=1$%s$%s", argon2.Version, hashMemoryKiB, hashTime, enc.EncodeToString(salt), enc.EncodeToString(derive(password, salt, hashTime, hashMemoryKiB)))
}

func derive(password string, salt []byte, time, memory uint32) []byte {
	hashing <- struct{}{}
	defer func() { <-hashing }()
	return argon2.IDKey([]byte(password), salt, time, memory, 1, 32)
}

func passwordMatches(password, saved string) bool {
	parts := strings.Split(saved, "$")
	if len(parts) != 6 || parts[1] != "argon2id" {
		return false
	}
	var memory, time uint32
	if _, err := fmt.Sscanf(parts[3], "m=%d,t=%d,p=1", &memory, &time); err != nil {
		return false
	}
	salt, err1 := base64.RawStdEncoding.DecodeString(parts[4])
	want, err2 := base64.RawStdEncoding.DecodeString(parts[5])
	if err1 != nil || err2 != nil {
		return false
	}
	return subtle.ConstantTimeCompare(derive(password, salt, time, memory), want) == 1
}

// nobody is checked when an email isn't known, so timing doesn't give away who has an account.
var nobody = sync.OnceValue(func() string { return HashPassword("nobody") })

func tokenHash(token string) []byte { sum := sha256.Sum256([]byte(token)); return sum[:] }

// findToken reads the token from the header, or the cookie a website uses.
func findToken(r *http.Request) (token string, cookie bool) {
	if kind, value, ok := strings.Cut(r.Header.Get("Authorization"), " "); ok && strings.EqualFold(kind, "Bearer") {
		return strings.TrimSpace(value), false
	}
	if c, err := r.Cookie(cookieName); err == nil {
		return c.Value, true
	}
	return "", false
}

func (s *server) signedIn(h userHandler) handler {
	return func(w http.ResponseWriter, r *http.Request) error {
		token, cookie := findToken(r)
		out := problem{Status: http.StatusUnauthorized, Code: "not_signed_in", Title: "Sign in first."}
		if token == "" {
			w.Header().Set("WWW-Authenticate", "Bearer")
			return out
		}
		u, expires, err := s.store.Login(r.Context(), tokenHash(token))
		if errors.Is(err, store.ErrNotFound) {
			w.Header().Set("WWW-Authenticate", "Bearer")
			return out
		} else if err != nil {
			return err
		}
		// Once a day is often enough to move the end date.
		if later := s.store.Now().Add(loginLasts); later.Sub(expires) > 24*time.Hour {
			if err := s.store.ExtendLogin(r.Context(), tokenHash(token), later); err != nil {
				return err
			}
			if cookie {
				s.setCookie(w, token, loginLasts)
			}
		}
		return h(w, r, u)
	}
}

func (s *server) setCookie(w http.ResponseWriter, token string, lasts time.Duration) {
	http.SetCookie(w, &http.Cookie{Name: cookieName, Value: token, Path: "/", MaxAge: int(lasts.Seconds()), HttpOnly: true, Secure: s.opt.SecureCookies, SameSite: http.SameSiteLaxMode})
}

func (s *server) login(w http.ResponseWriter, r *http.Request) error {
	var in struct {
		Email      string `json:"email"`
		Password   string `json:"password"`
		DeviceName string `json:"device_name"`
		UseCookie  bool   `json:"use_cookie"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	in.Email = strings.ToLower(strings.TrimSpace(in.Email))
	if len(in.Email) > 254 || len(in.Password) > 200 || len([]rune(in.DeviceName)) > 60 {
		return invalid(fieldError{"email", "The email, password or device name is too long."})
	}
	from := s.address(r)
	pair := "pair " + from + " " + in.Email
	if err := s.tooMany(w, map[string]int{"from " + from: 40, pair: 10, "to " + in.Email: 100}); err != nil {
		return err
	}
	u, err := s.store.UserByEmail(r.Context(), in.Email)
	if errors.Is(err, store.ErrNotFound) {
		u.PasswordHash = nobody()
	} else if err != nil {
		return err
	}
	if !passwordMatches(in.Password, u.PasswordHash) || u.ID == "" {
		return wrongLogin
	}
	s.logins.clear(pair)
	return s.startLogin(w, r, u, in.DeviceName, in.UseCookie)
}

var wrongLogin = problem{Status: http.StatusUnauthorized, Code: "wrong_login", Title: "That email and password don't match."}

// startLogin signs someone in on this device, and answers with the token or a cookie.
func (s *server) startLogin(w http.ResponseWriter, r *http.Request, u store.User, device string, useCookie bool) error {
	raw := make([]byte, 32)
	_, _ = rand.Read(raw) // never fails
	token, expires := "fp_"+base64.RawURLEncoding.EncodeToString(raw), s.store.Now().Add(loginLasts).UTC().Truncate(time.Second)
	if err := s.store.AddLogin(r.Context(), tokenHash(token), u, device, expires); errors.Is(err, store.ErrNotFound) {
		return wrongLogin // the password was changed while it was being checked
	} else if err != nil {
		return err
	}
	out := struct {
		Token   string    `json:"token,omitempty"`
		Expires time.Time `json:"expires_at"`
		User    userReply `json:"user"`
	}{token, expires, s.replyUser(u)}
	if useCookie {
		out.Token = ""
		s.setCookie(w, token, loginLasts)
	}
	return reply(w, out)
}

func (s *server) logout(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Everywhere bool `json:"everywhere"`
	}
	if r.ContentLength != 0 {
		if err := read(r, &in); err != nil {
			return err
		}
	}
	token, cookie := findToken(r)
	var err error
	if in.Everywhere {
		err = s.store.EndAllLogins(r.Context(), u.ID)
	} else {
		err = s.store.EndLogin(r.Context(), tokenHash(token))
	}
	if err != nil {
		return err
	}
	if cookie {
		s.setCookie(w, "", -time.Second)
	}
	return noContent(w)
}

// address is where a request came from. IPv6 homes get a whole /64, so that is what counts.
func (s *server) address(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	if s.opt.BehindProxy {
		all := strings.Split(strings.Join(r.Header.Values("X-Forwarded-For"), ","), ",")
		if last := strings.TrimSpace(all[len(all)-1]); last != "" { // the proxy adds its own at the end
			host = last
		}
	}
	ip, err := netip.ParseAddr(host)
	if err != nil {
		return host
	}
	if ip = ip.Unmap(); ip.Is6() {
		if home, err := ip.Prefix(64); err == nil {
			return home.String()
		}
	}
	return ip.String()
}

// limiter slows down password guessing. It counts tries in memory, over 15 minutes.
type limiter struct {
	mu    sync.Mutex
	now   func() time.Time
	tries map[string]*tally
}

type tally struct {
	count int
	since time.Time
}

const limitPeriod = 15 * time.Minute

func newLimiter(st *store.Store) *limiter {
	return &limiter{now: func() time.Time { return st.Now() }, tries: map[string]*tally{}}
}

// wait counts one try against each key. It returns how long to wait when any key has reached its limit.
func (l *limiter) wait(limits map[string]int) time.Duration {
	l.mu.Lock()
	defer l.mu.Unlock()
	now, longest := l.now(), time.Duration(0)
	if len(l.tries) > 10_000 {
		for key, t := range l.tries {
			if now.Sub(t.since) >= limitPeriod {
				delete(l.tries, key)
			}
		}
	}
	for key, limit := range limits {
		if t := l.tries[key]; t != nil && t.count >= limit && now.Sub(t.since) < limitPeriod {
			longest = max(longest, limitPeriod-now.Sub(t.since))
		}
	}
	if longest > 0 {
		return longest
	}
	for key := range limits {
		t := l.tries[key]
		if t == nil || now.Sub(t.since) >= limitPeriod {
			t = &tally{since: now}
			l.tries[key] = t
		}
		t.count++
	}
	return 0
}

func (l *limiter) clear(key string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	delete(l.tries, key)
}

func (s *server) changePassword(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Current string `json:"current_password"`
		New     string `json:"new_password"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	if why := CheckPassword(in.New); why != "" {
		return invalid(fieldError{"new_password", why})
	}
	if err := s.tooMany(w, map[string]int{"change " + u.ID: 10}); err != nil {
		return err
	}
	if len(in.Current) > 200 || !passwordMatches(in.Current, u.PasswordHash) {
		return problem{Status: http.StatusForbidden, Code: "wrong_password", Title: "Your current password isn't right."}
	}
	token, _ := findToken(r)
	if err := s.store.SetPassword(context.WithoutCancel(r.Context()), u.ID, HashPassword(in.New), tokenHash(token)); err != nil {
		return err
	}
	return noContent(w)
}

// CheckPassword says what is wrong with a new password, or nothing.
func CheckPassword(password string) string {
	switch n := len([]rune(password)); {
	case n < 10:
		return "Use at least 10 characters."
	case len(password) > 200:
		return "Use at most 200 characters."
	}
	return ""
}
