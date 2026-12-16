# Kuma Command Center · Stage 4 로컬 브리지 연동 설계 문서

> 이 문서는 `kuma-command-center` 전용 Stage 4(로컬 브리지 + SSE 실시간 연동) 아키텍처, 이벤트 스키마, 어댑터 연결 지점, 보안 규칙, 실행 절차 및 알려진 한계를 정리합니다.

---

## 1. 아키텍처 개요

```text
[OpenClaw 로컬 런타임] ──(상태 JSON 파일 / 향후 CLI·IPC)──▶ OpenClawFileAdapter ─┐
                                                                                  ├──▶ normalize.mjs (화이트리스트 8필드 정제)
[Hermes 로컬 런타임]   ──(상태 JSON 파일 / 향후 CLI·IPC)──▶ HermesFileAdapter   ─┘
                                                                                           │
                                                                                           ▼
                                                                           로컬 브리지 (127.0.0.1:8790)
                                                                           - GET /health
                                                                           - GET /status (JSON 스냅샷)
                                                                           - GET /events (SSE 스트림 + 15s heartbeat)
                                                                                           │
                                                                             EventSource (SSE, 127.0.0.1 고정)
                                                                                           ▼
                                                                   Kuma Command Center 상황판 (index.html)
                                                                   - 지수 백오프 재연결 (1s→2s→4s…최대 30s + 지터)
                                                                   - 35s heartbeat watchdog
                                                                   - MotionEngine (동시 최대 2명 + FIFO 큐, 배회 금지)
                                                                   - 연결 실패 시 목업 폴백 명시
```

### 현재 구현 범위 vs 사용자 로컬 연결 지점
- **현재 환경에서 구현 및 검증 완료된 부분:**
  - 의존성 없는 Node.js 표준 라이브러리 로컬 브리지 (`bridge/bridge.mjs`)
  - `OpenClawFileAdapter` (`bridge/adapters/openclaw.mjs`), `HermesFileAdapter` (`bridge/adapters/hermes.mjs`)
  - 엄격한 화이트리스트 정규화 모듈 (`bridge/normalize.mjs`)
  - 브리지 내장 목업 모드 (`--mock`)
  - 상황판(`index.html`)의 `EventSource` SSE 수신, 지수 백오프 재연결, heartbeat 타임아웃 감시, 목업 폴백, `MotionEngine` 연동
- **사용자 로컬에서 연결할 지점 (현재 클라우드 샌드박스에서는 직접 접근 불가):**
  1. 실제 OpenClaw / Hermes 런타임이 상태 JSON을 기록하는 **로컬 파일 경로**를 `bridge/bridge.local.json` 또는 환경변수로 지정
  2. 파일 출력 대신 CLI/IPC/로컬 API에서 직접 상태를 읽어야 하는 경우, 아래 3절의 **CLI/API 어댑터 TODO 인터페이스**에 맞춰 어댑터 구현체만 교체

---

## 2. SSE 이벤트 스키마 (비밀값 없음)

브리지는 모든 에이전트 레코드를 `normalize.mjs`의 화이트리스트 8개 필드(`id`, `name`, `team`, `role`, `status`, `task`, `model`, `updatedAt`)로만 정제해 내보냅니다.

### 2.1 `snapshot` 이벤트 (최초 연결 또는 `Last-Event-ID` 복구 시)
```json
{
  "schemaVersion": 1,
  "mode": "file",
  "generatedAt": "2026-12-16T06:00:00.000Z",
  "lastEventId": 12,
  "agents": [
    {
      "id": "openclaw-1",
      "name": "OpenClaw-1",
      "team": "openclaw",
      "role": "기획",
      "status": "working",
      "task": "2분기 매장 운영 자동화 로드맵 초안 정리",
      "model": "qwen3:8b",
      "updatedAt": "2026-12-16T06:00:00Z"
    }
  ]
}
```

### 2.2 `status` 이벤트 (단일 에이전트 상태 변경 시, 단조 증가 `id` 포함)
```text
id: 13
event: status
data: {"schemaVersion":1,"mode":"file","agent":{"id":"openclaw-2","name":"OpenClaw-2","team":"openclaw","role":"개발","status":"done","task":"로컬 브리지 상태 파일 출력 포맷 점검 완료","model":"qwen3:8b","updatedAt":"2026-12-16T06:01:12.000Z"}}
```

### 2.3 `heartbeat` 이벤트 (15초 주기)
```text
: ping 2026-12-16T06:01:15.000Z
event: heartbeat
data: {"ts":"2026-12-16T06:01:15.000Z"}
```

### 2.4 `Last-Event-ID` 재연결 복구 규칙
- 브리지는 최근 `100`건의 `status` 이벤트를 메모리 링 버퍼에 보관합니다.
- 클라이언트가 `Last-Event-ID` 헤더(또는 `?lastEventId=`)로 재연결하면:
  - 버퍼 범위 내에 있을 경우 놓친 `status` 이벤트만 순서대로 재전송합니다.
  - 최초 연결이거나 버퍼 범위를 벗어난 경우 `snapshot` 이벤트를 먼저 전송해 전체 상태를 일관되게 복구합니다.

---

## 3. 어댑터 연결 지점

### 3.1 파일 기반 어댑터 (기본 제공)
`OpenClawFileAdapter`와 `HermesFileAdapter`는 각각 분리되어 있으며, 아래 3가지 방법 중 하나로 로컬 JSON 파일 경로를 주입합니다(우선순위: CLI 옵션 > 환경변수 > `bridge/bridge.local.json`).

1. **환경변수 사용:**
   ```bash
   KUMA_OPENCLAW_STATUS_FILE=/path/to/openclaw-status.json \
   KUMA_HERMES_STATUS_FILE=/path/to/hermes-status.json \
   node bridge/bridge.mjs
   ```
   (단일 통합 JSON 파일이라면 `KUMA_STATUS_FILE=/path/to/status.local.json` 하나만 지정 가능)

2. **로컬 설정 파일 사용 (`.gitignore` 대상):**
   `bridge/bridge.config.example.json`을 `bridge/bridge.local.json`으로 복사해 실제 로컬 경로를 입력합니다.
   ```json
   {
     "port": 8790,
     "pollIntervalMs": 1500,
     "openclawStatusFile": "/path/to/local/openclaw-status.json",
     "hermesStatusFile": "/path/to/local/hermes-status.json"
   }
   ```
   상태 JSON 포맷 예시는 `bridge/status.example.json`을 참고하세요.

### 3.2 향후 CLI / 로컬 API 어댑터 TODO 인터페이스
실제 OpenClaw/Hermes가 파일 대신 CLI 출력 또는 로컬 IPC/HTTP로 상태를 제공하는 경우, 아래 인터페이스를 구현하는 새 어댑터를 추가해 `bridge/bridge.mjs`에 연결합니다.

```js
// TODO (사용자 로컬 런타임 연동 지점)
export class CustomRuntimeAdapter {
  constructor(options) {
    this.name = "openclaw-cli-adapter"; // 또는 "hermes-cli-adapter"
    this.team = "openclaw";             // 또는 "hermes"
  }
  getInfo() {
    return { adapter: this.name, team: this.team, configured: true };
  }
  readAgents() {
    // 1) 로컬 CLI / IPC 호출 (비밀값/토큰은 절대 출력·저장 금지)
    // 2) 반환 전에 반드시 normalizeAgentList(rawList, this.team) 통과
    return [];
  }
}
```

---

## 4. 보안 규칙

1. **루프백 전용 바인딩 (`127.0.0.1` 고정):**
   - `bridge/bridge.mjs`는 `BIND_HOST = "127.0.0.1"`을 코드에 고정합니다. `0.0.0.0` 바인딩이나 외부 네트워크 노출을 허용하지 않습니다.
   - 프런트엔드(`index.html`)도 연결 대상을 `http://127.0.0.1:8790/events`로 고정하고 루프백 검증(`isLoopbackBridgeUrl`)을 통과한 주소만 허용합니다.
2. **화이트리스트 정규화 & 길이 제한:**
   - `id`(32자), `name`(40자), `team`(`openclaw`|`hermes`), `role`(24자), `status`(`working`|`idle`|`done`|`error`), `task`(140자), `model`(64자), `updatedAt`(40자) 외의 모든 필드는 무조건 제거됩니다.
   - 원본 JSON에 `token`, `apiKey`, `secret`, `password`, `authorization` 등 민감 필드가 섞여 있어도 응답·SSE·로그 어디에도 나가지 않습니다.
3. **CORS 및 Private Network Access (PNA):**
   - 허용 오리진: `https://tktktktkdoit.github.io`, `http://127.0.0.1(:port)`, `http://localhost(:port)`.
   - 그 외 오리진에는 CORS 헤더를 내려주지 않습니다.
   - `OPTIONS` 프리플라이트 및 허용된 HTTPS 오리진 요청에 `Access-Control-Allow-Private-Network: true`를 응답합니다.
4. **비밀값 미노출 및 `.gitignore`:**
   - 로컬 설정 파일(`bridge/bridge.local.json`), 로컬 상태 파일(`*.local.json`, `bridge/openclaw.status.json`, `bridge/hermes.status.json`), `.env*`는 `.gitignore`로 차단됩니다.

---

## 5. 로컬 실행 및 테스트 절차

### 5.1 목업 모드로 즉시 테스트 (에이전트 런타임 불필요)
```bash
node bridge/bridge.mjs --mock
```
- 상태 확인: `curl http://127.0.0.1:8790/health`
- 스냅샷 확인: `curl http://127.0.0.1:8790/status`
- SSE 스트림 확인: `curl -N http://127.0.0.1:8790/events`
- 이후 상황판 화면에서 **`🔗 브리지 연결`** 버튼을 클릭하면 `연결됨(실시간)`으로 전환됩니다.

### 5.2 파일 기반 어댑터 모드 실행
```bash
cp bridge/status.example.json bridge/status.local.json
KUMA_STATUS_FILE=./bridge/status.local.json node bridge/bridge.mjs
```
`bridge/status.local.json`의 에이전트 `status` 또는 `task`를 수정해 저장하면 1.5초 이내에 SSE `status` 이벤트가 상황판으로 전달됩니다.

---

## 6. 알려진 한계 및 브라우저 정책 주의점

- **HTTPS GitHub Pages → `http://127.0.0.1` 연결 정책:**
  - 최신 Chromium 기반 브라우저(Chrome, Edge)는 `127.0.0.1` 루프백을 잠재적 신뢰 출처(potentially trustworthy origin)로 취급하며, 브리지가 `Access-Control-Allow-Private-Network: true`를 반환하므로 연결을 허용합니다(최초 1회 로컬 네트워크 접근 허용 팝업이 뜰 수 있음).
  - 반면 **Safari**나 일부 보안 확장/브라우저 정책에서는 HTTPS 페이지에서 `http://127.0.0.1`로의 Mixed Content / PNA 요청을 차단할 수 있습니다. 이 경우 로컬에서 `python3 -m http.server 8080` 등으로 `http://127.0.0.1:8080`에서 상황판을 열어 브리지와 연결하세요.
- **로컬 전용 범위:**
  - 브리지는 사용자 PC의 `127.0.0.1`에서만 동작하므로, 다른 기기(모바일 등)에서는 실시간 브리지에 붙지 않고 안전하게 **목업 모드 / 목업 폴백**으로 동작합니다.
