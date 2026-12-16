# OpenClaw / Hermes 실제 상태 어댑터 연결 가이드

> 이 문서는 `kuma-command-center` 로컬 브리지(`127.0.0.1:8790`)에 실제 **OpenClaw** 및 **Hermes** 런타임 상태를 연결하는 방법을 안내합니다.
> 모든 설정 예시는 플레이스홀더이며, 비밀값(토큰/키/비밀번호)은 코드·문서·로그·응답 어디에도 남기지 않습니다.

---

## 1. 소스 종류 및 우선순위

OpenClaw과 Hermes는 각각 독립적으로 설정할 수 있으며, 우선순위는 다음과 같습니다.

1. **HTTP JSON 엔드포인트 (`http`)** — 루프백(`127.0.0.1` / `localhost`)만 허용, 타임아웃(기본 3초), 응답 크기 제한(512 KB), 실패 시 지수 백오프(1s→2s→4s…최대 30s)
2. **로컬 상태 파일 (`file`)** — `.json` 및 `.jsonl`(줄 단위 이벤트/스냅샷) 모두 지원, 부분 쓰기·깨진 JSON 발생 시 마지막 정상 상태 유지
3. **로컬 CLI 실행 (`cli`)** — 셸을 거치지 않는 `execFile` 전용(실행 파일 명시 + 인자 배열만 허용, 문자열 명령 금지), 타임아웃·출력 크기 제한
4. **미설정 (`none`)** — 소스가 없거나 전부 실패하면 목업으로 꾸미지 않고 **`소스 미연결`** 상태로 정직하게 표시

---

## 2. 환경변수 목록

| 환경변수 | 대상 | 설명 |
|---|---|---|
| `KUMA_BRIDGE_PORT` | 공통 | 브리지 포트 (기본 `8790`, 호스트는 `127.0.0.1` 고정) |
| `KUMA_BRIDGE_POLL_MS` | 공통 | 폴링 주기 ms (기본 `1500`) |
| `KUMA_STALE_AFTER_MS` | 공통 | 오래된 상태(stale) 판정 기준 ms (기본 `60000` = 60초) |
| `KUMA_OPENCLAW_URL` | OpenClaw | HTTP JSON 엔드포인트 (예: `http://127.0.0.1:9001/status`) |
| `KUMA_OPENCLAW_AUTH_TOKEN_ENV` | OpenClaw | 인증 토큰이 들어있는 **환경변수 이름**만 지정 (값 직접 입력 금지) |
| `KUMA_OPENCLAW_STATUS_FILE` | OpenClaw | 상태 JSON 또는 JSONL 파일 경로 |
| `KUMA_OPENCLAW_CLI_BIN` | OpenClaw | 실행 파일 경로 (예: `/usr/local/bin/openclaw-cli`) |
| `KUMA_OPENCLAW_CLI_ARGS` | OpenClaw | 인자 JSON 배열 (예: `'["status","--json"]'`) |
| `KUMA_HERMES_URL` | Hermes | HTTP JSON 엔드포인트 (예: `http://127.0.0.1:9002/status`) |
| `KUMA_HERMES_AUTH_TOKEN_ENV` | Hermes | 인증 토큰이 들어있는 **환경변수 이름**만 지정 |
| `KUMA_HERMES_STATUS_FILE` | Hermes | 상태 JSON 또는 JSONL 파일 경로 |
| `KUMA_HERMES_CLI_BIN` | Hermes | 실행 파일 경로 |
| `KUMA_HERMES_CLI_ARGS` | Hermes | 인자 JSON 배열 (예: `'["agents","list","--json"]'`) |
| `KUMA_STATUS_FILE` | 공통 | OpenClaw+Hermes 통합 상태 파일 경로(개별 설정 없을 때 사용) |

---

## 3. 로컬 설정 파일 (`bridge/bridge.local.json`, `.gitignore` 대상)

`bridge/bridge.config.example.json`을 `bridge/bridge.local.json`으로 복사한 뒤, 각 팀에서 사용할 소스 블록 **하나**만 남기고 실제 로컬 경로/루프백 주소를 입력합니다.

```json
{
  "port": 8790,
  "pollIntervalMs": 1500,
  "staleAfterMs": 60000,
  "openclaw": {
    "http": {
      "url": "http://127.0.0.1:9001/api/agents/status",
      "authTokenEnv": "OPENCLAW_LOCAL_TOKEN"
    }
  },
  "hermes": {
    "file": {
      "path": "/path/to/local/hermes-events.jsonl"
    }
  }
}
```

---

## 4. 기대 Payload 예시 및 정규화 규칙 (비밀값 없음)

브리지는 아래 형태의 입력을 모두 흡수해 **11명 고정 로스터(`OpenClaw-1~5`, `Hermes-1~6`)**와 **화이트리스트 8개 필드**(`id`, `name`, `team`, `role`, `status`, `task`, `model`, `updatedAt`)로 정제합니다.

### 형태 A: `{ agents: [...] }` + 별칭 필드
```json
{
  "agents": [
    {
      "id": "openclaw-1",
      "agentName": "OpenClaw-1",
      "job": "기획",
      "state": "running",
      "currentTask": "매장 자동화 로드맵 정리",
      "modelName": "qwen3:8b",
      "lastSeen": "2026-12-16T08:00:00Z"
    }
  ]
}
```

### 형태 B: ID 맵 객체 (`{ "hermes-1": { ... } }`)
```json
{
  "hermes-1": {
    "phase": "active",
    "activity": "시즌 메뉴 가격 동향 조사",
    "model": "qwen3:8b",
    "timestamp": "2026-12-16T08:00:00Z"
  }
}
```

### 형태 C: JSONL (한 줄에 하나의 에이전트 이벤트 또는 스냅샷)
```jsonl
{"id":"hermes-1","phase":"running","activity":"자료 수집 시작","model":"qwen3:8b"}
{"id":"hermes-1","phase":"completed","activity":"자료 수집 완료","model":"qwen3:8b"}
```

### 상태 동의어 매핑
- `running`, `busy`, `active`, `working`, `in_progress`, `processing` → `working`
- `queued`, `waiting`, `idle`, `pending`, `standby`, `ready` → `idle`
- `success`, `succeeded`, `completed`, `done`, `finished`, `ok` → `done`
- `failed`, `error`, `crashed`, `fatal`, `timeout` → `error`
- 알 수 없는 상태 → `idle` (원본 문자열은 로그에 남기지 않음)

---

## 5. 문제 해결 (`GET /health` 오류 분류 확인)

`curl http://127.0.0.1:8790/health` 응답의 `adapters.openclaw.lastError` / `adapters.hermes.lastError`로 원인을 안전하게 진단할 수 있습니다(비밀값·전체 URL·응답 본문 미포함).

| `lastError` / 상태 | 원인 및 조치 |
|---|---|
| `not_configured` | 해당 팀의 HTTP/파일/CLI 설정이 없음 → `bridge.local.json` 또는 환경변수 설정 |
| `credentials_in_url` | URL에 `user:pass@` 포함으로 차단됨 → 자격증명 제거 후 `authTokenEnv` 사용 |
| `non_loopback_blocked` | `127.0.0.1`/`localhost` 외 호스트 차단됨 → 로컬 루프백 주소 사용 |
| `timeout` / `network_error` | 로컬 OpenClaw/Hermes 서버가 꺼져 있거나 응답 지연 → 프로세스·포트 확인 |
| `http_401` / `http_500` | 인증 실패 또는 소스 서버 오류 → `authTokenEnv` 환경변수 설정 및 소스 로그 확인 |
| `file_missing` | 지정한 상태 JSON/JSONL 파일이 없음 → 경로 확인 |
| `parse_error` | 깨진 JSON/JSONL 또는 CLI stdout이 JSON이 아님 → 마지막 정상 상태 유지됨, 출력 포맷 확인 |
| `stale: true` | `staleAfterMs`(기본 60초) 이상 갱신 없음 → 에이전트 작업에 `[오래된 상태]` 표시, 소스 프로세스 확인 |
