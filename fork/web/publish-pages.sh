#!/usr/bin/env bash
# FORK(web-pages): builds the static Shaseo web app and publishes it on the repository's GitHub Pages
# (https://<owner>.github.io/<repo>/), the default target of pairing links (SHASEO_APP_BASE_URL). The
# app holds no data and talks only to the daemon, directly or through the relay named in the link.
#
# Usage: fork/web/publish-pages.sh            (from the repository, committed tree; needs gh auth)
# Env:   SHASEO_PAGES_REMOTE  git remote to push gh-pages to (default origin)
#        SHASEO_BUILD_MEMORY  memory limit of the build container (default 3500m)
#        SHASEO_PAGES_DIST    an export already built elsewhere (SHASEO_WEB_BASE_URL=/shaseo
#                             npx expo export --platform web): skip the build, publish it
set -euo pipefail
cd "$(dirname "$0")/../.."

remote="${SHASEO_PAGES_REMOTE:-origin}"
memory="${SHASEO_BUILD_MEMORY:-3500m}"
work="/opt/stacks/.shaseo-build/pages"
base_path="/shaseo"
commit="$(git rev-parse --short=9 HEAD)"

case "$(pwd)" in /opt/stacks/*) ;; *) echo "run from a checkout under /opt/stacks" >&2; exit 1 ;; esac
rm -rf "${work}" && mkdir -p "${work}"
if [ -n "${SHASEO_PAGES_DIST:-}" ]; then
  cp -a "${SHASEO_PAGES_DIST}" "${work}/pages-dist"
else
git archive --format=tar HEAD | tar -x -C "${work}"

docker run --rm --init --memory="${memory}" --memory-swap="${memory}" --cpus=3 \
  -e NODE_OPTIONS=--max-old-space-size=2560 -e npm_config_cache=/npm-cache \
  -e ONNXRUNTIME_NODE_INSTALL=skip -e ELECTRON_SKIP_BINARY_DOWNLOAD=1 -e PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 \
  -e PUPPETEER_SKIP_DOWNLOAD=1 -e SHASEO_WEB_BASE_URL="${base_path}" \
  -e SHASEO_BUILD_COMMIT="${commit}" -e SHASEO_BUILD_COMMITTED_AT="$(git show -s --format=%cI HEAD)" \
  -v "${work}:/src" -v /opt/stacks/.shaseo-build/npm-cache:/npm-cache -w /src \
  shaseo-checks:node24 bash -c '
    set -euo pipefail
    node -e "const fs=require(\"fs\");const p=JSON.parse(fs.readFileSync(\"package.json\"));delete p.scripts.prepare;fs.writeFileSync(\"package.json\",JSON.stringify(p))"
    npm ci --no-audit --no-fund
    npm run build:app-deps
    cd packages/app && npx expo export --platform web --clear --output-dir /src/pages-dist'
fi

dist="${work}/pages-dist"
# public/index.html links the manifest and icon from the root (right for the daemon's own web UI);
# on Pages the app lives under ${base_path}.
sed -i -E "s#href=\"/(manifest\.json|apple-touch-icon\.png)\"#href=\"${base_path}/\1\"#g" "${dist}/index.html"
node -e '
  const fs = require("fs"); const [file, base] = process.argv.slice(1);
  const m = JSON.parse(fs.readFileSync(file, "utf8"));
  const prefix = (p) => (typeof p === "string" && p.startsWith("/") && !p.startsWith(base) ? base + p : p);
  m.start_url = prefix(m.start_url ?? "/"); if (m.scope) m.scope = prefix(m.scope);
  for (const icon of m.icons ?? []) icon.src = prefix(icon.src);
  fs.writeFileSync(file, JSON.stringify(m, null, 2) + "\n");
' "${dist}/manifest.json" "${base_path}"
cp "${dist}/index.html" "${dist}/404.html"   # single-page app: unknown paths load the app
touch "${dist}/.nojekyll"                    # keep _expo/ and other underscore paths

git -C "${dist}" init -q -b gh-pages
git -C "${dist}" add -A
git -C "${dist}" -c user.name="$(git config user.name)" -c user.email="$(git config user.email)" \
  commit -q -m "Shaseo web app (${commit})"
url="$(git remote get-url "${remote}")"
git -C "${dist}" push -q -f "${url}" gh-pages
echo "published ${commit} to gh-pages of ${url}"
