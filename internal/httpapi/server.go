// Package httpapi is the JSON API described in api/openapi.yaml, with the web app at the same address.
package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"time"

	"fitplate/api"
	"fitplate/internal/draw"
	"fitplate/internal/push"
	"fitplate/internal/store"
	"fitplate/web"
)

const maxBody = 256 << 10

// Options are the settings that differ between a laptop and a real server.
type Options struct {
	SecureCookies bool // on whenever the site uses HTTPS
	BehindProxy   bool // trust the address the proxy adds to X-Forwarded-For
	Log           *slog.Logger
	Push          *push.Sender // sends reminders
	Draw          *draw.Artist // draws pictures of meals. Nil when no service is set up for that
	Look          *draw.Reader // says what is on them, and how to cook it. Nil the same way
}

type server struct {
	store  *store.Store
	opt    Options
	logins *limiter
	food   atomic.Pointer[foodBody]
}

// New builds the API.
func New(st *store.Store, opt Options) http.Handler {
	s := &server{store: st, opt: opt, logins: newLimiter(st)}
	mux := http.NewServeMux()
	open := func(pattern string, h handler) { mux.Handle(pattern, s.wrap(h)) }
	mine := func(pattern string, h userHandler) { mux.Handle(pattern, s.wrap(s.signedIn(h))) }

	open("GET /healthz", s.health)
	open("GET /openapi.yaml", s.contract)
	open("POST /v1/auth/login", s.login)
	open("POST /v1/auth/signup", s.signUp)
	open("POST /v1/auth/signup/check", s.checkLink)
	mine("POST /v1/auth/logout", s.logout)

	mine("GET /v1/me", s.getMe)
	mine("PATCH /v1/me", s.updateMe)
	mine("PUT /v1/me/password", s.changePassword)
	mine("POST /v1/me/delete", s.deleteMe)
	mine("GET /v1/me/equipment", s.getEquipment)
	mine("PUT /v1/me/equipment", s.setEquipment)
	mine("GET /v1/me/exercises", s.getChoices)
	mine("PATCH /v1/me/exercises/{exercise_id}", s.setChoice)
	mine("GET /v1/me/reminders", s.getReminders)
	mine("GET /v1/me/reminders/now", s.currentReminders)
	mine("PUT /v1/me/reminders", s.setReminders)
	mine("PUT /v1/me/reminders/device", s.addReminderDevice)
	mine("DELETE /v1/me/reminders/device", s.removeReminderDevice)
	mine("POST /v1/me/reminders/test", s.testReminder)
	mine("GET /v1/invites", s.listLinks)
	mine("POST /v1/invites", s.addLink)
	mine("DELETE /v1/invites/{id}", s.cancelLink)
	mine("GET /v1/partner", s.getPartner)
	mine("DELETE /v1/partner", s.unlink)
	mine("PUT /v1/partner/sharing", s.setSharing)
	mine("POST /v1/partner/invite", s.invite)
	mine("DELETE /v1/partner/invite", s.cancelInvite)
	mine("POST /v1/partner/invite/check", s.checkInvite)
	mine("POST /v1/partner/invite/accept", s.acceptInvite)
	mine("GET /v1/partner/progress", s.partnerProgress)
	mine("GET /v1/partner/workouts", s.partnerWorkouts)
	mine("PUT /v1/partner/walks/{date}", s.partnerWalk)
	mine("GET /v1/partner/notes", s.getNotes)
	mine("POST /v1/partner/notes/seen", s.seeNotes)
	mine("DELETE /v1/partner/notes/meals/{id}", s.declineMeal)
	mine("PUT /v1/partner/notes/meals/{id}", s.reopenMeal)
	mine("GET /v1/partner/notes/meals/{id}/photo", s.offerPhoto)
	mine("PUT /v1/partner/workouts/{id}/cheer", s.cheer)
	mine("PUT /v1/workouts/{id}/share", s.shareWorkout)

	mine("GET /v1/catalogue", s.getCatalogue)
	mine("GET /v1/training", s.getTraining)
	mine("GET /v1/training/plan", s.getPlan)
	mine("PUT /v1/training/plan", s.usePlan)
	mine("DELETE /v1/training/plan", s.dropPlan)
	mine("PUT /v1/training/plan/days", s.setTrainingDays)
	mine("POST /v1/training/plan/check", s.checkPlan)
	mine("POST /v1/training/plan/drafts", s.draftPlan)
	mine("POST /v1/training/plan/keep", s.keepPlan)
	mine("POST /v1/training/plan/usual", s.usualPlan)
	mine("PUT /v1/training/swaps/{label}/{exercise_id}", s.swapExercise)
	mine("DELETE /v1/training/swaps/{label}/{exercise_id}", s.undoSwap)
	mine("PUT /v1/training/targets/{exercise_id}", s.setTarget)
	mine("POST /v1/training/targets/{exercise_id}/undo", s.undoIncrease)
	mine("POST /v1/training/targets/{exercise_id}/easier", s.answerEasier)
	mine("POST /v1/training/break", s.answerBreak)

	mine("GET /v1/workouts", s.listWorkouts)
	mine("GET /v1/workouts/changes", s.listChanges)
	mine("GET /v1/workouts/{id}", s.getWorkout)
	mine("PUT /v1/workouts/{id}", s.saveWorkout)
	mine("DELETE /v1/workouts/{id}", s.deleteWorkout)
	mine("GET /v1/bests", s.listBests)

	mine("GET /v1/progress", s.getProgress)
	mine("PUT /v1/weights/{date}", s.setWeight)
	mine("DELETE /v1/weights/{date}", s.change(removeWeight))
	mine("PUT /v1/waists/{date}", s.setWaist)
	mine("DELETE /v1/waists/{date}", s.change(removeWaist))
	mine("PUT /v1/walks/{date}", s.change(setWalk))
	mine("DELETE /v1/walks/{date}", s.change(removeWalk))
	mine("GET /v1/recovery", s.getRecovery)
	mine("PATCH /v1/recovery/{date}", s.changeRecovery)

	mine("GET /v1/food", s.getFood)
	mine("GET /v1/meals", s.getMeals)
	mine("PATCH /v1/meals/settings", s.setMeals)
	mine("POST /v1/meals/settings/check", s.checkMeals)
	mine("POST /v1/meals/calories/check", s.checkCalories)
	mine("PUT /v1/meals/calories", s.setCalories)
	mine("DELETE /v1/meals/calories", s.dropCalories)
	mine("POST /v1/meals/check-in", s.answerCheckIn)
	mine("POST /v1/meals/plan", s.planWeek)
	mine("PUT /v1/meals/plan/{date}/{time_id}", s.pickMeal)
	mine("PUT /v1/meals/out/{date}", s.setOut)
	mine("PUT /v1/meals/tastes/{meal_id}", s.setTaste)
	mine("GET /v1/meals/logs", s.listMealLogs)
	mine("PUT /v1/meals/logs/{id}", s.saveMealLog)
	mine("DELETE /v1/meals/logs/{id}", s.removeMealLog)
	mine("GET /v1/meals/logs/{id}/photo", s.getMealPhoto)
	mine("PUT /v1/meals/logs/{id}/photo", s.setMealPhoto)
	mine("DELETE /v1/meals/logs/{id}/photo", s.removeMealPhoto)
	mine("GET /v1/meals/logs/{id}/drawing", s.getLogDrawing)
	mine("PUT /v1/meals/logs/{id}/drawing", s.showLog)
	mine("POST /v1/meals/name", s.nameMeal)
	mine("POST /v1/meals/plate", s.describePlate)
	mine("POST /v1/meals/estimate", s.estimateMeal)
	mine("POST /v1/meals/estimate/correct", s.correctEstimate)
	mine("GET /v1/market", s.getMarket)
	mine("PATCH /v1/market", s.setMarket)
	mine("POST /v1/market/ticks", s.tickMarket)
	mine("PUT /v1/market/extras/{id}", s.addExtra)
	mine("DELETE /v1/market/extras/{id}", s.removeExtra)
	mine("PUT /v1/market/keeps/{food_id}", s.setKeep)
	mine("DELETE /v1/market/keeps/{food_id}", s.dropKeep)
	mine("PUT /v1/market/home/{food_id}", s.setHome)
	mine("DELETE /v1/market/home/{food_id}", s.dropHome)
	mine("PUT /v1/market/basics/{food_id}", s.setBasic)
	mine("PUT /v1/kitchen/cooking", s.setCooking)
	mine("PUT /v1/kitchen/ask", s.askKitchen)
	mine("DELETE /v1/kitchen/ask", s.unaskKitchen)
	mine("POST /v1/kitchen/join", s.joinKitchen)
	mine("POST /v1/kitchen/leave", s.leaveKitchen)
	mine("PUT /v1/kitchen/foods/{id}", s.setOwnFood)
	mine("DELETE /v1/kitchen/foods/{id}", s.removeOwnFood)
	mine("PUT /v1/kitchen/meals/{id}", s.setOwnMeal)
	mine("DELETE /v1/kitchen/meals/{id}", s.removeOwnMeal)
	mine("GET /v1/kitchen/meals/{id}/photo", s.getOwnPhoto)
	mine("PUT /v1/kitchen/meals/{id}/photo", s.setOwnPhoto)
	mine("DELETE /v1/kitchen/meals/{id}/photo", s.removeOwnPhoto)
	mine("GET /v1/kitchen/meals/{id}/drawing", s.getOwnDrawing)
	mine("PUT /v1/kitchen/meals/{id}/drawing", s.showOwn)
	mine("POST /v1/kitchen/recipe", s.writeRecipe)
	mine("PUT /v1/kitchen/foods/{id}/request", s.askFood)
	mine("DELETE /v1/kitchen/foods/{id}/request", s.unaskOwn)
	mine("PUT /v1/kitchen/meals/{id}/request", s.askMeal)
	mine("DELETE /v1/kitchen/meals/{id}/request", s.unaskOwn)
	mine("GET /v1/partner/meals", s.partnerMeals)

	mine("GET /v1/review", s.reviewer(s.getReview))
	mine("POST /v1/review/requests/{id}/add", s.reviewer(s.addForAll))
	mine("POST /v1/review/requests/{id}/refuse", s.reviewer(s.refuseRequest))
	mine("PUT /v1/review/items/{id}", s.reviewer(s.changeShared))
	mine("POST /v1/review/items/{id}/remove", s.reviewer(s.removeShared))

	// Stops other websites from using someone's cookie. Phone apps are not affected.
	guard := http.NewCrossOriginProtection()
	guard.SetDenyHandler(s.wrap(func(http.ResponseWriter, *http.Request) error {
		return problem{Status: http.StatusForbidden, Code: "cross_site", Title: "This request came from another website."}
	}))
	return s.outer(guard.Handler(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if _, pattern := mux.Handler(r); pattern != "" {
			mux.ServeHTTP(w, r)
			return
		}
		if web.Serve(w, r) {
			return
		}
		// Go's own answer says whether the address or only the method is wrong. Send it in our format.
		plain := httptest.NewRecorder()
		mux.ServeHTTP(plain, r)
		p := problem{Status: http.StatusNotFound, Code: "not_found", Title: "There is nothing at this address."}
		if plain.Code == http.StatusMethodNotAllowed {
			w.Header().Set("Allow", plain.Header().Get("Allow"))
			p = problem{Status: plain.Code, Code: "method_not_allowed", Title: "This address doesn't take that method."}
		}
		p.write(w)
	})))
}

type (
	handler     func(http.ResponseWriter, *http.Request) error
	userHandler func(http.ResponseWriter, *http.Request, store.User) error
)

// fieldError is one thing to fix in a request.
type fieldError struct {
	Field   string `json:"field"`
	Message string `json:"message"`
}

// problem is every error the API sends. Code never changes; the words may.
type problem struct {
	Status  int           `json:"status"`
	Code    string        `json:"code"`
	Title   string        `json:"title"`
	Fields  []fieldError  `json:"fields,omitempty"`
	Current *workoutReply `json:"current,omitempty"`
}

func (p problem) Error() string { return p.Code + ": " + p.Title }

func (p problem) write(w http.ResponseWriter) {
	w.Header().Set("Content-Type", "application/problem+json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(p.Status)
	_ = json.NewEncoder(w).Encode(p) // the connection may already be gone
}

// cutShort is a request that stopped halfway, on a slow or broken connection. Nothing is wrong with it, so an app keeps it and tries again.
var cutShort = problem{Status: http.StatusServiceUnavailable, Code: "cut_short", Title: "The connection stopped before everything arrived. Try again."}

func badRequest(title string) problem {
	return problem{Status: http.StatusBadRequest, Code: "bad_request", Title: title}
}

func notFound(title string) problem {
	return problem{Status: http.StatusNotFound, Code: "not_found", Title: title}
}

func invalid(fields ...fieldError) problem {
	return problem{Status: http.StatusUnprocessableEntity, Code: "invalid", Title: "Some of this needs fixing.", Fields: fields}
}

func (s *server) wrap(h handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		err := h(w, r)
		if err == nil {
			return
		}
		var p problem
		if !errors.As(err, &p) {
			if errors.Is(err, context.Canceled) && r.Context().Err() != nil {
				return // they hung up
			}
			s.opt.Log.ErrorContext(r.Context(), "request failed", "method", r.Method, "route", r.Pattern, "error", err)
			p = problem{Status: http.StatusInternalServerError, Code: "server_error", Title: "Something went wrong here. Try again soon."}
		}
		p.write(w)
	})
}

type statusWriter struct {
	http.ResponseWriter
	status int
}

func (w *statusWriter) WriteHeader(code int) {
	w.status = code
	w.ResponseWriter.WriteHeader(code)
}

func (w *statusWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }

// outer logs each request and sets headers. It never logs bodies, addresses or tokens.
func (s *server) outer(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		began, sw := time.Now(), &statusWriter{ResponseWriter: w, status: http.StatusOK}
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("Referrer-Policy", "no-referrer")
		if s.opt.SecureCookies {
			w.Header().Set("Strict-Transport-Security", "max-age=31536000")
		}
		r.Body = http.MaxBytesReader(sw, r.Body, maxBody)
		defer func() {
			if p := recover(); p != nil {
				s.opt.Log.ErrorContext(r.Context(), "panic", "method", r.Method, "path", r.URL.Path, "error", fmt.Sprint(p))
				problem{Status: http.StatusInternalServerError, Code: "server_error", Title: "Something went wrong here. Try again soon."}.write(sw)
			}
			s.opt.Log.InfoContext(r.Context(), "request", "method", r.Method, "path", r.URL.Path, "status", sw.status, "ms", time.Since(began).Milliseconds())
		}()
		next.ServeHTTP(sw, r)
	})
}

func reply(w http.ResponseWriter, body any) error {
	raw, err := json.Marshal(body)
	if err != nil {
		return err
	}
	w.Header().Set("Content-Type", "application/json")
	if w.Header().Get("Cache-Control") == "" {
		w.Header().Set("Cache-Control", "no-store") // health data: nothing in between may keep a copy
	}
	_, _ = w.Write(raw)
	return nil
}

func noContent(w http.ResponseWriter) error {
	w.WriteHeader(http.StatusNoContent)
	return nil
}

// read decodes a JSON body and refuses fields it doesn't know, so typing mistakes show up early.
func read(r *http.Request, into any) error {
	if kind, _, err := mime.ParseMediaType(r.Header.Get("Content-Type")); err != nil || kind != "application/json" {
		return badRequest("Send JSON, with Content-Type: application/json.")
	}
	raw, err := io.ReadAll(r.Body)
	var tooBig *http.MaxBytesError
	if errors.As(err, &tooBig) {
		return problem{Status: http.StatusRequestEntityTooLarge, Code: "too_large", Title: "That is too much data for one request."}
	} else if err != nil {
		return cutShort
	}
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	err = dec.Decode(into)
	if err == nil {
		if _, extra := dec.Token(); !errors.Is(extra, io.EOF) {
			err = errors.New("there is more after the JSON")
		}
	}
	var kind *json.UnmarshalTypeError
	switch {
	case err == nil:
		return nil
	case errors.As(err, &kind) && kind.Field != "":
		return invalid(fieldError{kind.Field, "This is the wrong kind of value."})
	case errors.Is(err, io.EOF):
		return badRequest("The request is empty.")
	}
	return badRequest("The JSON can't be read: " + strings.TrimPrefix(err.Error(), "json: "))
}

func (s *server) health(w http.ResponseWriter, r *http.Request) error {
	if err := s.store.Ping(r.Context()); err != nil {
		return err
	}
	return reply(w, map[string]string{"status": "ok"})
}

func (s *server) contract(w http.ResponseWriter, _ *http.Request) error {
	w.Header().Set("Content-Type", "application/yaml")
	_, _ = w.Write(api.Contract)
	return nil
}
