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
	all, _ := site()
	link := regexp.MustCompile(`(?:from|import) '\./([\w.-]+)'|(?:src|href)="(/[\w./-]+)"|"src": "(/[\w./-]+)"|url\((/[\w./-]+)\)`)
	for name, f := range all {
		if f.kind == "" {
			t.Errorf("%s has no type", name)
		}
		for _, m := range link.FindAllStringSubmatch(string(f.body), -1) {
			address := m[2] + m[3] + m[4]
			if m[1] != "" {
				address = "/js/" + m[1]
			}
			if _, ok := all[address]; !ok || !strings.Contains(worker, `"`+address+`"`) {
				t.Errorf("%s needs %s", name, address)
			}
		}
		if inline := regexp.MustCompile(`\son(click|change|input|submit)=`).Find(f.body); inline != nil {
			t.Errorf("%s has an inline handler, which the policy blocks", name)
		}
	}
}
