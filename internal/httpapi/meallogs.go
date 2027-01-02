package httpapi

import (
	"bytes"
	"errors"
	"image"
	"image/jpeg"
	"io"
	"net/http"
	"slices"
	"strings"
	"unicode/utf8"

	"fitplate/internal/meals"
	"fitplate/internal/store"
	"fitplate/internal/training"

	"github.com/google/uuid"
)

const (
	logPage     = 30 // days of logs in one page
	photoSide   = 1200
	mostPhotos  = 500
	photoGrade  = 80
	mostLogKcal = 5000
)

var (
	amounts    = []string{"half", "all", "more"}
	plateParts = []string{"third", "half", "two_thirds"}
)

type mealLogReply struct {
	ID        string       `json:"id"`
	Date      string       `json:"date"`
	TimeID    *string      `json:"time_id"`
	TimeName  string       `json:"time_name"`
	Planned   bool         `json:"planned"`
	MealID    *string      `json:"meal_id"`
	Name      string       `json:"name"`
	Amount    string       `json:"amount"`
	Kcal      *int         `json:"kcal"`
	Protein   *int         `json:"protein_g"`
	Carbs     *int         `json:"carbs_g"`
	Fat       *int         `json:"fat_g"`
	Photo     *string      `json:"photo"`
	Skipped   bool         `json:"skipped"`
	EatenAt   *int         `json:"eaten_at"`
	Estimated bool         `json:"estimated"`
	Label     *store.Label `json:"label"`

	Plate        *store.Plate `json:"plate"`
	With         *string      `json:"with"`
	SharePhoto   bool         `json:"share_photo"`
	PartnerFirst bool         `json:"partner_first"`

	Drawn   bool           `json:"drawn"`
	Drawing *store.Drawing `json:"drawing"`
}

func replyLogs(list []store.MealLog) []mealLogReply {
	out := []mealLogReply{}
	for _, l := range list {
		out = append(out, mealLogReply(l))
	}
	return out
}

// listMealLogs reads what someone ate, a month at a time. Nobody else can ever ask for it. A partner only sees the name
// and time of a meal marked as had together, under their notes.
func (s *server) listMealLogs(w http.ResponseWriter, r *http.Request, u store.User) error {
	before := r.URL.Query().Get("before")
	if before == "" {
		before = training.AddDays(s.today(u), 2)
	} else if training.AddDays(before, 0) != before {
		return invalid(fieldError{"before", "Use a day, such as 2026-03-02."})
	}
	from := training.AddDays(before, -logPage)
	list, err := s.store.MealLogs(r.Context(), u.ID, from, before)
	if err != nil {
		return err
	}
	last, err := s.store.LastLogBefore(r.Context(), u.ID, from)
	if err != nil {
		return err
	}
	var next *string
	if last != "" {
		next = orNil(training.AddDays(last, 1))
	}
	return reply(w, map[string]any{"logs": replyLogs(list), "next_before": next})
}

func logID(r *http.Request) (string, error) {
	id, err := uuid.Parse(r.PathValue("id"))
	if err != nil || len(r.PathValue("id")) != 36 {
		return "", invalid(fieldError{"id", "Use a UUID."})
	}
	return id.String(), nil
}

func (s *server) saveMealLog(w http.ResponseWriter, r *http.Request, u store.User) error {
	id, err := logID(r)
	if err != nil {
		return err
	}
	var in struct {
		Date     string  `json:"date"`
		TimeID   *string `json:"time_id"`
		TimeName string  `json:"time_name"`
		Planned  bool    `json:"planned"`
		MealID   *string `json:"meal_id"`
		Name     string  `json:"name"`
		Amount   string  `json:"amount"`
		Kcal     *int    `json:"kcal"`
		Protein  *int    `json:"protein_g"`
		Carbs    *int    `json:"carbs_g"`
		// The rest came later, so an older app leaves it out.
		Fat         *int         `json:"fat_g"`
		WithPartner *bool        `json:"with_partner"`
		SharePhoto  *bool        `json:"share_photo"`
		Offer       *string      `json:"offer"`
		Plate       *store.Plate `json:"plate"`
		Skipped     bool         `json:"skipped"`
		EatenAt     *int         `json:"eaten_at"`
		Estimated   bool         `json:"estimated"`
		Out         *bool        `json:"out"`
		Label       *store.Label `json:"label"`
		// Some apps send back what they got. These two only change with the picture.
		Drawn   any `json:"drawn"`
		Drawing any `json:"drawing"`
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
	words := func(text string, most int) bool {
		return strings.TrimSpace(text) != "" && utf8.RuneCountInString(text) <= most
	}
	between := func(n *int, most int) bool { return n == nil || *n >= 0 && *n <= most }
	today := s.today(u)
	check(training.AddDays(in.Date, 0) == in.Date && in.Date <= training.AddDays(today, 1) && in.Date >= training.AddDays(today, -2*365), "date", "Choose today or a day in the last two years.") // a phone that travels may be a day ahead
	usual := in.TimeID == nil || ownTime.MatchString(*in.TimeID) || slices.ContainsFunc(meals.UsualTimes(), func(t meals.Time) bool { return t.ID == *in.TimeID })
	check(usual, "time_id", "Use one of your meal times, or null for something extra.")
	check(words(in.TimeName, 24), "time_name", "Use 1 to 24 letters.")
	check(words(in.Name, 120), "name", "Use 1 to 120 letters.")
	check(in.MealID == nil || words(*in.MealID, 60), "meal_id", "Use a meal from the library, or null.") // it may be gone in a newer release
	check(slices.Contains(amounts, in.Amount), "amount", "Use half, all or more.")
	check(between(in.Kcal, mostLogKcal), "kcal", "Use 0 to 5,000 kcal.")
	check(between(in.Protein, 500), "protein_g", "Use 0 to 500 g.")
	check(between(in.Carbs, 1000), "carbs_g", "Use 0 to 1,000 g.")
	check(between(in.Fat, 500), "fat_g", "Use 0 to 500 g.")
	check(between(in.EatenAt, 24*60-1), "eaten_at", "Use minutes after midnight, or null.")
	if p := in.Plate; p != nil {
		part := func(whole, had *int, most int) bool {
			return between(whole, most) && (whole == nil) == (had == nil) && (whole == nil || *had <= *whole)
		}
		check(in.MealID == nil && slices.Contains(plateParts, p.Part) && part(p.Kcal, in.Kcal, mostLogKcal) && part(p.Protein, in.Protein, 500) && part(p.Carbs, in.Carbs, 1000) && part(p.Fat, in.Fat, 500),
			"plate", "Send the figures of the whole plate and of the part they had. Only for a meal they typed in.")
	}
	check(!in.Estimated || in.MealID == nil && !in.Skipped && (in.Kcal != nil || in.Protein != nil || in.Carbs != nil || in.Fat != nil), "estimated", "Only for figures of a meal they typed in.")
	if l := in.Label; l != nil {
		check(in.MealID == nil && !in.Skipped && (l.From == "label" || l.From == "known") && (l.Unit == "g" || l.Unit == "ml") && l.Size >= 1 && l.Size <= 5000 && meals.Values{Kcal: l.Kcal, Protein: l.Protein, Carbs: l.Carbs, Fat: l.Fat}.OnLabel(),
			"label", "Send the figures of a label for 100 g or 100 ml, and how much is in one. Only for something they typed in.")
	}
	together := store.Together{With: in.WithPartner, SharePhoto: in.SharePhoto}
	if in.Skipped {
		none := func(n *int) bool { return n != nil && *n == 0 }
		check(in.TimeID != nil && in.Plate == nil && none(in.Kcal) && none(in.Protein) && none(in.Carbs) && none(in.Fat), "skipped", "Send one of their meal times, 0 for every figure and no plate.")
		together.With, together.SharePhoto, in.EatenAt = new(bool), nil, nil // nobody had it
	}
	if in.Offer != nil {
		offer, err := uuid.Parse(*in.Offer)
		check(err == nil && len(*in.Offer) == 36, "offer", "Use the ID of the offer, or null.")
		together.Offer = offer.String()
	}
	check(in.Out == nil || in.TimeID != nil && !(*in.Out && (in.Planned || in.Skipped)), "out", "Only for one of their meal times, and not for the planned meal or a skipped one.")
	if len(wrong) > 0 {
		return invalid(wrong...)
	}
	err = s.store.SaveMealLog(r.Context(), u.ID, store.MealLog{ID: id, Date: in.Date, TimeID: in.TimeID, TimeName: strings.TrimSpace(in.TimeName), Planned: in.Planned, MealID: in.MealID, Name: strings.TrimSpace(in.Name), Amount: in.Amount, Kcal: in.Kcal, Protein: in.Protein, Carbs: in.Carbs, Fat: in.Fat, Plate: in.Plate, Skipped: in.Skipped, EatenAt: in.EatenAt, Estimated: in.Estimated, Label: in.Label}, together)
	if errors.Is(err, store.ErrTaken) {
		return idTaken
	} else if err != nil {
		return err
	}
	if in.Out != nil && in.Date >= training.AddDays(today, -outLate) {
		_, err := s.store.ChangeTable(r.Context(), u.ID, today, func(t *store.Table) (*store.Checked, error) {
			t.SetOut(&t.Me, in.Date, []string{*in.TimeID}, *in.Out)
			return nil, nil
		})
		if err != nil {
			return err
		}
	}
	return noContent(w)
}

func (s *server) removeMealLog(w http.ResponseWriter, r *http.Request, u store.User) error {
	id, err := logID(r)
	if err != nil {
		return err
	}
	if err := s.store.RemoveMealLog(r.Context(), u.ID, id); err != nil {
		return err
	}
	return noContent(w)
}

/* ---- Pictures ---- */

var noPhoto = notFound("There is no picture of that meal.")

func (s *server) getMealPhoto(w http.ResponseWriter, r *http.Request, u store.User) error {
	id, err := logID(r)
	if err != nil {
		return err
	}
	raw, tag, err := s.store.MealPhoto(r.Context(), u.ID, id)
	return replyPicture(w, r, raw, tag, err)
}

func replyPicture(w http.ResponseWriter, r *http.Request, raw []byte, tag string, err error) error {
	if errors.Is(err, store.ErrNotFound) {
		return noPhoto
	} else if err != nil {
		return err
	}
	w.Header().Set("Content-Type", "image/jpeg")
	w.Header().Set("Cache-Control", "private, no-cache")
	w.Header().Set("ETag", `"`+tag+`"`)
	if r.Header.Get("If-None-Match") == `"`+tag+`"` {
		w.WriteHeader(http.StatusNotModified)
		return nil
	}
	_, _ = w.Write(raw)
	return nil
}

const mostScans = 20 // a usual JPEG has 1 to 12

// drawing keeps a few pictures at a time from taking all the time and memory of a small server.
var drawing = make(chan struct{}, 2)

// readPicture draws a picture again before it is kept. That leaves out everything a phone hides in one, such as the place and time.
func readPicture(r *http.Request) ([]byte, error) { return cleanPicture(r.Body) }

func cleanPicture(from io.Reader) ([]byte, error) {
	raw, err := io.ReadAll(from)
	if tooBig := new(http.MaxBytesError); errors.As(err, &tooBig) {
		return nil, problem{Status: http.StatusRequestEntityTooLarge, Code: "too_large", Title: "Make the picture smaller first."}
	} else if err != nil {
		return nil, cutShort
	}
	bad := invalid(fieldError{"picture", "Send a JPEG of at most 1200 by 1200."})
	size, kind, err := image.DecodeConfig(bytes.NewReader(raw))
	if err != nil || kind != "jpeg" || size.Width < 1 || size.Height < 1 || size.Width > photoSide || size.Height > photoSide || bytes.Count(raw, []byte{0xff, 0xda}) > mostScans { // each scan draws the whole picture again
		return nil, bad
	}
	drawing <- struct{}{}
	defer func() { <-drawing }()
	picture, err := jpeg.Decode(bytes.NewReader(raw))
	if err != nil {
		return nil, bad
	}
	var clean bytes.Buffer
	err = jpeg.Encode(&clean, picture, &jpeg.Options{Quality: photoGrade})
	return clean.Bytes(), err
}

func (s *server) setMealPhoto(w http.ResponseWriter, r *http.Request, u store.User) error {
	id, err := logID(r)
	if err != nil {
		return err
	}
	picture, err := readPicture(r)
	if err != nil {
		return err
	}
	_, err = s.store.SetMealPhoto(r.Context(), u.ID, id, picture, mostPhotos)
	switch {
	case errors.Is(err, store.ErrNotFound):
		return notFound("Save the meal before its picture.")
	case errors.Is(err, store.ErrTaken):
		return problem{Status: http.StatusConflict, Code: "too_many_pictures", Title: "You have 500 pictures, which is the most. Remove an old one first."}
	case err != nil:
		return err
	}
	if err := s.drawNew(r, u, func(ask store.DrawAsk) (bool, error) { return s.store.DrawMeal(r.Context(), u.ID, id, ask) }); err != nil {
		return err
	}
	return s.replyLogPicture(w, r, u, id)
}

func (s *server) removeMealPhoto(w http.ResponseWriter, r *http.Request, u store.User) error {
	id, err := logID(r)
	if err != nil {
		return err
	}
	if err := s.store.RemoveMealPhoto(r.Context(), u.ID, id); err != nil {
		return err
	}
	return noContent(w)
}
