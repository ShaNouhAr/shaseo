# FORK(sync): playbook for an agent finishing an upstream sync

You are updating this fork (Otto + latest Paseo, see `fork/README.md`). The mechanical part is done by
`node fork/sync-upstream.mjs paseo` (or `otto`). It stops with exit code 2 when real conflicts remain. Your
job is to resolve them so that the result behaves like the new upstream release AND every Otto and fork
modification keeps working.

## 1. Situation

- `git status` shows the merge in progress on branch `sync/paseo-vX.Y.Z` (or `sync/otto-<sha>`).
  `.git/fork-sync.json` records the target. Conflict markers are zdiff3:
  `<<<<<<< HEAD` (the fork) / `||||||| <base>` (common ancestor) / `=======` / `>>>>>>> <upstream ref>`.
  Compare each side with the base to see what each one changed, then write a combined result.
- Already handled automatically, do not redo: frozen paths (website, public-docs, fastlane, .github,
  nix, READMEs, changelogs, release scripts: they stay as on `main`), `package-lock.json` (regenerated at
  the end), `package.json` hunks made only of `"key": value` lines.

## 2. Rules

1. Otto's edits inside Paseo files carry `OTTO(<seam>)` markers; the fork's own edits carry
   `FORK(<seam>)` markers. Keep every marker attached to the code it annotates. When upstream moved or
   rewrote code, re-apply the marked change in the new shape, marker included.
2. Identity: what a user sees says "Otto" (labels, i18n values, CLI text, agent-facing product name, the
   `otto` command, `~/.otto`, port 6868, MCP server `otto`); internal identifiers (types, files, i18n keys,
   `@getpaseo/*` packages, wire tokens) stay Paseo. Values come from
   `packages/protocol/src/otto/identity.ts`. Read `docs/otto-identity.md` once.
3. Otto code lives in Otto-owned files (`src/otto/`, `packages/otto-*`), fork code in fork-owned files
   (`fork/`, `src/server/fork/`, `plugins/antigravity-usage-source/`). Paseo files only get small marked
   hooks. Prefer Paseo's new implementation for everything that is not a marked seam.
4. Paseo's relay protocol/transport stays identical to Paseo.
5. Do not drop Otto or fork features, and do not drop upstream changes, unless they directly contradict a
   seam; say so in your summary.
6. Data safety: the fork runs on an existing `~/.otto` (config.json with agentProfiles, agentTeams, MCP
   tool groups, appendSystemPrompt, custom providers). Config readers/writers must not drop Otto-only
   fields (seams `storage`, `config-migration`).

Useful read-only commands:
- fork side of a file: `git diff <base> HEAD -- <file>`; upstream side: `git diff <base> MERGE_HEAD -- <file>`
  (`<base>` = `git merge-base HEAD MERGE_HEAD`)
- why upstream changed it: `git log --oneline <base>..MERGE_HEAD -- <file>` then `git show <sha>`
- where upstream moved something: `git log --oneline --diff-filter=D <base>..MERGE_HEAD -- <path>`,
  `git log -S '<identifier>' <base>..MERGE_HEAD`
- file modified here but deleted upstream (`UD`): port the marked change to the new home, then `git rm` it.

## 3. Finish

1. `git add` each resolved file. `git diff --name-only --diff-filter=U` must be empty and no file may still
   contain `<<<<<<<`, `|||||||` or `>>>>>>>` lines.
2. Run `node fork/sync-upstream.mjs continue`. It records the new Paseo base, syncs workspace versions,
   refreshes the lockfile, runs `npm ci`, the seam checks, the server and app typechecks and the
   built-in plugin tests, commits the merge, fast-forwards `main` and builds the `otto-fork` image.
3. If a check fails: fix the code (typically an Otto/fork hook calling a Paseo API that changed), `git add`,
   and run `continue` again. Never weaken or delete a test to get green; if a test encodes behaviour that
   upstream deliberately changed, update it and say why.
4. Report in French to the user: upstream version merged, conflicts and how they were resolved, anything
   Otto- or fork-side that could not be preserved, checks run, image tag built. Deployment of the new image
   is the user's call (Dockge "Mettre à jour" on the `otto` stack) unless told otherwise.
