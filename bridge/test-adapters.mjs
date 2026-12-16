#!/usr/bin/env node
/**
 * Automated verification suite for Kuma Command Center OpenClaw/Hermes adapters & bridge.
 * Uses only Node.js standard library.
 *
 * Run:
 *   node bridge/test-adapters.mjs
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import { mapStatusSynonym, extractRawAgents, mapToTeamRoster } from "./normalize.mjs";
import { validateSourceUrl, parseJsonOrJsonl } from "./adapters/source-adapter.mjs";
import { OpenClawAdapter } from "./adapters/openclaw.mjs";
import { HermesAdapter } from "./adapters/hermes.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FIXTURES_DIR = path.join(__dirname, "fixtures");
const ALLOWED_KEYS = new Set(["id", "name", "team", "role", "status", "task", "model", "updatedAt"]);

let passed = 0;
async function test(name, fn) {
  await fn();
  passed += 1;
  console.log(`  [PASS] ${name}`);
}

function assertStrictWhitelist(agent) {
  const keys = Object.keys(agent);
  for (const k of keys) {
    assert.ok(ALLOWED_KEYS.has(k), `Unexpected non-whitelist field: ${k}`);
  }
  const serialized = JSON.stringify(agent);
  assert.ok(!serialized.includes("DUMMY_"), "Dummy secret value leaked!");
  assert.ok(!serialized.includes("secret"), "Secret key leaked!");
  assert.ok(!serialized.includes("apiKey"), "apiKey leaked!");
  assert.ok(!serialized.includes("password"), "password leaked!");
}

async function run() {
  console.log("=== Kuma Command Center Adapter & Bridge Tests ===");

  // 1. Status synonym mapping
  await test("Status synonyms map accurately and unknown maps to idle", () => {
    assert.equal(mapStatusSynonym("running"), "working");
    assert.equal(mapStatusSynonym("busy"), "working");
    assert.equal(mapStatusSynonym("active"), "working");
    assert.equal(mapStatusSynonym("queued"), "idle");
    assert.equal(mapStatusSynonym("waiting"), "idle");
    assert.equal(mapStatusSynonym("pending"), "idle");
    assert.equal(mapStatusSynonym("success"), "done");
    assert.equal(mapStatusSynonym("completed"), "done");
    assert.equal(mapStatusSynonym("finished"), "done");
    assert.equal(mapStatusSynonym("failed"), "error");
    assert.equal(mapStatusSynonym("crashed"), "error");
    assert.equal(mapStatusSynonym("totally_unknown_xyz"), "idle");
  });

  // 2. OpenClaw fixture ({agents:[...]}, aliases, secrets stripped, fixed 5 roster)
  await test("OpenClaw fixture normalizes aliases, strips secrets, ignores rogue agents, fills missing slot", async () => {
    const adapter = new OpenClawAdapter({
      file: { path: path.join(FIXTURES_DIR, "openclaw-sample.json") },
    });
    const list = await adapter.poll();
    assert.equal(list.length, 5, "OpenClaw roster must always have 5 agents");
    list.forEach(assertStrictWhitelist);

    const byId = new Map(list.map((a) => [a.id, a]));
    assert.equal(byId.get("openclaw-1").status, "working");
    assert.equal(byId.get("openclaw-1").task, "2분기 매장 자동화 기획안 작성 중");
    assert.equal(byId.get("openclaw-1").model, "qwen3:8b");
    assert.equal(byId.get("openclaw-2").status, "done");
    assert.equal(byId.get("openclaw-2").model, "qwen3:14b");
    assert.equal(byId.get("openclaw-3").status, "idle");
    assert.equal(byId.get("openclaw-4").status, "error");
    // Missing openclaw-5
    assert.equal(byId.get("openclaw-5").status, "idle");
    assert.ok(byId.get("openclaw-5").task.includes("상태 없음"));
    // Rogue openclaw-99 ignored
    assert.equal(byId.has("openclaw-99"), false);
  });

  // 3. Hermes ID-map fixture + JSONL fixture
  await test("Hermes ID-map fixture & JSONL partial-line fixture parse cleanly into 6-agent roster", async () => {
    const mapAdapter = new HermesAdapter({
      file: { path: path.join(FIXTURES_DIR, "hermes-map.json") },
    });
    const mapList = await mapAdapter.poll();
    assert.equal(mapList.length, 6, "Hermes roster must always have 6 agents");
    mapList.forEach(assertStrictWhitelist);
    const mapById = new Map(mapList.map((a) => [a.id, a]));
    assert.equal(mapById.get("hermes-1").status, "working");
    assert.equal(mapById.get("hermes-2").status, "error");
    assert.equal(mapById.get("hermes-3").status, "done");
    assert.equal(mapById.get("hermes-4").status, "idle"); // unknown_mystery_state -> idle
    assert.equal(mapById.get("hermes-5").status, "idle");
    assert.ok(mapById.get("hermes-5").task.includes("상태 없음"));

    const jsonlAdapter = new HermesAdapter({
      file: { path: path.join(FIXTURES_DIR, "hermes-events.jsonl") },
    });
    const jsonlList = await jsonlAdapter.poll();
    assert.equal(jsonlList.length, 6);
    jsonlList.forEach(assertStrictWhitelist);
    const jlById = new Map(jsonlList.map((a) => [a.id, a]));
    assert.equal(jlById.get("hermes-1").status, "done"); // later JSONL line overrides earlier running line
    assert.equal(jlById.get("hermes-1").task, "JSONL 최종 요약 완료");
    assert.equal(jlById.get("hermes-5").status, "idle");
  });

  // 4. Broken JSON resilience (preserves last known good state)
  await test("Broken JSON file keeps last known good state and reports parse_error", async () => {
    const tmpFile = path.join(os.tmpdir(), `kuma-broken-test-${Date.now()}.json`);
    fs.copyFileSync(path.join(FIXTURES_DIR, "openclaw-sample.json"), tmpFile);

    const adapter = new OpenClawAdapter({ file: { path: tmpFile } });
    const good = await adapter.poll();
    assert.equal(adapter.getHealth().connected, true);
    assert.equal(good.find((a) => a.id === "openclaw-1").status, "working");

    // Overwrite with broken JSON
    await new Promise((r) => setTimeout(r, 30));
    fs.copyFileSync(path.join(FIXTURES_DIR, "broken.json"), tmpFile);
    const afterBroken = await adapter.poll();
    assert.equal(adapter.getHealth().connected, false);
    assert.equal(adapter.getHealth().lastError, "parse_error");
    // Last known good state preserved!
    assert.equal(afterBroken.find((a) => a.id === "openclaw-1").status, "working");
    fs.rmSync(tmpFile, { force: true });
  });

  // 5. URL security validation
  await test("URL validator enforces loopback-only and blocks embedded credentials", () => {
    assert.equal(validateSourceUrl("http://127.0.0.1:9001/status").ok, true);
    assert.equal(validateSourceUrl("http://localhost:9002/status").ok, true);
    assert.equal(validateSourceUrl("http://user:pass@127.0.0.1:9001/status").error, "credentials_in_url");
    assert.equal(validateSourceUrl("https://evil.example.com/status").error, "non_loopback_blocked");
    assert.equal(validateSourceUrl("file:///etc/passwd").error, "invalid_protocol");
  });

  // 6. CLI adapter (execFile with array args, no shell)
  await test("CLI adapter executes binary via execFile with array args and parses stdout JSON", async () => {
    const adapter = new OpenClawAdapter({
      cli: {
        bin: process.execPath,
        args: ["-e", 'console.log(JSON.stringify({agents:[{id:"openclaw-3",state:"busy",currentTask:"CLI 실행 테스트",model:"qwen3:8b",secret:"DUMMY_CLI_SECRET"}]}))'],
      },
    });
    const list = await adapter.poll();
    assert.equal(adapter.getHealth().sourceType, "cli");
    assert.equal(adapter.getHealth().connected, true);
    list.forEach(assertStrictWhitelist);
    assert.equal(list.find((a) => a.id === "openclaw-3").status, "working");
    assert.equal(list.find((a) => a.id === "openclaw-3").task, "CLI 실행 테스트");
  });

  // 7. Stale detection
  await test("Stale detection flags source and annotates task after staleAfterMs", async () => {
    const adapter = new OpenClawAdapter({
      staleAfterMs: 2000,
      file: { path: path.join(FIXTURES_DIR, "openclaw-sample.json") },
    });
    const t0 = 1_700_000_000_000;
    await adapter.poll(t0);
    assert.equal(adapter.getHealth(t0 + 500).stale, false);
    assert.equal(adapter.getHealth(t0 + 3000).stale, true);
    const staleAgents = adapter.getAgents(t0 + 3000);
    assert.ok(staleAgents.find((a) => a.id === "openclaw-1").task.startsWith("[오래된 상태]"));
  });

  // 8. HTTP source polling + failure backoff + recovery
  await test("HTTP adapter polls loopback server, backs off on HTTP 500, and recovers on HTTP 200", async () => {
    let failMode = false;
    const upstream = http.createServer((req, res) => {
      if (failMode) {
        res.writeHead(500, { "Content-Type": "text/plain" });
        res.end("upstream error with DUMMY_BODY_SECRET");
        return;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify({
          data: [
            {
              id: "hermes-1",
              phase: "running",
              activity: "HTTP 폴링 정상 수신",
              modelName: "qwen3:8b",
              token: "DUMMY_HTTP_TOKEN",
            },
          ],
        })
      );
    });

    await new Promise((r) => upstream.listen(0, "127.0.0.1", r));
    const port = upstream.address().port;

    try {
      const adapter = new HermesAdapter({
        http: { url: `http://127.0.0.1:${port}/status` },
      });

      const t0 = Date.now();
      const first = await adapter.poll(t0);
      assert.equal(adapter.getHealth(t0).connected, true);
      assert.equal(first.find((a) => a.id === "hermes-1").status, "working");
      first.forEach(assertStrictWhitelist);

      // Trigger HTTP 500 failure
      failMode = true;
      await adapter.poll(t0 + 100);
      const hFail = adapter.getHealth(t0 + 100);
      assert.equal(hFail.connected, false);
      assert.equal(hFail.lastError, "http_500");
      assert.ok(!JSON.stringify(hFail).includes("DUMMY_BODY_SECRET"));
      assert.ok(!JSON.stringify(hFail).includes(`127.0.0.1:${port}`), "Health must not expose full URL");

      // During backoff window (t0 + 200 < nextRetryAtMs), poll should skip without hitting server
      failMode = false;
      await adapter.poll(t0 + 200);
      assert.equal(adapter.getHealth(t0 + 200).connected, false, "Should still be in backoff window");

      // After backoff window elapses (> 1000ms), adapter recovers automatically
      await adapter.poll(t0 + 1500);
      assert.equal(adapter.getHealth(t0 + 1500).connected, true);
      assert.equal(adapter.getHealth(t0 + 1500).lastError, null);
    } finally {
      upstream.close();
    }
  });

  // 9. Full live bridge integration test (fixtures -> /health, /status, SSE snapshot & diff-only status)
  await test("Live bridge serves 11 agents on /status, secret-free /health, and diff-only SSE status events", async () => {
    const tmpOc = path.join(os.tmpdir(), `kuma-bridge-oc-${Date.now()}.json`);
    fs.copyFileSync(path.join(FIXTURES_DIR, "openclaw-sample.json"), tmpOc);
    const bridgePort = 8793;

    const proc = spawn(
      process.execPath,
      [
        path.join(__dirname, "bridge.mjs"),
        "--port",
        String(bridgePort),
        "--poll-ms",
        "400",
        "--openclaw-file",
        tmpOc,
        "--hermes-file",
        path.join(FIXTURES_DIR, "hermes-events.jsonl"),
      ],
      { stdio: ["ignore", "pipe", "pipe"] }
    );

    await new Promise((r) => setTimeout(r, 700));

    try {
      // Check /health
      const hRes = await fetch(`http://127.0.0.1:${bridgePort}/health`);
      const health = await hRes.json();
      assert.equal(health.ok, true);
      assert.equal(health.sourceState, "live");
      assert.equal(health.adapters.openclaw.sourceType, "file");
      assert.equal(health.adapters.openclaw.connected, true);
      assert.equal(health.adapters.hermes.sourceType, "file");
      assert.equal(health.adapters.hermes.connected, true);
      assert.ok(!JSON.stringify(health).includes(tmpOc), "/health must not expose file paths");

      // Check /status (exact 11 agents, zero secrets)
      const sRes = await fetch(`http://127.0.0.1:${bridgePort}/status`);
      const statusText = await sRes.text();
      assert.ok(!statusText.includes("DUMMY_"));
      const statusJson = JSON.parse(statusText);
      assert.equal(statusJson.agents.length, 11);
      statusJson.agents.forEach(assertStrictWhitelist);

      // Connect SSE and verify snapshot + diff-only status event on single agent change
      const sseEvents = [];
      const sseController = new AbortController();
      const sseReq = fetch(`http://127.0.0.1:${bridgePort}/events`, { signal: sseController.signal }).then(async (res) => {
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = "";
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          const frames = buf.split("\n\n");
          buf = frames.pop() || "";
          for (const frame of frames) {
            const evMatch = frame.match(/^event:\s*(.+)$/m);
            const dataMatch = frame.match(/^data:\s*(.+)$/m);
            if (evMatch && dataMatch) {
              sseEvents.push({ event: evMatch[1].trim(), data: JSON.parse(dataMatch[1]) });
            }
          }
        }
      }).catch(() => {});

      // Wait for initial snapshot + 1 unchanged poll cycle
      await new Promise((r) => setTimeout(r, 600));
      assert.equal(sseEvents.filter((e) => e.event === "snapshot").length, 1);
      assert.equal(sseEvents.filter((e) => e.event === "status").length, 0, "Unchanged poll must emit 0 status events");

      // Mutate ONLY openclaw-1 in tmpOc file -> expect exactly 1 SSE status event
      const mutated = JSON.parse(fs.readFileSync(tmpOc, "utf8"));
      mutated.agents[0].state = "completed";
      mutated.agents[0].currentTask = "2분기 기획안 최종 완료";
      fs.writeFileSync(tmpOc, JSON.stringify(mutated));

      await new Promise((r) => setTimeout(r, 800));
      const statusEvents = sseEvents.filter((e) => e.event === "status");
      assert.equal(statusEvents.length, 1, "Only the 1 changed agent should emit a status event");
      assert.equal(statusEvents[0].data.agent.id, "openclaw-1");
      assert.equal(statusEvents[0].data.agent.status, "done");
      assertStrictWhitelist(statusEvents[0].data.agent);

      sseController.abort();
      await sseReq;
    } finally {
      proc.kill("SIGTERM");
      fs.rmSync(tmpOc, { force: true });
    }
  });

  // 10. OpenClaw CLI fixture (main/ops/dev/qa/release + string/object model + secret stripping)
  await test("OpenClaw CLI agents list maps main/ops/dev/qa/release to OpenClaw-1..5 with real names & object models", async () => {
    const fixturePath = path.join(FIXTURES_DIR, "openclaw-cli-agents.json");
    const adapter = new OpenClawAdapter({
      cli: {
        bin: process.execPath,
        args: ["-e", `process.stdout.write(require("fs").readFileSync(${JSON.stringify(fixturePath)}, "utf8"))`],
      },
    });
    const list = await adapter.poll();
    assert.equal(adapter.getHealth().connected, true);
    assert.equal(list.length, 5);
    list.forEach(assertStrictWhitelist);

    assert.deepEqual(
      list.map((a) => [a.id, a.name, a.model, a.status]),
      [
        ["openclaw-1", "main", "qwen3:8b", "idle"],
        ["openclaw-2", "ops", "qwen3:8b", "idle"],
        ["openclaw-3", "dev", "qwen3:14b", "working"],
        ["openclaw-4", "qa", "qwen3:8b", "idle"],
        ["openclaw-5", "release", "qwen3:8b", "idle"],
      ]
    );
    assert.equal(list[0].task, "에이전트 확인됨");
    assert.equal(list[2].task, "로컬 어댑터 패치 작업 중");
  });

  // 11. Hermes CLI exact Profile Model Gateway table & bullet list (with ANSI codes)
  await test("Hermes CLI parses Profile Model Gateway table (Main (default) -> Main, qwen3:8b, running->working) and bullet list", async () => {
    const tableFixture = path.join(FIXTURES_DIR, "hermes-profile-table.txt");
    const tableAdapter = new HermesAdapter({
      cli: {
        bin: process.execPath,
        args: ["-e", `process.stdout.write(require("fs").readFileSync(${JSON.stringify(tableFixture)}, "utf8"))`],
      },
    });
    const tableList = await tableAdapter.poll();
    assert.equal(tableAdapter.getHealth().connected, true);
    assert.equal(tableList.length, 6);
    tableList.forEach(assertStrictWhitelist);

    assert.deepEqual(
      tableList.map((a) => [a.id, a.name, a.model, a.status]),
      [
        ["hermes-1", "Main", "qwen3:8b", "working"],
        ["hermes-2", "dev", "qwen3:8b", "working"],
        ["hermes-3", "qa", "qwen3:8b", "working"],
        ["hermes-4", "release", "qwen3:8b", "working"],
        ["hermes-5", "research", "qwen3:8b", "working"],
        ["hermes-6", "store", "qwen3:8b", "working"],
      ]
    );
    assert.ok(!tableList[0].name.includes("default"), "(default) must not pollute Main profile name");
    assert.ok(tableList[0].task.includes("기본 프로필"), "Main (default) should note 기본 프로필 in task/detail");

    // Bullet list without model/status
    const listFixture = path.join(FIXTURES_DIR, "hermes-profile-list.txt");
    const listAdapter = new HermesAdapter({
      cli: {
        bin: process.execPath,
        args: ["-e", `process.stdout.write(require("fs").readFileSync(${JSON.stringify(listFixture)}, "utf8"))`],
      },
    });
    const bulletList = await listAdapter.poll();
    assert.equal(listAdapter.getHealth().connected, true);
    assert.deepEqual(
      bulletList.map((a) => [a.id, a.name, a.model, a.status]),
      [
        ["hermes-1", "Main", "", "idle"],
        ["hermes-2", "dev", "", "idle"],
        ["hermes-3", "qa", "", "idle"],
        ["hermes-4", "release", "", "idle"],
        ["hermes-5", "research", "", "idle"],
        ["hermes-6", "store", "", "idle"],
      ]
    );
    assert.equal(bulletList[0].task, "프로필 확인됨");
  });

  // 12. Custom alias & order override test
  await test("Custom aliases and order override default OpenClaw/Hermes slot mappings", async () => {
    const ocFixture = path.join(FIXTURES_DIR, "openclaw-cli-agents.json");
    const ocAdapter = new OpenClawAdapter({
      file: { path: ocFixture },
      aliases: { release: "openclaw-1", main: "openclaw-5" },
    });
    const ocList = await ocAdapter.poll();
    assert.equal(ocList[0].name, "release");
    assert.equal(ocList[4].name, "main");

    const hmFixture = path.join(FIXTURES_DIR, "hermes-profile-table.txt");
    const hmAdapter = new HermesAdapter({
      file: { path: hmFixture },
      order: ["store", "research", "release", "qa", "dev", "Main"],
    });
    const hmList = await hmAdapter.poll();
    assert.deepEqual(
      hmList.map((a) => a.name),
      ["store", "research", "release", "qa", "dev", "Main"]
    );
  });

  // 13. Full live bridge with OpenClaw CLI JSON + Hermes CLI text table
  await test("Live bridge with OpenClaw CLI JSON + Hermes CLI text table returns 11 real names, models, and both connected", async () => {
    const bridgePort = 8794;
    const ocFixture = path.join(FIXTURES_DIR, "openclaw-cli-agents.json");
    const hmFixture = path.join(FIXTURES_DIR, "hermes-profile-table.txt");

    const proc = spawn(process.execPath, [path.join(__dirname, "bridge.mjs"), "--port", String(bridgePort), "--poll-ms", "1000"], {
      env: {
        ...process.env,
        KUMA_OPENCLAW_CLI_BIN: process.execPath,
        KUMA_OPENCLAW_CLI_ARGS: JSON.stringify(["-e", `process.stdout.write(require("fs").readFileSync(${JSON.stringify(ocFixture)}, "utf8"))`]),
        KUMA_HERMES_CLI_BIN: process.execPath,
        KUMA_HERMES_CLI_ARGS: JSON.stringify(["-e", `process.stdout.write(require("fs").readFileSync(${JSON.stringify(hmFixture)}, "utf8"))`]),
      },
      stdio: ["ignore", "pipe", "pipe"],
    });

    await new Promise((r) => setTimeout(r, 800));

    try {
      const hRes = await fetch(`http://127.0.0.1:${bridgePort}/health`);
      const health = await hRes.json();
      assert.equal(health.ok, true);
      assert.equal(health.sourceState, "live");
      assert.equal(health.adapters.openclaw.sourceType, "cli");
      assert.equal(health.adapters.openclaw.connected, true);
      assert.equal(health.adapters.hermes.sourceType, "cli");
      assert.equal(health.adapters.hermes.connected, true);

      const sRes = await fetch(`http://127.0.0.1:${bridgePort}/status`);
      const statusText = await sRes.text();
      assert.ok(!statusText.includes("DUMMY_"));
      const statusJson = JSON.parse(statusText);
      assert.equal(statusJson.agents.length, 11);
      statusJson.agents.forEach(assertStrictWhitelist);

      assert.deepEqual(
        statusJson.agents.map((a) => a.name),
        ["main", "ops", "dev", "qa", "release", "Main", "dev", "qa", "release", "research", "store"]
      );
      assert.ok(statusJson.agents.every((a) => a.model && a.model.startsWith("qwen3:")));
    } finally {
      proc.kill("SIGTERM");
    }
  });

  console.log(`\nALL ${passed} TESTS PASSED!`);
}

run().catch((err) => {
  console.error("TEST FAILED:", err);
  process.exit(1);
});
