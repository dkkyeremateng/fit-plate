# Put FitPlate on a server

You need Docker on your computer and on the server, and SSH access. The smallest server is enough: everything together uses about 110 MB of memory.

## The first time

1. Point your domain at the server's address with an `A` record.
2. Send it. This also makes a settings file on the server:

   ```sh
   deploy/push.sh root@SERVER
   ```

3. Fill in `fitplate/.env` on the server, then run `push.sh` again.
4. Add the accounts, on the server in the `fitplate` folder:

   ```sh
   docker compose exec api /fitplate user add -name Ama -email ama@example.com
   docker compose exec api /fitplate user add -name Kofi -email kofi@example.com
   docker compose exec api /fitplate partner link -log-for-each-other ama@example.com kofi@example.com
   ```

   Everyone else can join with a link: the first account makes them under **Your account**, **Invite friends**. A link is for one person or a small group, and works for 7 days.
   FitPlate can't send email yet, so when someone forgets their password, set a new one here, tell them, and ask them to change it:

   ```sh
   docker compose exec api /fitplate user password -email esi@example.com
   ```

5. On each phone, open the address and sign in. Then add it to the home screen: on iPhone, Share and **Add to Home Screen** in Safari. On Android, the menu and **Install app** in Chrome.

After a change, run the tests (see **Check it** in the main README), then `push.sh` again. Phones get the new version the second time the app is opened.

## When the server already has a web server

Take `caddy` out of `COMPOSE_PROFILES`, and have the web server pass your domain to `127.0.0.1:FITPLATE_PORT`.
It must use HTTPS and set `X-Forwarded-For`. FitPlate can't be reached from outside except through it.

If that web server runs in Docker, it can't use `127.0.0.1`. Put a `compose.override.yaml` next to `compose.yaml` that adds
FitPlate to its network, and send your domain to `fitplate:8080`:

```yaml
services:
  api:
    networks:
      default:
      web:
        aliases: [fitplate]
networks:
  web:
    external: true
    name: NAME_OF_ITS_NETWORK
```

## Undo an update

Before every update, `push.sh` copies the database to `copies` on the server and keeps the newest 10. The version before it stays there as `fitplate:before`.
These copies are on the same server, so they help after a bad update but not when the server is lost.

To go back, on the server in the `fitplate` folder. What people did since the update is lost:

```sh
ls copies                                   # choose the newest, or an older one
docker compose stop
docker tag fitplate:before fitplate
docker run --rm -v fitplate_data:/data -v "$PWD/copies:/copies:ro" busybox sh -c \
  'rm -f /data/fitplate.db-wal /data/fitplate.db-shm && cp /copies/CHOSEN.db /data/fitplate.db && chown 65532:65532 /data/fitplate.db'
docker compose up -d --wait
```

## Pictures of meals: drawings, figures and recipes

Off until there is a key. Make one with the service itself, with a spending limit there, and put it in `.env` on the server as `GEMINI_API_KEY` (or `OPENAI_API_KEY`, with `PICTURE_SERVICE=openai`). Never send it in a message or keep it in the code. Then, in the same folder:

```sh
docker compose up -d
docker compose exec api /fitplate user drawings on ama@example.com
docker compose exec api /fitplate user estimates on ama@example.com   # figures and recipes from a picture
```

The first account and its partner have both already, and each person is asked for each of the two. To stop it for everyone, empty the key and run `docker compose up -d` again. The drawings that were made stay. `PICTURES_A_MONTH` and `ESTIMATES_A_MONTH` are the most for everyone together in 30 days.
Read the terms of the service before you give it to other people. They say who may use it, and how long it keeps a picture.

## Backups

With `backup` in `COMPOSE_PROFILES`, every change is copied to your storage within seconds and kept for 30 days. For Cloudflare R2, the region is `auto`.
Check now and then that it works. The first command should print nothing, and the second should show a copy from the last day:

```sh
docker compose logs --since 24h litestream | grep ERROR
docker compose run --rm litestream snapshots /data/fitplate.db
```

**To restore on a new server,** send FitPlate and fill in `.env` as above, but before running `push.sh` the second time:

```sh
docker compose create api      # first, or the next step isn't allowed to write
docker compose run --rm --no-deps litestream restore /data/fitplate.db
```

Then run `push.sh`. Workouts, accounts and sign-ins come back.
