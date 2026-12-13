# Shaseo data and relay continuity

Shaseo keeps its existing app IDs, desktop renderer origin (`shaseo://app`), home folder
(`~/.shaseo`), and daemon identity when moving to the Paseo base.

## Daemon stores

Before loading an existing home, Shaseo takes a private, one-time copy of the stores
Paseo reads or rewrites in `shaseo-0.9-backup/`. The initialization marker is written
only after that snapshot completes. Models and unrelated files are not copied.

Paseo rejects configuration keys it does not recognize. Shaseo separates these into
`shaseo-config.json`, keeps the original as `config.json.shaseo-0.9.bak`, and leaves
Paseo's settings in `config.json`. Invalid Paseo settings still fail validation.
Shaseo-only speech model selections are preserved with their model-specific settings
so the base runtime can start with its supported defaults.

Project, workspace, and agent writes preserve fields that their Paseo schema strips
from the previous disk record. Nested objects and array entries with stable `id`
values retain these fields too. They stay outside Paseo's runtime records and wire
projections. Paseo still owns edits and removal of its recognized fields, and
deleting a record does not resurrect it.

Historical `agent-timelines` files remain unchanged at startup and while new
messages are recorded. Paseo's live timeline owner does not write new records to
that directory. Keeping these files preserves recovery and rollback evidence;
it does not turn them into a restored-history reader.

The daemon's `ShaseoProjectMetadata` adapter reads preserved project fields and
updates only Kanban and Knowledge fields under the same queue as project
rename/archive/removal. It checks the opened record revision inside that queue,
refuses inactive or corrupt records, and preserves unrelated values. The adapter
is internal: raw records and storage paths are not a plugin or client RPC.
External editors do not share the daemon's queue, so this is not a cross-process
transaction lock.

Old workspace ownership and hidden-state fields map to Paseo's current ownership
and background fields. Existing worktrees keep their `.git/shaseo/worktree.json`
metadata, and the daemon, CLI, and desktop continue sharing `shaseo.pid`.

## App storage

Metro resolves AsyncStorage through `packages/app/src/shaseo/async-storage.ts`. The
wrapper maps `@paseo:` and `@paseo/` keys to `@shaseo:` and `@shaseo/` keys, and `paseo-*`
keys to `shaseo-*`. Apps that stored their state before the 2026-12-13 rename kept it under the
intermediate base's prefixes; `legacy-storage-keys.ts` moves each key the first time it is
used, with the built-in plugin ids inside its value, so paired hosts, preferences and unsent
drafts survive the update. The replica cache database starts empty under its new name.

The daemon's own data was moved once by the deployment that shipped the rename (data
directories, agent labels and session handles, local-model session files, timeline tool names).
A desktop app's local daemon starts with fresh Brain and local-model directories instead.

## Relay

Paseo's relay transport, handshake, and wire identifiers are unchanged. Product
branding is separate from that protocol. Hub uses a separate, opt-in relationship;
a working relay does not establish Hub compatibility or enroll a daemon with Hub.

The opt-in server test `src/server/shaseo/hosted-relay.real.e2e.test.ts` pairs an isolated
daemon through the hosted relay, exchanges encrypted RPCs while reporting Shaseo
version `0.10.0`, and opens a second connection. Run it from `packages/server` with
`RUN_LIVE_RELAY_E2E=1 npx vitest run src/server/shaseo/hosted-relay.real.e2e.test.ts --bail=1`.

## Saved schedules

Shaseo Schedule metadata and run history survive supported rewrites. Current reviewed
AI/Graph Workflow and Artifact targets use the same scheduler as native agent targets;
see [Schedule ownership and extension contracts](shaseo-schedules.md).

New-agent Schedules can use a saved Scheduler Profile. Older Schedules that stored
a personality name can resolve it when the name identifies one eligible Profile.
**Team’s Scheduler** uses the active Team when the Schedule fires.

Two older formats need review before execution. A Workflow target needs a reference
to its saved Workflow. A new-agent target with a legacy provider policy such as
`approvalPolicy` or `sandboxMode` needs a supported configuration. Shaseo preserves
the original record and reports which setting needs attention.

Ordinary Paseo schedules keep their normal behavior. Explicit deletion removes the
selected executable record and retains its recovery copy in the owning store.
