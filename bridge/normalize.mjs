/**
 * Whitelist sanitizer & normalizer for Kuma Command Center Stage 4 Bridge.
 *
 * Security rule:
 * - Strictly outputs ONLY the 8 whitelisted fields:
 *   id, name, team, role, status, task, model, updatedAt.
 * - Drops all unknown fields (especially token, key, secret, password, auth, etc.).
 * - Enforces maximum string lengths and strips control characters.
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

function cleanString(value, maxLen, fallback = "") {
  if (typeof value !== "string") {
    if (typeof value === "number" || typeof value === "boolean") {
      value = String(value);
    } else {
      return fallback;
    }
  }
  // Remove ASCII control characters (newlines/tabs collapsed to space)
  const sanitized = value.replace(/[\u0000-\u001F\u007F]/g, " ").replace(/\s+/g, " ").trim();
  if (!sanitized) return fallback;
  return sanitized.length > maxLen ? sanitized.slice(0, maxLen) : sanitized;
}

export function normalizeAgent(raw, defaultTeam = "openclaw") {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return null;
  }

  const id = cleanString(raw.id, FIELD_LIMITS.id, "");
  if (!id) return null;

  const rawTeam = cleanString(raw.team, 16, defaultTeam).toLowerCase();
  const team = ALLOWED_TEAMS.has(rawTeam) ? rawTeam : defaultTeam;

  const rawStatus = cleanString(raw.status, 16, "idle").toLowerCase();
  const status = ALLOWED_STATUSES.has(rawStatus) ? rawStatus : "idle";

  const name = cleanString(raw.name, FIELD_LIMITS.name, id);
  const role = cleanString(raw.role, FIELD_LIMITS.role, "에이전트");
  const task = cleanString(raw.task, FIELD_LIMITS.task, "대기 중");
  const model = cleanString(raw.model, FIELD_LIMITS.model, "");
  const updatedAt = cleanString(raw.updatedAt, FIELD_LIMITS.updatedAt, new Date().toISOString());

  // Construct brand-new object containing ONLY whitelisted fields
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
