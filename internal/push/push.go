// Package push reminds people to train through their phone's own notification service.
// Messages are empty: the web app on the phone has the words, so nothing about anyone passes through Apple, Google or Mozilla.
package push

import (
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"fitplate/internal/store"
)

// UsualContact is sent when the server's owner gave no address of their own. Apple refuses a message without one.
const UsualContact = "mailto:admin@example.com"

// ErrGone means the phone no longer takes messages, for example after someone removed the app.
var ErrGone = errors.New("this phone no longer takes reminders")

// errLater means the same message may get through in a moment.
var errLater = errors.New("the push service is busy")

// Allowed reports whether an address belongs to a known push service. The server sends requests to these
// addresses, and they come from the phone, so any other address could be used to reach things it shouldn't.
func Allowed(endpoint string) bool {
	u, err := url.Parse(endpoint)
	if err != nil || len(endpoint) > 1000 || u.Scheme != "https" || u.User != nil || u.Port() != "" || u.Fragment != "" || len(u.Path) < 2 {
		return false
	}
	host := u.Host
	return host == "fcm.googleapis.com" || host == "updates.push.services.mozilla.com" || strings.HasSuffix(host, ".push.apple.com") || strings.HasSuffix(host, ".notify.windows.com")
}

// Sender sends messages, signed with this server's key.
type Sender struct {
	Now     func() time.Time
	client  *http.Client
	key     *ecdsa.PrivateKey
	public  string
	contact string
	mu      sync.Mutex
	signed  map[string]signature // by push service
}

type signature struct {
	header string
	until  time.Time
}

const signatureLasts = 12 * time.Hour // the services allow up to a day, and ask not to get a new one each time

// New prepares a sender. Its key is made once and kept in the database, because phones only accept messages signed with
// the key they had when reminders were turned on. contact is a mailto: or https: address the push services can use.
func New(ctx context.Context, st *store.Store, contact string, transport http.RoundTripper) (*Sender, error) {
	if !strings.HasPrefix(contact, "mailto:") && !strings.HasPrefix(contact, "https://") {
		return nil, errors.New("the contact for push services must start with mailto: or https://")
	}
	fresh, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		return nil, err
	}
	raw, err := fresh.Bytes()
	if err != nil {
		return nil, err
	}
	if raw, err = st.PushKey(ctx, raw); err != nil {
		return nil, err
	}
	key, err := ecdsa.ParseRawPrivateKey(elliptic.P256(), raw)
	if err != nil {
		return nil, err
	}
	public, err := key.PublicKey.Bytes()
	if err != nil {
		return nil, err
	}
	return &Sender{
		Now:    func() time.Time { return st.Now() },
		client: &http.Client{Transport: transport, Timeout: 10 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }},
		key:    key, public: base64.RawURLEncoding.EncodeToString(public), contact: contact, signed: map[string]signature{},
	}, nil
}

// PublicKey is what a phone needs to turn reminders on.
func (s *Sender) PublicKey() string { return s.public }

// authorization proves who is sending, as RFC 8292 describes.
func (s *Sender) authorization(service string) (string, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := s.Now()
	if old, ok := s.signed[service]; ok && old.until.Sub(now) > signatureLasts/2 {
		return old.header, nil
	}
	until, enc := now.Add(signatureLasts), base64.RawURLEncoding
	claims, err := json.Marshal(struct {
		Audience string `json:"aud"`
		Expires  int64  `json:"exp"`
		Subject  string `json:"sub"`
	}{service, until.Unix(), s.contact})
	if err != nil {
		return "", err
	}
	token := enc.EncodeToString([]byte(`{"typ":"JWT","alg":"ES256"}`)) + "." + enc.EncodeToString(claims)
	sum := sha256.Sum256([]byte(token))
	r, v, err := ecdsa.Sign(rand.Reader, s.key, sum[:])
	if err != nil {
		return "", err
	}
	both := make([]byte, 64)
	r.FillBytes(both[:32])
	v.FillBytes(both[32:])
	header := "vapid t=" + token + "." + enc.EncodeToString(both) + ", k=" + s.public
	if len(s.signed) > 100 { // Apple and Microsoft can use many addresses
		clear(s.signed)
	}
	s.signed[service] = signature{header, until}
	return header, nil
}

// Send makes the phone at this address show its reminder. Errors never hold the address, which is private.
func (s *Sender) Send(ctx context.Context, endpoint string) error {
	if !Allowed(endpoint) {
		return ErrGone
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, nil)
	if err != nil {
		return ErrGone
	}
	auth, err := s.authorization("https://" + req.URL.Host)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", auth)
	req.Header.Set("TTL", strconv.Itoa(int(store.Late.Seconds()))) // a phone that is off for longer gets nothing
	req.Header.Set("Urgency", "high")
	req.Header.Set("Topic", "workout-day") // a newer reminder takes the place of a waiting one
	res, err := s.client.Do(req)
	if err != nil {
		var wrapped *url.Error
		if errors.As(err, &wrapped) {
			err = wrapped.Err // the outer error has the address in it
		}
		return fmt.Errorf("%w: %s: %w", errLater, req.URL.Host, err)
	}
	_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 4<<10))
	_ = res.Body.Close()
	switch {
	case res.StatusCode < 300:
		return nil
	case res.StatusCode == http.StatusNotFound || res.StatusCode == http.StatusGone:
		return ErrGone
	case res.StatusCode == http.StatusTooManyRequests || res.StatusCode >= 500:
		return fmt.Errorf("%w: %s answered %d", errLater, req.URL.Host, res.StatusCode)
	}
	return fmt.Errorf("%s answered %d", req.URL.Host, res.StatusCode)
}
