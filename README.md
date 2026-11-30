<!-- FORK(identity): Shaseo's README. -->
<p align="center">
  <img src="fork/branding/shaseo-logo.png" width="96" height="96" alt="Shaseo logo">
</p>

<h1 align="center">Shaseo</h1>

<p align="center">
  Run and steer your AI coding agents (Claude Code, Codex, OpenCode, Gemini/Antigravity…) on your own
  machines, from a web browser, the desktop app or your phone.
</p>

<p align="center">
  <a href="https://github.com/ShaNouhAr/shaseo/releases/latest">Download</a> ·
  <a href="public-docs/index.md">Documentation</a> ·
  <a href="fork/README.md">How the fork is maintained</a>
</p>

---

Shaseo is a self-hosted agent workspace. A daemon runs on a machine you control (a server, a VM, your
PC); it starts the agent CLIs there, keeps their chats, terminals, worktrees and schedules, and serves the
web interface. The desktop and Android apps, or any browser, connect to it directly on your network or
through a relay you run yourself.

- **Your machines, your data.** Code, chats and credentials stay on the daemon's machine. There is no
  Shaseo cloud: no shared relay, no hosted sign-in service, no telemetry.
- **Your own relay.** For access from outside your network, deploy the small relay in
  [`fork/relay/`](fork/relay/README.md) on a host and a domain of yours. Traffic through it is end-to-end
  encrypted between your devices and your daemon.
- **Agents side by side.** Several providers and models, agent profiles and teams, project knowledge,
  schedules, workflows, a kanban, an editor and a browser the agents can drive.
- **Kept current.** Shaseo follows every stable release of [Paseo](https://github.com/getpaseo/paseo),
  the open-source project it is built on, without losing its own features: see
  [`fork/README.md`](fork/README.md).

## Install

| What                  | How                                                                                                       |
| --------------------- | --------------------------------------------------------------------------------------------------------- |
| Server (Docker)       | `fork/build-image.sh`, then the example stack in [`fork/stack/`](fork/stack/compose.yaml)                 |
| Windows app           | `Shaseo-Setup-<version>-x64.exe` from the [releases](https://github.com/ShaNouhAr/shaseo/releases/latest) |
| Android app           | `Shaseo-<version>-arm64-v8a.apk` from the [releases](https://github.com/ShaNouhAr/shaseo/releases/latest) |
| Web                   | the daemon's own address, or [shanouhar.github.io/shaseo](https://shanouhar.github.io/shaseo)             |
| Relay (remote access) | [`fork/relay/`](fork/relay/README.md)                                                                     |

The command-line tool is `shaseo` (`shaseo --help`); the daemon keeps its data in `~/.shaseo`.

## License

GNU Affero General Public License v3.0 ([`LICENSE`](LICENSE)); upstream notices in [`NOTICE`](NOTICE)
and [`LICENSE-Paseo`](LICENSE-Paseo).

---

<p align="center"><sub>Shaseo est maintenu par ShaNouhAr. Documentation du fork (mise à jour, image, déploiement) en français dans <a href="fork/README.md"><code>fork/README.md</code></a>.</sub></p>
