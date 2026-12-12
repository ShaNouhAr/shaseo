<!-- OTTO(identity): Otto container names, paths, configuration, and registry. -->

# Running Otto in Docker

Otto publishes a container image for running the daemon on a server, VM, NAS,
or homelab box. The image also serves the bundled browser web UI, so one
container gives you both the daemon API and a self-hosted UI.

The image source lives in [`docker/`](../docker/).

## How it works

The official image:

- builds `@getpaseo/server` and `@shaseo/cli` from source-built workspace tarballs
- runs the daemon as the non-root `paseo` user
- listens on `0.0.0.0:6868` inside the container
- enables the bundled daemon web UI with `OTTO_WEB_UI_ENABLED=true`
- stores daemon state and agent credentials under `/home/otto`
- leaves agent CLIs out of the base image

Open the container's HTTP origin, for example `http://localhost:6868`, to load
the web UI. The served app receives a same-origin connection hint and connects
back to that daemon. Static UI files load without daemon auth; API and
WebSocket requests still require `OTTO_PASSWORD` when one is configured.

Host-side CLI commands select the container explicitly, for example `paseo project ls --host 127.0.0.1:6868`. Without an endpoint selector the CLI looks for a local home’s supervisor. Container environment settings are deployment overrides; worker restart preserves them. Your container manager owns full supervisor replacement.

## Quick Start

```bash
docker run -d --name otto \
  -p 6868:6868 \
  -e OTTO_PASSWORD=change-me \
  -v "$PWD/otto-home:/home/otto" \
  -v "$PWD:/workspace" \
  ghcr.io/draek2077/otto:latest
```

Then open:

```text
http://localhost:6868
```

If you set `OTTO_PASSWORD`, enter the same password when adding the direct
daemon connection in the web UI or another Otto client.

## Docker Compose

Use [`docker/docker-compose.example.yml`](../docker/docker-compose.example.yml):

```bash
cp docker/docker-compose.example.yml docker-compose.yml
$EDITOR docker-compose.yml
docker compose up -d
```

Minimal example:

```yaml
services:
  paseo:
    image: ghcr.io/draek2077/otto:latest
    restart: unless-stopped
    ports:
      - "6868:6868"
    environment:
      OTTO_PASSWORD: "change-me"
    volumes:
      - ./otto-home:/home/otto
      - ./workspace:/workspace
```

## Installing Agents

The base image does not preinstall Claude Code, Codex, OpenCode, Copilot, Pi, or
other agent CLIs. That keeps the default image small and avoids coupling Otto
releases to third-party agent release cycles.

Create a child image for the agents you use:

```Dockerfile
FROM ghcr.io/draek2077/otto:latest

USER root
RUN npm install -g @openai/codex @anthropic-ai/claude-code opencode-ai
```

Build it:

```bash
docker build -f Dockerfile -t paseo-with-agents .
```

Then use `image: paseo-with-agents` in Compose.

Leave the child image user as root. The base entrypoint uses root only for
first-run directory setup, then drops the daemon and launched agents to the
non-root `paseo` user.

An example child image is in
[`docker/Dockerfile.agents.example`](../docker/Dockerfile.agents.example).

You can also mount credentials from the host or run agent login once inside the
container:

```bash
docker exec -it --user paseo paseo codex
docker exec -it --user paseo paseo claude
```

Agent credentials and config persist in `/home/otto`, alongside daemon state.
Provider environment variables such as `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`,
`OPENAI_BASE_URL`, or `ANTHROPIC_BASE_URL` can be passed through `docker run -e`
or `compose.environment`; Otto passes them to launched agents.

## Volumes

| Mount        | Purpose                                                                 |
| ------------ | ----------------------------------------------------------------------- |
| `/home/otto` | Otto state under `.paseo` plus agent config such as `.codex`, `.claude` |
| `/workspace` | Code that Otto and launched agents can read and write                   |

The image defaults:

| Variable      | Default            |
| ------------- | ------------------ |
| `HOME`        | `/home/otto`       |
| `OTTO_HOME`   | `/home/otto/.otto` |
| `OTTO_LISTEN` | `0.0.0.0:6868`     |

If you bind-mount host directories on Linux, make sure the container user can
write them. The built-in `paseo` user has uid/gid `1000:1000`. For a different
host uid/gid, either adjust ownership on the mounted directories or run the
container with Docker's `--user` / Compose `user:` option.

## Shaseo connectors

For the fork image, copy `fork/shaseo/bitwarden/` into the temporary build context
as `bitwarden/` alongside `packs/` in `fork/build-image.sh`. Add this installation
step to `fork/docker/runtime.Dockerfile` before dropping privileges.

```dockerfile
COPY bitwarden/package*.json /opt/shaseo/bitwarden/
RUN cd /opt/shaseo/bitwarden && npm ci --ignore-scripts --no-audit --no-fund \
    && npm audit signatures
```

The lockfile pins the official CLI at 2026.11.2. Fail the build on a signature error.
The connector uses the absolute path under that prefix. Leave the manual `bw` wrapper
and its separate data alone. Do not start a TCP service.

Generate exactly 32 random binary bytes once outside the checkout, for example
`(umask 077; set -C; openssl rand 32 > shaseo-vault.key)` in a private directory.
Keep an offline backup separate from daemon data. Merge this example into the existing
service. Preserve its persistent home volume and actual home paths.

```yaml
services:
  shaseo:
    environment:
      HOME: /home/otto
      SHASEO_HOME: /home/otto/.shaseo
      OTTO_HOME: /home/otto/.shaseo
      SHASEO_PUBLIC_URL: https://shaseo.example.org
      SHASEO_VAULT_KEY_FILE: /run/secrets/shaseo_vault
      OTTO_GOOGLE_OAUTH_CLIENT_FILE: /run/secrets/google_client
    secrets:
      - shaseo_vault
      - google_client
secrets:
  shaseo_vault:
    file: ${SHASEO_VAULT_KEY_PATH}
  google_client:
    file: ${GOOGLE_CLIENT_JSON_PATH}
```

Set the two host paths in Compose's environment. To configure Google from the app,
omit the Google file variable and both `google_client` references. The `SHASEO_`
prefix wins over `OTTO_` for connector variables. The vault selects AES-256-GCM
when the key file variable is set. Missing or invalid keys fail closed. Keep
the entire home, including `integrations/vault-v1`, authorization pointers and
`integrations/bitwarden/<id>`, together. Switching backends does not migrate old
grants. Replacing the key without re-encryption makes existing records unreadable.

Preserve Host at the reverse proxy and allow the public hostname in the daemon.
Forward the exact callback path to port 6868 with its query string intact.
Disable access logs for this location in NPM and exclude query strings from
proxy error logs, tracing and analytics. Avoid redirects and caching.
Follow the [phone and PC setup guide](shaseo-connectors.md).

Encryption protects stored grants. Root agents in this container can inspect
the mounted key, CLI child environments, SSH material and local files. Access
to the Docker socket also grants host control. Treat all shell-capable agents
as trusted administrators until privilege separation is deployed. Bitwarden
stays unlocked across restarts until the owner or an agent locks it.

## Reverse Proxies

When serving Otto behind a reverse proxy, forward normal HTTP requests and
WebSocket upgrades to the same daemon port.

Caddy example:

```caddy
paseo.example.com {
  reverse_proxy 127.0.0.1:6868
}
```

Nginx example:

```nginx
server {
    listen 443 ssl;
    server_name paseo.example.com;

    location / {
        proxy_pass http://127.0.0.1:6868;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

If you reach the daemon by DNS name, set `OTTO_HOSTNAMES` so host-header
validation allows that name:

```yaml
environment:
  OTTO_HOSTNAMES: "paseo.example.com,.lan"
```

IPs and `localhost` are allowed by default.

## Security

- Set `OTTO_PASSWORD` for any published port or network-reachable deployment.
- Prefer HTTPS at the reverse proxy for direct browser access.
- Use the [official Otto relay](https://github.com/getpaseo/paseo-relay) for
  untrusted networks or mobile access when you do not want to expose the daemon
  port directly.
- The container is the isolation boundary for agents. Agents can read and write
  whatever you mount into `/workspace` and whatever credentials you place in
  `/home/otto`.
- The bundled web UI static files are public on the daemon origin. The daemon
  API and WebSocket remain protected by password auth when configured.

See [SECURITY.md](../SECURITY.md) for the daemon trust model.

## Building Locally

```bash
docker build -f docker/base/Dockerfile -t paseo:local .
```

To assert the source tree version while building:

```bash
docker build \
  --build-arg OTTO_VERSION=0.1.102 \
  -t paseo:0.1.102 \
  -f docker/base/Dockerfile \
  .
```

The Docker workflow builds the image on `main` as a non-publishing check.
Stable `vX.Y.Z` tag pushes publish `ghcr.io/draek2077/otto:X.Y.Z` and
`ghcr.io/draek2077/otto:latest`. Beta tags publish only the exact prerelease tag, such as
`ghcr.io/draek2077/otto:0.1.102-beta.1`, and do not update `latest`.

To replace a Docker image in place without rebuilding desktop, APK, or EAS
mobile release artifacts, dispatch the Docker workflow manually instead of
pushing a `v*` release tag:

```bash
gh workflow run docker.yml \
  --ref main \
  -f paseo_version=0.1.102-beta.1 \
  -f publish=true
```

Manual Docker publishes require an explicit `paseo_version`. The workflow builds
from the checked-out source tree and publishes only the exact prerelease image
tag for prerelease versions.

The published image is multi-arch for `linux/amd64` and `linux/arm64`.

## Troubleshooting

- **The web UI loads but cannot connect**: if `OTTO_PASSWORD` is set, add a
  direct connection with the same password.
- **403 Host not allowed**: set `OTTO_HOSTNAMES` to the DNS names you use.
- **Provider not available**: install that agent CLI in a child image or mount a
  runtime where the binary is on `PATH`.
- **Permission errors in `/workspace`**: make the mounted directory writable by
  uid/gid `1000:1000`, or run the container as the host uid/gid.
- **Logs**: inspect `docker logs paseo` or
  `/home/otto/.otto/daemon.log` inside the container.
