<!-- SHASEO(identity): Shaseo container names, paths, configuration, and registry. -->

# Shaseo Docker Image

This directory contains the official Shaseo daemon image.

The image runs the daemon headless and serves the bundled web UI from the same
HTTP origin. Start it, then open the daemon URL in a browser.

```bash
docker run -d --name shaseo \
  -p 6868:6868 \
  -e SHASEO_PASSWORD=change-me \
  -v "$PWD/shaseo-home:/home/shaseo" \
  -v "$PWD:/workspace" \
  ghcr.io/draek2077/shaseo:latest
```

Then open `http://localhost:6868`.

The base image intentionally does not bundle agent CLIs. Extend it with the
agents you use:

```Dockerfile
FROM ghcr.io/draek2077/shaseo:latest

USER root
RUN npm install -g @openai/codex @anthropic-ai/claude-code
```

See [docs/docker.md](../docs/docker.md) for Compose, reverse proxy, security,
agent auth, and troubleshooting notes.
