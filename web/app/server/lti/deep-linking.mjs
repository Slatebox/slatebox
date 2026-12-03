// LTI Deep Linking 2.0: a teacher in the LMS opens Slatebox's content picker, picks a slate, a
// presentation or (once Learn is here) a course, and Slatebox answers with a signed
// LtiDeepLinkingResponse the browser posts back to the LMS. Each pick is an LTI resource link that
// launches Slatebox again with custom.slatebox_target naming what to open. Pure: no Meteor.
import { randomBytes } from 'node:crypto'
import { CLAIMS, LTI_VERSION, MESSAGE_TYPES } from './claims.mjs'
import { refuse } from './registrations.mjs'
import { signJwt } from './keys.mjs'

export const CONTENT_KINDS = Object.freeze(['slate', 'presentation', 'course'])
const TARGET = /^(slate|presentation|course):([A-Za-z0-9_-]{1,80})$/
export const MAX_PICKS = 20

/** 'slate:abc' → { kind, id }, or null. */
export function parseTarget(value) {
  const match = TARGET.exec(String(value || ''))
  return match ? { kind: match[1], id: match[2] } : null
}

/** Where a launch for a target opens in the app. */
export function targetPath(target) {
  if (!target) return null
  if (target.kind === 'slate') return `/canvas/${target.id}`
  if (target.kind === 'presentation') return `/present/${target.id}`
  return null
}

/**
 * The content items for the picks. A pick: { kind, id, title, gradable?: { scoreMaximum, label } }.
 * A gradable pick (a knowledge check in a course) carries a line item when the LMS takes one.
 */
export function contentItems(picks, { origin, settings }) {
  if (!Array.isArray(picks) || !picks.length) refuse(400, 'invalid_request', 'Pick something to add.')
  if (!settings.acceptMultiple && picks.length > 1) refuse(400, 'invalid_request', 'Your LMS takes one item here. Pick one.')
  if (picks.length > MAX_PICKS) refuse(400, 'invalid_request', `Pick at most ${MAX_PICKS}.`)
  if (settings.acceptTypes.length && !settings.acceptTypes.includes('ltiResourceLink'))
    refuse(400, 'unsupported', 'Your LMS does not take Slatebox links in this place.')
  return picks.map((pick) => {
    if (!CONTENT_KINDS.includes(pick.kind) || !parseTarget(`${pick.kind}:${pick.id}`)) refuse(400, 'invalid_request', 'That is not something Slatebox can add.')
    const title = String(pick.title || 'Slatebox').slice(0, 200)
    const item = {
      type: 'ltiResourceLink',
      title,
      url: `${origin}/lti/launch`,
      custom: { slatebox_target: `${pick.kind}:${pick.id}` },
      window: { targetName: 'slatebox' },
      iframe: { width: 1200, height: 800 },
    }
    if (pick.gradable && settings.acceptLineItem) {
      const max = Number(pick.gradable.scoreMaximum)
      if (!(max > 0 && max <= 10000)) refuse(400, 'invalid_request', 'A graded item needs a maximum score.')
      item.lineItem = { scoreMaximum: max, label: String(pick.gradable.label || title).slice(0, 200), resourceId: `${pick.kind}:${pick.id}`, tag: 'slatebox' }
    }
    return item
  })
}

/** The signed response: { url, jwt } for the browser to post (form field JWT) to the LMS. */
export async function deepLinkingResponse({ launch, platform, items, key, now = Date.now(), message }) {
  const settings = launch.deepLinking
  if (!settings?.returnUrl) refuse(400, 'invalid_request', 'This launch did not open the content picker.')
  const at = Math.floor(now / 1000)
  const payload = {
    iss: platform.clientId,
    aud: platform.issuer,
    iat: at,
    exp: at + 300,
    nonce: randomBytes(16).toString('base64url'),
    [CLAIMS.messageType]: MESSAGE_TYPES.deepLinkingResponse,
    [CLAIMS.version]: LTI_VERSION,
    [CLAIMS.deploymentId]: launch.deploymentId,
    [CLAIMS.contentItems]: items,
    ...(settings.data && { [CLAIMS.dlData]: settings.data }),
    ...(message && { [CLAIMS.dlMessage]: String(message).slice(0, 200) }),
  }
  return { url: settings.returnUrl, jwt: await signJwt(payload, key) }
}
