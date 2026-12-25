#!/bin/bash
# Program dodatku do Home Assistanta. Użycie: enigma/build-ha.sh 1.8.0 → enigma/dist/Remote-HomeAssistant-{amd64,aarch64}
set -euo pipefail
cd "$(dirname "$0")"
V="${1:?wersja}"; mkdir -p dist
cp ../shared/qrcode.js ../shared/icon.png panel/
go vet -tags ha . && go test -tags ha .
for a in amd64:amd64 arm64:aarch64; do
  CGO_ENABLED=0 GOOS=linux GOARCH=${a%:*} go build -tags ha -trimpath -ldflags "-s -w -X main.version=$V" -o "dist/Remote-HomeAssistant-${a#*:}" .
done
ls -l dist/Remote-HomeAssistant-*
