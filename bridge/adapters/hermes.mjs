import fs from "node:fs";
import { normalizeAgentList } from "../normalize.mjs";

/**
 * Hermes Status Adapter (File-based default implementation).
 *
 * Reads a local JSON status file produced by Hermes (or a combined status file
 * containing a `hermes` array or an `agents` array filtered by team === "hermes").
 *
 * Future CLI/API adapter TODO (to be connected in user's local runtime):
 * - Replace or extend `readAgents()` with a local CLI / local IPC reader
 *   while still passing all records through `normalizeAgentList(..., "hermes")`.
 */
export class HermesFileAdapter {
  constructor(options = {}) {
    this.name = "hermes-file-adapter";
    this.team = "hermes";
    this.filePath = options.filePath || "";
    this.lastMtimeMs = -1;
    this.cachedAgents = [];
  }

  getInfo() {
    return {
      adapter: this.name,
      team: this.team,
      configured: Boolean(this.filePath),
    };
  }

  readAgents() {
    if (!this.filePath) {
      return this.cachedAgents;
    }

    try {
      const stat = fs.statSync(this.filePath);
      if (stat.mtimeMs === this.lastMtimeMs) {
        return this.cachedAgents;
      }
      const text = fs.readFileSync(this.filePath, "utf8");
      const parsed = JSON.parse(text);

      let rawList = [];
      if (Array.isArray(parsed)) {
        rawList = parsed.filter((item) => !item?.team || String(item.team).toLowerCase() === "hermes");
      } else if (parsed && Array.isArray(parsed.hermes)) {
        rawList = parsed.hermes;
      } else if (parsed && Array.isArray(parsed.agents)) {
        rawList = parsed.agents.filter((item) => !item?.team || String(item.team).toLowerCase() === "hermes");
      }

      this.cachedAgents = normalizeAgentList(rawList, "hermes");
      this.lastMtimeMs = stat.mtimeMs;
    } catch {
      // Do not log raw file contents to prevent accidental secret exposure
    }

    return this.cachedAgents;
  }
}
