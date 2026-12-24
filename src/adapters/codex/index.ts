import { runAdapter } from "../shared/acp-agent.js";
import { CodexDriver } from "./driver.js";
import { readCodexCredentialsStore, readCodexModel } from "./config.js";

// Entry point: acpx spawns `node <this> ...` and speaks ACP over stdio.
// We run codex with --ignore-user-config to stay lean, which also discards the
// user's configured model and credential store, so read just those settings
// back. Without the model, codex defaults to one unsupported on ChatGPT-account
// logins and every turn dies with a 400; without the store, a keyring or file
// login sends no credentials and every turn dies with a 401.
runAdapter(
  new CodexDriver({
    model: readCodexModel() ?? undefined,
    credentialsStore: readCodexCredentialsStore() ?? undefined,
  }),
  "codex-adapter",
);
