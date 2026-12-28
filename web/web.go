// Package web holds the web app and serves it. The files are part of the program, so there is nothing else to install.
package web

import (
	"bytes"
	"crypto/sha256"
	"embed"
	"encoding/hex"
	"encoding/json"
	"io/fs"
	"mime"
	"net/http"
	"path"
	"slices"
	"sync"
)

//go:embed static
var files embed.FS

type file struct {
	body []byte
	kind string
}

var kinds = map[string]string{".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".js": "text/javascript; charset=utf-8", ".svg": "image/svg+xml"}

// The version changes whenever any file does. Phones then fetch the new app and drop the old one.
var site = sync.OnceValues(func() (map[string]file, string) {
	out, sum := map[string]file{}, sha256.New()
	err := fs.WalkDir(files, "static", func(name string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		body, err := files.ReadFile(name)
		if err != nil {
			return err
		}
		sum.Write([]byte(name))
		sum.Write(body)
		address := name[len("static"):]
		if address == "/index.html" {
			address = "/"
		}
		kind := kinds[path.Ext(name)]
		if kind == "" {
			kind = mime.TypeByExtension(path.Ext(name))
		}
		out[address] = file{body, kind}
		return nil
	})
	if err != nil {
		panic(err) // the files are part of the program
	}
	version := hex.EncodeToString(sum.Sum(nil)[:8])
	var list []string
	for address := range out {
		if address != "/sw.js" && path.Ext(address) != ".txt" {
			list = append(list, address)
		}
	}
	slices.Sort(list)
	names, _ := json.Marshal(list) // plain text always encodes
	worker := out["/sw.js"]
	worker.body = bytes.ReplaceAll(bytes.ReplaceAll(worker.body, []byte("__VERSION__"), []byte(version)), []byte("__FILES__"), names)
	out["/sw.js"] = worker
	return out, version
})

// Everything comes from this address. Nothing on a page can run a script or send data anywhere else.
const policy = "default-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self' data:; font-src 'self'; " +
	"connect-src 'self'; manifest-src 'self'; worker-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"

// Serve answers with a file of the web app. It returns false when there is none at this address.
func Serve(w http.ResponseWriter, r *http.Request) bool {
	all, version := site()
	f, ok := all[r.URL.Path]
	if !ok || (r.Method != http.MethodGet && r.Method != http.MethodHead) {
		return false
	}
	tag := `"` + version + `"`
	h := w.Header()
	h.Set("Content-Type", f.kind)
	h.Set("Content-Security-Policy", policy)
	h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
	h.Set("Cache-Control", "no-cache") // keep it, but ask if it is still the newest
	h.Set("ETag", tag)
	if r.Header.Get("If-None-Match") == tag {
		w.WriteHeader(http.StatusNotModified)
		return true
	}
	if r.Method == http.MethodGet {
		_, _ = w.Write(f.body) // the connection may already be gone
	}
	return true
}
