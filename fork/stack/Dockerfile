# FORK(stack): Dockerfile of the Otto stack (/opt/stacks/otto) once it runs Shaseo.
# The base image is built locally by fork/build-image.sh (no registry): shaseo:latest,
# or shaseo:<version>-<commit> to pin / roll back. The agents are added here.
#
# Compared to the Otto 0.9 stack, the patches/ layer is gone:
#   - add-fable-5-2.mjs:          Fable 5.2 is in Paseo's model catalog since 0.17
#   - add-antigravity-usage.mjs:  replaced by the fork's builtin plugin antigravity-usage-source
#                                 (needs AGY_OAUTH_CLIENT_ID / AGY_OAUTH_CLIENT_SECRET in .env)
ARG SHASEO_TAG=latest
FROM shaseo:${SHASEO_TAG}

USER root

# Outils de base + dépôt Docker (client seul) + rclone (dernière version, pour le backup Proton)
RUN apt-get update \
 && apt-get install -y --no-install-recommends \
      python3 python3-pip gh jq ripgrep less nano bubblewrap \
      ca-certificates curl gnupg unzip \
 && install -m 0755 -d /etc/apt/keyrings \
 && curl -fsSL https://download.docker.com/linux/debian/gpg -o /etc/apt/keyrings/docker.asc \
 && chmod a+r /etc/apt/keyrings/docker.asc \
 && echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/debian $(. /etc/os-release && echo $VERSION_CODENAME) stable" \
      > /etc/apt/sources.list.d/docker.list \
 && apt-get update \
 && apt-get install -y --no-install-recommends docker-ce-cli docker-compose-plugin \
 && rm -rf /var/lib/apt/lists/* \
 && curl -fsSL https://rclone.org/install.sh | bash

# Agents dans une couche à part : changer une version ne refait pas apt/rclone
ARG CLAUDE_CODE_VERSION=2.1.329
ARG CODEX_VERSION=0.171.0
ARG OPENCODE_VERSION=1.19.6
RUN npm install -g @anthropic-ai/claude-code@${CLAUDE_CODE_VERSION} @openai/codex@${CODEX_VERSION} opencode-ai@${OPENCODE_VERSION} \
 && npm cache clean --force
