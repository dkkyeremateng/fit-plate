package httpapi

import (
	"context"
	"errors"
	"net/http"
	"time"
	"unicode/utf8"

	"fitplate/internal/draw"
	"fitplate/internal/meals"
	"fitplate/internal/store"
)

// Figures and recipes from a picture of a meal. Nothing is sent before someone agreed to the service that gets it, and
// nothing is kept here: the app shows what comes back, the person corrects it, and then saves it like anything else.

var (
	estimatesOff  = problem{Status: http.StatusConflict, Code: "estimates_off", Title: "Estimates from a picture are off. Turn them on under Settings first."}
	manyEstimates = problem{Status: http.StatusConflict, Code: "too_many_estimates", Title: "That is enough for now. Fill it in yourself, or try again another day."}
	noFigures     = problem{Status: http.StatusConflict, Code: "figures_off", Title: "Calories and grams are off for you, so there is no estimate."}
	noMealSeen    = problem{Status: http.StatusUnprocessableEntity, Code: "no_food", Title: "We couldn't make out a meal in that picture. Try another one, or fill it in yourself."}
	notEstimated  = problem{Status: http.StatusBadGateway, Code: "estimate_failed", Title: "That didn't work this time. Try again, or fill it in yourself."}
)

// estimateService is the one this person can have their pictures looked at by, or nil.
func (s *server) estimateService(u store.User) *string {
	if !u.CanEstimate {
		return nil
	}
	return orNil(s.opt.Look.Service())
}

// askAbout asks the service something, when this person agreed to that and has some left. naming: only for a name, or for the words for a plate.
func askAbout[T any](s *server, w http.ResponseWriter, r *http.Request, u store.User, naming bool, ask func(context.Context) (T, error)) error {
	service := s.estimateService(u)
	if service == nil || u.EstimateWith == nil || *u.EstimateWith != *service {
		return estimatesOff
	}
	aDay, aMonth := draw.LooksADay, s.opt.Look.Month
	if naming {
		aDay, aMonth = aDay*draw.NamesForALook, aMonth*draw.NamesForALook
	}
	call, err := s.store.CountEstimate(r.Context(), u.ID, naming, aDay, aMonth)
	if errors.Is(err, store.ErrEnoughEstimates) {
		return manyEstimates
	} else if err != nil {
		return err
	}
	// The usual limits of the server are for answers that come at once.
	until, line := time.Now().Add(draw.LookPatience+10*time.Second), http.NewResponseController(w)
	for _, set := range []func(time.Time) error{line.SetReadDeadline, line.SetWriteDeadline} {
		if err := set(until); err != nil && !errors.Is(err, http.ErrNotSupported) {
			return err
		}
	}
	out, err := ask(r.Context())
	if draw.Free(err) {
		if err := s.store.FreeEstimate(context.WithoutCancel(r.Context()), call); err != nil {
			return err
		}
	}
	switch {
	case errors.Is(err, draw.ErrNoFood):
		return noMealSeen
	case err != nil && r.Context().Err() != nil:
		return r.Context().Err() // they hung up
	case err != nil:
		return notEstimated // the reason is in the log already
	}
	return reply(w, out)
}

func checkMealName(name string) (string, error) {
	if name = meals.Tidy(name); name == "" || utf8.RuneCountInString(name) > 60 {
		return "", invalid(fieldError{"name", "Say what the meal is, in 1 to 60 letters."})
	}
	return name, nil
}

// readMeal is the picture of a meal and what they call it, as a form.
func readMeal(r *http.Request) (picture []byte, name string, err error) {
	if err = readForm(r); err == nil {
		name, err = checkMealName(r.PostFormValue("name"))
	}
	if err == nil {
		picture, err = formPicture(r)
	}
	return picture, name, err
}

func readForm(r *http.Request) error {
	if err := r.ParseMultipartForm(maxBody); err != nil {
		if tooBig := new(http.MaxBytesError); errors.As(err, &tooBig) {
			return problem{Status: http.StatusRequestEntityTooLarge, Code: "too_large", Title: "Make the picture smaller first."}
		}
		return badRequest("Send a form with the picture.")
	}
	return nil
}

func formPicture(r *http.Request) (picture []byte, err error) {
	file, _, err := r.FormFile("picture")
	if err != nil {
		return nil, invalid(fieldError{"picture", "Send a JPEG of at most 1200 by 1200."})
	}
	defer func() { err = errors.Join(err, file.Close()) }()
	return cleanPicture(file)
}

func (s *server) nameMeal(w http.ResponseWriter, r *http.Request, u store.User) error {
	if err := readForm(r); err != nil {
		return err
	}
	picture, err := formPicture(r)
	if err != nil {
		return err
	}
	return askAbout(s, w, r, u, true, func(ctx context.Context) (draw.Names, error) { return s.opt.Look.Name(ctx, picture) })
}

func (s *server) describePlate(w http.ResponseWriter, r *http.Request, u store.User) error {
	picture, name, err := readMeal(r)
	if err != nil {
		return err
	}
	return askAbout(s, w, r, u, true, func(ctx context.Context) (draw.Plate, error) { return s.opt.Look.Describe(ctx, picture, name) })
}

func (s *server) estimateMeal(w http.ResponseWriter, r *http.Request, u store.User) error {
	picture, name, err := readMeal(r)
	if err != nil {
		return err
	}
	if hidden, err := s.store.HidesFigures(r.Context(), u.ID); err != nil {
		return err
	} else if hidden {
		return noFigures
	}
	return askAbout(s, w, r, u, false, func(ctx context.Context) (draw.Estimate, error) { return s.opt.Look.Estimate(ctx, picture, name) })
}

func (s *server) correctEstimate(w http.ResponseWriter, r *http.Request, u store.User) error {
	var in struct {
		Name  string      `json:"name"`
		Foods []draw.Seen `json:"foods"`
		Said  string      `json:"said"`
	}
	if err := read(r, &in); err != nil {
		return err
	}
	name, err := checkMealName(in.Name)
	if err != nil {
		return err
	}
	if in.Said = meals.Tidy(in.Said); in.Said == "" || utf8.RuneCountInString(in.Said) > draw.MostSaid {
		return invalid(fieldError{"said", "Say what is different, in 1 to 1,200 letters."})
	}
	if len(in.Foods) < 1 || len(in.Foods) > 20 {
		return invalid(fieldError{"foods", "Send the 1 to 20 foods of the estimate."})
	}
	for i := range in.Foods {
		if f := &in.Foods[i]; utf8.RuneCountInString(f.Name) > 60 || len(f.Parts) > 20 || len(f.LeftOut) > 10 || !f.Fill() {
			return invalid(fieldError{"foods", "Send the foods as they came, with the grams as they are now."})
		}
	}
	if hidden, err := s.store.HidesFigures(r.Context(), u.ID); err != nil {
		return err
	} else if hidden {
		return noFigures
	}
	return askAbout(s, w, r, u, false, func(ctx context.Context) (draw.Estimate, error) {
		return s.opt.Look.Correct(ctx, name, in.Foods, in.Said)
	})
}

func (s *server) writeRecipe(w http.ResponseWriter, r *http.Request, u store.User) error {
	picture, name, err := readMeal(r)
	if err != nil {
		return err
	}
	return askAbout(s, w, r, u, false, func(ctx context.Context) (draw.Recipe, error) { return s.opt.Look.Recipe(ctx, picture, name) })
}
