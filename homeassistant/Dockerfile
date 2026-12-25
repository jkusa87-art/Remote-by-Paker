FROM alpine:3.22
ARG BUILD_ARCH=amd64
ARG BUILD_VERSION
ARG BASE=https://github.com/jkusa87-art/Remote-by-Paker/releases/download
# sumy kontrolne wpisuje wydanie (release.yml)
ARG SUM_amd64=615f36a54494657cd42fdd3d07b1c26448c53ef2f429d2103f955c532dc106e0
ARG SUM_aarch64=979f5cbcd6efba0e968cf33b0b2ecda876db670c9eb2e0b508050f2d89625e67
RUN set -e; \
    case "$BUILD_ARCH" in amd64) S=$SUM_amd64;; aarch64) S=$SUM_aarch64;; *) echo "unsupported: $BUILD_ARCH"; exit 1;; esac; \
    wget -q -O /paker-remote "$BASE/v$BUILD_VERSION/Remote-HomeAssistant-$BUILD_ARCH"; \
    echo "$S  /paker-remote" | sha256sum -c -; chmod 755 /paker-remote
LABEL io.hass.type="app" io.hass.version="$BUILD_VERSION" io.hass.arch="amd64|aarch64"
CMD ["/paker-remote", "-config", "/data/paker-remote.json", "-status", "/tmp/paker-remote.status"]
