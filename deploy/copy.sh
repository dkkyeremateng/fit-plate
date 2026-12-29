#!/bin/sh
# push.sh runs this on the server, in the FitPlate folder, before each update. Nothing is updated when the copy fails.
# It copies the database to copies/, and keeps the newest 10.
set -eu
umask 077
mkdir -p copies
file=copies/$(date -u +%Y-%m-%d-%H%M%S).db
name=fitplate-copy-$$
trap 'docker rm -f "$name" >/dev/null 2>&1 || true' EXIT
if ! said=$(docker compose run -T --no-deps --name "$name" api backup /tmp/copy.db 2>&1 </dev/null); then
  case $said in
    *"no such file"*) echo "No database yet, so nothing to copy"; exit 0 ;;
  esac
  echo "$said" >&2
  echo "The database couldn't be copied, so nothing was updated" >&2
  exit 1
fi
docker cp -q "$name:/tmp/copy.db" "$file"
chmod 600 "$file"
echo "Copied the database to $file"
ls copies/*.db | sort -r | tail -n +11 | while read -r old; do rm "$old"; done
