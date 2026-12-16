import { TeamStatusAdapter } from "./source-adapter.mjs";

/**
 * OpenClaw Status Adapter (supports HTTP JSON, File JSON/JSONL, CLI execFile).
 * Priority: HTTP -> File -> CLI -> None.
 */
export class OpenClawAdapter extends TeamStatusAdapter {
  constructor(config = {}) {
    super("openclaw", config);
  }
}

export { OpenClawAdapter as OpenClawFileAdapter };
