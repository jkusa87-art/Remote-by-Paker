#!/bin/bash
# Buduje dist/paker-remote.ipk dla dekoderów Enigma2 (ARM i MIPS w jednym pakiecie). Użycie: enigma/build.sh 1.5.1
set -euo pipefail
cd "$(dirname "$0")"
V="${1:?wersja}"; OUT="$PWD/dist"; W="$(mktemp -d)"
export CGO_ENABLED=0 GOOS=linux
L="-s -w -X main.version=$V"; P="$W/data/usr/lib/enigma2/python/Plugins/Extensions/PakerRemote"
mkdir -p "$OUT" "$P/bin" "$W/data/etc/init.d" "$W/control"
GOARCH=arm GOARM=7 go build -trimpath ${GOEXTRA:-} -ldflags "$L" -o "$W/arm" .
GOARCH=mipsle GOMIPS=softfloat go build -trimpath ${GOEXTRA:-} -ldflags "$L" -o "$W/mipsel" .
for a in arm mipsel; do gzip -9nc "$W/$a" > "$P/bin/$a.gz"; done
install -m 644 plugin/__init__.py plugin/plugin.py plugin/texts.py plugin/update.py plugin/packages.py plugin/update_texts.py plugin/paker.py plugin/banner.py plugin/banner_data.py plugin/certs.pem plugin/plugin.png plugin/plugin-hd.png plugin/brand-*.png "$P/"
mkdir -p "$P/ui"; install -m 644 plugin/ui/*.png "$P/ui/"
install -m 755 paker-remote.init "$W/data/etc/init.d/paker-remote"
install -m 755 control/preinst control/postinst control/prerm control/postrm "$W/control/"
cat > "$W/control/control" <<C
Package: enigma2-plugin-extensions-paker-remote
Version: $V
Architecture: all
Section: extra
Priority: optional
Maintainer: PakerSoft.com <PakerSoft@gmail.com>
Homepage: https://pakersoft.com
License: GPL-3.0
Description: Remote Help and Access by Paker - reach this receiver from anywhere (web panel, SSH, FTP)
C
printf '2.0\n' > "$W/debian-binary"
T="--owner=0 --group=0 --numeric-owner --sort=name --mtime=@1767225600 --format=gnu"
tar $T -C "$W/control" -czf "$W/control.tar.gz" .
tar $T -C "$W/data" -czf "$W/data.tar.gz" .
(cd "$W" && ar rcD paker-remote.ipk debian-binary control.tar.gz data.tar.gz)
cp -f "$W/paker-remote.ipk" "$OUT/paker-remote.ipk"
ls -l "$OUT/paker-remote.ipk"
