// FORK(identity): the product identity, Shaseo's since the fork took its own name (constants keep
// their SHASEO_ names, an internal detail). Every name, id, path, and URL a user, an operating
// system, an app store, or npm can see. Paseo source keeps its own identifiers;
// the places where Paseo would show its identity read these values instead and
// carry a `SHASEO(identity)` marker. See docs/shaseo-identity.md for the boundary.

export const SHASEO_PRODUCT_NAME = "Shaseo";
export const SHASEO_CLI_COMMAND = "shaseo";
export const SHASEO_DAEMON_PID_FILENAME = "shaseo.pid";
export const SHASEO_WORKTREE_METADATA_DIRECTORY = "shaseo";

export const SHASEO_HOME_DIRECTORY_NAME = ".shaseo";
export const SHASEO_DEFAULT_HOME = `~/${SHASEO_HOME_DIRECTORY_NAME}`;

export const SHASEO_DEFAULT_DAEMON_PORT = 6868;
export const SHASEO_DEFAULT_LISTEN = `127.0.0.1:${SHASEO_DEFAULT_DAEMON_PORT}`;

export const SHASEO_PROJECT_CONFIG_FILE = "shaseo.json";
export const SHASEO_URL_SCHEME = "shaseo";

export const SHASEO_WEBSITE_URL = "https://github.com/ShaNouhAr/shaseo";
// User documentation (public-docs/) as rendered by GitHub: `${SHASEO_DOCS_URL}/cli.md`.
export const SHASEO_DOCS_URL = `${SHASEO_WEBSITE_URL}/blob/main/public-docs`;

export const SHASEO_REPOSITORY_SLUG = "ShaNouhAr/shaseo";
export const SHASEO_REPOSITORY_URL = `https://github.com/${SHASEO_REPOSITORY_SLUG}`;
export const SHASEO_ISSUES_NEW_URL = `${SHASEO_REPOSITORY_URL}/issues/new`;
export const SHASEO_RELEASES_URL = `${SHASEO_REPOSITORY_URL}/releases`;
export const SHASEO_RELEASES_LATEST_URL = `${SHASEO_RELEASES_URL}/latest`;
export const SHASEO_RELEASE_DOWNLOAD_BASE_URL = `${SHASEO_RELEASES_URL}/download`;
export const SHASEO_CHANGELOG_RAW_URL = `https://raw.githubusercontent.com/${SHASEO_REPOSITORY_SLUG}/main/CHANGELOG.md`;

// Packages are packed under this scope for the image; nothing is published to npm.
export const SHASEO_NPM_SCOPE = "@shaseo";
export const SHASEO_CLI_PACKAGE = `${SHASEO_NPM_SCOPE}/cli`;

export const SHASEO_DESKTOP_APP_ID = "fr.shanouhar.shaseo.desktop";
export const SHASEO_MOBILE_PACKAGE_ID = "fr.shanouhar.shaseo";
export const SHASEO_MOBILE_DEBUG_PACKAGE_ID = `${SHASEO_MOBILE_PACKAGE_ID}.debug`;

// The static Shaseo web app, published on GitHub Pages; pairing links and CORS defaults point here.
// It holds no data and relays nothing: each user runs their own relay (fork/relay/).
export const SHASEO_APP_BASE_URL = "https://shanouhar.github.io/shaseo";
// Browsers send the origin only (no path): CORS defaults allow this, not the full URL.
export const SHASEO_APP_ORIGIN = new URL(SHASEO_APP_BASE_URL).origin;

// The daemon's agent-facing MCP server; agents see tools as mcp__shaseo__<tool>.
export const SHASEO_MCP_SERVER_NAME = "shaseo";

// The Paseo release Shaseo is built on. Paseo-facing compatibility checks (plugin
// requirements) compare against this, not Shaseo's own version. Keep it equal to
// scripts/shaseo/paseo-base.json; `npm run shaseo:seams:check` enforces that.
export const SHASEO_PASEO_BASE_VERSION = "0.21.1";
