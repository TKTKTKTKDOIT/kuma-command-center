#!/usr/bin/env node
/**
 * Kuma Command Center — Local Bridge (Zero-dependency Node.js stdlib)
 *
 * Security & Isolation:
 * - Binds strictly to 127.0.0.1 (loopback only; 0.0.0.0 is never used).
 * - Strict 8-field whitelist normalization (id, name, team, role, status, task, model, updatedAt).
 * - Fixed 11-agent roster (OpenClaw 5 + Hermes 6).
 * - Never reads, logs, or emits secrets/tokens/keys/passwords or raw source URLs.
 * - CORS restricted to GitHub Pages (https://tktktktkdoit.github.io) and localhost/127.0.0.1.
 * - Private Network Access preflight (Access-Control-Allow-Private-Network: true).
 *
 * Usage:
 *   node bridge/bridge.mjs --mock
 *   KUMA_OPENCLAW_URL=http://127.0.0.1:9001/status KUMA_HERMES_STATUS_FILE=./hermes.jsonl node bridge/bridge.mjs
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FIXED_ROSTER, normalizeAgent, mapToTeamRoster } from "./normalize.mjs";
import { OpenClawAdapter } from "./adapters/openclaw.mjs";
import { HermesAdapter } from "./adapters/hermes.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Hardcoded loopback host — NEVER bind to 0.0.0.0
const BIND_HOST = "127.0.0.1";
const DEFAULT_PORT = 8790;
const HEARTBEAT_INTERVAL_MS = 15000;
const MAX_EVENT_HISTORY = 100;

const ALLOWED_ORIGIN_PATTERNS = [
  /^https:\/\/tktktktkdoit\.github\.io$/,
  /^http:\/\/127\.0\.0\.1(?::\d{1,5})?$/,
  /^http:\/\/localhost(?::\d{1,5})?$/,
];

function isAllowedOrigin(origin) {
  if (!origin || typeof origin !== "string") return false;
  return ALLOWED_ORIGIN_PATTERNS.some((re) => re.test(origin));
}

function applyCorsHeaders(req, res) {
  const origin = req.headers.origin;
  if (isAllowedOrigin(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Cache-Control, Last-Event-ID");
    if (req.headers["access-control-request-private-network"] === "true" || origin.startsWith("https://")) {
      res.setHeader("Access-Control-Allow-Private-Network", "true");
    }
  }
}

function parseJsonArrayEnv(raw) {
  if (!raw || typeof raw !== "string") return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.every((x) => typeof x === "string") ? parsed : [];
  } catch {
    return [];
  }
}

function parseCliArgs(argv) {
  const opts = {
    mock: false,
    port: null,
    pollIntervalMs: null,
    staleAfterMs: null,
    statusFile: null,
    openclawFile: null,
    hermesFile: null,
    openclawUrl: null,
    hermesUrl: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--mock") opts.mock = true;
    else if (arg === "--port" && argv[i + 1]) { opts.port = Number(argv[i + 1]); i += 1; }
    else if (arg === "--poll-ms" && argv[i + 1]) { opts.pollIntervalMs = Number(argv[i + 1]); i += 1; }
    else if (arg === "--stale-ms" && argv[i + 1]) { opts.staleAfterMs = Number(argv[i + 1]); i += 1; }
    else if (arg === "--status-file" && argv[i + 1]) { opts.statusFile = argv[i + 1]; i += 1; }
    else if (arg === "--openclaw-file" && argv[i + 1]) { opts.openclawFile = argv[i + 1]; i += 1; }
    else if (arg === "--hermes-file" && argv[i + 1]) { opts.hermesFile = argv[i + 1]; i += 1; }
    else if (arg === "--openclaw-url" && argv[i + 1]) { opts.openclawUrl = argv[i + 1]; i += 1; }
    else if (arg === "--hermes-url" && argv[i + 1]) { opts.hermesUrl = argv[i + 1]; i += 1; }
  }
  return opts;
}

function loadLocalConfig() {
  const localConfigPath = path.join(__dirname, "bridge.local.json");
  if (!fs.existsSync(localConfigPath)) return {};
  try {
    const parsed = JSON.parse(fs.readFileSync(localConfigPath, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function parseJsonObjectEnv(raw) {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function buildTeamAdapterConfig(team, cli, localCfg, staleAfterMs) {
  const upper = team.toUpperCase();
  const teamCfg = (localCfg && localCfg[team] && typeof localCfg[team] === "object") ? localCfg[team] : {};

  // Priority 1: HTTP URL
  const httpUrl =
    (team === "openclaw" ? cli.openclawUrl : cli.hermesUrl) ||
    process.env[`KUMA_${upper}_URL`] ||
    (teamCfg.http && teamCfg.http.url) ||
    "";

  const httpCfg = httpUrl
    ? {
        url: httpUrl,
        authTokenEnv: process.env[`KUMA_${upper}_AUTH_TOKEN_ENV`] || (teamCfg.http && teamCfg.http.authTokenEnv) || "",
        authHeaderName: (teamCfg.http && teamCfg.http.authHeaderName) || "Authorization",
        authScheme: teamCfg.http && teamCfg.http.authScheme !== undefined ? teamCfg.http.authScheme : "Bearer",
      }
    : null;

  // Priority 2: Status file (JSON / JSONL)
  const combinedFile = cli.statusFile || process.env.KUMA_STATUS_FILE || localCfg.statusFile || "";
  const legacyFile = team === "openclaw" ? localCfg.openclawStatusFile : localCfg.hermesStatusFile;
  const filePath =
    (team === "openclaw" ? cli.openclawFile : cli.hermesFile) ||
    process.env[`KUMA_${upper}_STATUS_FILE`] ||
    (teamCfg.file && teamCfg.file.path) ||
    legacyFile ||
    combinedFile ||
    "";

  const fileCfg = filePath ? { path: filePath } : null;

  // Priority 3: CLI execFile (no shell; binary + string array args only)
  const cliBin = process.env[`KUMA_${upper}_CLI_BIN`] || (teamCfg.cli && teamCfg.cli.bin) || "";
  const cliArgs = process.env[`KUMA_${upper}_CLI_ARGS`]
    ? parseJsonArrayEnv(process.env[`KUMA_${upper}_CLI_ARGS`])
    : (teamCfg.cli && Array.isArray(teamCfg.cli.args) ? teamCfg.cli.args : []);

  const cliCfg = cliBin ? { bin: cliBin, args: cliArgs } : null;

  // Optional custom alias / order mapping (merges over built-in defaults)
  const envAliases = parseJsonObjectEnv(process.env[`KUMA_${upper}_ALIASES`]);
  const cfgAliases = teamCfg.aliases && typeof teamCfg.aliases === "object" && !Array.isArray(teamCfg.aliases)
    ? teamCfg.aliases
    : null;
  const aliases = envAliases || cfgAliases ? { ...(cfgAliases || {}), ...(envAliases || {}) } : null;

  const envOrder = process.env[`KUMA_${upper}_ORDER`] ? parseJsonArrayEnv(process.env[`KUMA_${upper}_ORDER`]) : null;
  const order = envOrder && envOrder.length > 0
    ? envOrder
    : (Array.isArray(teamCfg.order) ? teamCfg.order : null);

  return {
    staleAfterMs,
    timeoutMs: Number(teamCfg.timeoutMs || localCfg.timeoutMs || 3000),
    maxBytes: Number(teamCfg.maxBytes || localCfg.maxBytes || 512 * 1024),
    aliases,
    order,
    http: httpCfg,
    file: fileCfg,
    cli: cliCfg,
  };
}

function computeSourceState(mode, openclawHealth, hermesHealth) {
  if (mode === "mock") return "mock";
  const list = [openclawHealth, hermesHealth];
  const anyConnected = list.some((h) => h.connected);
  const allConnected = list.every((h) => h.connected);
  const anyStale = list.some((h) => h.stale);

  if (!anyConnected) {
    return anyStale ? "stale" : "disconnected";
  }
  if (anyStale) {
    return "stale";
  }
  return allConnected ? "live" : "partial";
}

function isAgentChanged(prev, next) {
  if (!prev) return true;
  return (
    prev.status !== next.status ||
    prev.task !== next.task ||
    prev.model !== next.model ||
    prev.name !== next.name ||
    prev.role !== next.role ||
    prev.updatedAt !== next.updatedAt
  );
}

const MOCK_INITIAL_AGENTS = [
  { id: "openclaw-1", name: "OpenClaw-1", team: "openclaw", role: "기획",   status: "working", task: "[브리지 목업] 2분기 매장 운영 자동화 로드맵 정리", model: "qwen3:8b" },
  { id: "openclaw-2", name: "OpenClaw-2", team: "openclaw", role: "개발",   status: "working", task: "[브리지 목업] 로컬 SSE 브리지 이벤트 포맷 검증", model: "qwen3:8b" },
  { id: "openclaw-3", name: "OpenClaw-3", team: "openclaw", role: "디자인", status: "done",    task: "[브리지 목업] 양피지 카드 배지 대비 점검 완료", model: "qwen3:8b" },
  { id: "openclaw-4", name: "OpenClaw-4", team: "openclaw", role: "검수",   status: "idle",    task: "[브리지 목업] 브리지 재연결 테스트 대기 중", model: "qwen3:8b" },
  { id: "openclaw-5", name: "OpenClaw-5", team: "openclaw", role: "문서",   status: "done",    task: "[브리지 목업] 어댑터 연동 가이드 초안 완료", model: "qwen3:8b" },
  { id: "hermes-1",   name: "Hermes-1",   team: "hermes",   role: "리서치", status: "working", task: "[브리지 목업] 시즌 메뉴 가격대 동향 수집", model: "qwen3:8b" },
  { id: "hermes-2",   name: "Hermes-2",   team: "hermes",   role: "자동화", status: "error",   task: "[브리지 목업] 마감 리포트 규칙 샘플 예외 감지", model: "qwen3:8b" },
  { id: "hermes-3",   name: "Hermes-3",   team: "hermes",   role: "데이터", status: "done",    task: "[브리지 목업] 주간 피크 트래픽 요약표 완료", model: "qwen3:8b" },
  { id: "hermes-4",   name: "Hermes-4",   team: "hermes",   role: "운영",   status: "working", task: "[브리지 목업] 지점별 오픈 체크리스트 점검", model: "qwen3:8b" },
  { id: "hermes-5",   name: "Hermes-5",   team: "hermes",   role: "품질",   status: "idle",    task: "[브리지 목업] 레시피 표준 검수 순서 대기", model: "qwen3:8b" },
  { id: "hermes-6",   name: "Hermes-6",   team: "hermes",   role: "지원",   status: "working", task: "[브리지 목업] 신규 스태프 FAQ 템플릿 정리", model: "qwen3:8b" },
];

const MOCK_SCENARIO = [
  { id: "openclaw-2", status: "done",    task: "[브리지 목업] 로컬 SSE 브리지 이벤트 포맷 검증 완료", model: "qwen3:8b" },
  { id: "hermes-2",   status: "working", task: "[브리지 목업] 마감 리포트 변환 규칙 재검증 중", model: "qwen3:8b" },
  { id: "openclaw-4", status: "working", task: "[브리지 목업] SSE 재연결 백오프 시나리오 검수 중", model: "qwen3:8b" },
  { id: "hermes-1",   status: "done",    task: "[브리지 목업] 상권 가격대 비교 요약 리포트 완료", model: "qwen3:8b" },
  { id: "openclaw-1", status: "error",   task: "[브리지 목업] 2분기 로드맵 일정 항목 충돌 확인 필요", model: "qwen3:8b" },
  { id: "hermes-5",   status: "working", task: "[브리지 목업] 레시피 표준 준수율 샘플 검수 시작", model: "qwen3:8b" },
  { id: "openclaw-1", status: "working", task: "[브리지 목업] 로드맵 일정 충돌 항목 재조정 중", model: "qwen3:8b" },
  { id: "hermes-4",   status: "done",    task: "[브리지 목업] 지점별 오픈 체크리스트 배정 완료", model: "qwen3:8b" },
  { id: "openclaw-3", status: "idle",    task: "[브리지 목업] 다음 디자인 요청 대기 중", model: "qwen3:8b" },
  { id: "hermes-6",   status: "done",    task: "[브리지 목업] 온보딩 FAQ 답변 템플릿 배포 완료", model: "qwen3:8b" },
];

async function main() {
  const cli = parseCliArgs(process.argv.slice(2));
  const localCfg = loadLocalConfig();

  const port = Number(cli.port || process.env.KUMA_BRIDGE_PORT || localCfg.port || DEFAULT_PORT);
  const pollIntervalMs = Math.max(
    400,
    Number(cli.pollIntervalMs || process.env.KUMA_BRIDGE_POLL_MS || localCfg.pollIntervalMs || 1500)
  );
  const staleAfterMs = Math.max(
    1000,
    Number(cli.staleAfterMs || process.env.KUMA_STALE_AFTER_MS || localCfg.staleAfterMs || 60000)
  );
  const mode = cli.mock ? "mock" : "adapter";

  const openclawAdapter = new OpenClawAdapter(buildTeamAdapterConfig("openclaw", cli, localCfg, staleAfterMs));
  const hermesAdapter = new HermesAdapter(buildTeamAdapterConfig("hermes", cli, localCfg, staleAfterMs));

  const startedAtMs = Date.now();
  const sseClients = new Set();
  const eventHistory = [];
  let nextEventId = 1;
  let mockStepIdx = 0;
  let pollingInFlight = false;

  // Fixed 11-agent state map (id -> strict 8-field normalized object)
  const agentMap = new Map();

  function getAdaptersHealth(nowMs = Date.now()) {
    if (mode === "mock") {
      const ts = new Date(nowMs).toISOString();
      return {
        openclaw: { team: "openclaw", sourceType: "mock", connected: true, stale: false, lastSuccessAt: ts, lastError: null },
        hermes: { team: "hermes", sourceType: "mock", connected: true, stale: false, lastSuccessAt: ts, lastError: null },
      };
    }
    return {
      openclaw: openclawAdapter.getHealth(nowMs),
      hermes: hermesAdapter.getHealth(nowMs),
    };
  }

  function getOrderedAgents() {
    const ordered = [];
    for (const slot of [...FIXED_ROSTER.openclaw, ...FIXED_ROSTER.hermes]) {
      const entry = agentMap.get(slot.id);
      if (entry) ordered.push(entry);
    }
    return ordered;
  }

  function getSnapshotPayload(nowMs = Date.now()) {
    const adapters = getAdaptersHealth(nowMs);
    const sourceState = computeSourceState(mode, adapters.openclaw, adapters.hermes);
    return {
      schemaVersion: 1,
      mode,
      sourceState,
      generatedAt: new Date(nowMs).toISOString(),
      lastEventId: nextEventId - 1,
      adapters,
      agents: getOrderedAgents(),
    };
  }

  function formatSseFrame(eventName, dataObj, id = null) {
    let frame = "";
    if (id !== null && id !== undefined) frame += `id: ${id}\n`;
    if (eventName) frame += `event: ${eventName}\n`;
    frame += `data: ${JSON.stringify(dataObj)}\n\n`;
    return frame;
  }

  function broadcastSse(eventName, dataObj, recordInHistory = false) {
    let id = null;
    if (recordInHistory) {
      id = nextEventId++;
      eventHistory.push({ id, event: eventName, data: dataObj });
      if (eventHistory.length > MAX_EVENT_HISTORY) eventHistory.shift();
    }
    const frame = formatSseFrame(eventName, dataObj, id);
    for (const res of sseClients) {
      try {
        res.write(frame);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  function applyAndDiffAgents(nextAgents, emitEvents = true, nowMs = Date.now()) {
    const adapters = getAdaptersHealth(nowMs);
    const sourceState = computeSourceState(mode, adapters.openclaw, adapters.hermes);

    for (const nextAgent of nextAgents) {
      const prev = agentMap.get(nextAgent.id);
      const changed = isAgentChanged(prev, nextAgent);
      agentMap.set(nextAgent.id, nextAgent);

      if (emitEvents && changed) {
        broadcastSse(
          "status",
          {
            schemaVersion: 1,
            mode,
            sourceState,
            adapters,
            agent: nextAgent,
          },
          true
        );
      }
    }
  }

  async function seedInitialState() {
    const nowMs = Date.now();
    if (mode === "mock") {
      const nowIso = new Date(nowMs).toISOString();
      const oc = mapToTeamRoster(
        MOCK_INITIAL_AGENTS.filter((a) => a.team === "openclaw").map((a) => ({ ...a, updatedAt: nowIso })),
        "openclaw"
      );
      const hm = mapToTeamRoster(
        MOCK_INITIAL_AGENTS.filter((a) => a.team === "hermes").map((a) => ({ ...a, updatedAt: nowIso })),
        "hermes"
      );
      applyAndDiffAgents([...oc, ...hm], false, nowMs);
    } else {
      const [oc, hm] = await Promise.all([openclawAdapter.poll(nowMs), hermesAdapter.poll(nowMs)]);
      applyAndDiffAgents([...oc, ...hm], false, nowMs);
    }
  }

  async function pollAdaptersAndBroadcast() {
    if (pollingInFlight) return;
    pollingInFlight = true;
    try {
      const nowMs = Date.now();
      const [oc, hm] = await Promise.all([openclawAdapter.poll(nowMs), hermesAdapter.poll(nowMs)]);
      applyAndDiffAgents([...oc, ...hm], true, nowMs);
    } finally {
      pollingInFlight = false;
    }
  }

  function runMockTick() {
    const step = MOCK_SCENARIO[mockStepIdx];
    mockStepIdx = (mockStepIdx + 1) % MOCK_SCENARIO.length;
    const existing = agentMap.get(step.id);
    if (!existing) return;
    const updated = normalizeAgent(
      {
        ...existing,
        status: step.status,
        task: step.task,
        model: step.model,
        updatedAt: new Date().toISOString(),
      },
      existing.team
    );
    if (updated) {
      applyAndDiffAgents([updated], true, Date.now());
    }
  }

  await seedInitialState();

  const server = http.createServer(async (req, res) => {
    applyCorsHeaders(req, res);

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    if (req.method !== "GET") {
      res.writeHead(405, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ error: "Method Not Allowed" }));
      return;
    }

    const reqUrl = new URL(req.url || "/", `http://${BIND_HOST}:${port}`);
    const pathname = reqUrl.pathname;

    if (pathname === "/health") {
      const nowMs = Date.now();
      const adapters = getAdaptersHealth(nowMs);
      const sourceState = computeSourceState(mode, adapters.openclaw, adapters.hermes);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(
        JSON.stringify({
          ok: true,
          mode,
          sourceState,
          host: BIND_HOST,
          port,
          staleAfterMs,
          uptimeSec: Math.floor((nowMs - startedAtMs) / 1000),
          clients: sseClients.size,
          lastEventId: nextEventId - 1,
          adapters,
        })
      );
      return;
    }

    if (pathname === "/status") {
      if (mode === "adapter") {
        await pollAdaptersAndBroadcast();
      }
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify(getSnapshotPayload()));
      return;
    }

    if (pathname === "/events") {
      res.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });

      sseClients.add(res);
      res.write("retry: 2000\n\n");

      const rawLastId = req.headers["last-event-id"] || reqUrl.searchParams.get("lastEventId");
      const parsedLastId = rawLastId ? Number(rawLastId) : NaN;
      const oldestBufferedId = eventHistory.length > 0 ? eventHistory[0].id : null;
      const newestBufferedId = eventHistory.length > 0 ? eventHistory[eventHistory.length - 1].id : 0;

      const canReplay =
        Number.isInteger(parsedLastId) &&
        parsedLastId > 0 &&
        oldestBufferedId !== null &&
        parsedLastId >= oldestBufferedId - 1 &&
        parsedLastId <= newestBufferedId;

      if (canReplay) {
        const missed = eventHistory.filter((ev) => ev.id > parsedLastId);
        for (const ev of missed) {
          res.write(formatSseFrame(ev.event, ev.data, ev.id));
        }
        const nowMs = Date.now();
        const adapters = getAdaptersHealth(nowMs);
        res.write(
          formatSseFrame("heartbeat", {
            ts: new Date(nowMs).toISOString(),
            replayed: missed.length,
            sourceState: computeSourceState(mode, adapters.openclaw, adapters.hermes),
            adapters,
          })
        );
      } else {
        res.write(formatSseFrame("snapshot", getSnapshotPayload(), nextEventId - 1));
      }

      req.on("close", () => {
        sseClients.delete(res);
      });
      return;
    }

    res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ error: "Not Found" }));
  });

  const heartbeatTimer = setInterval(() => {
    const nowMs = Date.now();
    const ts = new Date(nowMs).toISOString();
    const adapters = getAdaptersHealth(nowMs);
    const frame =
      `: ping ${ts}\n` +
      formatSseFrame("heartbeat", {
        ts,
        sourceState: computeSourceState(mode, adapters.openclaw, adapters.hermes),
        adapters,
      });
    for (const res of sseClients) {
      try {
        res.write(frame);
      } catch {
        sseClients.delete(res);
      }
    }
  }, HEARTBEAT_INTERVAL_MS);

  const producerTimer =
    mode === "mock"
      ? setInterval(runMockTick, 2500)
      : setInterval(() => {
          pollAdaptersAndBroadcast().catch(() => {});
        }, pollIntervalMs);

  function shutdown() {
    clearInterval(heartbeatTimer);
    clearInterval(producerTimer);
    for (const res of sseClients) {
      try { res.end(); } catch { /* ignore */ }
    }
    sseClients.clear();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 1000).unref();
  }

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  server.listen(port, BIND_HOST, () => {
    const adapters = getAdaptersHealth();
    console.log(
      `[kuma-bridge] Listening on http://${BIND_HOST}:${port} (mode=${mode}, openclaw=${adapters.openclaw.sourceType}, hermes=${adapters.hermes.sourceType})`
    );
    console.log("[kuma-bridge] Endpoints: GET /health, GET /status, GET /events (SSE)");
  });
}

main();
