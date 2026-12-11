#!/bin/sh
# Baut die Online-Demo und legt nur die fertigen Dateien in den Branch gh-pages
# (ohne Verlauf, main bleibt frei von Build-Dateien). Aufruf: pnpm pages
set -eu
cd "$(dirname "$0")/.."

pnpm build:pages

REMOTE=$(git remote get-url origin)
NAME=$(git config user.name)
EMAIL=$(git config user.email)
COMMIT=$(git rev-parse --short HEAD)
TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

cp -R dist-pages/. "$TMP"
cd "$TMP"
git init -q -b gh-pages
git add -A
git -c user.name="$NAME" -c user.email="$EMAIL" commit -q -m "Online-Demo aus $COMMIT"
git push -q --force "$REMOTE" gh-pages
echo "Online-Demo veröffentlicht (aus $COMMIT)."
