#!/bin/sh
# push.sh runs this on the server, in the FitPlate folder, just before it starts the new version.
# The version that runs now stays as fitplate:before, so a bad update can be undone. See README.md here.
# Sending the same version twice leaves the one before it alone.
set -eu
api=$(docker compose ps -q api </dev/null)
[ -n "$api" ] || exit 0
now=$(docker inspect -f '{{.Image}}' "$api")
new=$(docker image inspect -f '{{.Id}}' "${1:-fitplate}")
[ "$now" = "$new" ] || docker tag "$now" fitplate:before
