#!/usr/bin/env bash
# FORK(desktop-build): builds the Shaseo Linux desktop packages (AppImage, deb and rpm, x64) on a
# Linux machine or WSL distro. Same steps as build-windows.ps1. Needs on the PATH: git, Node 24, the
# .NET 8 SDK, Python 3.11+ with venv and its shared library (Debian: python3-venv, libpython3.11;
# PyInstaller freezes the Zoom Recorder helper against it), xz-utils for the deb and rpmbuild
# (Debian: rpm) for the rpm. electron-builder downloads Electron and its packaging tools.
#
#   bash build-linux.sh [--root DIR] [--ref main] [--from source|deps|app|web|server|main|zoom|installer]
#
# --from resumes a failed build at that step on the existing checkout (no fetch, no clean).
#
# Output in <root>/out: Shaseo-x86_64.AppImage, Shaseo-<version>-amd64.deb,
# Shaseo-<version>-x86_64.rpm and latest-linux.yml (the update manifest electron-updater reads from
# the GitHub release).
set -euo pipefail

root="$HOME/shaseo-build"
ref="main"
repo="https://github.com/ShaNouhAr/shaseo.git"
from="source"
while [ $# -gt 0 ]; do
  case "$1" in
    --root) root="$2"; shift 2 ;;
    --ref) ref="$2"; shift 2 ;;
    --repo) repo="$2"; shift 2 ;;
    --from) from="$2"; shift 2 ;;
    *) echo "unknown argument: $1" >&2; exit 2 ;;
  esac
done
steps=(source deps app web server main zoom installer)
index() { local i; for i in "${!steps[@]}"; do [ "${steps[$i]}" = "$1" ] && echo "$i" && return; done; echo "unknown step: $1" >&2; exit 2; }
start=$(index "$from")
wanted() { [ "$(index "$1")" -ge "$start" ]; }
step() { echo "[shaseo-linux] $*"; }

src="$root/src"
out="$root/out"
mkdir -p "$root"

node -v | grep -q '^v24\.' || { echo "Node 24 is required (found $(node -v))" >&2; exit 1; }
dotnet --list-sdks | grep -q '^8\.' || { echo ".NET 8 SDK is required" >&2; exit 1; }
step "node $(node -v), npm $(npm -v), dotnet $(dotnet --version), $(python3 --version)"

# 1. Source: a shallow checkout of the requested ref, reset to a clean tree.
if ! wanted source; then
  : # Resuming: keep the checkout and what earlier steps built.
elif [ ! -d "$src/.git" ]; then
  git clone --depth 1 --branch "$ref" "$repo" "$src"
else
  git -C "$src" fetch --depth 1 origin "$ref"
  git -C "$src" reset --hard FETCH_HEAD
  git -C "$src" clean -ffdx -e node_modules
fi
commit=$(git -C "$src" rev-parse --short=9 HEAD)
step "source $ref at $commit"

# 2. Dependencies and build, as in the workflow.
cd "$src"
export PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 PUPPETEER_SKIP_DOWNLOAD=1 EP_GH_IGNORE_TIME=true
if wanted deps; then step "npm ci"; npm ci --no-audit --no-fund; fi
if wanted app; then step "app dependencies"; npm run build:app-deps:clean; fi
if wanted web; then
  step "web bundle for Electron"
  # --clear: Metro's cache would keep the app config of an earlier export (FORK(app-updates)).
  (cd packages/app && PASEO_WEB_PLATFORM=electron npx expo export --platform web --clear)
fi
if wanted server; then step "server, CLI and .NET probe"; npm run build:server:clean; fi
if wanted main; then step "desktop main process"; npm run build:main --workspace=@getpaseo/desktop; fi
if wanted zoom; then
  # Shaseo's after-pack hook refuses an x64 Linux package without this native helper.
  step "Zoom Recorder helper"
  venv="$root/zr-venv"
  [ -x "$venv/bin/python" ] || python3 -m venv "$venv"
  "$venv/bin/python" -m pip install --disable-pip-version-check -q \
    -r packages/desktop/resources/zoom-recorder/requirements-build.txt
  PATH="$venv/bin:$PATH" npm run build:zoom-recorder --workspace=@getpaseo/desktop
fi
step "packages"
# Targets on the command line: the config alone would add tar.gz and Shaseo's arm64 build.
(cd packages/desktop && npx electron-builder --config electron-builder.yml --linux AppImage:x64 deb:x64 rpm:x64 --publish never)

# 3. Collect the release files.
rm -rf "$out"
mkdir -p "$out"
find packages/desktop/release -maxdepth 1 -type f \
  \( -name 'Shaseo-*.AppImage' -o -name 'Shaseo-*.deb' -o -name 'Shaseo-*.rpm' -o -name 'latest-linux.yml' \) -exec cp {} "$out" \;
(cd "$out" && for f in *; do printf '%s  %s  %s\n' "$(sha256sum "$f" | cut -d' ' -f1)" "$(stat -c %s "$f")" "$f"; done)
step "done ($commit)"
