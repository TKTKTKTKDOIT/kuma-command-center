#!/usr/bin/env bash
# Kuma Command Center — macOS Double-Click One-Click Launcher
# Double-click this file in Finder to start the loopback bridge (127.0.0.1:8790)
# and open Kuma Command Center in your default browser.

set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
exec "${SCRIPT_DIR}/start-kuma.sh" "$@"
