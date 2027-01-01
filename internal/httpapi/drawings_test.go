package httpapi

import (
	"bytes"
	"database/sql"
	"encoding/json"
	"image"
	"image/color"
	"image/jpeg"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"fitplate/internal/draw"
)

// painter stands in for both services. It answers with a brown plate on white.
type painter struct {
	mu     sync.Mutex
	got    []string // what was sent, as text
	status int      // 200 when zero
	answer string   // instead of a drawing
}

func (p *painter) asked() int { p.mu.Lock(); defer p.mu.Unlock(); return len(p.got) }

func (p *painter) say(status int, answer string) {
	p.mu.Lock()
	defer p.mu.Unlock()
	p.status, p.answer = status, answer
}

func (p *painter) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	raw, _ := io.ReadAll(r.Body)
	p.mu.Lock()
	defer p.mu.Unlock()
	p.got = append(p.got, r.URL.Path+" "+r.Header.Get("X-Goog-Api-Key")+r.Header.Get("Authorization")+" "+string(raw))
	if p.status != 0 {
		w.WriteHeader(p.status)
		_, _ = io.WriteString(w, p.answer)
		return
	}
	plate := image.NewRGBA(image.Rect(0, 0, 1024, 1024))
	for y := range 1024 {
		for x := range 1024 {
			c := color.RGBA{255, 255, 255, 255}
			if (x-512)*(x-512)+(y-500)*(y-500) < 450*450 {
				c = color.RGBA{150, 90, 40, 255}
			}
			plate.SetRGBA(x, y, c)
		}
	}
	var out bytes.Buffer
	_ = jpeg.Encode(&out, plate, nil)
	if strings.HasPrefix(r.URL.Path, "/v1/images") {
		_ = json.NewEncoder(w).Encode(obj{"data": []obj{{"b64_json": out.Bytes()}}})
		return
	}
	_ = json.NewEncoder(w).Encode(obj{"status": "completed", "steps": []obj{{"type": "thought"}, {"type": "model_output", "content": []obj{{"type": "image", "mime_type": "image/jpeg", "data": out.Bytes()}}}}})
}

// paints sets a service up. work draws everything that is in the line.
func (a *app) paints(service string, month int) (p *painter, work func()) {
	a.t.Helper()
	p = &painter{}
	at := httptest.NewServer(p)
	a.t.Cleanup(at.Close)
	s, err := draw.New(service, "a-secret-key", at.URL)
	if err != nil {
		a.t.Fatal(err)
	}
	log := slog.New(slog.NewTextHandler(io.Discard, nil))
	artist := draw.NewArtist(s, a.store, month, log)
	a.http = New(a.store, Options{Log: log, Push: a.sender, Draw: artist})
	return p, func() {
		for artist.Next(a.t.Context()) {
		}
	}
}

func logPath(n int) string { return "/v1/meals/logs/" + testID(n) }

// logOf is a log as the app gets it.
func (p person) logOf(n int) answer {
	p.t.Helper()
	all := p.want(200, "GET", "/v1/meals", nil)
	for i, l := range all.list("logs") {
		if l.(obj)["id"] == testID(n) {
			all.Body = all.get("logs", i)
			return all
		}
	}
	p.t.Fatalf("there is no log %d", n)
	return all
}

func (p person) had(n int, date, name string, more ...obj) {
	p.t.Helper()
	log := ate(date, nil, name)
	for _, m := range more {
		log = but(log, m)
	}
	p.want(204, "PUT", logPath(n), log)
}

func TestMealDrawings(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	same(t, "no service, no offer", ama.want(200, "GET", "/v1/me", nil).get("drawing_service"), nil)
	p, work := a.paints("gemini", 100)
	same(t, "the first account can", ama.want(200, "GET", "/v1/me", nil).get("drawing_service"), "gemini")
	same(t, "and was not asked", ama.want(200, "GET", "/v1/me", nil).get("draw_with"), nil)
	same(t, "the next can't", kofi.want(200, "GET", "/v1/me", nil).get("drawing_service"), nil)
	ama.refused(422, "invalid", "PATCH", "/v1/me", obj{"draw_with": "someone"}, "draw_with")

	// Nothing leaves before they agreed.
	ama.had(1, "2026-03-02", "Jollof \"and\" chicken")
	got := ama.photo(testID(1), picture(t, 400))
	same(t, "only a photo", []any{got.get("drawn"), got.get("drawing")}, []any{false, nil})
	ama.refused(409, "drawings_off", "PUT", logPath(1)+"/drawing", obj{"show": "drawing"})
	for _, answer := range []string{"no", "openai"} { // also not for a service they agreed to before this one
		ama.want(200, "PATCH", "/v1/me", obj{"draw_with": answer})
		ama.refused(409, "drawings_off", "PUT", logPath(1)+"/drawing", obj{"show": "drawing"})
	}
	kofi.want(200, "PATCH", "/v1/me", obj{"draw_with": "gemini"})
	kofi.had(9, "2026-03-02", "Waakye")
	same(t, "nobody else either", kofi.photo(testID(9), picture(t, 100)).get("drawn"), false)
	work()
	same(t, "nothing was sent", p.asked(), 0)

	ama.want(200, "PATCH", "/v1/me", obj{"draw_with": "gemini"})
	got = ama.want(200, "PUT", logPath(1)+"/drawing", obj{"show": "drawing"})
	same(t, "in the line", []any{got.get("drawn"), got.get("drawing", "state"), got.get("drawing", "tag")}, []any{true, "waiting", nil})
	ama.refused(404, "not_found", "GET", logPath(1)+"/drawing", nil)
	work()
	same(t, "sent once", p.asked(), 1)
	sent := p.got[0]
	if !strings.HasPrefix(sent, "/v1beta/interactions a-secret-key ") || !strings.Contains(sent, `"store":false`) || !strings.Contains(sent, `The person calls this meal: \"Jollof and chicken\"`) {
		t.Errorf("sent %.300s", sent)
	}
	same(t, "the picture and six of ours", strings.Count(sent, `"type":"image"`), 8) // one says what should come back
	for _, secret := range []string{"Ama", "ama@", "2026", "Accra", ama.id, testID(1)} {
		if strings.Contains(strings.ReplaceAll(sent, `"Api-Revision"`, ""), secret) && secret != "Ama" && secret != "2026" { // those two can turn up by chance in a picture
			t.Errorf("%q was sent", secret)
		}
	}
	same(t, "ready", ama.logOf(1).get("drawing", "state"), "ready")
	raw := ama.want(200, "GET", logPath(1)+"/drawing", nil)
	made, err := jpeg.Decode(bytes.NewReader(raw.Raw))
	if err != nil {
		t.Fatal(err)
	}
	same(t, "small and square", made.Bounds(), image.Rect(0, 0, 560, 560))
	if r, _, _, _ := made.At(280, 3).RGBA(); r>>8 > 200 {
		t.Error("there is white above the plate")
	}
	kofi.refused(404, "not_found", "GET", logPath(1)+"/drawing", nil)
	kofi.refused(404, "not_found", "PUT", logPath(1)+"/drawing", obj{"show": "drawing"})

	// Back to the photo and to the drawing again costs nothing.
	got = ama.want(200, "PUT", logPath(1)+"/drawing", obj{"show": "photo"})
	same(t, "the photo", []any{got.get("drawn"), got.get("drawing", "state")}, []any{false, "ready"})
	same(t, "the drawing", ama.want(200, "PUT", logPath(1)+"/drawing", obj{"show": "drawing"}).get("drawn"), true)
	ama.refused(422, "invalid", "PUT", logPath(1)+"/drawing", obj{"show": "both"}, "show")

	// The same meal another day uses it again.
	a.later(24 * time.Hour)
	ama.had(2, "2026-03-03", "jollof \"and\" chicken")
	same(t, "there at once", ama.photo(testID(2), picture(t, 300)).get("drawing", "state"), "ready")
	ama.had(3, "2026-03-03", "Something", obj{"meal_id": "jollof_chicken"})
	got = ama.photo(testID(3), picture(t, 300))
	same(t, "one of ours has its own", []any{got.get("drawn"), got.get("drawing")}, []any{true, nil})
	work()
	same(t, "nothing more was sent", p.asked(), 1)

	// Another try is for that day only.
	first := ama.logOf(1).get("drawing", "tag")
	same(t, "again", ama.want(200, "PUT", logPath(2)+"/drawing", obj{"show": "drawing", "again": true}).get("drawing", "state"), "waiting")
	work()
	same(t, "sent again", p.asked(), 2)
	same(t, "the old one stays for the other day", ama.logOf(1).get("drawing", "tag"), first)
	if ama.logOf(2).get("drawing", "tag") == first {
		t.Error("it is the old drawing")
	}

	// It goes with the last picture that uses it.
	db, err := sql.Open("sqlite", a.path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = db.Close() }()
	drawings := func() (n int) {
		t.Helper()
		if err := db.QueryRowContext(t.Context(), "SELECT count(*) FROM drawings").Scan(&n); err != nil {
			t.Fatal(err)
		}
		return n
	}
	same(t, "two", drawings(), 2)
	ama.want(204, "DELETE", logPath(1), nil)
	same(t, "with its log", drawings(), 1)
	ama.want(204, "DELETE", logPath(2)+"/photo", nil)
	same(t, "with its picture", drawings(), 0)

	// Someone who changes their mind in the meantime.
	ama.had(4, "2026-03-03", "Banku")
	ama.photo(testID(4), picture(t, 200))
	ama.want(200, "PATCH", "/v1/me", obj{"draw_with": "no"})
	work()
	same(t, "not sent", p.asked(), 2)
	same(t, "the photo stays", []any{ama.logOf(4).get("photo") != nil, ama.logOf(4).get("drawing")}, []any{true, nil})
}

func TestDrawingsThatFail(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	p, work := a.paints("gemini", 100)
	ama.want(200, "PATCH", "/v1/me", obj{"draw_with": "gemini"})
	ama.had(1, "2026-03-02", "Fufu")
	p.say(503, `{"error":{"code":503}}`)
	ama.photo(testID(1), picture(t, 200))
	for _, pause := range []time.Duration{0, time.Minute, 10 * time.Minute, time.Hour, 6 * time.Hour} {
		work()
		same(t, "still waiting before", ama.logOf(1).get("drawing", "state") == "waiting", pause < 6*time.Hour || p.asked() < 5)
		a.later(max(pause, time.Minute))
	}
	for range 4 {
		a.later(6 * time.Hour)
		work()
	}
	same(t, "five tries", p.asked(), 5)
	same(t, "over", ama.logOf(1).get("drawing", "state"), "failed")
	p.say(400, `{"error":{"code":"blocked","message":"no"}}`)
	ama.want(200, "PUT", logPath(1)+"/drawing", obj{"show": "drawing"})
	work()
	same(t, "no is no", []any{p.asked(), ama.logOf(1).get("drawing", "state")}, []any{6, "failed"})
	p.say(200, `{"steps":[]}`)
	ama.want(200, "PUT", logPath(1)+"/drawing", obj{"show": "drawing"})
	work()
	same(t, "nothing in the answer", ama.logOf(1).get("drawing", "state"), "failed")
	p.say(0, "")
	ama.want(200, "PUT", logPath(1)+"/drawing", obj{"show": "drawing"})
	work()
	same(t, "it works now", ama.logOf(1).get("drawing", "state"), "ready")
}

func TestDrawingLimits(t *testing.T) {
	a := newApp(t)
	ama := a.add("Ama", "Africa/Accra")
	p, work := a.paints("openai", draw.ADay+2)
	ama.want(200, "PATCH", "/v1/me", obj{"draw_with": "openai"})
	ama.had(1, "2026-03-02", "Tuo zaafi")
	again := obj{"show": "drawing", "again": true}
	ama.photo(testID(1), picture(t, 200))
	work()
	if sent := p.got[0]; !strings.HasPrefix(sent, "/v1/images/edits Bearer a-secret-key ") || strings.Count(sent, `name="image[]"`) != 7 || !strings.Contains(sent, `The person calls this meal: "Tuo zaafi"`) {
		t.Errorf("sent %.300s", sent)
	}
	for range draw.ADay - 1 {
		ama.want(200, "PUT", logPath(1)+"/drawing", again)
		work()
	}
	ama.refused(409, "too_many_drawings", "PUT", logPath(1)+"/drawing", again)
	same(t, "the last one stays", ama.logOf(1).get("drawing", "state"), "ready")
	ama.had(2, "2026-03-02", "Kenkey")
	got := ama.photo(testID(2), picture(t, 200))
	same(t, "the picture is kept", []any{got.Status, got.get("drawing")}, []any{200, nil})
	a.later(25 * time.Hour)
	ama.want(200, "PUT", logPath(2)+"/drawing", obj{"show": "drawing"})
	ama.want(200, "PUT", logPath(1)+"/drawing", again)
	ama.refused(409, "too_many_drawings", "PUT", logPath(1)+"/drawing", again)
	work()
	same(t, "never more than the month allows", p.asked(), draw.ADay+2)
	a.later(31 * 24 * time.Hour)
	ama.want(200, "PUT", logPath(1)+"/drawing", again)
}

func TestDrawingsOfAnOwnMeal(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, false)
	p, work := a.paints("gemini", 100)
	ama.want(200, "PATCH", "/v1/me", obj{"draw_with": "gemini"})
	ama.addMeal(1, ourStew(in("tomatoes", 4)))
	path := "/v1/kitchen/meals/" + testID(1)
	ama.refused(404, "not_found", "PUT", path+"/drawing", obj{"show": "drawing"})
	got := ama.sendPhoto(path+"/photo", picture(t, 200))
	same(t, "in the line", []any{got.get("own", "meals", 0, "drawn"), got.get("own", "meals", 0, "drawing", "state")}, []any{true, "waiting"})
	work()
	if !strings.Contains(p.got[0], `The person calls this meal: \"`+got.get("own", "meals", 0, "typed", "name").(string)+`\"`) {
		t.Error("the name of the meal is missing")
	}
	ama.want(200, "GET", path+"/drawing", nil)
	kofi.refused(404, "not_found", "GET", path+"/drawing", nil)
	same(t, "the photo", ama.want(200, "PUT", path+"/drawing", obj{"show": "photo"}).get("own", "meals", 0, "drawn"), false)

	// Logged with a picture, it has a drawing already.
	ama.had(1, "2026-03-02", "Our stew", obj{"meal_id": testID(1)})
	same(t, "there at once", ama.photo(testID(1), picture(t, 300)).get("drawing", "state"), "ready")
	same(t, "sent once", p.asked(), 1)

	// It comes along to a kitchen they share, and when one of them leaves that.
	kofi.want(200, "PUT", "/v1/kitchen/ask", nil)
	ama.want(200, "POST", "/v1/kitchen/join", nil)
	kofi.want(200, "GET", path+"/drawing", nil)
	kofi.want(200, "POST", "/v1/kitchen/leave", nil)
	kofi.want(200, "GET", path+"/drawing", nil)
	ama.want(200, "GET", path+"/drawing", nil)
	kofi.refused(409, "drawings_off", "PUT", path+"/drawing", obj{"show": "drawing", "again": true})
	ama.want(204, "POST", "/v1/me/delete", obj{"password": password})
	kofi.refused(404, "not_found", "GET", path+"/drawing", nil) // what was made for someone goes with them
	kofi.want(200, "GET", path+"/photo", nil)
}

// A meal they had together is drawn once, when the one who has the picture showed it.
func TestDrawingsTogether(t *testing.T) {
	a := newApp(t)
	ama, kofi := a.add("Ama", "Africa/Accra"), a.add("Kofi", "Africa/Accra")
	a.link(ama, kofi, false)
	p, work := a.paints("gemini", 100)
	for _, who := range []person{ama, kofi} {
		if err := a.store.LetDraw(t.Context(), who.id, true); err != nil {
			t.Fatal(err)
		}
		who.want(200, "PATCH", "/v1/me", obj{"draw_with": "gemini"})
	}
	for n, shown := range []bool{true, false} {
		mine, theirs := 2*n+1, 2*n+2
		name := []string{"Kelewele", "Red red"}[n]
		ama.had(mine, "2026-03-02", name, obj{"with_partner": true, "share_photo": shown})
		ama.photo(testID(mine), picture(t, 200))
		work()
		kofi.had(theirs, "2026-03-02", name, obj{"offer": testID(mine), "with_partner": true})
		want := map[bool]string{true: "ready", false: "waiting"}[shown]
		same(t, name, kofi.photo(testID(theirs), picture(t, 220)).get("drawing", "state"), want)
		work()
	}
	same(t, "sent", p.asked(), 3)
}
