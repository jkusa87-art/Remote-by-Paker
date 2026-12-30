FROM alpine:3.22
ARG BUILD_ARCH=amd64
ARG BUILD_VERSION
ARG BASE=https://github.com/jkusa87-art/Remote-by-Paker/releases/download
# sumy kontrolne wpisuje wydanie (release.yml)
ARG SUM_amd64=90eda22b7962ed2f0a0d6e156260bfc7bfb23afa31431feaf9881d9aa9f1a952
ARG SUM_aarch64=20768da91bd552b68528e763eccb6a65473d9e86f515b5571c215e5d3b22926d
RUN set -e; \
    case "$BUILD_ARCH" in amd64) S=$SUM_amd64;; aarch64) S=$SUM_aarch64;; *) echo "unsupported: $BUILD_ARCH"; exit 1;; esac; \
    wget -q -O /paker-remote "$BASE/v$BUILD_VERSION/Remote-HomeAssistant-$BUILD_ARCH"; \
    echo "$S  /paker-remote" | sha256sum -c -; chmod 755 /paker-remote
LABEL io.hass.type="app" io.hass.version="$BUILD_VERSION" io.hass.arch="amd64|aarch64"
CMD ["/paker-remote", "-config", "/data/paker-remote.json", "-status", "/tmp/paker-remote.status"]
