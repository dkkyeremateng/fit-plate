package store

import (
	"context"
	"database/sql"
	"errors"
	"time"
)

// ErrEnoughEstimates means this person, or everyone together, asked as often as is allowed for now.
var ErrEnoughEstimates = errors.New("enough estimates for now")

// LetEstimate says whether someone can have figures and recipes made from their pictures of meals.
func (s *Store) LetEstimate(ctx context.Context, userID string, on bool) error {
	_, err := s.db.ExecContext(ctx, "UPDATE users SET can_estimate = ? WHERE id = ?", on, userID)
	return err
}

// CountEstimate counts one question about a picture before it is asked, because each one costs money whatever comes back.
// Nothing else about it is kept. Names are counted apart from the rest. aDay is for one person in 24 hours, aMonth for everyone together in 30 days.
func (s *Store) CountEstimate(ctx context.Context, userID string, naming bool, aDay, aMonth int) error {
	return s.write(ctx, func(tx *sql.Tx) error {
		now := s.Now()
		since := func(ago time.Duration) int64 { return now.Add(-ago).UnixMilli() }
		var mine, all int
		if err := tx.QueryRowContext(ctx, "SELECT (SELECT count(*) FROM estimate_calls WHERE naming = ?1 AND user_id = ?2 AND at > ?3), (SELECT count(*) FROM estimate_calls WHERE naming = ?1 AND at > ?4)", naming, userID, since(day), since(30*day)).Scan(&mine, &all); err != nil {
			return err
		}
		if mine >= aDay || all >= aMonth {
			return ErrEnoughEstimates
		}
		_, err := tx.ExecContext(ctx, "INSERT INTO estimate_calls (at, user_id, naming) VALUES (?, ?, ?)", now.UnixMilli(), userID, naming)
		return err
	})
}
