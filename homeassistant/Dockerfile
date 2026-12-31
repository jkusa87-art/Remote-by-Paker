FROM alpine:3.22
ARG BUILD_ARCH=amd64
ARG BUILD_VERSION
ARG BASE=https://github.com/jkusa87-art/Remote-by-Paker/releases/download
# sumy kontrolne wpisuje wydanie (release.yml)
ARG SUM_amd64=d0de3f6104c88c8bec57df800df4d2578ff4100a7dfc312c6a04521613d29051
ARG SUM_aarch64=0e08c5435283191a9579fa9dfec09c510469979af57d0e1531aeb0619b7fc88e
RUN set -e; \
    case "$BUILD_ARCH" in amd64) S=$SUM_amd64;; aarch64) S=$SUM_aarch64;; *) echo "unsupported: $BUILD_ARCH"; exit 1;; esac; \
    wget -q -O /paker-remote "$BASE/v$BUILD_VERSION/Remote-HomeAssistant-$BUILD_ARCH"; \
    echo "$S  /paker-remote" | sha256sum -c -; chmod 755 /paker-remote
LABEL io.hass.type="app" io.hass.version="$BUILD_VERSION" io.hass.arch="amd64|aarch64"
CMD ["/paker-remote", "-config", "/data/paker-remote.json", "-status", "/tmp/paker-remote.status"]
