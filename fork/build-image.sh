#!/usr/bin/env bash
# FORK(build): builds the Shaseo daemon image (server + bundled web UI, no agent CLIs)
# without risking machinist's memory: machinist has no swap, so every heavy step runs in
# a container with a hard memory limit instead of an unbounded `docker build`.
#
#   1. source        `git archive HEAD` into a clean build tree (no local node_modules)
#   2. .NET payload  the editor's C# probe, published in a dotnet SDK container (≤ 3 GB)
#   3. packages      npm ci + `publish-release-packages.mjs --pack-only`     (≤ $SHASEO_BUILD_MEMORY)
#   4. image         fork/docker/runtime.Dockerfile installs those packages  (light)
#
# Tags: shaseo:<version>, shaseo:<version>-<commit>, shaseo:latest.
# A stack (fork/stack/) builds FROM shaseo:<tag> and adds the agent CLIs.
#
# Usage: fork/build-image.sh            (from the repository; commit first)
# Env:   SHASEO_BUILD_DIR    work directory, must be under /opt/stacks (same path on the host)
#        SHASEO_BUILD_MEMORY memory limit of the packing container (default 6500m)
#        SHASEO_IMAGE        image name (default shaseo)
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "[shaseo-build] working tree not clean: commit first so the image matches a commit" >&2
  exit 1
fi

version="$(node -p "require('./package.json').version")"
commit="$(git rev-parse HEAD)"
rev="$(git rev-parse --short=9 HEAD)"
image="${SHASEO_IMAGE:-shaseo}"
work="${SHASEO_BUILD_DIR:-/opt/stacks/.shaseo-build}"
memory="${SHASEO_BUILD_MEMORY:-6500m}"
node_image="node:24-bookworm-slim"
dotnet_image="mcr.microsoft.com/dotnet/sdk:8.0-bookworm-slim"

case "$work" in
  /opt/stacks/*) ;;
  *) echo "[shaseo-build] SHASEO_BUILD_DIR must be under /opt/stacks (bind-mounted at the same path)" >&2; exit 1 ;;
esac

log() { echo "[shaseo-build] $*"; }

log "version ${version} (${rev}), work dir ${work}, packing memory ${memory}"
rm -rf "${work}/src" "${work}/packs" "${work}/context"
mkdir -p "${work}/src" "${work}/packs" "${work}/context" "${work}/npm-cache" "${work}/dotnet-probe"

log "1/4 source tree"
git archive --format=tar HEAD | tar -x -C "${work}/src"

probe_key="$(git rev-parse HEAD:packages/dotnet-probe)"
if [ "$(cat "${work}/dotnet-probe/.key" 2>/dev/null || true)" != "${probe_key}" ]; then
  log "2/4 .NET probe payload"
  rm -rf "${work}/dotnet-probe" && mkdir -p "${work}/dotnet-probe/out"
  docker run --rm --memory=3g --memory-swap=3g --cpus=2 \
    -e DOTNET_CLI_TELEMETRY_OPTOUT=1 -e MSBUILDDISABLENODEREUSE=1 -e DOTNET_PROCESSOR_COUNT=2 \
    -v "${work}/src/packages/dotnet-probe:/src:ro" -v "${work}/dotnet-probe/out:/payload" \
    "${dotnet_image}" bash -c '
      set -euo pipefail
      cp -r /src /work && cd /work
      dotnet restore ShaseoDotnetProbe.csproj --locked-mode --disable-parallel --nologo
      dotnet publish ShaseoDotnetProbe.csproj -c Release -o /payload --no-restore --nologo -m:1 -p:UseSharedCompilation=false'
  echo "${probe_key}" > "${work}/dotnet-probe/.key"
else
  log "2/4 .NET probe payload unchanged, reused"
fi

log "3/4 npm ci + pack (memory limit ${memory})"
docker run --rm --memory="${memory}" --memory-swap="${memory}" --cpus=3 \
  -e ONNXRUNTIME_NODE_INSTALL=skip -e ELECTRON_SKIP_BINARY_DOWNLOAD=1 \
  -e PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 -e PUPPETEER_SKIP_DOWNLOAD=1 \
  -e SHASEO_DOTNET_PROBE_PAYLOAD=/payload -e SHASEO_VERSION="${version}" \
  -e NODE_OPTIONS=--max-old-space-size=4608 -e npm_config_cache=/npm-cache \
  -v "${work}/src:/src" -v "${work}/packs:/out" -v "${work}/npm-cache:/npm-cache" \
  -v "${work}/dotnet-probe/out:/payload:ro" -w /src \
  "${node_image}" bash -c '
    set -euo pipefail
    test "$(node -p "require(\"./package.json\").version")" = "${SHASEO_VERSION}"
    node -e "const fs=require(\"node:fs\"); const p=JSON.parse(fs.readFileSync(\"package.json\",\"utf8\")); delete p.scripts.prepare; fs.writeFileSync(\"package.json\", JSON.stringify(p)+\"\n\");"
    npm ci --no-audit --no-fund
    node scripts/publish-release-packages.mjs --pack-only --out /out
    chown -R "$(stat -c %u:%g /src)" /out'

log "4/4 image ${image}:${version}-${rev}"
cp -r "${work}/packs" "${work}/context/packs"
# FORK(shaseo-connectors): only the committed manifests enter the CLI layer.
mkdir -p "${work}/context/bitwarden"
cp "${work}/src/fork/shaseo/bitwarden/"package*.json "${work}/context/bitwarden/"
cp docker/base/rootfs/usr/local/bin/paseo-docker-entrypoint "${work}/context/entrypoint"
docker build \
  -f fork/docker/runtime.Dockerfile \
  --label org.opencontainers.image.title="Shaseo" \
  --label org.opencontainers.image.version="${version}" \
  --label org.opencontainers.image.revision="${commit}" \
  --label org.opencontainers.image.created="$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  -t "${image}:${version}" -t "${image}:${version}-${rev}" -t "${image}:latest" \
  "${work}/context"

rm -rf "${work}/src" "${work}/context"
log "done: ${image}:latest = ${version}-${rev}"
