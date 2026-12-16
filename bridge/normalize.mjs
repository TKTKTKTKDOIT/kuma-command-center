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

// Built-in default OpenClaw ID -> Roster slot mapping (case-insensitive, overridable via config/env)
export const DEFAULT_ALIASES = Object.freeze({
  openclaw: Object.freeze({
    main: "openclaw-1",
    ops: "openclaw-2",
    dev: "openclaw-3",
    qa: "openclaw-4",
    release: "openclaw-5",
  }),
  hermes: Object.freeze({}),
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

/**
 * Extracts a clean model string whether the source provides a string
 * or an object (e.g. { primary: "qwen3:8b" }, { model: "..." }, { name: "..." }).
 */
export function extractModelString(rawModel) {
  if (!rawModel) return "";
  if (typeof rawModel === "string") {
    return cleanString(rawModel, FIELD_LIMITS.model, "");
  }
  if (typeof rawModel === "object" && !Array.isArray(rawModel)) {
    const candidate =
      rawModel.primary ??
      rawModel.model ??
      rawModel.name ??
      rawModel.id ??
      rawModel.default ??
      "";
    if (typeof candidate === "string") {
      return cleanString(candidate, FIELD_LIMITS.model, "");
    }
    if (candidate && typeof candidate === "object") {
      return extractModelString(candidate);
    }
  }
  return "";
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
 * - Wrapped: { agents: [...] }, { data: [...] }, { profiles: [...] }, { openclaw: [...] }, { hermes: [...] }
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

  if (team && parsed[team] !== undefined) {
    return extractRawAgents(parsed[team], null);
  }

  if (parsed.agents !== undefined) {
    return extractRawAgents(parsed.agents, null);
  }
  if (parsed.profiles !== undefined) {
    return extractRawAgents(parsed.profiles, null);
  }
  if (parsed.data !== undefined) {
    return extractRawAgents(parsed.data, null);
  }
  if (parsed.items !== undefined) {
    return extractRawAgents(parsed.items, null);
  }

  if (
    typeof parsed.id === "string" ||
    typeof parsed.agentId === "string" ||
    typeof parsed.name === "string" ||
    typeof parsed.agentName === "string"
  ) {
    return [parsed];
  }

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
export function normalizeAgent(raw, defaultTeam = "openclaw", rosterFallback = null, defaultPresentTask = "대기 중") {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }

  const rawId = pickFirst(raw, ["id", "agentId", "agent_id", "profile"]);
  const rawName = pickFirst(raw, ["name", "agentName", "agent_name", "displayName", "profileName"]);
  const sourceIdClean = cleanString(rawId, FIELD_LIMITS.id, "");
  const id = sourceIdClean || (rosterFallback ? rosterFallback.id : "");
  if (!id) return null;

  const rawTeam = cleanString(pickFirst(raw, ["team", "group"]), 16, defaultTeam).toLowerCase();
  const team = ALLOWED_TEAMS.has(rawTeam) ? rawTeam : defaultTeam;

  const rawStatus = pickFirst(raw, ["status", "state", "phase"]);
  const status = mapStatusSynonym(rawStatus);

  // Prefer explicit source name, then source id (e.g. "main", "ops"), then roster fallback
  const name = cleanString(
    rawName || sourceIdClean,
    FIELD_LIMITS.name,
    rosterFallback ? rosterFallback.name : id
  );

  const role = cleanString(
    pickFirst(raw, ["role", "job", "position"]),
    FIELD_LIMITS.role,
    rosterFallback ? rosterFallback.role : "에이전트"
  );

  const rawTask = pickFirst(raw, ["task", "currentTask", "current_task", "title", "activity", "message", "description"]);
  const task = cleanString(rawTask, FIELD_LIMITS.task, defaultPresentTask);

  const rawModel = pickFirst(raw, ["model", "modelName", "model_name", "llm", "defaultModel"]);
  const model = extractModelString(rawModel);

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
 * Resolves a team's alias map (built-in defaults + user overrides) into lowercase keys -> slot id.
 */
function buildAliasLookup(team, customAliases, customOrder, roster) {
  const validSlots = new Set(roster.map((s) => s.id.toLowerCase()));
  const slotByName = new Map(roster.map((s) => [s.name.toLowerCase(), s.id]));
  const lookup = new Map();

  function resolveTargetSlot(target) {
    const t = cleanString(target, FIELD_LIMITS.id, "").toLowerCase();
    if (!t) return null;
    if (validSlots.has(t)) return t;
    if (slotByName.has(t)) return slotByName.get(t);
    return null;
  }

  // 1) Built-in defaults
  const defaults = DEFAULT_ALIASES[team] || {};
  for (const [k, v] of Object.entries(defaults)) {
    const slotId = resolveTargetSlot(v);
    if (slotId) lookup.set(k.toLowerCase(), slotId);
  }

  // 2) Custom order array: ["profA", "profB", ...] -> slot 1, slot 2, ...
  if (Array.isArray(customOrder)) {
    for (let i = 0; i < customOrder.length && i < roster.length; i += 1) {
      const key = cleanString(customOrder[i], FIELD_LIMITS.name, "").toLowerCase();
      if (key) lookup.set(key, roster[i].id);
    }
  }

  // 3) Custom aliases object: { "my-id": "openclaw-1" } (highest priority)
  if (customAliases && typeof customAliases === "object" && !Array.isArray(customAliases)) {
    for (const [k, v] of Object.entries(customAliases)) {
      const key = cleanString(k, FIELD_LIMITS.name, "").toLowerCase();
      const slotId = resolveTargetSlot(v);
      if (key && slotId) lookup.set(key, slotId);
    }
  }

  return lookup;
}

/**
 * Maps arbitrary raw payload items onto the fixed roster for a team (5 OpenClaw or 6 Hermes).
 * - Matches by exact roster id/name OR built-in/custom aliases/order (case-insensitive).
 * - Optional sequential fallback (used for Hermes profile lists) fills remaining open slots in order (max 6).
 * - Missing roster agents get idle + honest missing-source task text.
 * - Applies stale annotation when options.stale === true.
 */
export function mapToTeamRoster(rawCandidates, team, options = {}) {
  const roster = FIXED_ROSTER[team] || [];
  const stale = Boolean(options.stale);
  const missingTask = options.missingTask || "상태 없음 · 소스 연결 대기";
  const presentFallbackTask = options.presentFallbackTask || (team === "hermes" ? "프로필 확인됨" : "에이전트 확인됨");
  const allowSequential = Boolean(options.allowSequential);
  const list = Array.isArray(rawCandidates) ? rawCandidates : [];

  const aliasLookup = buildAliasLookup(team, options.aliases, options.order, roster);
  const rosterIdSet = new Set(roster.map((s) => s.id.toLowerCase()));
  const rosterNameToId = new Map(roster.map((s) => [s.name.toLowerCase(), s.id]));

  const matchedBySlotId = new Map();
  const unmatchedForSequential = [];

  for (const item of list) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const rawId = cleanString(pickFirst(item, ["id", "agentId", "agent_id", "profile"]), FIELD_LIMITS.id, "").toLowerCase();
    const rawName = cleanString(
      pickFirst(item, ["name", "agentName", "agent_name", "displayName", "profileName"]),
      FIELD_LIMITS.name,
      ""
    ).toLowerCase();

    let targetSlotId = null;

    // 1) Custom/default alias match (allows user overrides to win)
    if (rawId && aliasLookup.has(rawId)) targetSlotId = aliasLookup.get(rawId);
    else if (rawName && aliasLookup.has(rawName)) targetSlotId = aliasLookup.get(rawName);
    // 2) Direct roster id or roster name match
    else if (rawId && rosterIdSet.has(rawId)) targetSlotId = rawId;
    else if (rawName && rosterNameToId.has(rawName)) targetSlotId = rosterNameToId.get(rawName);

    if (targetSlotId) {
      matchedBySlotId.set(targetSlotId, item);
    } else if (allowSequential && (rawId || rawName)) {
      unmatchedForSequential.push(item);
    }
  }

  // Assign remaining unmatched profiles sequentially to open slots (only when allowSequential is true)
  if (allowSequential && unmatchedForSequential.length > 0) {
    let seqIdx = 0;
    for (const slot of roster) {
      if (seqIdx >= unmatchedForSequential.length) break;
      if (!matchedBySlotId.has(slot.id)) {
        matchedBySlotId.set(slot.id, unmatchedForSequential[seqIdx]);
        seqIdx += 1;
      }
    }
  }

  return roster.map((slot) => {
    const matched = matchedBySlotId.get(slot.id);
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

    const norm = normalizeAgent(matched, slot.team, slot, presentFallbackTask);
    const baseTask = norm ? norm.task : presentFallbackTask;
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
