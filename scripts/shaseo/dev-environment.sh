#!/usr/bin/env bash
# Shaseo's dev identity seam. Keep Paseo's launchers and variable readers intact.
for shaseo_variable in ${!SHASEO_@}; do
  paseo_variable="PASEO_${shaseo_variable#SHASEO_}"
  if [ -z "${!paseo_variable+x}" ]; then
    export "$paseo_variable=${!shaseo_variable}"
  fi
done
unset shaseo_variable paseo_variable

export PASEO_DEV_DAEMON_PORT="${PASEO_DEV_DAEMON_PORT:-6788}"
export PASEO_LISTEN="${PASEO_LISTEN:-127.0.0.1:$PASEO_DEV_DAEMON_PORT}"
if [ -z "${PASEO_HOME:-}" ]; then
  shaseo_dev_root="${PASEO_DEV_ROOT:-$(git rev-parse --show-toplevel 2>/dev/null || pwd)}"
  export PASEO_HOME="${PASEO_DEV_HOME:-$shaseo_dev_root/packages/desktop/.dev/shaseo-home}"
  export PASEO_DEV_MANAGED_HOME=1
  unset shaseo_dev_root
fi
export SHASEO_HOME="$PASEO_HOME" SHASEO_LISTEN="$PASEO_LISTEN"
export PASEO_LOCAL_MODELS_DIR="${PASEO_LOCAL_MODELS_DIR:-$HOME/.shaseo/models/local-speech}"
