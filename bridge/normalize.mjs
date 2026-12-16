/**
 * Strict Whitelist Normalizer & Fixed 11-Agent Roster Mapper
 * for Kuma Command Center Local Bridge.
 *
 * Security guarantees:
 * - Outputs ONLY the 8 whitelisted fields:
 *   id, name, team, role, status, task, model, updatedAt.
 * - Drops ALL unknown fields (token, apiKey, secret, password, authorization, etc.).
 * - Never logs raw payloads or unknown status strings.
 * - Always maintains the exact 11-agent roster (OpenClaw 5 + Hermes 6).
 */

export const ALLOWED_STATUSES = new Set(["working", "idle", "done", "error"]);
export const ALLOWED_TEAMS = new Set(["openclaw", "hermes"]);

export const FIELD_LIMITS = Object.freeze({
  id: 32,
  name: 40,
  role: 24,
  task: 140,
  model: 64,
  updatedAt: 40,
});

export const FIXED_ROSTER = Object.freeze({
  openclaw: Object.freeze([
    Object.freeze({ id: "openclaw-1", name: "OpenClaw-1", team: "openclaw", role: "기획" }),
    Object.freeze({ id: "openclaw-2", name: "OpenClaw-2", team: "openclaw", role: "개발" }),
    Object.freeze({ id: "openclaw-3", name: "OpenClaw-3", team: "openclaw", role: "디자인" }),
    Object.freeze({ id: "openclaw-4", name: "OpenClaw-4", team: "openclaw", role: "검수" }),
    Object.freeze({ id: "openclaw-5", name: "OpenClaw-5", team: "openclaw", role: "문서" }),
  ]),
  hermes: Object.freeze([
    Object.freeze({ id: "hermes-1", name: "Hermes-1", team: "hermes", role: "리서치" }),
    Object.freeze({ id: "hermes-2", name: "Hermes-2", team: "hermes", role: "자동화" }),
    Object.freeze({ id: "hermes-3", name: "Hermes-3", team: "hermes", role: "데이터" }),
    Object.freeze({ id: "hermes-4", name: "Hermes-4", team: "hermes", role: "운영" }),
    Object.freeze({ id: "hermes-5", name: "Hermes-5", team: "hermes", role: "품질" }),
    Object.freeze({ id: "hermes-6", name: "Hermes-6", team: "hermes", role: "지원" }),
  ]),
});

const STATUS_SYNONYMS = Object.freeze({
  // working
  working: "working",
  running: "working",
  busy: "working",
  active: "working",
  in_progress: "working",
  "in-progress": "working",
  processing: "working",
  executing: "working",
  // idle
  idle: "idle",
  queued: "idle",
  waiting: "idle",
  pending: "idle",
  standby: "idle",
  ready: "idle",
  paused: "idle",
  // done
  done: "done",
  success: "done",
  succeeded: "done",
  completed: "done",
  complete: "done",
  finished: "done",
  ok: "done",
  // error
  error: "error",
  failed: "error",
  fail: "error",
  crashed: "error",
  fatal: "error",
  timeout: "error",
});

export function cleanString(value, maxLen, fallback = "") {
  if (typeof value !== "string") {
    if (typeof value === "number" || typeof value === "boolean") {
      value = String(value);
    } else {
      return fallback;
    }
  }
  const sanitized = value.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
  if (!sanitized) return fallback;
  return sanitized.length > maxLen ? sanitized.slice(0, maxLen) : sanitized;
}

export function mapStatusSynonym(rawStatus) {
  const key = cleanString(rawStatus, 24, "").toLowerCase();
  if (!key) return "idle";
  return STATUS_SYNONYMS[key] || "idle";
}

function pickFirst(obj, keys) {
  for (const k of keys) {
    if (obj && obj[k] !== undefined && obj[k] !== null && obj[k] !== "") {
      return obj[k];
    }
  }
  return undefined;
}

/**
 * Extracts an array of raw candidate agent objects from diverse payload shapes:
 * - Array: [ {...}, ... ]
 * - Wrapped: { agents: [...] }, { data: [...] }, { openclaw: [...] }, { hermes: [...] }
 * - ID-keyed map: { "openclaw-1": {...}, "openclaw-2": {...} } or { agents: { ... } }
 */
export function extractRawAgents(parsed, team) {
  if (!parsed) return [];

  if (Array.isArray(parsed)) {
    return parsed;
  }

  if (typeof parsed !== "object") {
    return [];
  }

  // Team-specific key first (e.g. { openclaw: [...], hermes: [...] })
  if (team && parsed[team] !== undefined) {
    return extractRawAgents(parsed[team], null);
  }

  // Common container keys
  if (parsed.agents !== undefined) {
    return extractRawAgents(parsed.agents, null);
  }
  if (parsed.data !== undefined) {
    return extractRawAgents(parsed.data, null);
  }
  if (parsed.items !== undefined) {
    return extractRawAgents(parsed.items, null);
  }

  // Single agent object (e.g., from a JSONL line)
  if (
    typeof parsed.id === "string" ||
    typeof parsed.agentId === "string" ||
    typeof parsed.name === "string" ||
    typeof parsed.agentName === "string"
  ) {
    return [parsed];
  }

  // Object map keyed by agent id or name: { "hermes-1": { phase: "running", ... } }
  const out = [];
  for (const [key, val] of Object.entries(parsed)) {
    if (val && typeof val === "object" && !Array.isArray(val)) {
      out.push({ id: val.id || key, ...val });
    }
  }
  return out;
}

/**
 * Normalizes a single raw candidate object into the strict 8-field whitelist.
 */
export function normalizeAgent(raw, defaultTeam = "openclaw", rosterFallback = null) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }

  const rawId = pickFirst(raw, ["id", "agentId", "agent_id"]);
  const rawName = pickFirst(raw, ["name", "agentName", "agent_name", "displayName"]);
  const id = cleanString(rawId || (rosterFallback ? rosterFallback.id : ""), FIELD_LIMITS.id, "");
  if (!id) return null;

  const rawTeam = cleanString(pickFirst(raw, ["team", "group"]), 16, defaultTeam).toLowerCase();
  const team = ALLOWED_TEAMS.has(rawTeam) ? rawTeam : defaultTeam;

  const rawStatus = pickFirst(raw, ["status", "state", "phase"]);
  const status = mapStatusSynonym(rawStatus);

  const name = cleanString(rawName, FIELD_LIMITS.name, rosterFallback ? rosterFallback.name : id);
  const role = cleanString(
    pickFirst(raw, ["role", "job", "position"]),
    FIELD_LIMITS.role,
    rosterFallback ? rosterFallback.role : "에이전트"
  );
  const task = cleanString(
    pickFirst(raw, ["task", "currentTask", "current_task", "title", "activity", "message"]),
    FIELD_LIMITS.task,
    "대기 중"
  );
  const model = cleanString(pickFirst(raw, ["model", "modelName", "model_name", "llm"]), FIELD_LIMITS.model, "");
  const updatedAt = cleanString(
    pickFirst(raw, ["updatedAt", "updated_at", "lastSeen", "last_seen", "timestamp", "ts"]),
    FIELD_LIMITS.updatedAt,
    ""
  );

  return {
    id,
    name,
    team,
    role,
    status,
    task,
    model,
    updatedAt,
  };
}

/**
 * Maps arbitrary raw payload items onto the fixed roster for a team (5 OpenClaw or 6 Hermes).
 * - Matches by id or name (case-insensitive).
 * - Ignores any agent not in the team's fixed roster.
 * - Missing roster agents get idle + honest missing-source task text.
 * - Applies stale annotation when options.stale === true.
 */
export function mapToTeamRoster(rawCandidates, team, options = {}) {
  const roster = FIXED_ROSTER[team] || [];
  const stale = Boolean(options.stale);
  const missingTask = options.missingTask || "상태 없음 · 소스 연결 대기";
  const list = Array.isArray(rawCandidates) ? rawCandidates : [];

  // Index candidates by lowercase id and lowercase name
  const byKey = new Map();
  for (const item of list) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const rawId = cleanString(pickFirst(item, ["id", "agentId", "agent_id"]), FIELD_LIMITS.id, "").toLowerCase();
    const rawName = cleanString(
      pickFirst(item, ["name", "agentName", "agent_name", "displayName"]),
      FIELD_LIMITS.name,
      ""
    ).toLowerCase();
    if (rawId) byKey.set(rawId, item);
    if (rawName) byKey.set(rawName, item);
  }

  return roster.map((slot) => {
    const matched = byKey.get(slot.id.toLowerCase()) || byKey.get(slot.name.toLowerCase());
    if (!matched) {
      return {
        id: slot.id,
        name: slot.name,
        team: slot.team,
        role: slot.role,
        status: "idle",
        task: cleanString(missingTask, FIELD_LIMITS.task, "상태 없음 · 소스 연결 대기"),
        model: "",
        updatedAt: "",
      };
    }

    const norm = normalizeAgent(matched, slot.team, slot);
    const baseTask = norm ? norm.task : missingTask;
    const finalTask = stale
      ? cleanString(`[오래된 상태] ${baseTask}`, FIELD_LIMITS.task, "[오래된 상태]")
      : baseTask;

    return {
      id: slot.id,
      name: norm ? norm.name : slot.name,
      team: slot.team,
      role: norm ? norm.role : slot.role,
      status: norm ? norm.status : "idle",
      task: finalTask,
      model: norm ? norm.model : "",
      updatedAt: norm ? norm.updatedAt : "",
    };
  });
}

export function normalizeAgentList(rawList, defaultTeam = "openclaw") {
  if (!Array.isArray(rawList)) return [];
  const seen = new Set();
  const result = [];
  for (const item of rawList) {
    const normalized = normalizeAgent(item, defaultTeam);
    if (!normalized) continue;
    if (seen.has(normalized.id)) continue;
    seen.add(normalized.id);
    result.push(normalized);
  }
  return result;
}
