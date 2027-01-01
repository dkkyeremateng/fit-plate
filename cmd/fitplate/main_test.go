package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"fitplate/internal/store"
)

func TestLookingAfterAccounts(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("FITPLATE_DB", filepath.Join(dir, "data", "test.db"))
	do := func(typed string, args ...string) (string, error) {
		t.Helper()
		in := filepath.Join(dir, "typed")
		if err := os.WriteFile(in, []byte(typed), 0o600); err != nil {
			t.Fatal(err)
		}
		f, err := os.Open(in)
		if err != nil {
			t.Fatal(err)
		}
		defer f.Close() //nolint:errcheck // only read
		var out strings.Builder
		err = run(t.Context(), args, f, &out)
		return out.String(), err
	}
	works := func(typed string, args ...string) {
		t.Helper()
		if out, err := do(typed, args...); err != nil {
			t.Fatalf("%v: %v\n%s", args, err, out)
		}
	}
	fails := func(why, typed string, args ...string) {
		t.Helper()
		if _, err := do(typed, args...); err == nil || !strings.Contains(err.Error(), why) {
			t.Errorf("%v: %v, want something about %q", args, err, why)
		}
	}
	works("a long enough password\n", "user", "add", "-name", "Ama", "-email", "Ama@example.com")
	works("a long enough password\n", "user", "add", "-name", "Kofi", "-email", "kofi@example.com", "-timezone", "Europe/London", "-experience", "some")
	fails("already an account", "a long enough password\n", "user", "add", "-name", "Ama", "-email", "ama@example.com")
	fails("10 characters", "short\n", "user", "add", "-name", "Esi", "-email", "esi@example.com")
	fails("-email", "", "user", "add", "-name", "Esi", "-email", "esi")
	fails("-timezone", "", "user", "add", "-name", "Esi", "-email", "esi@example.com", "-timezone", "Accra")
	fails("no account", "", "partner", "link", "ama@example.com", "esi@example.com")
	works("", "partner", "link", "-log-for-each-other", "ama@example.com", "kofi@example.com")
	fails("already has a partner", "", "partner", "link", "ama@example.com", "kofi@example.com")
	works("another long password\n", "user", "password", "-email", "ama@example.com")
	works("", "partner", "unlink", "kofi@example.com")
	fails("no partner", "", "partner", "unlink", "kofi@example.com")
	works("", "user", "invites", "on", "kofi@example.com")
	works("", "user", "invites", "off", "kofi@example.com")
	works("", "user", "reviews", "on", "kofi@example.com")
	works("", "user", "reviews", "off", "kofi@example.com")
	fails("on or off", "", "user", "reviews", "kofi@example.com")
	works("", "user", "drawings", "on", "kofi@example.com")
	works("", "user", "drawings", "off", "kofi@example.com")
	fails("on or off", "", "user", "drawings", "kofi@example.com")
	works("", "user", "estimates", "on", "kofi@example.com")
	works("", "user", "estimates", "off", "kofi@example.com")
	fails("on or off", "", "user", "estimates", "kofi@example.com")
	fails("on or off", "", "user", "invites", "kofi@example.com")
	fails("no account", "", "user", "invites", "on", "esi@example.com")
	fails("unknown command", "", "user", "remove")

	saved := filepath.Join(dir, "backup.db")
	works("", "backup", saved)
	for _, path := range []string{saved, os.Getenv("FITPLATE_DB")} {
		if info, err := os.Stat(path); err != nil || info.Mode().Perm() != 0o600 {
			t.Errorf("%s can be read by others: %v %v", path, info, err)
		}
	}
	st, err := store.Open(t.Context(), saved)
	if err != nil {
		t.Fatal(err)
	}
	if u, err := st.UserByEmail(t.Context(), "KOFI@example.com"); err != nil || u.Name != "Kofi" || u.Experience != 1 {
		t.Errorf("backup: %+v, %v", u, err)
	}
	if err := st.Close(); err != nil {
		t.Error(err)
	}

	// A wrong path or an empty file is no database, so there is nothing to back up and nothing is made.
	missing, empty, copied := filepath.Join(dir, "elsewhere", "fitplate.db"), filepath.Join(dir, "empty.db"), filepath.Join(dir, "copy.db")
	if err := os.WriteFile(empty, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	t.Setenv("FITPLATE_DB", missing)
	fails("no such file", "", "backup", copied)
	t.Setenv("FITPLATE_DB", empty)
	fails("isn't a FitPlate database", "", "backup", copied)
	for _, path := range []string{missing, copied} {
		if _, err := os.Stat(path); err == nil {
			t.Errorf("%s was made", path)
		}
	}
	if info, err := os.Stat(empty); err != nil || info.Size() != 0 {
		t.Errorf("the empty file changed: %v %v", info, err)
	}
}
