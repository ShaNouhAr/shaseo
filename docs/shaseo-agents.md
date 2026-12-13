# Working on Shaseo

This repository is Shaseo: Paseo plus Shaseo's identity and Shaseo-owned features. The rest of
`CLAUDE.md` is Paseo's guide and still applies. Where a rule here conflicts with it, this page wins.

Shaseo's mission is to bring frontier-harness tooling (browser-verified previews, artifacts,
subagent visibility, context compaction, permission modes, MCP) to every provider equally, cloud
and local alike. Design capabilities provider-agnostic first; single-provider support is the
proof, not the finish line.

## Paseo stays Paseo

- Read [shaseo-identity.md](shaseo-identity.md) before renaming anything. Rename only what users,
  operating systems, app stores, and npm see. Never rename Paseo identifiers, files, or comments.
- New Shaseo functionality lives in Shaseo-owned files, named Shaseo: `shaseo/` directories inside a
  package, or `packages/shaseo-*`. Use Paseo's plugin SDK only where it fits the feature.
- An unavoidable edit inside a Paseo file is as small as possible and carries a `SHASEO(<seam>)`
  marker. Run `npm run shaseo:seams:check` before committing; it fails on an unmarked edit.
- Shaseo honors product features, not old code. Code from the 0.9 releases is history; bring a
  feature back by rebuilding it against current Paseo, never by porting old patches.
- Do not change Paseo's relay protocol or Hub clients. Shaseo ships no shared relay: each user runs
  their own (`fork/relay/`).
- No pull requests or issues to Paseo.

## Where knowledge goes

| Home                                    | Holds                                                                                                                |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `docs/`                                 | How the software works. Paseo's pages plus `shaseo-*.md` pages for Shaseo.                                           |
| Shaseo Knowledge (`.shaseo/knowledge/`) | Project charters and delivery status, findings, decisions, references. Manage it through the Shaseo Knowledge tools. |
| This page                               | Shaseo's working rules for agents.                                                                                   |

Do not start a work ledger, TODO list, dated report folder, or archive anywhere in the repo. Open
work is a project page; finished history is git.

## Rules

- **Commits use the repository's own git identity** (Shaseo: `ShaNouhAr`, GitHub no-reply address);
  follow the harness or user instructions for trailers.
- **Temporary files go in `.tmp/`** at the repo root, never loose in the tree. Delete them when
  the job is done.
- **Never restart the installed daemon on port 6868 without permission.** It is the user's
  daemon and manages every running agent, including you.
- **Verify before acting.** When the user names a tool, command, or workflow, check its contract
  before using it. Treat reported issues as unverified until measured.
- **Prose readers see follows [shaseo-writing-style.md](shaseo-writing-style.md):** no em-dashes or
  en-dashes, first person singular for Shaseo's voice.
- **All back-compat shims are tagged** with `COMPAT(name)` as Paseo's rules describe; Shaseo-only
  shims use the same tag.
