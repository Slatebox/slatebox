// A client's id and secret as HTTP Basic at the token and revocation endpoints (client_secret_basic,
// RFC 6749 §2.3.1), beside client_secret_post, while settings.oauth.basicClientAuth is on. Gemini Enterprise
// sends its credentials this way unless its administrator changes the setting.
//
// The rules, all RFC 6749's:
//   - the id and the secret are each form-urlencoded before they are joined and base64 encoded (§2.3.1);
//   - one request uses one way to authenticate (§2.3): a header and a client_secret in the body is
//     invalid_request, and so is a client_id in the body that names another client;
//   - a failed attempt with the header answers 401 with WWW-Authenticate: Basic (§5.2). An unknown client,
//     a wrong secret and a header that cannot be read get the same answer.
//
// A request with no Basic header is read as before: the body alone says who the client is. PKCE, the code's
// and the refresh token's own client, and every limit apply the same way after this.
//
// MIT, runs without Meteor (scripts/oauth-basic-auth.test.mjs).
import { timingSafeEqual } from 'node:crypto'
import { hashApiToken } from '../api-token-core.mjs'

export const basicClientAuthOn = (settings) => settings?.oauth?.basicClientAuth === true

const MAX_HEADER = 4096
const TOKEN68 = /^[A-Za-z0-9+/]+={0,2}$/

const formDecode = (value) => decodeURIComponent(value.replace(/\+/g, ' '))

/**
 * The credentials in an Authorization header: null when it is not Basic (nothing to read here),
 * { clientId, secret } when it is, or { malformed: true } when it says Basic and cannot be read.
 */
export function basicCredentials(header) {
  if (typeof header !== 'string' || !/^basic(?:\s|$)/i.test(header)) return null
  const encoded = header.slice(5).trim()
  if (!encoded || encoded.length > MAX_HEADER || !TOKEN68.test(encoded)) return { malformed: true }
  const text = Buffer.from(encoded, 'base64').toString('utf8')
  const colon = text.indexOf(':')
  if (colon < 1) return { malformed: true }
  try {
    return { clientId: formDecode(text.slice(0, colon)), secret: formDecode(text.slice(colon + 1)) }
  } catch {
    return { malformed: true }
  }
}

const sameHash = (a, b) => {
  const left = Buffer.from(String(a), 'utf8')
  const right = Buffer.from(String(b), 'utf8')
  return left.length === right.length && timingSafeEqual(left, right)
}

// What the header proves about a stored client. A public client has no secret to check, so its header may
// only name it (an empty secret); one that comes with a secret is refused rather than waved through.
const proves = (client, secret) => (client.client_secret ? sameHash(client.client_secret, hashApiToken(secret)) : secret === '')

function refuse(res, status, error, description) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Cache-Control', 'no-store')
  if (status === 401) res.setHeader('WWW-Authenticate', 'Basic realm="Slatebox", charset="UTF-8"')
  return res.status(status).json({ error, error_description: description })
}

/**
 * Reads a POST's Basic header, checks it, and hands the MCP SDK's handler the client it proved as body
 * fields (client_id, and client_secret as the hash the store holds, which is what the SDK compares).
 * Runs after the body is parsed. clientsStore is the provider's (core.mjs).
 */
export function basicClientAuth({ clientsStore }) {
  return async (req, res, next) => {
    const given = req.method === 'POST' ? basicCredentials(req.headers.authorization) : null
    if (!given) return next()
    const invalid = () => refuse(res, 401, 'invalid_client', 'The client id or secret is not right.')
    if (given.malformed) return invalid()
    const body = req.body && typeof req.body === 'object' ? req.body : {}
    if (body.client_secret !== undefined)
      return refuse(res, 400, 'invalid_request', 'Send the client secret in the Authorization header or in the request body, not both.')
    if (body.client_id !== undefined && body.client_id !== given.clientId)
      return refuse(res, 400, 'invalid_request', 'The Authorization header and client_id name different clients.')
    let client
    try {
      client = await clientsStore.getClient(given.clientId)
    } catch {
      return refuse(res, 500, 'server_error', 'The request could not be completed. Try again.')
    }
    if (!client || !proves(client, given.secret)) return invalid()
    req.body = { ...body, client_id: given.clientId, ...(client.client_secret && { client_secret: client.client_secret }) }
    return next()
  }
}
