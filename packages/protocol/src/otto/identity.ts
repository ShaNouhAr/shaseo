// FORK(identity): the product identity, Shaseo's since the fork took its own name (constants keep
// their OTTO_ names, an internal detail). Every name, id, path, and URL a user, an operating
// system, an app store, or npm can see. Paseo source keeps its own identifiers;
// the places where Paseo would show its identity read these values instead and
// carry an `OTTO(identity)` marker. See docs/otto-identity.md for the boundary.

export const OTTO_PRODUCT_NAME = "Shaseo";
export const OTTO_CLI_COMMAND = "shaseo";
export const OTTO_DAEMON_PID_FILENAME = "shaseo.pid";
export const OTTO_WORKTREE_METADATA_DIRECTORY = "shaseo";

export const OTTO_HOME_DIRECTORY_NAME = ".shaseo";
export const OTTO_DEFAULT_HOME = `~/${OTTO_HOME_DIRECTORY_NAME}`;

export const OTTO_DEFAULT_DAEMON_PORT = 6868;
export const OTTO_DEFAULT_LISTEN = `127.0.0.1:${OTTO_DEFAULT_DAEMON_PORT}`;

export const OTTO_PROJECT_CONFIG_FILE = "shaseo.json";
export const OTTO_URL_SCHEME = "shaseo";

export const OTTO_WEBSITE_URL = "https://github.com/ShaNouhAr/shaseo";
// User documentation (public-docs/) as rendered by GitHub: `${OTTO_DOCS_URL}/cli.md`.
export const OTTO_DOCS_URL = `${OTTO_WEBSITE_URL}/blob/main/public-docs`;

export const OTTO_REPOSITORY_SLUG = "ShaNouhAr/shaseo";
export const OTTO_REPOSITORY_URL = `https://github.com/${OTTO_REPOSITORY_SLUG}`;
export const OTTO_ISSUES_NEW_URL = `${OTTO_REPOSITORY_URL}/issues/new`;
export const OTTO_RELEASES_URL = `${OTTO_REPOSITORY_URL}/releases`;
export const OTTO_RELEASES_LATEST_URL = `${OTTO_RELEASES_URL}/latest`;
export const OTTO_RELEASE_DOWNLOAD_BASE_URL = `${OTTO_RELEASES_URL}/download`;
export const OTTO_CHANGELOG_RAW_URL = `https://raw.githubusercontent.com/${OTTO_REPOSITORY_SLUG}/main/CHANGELOG.md`;

// Packages are packed under this scope for the image; nothing is published to npm.
export const OTTO_NPM_SCOPE = "@shaseo";
export const OTTO_CLI_PACKAGE = `${OTTO_NPM_SCOPE}/cli`;

export const OTTO_DESKTOP_APP_ID = "fr.shanouhar.shaseo.desktop";
export const OTTO_MOBILE_PACKAGE_ID = "fr.shanouhar.shaseo";
export const OTTO_MOBILE_DEBUG_PACKAGE_ID = `${OTTO_MOBILE_PACKAGE_ID}.debug`;

// The static Shaseo web app, published on GitHub Pages; pairing links and CORS defaults point here.
// It holds no data and relays nothing: each user runs their own relay (fork/relay/).
export const OTTO_APP_BASE_URL = "https://shanouhar.github.io/shaseo";
// Browsers send the origin only (no path): CORS defaults allow this, not the full URL.
export const OTTO_APP_ORIGIN = new URL(OTTO_APP_BASE_URL).origin;

// The daemon's agent-facing MCP server; agents see tools as mcp__otto__<tool>.
export const OTTO_MCP_SERVER_NAME = "shaseo";

// The Paseo release Otto is built on. Paseo-facing compatibility checks (plugin
// requirements) compare against this, not Otto's own version. Keep it equal to
// scripts/otto/paseo-base.json; `npm run otto:seams:check` enforces that.
export const OTTO_PASEO_BASE_VERSION = "0.18.2";

// Otto 0.9 ran its own relay. Otto 0.10 uses Paseo's relay; saved pairings and
// daemon settings that point here move to Paseo's default relay.
export const OTTO_LEGACY_RELAY_HOST = "relay.otto-code.me";
