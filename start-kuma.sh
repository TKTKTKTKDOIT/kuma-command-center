#!/usr/bin/env bash
# Kuma Command Center — One-Click Local Launcher (Linux / macOS)
# - Starts the loopback-only bridge (127.0.0.1:8790) if not already running.
# - Uses bridge/bridge.local.json if present; otherwise starts in --mock mode.
# - Never reads or prints secrets/tokens.

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BRIDGE_URL="http://127.0.0.1:8790"
PREVIEW_URL="https://tktktktkdoit.github.io/kuma-command-center/"
NO_OPEN=0

for arg in "$@"; do
  if [ "$arg" = "--no-open" ]; then
    NO_OPEN=1
  fi
done

is_bridge_up() {
  curl -fsS --max-time 1 "${BRIDGE_URL}/health" >/dev/null 2>&1
}

open_browser() {
  if [ "$NO_OPEN" -eq 1 ]; then
    echo "[kuma] --no-open 지정됨. 브라우저 주소: ${PREVIEW_URL}"
    return 0
  fi
  if command -v open >/dev/null 2>&1; then
    open "${PREVIEW_URL}"
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "${PREVIEW_URL}" >/dev/null 2>&1 || true
  else
    echo "[kuma] 브라우저 자동 열기를 지원하지 않는 환경입니다. 직접 열어주세요:"
    echo "       ${PREVIEW_URL}"
  fi
}

echo "=========================================="
echo "  Kuma Command Center · 원클릭 실행"
echo "=========================================="

if is_bridge_up; then
  echo "[kuma] 로컬 브리지가 이미 실행 중입니다 (${BRIDGE_URL})."
  open_browser
  echo "[kuma] 종료하려면 실행 중인 브리지 터미널에서 Ctrl+C 를 누르세요."
  exit 0
fi

if ! command -v node >/dev/null 2>&1; then
  echo "[kuma] 오류: Node.js가 설치되어 있지 않습니다. (Node 18+ 필요)"
  exit 1
fi

BRIDGE_ARGS=("${SCRIPT_DIR}/bridge/bridge.mjs")
if [ -f "${SCRIPT_DIR}/bridge/bridge.local.json" ] \
  || [ -n "${KUMA_STATUS_FILE:-}" ] \
  || [ -n "${KUMA_OPENCLAW_STATUS_FILE:-}" ] \
  || [ -n "${KUMA_HERMES_STATUS_FILE:-}" ] \
  || [ -n "${KUMA_OPENCLAW_URL:-}" ] \
  || [ -n "${KUMA_HERMES_URL:-}" ] \
  || [ -n "${KUMA_OPENCLAW_CLI_BIN:-}" ] \
  || [ -n "${KUMA_HERMES_CLI_BIN:-}" ]; then
  echo "[kuma] 로컬 소스 설정을 감지했습니다. 실제 어댑터 모드로 브리지를 시작합니다 (127.0.0.1:8790)."
else
  BRIDGE_ARGS+=("--mock")
  echo "[kuma] 로컬 설정이 없어 기본 목업 모드(--mock)로 브리지를 시작합니다 (127.0.0.1:8790)."
fi

node "${BRIDGE_ARGS[@]}" &
BRIDGE_PID=$!

cleanup() {
  if kill -0 "${BRIDGE_PID}" >/dev/null 2>&1; then
    echo ""
    echo "[kuma] 로컬 브리지(PID ${BRIDGE_PID})를 종료합니다..."
    kill "${BRIDGE_PID}" >/dev/null 2>&1 || true
  fi
}
trap cleanup INT TERM

for _ in 1 2 3 4 5 6; do
  if is_bridge_up; then
    break
  fi
  sleep 0.5
done

if is_bridge_up; then
  echo "[kuma] 로컬 브리지 준비 완료: ${BRIDGE_URL}"
  open_browser
  echo "[kuma] 상황판에서 '원클릭 시작' 또는 '브리지 연결'을 누르면 실시간으로 연결됩니다."
  echo "[kuma] 종료 방법: 이 창에서 Ctrl+C (또는 'kill ${BRIDGE_PID}')"
  wait "${BRIDGE_PID}"
else
  echo "[kuma] 브리지 시작 확인에 실패했습니다."
  cleanup
  exit 1
fi
