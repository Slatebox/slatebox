// Sign-in for the round trip, in this order: SLATEBOX_API_TOKEN (used, never stored); the stored
// credential for this origin, checked with GET /api/v1/me; device sign-in (RFC 8628, client
// slatebox-cli, purpose diagrams); on a server without it, a personal access token typed at a
// hidden prompt (a terminal only).
import { hostname } from "node:os";
import { api } from "./hook.mjs";
import { deleteCredential, readCredentials, saveCredential } from "./credentials.js";

export const DIAGRAM_SCOPES = ["slates:read", "slates:write", "projects:read", "projects:write"];
export const CLIENT_ID = "slatebox-cli";
const DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code";

export class SignInError extends Error {
  constructor(message, exitCode = 1) { super(message); this.exitCode = exitCode; }
}

async function me(origin, token, fetchImpl) {
  try {
    const r = await api(origin, token, "GET", "/me", { signal: AbortSignal.timeout(10_000), fetchImpl });
    return r.status === 200 ? { ok: true, account: r.body } : { ok: false, status: r.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

const form = (fields) => new URLSearchParams(fields).toString();

async function postForm(origin, route, fields, fetchImpl) {
  const res = await fetchImpl(new URL(route, origin), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
    body: form(fields),
    signal: AbortSignal.timeout(15_000),
    redirect: "error",
  });
  let body = null;
  try { body = await res.json(); } catch {}
  return { status: res.status, body };
}

/**
 * → { token, kind, expiresAt, account }. io: { stdout, stderr, isTTY, readSecret, openUrl, sleep, fetchImpl, env }
 */
export async function signIn(origin, io) {
  const { env, fetchImpl, stdout } = io;
  if (env.SLATEBOX_API_TOKEN) {
    const check = await me(origin, env.SLATEBOX_API_TOKEN, fetchImpl);
    if (!check.ok) throw new SignInError(`SLATEBOX_API_TOKEN was refused by ${origin} (${check.status || "no answer"}). Make a new one in Profile › Developer › Access tokens.`);
    return { token: env.SLATEBOX_API_TOKEN, kind: "env", expiresAt: null, account: check.account };
  }
  const stored = readCredentials(env).origins[origin];
  if (stored?.token && !(stored.expiresAt && Date.parse(stored.expiresAt) <= Date.now())) {
    const check = await me(origin, stored.token, fetchImpl);
    if (check.ok) return { token: stored.token, kind: stored.kind, expiresAt: stored.expiresAt ?? null, account: check.account };
    if (check.status === 401) deleteCredential(origin, env);
    else if (check.status === 0) throw new SignInError(`${origin} did not answer. Check the address (--base-url) and your connection.`);
  }

  const device = await postForm(origin, "/oauth/device_authorization", {
    client_id: CLIENT_ID, scope: DIAGRAM_SCOPES.join(" "), device_label: hostname().slice(0, 80),
  }, fetchImpl).catch(() => ({ status: 0, body: null }));
  const refused = device.status === 404 || ["invalid_scope", "invalid_client", "unauthorized_client"].includes(device.body?.error);
  if (device.status === 200 && device.body?.device_code) return deviceFlow(origin, device.body, io);
  if (!refused && device.status === 0) throw new SignInError(`${origin} did not answer. Check the address (--base-url) and your connection.`);
  return personalToken(origin, io);
}

async function deviceFlow(origin, grant, io) {
  const { stdout, fetchImpl, env } = io;
  const sleep = io.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const link = grant.verification_uri_complete || grant.verification_uri;
  stdout.write(`\nSign in to Slatebox to connect this project:\n  ${link}\n  code: ${grant.user_code}\n\nWaiting for you to approve it in the browser…\n`);
  try { io.openUrl?.(link); } catch {}
  let interval = Math.max(1, Number(grant.interval) || 5) * 1000;
  const until = Date.now() + Math.max(60, Number(grant.expires_in) || 600) * 1000;
  while (Date.now() < until) {
    await sleep(interval);
    const r = await postForm(origin, "/oauth/token", { grant_type: DEVICE_GRANT, device_code: grant.device_code, client_id: CLIENT_ID }, fetchImpl).catch(() => ({ status: 0, body: null }));
    if (r.status === 200 && r.body?.access_token) {
      const token = r.body.access_token;
      const expiresAt = r.body.expires_in ? new Date(Date.now() + Number(r.body.expires_in) * 1000).toISOString() : null;
      const check = await me(origin, token, fetchImpl);
      if (!check.ok) throw new SignInError("Slatebox issued a sign-in this computer could not use. Run connect again.");
      saveCredential(origin, { token, kind: "oauth", expiresAt, accountId: check.account?.id ?? null }, env);
      return { token, kind: "oauth", expiresAt, account: check.account };
    }
    const error = r.body?.error;
    if (error === "authorization_pending" || r.status === 0) continue;
    if (error === "slow_down") { interval += 5000; continue; }
    if (error === "access_denied") throw new SignInError("The sign-in was declined in the browser. Nothing was connected.");
    if (error === "expired_token") break;
    throw new SignInError(`Sign-in failed (${error || r.status}). Run connect again.`);
  }
  throw new SignInError("The sign-in code expired before it was approved. Run connect again.");
}

async function personalToken(origin, io) {
  const { stdout, env, fetchImpl } = io;
  if (!io.isTTY || !io.readSecret) {
    throw new SignInError(`This Slatebox (${origin}) has no device sign-in for diagrams. Set SLATEBOX_API_TOKEN to a personal access token from Profile › Developer › Access tokens with the scopes ${DIAGRAM_SCOPES.join(", ")}, then run connect again.`, 2);
  }
  stdout.write(`\nThis Slatebox has no device sign-in for diagrams yet. Make a personal access token in\nProfile › Developer › Access tokens with the scopes ${DIAGRAM_SCOPES.join(", ")}, and paste it here.\n`);
  const token = (await io.readSecret("Access token (hidden): ")).trim();
  if (!token) throw new SignInError("No token given. Nothing was connected.", 2);
  const check = await me(origin, token, fetchImpl);
  if (!check.ok) throw new SignInError(`That token was refused by ${origin} (${check.status || "no answer"}).`, 2);
  saveCredential(origin, { token, kind: "personal", expiresAt: null, accountId: check.account?.id ?? null }, env);
  return { token, kind: "personal", expiresAt: null, account: check.account };
}

/** Read a line from the terminal without echoing it. */
export function readSecretFromTty(promptText, { stdin = process.stdin, stdout = process.stdout } = {}) {
  return new Promise((resolve) => {
    stdout.write(promptText);
    const wasRaw = stdin.isRaw;
    stdin.setRawMode?.(true);
    stdin.resume();
    let value = "";
    const onData = (buf) => {
      for (const ch of buf.toString("utf8")) {
        if (ch === "\r" || ch === "\n" || ch === "\u0004") { done(); return; }
        if (ch === "\u0003") { value = ""; done(); return; }
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else value += ch;
      }
    };
    const done = () => { stdin.off("data", onData); stdin.setRawMode?.(wasRaw ?? false); stdin.pause(); stdout.write("\n"); resolve(value); };
    stdin.on("data", onData);
  });
}
