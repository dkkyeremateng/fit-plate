package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"maps"

	"fitplate/internal/market"
	"fitplate/internal/meals"
	"fitplate/internal/training"
)

func readMarketState(ctx context.Context, q querier, kitchen string) (state market.State, err error) {
	var raw string
	err = q.QueryRowContext(ctx, "SELECT state FROM kitchen_markets WHERE kitchen_id = ?", kitchen).Scan(&raw)
	if err == nil {
		err = json.Unmarshal([]byte(raw), &state)
	} else if errors.Is(err, sql.ErrNoRows) {
		err = nil
	}
	return state, err
}

// bringMarket takes someone's choices along to the kitchen they join.
func bringMarket(ctx context.Context, tx *sql.Tx, from, to string) error {
	own, _, err := readOwn(ctx, tx, from)
	if err != nil {
		return err
	}
	theirs, err := readMarketState(ctx, tx, from)
	if err != nil {
		return err
	}
	state, err := readMarketState(ctx, tx, to)
	if err != nil {
		return err
	}
	ids := []string{}
	for _, f := range own.Foods {
		ids = append(ids, f.ID)
	}
	m := market.Market{State: state}
	m.Bring(theirs, ids)
	return saveMarket(ctx, tx, to, &m)
}

func readMarket(ctx context.Context, q querier, t *Table) (*market.Market, error) {
	state, err := readMarketState(ctx, q, t.Kitchen)
	if err != nil {
		return nil, err
	}
	plan, cooked := maps.Clone(t.Plan), maps.Clone(t.Cooked)
	from, last := state.Since(t.Today), training.AddDays(training.Monday(t.Today), -7)
	if home := state.HomeSince(); from == "" || home != "" && home < from {
		from = home
	}
	if from == "" || from >= last {
		return market.New(t.Library, state, t.Today, t.Eaters(), plan, cooked), nil
	}
	// A bigger shop that is running was for its first days too, and what they had at home was used on them.
	err = each(ctx, q, func(r *sql.Rows) error {
		var day, time, meal, on string
		err := r.Scan(&day, &time, &meal, &on)
		if plan[day] == nil {
			plan[day], cooked[day] = map[string]string{}, map[string]string{}
		}
		plan[day][time], cooked[day][time] = meal, on
		return err
	}, "SELECT on_date, time_id, coalesce(meal_id, ''), coalesce(cooked_on, '') FROM planned_meals WHERE kitchen_id = ? AND on_date >= ? AND on_date < ?", t.Kitchen, from, last)
	return market.New(t.Library, state, t.Today, t.Eaters(), plan, cooked), err
}

// Market reads the market lists of someone's kitchen, moved on to this week.
func (s *Store) Market(ctx context.Context, userID, today string) (*market.Market, error) {
	t, err := s.Table(ctx, userID, today)
	if err != nil {
		return nil, err
	}
	m, err := readMarket(ctx, s.db, t)
	if err != nil || !m.Behind() {
		return m, err
	}
	return s.changeMarket(ctx, userID, today, func(*market.Market) error { return nil })
}

// ChangeMarket changes what a kitchen remembers. Two people changing it at the same moment take turns.
func (s *Store) ChangeMarket(ctx context.Context, userID, today string, change func(*market.Market) error) (*market.Market, error) {
	if _, err := s.Table(ctx, userID, today); err != nil { // plans what has nothing yet
		return nil, err
	}
	return s.changeMarket(ctx, userID, today, change)
}

func (s *Store) changeMarket(ctx context.Context, userID, today string, change func(*market.Market) error) (m *market.Market, err error) {
	return m, s.write(ctx, func(tx *sql.Tx) error {
		kitchen, err := s.kitchenOf(ctx, tx, userID)
		if err != nil {
			return err
		}
		t, err := s.readTable(ctx, tx, userID, kitchen, today)
		if err != nil {
			return err
		}
		if m, err = readMarket(ctx, tx, t); err != nil {
			return err
		}
		m.MoveOn()
		past := m.Past()
		if err := change(m); err != nil {
			return err
		}
		if err := saveMarket(ctx, tx, kitchen, m); err != nil {
			return err
		}
		lost, fewer, was := t.Freezer && !m.Freezer, m.Fewer && !t.shops.Fewer, len(t.Mondays())
		if t.shops = m.State; !lost && !fewer && len(t.Mondays()) == was {
			return nil
		}
		if fewer { // the other way round nothing changes until a new week is planned
			t.clearAhead()
		}
		// Without a freezer nobody can cook for a whole week, and what was in it is gone.
		if t.Freezer = m.Freezer; lost && t.Cooking.Every == meals.Weekly {
			t.SetCooking(meals.Cooking{Every: 3, From: today})
		}
		t.settle()
		if err := t.save(ctx, tx); err != nil {
			return err
		}
		if err := s.keepPast(ctx, tx, t, past); err != nil {
			return err
		}
		m, err = readMarket(ctx, tx, t)
		return err
	})
}

func saveMarket(ctx context.Context, tx *sql.Tx, kitchen string, m *market.Market) error {
	raw, err := json.Marshal(m.State)
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, "INSERT INTO kitchen_markets (kitchen_id, state) VALUES (?, ?) ON CONFLICT DO UPDATE SET state = excluded.state", kitchen, string(raw))
	return err
}
