# OpenClaw / Hermes 실제 상태 어댑터 연결 가이드

> 이 문서는 `kuma-command-center` 로컬 브리지(`127.0.0.1:8790`)에 실제 **OpenClaw** 및 **Hermes** CLI/파일/HTTP 상태를 연결하는 방법을 안내합니다.
> 모든 설정 예시는 플레이스홀더이며, 비밀값(토큰/키/비밀번호)은 코드·문서·로그·응답 어디에도 남기지 않습니다.

---

## 1. 실제 로컬 CLI 설정 예시 (`bridge/bridge.local.json`, `.gitignore` 대상)

`bridge/bridge.config.example.json`을 `bridge/bridge.local.json`으로 복사해 사용합니다.

```json
{
  "port": 8790,
  "pollIntervalMs": 2000,
  "staleAfterMs": 60000,
  "timeoutMs": 3000,
  "openclaw": {
    "cli": {
      "bin": "openclaw",
      "args": ["agents", "list", "--json"]
    }
  },
  "hermes": {
    "cli": {
      "bin": "hermes",
      "args": ["profile", "list"]
    }
  }
}
```

> 위처럼 `aliases`를 생략해도 OpenClaw 기본 매핑(`main`~`release`)과 Hermes 텍스트 프로필 순서 매핑(1~6)이 기본으로 동작합니다.

---

## 2. OpenClaw 기본 매핑 표 & 덮어쓰기

`openclaw agents list --json`의 `id`는 대소문자를 무시하고 아래와 같이 5개 로스터 슬롯에 기본 매핑됩니다.

| OpenClaw 소스 `id` | 상황판 로스터 슬롯 | 화면 표시 |
|---|---|---|
| `main` | `OpenClaw-1` (`openclaw-1`) | 카드 제목 `main`, 보조 라벨 `OpenClaw-1 슬롯` |
| `ops` | `OpenClaw-2` (`openclaw-2`) | 카드 제목 `ops`, 보조 라벨 `OpenClaw-2 슬롯` |
| `dev` | `OpenClaw-3` (`openclaw-3`) | 카드 제목 `dev`, 보조 라벨 `OpenClaw-3 슬롯` |
| `qa` | `OpenClaw-4` (`openclaw-4`) | 카드 제목 `qa`, 보조 라벨 `OpenClaw-4 슬롯` |
| `release` | `OpenClaw-5` (`openclaw-5`) | 카드 제목 `release`, 보조 라벨 `OpenClaw-5 슬롯` |

- **`model` 추출:** 문자열(`"qwen3:8b"`)뿐 아니라 객체(`{ "primary": "qwen3:8b" }`, `{ "model": "..." }`, `{ "name": "..." }`) 형태에서도 실제 모델명을 추출합니다.
- **응답에 `status`/`task`가 없는 경우:** 상태를 지어내지 않고 **`대기` + `에이전트 확인됨`**으로 정직하게 표시합니다.
- **매핑 덮어쓰기:** `bridge/bridge.local.json`의 `openclaw.aliases`(또는 환경변수 `KUMA_OPENCLAW_ALIASES='{"planner":"openclaw-1"}'`)로 원하는 슬롯에 덮어쓸 수 있습니다.

---

## 3. Hermes 텍스트 출력 파싱 (`hermes profile list`)

Hermes CLI 출력이 JSON이 아닌 일반 텍스트인 경우, 어댑터가 자동으로 텍스트 파서로 폴백합니다.

- **지원 형식:**
  - ANSI 색상 코드 포함 출력 (자동 제거)
  - 표 형태(헤더 행 `Name`/`Profile`/`Model`/`Status` + 구분선 `---`/`===` + 파이프 `|` 또는 다중 공백 컬럼)
  - `key=value` 형식 (`name=... model=... status=...`)
  - 불릿(`-`, `*`, `•`), 번호 목록(`1.`, `1)`), 한 줄에 프로필 1개 형식
  - 빈 줄, 구분선, 안내 문구(`Available profiles:`, `Total: 6` 등) 자동 건너뜀
- **매핑 규칙:**
  - 파싱된 실제 프로필 이름 최대 6개를 순서대로 `Hermes-1`~`Hermes-6` 슬롯에 배치하며 카드·상세에 실제 프로필 이름을 표시합니다.
  - 6개보다 적으면 나머지 슬롯은 `상태 없음 · 소스 응답에 미포함`, 6개보다 많으면 처음 6개만 사용합니다.
  - 출력에 모델/상태가 없으면 모델은 `'연동 후 확인'`, 상태는 **`대기` + `프로필 확인됨`**으로 표시합니다.
  - 특정 프로필을 원하는 슬롯에 고정하려면 `bridge/bridge.local.json`의 `hermes.aliases` 또는 `hermes.order`(또는 환경변수 `KUMA_HERMES_ALIASES`, `KUMA_HERMES_ORDER`)를 지정하세요.

---

## 4. 소스 우선순위 및 환경변수 목록

OpenClaw과 Hermes 각각 **HTTP → 파일(JSON/JSONL) → CLI(`execFile`) → 미연결(`none`)** 순서로 적용됩니다.

| 환경변수 | 설명 |
|---|---|
| `KUMA_BRIDGE_PORT` / `KUMA_BRIDGE_POLL_MS` / `KUMA_STALE_AFTER_MS` | 포트(`8790`), 폴링 주기(`1500ms`), stale 기준(`60000ms`) |
| `KUMA_OPENCLAW_URL` / `KUMA_HERMES_URL` | 루프백(`127.0.0.1`/`localhost`) HTTP JSON 엔드포인트 |
| `KUMA_OPENCLAW_AUTH_TOKEN_ENV` / `KUMA_HERMES_AUTH_TOKEN_ENV` | 인증 토큰이 담긴 **환경변수 이름**만 지정(값 직접 입력 금지) |
| `KUMA_OPENCLAW_STATUS_FILE` / `KUMA_HERMES_STATUS_FILE` / `KUMA_STATUS_FILE` | 상태 JSON 또는 JSONL 파일 경로 |
| `KUMA_OPENCLAW_CLI_BIN` / `KUMA_OPENCLAW_CLI_ARGS` | OpenClaw CLI 실행 파일 및 인자 JSON 배열 |
| `KUMA_HERMES_CLI_BIN` / `KUMA_HERMES_CLI_ARGS` | Hermes CLI 실행 파일 및 인자 JSON 배열 |
| `KUMA_OPENCLAW_ALIASES` / `KUMA_HERMES_ALIASES` | 슬롯 매핑 덮어쓰기 JSON 객체 (예: `'{"main":"openclaw-1"}'`) |
| `KUMA_OPENCLAW_ORDER` / `KUMA_HERMES_ORDER` | 슬롯 1~N 순서 지정 JSON 배열 |

---

## 5. 문제 해결 (`GET /health` 확인)

`curl http://127.0.0.1:8790/health` 응답에서 `adapters.openclaw` / `adapters.hermes`의 `connected`, `stale`, `lastError`를 확인하세요(비밀값·전체 URL·응답 본문 미포함).

- `cli_error`: `openclaw` 또는 `hermes` 명령이 `PATH`에 없거나 종료 코드가 0이 아님 → `which openclaw`, `which hermes`로 절대 경로 확인 후 `bin`에 지정
- `parse_error`: JSON/JSONL 또는 텍스트 파싱 실패 → 마지막 정상 상태 유지됨, CLI 출력 형식 확인
- `cli_timeout`: 3초 초과 → `bridge.local.json`에서 `timeoutMs` 상향(예: `5000`)
- `credentials_in_url` / `non_loopback_blocked`: HTTP URL 보안 차단 → 루프백 주소 + `authTokenEnv` 사용
