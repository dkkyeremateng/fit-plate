package push

import (
	"context"
	"errors"
	"log/slog"
	"sync"
	"time"

	"fitplate/internal/store"
)

// Remind looks once a minute for people to remind, until ctx ends.
func Remind(ctx context.Context, st *store.Store, sender *Sender, log *slog.Logger) {
	for {
		Round(ctx, st, sender, log)
		select {
		case <-ctx.Done():
			return
		case <-time.After(time.Until(time.Now().Truncate(time.Minute).Add(time.Minute))):
		}
	}
}

// pauses are the waits before trying again when a push service is busy.
var pauses = []time.Duration{2 * time.Second, 10 * time.Second}

// Round sends the reminders that are due now.
func Round(ctx context.Context, st *store.Store, sender *Sender, log *slog.Logger) {
	endpoints, err := st.TakeReminders(ctx)
	if err != nil {
		if ctx.Err() == nil {
			log.ErrorContext(ctx, "could not look for reminders", "error", err)
		}
		return
	}
	var all sync.WaitGroup
	few := make(chan struct{}, 8)
	for _, endpoint := range endpoints {
		few <- struct{}{}
		all.Go(func() {
			defer func() { <-few }()
			err := sender.Send(ctx, endpoint)
			for _, pause := range pauses {
				if !errors.Is(err, errLater) {
					break
				}
				select {
				case <-ctx.Done():
				case <-time.After(pause):
				}
				err = sender.Send(ctx, endpoint)
			}
			if errors.Is(err, ErrGone) {
				err = st.ForgetEndpoint(ctx, endpoint)
			}
			if err != nil {
				log.WarnContext(ctx, "a reminder wasn't sent", "error", err)
			}
		})
	}
	all.Wait()
	if len(endpoints) > 0 {
		log.InfoContext(ctx, "reminders", "phones", len(endpoints))
	}
}
