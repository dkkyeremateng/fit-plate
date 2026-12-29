package httpapi

import (
	"bytes"
	"cmp"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/getkin/kin-openapi/openapi3"
	"github.com/getkin/kin-openapi/openapi3filter"
	"github.com/getkin/kin-openapi/routers"
	"github.com/getkin/kin-openapi/routers/gorillamux"
	"github.com/google/uuid"

	"fitplate/api"
	"fitplate/internal/push"
	"fitplate/internal/store"
	"fitplate/internal/training"
)

const password = "a long enough password"

var (
	passwordHash = sync.OnceValue(func() string { return HashPassword(password) })
	used         sync.Map // operations the tests got a good answer from
	contract     = sync.OnceValue(func() *openapi3.T {
		openapi3.DefineStringFormatValidator("uuid", openapi3.NewCallbackValidator(uuid.Validate))
		openapi3.DefineStringFormatValidator("date", openapi3.NewCallbackValidator(func(s string) error { _, err := time.Parse(time.DateOnly, s); return err }))
		openapi3.DefineStringFormatValidator("date-time", openapi3.NewCallbackValidator(func(s string) error { _, err := time.Parse(time.RFC3339, s); return err }))
		doc, err := openapi3.NewLoader().LoadFromData(api.Contract)
		if err == nil {
			err = doc.Validate(openapi3.NewLoader().Context)
		}
		if err != nil {
			panic(err)
		}
		seen := map[*openapi3.Schema]bool{}
		for name, s := range doc.Components.Schemas {
			if name != "Load" && name != "PlannedSet" { // one is built from the other
				strict(s, seen)
			}
		}
		for _, item := range doc.Paths.Map() {
			for _, op := range item.Operations() {
				if ok := op.Responses.Status(http.StatusOK); ok != nil {
					for _, media := range ok.Value.Content {
						strict(media.Schema, seen)
					}
				}
			}
		}
		return doc
	})
	router = sync.OnceValue(func() routers.Router {
		r, err := gorillamux.NewRouter(contract())
		if err != nil {
			panic(err)
		}
		return r
	})
)

// strict makes undocumented fields a failure, so the contract can't fall behind the code.
func strict(ref *openapi3.SchemaRef, seen map[*openapi3.Schema]bool) {
	if ref == nil || ref.Value == nil || seen[ref.Value] || strings.HasSuffix(ref.Ref, "/Load") || strings.HasSuffix(ref.Ref, "/PlannedSet") {
		return
	}
	seen[ref.Value] = true
	if len(ref.Value.Properties) > 0 {
		no := false
		ref.Value.AdditionalProperties.Has = &no
	}
	for _, p := range ref.Value.Properties {
		strict(p, seen)
	}
	for _, p := range ref.Value.AllOf {
		strict(p, seen)
	}
	strict(ref.Value.Items, seen)
}

func TestMain(m *testing.M) {
	code := m.Run()
	if code == 0 && flag.Lookup("test.run").Value.String() == "" {
		for path, item := range contract().Paths.Map() {
			for method, op := range item.Operations() {
				if _, ok := used.Load(op.OperationID); !ok {
					fmt.Println("no test got a good answer from", method, path)
					code = 1
				}
			}
		}
	}
	os.Exit(code)
}

type app struct {
	t      *testing.T
	store  *store.Store
	http   http.Handler
	clock  atomic.Int64
	path   string
	phone  *phones
	sender *push.Sender
}

// phones stands in for the push services.
type phones struct {
	mu     sync.Mutex
	got    []*http.Request
	answer int // 201 when zero
}

func (p *phones) RoundTrip(r *http.Request) (*http.Response, error) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.got = append(p.got, r)
	return &http.Response{StatusCode: cmp.Or(p.answer, http.StatusCreated), Body: http.NoBody, Request: r}, nil
}

// open builds the API on the app's database.
func (a *app) open() {
	a.t.Helper()
	a.phone = &phones{}
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	var err error
	if a.sender, err = push.New(a.t.Context(), a.store, push.UsualContact, a.phone); err != nil {
		a.t.Fatal(err)
	}
	a.http = New(a.store, Options{Log: log, Push: a.sender})
}

func newApp(t *testing.T) *app {
	t.Helper()
	t.Parallel()
	a := &app{t: t, path: filepath.Join(t.TempDir(), "test.db")}
	st, err := store.Open(t.Context(), a.path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := st.Close(); err != nil {
			t.Error(err)
		}
	})
	a.at("2026-03-02T18:00:00Z")
	st.Now = func() time.Time { return time.UnixMilli(a.clock.Load()) }
	a.store = st
	a.open()
	return a
}

func (a *app) at(when string) {
	a.t.Helper()
	now, err := time.Parse(time.RFC3339, when)
	if err != nil {
		a.t.Fatal(err)
	}
	a.clock.Store(now.UnixMilli())
}

func (a *app) later(d time.Duration) { a.clock.Add(d.Milliseconds()) }

// person is someone signed in on a device.
type person struct {
	*app
	id, email, token string
}

func (a *app) add(name, zone string) person {
	a.t.Helper()
	u, err := a.store.AddUser(a.t.Context(), store.User{Name: name, Email: strings.ToLower(name) + "@example.com", PasswordHash: passwordHash(), Timezone: zone, WarmUp: true})
	if err != nil {
		a.t.Fatal(err)
	}
	// Most tests are easier to follow in even steps than with the plates a new account starts with.
	if err := a.store.SetGear(a.t.Context(), u.ID, training.Gear{Items: []string{"dumbbells", "chair"}}); err != nil {
		a.t.Fatal(err)
	}
	return person{a, u.ID, u.Email, ""}.signIn()
}

func (p person) signIn() person {
	p.t.Helper()
	p.token = ""
	p.token = p.want(200, "POST", "/v1/auth/login", obj{"email": p.email, "password": password, "device_name": "Test phone"}).str("token")
	return p
}

func (a *app) link(x, y person, logForEachOther bool) {
	a.t.Helper()
	if err := a.store.Link(a.t.Context(), x.id, y.id, logForEachOther); err != nil {
		a.t.Fatal(err)
	}
}

type obj = map[string]any

type answer struct {
	t      *testing.T
	Status int
	Header http.Header
	Raw    []byte
	Body   any
}

// send makes a request, and checks it and the answer against the contract.
func (a *app) send(r *http.Request) answer {
	a.t.Helper()
	var sent []byte
	if r.Body != nil {
		sent, _ = io.ReadAll(r.Body)
	}
	r.Body = io.NopCloser(bytes.NewReader(sent))
	w := httptest.NewRecorder()
	a.http.ServeHTTP(w, r)
	out := answer{t: a.t, Status: w.Code, Header: w.Header(), Raw: w.Body.Bytes()}
	if strings.Contains(w.Header().Get("Content-Type"), "json") {
		if err := json.Unmarshal(out.Raw, &out.Body); err != nil {
			a.t.Fatalf("%s %s: %v", r.Method, r.URL, err)
		}
	}
	route, params, err := router().FindRoute(r)
	if err != nil {
		return out // not in the contract
	}
	check := r.Clone(r.Context())
	check.Body = io.NopCloser(bytes.NewReader(sent))
	in := &openapi3filter.RequestValidationInput{Request: check, PathParams: params, Route: route, Options: &openapi3filter.Options{AuthenticationFunc: openapi3filter.NoopAuthenticationFunc, IncludeResponseStatus: true}}
	if err := openapi3filter.ValidateRequest(r.Context(), in); err != nil && w.Code < 400 {
		a.t.Errorf("%s %s was accepted, but the contract refuses it: %v", r.Method, r.URL, err)
	}
	if w.Code != http.StatusNoContent && w.Code != http.StatusNotModified {
		err := openapi3filter.ValidateResponse(r.Context(), &openapi3filter.ResponseValidationInput{RequestValidationInput: in, Status: w.Code, Header: w.Header(), Body: io.NopCloser(bytes.NewReader(out.Raw)), Options: in.Options})
		if err != nil {
			a.t.Errorf("%s %s answered %d in a way the contract doesn't allow: %v", r.Method, r.URL, w.Code, err)
		}
	}
	if w.Code < 400 {
		used.Store(route.Operation.OperationID, true)
	}
	return out
}

func (p person) call(method, path string, body any) answer {
	p.t.Helper()
	var r *http.Request
	switch b := body.(type) {
	case nil:
		r = httptest.NewRequest(method, path, nil)
	case string:
		r = httptest.NewRequest(method, path, strings.NewReader(b))
	default:
		raw, err := json.Marshal(b)
		if err != nil {
			p.t.Fatal(err)
		}
		r = httptest.NewRequest(method, path, bytes.NewReader(raw))
	}
	if body != nil {
		r.Header.Set("Content-Type", "application/json")
	}
	if p.token != "" {
		r.Header.Set("Authorization", "Bearer "+p.token)
	}
	return p.send(r)
}

func (p person) want(status int, method, path string, body any) answer {
	p.t.Helper()
	got := p.call(method, path, body)
	if got.Status != status {
		p.t.Fatalf("%s %s: %d, want %d\n%s", method, path, got.Status, status, got.Raw)
	}
	return got
}

// refused checks for an error with this code, and for problems with these fields.
func (p person) refused(status int, code, method, path string, body any, fields ...string) answer {
	p.t.Helper()
	got := p.want(status, method, path, body)
	if got.str("code") != code {
		p.t.Fatalf("%s %s: code %s, want %s", method, path, got.str("code"), code)
	}
	for _, field := range fields {
		if !strings.Contains(string(got.Raw), `"field":"`+field+`"`) {
			p.t.Errorf("%s %s: nothing about %s in %s", method, path, field, got.Raw)
		}
	}
	return got
}

// get follows a path of field names and list numbers.
func (a answer) get(path ...any) any {
	a.t.Helper()
	at := a.Body
	for _, step := range path {
		ok := true
		switch s := step.(type) {
		case string:
			var m obj
			if m, ok = at.(obj); ok {
				at, ok = m[s]
			}
		case int:
			var list []any
			if list, ok = at.([]any); ok && s < len(list) {
				at = list[s]
			} else {
				ok = false
			}
		}
		if !ok {
			a.t.Fatalf("nothing at %v (%v) in %s", path, step, a.Raw)
		}
	}
	return at
}

func (a answer) str(path ...any) string { a.t.Helper(); s, _ := a.get(path...).(string); return s }
func (a answer) num(path ...any) float64 {
	a.t.Helper()
	n, ok := a.get(path...).(float64)
	if !ok {
		a.t.Fatalf("no number at %v in %s", path, a.Raw)
	}
	return n
}
func (a answer) list(path ...any) []any { a.t.Helper(); l, _ := a.get(path...).([]any); return l }

// done is one exercise with every set the same.
func done(exercise string, kg float64, reps ...int) obj {
	sets := []obj{}
	for _, r := range reps {
		set := obj{"reps": r}
		if kg > 0 {
			set["weight_kg"] = kg
		}
		sets = append(sets, set)
	}
	return obj{"exercise_id": exercise, "sets": sets}
}

func felt(e obj, how string) obj { e["felt"] = how; return e }

// finished is a finished workout from the app's clock.
func (a *app) finished(label string, exercises ...obj) obj {
	now := time.UnixMilli(a.clock.Load()).UTC()
	if exercises == nil {
		exercises = []obj{}
	}
	return obj{"revision": 1, "label": label, "status": "finished", "started_at": now.Add(-30 * time.Minute).Format(time.RFC3339), "finished_at": now.Format(time.RFC3339), "exercises": exercises}
}

func (p person) save(id string, w obj) answer {
	p.t.Helper()
	return p.want(200, "PUT", "/v1/workouts/"+id, w)
}

// target finds someone's target for a planned exercise.
func (p person) target(exercise string) answer {
	p.t.Helper()
	got := p.want(200, "GET", "/v1/training", nil)
	for _, w := range got.list("workouts") {
		for _, e := range w.(obj)["exercises"].([]any) {
			if e.(obj)["exercise_id"] == exercise {
				return answer{t: p.t, Raw: got.Raw, Body: e.(obj)["targets"].([]any)[0].(obj)["target"]}
			}
		}
	}
	p.t.Fatalf("%s isn't planned", exercise)
	return answer{}
}

// reopen starts the app again from another file, as after a restore.
func reopen(t *testing.T, a *app, path string) *app {
	t.Helper()
	st, err := store.Open(t.Context(), path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := st.Close(); err != nil {
			t.Error(err)
		}
	})
	b := &app{t: t, store: st, path: path}
	b.clock.Store(a.clock.Load())
	st.Now = func() time.Time { return time.UnixMilli(b.clock.Load()) }
	b.open()
	return b
}
