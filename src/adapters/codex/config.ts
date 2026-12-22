import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

/**
 * Resolves codex's config/auth home, matching the CLI: $CODEX_HOME if set,
 * otherwise ~/.codex. Auth already resolves via CODEX_HOME (see driver.ts), and
 * the model and credential store settings live next to it in config.toml.
 */
export function codexHome(env: NodeJS.ProcessEnv = process.env): string {
  return env.CODEX_HOME ?? join(homedir(), ".codex");
}

/**
 * Extracts a top-level string key from a codex config.toml.
 *
 * Only the top-level key counts: in TOML, top-level keys appear before the first
 * table header, so we stop at the first `[...]`. The same key under
 * `[profiles.*]` (or any other table) is a different setting and must not be
 * mistaken for the active default. Handles single- and double-quoted strings and
 * skips comments.
 */
function parseTopLevelString(toml: string, key: string): string | null {
  const pattern = new RegExp(`^${key}\\s*=\\s*["']([^"']+)["']`);
  for (const line of toml.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith("#")) continue;
    if (trimmed.startsWith("[")) break; // entered a table; top-level keys are above it
    const match = trimmed.match(pattern);
    if (match) return match[1];
  }
  return null;
}

/** Extracts the top-level `model` from a codex config.toml. */
export function parseCodexModel(toml: string): string | null {
  return parseTopLevelString(toml, "model");
}

/**
 * Extracts the top-level `cli_auth_credentials_store` (`file`, `keyring`,
 * `auto`, ...) from a codex config.toml. The value passes through unchanged so
 * codex keeps owning what each store means.
 */
export function parseCodexCredentialsStore(toml: string): string | null {
  return parseTopLevelString(toml, "cli_auth_credentials_store");
}

function readCodexConfig(home: string): string | null {
  try {
    return readFileSync(join(home, "config.toml"), "utf8");
  } catch {
    return null;
  }
}

/**
 * Reads the configured codex model from <home>/config.toml, or null if the file
 * is missing or has no top-level model. The adapter runs codex with
 * `--ignore-user-config` to stay lean, which also discards this model line, so
 * the driver re-injects it explicitly as `--model`.
 */
export function readCodexModel(home: string = codexHome()): string | null {
  const raw = readCodexConfig(home);
  return raw === null ? null : parseCodexModel(raw);
}

/**
 * Reads the configured credential store from <home>/config.toml, or null if the
 * file is missing or does not set it. `--ignore-user-config` discards this too,
 * which makes a keyring or file login send no credentials, so the driver
 * re-injects it as a `-c` override.
 */
export function readCodexCredentialsStore(home: string = codexHome()): string | null {
  const raw = readCodexConfig(home);
  return raw === null ? null : parseCodexCredentialsStore(raw);
}
