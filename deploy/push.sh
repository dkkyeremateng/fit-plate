#!/bin/sh
# Builds FitPlate on this computer, sends it to the server and starts it. Run it again after every change.
#   deploy/push.sh root@SERVER [FOLDER]     the folder on the server, fitplate if left out
set -eu
server=${1:?"Say where to send it, such as: deploy/push.sh root@203.0.113.7"}
folder=${2:-fitplate}
cd "$(dirname "$0")"

case $(ssh "$server" uname -m) in
  x86_64) arch=amd64 ;;
  aarch64 | arm64) arch=arm64 ;;
  *) echo "This server's processor isn't supported" >&2; exit 1 ;;
esac
docker build --platform "linux/$arch" -t fitplate ..
ssh "$server" "mkdir -p $folder"
scp -q compose.yaml Caddyfile litestream.yml env.example "$server:$folder/"
docker save fitplate | gzip | ssh "$server" 'gunzip | docker load'
if ssh "$server" "test -f $folder/.env"; then
  ssh "$server" "cd $folder && sh -s" < copy.sh
  ssh "$server" "cd $folder && sh -s" < keep.sh
  ssh "$server" "cd $folder && docker compose up -d --remove-orphans --wait"
else
  ssh "$server" "cd $folder && cp env.example .env && chmod 600 .env"
  echo "Now fill in $folder/.env on the server, then run this again."
fi
