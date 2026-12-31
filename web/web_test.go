package web

import (
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"
)

func get(t *testing.T, address string) *httptest.ResponseRecorder {
	t.Helper()
	w := httptest.NewRecorder()
	if !Serve(w, httptest.NewRequest("GET", address, nil)) {
		t.Fatalf("nothing at %s", address)
	}
	return w
}

func TestPagesAndTheirRules(t *testing.T) {
	page := get(t, "/")
	if !strings.Contains(page.Header().Get("Content-Type"), "text/html") || !strings.Contains(page.Header().Get("Content-Security-Policy"), "script-src 'self';") {
		t.Errorf("headers: %v", page.Header())
	}
	again := httptest.NewRequest("GET", "/", nil)
	again.Header.Set("If-None-Match", page.Header().Get("ETag"))
	w := httptest.NewRecorder()
	if !Serve(w, again) || w.Code != http.StatusNotModified || w.Body.Len() > 0 {
		t.Errorf("unchanged: %d", w.Code)
	}
	for _, address := range []string{"/index.html", "/nothing", "/v1/me", "/js/", "/../web.go"} {
		r := httptest.NewRequest("GET", "/", nil)
		r.URL.Path = address
		if Serve(httptest.NewRecorder(), r) {
			t.Errorf("something at %s", address)
		}
	}
	if Serve(httptest.NewRecorder(), httptest.NewRequest("POST", "/", nil)) {
		t.Error("took a POST")
	}
}

// Every file a page or another file asks for has to exist, or the app won't open without a connection.
func TestEveryFileIsThereAndKeptOffline(t *testing.T) {
	worker := get(t, "/sw.js").Body.String()
	if strings.Contains(worker, "__") {
		t.Error("the worker still has blanks")
	}
	// The app compares these two to see if there is a newer one.
	kept := regexp.MustCompile(`fitplate-([0-9a-f]{16})`).FindStringSubmatch(worker)
	if len(kept) == 0 || !strings.Contains(get(t, "/").Body.String(), `<meta name="version" content="`+kept[1]+`" />`) {
		t.Error("the page doesn't have the version of the worker")
	}
	all, _ := site()
	link := regexp.MustCompile(`(?:src|href)="(/[\w./-]+)"|"src": "(/[\w./-]+)"|url\((/[\w./-]+)\)`)
	for name, f := range all {
		if f.kind == "" {
			t.Errorf("%s has no type", name)
		}
		for _, m := range link.FindAllStringSubmatch(string(f.body), -1) {
			address := m[1] + m[2] + m[3]
			if _, ok := all[address]; !ok || !strings.Contains(worker, `"`+address+`"`) {
				t.Errorf("%s needs %s", name, address)
			}
		}
		if inline := regexp.MustCompile(`\son(click|change|input|submit)=`).Find(f.body); inline != nil {
			t.Errorf("%s has an inline handler, which the policy blocks", name)
		}
	}
}

// The app lists its pictures by name. Every one has to be there, and none may be left over.
func TestEveryPictureIsThereAndKeptApart(t *testing.T) {
	list := get(t, "/build/app.js").Body.String()
	files, pictures, _ := strings.Cut(get(t, "/sw.js").Body.String(), "const KEPT")
	if strings.Contains(files, "/moves/") {
		t.Error("the pictures are fetched again with every version")
	}
	named := map[string]bool{}
	for _, m := range regexp.MustCompile("[\"'`]([\\w-]+\\.[0-9a-f]{8}\\.webp)[\"'`]").FindAllStringSubmatch(list, -1) {
		named["/moves/"+m[1]] = true
		if !strings.Contains(pictures, `"/moves/`+m[1]+`"`) {
			t.Errorf("the worker doesn't know %s", m[1])
		}
		if h := get(t, "/moves/"+m[1]).Header(); h.Get("Content-Type") != "image/webp" || !strings.Contains(h.Get("Cache-Control"), "immutable") {
			t.Errorf("%s: %v", m[1], h)
		}
	}
	all, _ := site()
	for address := range all {
		if isPicture(address) && !named[address] {
			t.Errorf("nothing uses %s", address)
		}
	}
	if len(named) < 80 {
		t.Errorf("only %d pictures", len(named))
	}
}
