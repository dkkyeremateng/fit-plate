package push

import (
	"bytes"
	"errors"
	"log/slog"
	"net/http"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"fitplate/internal/store"
)

type answers struct {
	left []int // 0 means no connection
	seen int
}

func (a *answers) RoundTrip(r *http.Request) (*http.Response, error) {
	code := a.left[min(a.seen, len(a.left)-1)]
	a.seen++
	if code == 0 {
		return nil, errors.New("no route")
	}
	return &http.Response{StatusCode: code, Header: http.Header{"Location": {"https://127.0.0.1/inside"}}, Body: http.NoBody, Request: r}, nil
}

func TestABusyServiceIsTriedAgain(t *testing.T) {
	pauses = []time.Duration{time.Millisecond, time.Millisecond}
	for _, c := range []struct {
		answers []int
		tries   int
		warns   bool
	}{{[]int{201}, 1, false}, {[]int{503, 0, 201}, 3, false}, {[]int{0}, 3, true}, {[]int{429}, 3, true}, {[]int{400}, 1, true}, {[]int{302}, 1, true}, {[]int{410}, 1, false}} {
		st, err := store.Open(t.Context(), filepath.Join(t.TempDir(), "t.db"))
		if err != nil {
			t.Fatal(err)
		}
		now := time.Date(2026, 3, 2, 12, 0, 0, 0, time.UTC)
		st.Now = func() time.Time { return now }
		u, err := st.AddUser(t.Context(), store.User{Name: "Ama", Email: "ama@example.com", Timezone: "UTC"})
		if err != nil {
			t.Fatal(err)
		}
		if err := errors.Join(st.AddLogin(t.Context(), []byte("x"), u, "", now.Add(24*time.Hour)), st.AddPushDevice(t.Context(), u, []byte("x"), store.Device{Endpoint: "https://fcm.googleapis.com/fcm/send/private", Workouts: true}, store.Reminder{Days: []int{1}, Minute: 18 * 60})); err != nil {
			t.Fatal(err)
		}
		phone := &answers{left: c.answers}
		sender, err := New(t.Context(), st, UsualContact, phone)
		if err != nil {
			t.Fatal(err)
		}
		now = now.Add(6 * time.Hour)
		var said bytes.Buffer
		Round(t.Context(), st, sender, slog.New(slog.NewTextHandler(&said, nil)))
		if phone.seen != c.tries || strings.Contains(said.String(), "WARN") != c.warns {
			t.Errorf("%v: %d tries, log %q", c.answers, phone.seen, said.String())
		}
		if strings.Contains(said.String(), "private") {
			t.Errorf("the log has the phone's address: %s", said.String())
		}
		if err := st.Close(); err != nil {
			t.Error(err)
		}
	}
	if _, err := New(t.Context(), nil, "someone", nil); err == nil {
		t.Error("a contact without mailto: was accepted")
	}
}
