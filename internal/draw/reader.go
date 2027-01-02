package draw

import (
	"bytes"
	"context"
	_ "embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"math"
	"net/http"
	"slices"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"fitplate/internal/meals"
)

var (
	//go:embed name.txt
	nameWords string
	//go:embed estimate.txt
	estimateWords string
	//go:embed recipe.txt
	recipeWords string
	//go:embed plate.txt
	plateWords string
	//go:embed parts.txt
	partsWords string // for the plate, and for the recipe that comes with one
)

// How often one person can ask about a picture in 24 hours, and everyone together in 30 days unless the server's owner says something else.
const (
	LooksADay        = 20
	UsualLooksAMonth = 300
	NamesForALook    = 2 // names and the words for a plate cost about a third, so there can be this many for each of the above
)

// MostSaid is how many letters someone can send about an estimate: answers to three questions, and what else is different.
const MostSaid = 1200

// LookPatience is how long someone waits for an answer. Most take about 10 seconds.
const LookPatience = 50 * time.Second

const (
	mostFoods  = 15
	mostParts  = 15
	mostGrams  = 3000 // of one food on a plate
	cookedMark = "cooked_"
)

// ErrNoFood means the service saw nothing to eat in the picture.
var ErrNoFood = errors.New("there is no food in the picture")

// Reader says what is in a picture of a meal, and how to cook it.
type Reader struct {
	Month   int // how often everyone together can ask in 30 days
	service *Service
	log     *slog.Logger
	places  chan struct{} // a few at a time
}

// NewReader prepares one.
func NewReader(s *Service, month int, log *slog.Logger) *Reader {
	return &Reader{month, s, log, make(chan struct{}, 4)}
}

// Service is the name of the service that looks, or empty when nothing does.
func (r *Reader) Service() string {
	if r == nil {
		return ""
	}
	return r.service.Name
}

// Part is how many grams of something from the library went into a food. Food is the ID of a food as it is bought, or of a side with cooked_ before it.
type Part struct {
	Food  string  `json:"food"`
	Grams float64 `json:"grams"`
}

// Label is what the maker of something in a packet or bottle prints on it, for 100 g or ml. It takes the place of the parts.
type Label struct {
	From    string  `json:"from"` // label: read in the picture. known: what the service knows about the product
	Unit    string  `json:"unit"` // of the grams of the food, which are ml for a drink
	Kcal    float64 `json:"kcal"`
	Protein float64 `json:"protein_g"`
	Carbs   float64 `json:"carbs_g"`
	Fat     float64 `json:"fat_g"`
}

func (l Label) values() meals.Values {
	return meals.Values{Kcal: l.Kcal, Protein: l.Protein, Fat: l.Fat, Carbs: l.Carbs}
}

// can says if this could be on a label.
func (l Label) can() bool {
	return slices.Contains(labelFrom[1:], l.From) && slices.Contains(labelUnits, l.Unit) && l.values().OnLabel()
}

var labelFrom, labelUnits = []string{"none", "label", "known"}, []string{"g", "ml"}

// Seen is one food on a plate. The figures are worked out from its parts with the values of the library, not by the service. Only what has a label goes by that.
type Seen struct {
	Name    string   `json:"name"`
	Grams   float64  `json:"grams"`
	Parts   []Part   `json:"parts"`
	Label   *Label   `json:"label,omitempty"`
	LeftOut []string `json:"left_out"` // what is in it that the library has no values for, so the figures leave it out
	Kcal    float64  `json:"kcal"`
	Protein float64  `json:"protein_g"`
	Carbs   float64  `json:"carbs_g"`
	Fat     float64  `json:"fat_g"`
}

// Estimate is what is on a plate.
type Estimate struct {
	Foods     []Seen   `json:"foods"`
	Questions []string `json:"questions"` // what would change it most
}

// Names is what a meal could be called, the most likely one first. The others look the same in a picture.
type Names struct {
	Names []string `json:"names"`
}

// Recipe is a draft of an own meal, for the person to check.
type Recipe struct {
	Suits   string            `json:"suits"`
	Serves  int               `json:"serves"`
	Foods   []meals.Amount    `json:"foods"`
	Side    string            `json:"side"`
	Steps   []string          `json:"steps"`
	Minutes int               `json:"minutes"`
	Missing []string          `json:"missing"` // what goes in it that the library doesn't have, in words
	Unsure  []string          `json:"unsure"`  // what couldn't be told from the picture
	Plate   []meals.PlatePart `json:"plate"`   // what is on the plate in the picture
}

// Plate is what is on a plate, in words.
type Plate struct {
	Plate []meals.PlatePart `json:"plate"`
}

/* ---- What the service can choose from ---- */

type value struct {
	id, name string
	per      meals.Per // for 100 g
}

// values are the foods that count on a plate: as they are bought, and the sides as they are served.
var values = sync.OnceValue(func() (list []value) {
	lib := meals.BuiltIn()
	for _, f := range lib.Foods {
		if f.Per != nil {
			list = append(list, value{f.ID, f.Name + " (as bought: raw or dry)", *f.Per})
		}
	}
	for _, s := range lib.Sides {
		list = append(list, value{cookedMark + s.ID, s.Name + ", ready to eat", s.Per})
	}
	for _, id := range []string{"sugar", "margarine", "honey", "milk_powder", "milo"} { // basics that are more than a seasoning
		if f, ok := lib.FindFood(id); ok && f.Spoon != nil {
			list = append(list, value{f.ID, f.Name, f.Spoon.Per})
		}
	}
	return list
})

func valueOf(id string) (value, bool) {
	all := values()
	i := slices.IndexFunc(all, func(v value) bool { return v.id == id })
	if i < 0 {
		return value{}, false
	}
	return all[i], true
}

var estimateSystem = sync.OnceValue(func() string {
	var list strings.Builder
	for _, v := range values() {
		fmt.Fprintf(&list, "%s = %s, %.0f kcal per 100 g\n", v.id, v.name, v.per.Kcal)
	}
	return strings.Replace(estimateWords, "%FOODS%", list.String(), 1)
})

// ownSides are the ones someone's own meal can have. The rest cook in the pot.
func ownSides() []meals.Side {
	return slices.DeleteFunc(slices.Clone(meals.BuiltIn().Sides), func(s meals.Side) bool { return s.InPot })
}

var recipeSystem = sync.OnceValue(func() string {
	var foods, sides strings.Builder
	for _, f := range meals.BuiltIn().Foods {
		unit, per := f.Unit, f.Per
		if f.Spoon != nil {
			unit, per = f.Spoon.Unit, &f.Spoon.Per
		}
		in := "pieces"
		if len(unit) > 0 {
			in = unit[0]
		}
		switch {
		case in == "g":
			in = "grams, without bone"
		case per != nil:
			in += fmt.Sprintf(" (%g g each)", per.Grams)
		}
		fmt.Fprintf(&foods, "%s = %s, in %s\n", f.ID, f.Name, in)
	}
	for _, s := range ownSides() {
		fmt.Fprintf(&sides, "%s = %s\n", s.ID, s.Name)
	}
	return strings.NewReplacer("%FOODS%", foods.String(), "%SIDES%", sides.String(), "%PLATE%", strings.TrimSpace(partsWords)).Replace(recipeWords)
})

/* ---- The form of an answer ---- */

type shape = map[string]any

func object(fields shape) shape {
	names := make([]string, 0, len(fields))
	for name := range fields {
		names = append(names, name)
	}
	slices.Sort(names)
	return shape{"type": "object", "properties": fields, "required": names, "additionalProperties": false}
}

func list(of shape) shape      { return shape{"type": "array", "items": of} }
func oneOf(ids []string) shape { return shape{"type": "string", "enum": ids} }
func kind(name string) shape   { return shape{"type": name} }
func ids[T any](all []T, id func(T) string) (out []string) {
	for _, x := range all {
		out = append(out, id(x))
	}
	return out
}

var estimateShape = sync.OnceValue(func() shape {
	part := object(shape{"id": oneOf(ids(values(), func(v value) string { return v.id })), "grams": kind("number")})
	label := object(shape{"from": oneOf(labelFrom), "unit": oneOf(labelUnits), "kcal": kind("number"), "protein_g": kind("number"), "carbs_g": kind("number"), "fat_g": kind("number")})
	return object(shape{
		"food_in_picture": kind("boolean"), "size_from": kind("string"), "questions": list(kind("string")),
		"foods": list(object(shape{"name": kind("string"), "grams": kind("number"), "label": label, "made_of": list(part), "missing": list(kind("string"))})),
	})
})

var recipeShape = sync.OnceValue(func() shape {
	food := oneOf(ids(meals.BuiltIn().Foods, func(f meals.Food) string { return f.ID }))
	return object(shape{
		"food_in_picture": kind("boolean"), "suits": oneOf([]string{"breakfast", "main", "snack"}), "minutes": kind("integer"),
		"side":  oneOf(append([]string{"none"}, ids(ownSides(), func(s meals.Side) string { return s.ID })...)),
		"foods": list(object(shape{"food": food, "amount": kind("number")})), "missing": list(kind("string")), "steps": list(kind("string")), "unsure": list(kind("string")), "plate": partsShape(),
	})
})

func partsShape() shape {
	return list(object(shape{"part": oneOf(meals.PlateParts), "words": kind("string"), "quarters": kind("integer")}))
}

var plateShape = sync.OnceValue(func() shape {
	return object(shape{"food_in_picture": kind("boolean"), "plate": partsShape()})
})

/* ---- Asking ---- */

type seenAnswer struct {
	Food  bool `json:"food_in_picture"`
	Foods []struct {
		Name   string  `json:"name"`
		Grams  float64 `json:"grams"`
		MadeOf []struct {
			ID    string  `json:"id"`
			Grams float64 `json:"grams"`
		} `json:"made_of"`
		Missing []string `json:"missing"`
		Label   Label    `json:"label"`
	} `json:"foods"`
	Questions []string `json:"questions"`
}

// Estimate says what is on a plate and about how much. The picture and the name are all that is sent.
func (r *Reader) Estimate(ctx context.Context, photo []byte, name string) (Estimate, error) {
	var a seenAnswer
	if err := r.ask(ctx, "estimate", estimateSystem(), estimateShape(), fmt.Sprintf("They call it: %q.", plain(name)), photo, "medium", &a); err != nil {
		return Estimate{}, err
	}
	return a.estimate()
}

// Correct changes an estimate by what the person says about it. This time only words are sent.
func (r *Reader) Correct(ctx context.Context, name string, was []Seen, said string) (Estimate, error) {
	type part struct {
		Food  string  `json:"id"`
		Grams float64 `json:"grams"`
	}
	type food struct {
		Name    string   `json:"name"`
		Grams   float64  `json:"grams"`
		MadeOf  []part   `json:"made_of"`
		Missing []string `json:"missing"`
		Label   Label    `json:"label"`
	}
	foods := []food{}
	for _, f := range was {
		one := food{plain(f.Name), f.Grams, []part{}, []string{}, Label{From: "none", Unit: "g"}}
		if f.Label != nil {
			one.Label = *f.Label
		}
		for _, p := range f.Parts {
			one.MadeOf = append(one.MadeOf, part(p))
		}
		for _, w := range f.LeftOut {
			one.Missing = append(one.Missing, plain(w))
		}
		foods = append(foods, one)
	}
	raw, err := json.Marshal(foods)
	if err != nil {
		return Estimate{}, err
	}
	var a seenAnswer
	words := fmt.Sprintf("There is no photo this time. They call the meal %q. This is what you said about it: %s\nThe person corrects it: %q\nChange only what that changes and keep the rest as it is. food_in_picture stays true.", plain(name), raw, plainUpTo(said, MostSaid))
	if err := r.ask(ctx, "correction", estimateSystem(), estimateShape(), words, nil, "low", &a); err != nil {
		return Estimate{}, err
	}
	return a.estimate()
}

var nameShape = sync.OnceValue(func() shape {
	return object(shape{"food_in_picture": kind("boolean"), "names": list(kind("string"))})
})

// Name says what a meal in a picture could be called. The person picks one or corrects it, because the other answers depend on it.
func (r *Reader) Name(ctx context.Context, photo []byte) (Names, error) {
	var a struct {
		Food  bool     `json:"food_in_picture"`
		Names []string `json:"names"`
	}
	if err := r.ask(ctx, "name", nameWords, nameShape(), "What is this meal called?", photo, "medium", &a); err != nil {
		return Names{}, err
	}
	out := Names{[]string{}}
	for _, name := range tidyList(a.Names, 10, 50) {
		if len(out.Names) < 4 && !slices.ContainsFunc(out.Names, func(x string) bool { return strings.EqualFold(x, name) }) {
			out.Names = append(out.Names, name)
		}
	}
	if !a.Food || len(out.Names) == 0 {
		return Names{}, ErrNoFood
	}
	return out, nil
}

// Describe says what is on a plate, part by part. Like a name, it is for the person to check.
func (r *Reader) Describe(ctx context.Context, photo []byte, name string) (Plate, error) {
	var a struct {
		Food  bool              `json:"food_in_picture"`
		Plate []meals.PlatePart `json:"plate"`
	}
	if err := r.ask(ctx, "plate", strings.Replace(plateWords, "%PLATE%", strings.TrimSpace(partsWords), 1), plateShape(), fmt.Sprintf("They call it: %q.", plain(name)), photo, "medium", &a); err != nil {
		return Plate{}, err
	}
	out := Plate{tidyPlate(a.Plate)}
	if !a.Food || len(out.Plate) == 0 {
		return Plate{}, ErrNoFood
	}
	return out, nil
}

// tidyPlate makes one line for each part. Without shares that come to a whole plate there are none.
func tidyPlate(parts []meals.PlatePart) []meals.PlatePart {
	out, sum := []meals.PlatePart{}, 0
	for _, p := range parts {
		if p.Words = cut(meals.Tidy(p.Words), meals.MostPlateWords); p.Words == "" || p.Quarters < 0 || !slices.Contains(meals.PlateParts, p.Part) {
			continue
		}
		sum += p.Quarters
		if i := slices.IndexFunc(out, func(x meals.PlatePart) bool { return x.Part == p.Part }); i < 0 {
			out = append(out, p)
		} else {
			first, size := utf8.DecodeRuneInString(p.Words)
			out[i].Words, out[i].Quarters = cut(out[i].Words+", and "+string(unicode.ToLower(first))+p.Words[size:], meals.MostPlateWords), out[i].Quarters+p.Quarters
		}
	}
	if sum != 4 || slices.ContainsFunc(out, func(p meals.PlatePart) bool { return p.Quarters < 1 }) {
		for i := range out {
			out[i].Quarters = 0
		}
	}
	return out
}

// Recipe writes how to cook a meal, in the form of an own meal. Nobody has checked it.
func (r *Reader) Recipe(ctx context.Context, photo []byte, name string) (Recipe, error) {
	var a struct {
		Food    bool              `json:"food_in_picture"`
		Suits   string            `json:"suits"`
		Minutes int               `json:"minutes"`
		Side    string            `json:"side"`
		Foods   []meals.Amount    `json:"foods"`
		Missing []string          `json:"missing"`
		Steps   []string          `json:"steps"`
		Unsure  []string          `json:"unsure"`
		Plate   []meals.PlatePart `json:"plate"`
	}
	if err := r.ask(ctx, "recipe", recipeSystem(), recipeShape(), fmt.Sprintf("They call it: %q.", plain(name)), photo, "medium", &a); err != nil {
		return Recipe{}, err
	}
	out := Recipe{Suits: a.Suits, Serves: 2, Foods: []meals.Amount{}, Side: a.Side, Steps: tidyList(a.Steps, 12, 500), Minutes: min(max(a.Minutes, 1), 24*60), Missing: tidyList(a.Missing, 10, 120), Unsure: tidyList(a.Unsure, 3, 200), Plate: tidyPlate(a.Plate)}
	for _, f := range a.Foods {
		if _, ok := meals.BuiltIn().FindFood(f.Food); !ok || !(f.Amount > 0 && f.Amount <= 20000) || slices.ContainsFunc(out.Foods, func(x meals.Amount) bool { return x.Food == f.Food }) {
			continue
		}
		f.Amount = max(math.Round(f.Amount*100)/100, 0.01)
		out.Foods = append(out.Foods, f)
	}
	if !slices.ContainsFunc(ownSides(), func(s meals.Side) bool { return s.ID == out.Side }) {
		out.Side = ""
	}
	if !slices.Contains([]string{"breakfast", "main", "snack"}, out.Suits) {
		out.Suits = "main"
	}
	if !a.Food || len(out.Foods) == 0 || len(out.Steps) == 0 {
		return Recipe{}, ErrNoFood
	}
	return out, nil
}

func (a seenAnswer) estimate() (Estimate, error) {
	out := Estimate{[]Seen{}, tidyList(a.Questions, 3, 160)}
	for _, f := range a.Foods[:min(len(a.Foods), mostFoods)] {
		one := Seen{Name: cut(meals.Tidy(f.Name), 60), Grams: f.Grams, Parts: []Part{}, LeftOut: tidyList(f.Missing, 5, 60)}
		if f.Label.can() {
			one.Label = &f.Label
		}
		for _, p := range f.MadeOf[:min(len(f.MadeOf), mostParts)] {
			one.Parts = append(one.Parts, Part{p.ID, p.Grams})
		}
		if one.Name == "" || !one.Fill() {
			continue
		}
		out.Foods = append(out.Foods, one)
	}
	if !a.Food || len(out.Foods) == 0 {
		return Estimate{}, ErrNoFood
	}
	return out, nil
}

// Fill works out the figures of a food from its label or its parts. It leaves out the ones that can't be, and says false when the food itself can't be.
func (f *Seen) Fill() bool {
	if !(f.Grams > 0 && f.Grams <= mostGrams) {
		return false
	}
	f.Grams, f.Kcal, f.Protein, f.Carbs, f.Fat = math.Max(math.Round(f.Grams), 1), 0, 0, 0, 0
	if l := f.Label; l != nil {
		if !l.can() {
			return false
		}
		by := f.Grams / 100
		f.Parts, f.LeftOut, f.Kcal, f.Protein, f.Carbs, f.Fat = []Part{}, []string{}, l.Kcal*by, l.Protein*by, l.Carbs*by, l.Fat*by
	}
	f.Parts = slices.DeleteFunc(f.Parts, func(p Part) bool {
		v, ok := valueOf(p.Food)
		if !ok || !(p.Grams > 0 && p.Grams <= mostGrams) {
			return true
		}
		f.Kcal += v.per.Kcal * p.Grams / 100
		f.Protein += v.per.Protein * p.Grams / 100
		f.Carbs += v.per.Carbs * p.Grams / 100
		f.Fat += v.per.Fat * p.Grams / 100
		return false
	})
	for _, n := range []*float64{&f.Kcal, &f.Protein, &f.Carbs, &f.Fat} {
		*n = math.Round(*n*10) / 10
	}
	return true
}

func cut(text string, most int) string {
	if all := []rune(text); len(all) > most {
		return strings.TrimSpace(string(all[:most]))
	}
	return text
}

func tidyList(lines []string, most, letters int) []string {
	out := []string{}
	for _, line := range lines {
		if line = cut(meals.Tidy(line), letters); line != "" && len(out) < most && !slices.Contains(out, line) {
			out = append(out, line)
		}
	}
	return out
}

func (r *Reader) ask(ctx context.Context, what, system string, form shape, words string, photo []byte, effort string, into any) error {
	ctx, stop := context.WithTimeout(ctx, LookPatience)
	defer stop()
	select {
	case r.places <- struct{}{}:
		defer func() { <-r.places }()
	case <-ctx.Done():
		return ctx.Err()
	}
	from := time.Now()
	ask := r.service.geminiWords
	if r.service.Name == "openai" {
		ask = r.service.openAIWords
	}
	text, err := ask(ctx, system, form, words, photo, effort)
	if err == nil {
		if json.Unmarshal([]byte(text), into) != nil {
			err = fmt.Errorf("%w: the answer can't be read", errNo)
		}
	}
	if about := (setupError{}); errors.As(err, &about) {
		r.log.ErrorContext(ctx, "the picture service refuses this server, so check its key and credit", "error", err)
	} else if err != nil {
		r.log.WarnContext(ctx, "a picture wasn't looked at", "what", what, "error", err)
	} else {
		r.log.InfoContext(ctx, "a picture was looked at", "what", what, "seconds", int(time.Since(from).Seconds()))
	}
	return err
}

func (s *Service) geminiWords(ctx context.Context, system string, form shape, words string, photo []byte, effort string) (string, error) {
	input := []part{{Type: "text", Text: words}}
	if photo != nil {
		input = append(input, part{Type: "image", Mime: "image/jpeg", Data: photo})
	}
	body, err := json.Marshal(shape{
		"model": "gemini-helium", "system_instruction": system, "input": input, "generation_config": shape{"thinking_level": effort},
		"store":           false, // otherwise they keep the picture for us to look up later
		"response_format": shape{"type": "text", "mime_type": "application/json", "schema": form},
	})
	if err != nil {
		return "", err
	}
	var out struct {
		Steps []struct {
			Type    string `json:"type"`
			Content []struct {
				Type string `json:"type"`
				Text string `json:"text"`
			} `json:"content"`
		} `json:"steps"`
	}
	if err := s.send(ctx, "/v1beta/interactions", bytes.NewReader(body), http.Header{"Content-Type": {"application/json"}, "X-Goog-Api-Key": {s.key}, "Api-Revision": {"2026-05-20"}}, &out); err != nil {
		return "", err
	}
	var text strings.Builder
	for _, step := range out.Steps {
		for _, c := range step.Content {
			if step.Type == "model_output" && c.Type == "text" {
				text.WriteString(c.Text)
			}
		}
	}
	return text.String(), nil
}

// openAIWords leaves the effort at its usual level.
func (s *Service) openAIWords(ctx context.Context, system string, form shape, words string, photo []byte, _ string) (string, error) {
	said := []shape{{"type": "input_text", "text": words}}
	if photo != nil {
		said = append(said, shape{"type": "input_image", "image_url": "data:image/jpeg;base64," + base64.StdEncoding.EncodeToString(photo), "detail": "auto"})
	}
	body, err := json.Marshal(shape{
		"model": "gpt-6.2-sol", "store": false,
		"input": []shape{{"role": "system", "content": []shape{{"type": "input_text", "text": system}}}, {"role": "user", "content": said}},
		"text":  shape{"format": shape{"type": "json_schema", "name": "meal", "strict": true, "schema": form}},
	})
	if err != nil {
		return "", err
	}
	var out struct {
		Output []struct {
			Content []struct {
				Type string `json:"type"`
				Text string `json:"text"`
			} `json:"content"`
		} `json:"output"`
	}
	if err := s.send(ctx, "/v1/responses", bytes.NewReader(body), http.Header{"Content-Type": {"application/json"}, "Authorization": {"Bearer " + s.key}}, &out); err != nil {
		return "", err
	}
	var text strings.Builder
	for _, o := range out.Output {
		for _, c := range o.Content {
			if c.Type == "output_text" {
				text.WriteString(c.Text)
			}
		}
	}
	return text.String(), nil
}
