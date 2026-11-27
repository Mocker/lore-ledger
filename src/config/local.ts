import fs from "node:fs";
import path from "node:path";

export interface LocalConfig {
  mode: "mock" | "ember";
  apiKey?: string;
  hardStopUsd: number;
  concurrency: number;
}

export interface SafeLocalConfigView {
  mode: "mock" | "ember";
  hasApiKey: boolean;
  apiKeySource: "env" | "config" | "none";
  maskedApiKey: string | null;
  hardStopUsd: number;
  concurrency: number;
}

export function maskApiKey(key?: string): string | null {
  if (!key || key.length < 6) return key ? "••••••" : null;
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

/**
 * Stores non-technical writer settings locally in .lore-ledger/config.json (gitignored, 0600).
 * Never echoes raw API keys back to the browser.
 */
export class LocalConfigStore {
  readonly configPath: string;

  constructor(metaDir: string) {
    this.configPath = path.join(path.resolve(metaDir), "config.json");
    fs.mkdirSync(path.dirname(this.configPath), { recursive: true });
  }

  load(): LocalConfig {
    const defaults: LocalConfig = {
      mode: "mock",
      hardStopUsd: 9.0,
      concurrency: 4,
    };
    if (!fs.existsSync(this.configPath)) return defaults;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.configPath, "utf8")) as Partial<LocalConfig>;
      return {
        mode: parsed.mode === "ember" ? "ember" : "mock",
        apiKey: typeof parsed.apiKey === "string" && parsed.apiKey.trim() ? parsed.apiKey.trim() : undefined,
        hardStopUsd:
          typeof parsed.hardStopUsd === "number" && parsed.hardStopUsd > 0 && parsed.hardStopUsd <= 9.5
            ? parsed.hardStopUsd
            : 9.0,
        concurrency:
          typeof parsed.concurrency === "number" && parsed.concurrency >= 1 && parsed.concurrency <= 16
            ? Math.floor(parsed.concurrency)
            : 4,
      };
    } catch {
      return defaults;
    }
  }

  save(patch: Partial<LocalConfig>): LocalConfig {
    const current = this.load();
    const next: LocalConfig = {
      mode: patch.mode ?? current.mode,
      apiKey:
        patch.apiKey === ""
          ? undefined
          : patch.apiKey !== undefined
            ? patch.apiKey.trim()
            : current.apiKey,
      hardStopUsd:
        typeof patch.hardStopUsd === "number" && patch.hardStopUsd > 0 && patch.hardStopUsd <= 9.5
          ? patch.hardStopUsd
          : current.hardStopUsd,
      concurrency:
        typeof patch.concurrency === "number" && patch.concurrency >= 1 && patch.concurrency <= 16
          ? Math.floor(patch.concurrency)
          : current.concurrency,
    };

    fs.writeFileSync(this.configPath, JSON.stringify(next, null, 2), {
      encoding: "utf8",
      mode: 0o600,
    });
    return next;
  }

  resolveApiKey(): { key?: string; source: "env" | "config" | "none" } {
    const envKey = process.env.MODEL_API_KEY?.trim();
    if (envKey) return { key: envKey, source: "env" };
    const cfg = this.load();
    if (cfg.apiKey) return { key: cfg.apiKey, source: "config" };
    return { key: undefined, source: "none" };
  }

  getSafeView(activeMode: "mock" | "ember", activeHardStopUsd: number): SafeLocalConfigView {
    const cfg = this.load();
    const resolved = this.resolveApiKey();
    return {
      mode: activeMode,
      hasApiKey: Boolean(resolved.key),
      apiKeySource: resolved.source,
      maskedApiKey: maskApiKey(resolved.key),
      hardStopUsd: activeHardStopUsd,
      concurrency: cfg.concurrency,
    };
  }
}
