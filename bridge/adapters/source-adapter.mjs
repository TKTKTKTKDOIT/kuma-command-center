import fs from "node:fs";
import { execFile } from "node:child_process";
import { extractRawAgents, mapToTeamRoster, cleanString } from "../normalize.mjs";

const DEFAULT_TIMEOUT_MS = 3000;
const DEFAULT_MAX_BYTES = 512 * 1024; // 512 KB
const DEFAULT_STALE_MS = 60000;
const BACKOFF_BASE_MS = 1000;
const BACKOFF_MAX_MS = 30000;

// Strip ANSI CSI & OSC escape sequences
export function stripAnsi(text) {
  if (typeof text !== "string") return "";
  return text
    .replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "")
    .replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g, "");
}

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
 */
export function parseJsonOrJsonl(text, team) {
  const trimmed = typeof text === "string" ? text.trim() : "";
  if (!trimmed) {
    throw new Error("empty_payload");
  }

  try {
    const parsed = JSON.parse(trimmed);
    return extractRawAgents(parsed, team);
  } catch {
    // Fall through to JSONL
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

function isDividerLine(line) {
  return /^[\s|+\-_=─━═┌┐└┘├┤┬┴┼·]+$/.test(line);
}

function isNoiseLine(line) {
  const lower = line.toLowerCase();
  if (!lower) return true;
  if (isDividerLine(line)) return true;
  // Common CLI headers/footers/hints
  if (/^(available\s+)?profiles?\s*(\(\d+\))?:?$/i.test(lower)) return true;
  if (/^(total|count|found)\b.*profiles?/i.test(lower)) return true;
  if (/^total:\s*\d+/i.test(lower)) return true;
  if (/^(no\s+profiles|use\s+['"`]?hermes|tip:|hint:|note:|run\s+)/i.test(lower)) return true;
  if (/^\*\s*=.*(active|current|default)/i.test(lower)) return true;
  return false;
}

function splitTableCells(line, mode) {
  if (mode === "pipe") {
    const trimmed = line.replace(/^\s*\|\s*/, "").replace(/\s*\|\s*$/, "");
    return trimmed.split(/\s*\|\s*/).map((c) => c.trim());
  }
  if (mode === "single") {
    // Strip parenthetical annotations like (default) or (active) before whitespace split
    const noParens = line.replace(/\s*\([^)]*\)/g, "").trim();
    return noParens.split(/\s+/).map((c) => c.trim());
  }
  return line.trim().split(/\s{2,}|\t+/).map((c) => c.trim());
}

const KNOWN_HEADER_WORDS = new Set([
  "name", "profile", "profilename", "agent", "id",
  "model", "modelname", "llm",
  "status", "state", "phase", "gateway",
  "task", "activity", "description", "desc", "notes",
  "role", "job",
]);

function detectTableHeader(line) {
  let mode = line.includes("|") ? "pipe" : "multi";
  let cells = splitTableCells(line, mode);

  if (cells.length < 2 && mode === "multi") {
    const singleCells = line.trim().split(/\s+/);
    const lowerSingle = singleCells.map((c) => c.toLowerCase().replace(/[^a-z0-9_]/g, ""));
    if (singleCells.length >= 2 && lowerSingle.every((c) => KNOWN_HEADER_WORDS.has(c))) {
      mode = "single";
      cells = singleCells;
    } else {
      return null;
    }
  }

  const lowerCells = cells.map((c) => c.toLowerCase().replace(/[^a-z0-9_]/g, ""));
  const nameIdx = lowerCells.findIndex((c) => c === "name" || c === "profile" || c === "profilename" || c === "agent" || c === "id");
  if (nameIdx === -1) return null;

  const modelIdx = lowerCells.findIndex((c) => c === "model" || c === "modelname" || c === "llm");
  const statusIdx = lowerCells.findIndex((c) => c === "status" || c === "state" || c === "phase" || c === "gateway");
  const taskIdx = lowerCells.findIndex((c) => c === "task" || c === "activity" || c === "description" || c === "desc" || c === "notes");
  const roleIdx = lowerCells.findIndex((c) => c === "role" || c === "job");

  if (mode !== "pipe" && modelIdx === -1 && statusIdx === -1 && taskIdx === -1 && roleIdx === -1) {
    return null;
  }

  const statusHeaderName = statusIdx !== -1 ? cells[statusIdx] : "";
  return { mode, nameIdx, modelIdx, statusIdx, taskIdx, roleIdx, statusHeaderName };
}

function cleanProfileName(raw) {
  if (!raw || typeof raw !== "string") return "";
  let s = raw.trim();
  s = s.replace(/^(?:[-*•▸▹►→✓✔>]+|\d+[.)])\s+/, "").trim();
  s = s.replace(/^\*\s*/, "").trim();
  s = s.replace(/\s*[\(\[][^)\]]*[\)\]]\s*$/, "").trim();
  return cleanString(s, 40, "");
}

function parseKeyValueLine(line) {
  const pairs = {};
  const re = /([a-zA-Z_][a-zA-Z0-9_-]*)=("([^"]*)"|'([^']*)'|(\S+))/g;
  let match;
  let count = 0;
  while ((match = re.exec(line)) !== null) {
    const key = match[1].toLowerCase();
    const val = match[3] ?? match[4] ?? match[5] ?? "";
    pairs[key] = val;
    count += 1;
  }
  if (count === 0) return null;

  const name = cleanProfileName(pairs.name || pairs.profile || pairs.id || pairs.agent || "");
  if (!name) return null;
  const rec = { id: name, name };
  if (pairs.model || pairs.modelname || pairs.llm) rec.model = pairs.model || pairs.modelname || pairs.llm;
  if (pairs.status || pairs.state || pairs.phase || pairs.gateway) {
    rec.status = pairs.status || pairs.state || pairs.phase || pairs.gateway;
  }
  if (pairs.task || pairs.activity || pairs.description) rec.task = pairs.task || pairs.activity || pairs.description;
  if (pairs.role || pairs.job) rec.role = pairs.role || pairs.job;
  return rec;
}

/**
 * Parses plain-text CLI output (e.g. `hermes profile list`) into candidate agent records.
 * Handles:
 * - ANSI escape codes
 * - Table format (header row + dividers, pipe-delimited, multi-space, or single-space columns like `Profile Model Gateway`)
 * - `(default)` annotations (removed from profile name, preserved honestly in task/detail)
 * - key=value lines
 * - Bullet / numbered lists / one profile per line
 */
export function parseTextProfileList(rawText) {
  const stripped = stripAnsi(rawText || "");
  const lines = stripped.split(/\r?\n/).map((l) => l.trimEnd());
  const candidates = [];
  const seen = new Set();

  let tableSpec = null;

  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim();
    if (!trimmed) continue;

    if (!tableSpec) {
      const detected = detectTableHeader(trimmed);
      if (detected) {
        tableSpec = detected;
        continue;
      }
    }

    if (isNoiseLine(trimmed)) continue;

    if (tableSpec) {
      const isDefaultProfile = /\(default\)/i.test(trimmed);
      const cells = splitTableCells(trimmed, tableSpec.mode);
      const rawName = cells[tableSpec.nameIdx] || "";
      const name = cleanProfileName(rawName);
      if (!name || seen.has(name.toLowerCase())) continue;
      seen.add(name.toLowerCase());

      const rec = { id: name, name };
      if (tableSpec.modelIdx !== -1 && cells[tableSpec.modelIdx] && cells[tableSpec.modelIdx] !== "-") {
        rec.model = cells[tableSpec.modelIdx];
      }
      let rawStatus = "";
      if (tableSpec.statusIdx !== -1 && cells[tableSpec.statusIdx] && cells[tableSpec.statusIdx] !== "-") {
        rawStatus = cells[tableSpec.statusIdx];
        rec.status = rawStatus;
      }
      if (tableSpec.taskIdx !== -1 && cells[tableSpec.taskIdx] && cells[tableSpec.taskIdx] !== "-") {
        rec.task = isDefaultProfile ? `기본 프로필 · ${cells[tableSpec.taskIdx]}` : cells[tableSpec.taskIdx];
      } else if (isDefaultProfile || rawStatus) {
        const parts = [];
        if (isDefaultProfile) parts.push("기본 프로필");
        if (rawStatus) {
          const colLabel = tableSpec.statusHeaderName || "상태";
          parts.push(`${colLabel} ${rawStatus}`);
        }
        rec.task = parts.join(" · ");
      }
      if (tableSpec.roleIdx !== -1 && cells[tableSpec.roleIdx] && cells[tableSpec.roleIdx] !== "-") {
        rec.role = cells[tableSpec.roleIdx];
      }
      candidates.push(rec);
      continue;
    }

    // Try key=value format
    if (trimmed.includes("=")) {
      const kv = parseKeyValueLine(trimmed);
      if (kv && !seen.has(kv.name.toLowerCase())) {
        seen.add(kv.name.toLowerCase());
        candidates.push(kv);
        continue;
      }
    }

    // Bullet / numbered / single-profile-per-line
    // Strip leading markers first
    const cleanedLine = trimmed.replace(/^(?:[-*•▸▹►→✓✔>]+|\d+[.)])\s+/, "").trim();
    if (!cleanedLine) continue;

    // Check for "name - description" or "name: description" or "name  model"
    let rawNamePart = cleanedLine;
    let extraTask = "";
    let extraModel = "";

    const kvModelMatch = cleanedLine.match(/\bmodel=([^\s,)]+)/i);
    if (kvModelMatch) extraModel = kvModelMatch[1];

    const sepMatch = cleanedLine.match(/^([^\s:()]+)(?:\s*\(([^)]+)\))?(?:\s*(?::|\s-\s|\t|\s{2,})\s*(.+))?$/);
    if (sepMatch) {
      rawNamePart = sepMatch[1];
      const paren = sepMatch[2] || "";
      const rest = (sepMatch[3] || "").trim();
      if (rest && !kvModelMatch) {
        // Avoid treating status/active tags as fake tasks if very short, otherwise keep as task/description
        extraTask = rest;
      }
      if (paren && !extraModel && /[/:]/.test(paren)) {
        extraModel = paren;
      }
    }

    const name = cleanProfileName(rawNamePart);
    if (!name || seen.has(name.toLowerCase())) continue;
    // Skip accidental lone punctuation or numeric-only noise
    if (/^[^a-zA-Z0-9가-힣]+$/.test(name)) continue;

    seen.add(name.toLowerCase());
    const rec = { id: name, name };
    if (extraModel) rec.model = extraModel;
    if (extraTask) rec.task = extraTask;
    candidates.push(rec);
  }

  return candidates;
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
    this.aliases = config.aliases || null;
    this.order = Array.isArray(config.order) ? config.order : null;
    this.allowTextFallback = config.allowTextFallback !== undefined ? Boolean(config.allowTextFallback) : team === "hermes";

    this.httpCfg = config.http && config.http.url ? config.http : null;
    this.fileCfg = config.file && config.file.path ? config.file : null;
    this.cliCfg = config.cli && config.cli.bin ? config.cli : null;

    if (this.httpCfg) this.sourceType = "http";
    else if (this.fileCfg) this.sourceType = "file";
    else if (this.cliCfg) this.sourceType = "cli";
    else this.sourceType = "none";

    // Runtime telemetry (never stores secrets, full URLs, or response bodies)
    this.connected = false;
    this.lastSuccessAtMs = null;
    this.lastError = this.sourceType === "none" ? "not_configured" : null;
    this.consecutiveFailures = 0;
    this.nextRetryAtMs = 0;
    this.lastRawCandidates = [];
    this.lastParsedFromText = false;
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
    return mapToTeamRoster(this.lastRawCandidates, this.team, {
      stale,
      missingTask,
      aliases: this.aliases,
      order: this.order,
      allowSequential: this.lastParsedFromText || (this.team === "hermes" && this.sourceType === "cli"),
      presentFallbackTask: this.team === "hermes" ? "프로필 확인됨" : "에이전트 확인됨",
    });
  }

  recordSuccess(candidates, nowMs = Date.now(), fromText = false) {
    this.lastRawCandidates = Array.isArray(candidates) ? candidates : [];
    this.lastParsedFromText = Boolean(fromText);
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

    if ((this.sourceType === "http" || this.sourceType === "cli") && nowMs < this.nextRetryAtMs) {
      return this.getAgents(nowMs);
    }

    if (this.sourceType === "http") await this.pollHttp(nowMs);
    else if (this.sourceType === "file") this.pollFile(nowMs);
    else if (this.sourceType === "cli") await this.pollCli(nowMs);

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

      this.recordSuccess(candidates, nowMs, false);
    } catch (err) {
      if (err && err.name === "AbortError") this.recordFailure("timeout", nowMs);
      else this.recordFailure("network_error", nowMs);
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

    if (stat.mtimeMs === this.lastFileMtimeMs && stat.size === this.lastFileSize && this.lastSuccessAtMs !== null) {
      return;
    }

    try {
      const text = fs.readFileSync(filePath, "utf8");
      let candidates;
      let fromText = false;
      try {
        candidates = parseJsonOrJsonl(text, this.team);
      } catch (jsonErr) {
        // Only fall back to text parser for .txt files (keep broken .json strict!)
        if (this.allowTextFallback && /\.txt$/i.test(filePath)) {
          candidates = parseTextProfileList(text);
          if (candidates.length === 0) throw jsonErr;
          fromText = true;
        } else {
          throw jsonErr;
        }
      }
      this.lastFileMtimeMs = stat.mtimeMs;
      this.lastFileSize = stat.size;
      this.recordSuccess(candidates, nowMs, fromText);
    } catch {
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
      let fromText = false;
      try {
        candidates = parseJsonOrJsonl(stdout, this.team);
      } catch {
        if (this.allowTextFallback) {
          candidates = parseTextProfileList(stdout);
          if (candidates.length === 0) {
            this.recordFailure("parse_error", nowMs);
            return;
          }
          fromText = true;
        } else {
          this.recordFailure("parse_error", nowMs);
          return;
        }
      }
      this.recordSuccess(candidates, nowMs, fromText);
    } catch (err) {
      if (err && err.killed) this.recordFailure("cli_timeout", nowMs);
      else if (err && err.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") this.recordFailure("output_too_large", nowMs);
      else this.recordFailure("cli_error", nowMs);
    }
  }
}
