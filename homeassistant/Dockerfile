FROM alpine:3.22
ARG BUILD_ARCH=amd64
ARG BUILD_VERSION
ARG BASE=https://github.com/jkusa87-art/Remote-by-Paker/releases/download
# sumy kontrolne wpisuje wydanie (release.yml)
ARG SUM_amd64=0
ARG SUM_aarch64=0
RUN set -e; \
    case "$BUILD_ARCH" in amd64) S=$SUM_amd64;; aarch64) S=$SUM_aarch64;; *) echo "unsupported: $BUILD_ARCH"; exit 1;; esac; \
    wget -q -O /paker-remote "$BASE/v$BUILD_VERSION/Remote-HomeAssistant-$BUILD_ARCH"; \
    echo "$S  /paker-remote" | sha256sum -c -; chmod 755 /paker-remote
LABEL io.hass.type="app" io.hass.version="$BUILD_VERSION" io.hass.arch="amd64|aarch64"
CMD ["/paker-remote", "-config", "/data/paker-remote.json", "-status", "/tmp/paker-remote.status"]
