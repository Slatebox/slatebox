// The Slatebox sign-in for this machine: one token per origin in
// ${XDG_CONFIG_HOME:-~/.config}/slatebox/credentials.json (folder 0700, file 0600, written atomically).
// Never in a repository, never in the round trip's state file, never printed or logged.
import fs from "node:fs";
import path from "node:path";
import { configDir, credentialsPath, readCredentials, tokenFor, writeJsonAtomic } from "./hook.mjs";

export { credentialsPath, readCredentials, tokenFor };

function writeAll(data, env) {
  const dir = configDir(env);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(dir, 0o700); } catch {}
  writeJsonAtomic(credentialsPath(env), data, { mode: 0o600, dirMode: 0o700 });
  try { fs.chmodSync(credentialsPath(env), 0o600); } catch {}
}

/** record: { token, kind: "oauth" | "personal", expiresAt?, accountId? } */
export function saveCredential(origin, record, env = process.env) {
  const data = readCredentials(env);
  data.version = 1;
  data.origins[origin] = { ...record, savedAt: new Date().toISOString() };
  writeAll(data, env);
}

export function deleteCredential(origin, env = process.env) {
  const data = readCredentials(env);
  if (!data.origins[origin]) return false;
  delete data.origins[origin];
  writeAll(data, env);
  return true;
}

/** Replace every token-shaped run (and each known token value) before text is shown. */
export function redactTokens(text, known = []) {
  let s = String(text ?? "");
  for (const k of known) if (k && k.length >= 8) s = s.split(k).join("[token]");
  return s.replace(/\bsb[xo]_[A-Za-z0-9_-]{4,}/g, "[token]").replace(/Bearer\s+\S+/gi, "Bearer [token]");
}

export const credentialsDirOf = (env = process.env) => path.dirname(credentialsPath(env));
