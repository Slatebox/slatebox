// Agent app directories prove that whoever lists the MCP server controls its domain by fetching a
// token from it:
//
//   /.well-known/openai-apps-challenge   ChatGPT's plugin review: the token OpenAI's platform shows
//                                         for the plugin, as plain text and nothing else, from
//                                         settings.mcp.domainChallenges.openai
//   /.well-known/google-connected-apps   Google's Connected Console: {"verification_tokens":["…"]} as
//                                         JSON, from settings.mcp.domainChallenges.google
//
// The token is not a secret (anyone can fetch it once it is served) but it changes per listing, so
// it lives in the server's settings, never in code. Until it is set, or when it is malformed, the
// path answers 404 JSON, never the app's page (which would fail the check with a 200).
//
// MIT, runs without Meteor (scripts/domain-challenge.test.mjs); server/apiHooks.js mounts it.

export const DOMAIN_CHALLENGE_PATHS = Object.freeze({
  openai: '/.well-known/openai-apps-challenge',
  google: '/.well-known/google-connected-apps',
})

// Tokens are short printable strings; anything else (spaces, markup, very long values) is refused.
const TOKEN = /^[A-Za-z0-9._~:+/=-]{8,512}$/

/** The configured token for a directory (openai, google), trimmed, or null when unset or malformed. */
export function challengeToken(settings, directory) {
  const value = settings?.mcp?.domainChallenges?.[directory]
  if (typeof value !== 'string') return null
  const token = value.trim()
  return TOKEN.test(token) ? token : null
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
      if (req.path !== '/') return notConfigured(res)
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD')
        return res.status(405).json({ error: 'method_not_allowed', error_description: 'Use GET.' })
      }
      const token = challengeToken(settings() || {}, directory)
      if (!token) return notConfigured(res)
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      if (directory === 'google') return res.status(200).json({ verification_tokens: [token] })
      return res.status(200).type('text/plain').send(token)
    })
  }
}
