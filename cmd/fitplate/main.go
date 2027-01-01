// Command fitplate runs the FitPlate API and looks after its accounts and backups.
package main

import (
	"bufio"
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"slices"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"
	_ "time/tzdata" // so time zones work in a bare container

	"golang.org/x/term"

	"fitplate/internal/draw"
	"fitplate/internal/httpapi"
	"fitplate/internal/push"
	"fitplate/internal/store"
)

const usage = `Usage:
  fitplate serve                                       run the API and the web app
  fitplate user add -name NAME -email EMAIL            add an account (asks for a password)
                    [-timezone Africa/Accra] [-experience new|some|regular]
  fitplate user password -email EMAIL                  set a new password and sign out every device
  fitplate user invites on|off EMAIL                   let someone make links for new accounts, or stop that
  fitplate user reviews on|off EMAIL                   let someone check what people ask to add for everyone, or stop that
  fitplate user drawings on|off EMAIL                  let someone have their pictures of meals drawn, or stop that
  fitplate user estimates on|off EMAIL                 let someone have figures and recipes made from their pictures of meals, or stop that
  fitplate partner link [-log-for-each-other] EMAIL EMAIL
  fitplate partner unlink EMAIL
  fitplate backup FILE                                 copy the database while the API runs
  fitplate health                                      check a running API

Settings, from the environment:
  FITPLATE_DB            database file (data/fitplate.db)
  FITPLATE_ADDR          address to listen on (127.0.0.1:8080)
  FITPLATE_HTTPS         set to 1 when people reach it over HTTPS
  FITPLATE_BEHIND_PROXY  set to 1 only behind a proxy that sets X-Forwarded-For
  FITPLATE_CONTACT       where Apple, Google or Mozilla can reach you about reminders, such as mailto:you@example.com (optional)
  PICTURE_SERVICE        who draws pictures of meals, and works out figures and recipes from them: gemini or openai (gemini)
  GEMINI_API_KEY         its key. Without the key of the service above, nothing is sent and all of that is off
  OPENAI_API_KEY         the same for openai
  PICTURES_A_MONTH       the most drawings in 30 days for everyone together (200)
  ESTIMATES_A_MONTH      the most estimates, corrections and recipes in 30 days for everyone together (300)
`

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if err := run(ctx, os.Args[1:], os.Stdin, os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, "fitplate:", err)
		stop()
		os.Exit(1)
	}
}

func env(name, usual string) string {
	if v := os.Getenv(name); v != "" {
		return v
	}
	return usual
}

func run(ctx context.Context, args []string, in *os.File, out io.Writer) (err error) {
	command := strings.Join(args[:min(1, len(args))], "")
	if command == "user" || command == "partner" {
		command = strings.Join(args[:min(2, len(args))], " ")
	}
	rest := args[min(len(args), len(strings.Fields(command))):]
	if command == "health" {
		return health(ctx)
	}
	if !slices.Contains([]string{"serve", "user add", "user password", "user invites", "user reviews", "user drawings", "user estimates", "partner link", "partner unlink", "backup"}, command) {
		fmt.Fprint(out, usage)
		if command == "" || command == "help" {
			return nil
		}
		return fmt.Errorf("unknown command %q", strings.Join(args, " "))
	}
	open := store.Open
	if command == "backup" {
		open = store.OpenAsItIs // a wrong path mustn't make an empty database and call its copy a backup
	}
	st, err := open(ctx, env("FITPLATE_DB", "data/fitplate.db"))
	if err != nil {
		return fmt.Errorf("open the database: %w", err)
	}
	defer func() { err = errors.Join(err, st.Close()) }()
	switch command {
	case "serve":
		return serve(ctx, st)
	case "user add":
		return addUser(ctx, st, rest, in, out)
	case "user password":
		return setPassword(ctx, st, rest, in, out)
	case "user invites":
		return letInvite(ctx, st, rest, out)
	case "user reviews":
		return letReview(ctx, st, rest, out)
	case "user drawings":
		return letDraw(ctx, st, rest, out)
	case "user estimates":
		return letEstimate(ctx, st, rest, out)
	case "partner link":
		return link(ctx, st, rest, out)
	case "partner unlink":
		return unlink(ctx, st, rest, out)
	}
	if len(rest) != 1 {
		return errors.New("say which file to write")
	}
	if err := st.Backup(ctx, rest[0]); err != nil {
		return err
	}
	fmt.Fprintln(out, "Backed up to", rest[0])
	return nil
}

func serve(ctx context.Context, st *store.Store) error {
	log := slog.New(slog.NewJSONHandler(os.Stderr, nil))
	sender, err := push.New(ctx, st, env("FITPLATE_CONTACT", push.UsualContact), nil)
	if err != nil {
		return fmt.Errorf("get reminders ready: %w", err)
	}
	artist, reader := newPictures(st, log)
	srv := &http.Server{
		Addr:              env("FITPLATE_ADDR", "127.0.0.1:8080"),
		Handler:           httpapi.New(st, httpapi.Options{SecureCookies: os.Getenv("FITPLATE_HTTPS") == "1", BehindProxy: os.Getenv("FITPLATE_BEHIND_PROXY") == "1", Log: log, Push: sender, Draw: artist, Look: reader}),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       20 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       2 * time.Minute,
		MaxHeaderBytes:    16 << 10,
	}
	failed := make(chan error, 1)
	go func() { failed <- srv.ListenAndServe() }()
	log.Info("listening", "address", srv.Addr)
	working, stopped := context.WithCancel(ctx)
	var behind sync.WaitGroup
	behind.Go(func() { push.Remind(working, st, sender, log) })
	if artist != nil {
		behind.Go(func() { artist.Work(working) })
	}
	defer func() { stopped(); behind.Wait() }() // before the database closes
	select {
	case err := <-failed:
		return err
	case <-ctx.Done():
	}
	log.Info("stopping")
	last, cancel := context.WithTimeout(context.WithoutCancel(ctx), 15*time.Second)
	defer cancel()
	return srv.Shutdown(last) // lets requests under way finish
}

// newPictures prepares what is made from pictures of meals. A mistake in these settings only turns that off: the rest of the app has to go on.
func newPictures(st *store.Store, log *slog.Logger) (*draw.Artist, *draw.Reader) {
	name := env("PICTURE_SERVICE", "gemini")
	key := strings.TrimSpace(os.Getenv(strings.ToUpper(name) + "_API_KEY"))
	if slices.Contains(draw.Services, name) && key == "" {
		log.Info("meal drawings and estimates are off, because their service has no key", "service", name)
		return nil, nil
	}
	service, err := draw.New(name, key, os.Getenv("PICTURE_TEST_ADDR"))
	most := func(setting string, usual int) int {
		n, bad := strconv.Atoi(env(setting, strconv.Itoa(usual)))
		if bad != nil {
			err = errors.Join(err, errors.New(setting+" has to be a whole number"))
		}
		return n
	}
	drawings, looks := most("PICTURES_A_MONTH", draw.UsualAMonth), most("ESTIMATES_A_MONTH", draw.UsualLooksAMonth)
	if err != nil {
		log.Warn("meal drawings and estimates are off", "error", err)
		return nil, nil
	}
	log.Info("meal drawings are on", "service", name, "a_month", drawings)
	log.Info("meal estimates are on", "service", name, "a_month", looks)
	return draw.NewArtist(service, st, drawings, log), draw.NewReader(service, looks, log)
}

func health(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	addr := env("FITPLATE_ADDR", "127.0.0.1:8080")
	if strings.HasPrefix(addr, ":") {
		addr = "127.0.0.1" + addr
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://"+strings.Replace(addr, "0.0.0.0", "127.0.0.1", 1)+"/healthz", nil)
	if err != nil {
		return err
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	if res.StatusCode != http.StatusOK {
		err = fmt.Errorf("the API answered %s", res.Status)
	}
	return errors.Join(err, res.Body.Close())
}

// askPassword reads a password without showing it. It is never a flag, so it stays out of the shell's history.
func askPassword(in *os.File, out io.Writer) (string, error) {
	var password string
	if fd := int(in.Fd()); term.IsTerminal(fd) {
		fmt.Fprint(out, "Password, at least 10 characters: ")
		first, err := term.ReadPassword(fd)
		if err != nil {
			return "", err
		}
		fmt.Fprint(out, "\nThe same again: ")
		second, err := term.ReadPassword(fd)
		fmt.Fprintln(out)
		if err != nil {
			return "", err
		}
		if string(first) != string(second) {
			return "", errors.New("those two don't match")
		}
		password = string(first)
	} else {
		line, err := bufio.NewReader(in).ReadString('\n')
		if err != nil && !errors.Is(err, io.EOF) {
			return "", err
		}
		password = strings.TrimRight(line, "\r\n")
	}
	if why := httpapi.CheckPassword(password); why != "" {
		return "", errors.New(why)
	}
	return password, nil
}

func addUser(ctx context.Context, st *store.Store, args []string, in *os.File, out io.Writer) error {
	flags := flag.NewFlagSet("user add", flag.ContinueOnError)
	name := flags.String("name", "", "their name")
	email := flags.String("email", "", "their email")
	zone := flags.String("timezone", "Africa/Accra", "their time zone")
	experience := flags.String("experience", "new", "new, some or regular")
	if err := flags.Parse(args); err != nil {
		return err
	}
	tidy, why := httpapi.CheckName(*name)
	if why != "" {
		return errors.New("-name: " + why)
	}
	address, why := httpapi.CheckEmail(*email)
	if why != "" {
		return errors.New("-email: " + why)
	}
	if why := httpapi.CheckTimezone(*zone); why != "" {
		return errors.New("-timezone: " + why)
	}
	level := slices.Index([]string{"new", "some", "regular"}, *experience)
	if level < 0 {
		return errors.New("-experience: use new, some or regular")
	}
	password, err := askPassword(in, out)
	if err != nil {
		return err
	}
	u, err := st.AddUser(ctx, store.User{Name: tidy, Email: address, PasswordHash: httpapi.HashPassword(password), Timezone: *zone, Experience: level, WarmUp: true})
	if errors.Is(err, store.ErrTaken) {
		return errors.New("there is already an account with that email")
	} else if err != nil {
		return err
	}
	fmt.Fprintf(out, "Added %s (%s)\n", u.Name, u.Email)
	return nil
}

func find(ctx context.Context, st *store.Store, email string) (store.User, error) {
	u, err := st.UserByEmail(ctx, strings.TrimSpace(email))
	if errors.Is(err, store.ErrNotFound) {
		return u, fmt.Errorf("there is no account for %q", email)
	}
	return u, err
}

func setPassword(ctx context.Context, st *store.Store, args []string, in *os.File, out io.Writer) error {
	flags := flag.NewFlagSet("user password", flag.ContinueOnError)
	email := flags.String("email", "", "their email")
	if err := flags.Parse(args); err != nil {
		return err
	}
	u, err := find(ctx, st, *email)
	if err != nil {
		return err
	}
	password, err := askPassword(in, out)
	if err != nil {
		return err
	}
	if err := st.SetPassword(ctx, u.ID, httpapi.HashPassword(password), nil); err != nil {
		return err
	}
	fmt.Fprintf(out, "Changed. %s is signed out on every device\n", u.Name)
	return nil
}

func letInvite(ctx context.Context, st *store.Store, args []string, out io.Writer) error {
	if len(args) != 2 || (args[0] != "on" && args[0] != "off") {
		return errors.New("say on or off, then one email")
	}
	u, err := find(ctx, st, args[1])
	if err != nil {
		return err
	}
	if err := st.LetInvite(ctx, u.ID, args[0] == "on"); err != nil {
		return err
	}
	if args[0] == "on" {
		fmt.Fprintf(out, "%s can invite people, under Your account in the app\n", u.Name)
	} else {
		fmt.Fprintf(out, "%s can't invite people. Their open links have stopped working\n", u.Name)
	}
	return nil
}

func letReview(ctx context.Context, st *store.Store, args []string, out io.Writer) error {
	if len(args) != 2 || (args[0] != "on" && args[0] != "off") {
		return errors.New("say on or off, then one email")
	}
	u, err := find(ctx, st, args[1])
	if err != nil {
		return err
	}
	if err := st.LetReview(ctx, u.ID, args[0] == "on"); err != nil {
		return err
	}
	if args[0] == "on" {
		fmt.Fprintf(out, "%s checks what people ask to add for everyone, under Your account in the app\n", u.Name)
	} else {
		fmt.Fprintf(out, "%s no longer checks what people send\n", u.Name)
	}
	return nil
}

func letDraw(ctx context.Context, st *store.Store, args []string, out io.Writer) error {
	if len(args) != 2 || (args[0] != "on" && args[0] != "off") {
		return errors.New("say on or off, then one email")
	}
	u, err := find(ctx, st, args[1])
	if err != nil {
		return err
	}
	if err := st.LetDraw(ctx, u.ID, args[0] == "on"); err != nil {
		return err
	}
	if args[0] == "on" {
		fmt.Fprintf(out, "%s can have pictures of meals drawn. The app asks them before it sends one\n", u.Name)
	} else {
		fmt.Fprintf(out, "%s can't have pictures of meals drawn. The drawings they have stay\n", u.Name)
	}
	return nil
}

func letEstimate(ctx context.Context, st *store.Store, args []string, out io.Writer) error {
	if len(args) != 2 || (args[0] != "on" && args[0] != "off") {
		return errors.New("say on or off, then one email")
	}
	u, err := find(ctx, st, args[1])
	if err != nil {
		return err
	}
	if err := st.LetEstimate(ctx, u.ID, args[0] == "on"); err != nil {
		return err
	}
	if args[0] == "on" {
		fmt.Fprintf(out, "%s can have figures and recipes made from pictures of meals. The app asks them before it sends one\n", u.Name)
	} else {
		fmt.Fprintf(out, "%s can't have figures and recipes made from pictures of meals. What they saved stays\n", u.Name)
	}
	return nil
}

func link(ctx context.Context, st *store.Store, args []string, out io.Writer) error {
	flags := flag.NewFlagSet("partner link", flag.ContinueOnError)
	logFor := flags.Bool("log-for-each-other", false, "let each record the other's sets on one phone")
	if err := flags.Parse(args); err != nil {
		return err
	}
	if flags.NArg() != 2 {
		return errors.New("give two emails, after any flags")
	}
	a, err := find(ctx, st, flags.Arg(0))
	if err != nil {
		return err
	}
	b, err := find(ctx, st, flags.Arg(1))
	if err != nil {
		return err
	}
	if a.ID == b.ID {
		return errors.New("those are the same account")
	}
	if err := st.Link(ctx, a.ID, b.ID, *logFor); errors.Is(err, store.ErrTaken) {
		return errors.New("one of them already has a partner")
	} else if err != nil {
		return err
	}
	fmt.Fprintf(out, "Linked %s and %s\n", a.Name, b.Name)
	return nil
}

func unlink(ctx context.Context, st *store.Store, args []string, out io.Writer) error {
	if len(args) != 1 {
		return errors.New("give one email")
	}
	u, err := find(ctx, st, args[0])
	if err != nil {
		return err
	}
	if err := st.Unlink(ctx, u.ID); errors.Is(err, store.ErrNotFound) {
		return fmt.Errorf("%s has no partner", u.Name)
	} else if err != nil {
		return err
	}
	fmt.Fprintf(out, "Unlinked %s. Both people keep their own workouts\n", u.Name)
	return nil
}
