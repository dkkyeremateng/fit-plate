package store

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"maps"
	"slices"
	"time"

	"fitplate/internal/meals"

	"github.com/google/uuid"
)

// What someone asked to add for everyone, the answers, and what everyone has because of it.

// The states of a request.
const (
	Waiting = "waiting"
	Added   = "added"
	Refused = "refused"
	Removed = "removed" // it was added, and taken out again
)

// Library is what comes with the app and what was added for everyone. The caller must not change it.
func (s *Store) Library() *meals.Library { return s.library.Load() }

// fetchLibrary reads what everyone has again, after a change that is saved.
func (s *Store) fetchLibrary(ctx context.Context) error {
	s.fetching.Lock()
	defer s.fetching.Unlock()
	l, err := readLibrary(ctx, s.db)
	if err == nil {
		s.library.Store(l)
	}
	return err
}

func readLibrary(ctx context.Context, q querier) (*meals.Library, error) {
	var own meals.Own
	err := each(ctx, q, func(r *sql.Rows) error {
		var id, kind, doc string
		if err := r.Scan(&id, &kind, &doc); err != nil {
			return err
		}
		if kind == "food" {
			own.Foods = append(own.Foods, meals.OwnFood{})
			f := &own.Foods[len(own.Foods)-1]
			f.ID = id
			return json.Unmarshal([]byte(doc), f)
		}
		own.Meals = append(own.Meals, meals.OwnMeal{})
		m := &own.Meals[len(own.Meals)-1]
		m.ID = id
		return json.Unmarshal([]byte(doc), m)
	}, "SELECT id, kind, doc FROM shared_items ORDER BY added_at, id")
	return meals.BuiltIn().Wider(own), err
}

/* ---- Asking ---- */

// Ask is the last time someone asked to add one of their own foods or meals for everyone.
type Ask struct {
	From    string // their account
	State   string
	Reason  string
	Asked   time.Time
	Decided *time.Time
}

func readAsks(ctx context.Context, q querier, kitchen string) (map[string]Ask, error) {
	out := map[string]Ask{}
	return out, each(ctx, q, func(r *sql.Rows) error {
		var a Ask
		var item string
		var asked int64
		var decided *int64
		err := r.Scan(&item, &a.From, &a.State, &a.Reason, &asked, &decided)
		a.Asked, a.Decided = time.UnixMilli(asked).UTC(), moment(decided)
		out[item] = a
		return err
	}, "SELECT item_id, from_user_id, state, coalesce(reason, ''), asked_at, decided_at FROM share_requests r JOIN kitchen_members m ON m.user_id = r.from_user_id WHERE m.kitchen_id = ? ORDER BY r.rowid", kitchen)
}

// Asked is what goes to the person who checks it: a food, or a meal with the kitchen's own foods in it.
type Asked struct {
	Food  *meals.OwnFood           `json:"food,omitempty"`
	Meal  *meals.OwnMeal           `json:"meal,omitempty"`
	Foods map[string]meals.OwnFood `json:"foods,omitempty"`
}

// The fewest steps that explain a recipe.
const fewestSteps = 2

// Unfit says what a food or a meal still needs before everyone can have it: steps or values.
func Unfit(l *meals.Library, id string) (needs []string) {
	if f, ok := l.FindFood(id); ok && f.Unknown {
		return []string{"values"}
	}
	if m, ok := l.Find(id); ok {
		if len(m.Steps) < fewestSteps {
			needs = append(needs, "steps")
		}
		if len(m.Unknown) > 0 {
			needs = append(needs, "values")
		}
	}
	return needs
}

// asked makes the copy to check. Nil when there is no such food or meal, or when it isn't fit for everyone.
func (t *Table) asked(id string) *Asked {
	if len(Unfit(t.Library, id)) > 0 {
		return nil
	}
	if f, ok := t.OwnFood(id); ok {
		return &Asked{Food: &f}
	}
	m, ok := t.OwnMeal(id)
	if !ok {
		return nil
	}
	m.Planned = false // whether it comes up in everyone's weeks is for the person who checks it
	m.From, m.Instead = "", false
	out := &Asked{Meal: &m, Foods: map[string]meals.OwnFood{}}
	for _, i := range m.Foods {
		if f, ok := t.OwnFood(i.Food); ok {
			if _, had := t.Shared.FindFood(i.Food); !had {
				out.Foods[f.ID] = f
			}
		} else if _, ok := t.Library.FindFood(i.Food); !ok {
			return nil
		}
	}
	return out
}

// AskForAll asks to add an own food or meal for everyone. Check looks at it first, and has to refuse what isn't fit.
func (s *Store) AskForAll(ctx context.Context, userID, today, id string, check func(*Table) error) (*Table, error) {
	return s.changeOwn(ctx, userID, today, func(tx *sql.Tx, t *Table) error {
		if err := check(t); err != nil {
			return err
		}
		copied, kind := t.asked(id), "food"
		if copied == nil {
			return ErrNotFound
		}
		if copied.Meal != nil {
			kind = "meal"
		}
		doc, err := json.Marshal(copied)
		if err != nil {
			return err
		}
		var n int
		if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM share_requests WHERE item_id = ? AND state = 'waiting'", id).Scan(&n); err != nil {
			return err
		}
		if n > 0 { // someone who shared the kitchen before asked for the same thing
			return ErrTaken
		}
		if err := tx.QueryRowContext(ctx, "SELECT count(*) FROM share_requests WHERE from_user_id = ? AND state = 'waiting'", userID).Scan(&n); err != nil {
			return err
		}
		if n >= mostWaiting {
			return ErrTooMany
		}
		_, err = tx.ExecContext(ctx, "INSERT INTO share_requests (id, item_id, kind, from_user_id, doc, asked_at) VALUES (?, ?, ?, ?, ?, ?)", uuid.NewString(), id, kind, userID, string(doc), s.now())
		return err
	}, nil, nil)
}

const mostWaiting = 20

// Unask takes back a request that has no answer yet. Either of two people who share a kitchen can do that.
func (s *Store) Unask(ctx context.Context, userID, today, id string) (*Table, error) {
	return s.changeOwn(ctx, userID, today, func(tx *sql.Tx, t *Table) error { return unask(ctx, tx, t.Kitchen, id) }, nil, nil)
}

func unask(ctx context.Context, tx *sql.Tx, kitchen, id string) error {
	_, err := tx.ExecContext(ctx, "DELETE FROM share_requests WHERE item_id = ? AND state = 'waiting' AND from_user_id IN (SELECT user_id FROM kitchen_members WHERE kitchen_id = ?)", id, kitchen)
	return err
}

// followOwn keeps the copies that wait for an answer the same as what they came from. A request for something that is
// gone, or that nobody could cook from any more, is taken back.
func (s *Store) followOwn(ctx context.Context, tx *sql.Tx, t *Table) error {
	for id, a := range t.Asks {
		if a.State != Waiting {
			continue
		}
		now := t.asked(id)
		if now == nil {
			delete(t.Asks, id)
			if err := unask(ctx, tx, t.Kitchen, id); err != nil {
				return err
			}
			continue
		}
		doc, err := json.Marshal(now)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, "UPDATE share_requests SET doc = ?1, version = version + 1 WHERE item_id = ?2 AND from_user_id = ?3 AND state = 'waiting' AND doc <> ?1", string(doc), id, a.From); err != nil {
			return err
		}
	}
	return nil
}

/* ---- Checking ---- */

// Request is one thing that someone asked to add for everyone, for the person who checks it.
type Request struct {
	ID      string
	Item    string
	From    string // a name
	Version int
	Ask
	By string // who answered, if their account is still there
	Asked
}

// Name is what the food or the meal is called.
func (r *Request) Name() string {
	if r.Meal != nil {
		return r.Meal.Name
	}
	return r.Food.Name
}

const requestColumns = "r.id, r.item_id, u.name, r.version, r.state, coalesce(r.reason, ''), r.asked_at, r.decided_at, coalesce(b.name, ''), r.doc FROM share_requests r JOIN users u ON u.id = r.from_user_id LEFT JOIN users b ON b.id = r.decided_by"

func scanRequest(row interface{ Scan(...any) error }) (Request, error) {
	var r Request
	var asked int64
	var decided *int64
	var doc string
	if err := row.Scan(&r.ID, &r.Item, &r.From, &r.Version, &r.State, &r.Reason, &asked, &decided, &r.By, &doc); err != nil {
		return r, missing(err)
	}
	r.Ask.Asked, r.Decided = time.UnixMilli(asked).UTC(), moment(decided)
	if err := json.Unmarshal([]byte(doc), &r.Asked); err != nil {
		return r, err
	}
	if r.Food != nil {
		r.Food.ID = r.Item
	}
	if r.Meal != nil {
		r.Meal.ID = r.Item
	}
	for id, f := range r.Foods {
		f.ID = id
		r.Foods[id] = f
	}
	return r, nil
}

// drop takes out the foods that everyone got in the meantime.
func (r *Request) drop(l *meals.Library) {
	maps.DeleteFunc(r.Foods, func(id string, _ meals.OwnFood) bool { _, ok := l.FindFood(id); return ok })
}

// News lists the foods in a request that nobody else has, in the order of the pot.
func (r *Request) News() (list []meals.OwnFood) {
	if r.Food != nil {
		return []meals.OwnFood{*r.Food}
	}
	for _, i := range r.Meal.Foods {
		if f, ok := r.Foods[i.Food]; ok {
			list = append(list, f)
		}
	}
	return list
}

// Shared is something that was added for everyone.
type Shared struct {
	ID      string
	Food    *meals.OwnFood
	Meal    *meals.OwnMeal
	Added   time.Time
	By      string // who checked it, if their account is still there
	Changed *time.Time
}

const lastAnswers = 50

// Review is everything for the people who check: what waits, the oldest first, the last answers, and what everyone has.
func (s *Store) Review(ctx context.Context) (waiting, answered []Request, shared []Shared, err error) {
	l := s.Library()
	read := func(into *[]Request) func(*sql.Rows) error {
		return func(rows *sql.Rows) error {
			r, err := scanRequest(rows)
			if err != nil {
				return err
			}
			r.drop(l)
			*into = append(*into, r)
			return nil
		}
	}
	err = errors.Join(
		each(ctx, s.db, read(&waiting), "SELECT "+requestColumns+" WHERE r.state = 'waiting' ORDER BY r.rowid"),
		each(ctx, s.db, read(&answered), "SELECT "+requestColumns+" WHERE r.state <> 'waiting' ORDER BY r.decided_at DESC, r.rowid DESC LIMIT ?", lastAnswers),
		each(ctx, s.db, func(rows *sql.Rows) error {
			var x Shared
			var kind, doc string
			var added int64
			var changed *int64
			if err := rows.Scan(&x.ID, &kind, &doc, &added, &x.By, &changed); err != nil {
				return err
			}
			x.Added, x.Changed = time.UnixMilli(added).UTC(), moment(changed)
			shared = append(shared, x)
			return shared[len(shared)-1].read(kind, doc)
		}, "SELECT i.id, kind, doc, added_at, coalesce(name, ''), changed_at FROM shared_items i LEFT JOIN users u ON u.id = added_by ORDER BY added_at DESC, i.id"))
	return waiting, answered, shared, err
}

func (x *Shared) read(kind, doc string) error {
	if kind == "food" {
		x.Food = &meals.OwnFood{ID: x.ID}
		return json.Unmarshal([]byte(doc), x.Food)
	}
	x.Meal = &meals.OwnMeal{ID: x.ID}
	return json.Unmarshal([]byte(doc), x.Meal)
}

// Decide answers a request. Decide looks at it as it is now, next to what everyone has, and gives back what to add, or
// else the reason not to. ErrRevision means it was changed or answered since the version that the reviewer saw.
func (s *Store) Decide(ctx context.Context, by, id string, version int, decide func(*Request, *meals.Library) (meals.Own, string, error)) error {
	err := s.write(ctx, func(tx *sql.Tx) error {
		r, err := scanRequest(tx.QueryRowContext(ctx, "SELECT "+requestColumns+" WHERE r.id = ?", id))
		if err != nil {
			return err
		}
		if r.State != Waiting || r.Version != version {
			return ErrRevision
		}
		l, err := readLibrary(ctx, tx)
		if err != nil {
			return err
		}
		r.drop(l)
		add, reason, err := decide(&r, l)
		if err != nil {
			return err
		}
		if reason != "" {
			_, err := tx.ExecContext(ctx, "UPDATE share_requests SET state = 'refused', reason = ?, decided_at = ?, decided_by = ? WHERE id = ?", reason, s.now(), by, id)
			return err
		}
		put := func(id, kind string, item any) error {
			doc, err := json.Marshal(item)
			if err != nil {
				return err
			}
			if _, err := tx.ExecContext(ctx, "INSERT INTO shared_items (id, kind, doc, added_at, added_by) VALUES (?, ?, ?, ?, ?)", id, kind, string(doc), s.now(), by); err != nil {
				return err
			}
			// A food that came along with a meal can have its own request, which this answers too.
			_, err = tx.ExecContext(ctx, "UPDATE share_requests SET state = 'added', decided_at = ?, decided_by = ? WHERE item_id = ? AND state = 'waiting'", s.now(), by, id)
			return err
		}
		for _, f := range add.Foods {
			if err := put(f.ID, "food", f); err != nil {
				return err
			}
		}
		for _, m := range add.Meals {
			if err := put(m.ID, "meal", m); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return err
	}
	return s.fetchLibrary(context.WithoutCancel(ctx)) // it is saved, so everyone gets it even if the reviewer hangs up
}

func readShared(ctx context.Context, tx *sql.Tx, id string) (x Shared, kind string, err error) {
	var doc string
	if err := tx.QueryRowContext(ctx, "SELECT kind, doc FROM shared_items WHERE id = ?", id).Scan(&kind, &doc); err != nil {
		return x, kind, missing(err)
	}
	x.ID = id
	return x, kind, x.read(kind, doc)
}

// ChangeShared corrects something that everyone has.
func (s *Store) ChangeShared(ctx context.Context, by, id string, change func(*Shared, *meals.Library) error) error {
	err := s.write(ctx, func(tx *sql.Tx) error {
		x, _, err := readShared(ctx, tx, id)
		if err != nil {
			return err
		}
		l, err := readLibrary(ctx, tx)
		if err != nil {
			return err
		}
		if err := change(&x, l); err != nil {
			return err
		}
		item := any(x.Meal)
		if x.Food != nil {
			item = x.Food
		}
		doc, err := json.Marshal(item)
		if err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, "UPDATE shared_items SET doc = ?, changed_at = ?, changed_by = ? WHERE id = ?", string(doc), s.now(), by, id)
		return err
	})
	if err != nil {
		return err
	}
	return s.fetchLibrary(context.WithoutCancel(ctx))
}

// RemoveShared takes something out for everyone, and tells the person who asked why. Kitchens that use a food in a meal
// of their own get their own copy of it. A meal leaves the days to come. Check can refuse.
func (s *Store) RemoveShared(ctx context.Context, by, id, reason string, check func(l *meals.Library) error) error {
	err := s.write(ctx, func(tx *sql.Tx) error {
		_, kind, err := readShared(ctx, tx, id)
		if err != nil {
			return err
		}
		l, err := readLibrary(ctx, tx)
		if err != nil {
			return err
		}
		if err := check(l); err != nil {
			return err
		}
		if kind == "food" {
			_, err = tx.ExecContext(ctx, `INSERT INTO kitchen_own (kitchen_id, id, kind, doc, added_at, updated_at) SELECT DISTINCT k.kitchen_id, s.id, 'food', s.doc, ?2, ?2 FROM shared_items s, kitchen_own k, json_each(k.doc, '$.foods') f
				WHERE s.id = ?1 AND k.kind = 'meal' AND f.value ->> 'food' = ?1 ON CONFLICT DO NOTHING`, id, s.now())
		} else {
			yesterday := s.Now().UTC().AddDate(0, 0, -1).Format(time.DateOnly) // it can still be yesterday where someone is
			_, err = tx.ExecContext(ctx, "DELETE FROM planned_meals WHERE meal_id = ?1 AND on_date >= ?2 AND NOT EXISTS (SELECT 1 FROM kitchen_own o WHERE o.kitchen_id = planned_meals.kitchen_id AND o.id = ?1)", id, yesterday)
		}
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, "UPDATE share_requests SET state = 'removed', reason = ?, decided_at = ?, decided_by = ? WHERE item_id = ? AND state = 'added'", reason, s.now(), by, id); err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, "DELETE FROM shared_items WHERE id = ?", id)
		return err
	})
	if err != nil {
		return err
	}
	return s.fetchLibrary(context.WithoutCancel(ctx))
}

// Uses lists the meals that everyone has with a food in them.
func Uses(l *meals.Library, food string) (names []string) {
	for _, m := range l.Meals {
		if m.Shared && slices.ContainsFunc(m.Ingredients, func(i meals.Amount) bool { return i.Food == food }) {
			names = append(names, m.Name)
		}
	}
	return names
}

// LetReview says whether someone checks what people ask to add for everyone.
func (s *Store) LetReview(ctx context.Context, userID string, on bool) error {
	_, err := s.db.ExecContext(ctx, "UPDATE users SET can_review = ? WHERE id = ?", on, userID)
	return err
}
