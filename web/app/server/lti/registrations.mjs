// An LMS registered with this server (a "platform" in LTI words): which issuer and client id its
// launches carry, where to send a sign-in (OIDC auth URL), where its keys are (JWKS) and where to ask
// for a service token. Made by Dynamic Registration (dynamic-registration.mjs) or entered by an
// administrator in Admin > Integration apps. Each one belongs to one Slatebox team: the school.
// Pure: no Meteor.
//
// A stored platform:
//   { _id, name, issuer, clientId, deploymentIds: [], authLoginUrl, authTokenUrl, authServer?,
//     keysetUrl, orgId, product?, via: 'dynamic' | 'manual', enabled, createdAt, updatedAt }

export class LtiError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}
export const refuse = (status, code, message) => {
  throw new LtiError(status, code, message)
}

export const PRODUCTS = Object.freeze({
  canvas: 'Canvas',
  moodle: 'Moodle',
  schoology: 'Schoology',
  'blackboard learn': 'Blackboard Learn',
  blackboard: 'Blackboard Learn',
  desire2learn: 'D2L Brightspace',
  brightspace: 'D2L Brightspace',
  d2l: 'D2L Brightspace',
  sakai: 'Sakai',
})
export const productName = (code) => PRODUCTS[String(code || '').toLowerCase()] || null

export const PLATFORM_LIMIT = 50
const ID = /^[!-~]{1,255}$/

/** An https address, or http on this machine for a self-hosted test LMS when allowHttp is set. */
export function cleanUrl(value, field, { allowHttp = false } = {}) {
  let url
  try {
    url = new URL(String(value || '').trim())
  } catch {
    refuse(400, 'invalid_request', `${field} is not a web address.`)
  }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.protocol !== 'https:' && !(allowHttp && url.protocol === 'http:' && local)) refuse(400, 'invalid_request', `${field} must start with https://.`)
  if (url.username || url.password) refuse(400, 'invalid_request', `${field} must not hold a user name or password.`)
  url.hash = ''
  return url.href
}

/** The issuer as the LMS writes it in its tokens: kept exactly (no trailing slash added or dropped). */
function cleanIssuer(value, options) {
  const text = String(value || '').trim()
  cleanUrl(text, 'Issuer', options)
  return text
}

function cleanId(value, field) {
  const text = String(value ?? '').trim()
  if (!ID.test(text)) refuse(400, 'invalid_request', `${field} is 1 to 255 visible characters.`)
  return text
}

/** A platform from what an administrator typed (or what Dynamic Registration found). */
export function normalizePlatform(input, { allowHttp = false } = {}) {
  const options = { allowHttp }
  const name = String(input?.name || '').trim().slice(0, 80) || productName(input?.product) || 'LMS'
  const deploymentIds = [...new Set((Array.isArray(input?.deploymentIds) ? input.deploymentIds : []).map((id) => cleanId(id, 'Deployment id')))]
  if (deploymentIds.length > 50) refuse(400, 'invalid_request', 'At most 50 deployment ids.')
  return {
    name,
    issuer: cleanIssuer(input?.issuer, options),
    clientId: cleanId(input?.clientId, 'Client id'),
    deploymentIds,
    authLoginUrl: cleanUrl(input?.authLoginUrl, 'Sign-in address (OIDC auth URL)', options),
    authTokenUrl: cleanUrl(input?.authTokenUrl, 'Token address', options),
    ...(input?.authServer && { authServer: String(input.authServer).trim().slice(0, 500) }),
    keysetUrl: cleanUrl(input?.keysetUrl, 'Key set address (JWKS URL)', options),
    ...(input?.product && { product: String(input.product).slice(0, 40) }),
  }
}

/** The platform a launch comes from: its issuer and the client id it named, enabled. */
export function platformFor(platforms, { issuer, clientId }) {
  return (platforms || []).find((p) => p.enabled !== false && p.issuer === issuer && (!clientId || p.clientId === clientId)) || null
}

/** Whether a deployment may launch: one the platform lists, or any while it lists none yet. */
export const deploymentAllowed = (platform, deploymentId) =>
  typeof deploymentId === 'string' && deploymentId.length > 0 &&
  (!platform.deploymentIds?.length || platform.deploymentIds.includes(deploymentId))

/** What an administrator sees of a platform (nothing here is secret: an LMS's addresses and ids). */
export function describePlatform(p) {
  return {
    id: p._id,
    name: p.name,
    product: p.product ? productName(p.product) || p.product : null,
    issuer: p.issuer,
    clientId: p.clientId,
    deploymentIds: p.deploymentIds || [],
    authLoginUrl: p.authLoginUrl,
    authTokenUrl: p.authTokenUrl,
    keysetUrl: p.keysetUrl,
    orgId: p.orgId || null,
    via: p.via || 'manual',
    enabled: p.enabled !== false,
    lastLaunchAt: p.lastLaunchAt ? new Date(p.lastLaunchAt).toISOString() : null,
  }
}

/** The addresses an LMS administrator enters for Slatebox (manual registration). */
export function toolAddresses(origin) {
  return {
    loginUrl: `${origin}/lti/login`,
    launchUrl: `${origin}/lti/launch`,
    deepLinkUrl: `${origin}/lti/launch`,
    jwksUrl: `${origin}/lti/jwks`,
    domain: new URL(origin).host,
  }
}
