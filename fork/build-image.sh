#!/usr/bin/env bash
# FORK(build): builds the fork's daemon image from this checkout with Otto's own
# docker/base/Dockerfile (server + bundled web UI, no agent CLIs).
# Tags: otto-fork:<version>, otto-fork:<version>-<commit>, otto-fork:latest.
# The Otto stack (/opt/stacks/otto/Dockerfile) builds FROM otto-fork:latest and adds the agents.
#
# Usage: fork/build-image.sh [extra docker build args...]
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "[fork-build] working tree not clean: commit first so the image matches a commit" >&2
  exit 1
fi

version="$(node -p "require('./package.json').version")"
rev="$(git rev-parse --short=9 HEAD)"
image="${OTTO_FORK_IMAGE:-otto-fork}"

echo "[fork-build] building ${image}:${version}-${rev}"
docker build \
  -f docker/base/Dockerfile \
  --build-arg OTTO_VERSION="${version}" \
  --label org.opencontainers.image.title="Otto (fork ShaNouhAr)" \
  --label org.opencontainers.image.version="${version}" \
  --label org.opencontainers.image.revision="$(git rev-parse HEAD)" \
  --label org.opencontainers.image.created="$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  -t "${image}:${version}" \
  -t "${image}:${version}-${rev}" \
  -t "${image}:latest" \
  "$@" \
  .

echo "[fork-build] done: ${image}:latest = ${version}-${rev}"
