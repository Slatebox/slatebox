// LTI Advantage services, server to server: a service token from the LMS (OAuth 2 client
// credentials with a JWT signed by the tool's key, 1EdTech Security Framework 4.1), the class list
// (Names and Role Provisioning Services 2.0) and grades (Assignment and Grade Services 2.0).
// Pure: no Meteor; fetch is passed in (in Slatebox Cloud, the public-address fetch).
import { randomBytes } from 'node:crypto'
import { MEDIA, SCOPES } from './claims.mjs'
import { refuse } from './registrations.mjs'
import { signJwt } from './keys.mjs'

const ASSERTION_TYPE = 'urn:ietf:params:oauth:client-assertion-type:jwt-bearer'

/** The JWT the tool proves itself with at the LMS's token address. */
export async function clientAssertion({ platform, key, now = Date.now() }) {
  const at = Math.floor(now / 1000)
  return signJwt({
    iss: platform.clientId,
    sub: platform.clientId,
    aud: platform.authServer || platform.authTokenUrl,
    iat: at,
    exp: at + 300,
    jti: randomBytes(16).toString('base64url'),
  }, key)
}

/** Service tokens, kept until a minute before they expire, per platform and scope set. */
export function createServiceTokens({ fetch, signingKey, now = Date.now }) {
  const held = new Map()
  return {
    async token(platform, scopes) {
      const scope = [...scopes].sort().join(' ')
      const id = `${platform._id}|${scope}`
      const kept = held.get(id)
      if (kept && kept.until > now()) return kept.token
      const body = new URLSearchParams({
        grant_type: 'client_credentials',
        client_assertion_type: ASSERTION_TYPE,
        client_assertion: await clientAssertion({ platform, key: await signingKey(), now: now() }),
        scope,
      })
      const res = await fetch(platform.authTokenUrl, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: body.toString() })
      if (!res.ok) refuse(502, 'token_refused', `The LMS did not give Slatebox access (${res.status}). Check that the LMS allows Slatebox's class list and grade services.`)
      const answer = await res.json().catch(() => null)
      if (typeof answer?.access_token !== 'string') refuse(502, 'token_refused', 'The LMS answered without an access token.')
      const seconds = Number(answer.expires_in) > 0 ? Number(answer.expires_in) : 3600
      held.set(id, { token: answer.access_token, until: now() + Math.max(0, seconds - 60) * 1000 })
      return answer.access_token
    },
  }
}

/** The next page from a Link header, only on the same origin as the first page (never somewhere else). */
export function nextPage(link, first) {
  for (const part of String(link || '').split(',')) {
    const match = /(?:^|>)[^<>]*<([^>]+)>\s*;\s*rel="?next"?/i.exec(part.trim())
    if (!match) continue
    try {
      const url = new URL(match[1], first)
      return url.origin === new URL(first).origin ? url.href : null
    } catch {
      return null
    }
  }
  return null
}

export const MAX_MEMBER_PAGES = 50

/**
 * The class list: every member on every page. Answers { context, members, complete } where
 * complete is false when the pages ran past MAX_MEMBER_PAGES (a partial list removes nobody).
 */
export async function readMemberships({ url, token, fetch, maxPages = MAX_MEMBER_PAGES }) {
  const members = []
  let context = null
  let page = url
  let pages = 0
  while (page && pages < maxPages) {
    const res = await fetch(page, { headers: { accept: MEDIA.memberships, authorization: `Bearer ${token}` } })
    if (!res.ok) refuse(502, 'roster_unreadable', `The LMS did not give the class list (${res.status}).`)
    const body = await res.json().catch(() => null)
    if (!Array.isArray(body?.members)) refuse(502, 'roster_unreadable', 'The LMS answered without a class list.')
    context = context || body.context || null
    members.push(...body.members)
    pages += 1
    page = nextPage(res.headers?.get?.('link'), page)
  }
  return { context, members, complete: !page }
}

/** Where scores go for a line item: its address with /scores before any query (AGS 3.4). */
export function scoresUrl(lineItem) {
  const url = new URL(lineItem)
  url.pathname = `${url.pathname.replace(/\/$/, '')}/scores`
  return url.href
}

/** A score in AGS's shape. A result is final: completed and fully graded. */
export function scorePayload({ userId, scoreGiven, scoreMaximum, comment, now = Date.now() }) {
  const given = Number(scoreGiven)
  const max = Number(scoreMaximum)
  if (!(max > 0) || !(given >= 0) || given > max * 2) refuse(400, 'invalid_request', 'A score needs a maximum above 0 and a score from 0 up.')
  return {
    userId: String(userId),
    scoreGiven: given,
    scoreMaximum: max,
    activityProgress: 'Completed',
    gradingProgress: 'FullyGraded',
    timestamp: new Date(now).toISOString(),
    ...(comment && { comment: String(comment).slice(0, 1000) }),
  }
}

export async function postScore({ lineItem, token, score, fetch }) {
  const res = await fetch(scoresUrl(lineItem), {
    method: 'POST',
    headers: { 'content-type': MEDIA.score, authorization: `Bearer ${token}` },
    body: JSON.stringify(score),
  })
  if (!res.ok) refuse(502, 'grade_refused', `The LMS did not take the grade (${res.status}).`)
  return true
}

/**
 * The line item a resource link's grades go to: the launch's own, else the one tagged for this
 * resource link, else a new one when the LMS lets Slatebox make line items.
 */
export async function lineItemFor({ ags, resourceLinkId, label, scoreMaximum, token, fetch }) {
  if (ags?.lineItem) return ags.lineItem
  if (!ags?.lineItems) refuse(409, 'no_grades', 'This LMS link does not take grades.')
  const list = new URL(ags.lineItems)
  list.searchParams.set('resource_link_id', resourceLinkId)
  const res = await fetch(list.href, { headers: { accept: MEDIA.lineItems, authorization: `Bearer ${token}` } })
  if (!res.ok) refuse(502, 'grade_refused', `The LMS did not list its grade columns (${res.status}).`)
  const items = await res.json().catch(() => [])
  const found = Array.isArray(items) ? items.find((item) => item?.resourceLinkId === resourceLinkId && typeof item.id === 'string') : null
  if (found) return found.id
  if (!ags.scope.includes(SCOPES.lineItem)) refuse(409, 'no_grades', 'This LMS link has no grade column, and Slatebox may not make one.')
  const made = await fetch(ags.lineItems, {
    method: 'POST',
    headers: { 'content-type': MEDIA.lineItem, accept: MEDIA.lineItem, authorization: `Bearer ${token}` },
    body: JSON.stringify({ scoreMaximum, label: String(label || 'Slatebox').slice(0, 200), resourceLinkId, tag: 'slatebox' }),
  })
  if (!made.ok) refuse(502, 'grade_refused', `The LMS did not make the grade column (${made.status}).`)
  const item = await made.json().catch(() => null)
  if (typeof item?.id !== 'string') refuse(502, 'grade_refused', 'The LMS made a grade column without an address.')
  return item.id
}
