package store

import (
	"cmp"
	"context"
	"database/sql"
	"encoding/json"
	"maps"

	"fitplate/internal/market"
	"fitplate/internal/meals"

	"github.com/google/uuid"
)

// readOwn reads what a kitchen added, oldest first, and what is known of the pictures.
func readOwn(ctx context.Context, q querier, kitchen string) (own meals.Own, photos map[string]Picture, err error) {
	photos = map[string]Picture{}
	return own, photos, each(ctx, q, func(r *sql.Rows) error {
		var id, kind, doc string
		var tag, state, drawing *string
		var drawn bool
		if err := r.Scan(&id, &kind, &doc, &tag, &drawn, &state, &drawing); err != nil {
			return err
		}
		if kind == "food" {
			own.Foods = append(own.Foods, meals.OwnFood{ID: id})
			return json.Unmarshal([]byte(doc), &own.Foods[len(own.Foods)-1])
		}
		own.Meals = append(own.Meals, meals.OwnMeal{ID: id})
		m := &own.Meals[len(own.Meals)-1]
		err := json.Unmarshal([]byte(doc), m)
		if tag != nil {
			photos[m.ID] = Picture{*tag, drawn, drawingOf(state, drawing)}
		}
		return err
	}, "SELECT o.id, kind, doc, p.tag, coalesce(drawn, 0), d.state, d.tag FROM kitchen_own o LEFT JOIN kitchen_own_photos p ON p.kitchen_id = o.kitchen_id AND p.meal_id = o.id LEFT JOIN drawings d ON d.id = p.drawing_id WHERE o.kitchen_id = ? ORDER BY added_at, o.id", kitchen)
}

func (s *Store) saveOwn(ctx context.Context, tx *sql.Tx, kitchen, id, kind string, item any) error {
	doc, err := json.Marshal(item)
	if err != nil {
		return err
	}
	_, err = tx.ExecContext(ctx, "INSERT INTO kitchen_own (kitchen_id, id, kind, doc, added_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5) ON CONFLICT DO UPDATE SET doc = excluded.doc, updated_at = excluded.updated_at", kitchen, id, kind, string(doc), s.now())
	return err
}

func dropOwn(ctx context.Context, tx *sql.Tx, kitchen, id, kind string) error {
	_, err := tx.ExecContext(ctx, "DELETE FROM kitchen_own WHERE kitchen_id = ? AND id = ? AND kind = ?", kitchen, id, kind)
	return err
}

// SetOwnFood adds a food to someone's kitchen, or changes it. Check looks at it first, with the kitchen as it is at that moment.
// Every is how many weeks lie between two shops for a kitchen basic.
func (s *Store) SetOwnFood(ctx context.Context, userID, today string, food meals.OwnFood, every int, check func(*Table, *meals.OwnFood) error) (*Table, error) {
	return s.changeOwn(ctx, userID, today, func(tx *sql.Tx, t *Table) error {
		if err := check(t, &food); err != nil {
			return err
		}
		return s.saveOwn(ctx, tx, t.Kitchen, food.ID, "food", food)
	}, nil, func(m *market.Market) {
		if food.Category == meals.Basics {
			m.SetBasic(food.ID, every)
		} else {
			delete(m.Basics, food.ID)
		}
	})
}

// SetOwnMeal adds a meal to someone's kitchen, or changes it. What it takes from a packet, like honey, goes on the kitchen basics so it gets bought.
// When it starts to take the place of the meal it started from, it does that in the days to come too. With inPot it is what
// they really cooked, so what is left of that pot is this meal now.
func (s *Store) SetOwnMeal(ctx context.Context, userID, today string, meal meals.OwnMeal, inPot bool, check func(*Table, *meals.OwnMeal) error) (*Table, error) {
	place := ""
	return s.changeOwn(ctx, userID, today, func(tx *sql.Tx, t *Table) error {
		if err := check(t, &meal); err != nil {
			return err
		}
		if old, _ := t.OwnMeal(meal.ID); meal.Instead && (!old.Instead || old.From != meal.From) {
			place = meal.From
		}
		return s.saveOwn(ctx, tx, t.Kitchen, meal.ID, "meal", meal)
	}, func(tx *sql.Tx, t *Table) error {
		if inPot {
			if err := t.wasReally(ctx, tx, meal.From, meal.ID); err != nil {
				return err
			}
		}
		if place != "" {
			t.replace(place, meal.ID)
		}
		return nil
	}, func(m *market.Market) {
		for _, i := range meal.Foods {
			if f, ok := m.Library.FindFood(i.Food); ok && f.Spoon != nil && m.Every(f) == 0 {
				m.AnyBasic(f.ID) // they cook with it now, so a planned meal puts it on the list
			}
		}
	})
}

// RemoveOwnFood takes a food out of someone's kitchen, if it is there. Check can refuse that.
func (s *Store) RemoveOwnFood(ctx context.Context, userID, today, id string, check func(*Table) error) (*Table, error) {
	return s.changeOwn(ctx, userID, today, func(tx *sql.Tx, t *Table) error {
		if err := check(t); err != nil {
			return err
		}
		return dropOwn(ctx, tx, t.Kitchen, id, "food")
	}, nil, func(m *market.Market) { m.Forget(id) })
}

// replace puts a meal in the place of another one from today on. It leaves what somebody had already, what is cooked, and
// the days of someone who avoids a food in it, or who is vegetarian when it is not.
func (t *Table) replace(old, meal string) {
	for day, all := range t.Plan {
		for time, now := range all {
			if now == old && t.isToCome(day, time) && !t.Library.Refused(t.Eaters(), time, meal) {
				all[time] = meal
			}
		}
	}
}

// wasReally gives what is left of a pot that is cooked, or gets cooked today, another name. It stays the same pot. Who can't
// have it gets something else.
func (t *Table) wasReally(ctx context.Context, tx *sql.Tx, planned, cooked string) error {
	for day, all := range t.Plan {
		for time, now := range all {
			if day < t.Today || now != planned || cmp.Or(t.Cooked[day][time], day) > t.Today {
				continue
			}
			if t.Library.Refused(t.Eaters(), time, cooked) {
				delete(all, time)
				t.forget(day, time)
				continue
			}
			if _, err := tx.ExecContext(ctx, "UPDATE planned_meals SET meal_id = ? WHERE kitchen_id = ? AND on_date = ? AND time_id = ?", cooked, t.Kitchen, day, time); err != nil {
				return err
			}
			all[time], t.was[day][time] = cooked, cooked
		}
	}
	return nil
}

// isToCome says if a planned meal can still change: nobody had it, and it isn't cooked.
func (t *Table) isToCome(day, time string) bool {
	return day >= t.Today && len(t.had[[2]string{day, time}]) == 0 && !t.isCooked(day, time)
}

// putBack takes someone's own version of a meal off the days of a person who can't have it since it, or a food in it, was
// changed. What it took the place of comes back, or something else when that doesn't fit either.
func (t *Table) putBack(before *meals.Library) {
	for day, all := range t.Plan {
		for time, now := range all {
			m, ok := t.OwnMeal(now)
			if !ok || !m.Instead || !t.isToCome(day, time) || !t.Library.Refused(t.Eaters(), time, now) || before.Refused(t.Eaters(), time, now) {
				continue
			}
			if _, ok := t.Library.Find(m.From); ok && !t.Library.Refused(t.Eaters(), time, m.From) {
				all[time] = m.From
			} else {
				delete(all, time)
			}
		}
	}
}

// RemoveOwnMeal takes a meal out of someone's kitchen and its weeks, which get something else, or the meal whose place it took. What they logged stays.
func (s *Store) RemoveOwnMeal(ctx context.Context, userID, today, id string) (*Table, error) {
	return s.changeOwn(ctx, userID, today, func(tx *sql.Tx, t *Table) error {
		if m, _ := t.OwnMeal(id); m.Instead {
			if _, ok := t.Library.Find(m.From); ok {
				t.replace(id, m.From)
			}
		}
		for _, all := range t.Plan {
			for time, meal := range all {
				if meal == id {
					delete(all, time)
				}
			}
		}
		return dropOwn(ctx, tx, t.Kitchen, id, "meal")
	}, nil, func(m *market.Market) { m.Forget(id) }) // something they bought ready was on the list itself
}

// changeOwn changes what a kitchen added, then its plan and its market list, all in one go. After sees the kitchen with the change in it.
func (s *Store) changeOwn(ctx context.Context, userID, today string, change, after func(*sql.Tx, *Table) error, shop func(*market.Market)) (*Table, error) {
	return s.changeTable(ctx, userID, today, func(tx *sql.Tx, t *Table) (*Checked, error) {
		before := t.Library
		if err := change(tx, t); err != nil {
			return nil, err
		}
		if err := s.readOwn(ctx, tx, t); err != nil {
			return nil, err
		}
		if err := s.followOwn(ctx, tx, t); err != nil {
			return nil, err
		}
		t.putBack(before)
		if after != nil {
			if err := after(tx, t); err != nil {
				return nil, err
			}
		}
		for day, all := range t.Plan { // where nothing fitted, something may now
			maps.DeleteFunc(all, func(_, meal string) bool { return meal == "" && day >= today })
		}
		if shop == nil {
			return nil, nil
		}
		m, err := readMarket(ctx, tx, t)
		if err != nil {
			return nil, err
		}
		shop(m)
		return nil, saveMarket(ctx, tx, t.Kitchen, m)
	})
}

// OwnPhoto reads the picture of a meal that someone's kitchen added.
func (s *Store) OwnPhoto(ctx context.Context, userID, id string) (jpeg []byte, tag string, err error) {
	err = s.db.QueryRowContext(ctx, "SELECT jpeg, tag FROM kitchen_own_photos p JOIN kitchen_members m ON m.kitchen_id = p.kitchen_id WHERE m.user_id = ? AND p.meal_id = ?", userID, id).Scan(&jpeg, &tag)
	return jpeg, tag, missing(err)
}

// SetOwnPhoto keeps a picture for an own meal. ErrNotFound means there is no such meal.
func (s *Store) SetOwnPhoto(ctx context.Context, userID, today, id string, jpeg []byte) (*Table, error) {
	return s.changeOwn(ctx, userID, today, func(tx *sql.Tx, t *Table) error {
		if _, ok := t.OwnMeal(id); !ok {
			return ErrNotFound
		}
		var same bool // sent again, because the app didn't hear that it arrived
		if err := tx.QueryRowContext(ctx, "SELECT count(*) > 0 FROM kitchen_own_photos WHERE kitchen_id = ? AND meal_id = ? AND jpeg = ?", t.Kitchen, id, jpeg).Scan(&same); err != nil || same {
			return err
		}
		if _, err := tx.ExecContext(ctx, "UPDATE kitchen_own SET updated_at = ? WHERE kitchen_id = ? AND id = ?", s.now(), t.Kitchen, id); err != nil { // the newest one stays when two kitchens become one
			return err
		}
		_, err := tx.ExecContext(ctx, "INSERT INTO kitchen_own_photos (kitchen_id, meal_id, jpeg, tag) VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET jpeg = excluded.jpeg, tag = excluded.tag, drawn = 0, drawing_id = NULL", t.Kitchen, id, jpeg, uuid.NewString())
		return err
	}, nil, nil)
}

// RemoveOwnPhoto deletes the picture of an own meal, if there is one.
func (s *Store) RemoveOwnPhoto(ctx context.Context, userID, today, id string) (*Table, error) {
	return s.changeOwn(ctx, userID, today, func(tx *sql.Tx, t *Table) error {
		_, err := tx.ExecContext(ctx, "DELETE FROM kitchen_own_photos WHERE kitchen_id = ? AND meal_id = ?", t.Kitchen, id)
		return err
	}, nil, nil)
}

// copyOwn puts everything one kitchen added in another one too. Where both have the same thing, the newest stays, with its picture.
func copyOwn(ctx context.Context, tx *sql.Tx, from, to string) error {
	if _, err := tx.ExecContext(ctx, `DELETE FROM kitchen_own_photos WHERE kitchen_id = ?1 AND meal_id IN (SELECT n.id FROM kitchen_own n JOIN kitchen_own o ON o.id = n.id AND o.kitchen_id = ?1
			JOIN kitchen_own_photos p ON p.kitchen_id = n.kitchen_id AND p.meal_id = n.id WHERE n.kitchen_id = ?2 AND n.updated_at > o.updated_at)`, to, from); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO kitchen_own (kitchen_id, id, kind, doc, added_at, updated_at) SELECT ?, id, kind, doc, added_at, updated_at FROM kitchen_own WHERE kitchen_id = ?
		ON CONFLICT DO UPDATE SET doc = excluded.doc, updated_at = excluded.updated_at WHERE excluded.updated_at > updated_at`, to, from); err != nil {
		return err
	}
	_, err := tx.ExecContext(ctx, "INSERT INTO kitchen_own_photos (kitchen_id, meal_id, jpeg, tag, drawn, drawing_id) SELECT ?, meal_id, jpeg, tag, drawn, drawing_id FROM kitchen_own_photos WHERE kitchen_id = ? ON CONFLICT DO NOTHING", to, from)
	return err
}

func (s *Store) readOwn(ctx context.Context, q querier, t *Table) (err error) {
	if t.Own, t.Photos, err = readOwn(ctx, q, t.Kitchen); err != nil {
		return err
	}
	t.Shared = s.Library()
	t.Library = t.Shared.With(t.Own)
	t.Asks, err = readAsks(ctx, q, t.Kitchen)
	return err
}

// OwnFood finds a food that the kitchen added.
func (t *Table) OwnFood(id string) (meals.OwnFood, bool) {
	for _, f := range t.Own.Foods {
		if f.ID == id {
			return f, true
		}
	}
	return meals.OwnFood{}, false
}

// OwnMeal finds a meal that the kitchen added.
func (t *Table) OwnMeal(id string) (meals.OwnMeal, bool) {
	for _, m := range t.Own.Meals {
		if m.ID == id {
			return m, true
		}
	}
	return meals.OwnMeal{}, false
}
