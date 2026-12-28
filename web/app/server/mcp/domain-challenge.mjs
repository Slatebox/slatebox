// Agent app directories prove that whoever lists the MCP server controls its domain by fetching a
// token from it:
//
//   /.well-known/openai-apps-challenge   ChatGPT's plugin review: the token OpenAI's platform shows
//                                         for the plugin, as plain text and nothing else, from
//                                         settings.mcp.domainChallenges.openai
//   /.well-known/google-connected-apps   Google's Connected Console: {"verification_tokens":["…"]} as
//                                         JSON, from settings.mcp.domainChallenges.google
//   /.well-known/muse-challenge/<token>   Meta's Muse connector portal (Technical details, Verify server): the
//                                         token is part of the address, and the file says muse-challenge=<token>,
//                                         from settings.mcp.domainChallenges.muse. Meta shows this only in the
//                                         signed-in portal; the address and the words are as other servers serve
//                                         them (PostHog/posthog#133121, aura-historia/backend#2868, read
//                                         2026-12-21). A token lasts about a week.
//
// The token is not a secret (anyone can fetch it once it is served) but it changes per listing, so
// it lives in the server's settings, never in code. Until it is set, or when it is malformed, the
// path answers 404 JSON, never the app's page (which would fail the check with a 200).
//
// MIT, runs without Meteor (scripts/domain-challenge.test.mjs); server/apiHooks.js mounts it.

export const DOMAIN_CHALLENGE_PATHS = Object.freeze({
  openai: '/.well-known/openai-apps-challenge',
  google: '/.well-known/google-connected-apps',
  muse: '/.well-known/muse-challenge',
})

// Tokens are short printable strings; anything else (spaces, markup, very long values) is refused.
const TOKEN = /^[A-Za-z0-9._~:+/=-]{8,512}$/
// Muse's is one segment of the address (64 hex characters in every one seen).
const TOKENS = { muse: /^[A-Za-z0-9_-]{16,128}$/ }

// Where under a directory's path its file is, and what the file says.
const FILES = {
  openai: (token) => ({ path: '/', body: token }),
  google: (token) => ({ path: '/', type: 'application/json', body: JSON.stringify({ verification_tokens: [token] }) }),
  muse: (token) => ({ path: `/${token}`, body: `muse-challenge=${token}` }),
}

/** The configured token for a directory (openai, google, muse), trimmed, or null when unset or malformed. */
export function challengeToken(settings, directory) {
  const value = settings?.mcp?.domainChallenges?.[directory]
  if (typeof value !== 'string') return null
  const token = value.trim()
  return (TOKENS[directory] ?? TOKEN).test(token) ? token : null
}

const notConfigured = (res) => {
  res.setHeader('Cache-Control', 'no-store')
  res.status(404).json({ error: 'not_found', error_description: 'This server has no domain check set up here.' })
}

// settings() is read on each request, so a token added to the settings is served after a restart
// of the server process that reads them.
export function mountDomainChallenges(app, { settings }) {
  for (const [directory, path] of Object.entries(DOMAIN_CHALLENGE_PATHS)) {
    app.use(path, (req, res) => {
      const token = challengeToken(settings() || {}, directory)
      const file = token ? FILES[directory](token) : null
      if (req.path !== (file ? file.path : '/')) return notConfigured(res)
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD')
        return res.status(405).json({ error: 'method_not_allowed', error_description: 'Use GET.' })
      }
      if (!file) return notConfigured(res)
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      return res.status(200).type(file.type ?? 'text/plain').send(file.body)
    })
  }
}
