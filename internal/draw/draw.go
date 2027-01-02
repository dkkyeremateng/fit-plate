// Package draw sends pictures of meals to a service elsewhere: to have them drawn in the style of the app, to say what is on
// the plate and how much, or to write how to cook it. The picture and the name someone typed for the meal are all that is
// sent of theirs, and what they type to correct an estimate. A drawing also takes six drawings of our own.
package draw

import (
	"bytes"
	"context"
	"embed"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/textproto"
	"regexp"
	"strings"
	"time"
	"unicode"
)

var (
	//go:embed words.txt
	words string
	//go:embed style
	styles embed.FS
)

// Services are the ones to choose from.
var Services = []string{"gemini", "openai"}

const (
	patience  = 4 * time.Minute // most take half a minute to a minute
	mostBytes = 24 << 20
)

// errNo means the same picture won't work another time either.
var errNo = errors.New("the service won't draw this picture")

// setupError is about the account with the service, so it goes wrong for every picture until someone looks at it.
type setupError struct{ error }

// busyError is a service that is down, or has too much to do.
type busyError struct{ error }

// Free says that nothing was paid for what went wrong: the service turned the question away before it looked at the picture.
func Free(err error) bool {
	setup, busy := setupError{}, busyError{}
	return errors.As(err, &setup) || errors.As(err, &busy)
}

// Service sends pictures to one of the services.
type Service struct {
	Name   string
	key    string
	at     string
	client *http.Client
}

// New prepares a service. at is for tests only: an address on this computer to send everything to instead.
func New(name, key, at string) (*Service, error) {
	usual := map[string]string{"gemini": "https://generativelanguage.googleapis.com", "openai": "https://api.openai.com"}[name]
	if usual == "" {
		return nil, fmt.Errorf("there is no picture service %q, use %s", name, strings.Join(Services, " or "))
	}
	if at != "" {
		if !regexp.MustCompile(`^http://127\.0\.0\.1:\d+$`).MatchString(at) {
			return nil, errors.New("the test address for pictures has to be on this computer")
		}
		usual = at
	}
	// A redirect would take the picture and the key somewhere else.
	return &Service{name, key, usual, &http.Client{Timeout: patience, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}, nil
}

// Draw sends a picture, and gives back the drawing ready to keep.
func (s *Service) Draw(ctx context.Context, photo []byte, name string) ([]byte, error) {
	own, err := ourStyle()
	if err != nil {
		return nil, err
	}
	ask := s.gemini
	if s.Name == "openai" {
		ask = s.openAI
	}
	raw, err := ask(ctx, strings.Replace(words, "%NAME%", plain(name), 1), photo, own)
	if err != nil {
		return nil, err
	}
	return tidy(raw)
}

// plain leaves nothing in a name that could look like the end of it.
func plain(name string) string { return plainUpTo(name, 120) }

func plainUpTo(name string, most int) string {
	name = strings.Map(func(r rune) rune {
		if unicode.IsControl(r) || strings.ContainsRune("\"“”<>{}[]`\\", r) {
			return ' '
		}
		return r
	}, name)
	name = strings.Join(strings.Fields(name), " ")
	if all := []rune(name); len(all) > most {
		name = string(all[:most])
	}
	return name
}

func ourStyle() (list [][]byte, err error) {
	files, err := styles.ReadDir("style")
	if err != nil {
		return nil, err
	}
	for _, f := range files {
		raw, err := styles.ReadFile("style/" + f.Name())
		if err != nil {
			return nil, err
		}
		list = append(list, raw)
	}
	return list, nil
}

type part struct {
	Type string `json:"type"`
	Text string `json:"text,omitempty"`
	Mime string `json:"mime_type,omitempty"`
	Data []byte `json:"data,omitempty"`
}

func (s *Service) gemini(ctx context.Context, words string, photo []byte, own [][]byte) ([]byte, error) {
	input := []part{{Type: "text", Text: words}, {Type: "image", Mime: "image/jpeg", Data: photo}}
	for _, o := range own {
		input = append(input, part{Type: "image", Mime: "image/jpeg", Data: o})
	}
	body, err := json.Marshal(map[string]any{
		"model": "gemini-nano-banana-3", "input": input,
		"store":           false, // otherwise they keep the picture for us to look up later
		"response_format": map[string]string{"type": "image", "aspect_ratio": "1:1", "image_size": "1K"},
	})
	if err != nil {
		return nil, err
	}
	var out struct {
		Steps []struct {
			Type    string `json:"type"`
			Content []part `json:"content"`
		} `json:"steps"`
	}
	if err := s.send(ctx, "/v1beta/interactions", bytes.NewReader(body), http.Header{"Content-Type": {"application/json"}, "X-Goog-Api-Key": {s.key}, "Api-Revision": {"2026-05-20"}}, &out); err != nil {
		return nil, err
	}
	for _, step := range out.Steps {
		for _, c := range step.Content {
			if step.Type == "model_output" && c.Type == "image" && len(c.Data) > 0 {
				return c.Data, nil
			}
		}
	}
	return nil, fmt.Errorf("%w: there was no drawing in the answer", errNo)
}

func (s *Service) openAI(ctx context.Context, words string, photo []byte, own [][]byte) ([]byte, error) {
	var body bytes.Buffer
	form := multipart.NewWriter(&body)
	for _, f := range [][2]string{{"model", "gpt-image-2.6-sunburst"}, {"prompt", words}, {"size", "1024x1024"}, {"quality", "medium"}, {"output_format", "png"}} {
		if err := form.WriteField(f[0], f[1]); err != nil {
			return nil, err
		}
	}
	for i, p := range append([][]byte{photo}, own...) {
		w, err := form.CreatePart(textproto.MIMEHeader{"Content-Disposition": {fmt.Sprintf(`form-data; name="image[]"; filename="%d.jpg"`, i+1)}, "Content-Type": {"image/jpeg"}})
		if err != nil {
			return nil, err
		}
		if _, err := w.Write(p); err != nil {
			return nil, err
		}
	}
	if err := form.Close(); err != nil {
		return nil, err
	}
	var out struct {
		Data []struct {
			Picture string `json:"b64_json"`
		} `json:"data"`
	}
	if err := s.send(ctx, "/v1/images/edits", &body, http.Header{"Content-Type": {form.FormDataContentType()}, "Authorization": {"Bearer " + s.key}}, &out); err != nil {
		return nil, err
	}
	if len(out.Data) == 0 || out.Data[0].Picture == "" {
		return nil, fmt.Errorf("%w: there was no drawing in the answer", errNo)
	}
	made, err := base64.StdEncoding.DecodeString(out.Data[0].Picture)
	if err != nil {
		return nil, fmt.Errorf("%w: the answer can't be read", errNo)
	}
	return made, nil
}

var codeWords = regexp.MustCompile(`^[A-Za-z0-9_.-]{1,60}$`)

// send posts something and reads the answer. What went wrong is told by its number and code only: the words of a service can
// have a part of the key or of what was sent in them, and this ends up in the log.
func (s *Service) send(ctx context.Context, path string, body io.Reader, head http.Header, out any) (err error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.at+path, body)
	if err != nil {
		return err
	}
	req.Header = head
	res, err := s.client.Do(req)
	if err != nil {
		return err
	}
	defer func() { err = errors.Join(err, res.Body.Close()) }()
	raw, err := io.ReadAll(io.LimitReader(res.Body, mostBytes+1))
	if err != nil {
		return err
	}
	if len(raw) > mostBytes {
		return fmt.Errorf("%w: the answer is too big", errNo)
	}
	if res.StatusCode == http.StatusOK {
		if err := json.Unmarshal(raw, out); err != nil {
			return fmt.Errorf("%w: the answer can't be read", errNo)
		}
		return nil
	}
	var why struct {
		Error struct {
			Code   any    `json:"code"`
			Status string `json:"status"`
			Type   string `json:"type"`
		} `json:"error"`
	}
	code := ""
	if json.Unmarshal(raw, &why) == nil {
		for _, c := range []string{fmt.Sprint(why.Error.Code), why.Error.Status, why.Error.Type} {
			if c != "<nil>" && codeWords.MatchString(c) {
				code = strings.TrimSpace(code + " " + c)
			}
		}
	}
	err = fmt.Errorf("%s answered %d %s", s.Name, res.StatusCode, code)
	switch res.StatusCode {
	case http.StatusUnauthorized, http.StatusPaymentRequired, http.StatusForbidden, http.StatusNotFound:
		return setupError{err}
	case http.StatusBadRequest, http.StatusRequestEntityTooLarge, http.StatusUnprocessableEntity:
		return fmt.Errorf("%w: %w", errNo, err)
	}
	if res.StatusCode == http.StatusTooManyRequests || res.StatusCode >= 500 {
		return busyError{err}
	}
	return err
}
