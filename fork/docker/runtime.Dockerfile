# syntax=docker/dockerfile:1
# FORK(build): runtime stage of docker/base/Dockerfile, fed with packages packed by
# fork/build-image.sh in a memory-limited container (machinist has no swap).
ARG NODE_IMAGE=node:24-bookworm-slim
FROM ${NODE_IMAGE}

ENV HOME=/home/shaseo \
    SHASEO_HOME=/home/shaseo/.shaseo \
    SHASEO_LISTEN=0.0.0.0:6868 \
    SHASEO_WEB_UI_ENABLED=true \
    SHASEO_LOG_FORMAT=json \
    SHASEO_LOG_LEVEL=info \
    SHASEO_HOST_BROWSER_EXECUTABLE=/usr/bin/chromium \
    ONNXRUNTIME_NODE_INSTALL=skip

# FORK(identity): build-time only, deliberately NOT baked as ENV.
# As ENV these would pin the provider homes to /home/shaseo and silently defeat
# the entrypoint's "${VAR:=${HOME}/...}" derivation whenever HOME is overridden
# (compose, k8s), sending Claude Code, Codex and OpenCode to an empty home.
# Unset at runtime each tool already derives its own path from $HOME.
ARG CLAUDE_CONFIG_DIR=/home/shaseo/.claude
ARG CODEX_HOME=/home/shaseo/.codex
ARG XDG_CONFIG_HOME=/home/shaseo/.config
ARG XDG_DATA_HOME=/home/shaseo/.local/share
ARG XDG_STATE_HOME=/home/shaseo/.local/state
ARG XDG_CACHE_HOME=/home/shaseo/.cache

RUN set -eux; \
    apt-get update; \
    apt-get install -y --no-install-recommends \
      bash \
      ca-certificates \
      chromium \
      fonts-liberation \
      fonts-noto-color-emoji \
      curl \
      git \
      gosu \
      lbzip2 \
      openssh-client \
      procps \
      tini; \
    rm -rf /var/lib/apt/lists/*

# FORK(shaseo-connectors): keep the native connector independent of user wrappers.
COPY bitwarden/package*.json /opt/shaseo/bitwarden/
RUN set -eu; \
    cd /opt/shaseo/bitwarden; \
    npm ci --ignore-scripts --no-audit --no-fund; \
    npm audit signatures; \
    test -x node_modules/.bin/bw; \
    npm cache clean --force

COPY packs/ /tmp/paseo-packs/
RUN set -eux; \
	npm install -g /tmp/paseo-packs/*.tgz; \
    rm -rf /tmp/paseo-packs; \
    npm cache clean --force; \
    server_entry="$(npm root -g)/@shaseo/server/dist/scripts/supervisor-entrypoint.js"; \
    test -f "$server_entry"; \
    printf '%s\n' "$server_entry" > /etc/shaseo-server-entry; \
    node --check "$server_entry"

RUN set -eux; \
    existing_group="$(getent group 1000 | cut -d: -f1 || true)"; \
    if [ -n "$existing_group" ] && [ "$existing_group" != "shaseo" ]; then \
      groupmod --new-name shaseo "$existing_group"; \
    elif [ -z "$existing_group" ]; then \
      groupadd --gid 1000 shaseo; \
    fi; \
    existing_user="$(getent passwd 1000 | cut -d: -f1 || true)"; \
    if [ -n "$existing_user" ] && [ "$existing_user" != "shaseo" ]; then \
      usermod --login shaseo --gid shaseo --home /home/shaseo --shell /bin/bash "$existing_user"; \
    elif [ -z "$existing_user" ]; then \
      useradd --uid 1000 --gid shaseo --create-home --home-dir /home/shaseo --shell /bin/bash shaseo; \
    fi; \
    mkdir -p \
      /workspace \
      "$SHASEO_HOME" \
      "$CLAUDE_CONFIG_DIR" \
      "$CODEX_HOME" \
      "$XDG_CONFIG_HOME" \
      "$XDG_DATA_HOME" \
      "$XDG_STATE_HOME" \
      "$XDG_CACHE_HOME"; \
    chown -R shaseo:shaseo /home/shaseo /workspace

COPY entrypoint /usr/local/bin/shaseo-docker-entrypoint
RUN chmod +x /usr/local/bin/shaseo-docker-entrypoint

WORKDIR /workspace

EXPOSE 6868
VOLUME ["/home/shaseo"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "const listen=process.env.SHASEO_LISTEN||'0.0.0.0:6868'; const m=listen.match(/:(\\d+)$/); const port=m?Number(m[1]):6868; require('http').get({hostname:'127.0.0.1',port,path:'/api/health'},r=>process.exit(r.statusCode===200?0:1)).on('error',()=>process.exit(1))"

ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/shaseo-docker-entrypoint"]
