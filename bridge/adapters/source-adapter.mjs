import fs from "node:fs";
import { execFile } from "node:child_process";
import { extractRawAgents, mapToTeamRoster } from "../normalize.mjs";

const DEFAULT_TIMEOUT_MS = 3000;
const DEFAULT_MAX_BYTES = 512 * 1024; // 512 KB
const DEFAULT_STALE_MS = 60000;
const BACKOFF_BASE_MS = 1000;
const BACKOFF_MAX_MS = 30000;

/**
 * Validates HTTP source URLs:
 * - Loopback only (127.0.0.1 / localhost) unless explicitly allowed (default false).
 * - Strictly rejects embedded credentials (user:pass@).
 */
export function validateSourceUrl(rawUrl, allowNonLoopback = false) {
  if (!rawUrl || typeof rawUrl !== "string") {
    return { ok: false, error: "invalid_url" };
  }
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, error: "invalid_url" };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return { ok: false, error: "invalid_protocol" };
  }

  // Strictly block embedded credentials (user:pass@host)
  if (parsed.username || parsed.password) {
    return { ok: false, error: "credentials_in_url" };
  }

  const host = parsed.hostname.toLowerCase();
  const isLoopback = host === "127.0.0.1" || host === "localhost" || host === "::1" || host === "[::1]";
  if (!allowNonLoopback && !isLoopback) {
    return { ok: false, error: "non_loopback_blocked" };
  }

  return { ok: true, url: parsed.toString() };
}

/**
 * Parses either standard JSON or JSONL (newline-delimited JSON).
 * For JSONL, merges lines sequentially so later lines override earlier entries for the same agent,
 * and tolerates a trailing incomplete/partial write line if at least one valid line parsed.
 */
export function parseJsonOrJsonl(text, team) {
  const trimmed = typeof text === "string" ? text.trim() : "";
  if (!trimmed) {
    throw new Error("empty_payload");
  }

  // Try standard single JSON document first
  try {
    const parsed = JSON.parse(trimmed);
    return extractRawAgents(parsed, team);
  } catch {
    // Fall through to JSONL parsing
  }

  const lines = trimmed.split(/\r?\n/);
  const mergedByKey = new Map();
  let validLineCount = 0;

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i].trim();
    if (!line) continue;
    try {
      const obj = JSON.parse(line);
      const items = extractRawAgents(obj, team);
      for (const item of items) {
        if (!item || typeof item !== "object") continue;
        const key = String(item.id || item.agentId || item.name || item.agentName || `line-${i}`).toLowerCase();
        const prev = mergedByKey.get(key) || {};
        mergedByKey.set(key, { ...prev, ...item });
      }
      validLineCount += 1;
    } catch {
      // Allow trailing partial line only if it's the last non-empty line and earlier lines parsed
      const isLastLine = i === lines.length - 1;
      if (!isLastLine) {
        throw new Error("parse_error");
      }
    }
  }

  if (validLineCount === 0) {
    throw new Error("parse_error");
  }
  return Array.from(mergedByKey.values());
}

function runExecFile(bin, args, timeoutMs, maxBuffer) {
  return new Promise((resolve, reject) => {
    execFile(
      bin,
      args,
      {
        shell: false,
        timeout: timeoutMs,
        maxBuffer,
        encoding: "utf8",
      },
      (err, stdout) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(stdout);
      }
    );
  });
}

/**
 * Unified Multi-Source Team Adapter (HTTP JSON / File JSON+JSONL / CLI execFile / None).
 * Priority: HTTP -> File -> CLI -> None.
 */
export class TeamStatusAdapter {
  constructor(team, config = {}) {
    this.team = team;
    this.staleAfterMs = Math.max(1000, Number(config.staleAfterMs || DEFAULT_STALE_MS));
    this.timeoutMs = Math.max(300, Number(config.timeoutMs || DEFAULT_TIMEOUT_MS));
    this.maxBytes = Math.max(4096, Number(config.maxBytes || DEFAULT_MAX_BYTES));

    this.httpCfg = config.http && config.http.url ? config.http : null;
    this.fileCfg = config.file && config.file.path ? config.file : null;
    this.cliCfg = config.cli && config.cli.bin ? config.cli : null;

    if (this.httpCfg) {
      this.sourceType = "http";
    } else if (this.fileCfg) {
      this.sourceType = "file";
    } else if (this.cliCfg) {
      this.sourceType = "cli";
    } else {
      this.sourceType = "none";
    }

    // Runtime telemetry (never stores secrets, full URLs, or response bodies)
    this.connected = false;
    this.lastSuccessAtMs = null;
    this.lastError = this.sourceType === "none" ? "not_configured" : null;
    this.consecutiveFailures = 0;
    this.nextRetryAtMs = 0;
    this.lastRawCandidates = [];
    this.lastFileMtimeMs = -1;
    this.lastFileSize = -1;
  }

  isStale(nowMs = Date.now()) {
    if (this.sourceType === "none") return false;
    if (this.lastSuccessAtMs === null) return false;
    return nowMs - this.lastSuccessAtMs > this.staleAfterMs;
  }

  getHealth(nowMs = Date.now()) {
    const stale = this.isStale(nowMs);
    return {
      team: this.team,
      sourceType: this.sourceType,
      connected: this.connected,
      stale,
      lastSuccessAt: this.lastSuccessAtMs ? new Date(this.lastSuccessAtMs).toISOString() : null,
      lastError: this.lastError,
    };
  }

  getAgents(nowMs = Date.now()) {
    const stale = this.isStale(nowMs);
    const missingTask =
      this.sourceType === "none"
        ? "상태 없음 · 소스 미연결"
        : !this.connected && this.lastSuccessAtMs === null
          ? "상태 없음 · 소스 연결 대기"
          : "상태 없음 · 소스 응답에 미포함";
    return mapToTeamRoster(this.lastRawCandidates, this.team, { stale, missingTask });
  }

  recordSuccess(candidates, nowMs = Date.now()) {
    this.lastRawCandidates = Array.isArray(candidates) ? candidates : [];
    this.connected = true;
    this.lastSuccessAtMs = nowMs;
    this.lastError = null;
    this.consecutiveFailures = 0;
    this.nextRetryAtMs = 0;
  }

  recordFailure(category, nowMs = Date.now()) {
    this.connected = false;
    this.lastError = category;
    this.consecutiveFailures += 1;
    const delay = Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * Math.pow(2, this.consecutiveFailures - 1));
    this.nextRetryAtMs = nowMs + delay;
  }

  async poll(nowMs = Date.now()) {
    if (this.sourceType === "none") {
      this.connected = false;
      this.lastError = "not_configured";
      return this.getAgents(nowMs);
    }

    // Respect exponential backoff for HTTP/CLI sources after failure
    if ((this.sourceType === "http" || this.sourceType === "cli") && nowMs < this.nextRetryAtMs) {
      return this.getAgents(nowMs);
    }

    if (this.sourceType === "http") {
      await this.pollHttp(nowMs);
    } else if (this.sourceType === "file") {
      this.pollFile(nowMs);
    } else if (this.sourceType === "cli") {
      await this.pollCli(nowMs);
    }

    return this.getAgents(nowMs);
  }

  async pollHttp(nowMs) {
    const validation = validateSourceUrl(this.httpCfg.url, Boolean(this.httpCfg.allowNonLoopback));
    if (!validation.ok) {
      this.recordFailure(validation.error, nowMs);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const headers = { Accept: "application/json, text/plain" };
      // Auth token is referenced ONLY by env var name; value is never logged or exposed
      if (this.httpCfg.authTokenEnv && typeof this.httpCfg.authTokenEnv === "string") {
        const tokenVal = process.env[this.httpCfg.authTokenEnv];
        if (tokenVal) {
          const headerName = this.httpCfg.authHeaderName || "Authorization";
          const scheme = this.httpCfg.authScheme !== undefined ? this.httpCfg.authScheme : "Bearer";
          headers[headerName] = scheme ? `${scheme} ${tokenVal}` : tokenVal;
        }
      }

      const res = await fetch(validation.url, {
        method: "GET",
        headers,
        signal: controller.signal,
      });

      if (!res.ok) {
        this.recordFailure(`http_${res.status}`, nowMs);
        return;
      }

      const contentLen = Number(res.headers.get("content-length") || "0");
      if (contentLen > this.maxBytes) {
        this.recordFailure("response_too_large", nowMs);
        return;
      }

      const text = await res.text();
      if (Buffer.byteLength(text, "utf8") > this.maxBytes) {
        this.recordFailure("response_too_large", nowMs);
        return;
      }

      let candidates;
      try {
        candidates = parseJsonOrJsonl(text, this.team);
      } catch {
        this.recordFailure("parse_error", nowMs);
        return;
      }

      this.recordSuccess(candidates, nowMs);
    } catch (err) {
      if (err && err.name === "AbortError") {
        this.recordFailure("timeout", nowMs);
      } else {
        this.recordFailure("network_error", nowMs);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  pollFile(nowMs) {
    const filePath = this.fileCfg.path;
    let stat;
    try {
      stat = fs.statSync(filePath);
    } catch {
      this.connected = false;
      this.lastError = "file_missing";
      return;
    }

    if (stat.size > this.maxBytes) {
      this.connected = false;
      this.lastError = "file_too_large";
      return;
    }

    // If file hasn't changed since last successful read, stay connected without re-parsing
    if (stat.mtimeMs === this.lastFileMtimeMs && stat.size === this.lastFileSize && this.lastSuccessAtMs !== null) {
      return;
    }

    try {
      const text = fs.readFileSync(filePath, "utf8");
      const candidates = parseJsonOrJsonl(text, this.team);
      this.lastFileMtimeMs = stat.mtimeMs;
      this.lastFileSize = stat.size;
      this.recordSuccess(candidates, nowMs);
    } catch {
      // Keep last known good candidates on partial write or broken JSON
      this.connected = false;
      this.lastError = "parse_error";
    }
  }

  async pollCli(nowMs) {
    const bin = this.cliCfg.bin;
    const args = this.cliCfg.args;
    if (typeof bin !== "string" || !bin.trim() || !Array.isArray(args) || !args.every((a) => typeof a === "string")) {
      this.recordFailure("invalid_cli_config", nowMs);
      return;
    }

    try {
      const stdout = await runExecFile(bin, args, this.timeoutMs, this.maxBytes);
      let candidates;
      try {
        candidates = parseJsonOrJsonl(stdout, this.team);
      } catch {
        this.recordFailure("parse_error", nowMs);
        return;
      }
      this.recordSuccess(candidates, nowMs);
    } catch (err) {
      if (err && err.killed) {
        this.recordFailure("cli_timeout", nowMs);
      } else if (err && err.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") {
        this.recordFailure("output_too_large", nowMs);
      } else {
        this.recordFailure("cli_error", nowMs);
      }
    }
  }
}
