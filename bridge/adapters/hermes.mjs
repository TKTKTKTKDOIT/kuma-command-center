import { TeamStatusAdapter } from "./source-adapter.mjs";

/**
 * Hermes Status Adapter (supports HTTP JSON, File JSON/JSONL, CLI execFile).
 * Priority: HTTP -> File -> CLI -> None.
 */
export class HermesAdapter extends TeamStatusAdapter {
  constructor(config = {}) {
    super("hermes", config);
  }
}

export { HermesAdapter as HermesFileAdapter };
