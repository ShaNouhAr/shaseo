# Shaseo identity and the Paseo boundary

Shaseo starts from a clean Paseo source tree. Paseo code keeps Paseo names; Shaseo renames
only what a user, an operating system, an app store, or npm can see. This page is the rule and
the list of mechanisms. The decision behind it is the Knowledge page
`shaseo-0-10-rebuilds-on-clean-paseo`.

## The rule

Rename it to Shaseo when someone outside the source tree sees it:

- on-screen labels and other visible strings (i18n **values**, never keys), CLI help and errors,
  window titles, process titles, and text agents read and repeat to users;
- app, bundle, and store ids, the URL scheme, the desktop executable and installer names;
- the `shaseo` command, the `~/.shaseo` home folder, port 6868, the `shaseo.json` project config file;
- published npm package names, Shaseo URLs (website, web app, GitHub releases, issues);
- icons and other brand assets;
- the agent MCP server name (`mcp__shaseo__*` tool names).

Leave it Paseo when only a developer sees it: class, function, variable, and type names, file
and directory names, comments, internal workspace package names (`@getpaseo/*`), Java/Kotlin
package namespaces of native modules, and wire-protocol tokens such as the `paseo.bearer.*`
WebSocket subprotocol.

Paseo's relay (`relay.paseo.sh`) and Hub are used exactly as Paseo ships them. Do not change the
relay client or anything else that would make Shaseo's relay traffic differ from Paseo's.
The relay-facing URL roles, protocol version, framing and encrypted-channel handshake
remain upstream. Shaseo-specific application metadata and compatibility fields sit inside
the encrypted payload. Normal browser Origin and User-Agent headers may identify the
Shaseo app or website; they are not rewritten. The seam check rejects changes to the
relay boundary against the recorded Paseo base.

## Mechanisms

| Concern                  | Mechanism                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Identity values          | `packages/protocol/src/shaseo/identity.ts`, imported as `@getpaseo/protocol/shaseo/identity`. Paseo sites read these constants instead of literals.                                                                                                                                                                                                                                                                                   |
| `SHASEO_*` configuration | `packages/protocol/src/shaseo/environment.ts` maps every `SHASEO_*` variable onto its `PASEO_*` name unless the `PASEO_*` value is already set. Node entry points import `@getpaseo/protocol/shaseo/apply-environment` first: the CLI, the supervisor, the daemon worker, the dev runner, and desktop main (which reapplies it after inheriting the login shell environment). Build-time and CI variables keep their `PASEO_*` names. |
| npm package names        | Source keeps `@getpaseo/*`. The publish pipeline renames packages to `@shaseo/*` when it packs them.                                                                                                                                                                                                                                                                                                                                  |
| CLI command              | `packages/cli/package.json` installs `bin/paseo` as `shaseo`; the desktop app ships its launchers as `bin/shaseo` and `bin/shaseo.cmd`.                                                                                                                                                                                                                                                                                               |
| Desktop scheme           | `shaseo` is both the OS deep-link scheme and the renderer origin (`shaseo://app`). The origin keys stored app state, so it must not change.                                                                                                                                                                                                                                                                                           |

## Plugin compatibility

Plugin requirements compare against `SHASEO_PASEO_BASE_VERSION`, independently of Shaseo's
product version. Scaffolds declare that API minimum and install `@shaseo/plugin`
through the npm alias `@getpaseo/plugin`, preserving the upstream plugin import contract.
Versioned test hosts inject their simulated plugin API version through the daemon's
dependencies; production hosts use the recorded Paseo base.

## Upgrading existing Shaseo app state

The Metro AsyncStorage adapter keeps Shaseo's physical keys, including the colon-form
remembered-workspace key. Electron main and its sandboxed preload both use the
existing `persist:shaseo-browser` profile so cookies and browser sign-ins stay in place.

Before protected settings or workspace state is read, rewritten or removed during
migration, the adapter retains an exact first-observed recovery copy under
`@shaseo:pre-0.10/`. These copies are excluded from normal hydration and key listings.
An explicit storage clear removes them too. Credentials and host-registry keys are
outside this recovery set; pairing continuity has its own migration.

Shaseo-owned persistence adapters project unsupported object fields out before
Paseo's strict local-state validation, then preserve those fields on disk when
supported settings change. Invalid supported values still fail validation. Stable
record IDs retain their metadata; deleting an entry does not restore it from the
previous document. The original recovery copy also retains settings and state for
features awaiting restoration. This boundary does not change wire validation or
make deferred Shaseo features available in the clean baseline.

`packages/app/src/shaseo/validated-persist-storage.ts` owns the preservation wrapper;
the upstream persistence implementation remains intact for unprotected keys.
Protected persistence writes share an ordering queue across store instances. A
replacement store waits for pending saves before hydration, including the read
needed to preserve dormant fields. Explicit removals follow those saves.

## version 0.9 wire compatibility

The transport codec in `packages/protocol/src/shaseo/wire-compatibility.ts` contains
the compatibility boundary for existing Shaseo clients and hosts. Paseo's internal
types and RPC names remain canonical. The daemon adds Shaseo's previous checkout,
workspace-visibility and stash ownership fields at their declared wire locations.
The client consumes those previous fields before full protocol validation and
passes only canonical names downstream, keeping strict local caches compatible.
A malformed canonical value still fails validation.

The daemon accepts the previous worktree RPC names and responds using the
requesting socket's dialect. Other sockets sharing the session retain their own
dialect. Clients recognize a version 0.9 host by its version and existing Brain
capability, without treating a genuine Paseo host as a Shaseo host. Legacy
activity-statistics and suggested-task invalidations are ignored while those UIs
are dormant.
Arbitrary tool results, plugin payloads, user configuration, and the relay and
Hub transport protocols are outside this codec.

## Marking edits to Paseo files

Every edit inside a Paseo file carries a `SHASEO(<seam>)` marker, for example
`// SHASEO(identity)`, `/* SHASEO(identity) */` inside an expression, or `# SHASEO(identity)` in YAML
and shell. Use one marker per edited block. A test, script, or doc changed only to follow an
identity change takes one file-level marker instead. Files that cannot hold a comment (JSON, images) are
listed with a reason in `scripts/shaseo/seams.json`.

The marker doubles as the prominent notice of modification that the Apache License requires for
changed Paseo files.

`node scripts/shaseo/seams.mjs` reports the patch set against the Paseo base recorded in
`scripts/shaseo/paseo-base.json`: files modified, deleted, and added, and markers per seam.
`--check` fails when a modified Paseo file has no marker and no registry entry. Keep the modified
count as small as possible; new Shaseo functionality belongs in Shaseo-owned files, named Shaseo, under
`shaseo/` directories or `packages/shaseo-*`.

## Brand asset maintenance

The SVG masters in `branding/` define Shaseo's face. Run
`node scripts/shaseo/generate-brand-assets.mjs` to generate the app, adaptive Android,
notification, splash, browser status, PWA, desktop ICO/ICNS/Linux and website icons.
Keep Paseo's asset filenames so its existing build pipelines consume Shaseo artwork.
Both website mockup sets share `components/shaseo/brand-mark.tsx`.
CI runs the generator with `--check` to reject stale or replaced artwork without
rewriting files.
