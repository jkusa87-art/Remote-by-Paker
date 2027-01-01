FROM alpine:3.22
ARG BUILD_ARCH=amd64
ARG BUILD_VERSION
ARG BASE=https://github.com/jkusa87-art/Remote-by-Paker/releases/download
# sumy kontrolne wpisuje wydanie (release.yml)
ARG SUM_amd64=52815166c136a0f139a410a6d044b63ce4fc4b4f5d224a0f9b0e30b3de18c8ca
ARG SUM_aarch64=c29451d8e0bea91868f7b7dd5d6efc59a2302a643452819dcc0a396dc0967c8e
RUN set -e; \
    case "$BUILD_ARCH" in amd64) S=$SUM_amd64;; aarch64) S=$SUM_aarch64;; *) echo "unsupported: $BUILD_ARCH"; exit 1;; esac; \
    wget -q -O /paker-remote "$BASE/v$BUILD_VERSION/Remote-HomeAssistant-$BUILD_ARCH"; \
    echo "$S  /paker-remote" | sha256sum -c -; chmod 755 /paker-remote
LABEL io.hass.type="app" io.hass.version="$BUILD_VERSION" io.hass.arch="amd64|aarch64"
CMD ["/paker-remote", "-config", "/data/paker-remote.json", "-status", "/tmp/paker-remote.status"]
