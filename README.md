# FitPlate

One program that serves the JSON API under `/v1` and the web app at `/`. A later Android app uses the same API.
It covers accounts, partners, equipment, workouts, workout plans, recovery, meals, the market list and progress.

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

The first account can invite friends, under **Settings** in the app. `go run ./cmd/fitplate user invites on ama@example.com` lets someone else do it, and `off` stops it.

People can ask to add their own meals and foods for everyone. The first account checks them, under **Settings**, **Meals and foods to check**. `go run ./cmd/fitplate user reviews on ama@example.com` lets someone else do it too, and `off` stops it.

The app can turn a picture of a meal into a drawing that looks like its own. It is off until the server has a key for the service that draws, and it is only there for people you say: `go run ./cmd/fitplate user drawings on ama@example.com`.
Each of them is asked before a picture is sent. `PICTURE_SERVICE` chooses `gemini` (the usual one, with `GEMINI_API_KEY`) or `openai` (with `OPENAI_API_KEY`), and changing it asks everyone again. Each person can have 10 a day, and everyone together 200 in 30 days, or what `PICTURES_A_MONTH` says.

From the same kind of picture it can also work out calories, protein, carbs and fat, and write a recipe. That uses the same service and key, for people you say with `go run ./cmd/fitplate user estimates on ama@example.com`, and has a question of its own. Each person can ask 20 times a day, and everyone together 300 times in 30 days, or what `ESTIMATES_A_MONTH` says. Suggesting a name for the meal is counted apart, and can be twice as often.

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

**Make an account** with a link from someone whose `can_invite` is true. Nobody else can join.

1. The link is the address of the web app, then `/#join=` and a code. It makes one account, or up to 20 when it was made for a group (`places`), and works for 7 days. The API only stores a hash of the code.
2. `POST /v1/auth/signup/check` says who it is from. `POST /v1/auth/signup` makes the account and signs in. Before that, show what is kept about people (`NOTE` in `web/app/src/core/account.svelte.ts`), and ask them to agree to it and to say they are 18 or over.
3. While `set_up` is false in `/v1/me`, ask for their equipment (`PUT /v1/me/equipment`), then make and use a plan as below. That ends the setup.

`POST /v1/me/delete` takes the password and deletes the account with everything in it. A partner keeps their own half of the workouts they did together.
When something new is saved, sent or shown to someone, change that note as well.

**Before a workout**, keep `/v1/catalogue` and `/v1/training` on the phone. They hold everything a workout needs without a connection,
including targets for swaps.

**During a workout:**

1. Make a UUID for the workout. Save it on the phone after every set, and add 1 to `revision` each time.
2. When there is a connection, `PUT /v1/workouts/{id}` with the whole workout. Only the newest version needs sending.
3. On `200`, mark that revision as sent. On a network error, `429` or `5xx`, try again later. Sending twice is harmless.
4. On `409`, it was changed on another device. Show `current`, or send your version again with a revision higher than that one.
5. On `410`, it was deleted. Drop it.

Send `"guided": true` on a set the app led to the end without a tap. It is kept for the record. Sets done by hand and guided sets lead to the same target next time.

`next_targets` in the last answer has the new weights. Offline, show the logged sets and fetch `/v1/training` when back online.
An app that works out targets by itself must match `internal/training/testdata/progression.json`, which came from the prototype's own code.

**Paired exercises:** each workout has `pairs`, the neighbours that can be done back to back by people who turned on `pair_exercises`. The rules are in `internal/training/pairs.go`, and must match the prototype's pairs in `plans.json`.

**Cool-down:** each workout has `cool_down`, the stretches for the muscles it trains, for people who turned on `cool_down`. `GET /v1/catalogue` describes them. Save the workout before starting them. The rules are in `internal/training/cooldown.go`, and must match the prototype's in `plans.json`.

**Little time today:** each workout in `GET /v1/training` has `shorter`, the ways to do less of it, best first. Use the first that fits, and log only what was done.

**Never show me this, and notes:** `PATCH /v1/me/exercises/{exercise_id}` hides an exercise or saves a note about it. `GET /v1/me/exercises` lists them. They are private, so keep them away from a partner. Fetch `/v1/training` again after hiding one, because another exercise may have taken its place.

**Changing workouts by hand:** send both workouts to `POST /v1/training/plan/check` after each change. It answers with how they look, what is wrong and what can be added. Save them with `PUT /v1/training/plan`.

**Reminders** of workout days, and of what the kitchen needs for the next day, are off until someone turns them on, for each phone on its own:

1. `GET /v1/me/reminders` has the days, both times and `public_key`. Before anyone chooses, the days suit their plan.
2. Ask for permission, subscribe with the browser's push manager and `public_key`, and send the address to `PUT /v1/me/reminders/device`. Send it again when the app opens, because it can change. `workouts` and `kitchen` say which kinds this phone gets.
3. The message is empty, so nothing about anyone passes through the push services. When it arrives, the phone asks `GET /v1/me/reminders/now` for the words.

`internal/push` sends them once a minute, at most one a day, of each kind, up to two hours late. Nobody is told to train on a day with a workout or a rest day they chose. The kitchen reminder comes the evening before, and only when the next day needs something: cooked meals or raw fish and meat out of the freezer, something to soak, or a cooking day in a kitchen that doesn't cook every day. `Tonight` in `internal/store/tonight.go` works that out.
The server needs to reach the push services over HTTPS. Its key is made by itself and kept in the database.
On iPhone this only works once the app is on the Home Screen (iOS 16.4 or later). An Android app would need its own way in.

**What the server refuses:** when something kept offline is refused with a 422, keep it, say what is wrong, and send the rest. Let the person try again or remove it.

**Muscles worked:** each exercise in the catalogue says what one set counts for. Add these up over the finished sets of a week.

**Progress:** `GET /v1/progress` has the weights and waist measurements of the last year, this week's goals, walks, workout days and a chart for each lift.

1. Save a weight with `PUT /v1/weights/{date}`, a waist with `PUT /v1/waists/{date}` and a walk with `PUT /v1/walks/{date}`. `DELETE` takes them back. Each day holds one of each, so sending twice is harmless.
2. Offline, keep only the newest value for each day and send it later. Days follow the time zone on the account.
3. The average is for the last seven days. Show a change from the week before only when both weeks have three weights, as `WeightTrend` in `internal/training/progress.go` does.
4. The waist is optional and changes slowly, so compare the newest with one from at least four weeks before. A partner sees it only with its own switch, `waist`, which is off until someone turns it on. How to measure comes from the [British Heart Foundation](https://www.bhf.org.uk/informationsupport/heart-matters-magazine/medical/measuring-your-waist), and "under half your height" from the [NHS](https://www.nhs.uk/conditions/obesity/diagnosis/), for a BMI under 35. The app only shows that to an adult who gave their height and birth year and answered no to the health question, and never about a partner. Those last limits are ours.

**Recovery:** `GET /v1/recovery` has the last two weeks of sleep, soreness, gentle sessions and rest days. Only the person themselves can get it, so never show any of it to a partner.

1. `PATCH /v1/recovery/{date}` saves what changed on a day. Offline, join the changes for each day and send them later. Sending twice is harmless.
2. How rested each muscle is comes from the finished workouts and the soreness answers, worked out on the phone. `web/app/src/core/rested.ts` has the sums, `internal/training/testdata/recovery.json` the examples to pass, and [`docs/recovery.md`](docs/recovery.md) the studies behind it.
3. It is only advice. Always leave a way to train. The hours are health advice too, so have someone qualified check any change to them.

**Meals:** `GET /v1/food` has the foods, sides, recipes, eating plans and fasts, the same for everyone. Keep it on the phone. `GET /v1/meals` has someone's own part: settings, this week and next week with their portions, and all the weeks of a bigger shop for who shops every two weeks or every month, what they logged, and the weekly check-in.

1. When `numbers` is false, show no calories, protein or carbs anywhere, also not from a log. That is the case after a yes to the health question, or when they chose to hide them.
2. Ask the health question first, with the whole list of conditions. `POST /v1/meals/calories/check` and `/v1/meals/settings/check` say what a change would do, and save nothing. Every request that changes the plan or the settings answers with all of `GET /v1/meals` again.
3. Make a UUID for each meal logged, and `PUT /v1/meals/logs/{id}`. It keeps the name and figures of that day, so changing a recipe later changes no history. Offline, keep it and send it later. Sending twice is harmless. `skipped` says they didn't have it: show that instead of a tick, count it as 0, and never praise it. `eaten_at` is when they finished eating, in minutes after midnight, or null when nobody asked. Ask only when they fast and log outside their eating hours. With `with_partner`, a linked partner finds the meal under `meals` in `GET /v1/partner/notes`. They add it by saving their own log with that ID as its `offer`, or say no with `DELETE /v1/partner/notes/meals/{id}`. When they ate from one plate, send all of it as `plate` with the part this person had, and that part as the log's own figures. The partner then finds the rest under `figures`. If that plate is put right later, their part is under `corrections`, and nothing changes in their day until they take it. `PUT /v1/partner/notes/meals/{id}` takes back a no.
4. Then `PUT /v1/meals/logs/{id}/photo`, if there is a picture. Make it small on the phone first. The server makes it again from its pixels, so nothing about where or when it was taken is kept. Only the person themselves can get it.
   A log with a photo also says `drawn` and `drawing`. When `drawn` is true, show the app's own drawing for a meal from the library, or else `GET /v1/meals/logs/{id}/drawing` once `drawing.state` is `ready`, and the photo until then. `PUT` there with `show` as `photo` or `drawing` to change it. Look again after about 10 seconds while it is `waiting`.
   Offer this only when `GET /v1/me` has a `drawing_service`. Ask the person first, say who gets the picture, and save the answer as `draw_with`.
   `POST /v1/meals/name` suggests names for a meal in a picture. `POST /v1/meals/estimate` says what is on it, before anything is saved. Offer it only with an `estimate_service`, after a yes that you save as `estimate_with`, and let the person correct the grams. A log with those figures has `estimated`. When they come from a label, send that as `label` too, so the same thing can be kept as a `ready` meal. `POST /v1/kitchen/recipe` writes a draft of an own meal the same way.
5. Two linked people can share a kitchen: one asks, the other joins. They then have one plan, a portion each, and never see each other's figures, apart from their part of a plate they shared. `GET /v1/partner/meals` has only the names of planned meals, for partners who live apart.
6. `later_start` in the settings is a later start of the eating hours on one date, for after a late meal. Offer it, never set it by yourself. It goes with another fast or another usual start, and is null again when its day is over.
7. The app only suggests, and never praises eating less. The rules and limits are health advice, in `internal/meals/calories.go`, and [`docs/meals.md`](docs/meals.md) has what they are based on. Have someone qualified check any change to them.
8. What a kitchen added itself is under `own` in `GET /v1/meals`. Put it next to the library. A food or meal with `unknown` has values nobody knows: say so, and never show or log its figures. Change them with `PUT` and `DELETE /v1/kitchen/foods/{id}` and `/v1/kitchen/meals/{id}`, with a UUID from the phone. The server checks everything and names the field to fix. A meal with `ready` is bought, not cooked: send the figures of its label there and no foods or steps. Send the photo of a meal after the meal itself.
9. `PUT /v1/kitchen/cooking` says how often a kitchen cooks: every 1, 2, 3 or 7 days, and from which day. Seven needs a freezer. `pots` in `GET /v1/meals` then says what is cooked on which day and where each later meal comes from. Swapping with `whole_pot` changes all of it. When someone saves their own version of a meal that is already cooked, ask if they cooked it that way, and send `in_pot`.
10. `PUT /v1/kitchen/meals/{id}/request` asks to add a meal for everyone, and `DELETE` takes that back. Foods have the same. The answer is under `request`, next to the meal or food. Nobody else sees it before someone who checks these has added it.
11. When `can_review` in `GET /v1/me` is true, `GET /v1/review` has what is waiting. Send back the corrected version to add it, or a reason not to. Every change answers with the whole list. What is added comes with `GET /v1/food` from then on, with `shared`.
12. `PUT /v1/meals/tastes/{meal_id}` says someone wants a meal planned `more` often, as `usual` or `never`. Ask before you send `change_planned`, because the food may be bought already. The answers are under `tastes`. Never guess them from what someone skips or swaps.
13. To log something again, offer what is in `logs` and `had_before`, each thing once, with its figures filled in. For a meal in the library take today's portion instead.

**The market list:** `GET /v1/market` has the four lists: this week, next week, two weeks and a month. People who share a kitchen share them, and `shop_for`, how often they shop. With `week` show this week and next week, else only the list it names. [`docs/market.md`](docs/market.md) says how they are made.

1. Every change answers with the whole market again. Send one request at a time, so an older answer never replaces a newer one.
2. Tick with `POST /v1/market/ticks`, giving the row's `list`, its `id`, and how much was bought in all: `amount` to tick, `before` or 0 to untick. It is bought from `enough` on, or `amount` when that is left out.
3. Market signal is poor. Show a tick straight away, keep it on the phone, and send all of them later in one request. Sending twice is harmless.
4. While the list is open in a shared kitchen, ask again every few seconds with `If-None-Match`. An unchanged list answers 304 with no body.
5. Raw fish and meat never keep longer than 2 days in the fridge, whatever someone chooses. Leave that rule alone.
6. `PUT /v1/market/home/{food_id}` says how much is at home already, or that there is `enough_for` a list. A row then has `home`, how much less it asks for, and `at_home` on a list names what it leaves out.

**Partners** link in the app, or from the command line as above. All of it needs a connection:

1. `POST /v1/partner/invite` makes a code that works once, for 7 days. Keep it on the phone, because the API only stores a hash. The other person sends it to `/v1/partner/invite/check` to see who it is from, then to `/v1/partner/invite/accept`. Both send what they want to share.
2. `PUT /v1/partner/sharing` changes that at any time. When `sharing` in `GET /v1/partner` is null, they haven't chosen yet, so nothing is shown to their partner: ask them. That is how people linked from the command line start.
3. `GET /v1/partner/progress` and `GET /v1/partner/workouts` show what the partner shares, and the streak when both share workouts. Replace what is on the phone with each answer, so anything they stop sharing goes away.
4. `PUT /v1/partner/walks/{date}` saves a walk together, with the same permission as recording their sets.
5. `DELETE /v1/partner` unlinks. Each person keeps their own data.

**Training together** on one phone uses `GET /v1/training` with a `mode`:

1. `bodyweight_only` in `people` says who trains without equipment: everyone whose plan says so, and in `separate` also people with nothing but a chair.
2. When exactly one of the two does, ask with `mode=separate`. A target then has `instead` where the partner does their own version of the exercise: its id, reps, rest, weight and last time. Everything else stays as it is, so an app that doesn't know `instead` still works.
3. Save each person's sets under the exercise they did. If someone does the same one in two places, put those sets together.

**The first weight** of a lift is a guess from someone's experience, and `weight_is_a_guess` in the target says so:

1. After their first set, ask whether it was too light, about right or too heavy. Change the sets that are left, to a weight from `loads` in `people`, which lists what each person can load.
2. Aim for about 20% more or less. If the next weight up is more than 40% heavier, or there is none, keep the weight and ask for more reps. Ask again after each change.
3. Save the sets as they were done. The next target starts from the weight of the last set.

**Workout plans** need a connection to make, and work offline once accepted:

1. `GET /v1/training/plan` has the answers behind someone's workouts, and `offer` when new workouts make sense: equipment was added or removed, or six steady weeks have passed.
2. `POST /v1/training/plan/drafts` makes two workouts to look at and saves nothing. For **Try another**, send `"kind": "another"` with the `turn` you last got. On `no_plan`, ask them to leave out less.
3. `PUT /v1/training/plan` uses them. Then fetch `/v1/training` again. A workout under way can still be saved as it was started.
4. `POST /v1/training/plan/keep` turns an offer down. `DELETE /v1/training/plan` goes back to the standard workouts.
5. For a trip, send `"bodyweight_only": true` with the answers in steps 2 and 3. The equipment on the account stays as it is. `POST /v1/training/plan/usual` then brings back the usual workouts, swaps, weights and experience.

**To keep history on the phone**, start with `/v1/workouts/changes?after=0`, save `next_after`, and ask again from there.

**Errors** are `application/problem+json`. Act on `code`, which never changes, and not on the text.
Ignore fields you don't know, because new ones can appear.

## How it is built

| Folder | What it does |
|---|---|
| `api` | The contract |
| `cmd/fitplate` | The program: server, accounts, backups |
| `internal/httpapi` | Requests, sign-in, checks |
| `internal/meals` | Food: the recipes in `library.json`, portions, calories, the weekly planner and the check-in |
| `internal/market` | The market lists: what to buy, when, and what is in already |
| `internal/training` | The rules: plans, targets, plates, swaps, sharing, bests, weight averages, the streak |
| `internal/push` | Reminders: who is due, and sending them |
| `internal/store` | SQLite and its migrations. Every table with something about a person must go with their account (`TestDeletingAnAccount`) |
| `web/app` | The web app, in Svelte and TypeScript |
| `web/static` | What is served, and is part of the program: the built app in `build`, the page, fonts, icons and pictures |
| `browser` | Tests that use the web app in a browser. Not part of the program |
| `tools` | Copies exercises and test cases out of the prototype, and makes the exercise pictures |

Targets are worked out from the workouts on record each time and never stored, so a late sync, an edit or a deleted workout can't leave a wrong one.
Plans are made by fixed rules in `plan.go`, which must match 1,500 plans from the prototype's own code in `internal/training/testdata/plans.json`. Only the exercises and sets are stored. Reps and rest come from the goal.
After changing exercises or the plan rules in the prototype, run `node tools/export-prototype.mjs ../fitplate-gh-premium.html`. Never rename or remove an exercise ID: history uses them.

**The web app.** `web/app/src/core` knows and does everything, and draws nothing: `store` keeps things on the phone, `sync` sends and fetches them, `session` holds the workout under way, `follow` leads one.
The other folders are the screens. They show what `core` knows and call what it can do, and never change anything while drawing. It never works out targets, plates or sharing: it shows what the API sent.

```sh
cd web/app
npm ci              # the first time. Needs Node 20.19 or later
npm run watch       # builds again after every change. Restart `serve` to see it
npm run check       # types
npm run build       # before a commit: the built files in web/static/build are part of the repository, so the program builds with Go alone
```

Phones pick up a new version the next time the app is opened with a connection, and use it the time after that.

**Exercise pictures.** Every move has a drawing in `web/app/src/figures/moves.ts`, which is part of the app and always works. They also have pictures in `web/static/moves`,
made by `tools/pictures/make.py` and `compose.py` from the Open Exercises Dataset (CC BY 4.0, so keep the credit in Settings). A page shows the drawing first and the picture once it is on the phone.
Nothing is downloaded when the phone is offline, saves data or is on 2G or 3G, or for 5 minutes after a picture took more than 6 seconds.
Phones keep pictures apart from the app, so an update doesn't download them again.
People's own pictures of meals, and the drawings of them, are kept on their phone too, until the log or the meal goes or they sign out (`web/app/src/core/mine.ts`).
A new exercise needs a drawing, and a picture only if a good one exists.
Stretches have `once: true`: the figure eases in and stays there, instead of starting again.
In `moves.ts`, `main` lists the muscles a move is for (painted red) and `helps` the ones that help (orange). Keep them the same as in the picture.
The source has no band row, one-kettlebell row, single-leg squat to a chair or lunge to knee drive, so `compose.py` puts those together from other moves.

**Meals.** Correct foods and recipes in `internal/meals/library.json`. Never rename or remove an ID: plans and logs use them. A kitchen basic that the steps name, such as vinegar, also belongs in the `basics` of that recipe, so it shows on the meal and gets bought. The tests there check every recipe, and that no plan ever has a food someone avoids.
The pictures of the meals are drawn by `web/static/food/dishes.js` and `foods.js`. The food figures come from FAO, so keep the credit in Settings.

## Check it

```sh
go vet ./... && go test -race ./...
```

The tests check every request and answer against the contract, and fail if an endpoint isn't tested.
For the web app they check its headers and that every file it uses exists and is kept for offline use.

The tests in `browser` use the app the way people do, by tapping, as an Android phone and as an iPhone (Chromium, and the engine of Safari). Run them before every update:

```sh
cd browser
npm ci && npm run browsers    # the first time, and after changing the version of Playwright. Needs Node 20 or later
npm test                      # about a minute
npm test -- offline           # only some, by file name
```

They build the web app and the program themselves. Every test starts its own server with an empty database and two people, Ama and Kofi, so they never touch real data.
An error on the page or in the log of the server fails a test too. When one fails, the command to look at each step is shown under it.
They can't check what needs a real phone: vibration, sound, notifications, keeping the screen on, and adding the app to the Home Screen.

## Put it on a server

[`deploy/README.md`](deploy/README.md) has the steps, with Docker: HTTPS, copies of the database off the server, and restoring them.
`deploy/push.sh` builds the program on your computer and sends it, for the first time and for updates.

Without Docker, run `fitplate serve` behind any HTTPS proxy, with `FITPLATE_HTTPS=1` and `FITPLATE_BEHIND_PROXY=1`.
Set the second one only when nobody can reach the API except through the proxy.

**Backups.** `fitplate backup copy.db` makes a checked copy while the API runs. To restore, stop the API, move the old database and any
`-wal` and `-shm` files next to it away, put the copy in its place, and start again. Try a restore before relying on it.
