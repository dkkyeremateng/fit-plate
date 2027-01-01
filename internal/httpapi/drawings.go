package httpapi

import (
	"errors"
	"net/http"

	"fitplate/internal/draw"
	"fitplate/internal/store"
)

// Pictures of meals, drawn in the style of the app. Nothing is sent before someone agreed to the service that gets it.

var (
	drawingsOff  = problem{Status: http.StatusConflict, Code: "drawings_off", Title: "Meal drawings are off. Turn them on under Settings first."}
	manyDrawings = problem{Status: http.StatusConflict, Code: "too_many_drawings", Title: "That is enough drawings for now. Try again another day."}
)

// drawingService is the one this person can have pictures drawn by, or nil.
func (s *server) drawingService(u store.User) *string {
	if !u.CanDraw {
		return nil
	}
	return orNil(s.opt.Draw.Service())
}

func (s *server) drawAsk(u store.User, again bool) store.DrawAsk {
	service := s.drawingService(u)
	if service == nil {
		return store.DrawAsk{Again: again}
	}
	return store.DrawAsk{On: u.DrawWith != nil && *u.DrawWith == *service, Again: again, Day: draw.ADay, Month: s.opt.Draw.Month}
}

type pictureReply struct {
	Photo   string         `json:"photo"`
	Drawn   bool           `json:"drawn"`
	Drawing *store.Drawing `json:"drawing"`
}

func (s *server) replyLogPicture(w http.ResponseWriter, r *http.Request, u store.User, id string) error {
	p, err := s.store.LogPicture(r.Context(), u.ID, id)
	if errors.Is(err, store.ErrNotFound) {
		return noPhoto
	} else if err != nil {
		return err
	}
	return reply(w, pictureReply{p.Tag, p.Drawn, p.Drawing})
}

func (s *server) getLogDrawing(w http.ResponseWriter, r *http.Request, u store.User) error {
	id, err := logID(r)
	if err != nil {
		return err
	}
	raw, tag, err := s.store.LogDrawing(r.Context(), u.ID, id)
	return replyPicture(w, r, raw, tag, err)
}

func (s *server) getOwnDrawing(w http.ResponseWriter, r *http.Request, u store.User) error {
	id, err := logID(r)
	if err != nil {
		return err
	}
	raw, tag, err := s.store.OwnDrawing(r.Context(), u.ID, id)
	return replyPicture(w, r, raw, tag, err)
}

// readShow is what someone wants to see: their photo or a drawing, and if that has to be a new one.
func readShow(r *http.Request) (drawing, again bool, err error) {
	var in struct {
		Show  string `json:"show"`
		Again bool   `json:"again"`
	}
	if err := read(r, &in); err != nil {
		return false, false, err
	}
	if in.Show != "photo" && in.Show != "drawing" {
		return false, false, invalid(fieldError{"show", "Use photo or drawing."})
	}
	return in.Show == "drawing", in.Again, nil
}

func drawProblem(err error) error {
	switch {
	case errors.Is(err, store.ErrNotFound):
		return noPhoto
	case errors.Is(err, store.ErrDrawingsOff):
		return drawingsOff
	case errors.Is(err, store.ErrEnoughDrawings):
		return manyDrawings
	}
	return err
}

func (s *server) showLog(w http.ResponseWriter, r *http.Request, u store.User) error {
	id, err := logID(r)
	if err != nil {
		return err
	}
	drawing, again, err := readShow(r)
	if err != nil {
		return err
	}
	if !drawing {
		err = s.store.PhotoOnly(r.Context(), u.ID, id)
	} else {
		var started bool
		if started, err = s.store.DrawMeal(r.Context(), u.ID, id, s.drawAsk(u, again)); err == nil && started {
			s.opt.Draw.Ring()
		}
	}
	if err != nil {
		return drawProblem(err)
	}
	return s.replyLogPicture(w, r, u, id)
}

func (s *server) showOwn(w http.ResponseWriter, r *http.Request, u store.User) error {
	drawing, again, err := readShow(r)
	if err != nil {
		return err
	}
	return s.changeOwn(w, r, u, func(id, today string) (*store.Table, error) {
		if !drawing {
			t, err := s.store.OwnPhotoOnly(r.Context(), u.ID, today, id)
			return t, drawProblem(err)
		}
		t, started, err := s.store.DrawOwn(r.Context(), u.ID, today, id, s.drawAsk(u, again))
		if err == nil && started {
			s.opt.Draw.Ring()
		}
		return t, drawProblem(err)
	})
}

// drawNew has a picture that was just added drawn, when this person agreed to that. The picture is kept already, so having
// had enough drawings for now is no reason to refuse it.
func (s *server) drawNew(r *http.Request, u store.User, start func(store.DrawAsk) (bool, error)) error {
	ask := s.drawAsk(u, false)
	if !ask.On {
		return nil
	}
	started, err := start(ask)
	if errors.Is(err, store.ErrEnoughDrawings) || errors.Is(err, store.ErrNotFound) { // or it was taken away in between
		return nil
	}
	if started {
		s.opt.Draw.Ring()
	}
	return err
}
