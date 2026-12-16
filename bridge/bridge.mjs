#!/usr/bin/env node
/**
 * Kuma Command Center — Stage 4 Local Bridge (Zero-dependency Node.js stdlib)
 *
 * Security & Isolation:
 * - Binds strictly to 127.0.0.1 (loopback only; 0.0.0.0 is never used).
 * - Strict whitelist normalization (only id, name, team, role, status, task, model, updatedAt).
 * - Never reads, logs, or emits secrets/tokens/keys/passwords.
 * - CORS restricted to GitHub Pages (https://tktktktkdoit.github.io) and localhost/127.0.0.1.
 * - Supports Private Network Access (Access-Control-Allow-Private-Network: true) preflight.
 *
 * Usage:
 *   node bridge/bridge.mjs --mock
 *   KUMA_STATUS_FILE=./bridge/status.local.json node bridge/bridge.mjs
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeAgent, normalizeAgentList } from "./normalize.mjs";
import { OpenClawFileAdapter } from "./adapters/openclaw.mjs";
import { HermesFileAdapter } from "./adapters/hermes.mjs";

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

function parseCliArgs(argv) {
  const opts = {
    mock: false,
    port: null,
    pollIntervalMs: null,
    statusFile: null,
    openclawFile: null,
    hermesFile: null,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--mock") {
      opts.mock = true;
    } else if (arg === "--port" && argv[i + 1]) {
      opts.port = Number(argv[i + 1]);
      i += 1;
    } else if (arg === "--poll-ms" && argv[i + 1]) {
      opts.pollIntervalMs = Number(argv[i + 1]);
      i += 1;
    } else if (arg === "--status-file" && argv[i + 1]) {
      opts.statusFile = argv[i + 1];
      i += 1;
    } else if (arg === "--openclaw-file" && argv[i + 1]) {
      opts.openclawFile = argv[i + 1];
      i += 1;
    } else if (arg === "--hermes-file" && argv[i + 1]) {
      opts.hermesFile = argv[i + 1];
      i += 1;
    }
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

// Initial mock dataset (matches Stage 1-3 roster, safe placeholder values only)
const MOCK_INITIAL_AGENTS = [
  { id: "openclaw-1", name: "OpenClaw-1", team: "openclaw", role: "기획",   status: "working", task: "[브리지 목업] 2분기 매장 운영 자동화 로드맵 정리", model: "qwen3:8b" },
  { id: "openclaw-2", name: "OpenClaw-2", team: "openclaw", role: "개발",   status: "working", task: "[브리지 목업] 로컬 SSE 브리지 이벤트 포맷 검증", model: "qwen3:8b" },
  { id: "openclaw-3", name: "OpenClaw-3", team: "openclaw", role: "디자인", status: "done",    task: "[브리지 목업] 양피지 카드 배지 대비 점검 완료", model: "qwen3:8b" },
  { id: "openclaw-4", name: "OpenClaw-4", team: "openclaw", role: "검수",   status: "idle",    task: "[브리지 목업] 브리지 재연결 테스트 대기 중", model: "qwen3:8b" },
  { id: "openclaw-5", name: "OpenClaw-5", team: "openclaw", role: "문서",   status: "done",    task: "[브리지 목업] 스테이지 4 연동 문서 초안 완료", model: "qwen3:8b" },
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

function main() {
  const cli = parseCliArgs(process.argv.slice(2));
  const localCfg = loadLocalConfig();

  const port = Number(cli.port || process.env.KUMA_BRIDGE_PORT || localCfg.port || DEFAULT_PORT);
  const pollIntervalMs = Math.max(
    500,
    Number(cli.pollIntervalMs || process.env.KUMA_BRIDGE_POLL_MS || localCfg.pollIntervalMs || 1500)
  );
  const mode = cli.mock ? "mock" : "file";

  const combinedStatusFile = cli.statusFile || process.env.KUMA_STATUS_FILE || localCfg.statusFile || "";
  const openclawFile = cli.openclawFile || process.env.KUMA_OPENCLAW_STATUS_FILE || localCfg.openclawStatusFile || combinedStatusFile;
  const hermesFile = cli.hermesFile || process.env.KUMA_HERMES_STATUS_FILE || localCfg.hermesStatusFile || combinedStatusFile;

  const openclawAdapter = new OpenClawFileAdapter({ filePath: openclawFile });
  const hermesAdapter = new HermesFileAdapter({ filePath: hermesFile });

  const startedAtMs = Date.now();
  const sseClients = new Set();
  const eventHistory = []; // Array<{ id: number, event: string, data: object }>
  let nextEventId = 1;
  let mockStepIdx = 0;

  // Current normalized agent map (id -> normalized agent object)
  const agentMap = new Map();

  function getSnapshotPayload() {
    return {
      schemaVersion: 1,
      mode,
      generatedAt: new Date().toISOString(),
      lastEventId: nextEventId - 1,
      agents: Array.from(agentMap.values()),
    };
  }

  function formatSseFrame(eventName, dataObj, id = null) {
    let frame = "";
    if (id !== null && id !== undefined) {
      frame += `id: ${id}\n`;
    }
    if (eventName) {
      frame += `event: ${eventName}\n`;
    }
    frame += `data: ${JSON.stringify(dataObj)}\n\n`;
    return frame;
  }

  function broadcastSse(eventName, dataObj, recordInHistory = false) {
    let id = null;
    if (recordInHistory) {
      id = nextEventId++;
      eventHistory.push({ id, event: eventName, data: dataObj });
      if (eventHistory.length > MAX_EVENT_HISTORY) {
        eventHistory.shift();
      }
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

  function emitAgentChange(normalizedAgent) {
    const prev = agentMap.get(normalizedAgent.id);
    const changed =
      !prev ||
      prev.status !== normalizedAgent.status ||
      prev.task !== normalizedAgent.task ||
      prev.model !== normalizedAgent.model ||
      prev.name !== normalizedAgent.name ||
      prev.role !== normalizedAgent.role ||
      prev.updatedAt !== normalizedAgent.updatedAt;

    agentMap.set(normalizedAgent.id, normalizedAgent);

    if (changed) {
      broadcastSse(
        "status",
        {
          schemaVersion: 1,
          mode,
          agent: normalizedAgent,
        },
        true
      );
    }
  }

  function seedInitialState() {
    if (mode === "mock") {
      const now = new Date().toISOString();
      const seeded = normalizeAgentList(
        MOCK_INITIAL_AGENTS.map((a) => ({ ...a, updatedAt: now })),
        "openclaw"
      );
      seeded.forEach((a) => agentMap.set(a.id, a));
    } else {
      const openclawList = openclawAdapter.readAgents();
      const hermesList = hermesAdapter.readAgents();
      [...openclawList, ...hermesList].forEach((a) => agentMap.set(a.id, a));
    }
  }

  function pollAdapters() {
    const openclawList = openclawAdapter.readAgents();
    const hermesList = hermesAdapter.readAgents();
    for (const agent of [...openclawList, ...hermesList]) {
      emitAgentChange(agent);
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
      emitAgentChange(updated);
    }
  }

  seedInitialState();

  const server = http.createServer((req, res) => {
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
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(
        JSON.stringify({
          ok: true,
          mode,
          host: BIND_HOST,
          port,
          uptimeSec: Math.floor((Date.now() - startedAtMs) / 1000),
          clients: sseClients.size,
          lastEventId: nextEventId - 1,
          adapters: {
            openclaw: openclawAdapter.getInfo(),
            hermes: hermesAdapter.getInfo(),
          },
        })
      );
      return;
    }

    if (pathname === "/status") {
      if (mode === "file") {
        pollAdapters();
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

      // Check Last-Event-ID for reconnect replay or snapshot recovery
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
        // Replay missed events cleanly; also send snapshot if client is behind or just to sync
        const missed = eventHistory.filter((ev) => ev.id > parsedLastId);
        for (const ev of missed) {
          res.write(formatSseFrame(ev.event, ev.data, ev.id));
        }
        // Send heartbeat immediately so client knows connection is live even if 0 missed events
        res.write(formatSseFrame("heartbeat", { ts: new Date().toISOString(), replayed: missed.length }));
      } else {
        // Fresh connect or Last-Event-ID out of range: send full snapshot first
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

  // Periodic heartbeat (15s): SSE comment + heartbeat event for client watchdog
  const heartbeatTimer = setInterval(() => {
    const ts = new Date().toISOString();
    const frame = `: ping ${ts}\n` + formatSseFrame("heartbeat", { ts });
    for (const res of sseClients) {
      try {
        res.write(frame);
      } catch {
        sseClients.delete(res);
      }
    }
  }, HEARTBEAT_INTERVAL_MS);

  // Mode-specific producer timer (single lightweight timer)
  const producerTimer =
    mode === "mock"
      ? setInterval(runMockTick, 2500)
      : setInterval(pollAdapters, pollIntervalMs);

  function shutdown() {
    clearInterval(heartbeatTimer);
    clearInterval(producerTimer);
    for (const res of sseClients) {
      try {
        res.end();
      } catch {
        // ignore
      }
    }
    sseClients.clear();
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 1000).unref();
  }

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  server.listen(port, BIND_HOST, () => {
    console.log(
      `[kuma-bridge] Listening on http://${BIND_HOST}:${port} (mode=${mode}, pollMs=${pollIntervalMs})`
    );
    console.log(
      `[kuma-bridge] Endpoints: GET /health, GET /status, GET /events (SSE)`
    );
  });
}

main();
