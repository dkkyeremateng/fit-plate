# FitPlate

One program that serves the JSON API under `/v1` and the web app at `/`. A later Android app uses the same API.
It covers accounts, partners, equipment and workouts. Workout plans, meals and the market list come later (see `../plan.md`).

The contract is [`api/openapi.yaml`](api/openapi.yaml), also served at `/openapi.yaml`.

## Run it

Needs Go 1.27.

```sh
go run ./cmd/fitplate user add -name Ama -email ama@example.com     # asks for a password
go run ./cmd/fitplate user add -name Kofi -email kofi@example.com
go run ./cmd/fitplate partner link -log-for-each-other ama@example.com kofi@example.com
go run ./cmd/fitplate serve                                         # http://127.0.0.1:8080
```

`-log-for-each-other` lets each person record the other's sets when you train on one phone.
New accounts start with one pair of plate-loaded dumbbells (8 × 3 kg, 4 × 2.5 kg and 4 × 1.25 kg plates) and a chair. Each person can change that in the app.
Add `-timezone` and `-experience new|some|regular` to `user add` if the defaults (Africa/Accra, new) don't fit.
Run `go run ./cmd/fitplate help` for the other commands and the settings.

Open http://127.0.0.1:8080 and sign in. Add your equipment under the round button at the top right, so the weights match what you own.

To try the API by itself:

```sh
curl -s localhost:8080/v1/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"ama@example.com","password":"…","device_name":"laptop"}'
curl -s localhost:8080/v1/training -H 'Authorization: Bearer fp_…'
```

To reach it from an Android emulator, use `http://10.0.2.2:8080`. For a real phone on the same Wi-Fi, set `FITPLATE_ADDR=:8080`
and use the computer's address. That is unencrypted, so only do it at home with a test password.
Without HTTPS, phones also won't open the web app offline or let it keep the screen on.

## Building an app on it

**Sign in** with `POST /v1/auth/login`. Keep the token in the phone's secure storage and send it as `Authorization: Bearer …`.
It lasts 90 days from the last use. On `401`, ask the person to sign in again, but keep unsent workouts.
A website on the same address sends `"use_cookie": true` instead, and never sees the token.

**Before a workout**, keep `/v1/catalogue` and `/v1/training` on the phone. They hold everything a workout needs without a connection,
including targets for swaps.

**During a workout:**

1. Make a UUID for the workout. Save it on the phone after every set, and add 1 to `revision` each time.
2. When there is a connection, `PUT /v1/workouts/{id}` with the whole workout. Only the newest version needs sending.
3. On `200`, mark that revision as sent. On a network error, `429` or `5xx`, try again later. Sending twice is harmless.
4. On `409`, it was changed on another device. Show `current`, or send your version again with a revision higher than that one.
5. On `410`, it was deleted. Drop it.

Send `"guided": true` on a set the app led to the end without a tap. When every set of a lift is guided, the API asks for one more rep next time.

`next_targets` in the last answer has the new weights. Offline, show the logged sets and fetch `/v1/training` when back online.
An app that works out targets by itself must match `internal/training/testdata/progression.json`, which came from the prototype's own code.

**To keep history on the phone**, start with `/v1/workouts/changes?after=0`, save `next_after`, and ask again from there.

**Errors** are `application/problem+json`. Act on `code`, which never changes, and not on the text.
Ignore fields you don't know, because new ones can appear.

## How it is built

| Folder | What it does |
|---|---|
| `api` | The contract |
| `cmd/fitplate` | The program: server, accounts, backups |
| `internal/httpapi` | Requests, sign-in, checks |
| `internal/training` | The rules: targets, plates, swaps, sharing, bests |
| `internal/store` | SQLite and its migrations |
| `web` | The web app: plain files with no build step, included in the program |
| `tools` | Copies exercises and test cases out of the prototype, and makes the exercise pictures |

Targets are worked out from the workouts on record each time and never stored, so a late sync, an edit or a deleted workout can't leave a wrong one.
After changing exercises in the prototype, run `node tools/export-prototype.mjs ../fitplate-gh-premium.html`. Never rename or remove an exercise ID: history uses them.

In `web/static/js`, `session.js` holds the workout under way, `sync.js` sends it, and `store.js` keeps it on the phone.
The web app never works out targets, plates or sharing. It shows what the API sent. The files are built into the program, so restart `serve` after changing one.
Phones pick up a new version the next time the app is opened with a connection, and use it the time after that.

**Exercise pictures.** Every move has a drawing in `moves.js`, which is part of the app and always works. Most also have pictures in `web/static/moves`,
made by `tools/pictures/make.py` from the Open Exercises Dataset (CC BY 4.0, so keep the credit in Your account). A page shows the drawing first and the picture once it is on the phone.
Nothing is downloaded when the phone is offline, saves data or is on 2G or 3G, or for 5 minutes after a picture took more than 6 seconds.
Phones keep pictures apart from the app, so an update doesn't download them again.
A new exercise needs a drawing, and a picture only if a good one exists.
These keep their drawings because the source has no good match: band row, kettlebell row, single-leg squat to a chair, lunge to knee drive, superman pull,
and the warm-up's march and hip hinge.

## Check it

```sh
go vet ./... && go test -race ./...
```

The tests check every request and answer against the contract, and fail if an endpoint isn't tested.
For the web app they check its headers and that every file it uses exists and is kept for offline use. They don't run it in a browser.

## Put it on a server

[`deploy/README.md`](deploy/README.md) has the steps, with Docker: HTTPS, copies of the database off the server, and restoring them.
`deploy/push.sh` builds the program on your computer and sends it, for the first time and for updates.

Without Docker, run `fitplate serve` behind any HTTPS proxy, with `FITPLATE_HTTPS=1` and `FITPLATE_BEHIND_PROXY=1`.
Set the second one only when nobody can reach the API except through the proxy.

**Backups.** `fitplate backup copy.db` makes a checked copy while the API runs. To restore, stop the API, move the old database and any
`-wal` and `-shm` files next to it away, put the copy in its place, and start again. Try a restore before relying on it.
