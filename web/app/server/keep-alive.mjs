/**
 * The proxy in front hangs up first, never this server.
 *
 * Node closes a connection that has been idle for 5 s; the proxies people run in front of it keep theirs
 * for reuse far longer (Traefik, cloudflared and Go's own 90 s, nginx 60 s, Caddy 120 s). A request
 * sent just as this server hangs up is answered 502, and a proxy never repeats a POST by itself. The page's
 * later code is asked for by POST, so now and then a page stayed blank (1 of 88 opens of /new on test,
 * 2026-12-21). So an idle connection is kept longer than any of them keeps it.
 *
 * Meteor's webapp sets its own 5 s on a finished answer; Node's keepAliveTimeout is set after it and wins.
 * A rollout does not wait for idle connections: the exit is on a timer (shutdown.mjs).
 */
export const KEEP_ALIVE_MS = 130_000

export function outlastTheProxy(server, keepAliveMs = KEEP_ALIVE_MS) {
  if (!server) return
  server.keepAliveTimeout = keepAliveMs
  // Older Node counts the wait for the next request's headers from the last answer: never the shorter of the two.
  server.headersTimeout = Math.max(server.headersTimeout || 0, keepAliveMs + 5_000)
}
