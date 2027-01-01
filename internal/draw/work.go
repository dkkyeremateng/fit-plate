package draw

import (
	"context"
	"errors"
	"log/slog"
	"time"

	"fitplate/internal/store"
)

// How many drawings one person can have made in 24 hours, and everyone together in 30 days unless the server's owner says something else.
const (
	ADay        = 10
	UsualAMonth = 200
)

// pauses are the waits before another try, when the service was busy or couldn't be reached.
var pauses = []time.Duration{time.Minute, 10 * time.Minute, time.Hour, 6 * time.Hour}

// Artist works through the line of pictures, one at a time.
type Artist struct {
	Month   int // how many everyone together can have made in 30 days
	service *Service
	store   *store.Store
	log     *slog.Logger
	bell    chan struct{}
}

// NewArtist prepares one. It does nothing until Work.
func NewArtist(s *Service, st *store.Store, month int, log *slog.Logger) *Artist {
	return &Artist{month, s, st, log, make(chan struct{}, 1)}
}

// Service is the name of the service that draws, or empty when nothing does.
func (a *Artist) Service() string {
	if a == nil {
		return ""
	}
	return a.service.Name
}

// Ring says there is something new in the line.
func (a *Artist) Ring() {
	select {
	case a.bell <- struct{}{}:
	default: // it was told already
	}
}

// Work draws until ctx ends.
func (a *Artist) Work(ctx context.Context) {
	if err := a.store.ResumeDrawings(ctx); err != nil && ctx.Err() == nil {
		a.log.ErrorContext(ctx, "could not go on with the drawings", "error", err)
	}
	for {
		for a.Next(ctx) {
		}
		select {
		case <-ctx.Done():
			return
		case <-a.bell:
		case <-time.After(time.Minute): // for what has to be tried again
		}
	}
}

// Next draws one picture. It says false when there is nothing to do now.
func (a *Artist) Next(ctx context.Context) bool {
	job, err := a.store.NextDrawing(ctx, a.Service(), a.Month, 2*patience)
	if err != nil {
		if !errors.Is(err, store.ErrNotFound) && ctx.Err() == nil {
			a.log.ErrorContext(ctx, "could not look for a picture to draw", "error", err)
		}
		return false
	}
	from := time.Now()
	made, err := a.service.Draw(ctx, job.Photo, job.Name)
	if ctx.Err() != nil {
		return false // it goes on when the server starts again
	}
	if err == nil {
		if err := a.store.KeepDrawing(ctx, job.ID, made); err != nil {
			a.log.ErrorContext(ctx, "could not keep a drawing", "error", err)
			return false
		}
		a.log.InfoContext(ctx, "a meal was drawn", "seconds", int(time.Since(from).Seconds()))
		return true
	}
	again := pauses
	if errors.Is(err, errNo) {
		again = nil
	}
	if about := (setupError{}); errors.As(err, &about) {
		a.log.ErrorContext(ctx, "the picture service refuses this server, so check its key and credit", "error", err)
	} else {
		a.log.WarnContext(ctx, "a meal wasn't drawn", "error", err, "try", job.Tries)
	}
	if err := a.store.MissDrawing(ctx, job, again, Free(err)); err != nil {
		a.log.ErrorContext(ctx, "could not put a picture back in the line", "error", err)
		return false
	}
	return true
}
