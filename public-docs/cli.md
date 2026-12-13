---
title: CLI
description: "Shaseo CLI reference: manage projects, workspaces, chats, plugins, scripts, schedules, daemons, and permissions."
nav: CLI
order: 3
category: Getting started
---

<!-- SHASEO(website): retain Shaseo public site and manual content. -->

# CLI reference

The Shaseo CLI lets you manage agents from your terminal. It's the same interface exposed by the daemon's API, so anything you can do in the app you can do from the command line.

> **Agent orchestration:** You can tell coding agents to use the Shaseo CLI to spawn and manage other agents. This enables multi-agent workflows where one agent delegates subtasks to others and waits for results.

## Quick reference

```bash
shaseo run "fix the tests"            # Start an agent
shaseo ls                             # List non-archived agents
shaseo attach <id>                    # Stream agent output
shaseo send <id> "also fix linting"   # Send follow-up task
shaseo logs <id>                      # View agent timeline
shaseo stop <id>                      # Stop an agent
```

## Provider diagnostics

Ask the daemon to inspect the provider environment it actually uses:

```bash
shaseo provider diagnostic claude
shaseo provider diagnostic codex --json
shaseo --host devbox:6868 provider diagnostic opencode
```

The diagnostic includes the configured command, daemon `PATH` and shell, matching binaries, resolved path, version, model count, and provider status. Use the global `--host` option for a remote daemon. This is the same diagnostic shown under **Settings → your host → Providers → provider → Diagnostic**.

## Running agents

Use `shaseo run` to start a new agent with a task:

```bash
shaseo run "implement user authentication"
shaseo run --provider codex "refactor the API layer"
shaseo run --background "run the focused test suite"
shaseo run --new-workspace worktree --worktree-mode branch-off --new-branch feature/x --base origin/main "implement feature X"
shaseo run --workspace <workspace-id> "review the current diff"
shaseo run --output-schema schema.json "extract release notes"
shaseo run --output-schema '{"type":"object","properties":{"summary":{"type":"string"}},"required":["summary"]}' "summarize release notes"
```

When an existing Shaseo agent runs the same command, Shaseo recognizes it through `SHASEO_AGENT_ID`. Without explicit placement, the new agent becomes its subagent in the same workspace. `--workspace` can place that subagent elsewhere without changing its parent.

Use `--output-schema` to return only matching JSON output. You can pass a schema file path or an inline JSON schema object. This mode cannot be used with `--background`.

By default, `shaseo run` waits for completion. Use `--background` to return immediately while the agent keeps running.

## Projects

Register the current directory as a project, then list the projects known to the daemon:

```bash
cd ~/dev/my-app
shaseo project create
shaseo project ls
```

Use the project ID from `shaseo project ls` to rename, reset, or delete a project:

```bash
shaseo project rename <project-id> "My app"
shaseo project rename <project-id> --reset
shaseo project delete <project-id>
```

`--reset` restores the name derived from the project directory. Deleting a project archives its active workspaces and removes the project from Shaseo. It does not delete the project directory.

For a local daemon, `shaseo project create [path]` defaults to the current directory and resolves relative paths on the CLI machine. When you use the global `--host` option or `SHASEO_HOST`, provide a path that the target daemon can access:

```bash
shaseo --host devbox:6868 project create /srv/repos/api
```

The remote daemon interprets that path on its own machine. See [Workspaces](/docs/workspaces) for how projects group working directories and sessions.

## Workspaces

Create a workspace independently when you want to prepare its files before starting an agent:

```bash
shaseo workspace create --isolation local --path ~/dev/my-app --title main

shaseo workspace create \
  --isolation worktree \
  --path ~/dev/my-app \
  --mode branch-off \
  --new-branch feature/auth \
  --worktree-slug feature-auth \
  --base origin/main

shaseo workspace create \
  --isolation worktree \
  --path ~/dev/my-app \
  --mode checkout-branch \
  --branch feature/existing \
  --worktree-slug existing-copy

shaseo workspace create \
  --isolation worktree \
  --path ~/dev/my-app \
  --mode checkout-pr \
  --pr-number 2186
```

Then list, use, rename, or archive it:

```bash
shaseo workspace ls
shaseo run --workspace <workspace-id> "implement authentication"
shaseo workspace rename <workspace-id> "Auth rework"
shaseo workspace rename <workspace-id> --reset   # back to the branch or directory name
shaseo workspace archive <workspace-id>
```

Add `--forge <name>` to PR checkout when Shaseo cannot infer the forge from the source checkout. See [Git worktrees](/docs/worktrees) for setup hooks and services.

## Terminals

Use the workspace ID when multiple workspaces share a directory:

```bash
shaseo terminal create --workspace <workspace-id> --name Development
shaseo terminal ls --workspace <workspace-id> --json
shaseo terminal send-keys <terminal-id> -l "echo ready"
shaseo terminal send-keys <terminal-id> Enter
shaseo terminal capture <terminal-id>
shaseo terminal kill <terminal-id>
```

Creation defaults to the workspace directory. Add `--cwd <absolute-path>` to change the process directory while keeping that workspace as the owner. Unknown and archived workspace IDs fail.

Without `--workspace`, creation opens the project at `--cwd` or the current directory and reuses its oldest active workspace. Listing without `--workspace` filters by `--cwd` or the current directory and can include multiple workspaces. `ls --all` lists every terminal on the host and cannot be combined with directory or workspace filters.

Create and list results include `id`, `name`, `cwd`, and `workspaceId`. Use `--json` for structured output and the global `--host` option to target another daemon. These commands require a host that supports the [workspace terminal API](/docs/sdk/reference#clientterminals); older hosts return an update message.

## Workspace scripts

List, start, and stop the scripts configured in a workspace's `shaseo.json`:

```bash
shaseo script ls
shaseo script start web
shaseo script stop web
```

By default, Shaseo selects the workspace whose directory is the current directory. Pass `--cwd <path>` to select a different directory, or `--workspace <workspace-id>` when a directory has multiple workspaces. Use the global `--host` option to target another daemon. These commands also accept standard output options such as `--json`.

The output includes each script's lifecycle and supervised terminal ID. Services also include their assigned port, proxy URL, and health. See [Git worktrees](/docs/worktrees#scripts-and-services) for `shaseo.json` configuration.

## Plugins

> **Trust every plugin you add.** `shaseo plugin add` and `shaseo plugin install` mean “I trust this codebase.” Plugin server code and Git preparation commands run unsandboxed with the daemon user's access on the daemon host; client contributions run inside Shaseo. Dependencies and future updates are part of that decision. With the global `--host` option, commands run on the remote daemon host.

Create and manage trusted plugins on a daemon:

```bash
shaseo plugin init /absolute/path/to/plugin
shaseo plugin install /absolute/path/to/plugin
shaseo plugin add owner/repository
shaseo plugin add https://gitlab.com/group/repository.git --ref main
shaseo plugin add owner/monorepo:plugins/review
shaseo plugin ls [id]
shaseo plugin update my-plugin
shaseo plugin update --all
shaseo plugin reload my-plugin
shaseo plugin logs my-plugin
shaseo plugin disable my-plugin
shaseo plugin enable my-plugin
shaseo plugin remove my-plugin
```

GitHub shorthand checks an existing host directory first. Append `:<directory>` for a plugin in a
monorepo. `shaseo plugin ls [id]` does not contact the remote. `shaseo plugin logs <id>` returns the
plugin's recent daemon-side stdout and stderr. Add `--json` for structured entries, or run
`shaseo --host <target> plugin logs <id>` for another daemon. See the
[Plugin reference](/docs/plugins/v0.8/reference) for installation, trust, lifecycle, and log-retention
behavior.

## Listing agents

```bash
shaseo ls                    # Non-archived agents in active workspaces
shaseo ls -a                 # Also include archived agents
shaseo ls -g                 # Non-archived agents across all workspaces
shaseo ls -a -g --json       # All agents, including archived, as JSON
```

## Streaming output

Use `shaseo attach` to stream an agent's output in real-time:

```bash
shaseo attach abc123   # Attach to agent (Ctrl+C to detach)
```

Agent IDs can be shortened, `abc` works if it's unambiguous.

## Sending messages

Send follow-up tasks to a running or idle agent:

Use the recipient's agent ID from `shaseo ls`, or [copy it from the agent's tab](/docs/orchestration-workflows#send-a-prompt-to-another-agent).

```bash
shaseo send <id> "now run the tests"
shaseo send <id> --image screenshot.png "what's wrong here?"
shaseo send <id> --no-wait "queue this task"
```

## Viewing logs

```bash
shaseo logs <id>                  # Full timeline
shaseo logs <id> -f               # Follow (streaming)
shaseo logs <id> --tail 10        # Last 10 entries
shaseo logs <id> --filter tools   # Only tool calls
```

## Waiting for agents

Block until an agent finishes its current task:

```bash
shaseo wait <id>
shaseo wait <id> --timeout 60   # 60 second timeout
```

Useful in scripts or when one agent needs to wait for another.

## Schedules

Run an agent on an interval or a cron. See [Schedules from the CLI](/docs/schedules-cli) for the full reference.

```bash
shaseo schedule create --every 30m --cwd ~/dev/my-app "Continue the refactor and leave a note."
shaseo schedule ls
shaseo schedule pause <id>
```

## Artifacts

Inspect and manage durable artifacts from the terminal. See [Artifacts](/docs/artifacts) for storage, recovery, and update behavior.

```bash
shaseo artifact ls
shaseo artifact ls --project ~/dev/my-app
shaseo artifact create "Release report" --project ~/dev/my-app --provider codex --description "Interactive release readiness report"
shaseo artifact data <id>
shaseo artifact update-data <id> --data '{"visits":42}'
shaseo artifact regenerate <id>
shaseo artifact cancel <id>
shaseo artifact repair <id>
shaseo artifact move <id> --to repository
```

`update-data` replaces only the artifact's declared JSON data contract. It does not regenerate or redesign the HTML. Use `regenerate` only when you explicitly want a new visual output.

## Permissions

Agents may request permission for certain actions. Manage these from the CLI:

```bash
shaseo permit ls                # List pending requests
shaseo permit allow <id>        # Allow all pending for agent
shaseo permit deny <id> --all   # Deny all pending
```

## Agent modes

Change an agent's operational mode (provider-specific):

```bash
shaseo agent mode <id> --list   # Show available modes
shaseo agent mode <id> bypass   # Set bypass mode
shaseo agent mode <id> plan     # Set plan mode
```

## Daemon management

```bash
shaseo daemon start             # Start the daemon
shaseo daemon start --web-ui    # Start and serve the bundled web UI
shaseo daemon status            # Check status
shaseo reload                    # Reload config.json (top-level alias)
shaseo daemon reload             # Reload config.json
shaseo daemon stop              # Stop the daemon
```

Reload validates the whole file, applies runtime-safe changes, and reports `appliedPaths`, `restartRequiredPaths`, and `overrideControlledPaths`. Human output prints `shaseo daemon restart` only when a changed setting needs it. Use `--json` or `--format yaml` for the structured result. Run `shaseo --host <target> reload` to reload a remote daemon's own configuration file. An older host that does not support reload returns an update-host error.

Use `SHASEO_HOME` to run multiple isolated daemon instances.

## Connecting to a remote daemon

The global `--host` option accepts a direct target (`host:port`, a unix socket, or a Windows pipe), an SSH URI, or a pairing offer URL, the same `https://shanouhar.github.io/shaseo/#offer=...` link the mobile app uses for QR pairing. With an offer URL the CLI connects through the Shaseo relay with end-to-end encryption, so you can drive a daemon on another machine without exposing it to the network.

For an existing daemon reachable through SSH, use `shaseo --host ssh://user@host ls`. The remote daemon defaults to port `6868`; the SSH URI supports an explicit `daemonPort` override. SSH does not install or start the remote daemon. See [SSH connectivity](/docs/connectivity#ssh).

Get an offer URL from the daemon you want to control:

```bash
shaseo daemon pair          # asks before enabling relay, then prints the QR and link
shaseo daemon pair --relay  # enables relay without prompting
shaseo daemon pair --json   # structured output; never prompts
```

Relay is off for new installations. In non-interactive or JSON mode, a disabled relay returns a `RELAY_DISABLED` error; pass `--relay` to provide explicit consent. Relay pairing is end-to-end encrypted. See [Security](/docs/security).

Use it from anywhere:

```bash
shaseo --host 'https://shanouhar.github.io/shaseo/#offer=eyJ2IjoyLC...' ls
shaseo --host "$OFFER_URL" run "fix the failing tests"
```

You can also set it once via `SHASEO_HOST` instead of passing `--host` on every command. An explicit flag overrides the environment variable.

## Multi-agent workflows

The CLI is designed to be used by agents themselves. You can instruct an agent to spawn sub-agents for parallel work:

```bash
# Agent A spawns Agent B and waits for it
shaseo run --background "implement the API" --name api-agent
shaseo wait api-agent
shaseo logs api-agent --tail 5
```

Simple implement + verify loop:

```bash
# Requires jq
while true; do
  shaseo run --provider codex "make the tests pass" >/dev/null

  verdict=$(shaseo run --provider claude --output-schema '{"type":"object","properties":{"criteria_met":{"type":"boolean"}},"required":["criteria_met"],"additionalProperties":false}' "ensure tests all pass")
  if echo "$verdict" | jq -e '.criteria_met == true' >/dev/null; then
    echo "criteria met"
    break
  fi
done
```

This pattern enables hierarchical task decomposition, a lead agent can break down work, delegate to specialists, and synthesize results.

## Output formats

Most commands support multiple output formats for scripting:

```bash
shaseo ls --json                # JSON output
shaseo ls --format yaml         # YAML output
shaseo ls -q                    # IDs only (quiet)
```

## Global options

- `--host <target>`, connect to a different daemon (`host:port`, unix socket, `ssh://user@host`, or `https://shanouhar.github.io/shaseo/#offer=...` for relay). See [Connecting to a remote daemon](#connecting-to-a-remote-daemon).
- `--json`, JSON output
- `-q, --quiet`, minimal output
- `--no-color`, disable colors
