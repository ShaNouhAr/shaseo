---
title: Community projects
description: Community-built tools and integrations for Shaseo, including self-hosted Docker builds and an alternative relay.
nav: Community
title: Related projects
description: Projects related to Shaseo and built by the community.
nav: Related projects
order: 7
category: Getting started
---

<!-- SHASEO(website): retain Shaseo public site and manual content. -->

# Community projects

Projects built by the Shaseo community. These **aren't official Shaseo projects** and aren't covered by Shaseo's support, but they're useful starting points, especially for self-hosting. Review the code before running anything that touches your machine or your agents.
These projects are related to Shaseo and built by the community.

## Plugin directory

[paseo.cafe](https://paseo.cafe) is a community-run directory of Paseo plugins. Listings are generated
from each plugin's public repository, so it is the fastest way to see what people are building and to
publish your own. It is independent of the Paseo project and nothing on it is reviewed or endorsed by
us, so read a plugin's source before installing it.

## Tools and integrations

| Project                                                                                        | What it does                                                                                                                         |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| [Shaseo for VS Code](https://marketplace.visualstudio.com/items?itemName=hinnes.shaseo-vscode) | Opens the matching Shaseo project or worktree in VS Code and adds agent chat, file mentions, and editor links.                       |
| [VS Code Web plugin](https://github.com/itsjustanks/shaseo-plugin-vscode-web)                  | Opens a live Shaseo worktree in `vscode.dev` through a VS Code tunnel, including workspaces on headless hosts.                       |
| [Shaseo Icon](https://github.com/gpambrozio/shaseo-menubar)                                    | Shows workspace status across Shaseo hosts in the macOS menu bar and opens a workspace with one click.                               |
| [Shaseo Cross-Daemon Comms](https://github.com/xpufx/shaseo-cross-daemon-comms)                | Lets agents communicate with agents on another Shaseo daemon through an MCP server.                                                  |
| [Shaseo Antigravity ACP](https://github.com/tiezbro/shaseo-agy-acp)                            | Connects Google Antigravity CLI to Shaseo through ACP, with Shaseo-specific context, permissions, and concurrency handling.          |
| [Desvio](https://github.com/cleiter/desvio)                                                    | Rebuilds a personal fork from a set of branches, using an agent to resolve new conflicts and Git rerere to replay known resolutions. |

## Hosting and infrastructure

## Self-hosting

- **[blockfeed/shaseo-selfhosted](https://github.com/blockfeed/shaseo-selfhosted)**, a Docker build that runs the Shaseo web UI connected to a self-hosted local daemon. A good reference if you want a containerized setup. For the built-in way to serve the UI from the daemon, see [Self-hosting the web UI](/docs/web-ui).

- **[zenghongtu/shaseo-relay](https://github.com/zenghongtu/shaseo-relay)**, a lightweight self-hosted relay server for Shaseo, written in Go. Run your own relay instead of the hosted one for fully self-hosted remote access. For how the relay fits into Shaseo's connection model, see [Security](/docs/security).

- **[shaseo-vscode](https://marketplace.visualstudio.com/items?itemName=hinnes.shaseo-vscode)**, a VS Code extension.

## Add your project

Built something for Shaseo, a relay, a deployment recipe, an integration, a client? Open a pull request or an issue on [GitHub](https://github.com/ShaNouhAr/shaseo) to get it listed here.
| Project | What it does |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| [Shaseo Self-hosted](https://github.com/blockfeed/shaseo-selfhosted) | Packages the Shaseo web UI and a local daemon as a Docker deployment. |
| [Devbox Fleet](https://github.com/omrihaviv/devbox-fleet) | Provisions and maintains per-developer GCP devboxes with Shaseo, coding agents, and Tailscale access. |
