#!/bin/sh
# Kopiuje pliki wspólne do web/, desktop/app/ i android/app/src/main/assets/
cd "$(dirname "$0")"
for d in web desktop/app android/app/src/main/assets; do
  mkdir -p "$d"
  cp shared/* "$d/"
done
rm -f desktop/app/sw.js desktop/app/manifest.webmanifest android/app/src/main/assets/sw.js android/app/src/main/assets/manifest.webmanifest
