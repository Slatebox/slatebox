// LTI Dynamic Registration 1.0: an LMS administrator pastes Slatebox's registration address into
// the LMS; the LMS opens it with openid_configuration (where its configuration is) and, usually, a
// registration_token. Slatebox reads the configuration, sends its own (OpenID Connect Dynamic Client
// Registration with the LTI tool configuration claim) and keeps the client id and deployment the LMS
// answers with. Pure: no Meteor; fetch is passed in (in Slatebox Cloud, the public-address fetch).
//
// The registration address carries a one-time link an administrator made in Admin > Integration
// apps: it names the Slatebox team the LMS belongs to, and nothing registers without it.
import { CLAIMS, MESSAGE_TYPES, TOOL_SCOPES } from './claims.mjs'
import { cleanUrl, normalizePlatform, productName, refuse } from './registrations.mjs'

const asJson = async (res, what) => {
  try {
    return await res.json()
  } catch {
    refuse(502, 'registration_failed', `${what} was not JSON.`)
  }
}

/** Reads and checks the LMS's OpenID configuration. */
export async function readPlatformConfiguration({ url, token, fetch, allowHttp = false }) {
  const address = cleanUrl(url, 'The LMS configuration address', { allowHttp })
  const res = await fetch(address, { headers: { accept: 'application/json', ...(token && { authorization: `Bearer ${token}` }) } })
  if (!res.ok) refuse(502, 'registration_failed', `The LMS configuration could not be read (${res.status}).`)
  const config = await asJson(res, 'The LMS configuration')
  for (const field of ['issuer', 'authorization_endpoint', 'token_endpoint', 'jwks_uri', 'registration_endpoint'])
    if (typeof config?.[field] !== 'string' || !config[field]) refuse(502, 'registration_failed', `The LMS configuration has no ${field}.`)
  // The configuration must be the issuer's own: its address starts with the issuer (Dynamic Registration 3.5.1).
  if (!address.startsWith(config.issuer.replace(/\/?$/, '/')) && address !== config.issuer)
    refuse(502, 'registration_failed', 'The LMS configuration is not at its issuer\'s address.')
  const lti = config[CLAIMS.platformConfiguration]
  if (!lti || typeof lti !== 'object') refuse(502, 'registration_failed', 'The LMS does not describe itself as an LTI platform.')
  return config
}

/** What Slatebox registers as: an LTI 1.3 tool with Deep Linking, grades and class lists. */
export function toolConfiguration({ origin, name = 'Slatebox', config }) {
  const offered = Array.isArray(config?.scopes_supported) ? config.scopes_supported : TOOL_SCOPES
  const scope = TOOL_SCOPES.filter((s) => offered.includes(s)).join(' ')
  const messages = config?.[CLAIMS.platformConfiguration]?.messages_supported
  const deepLinking = !Array.isArray(messages) || messages.some((m) => m?.type === MESSAGE_TYPES.deepLinking)
  return {
    application_type: 'web',
    response_types: ['id_token'],
    grant_types: ['implicit', 'client_credentials'],
    initiate_login_uri: `${origin}/lti/login`,
    redirect_uris: [`${origin}/lti/launch`],
    client_name: name,
    jwks_uri: `${origin}/lti/jwks`,
    logo_uri: `${origin}/images/white_favicon_152x152.png`,
    token_endpoint_auth_method: 'private_key_jwt',
    ...(scope && { scope }),
    [CLAIMS.toolConfiguration]: {
      domain: new URL(origin).host,
      target_link_uri: `${origin}/lti/launch`,
      description: 'Slatebox: a shared canvas for diagrams, plans and presentations.',
      claims: ['iss', 'sub', 'name', 'given_name', 'family_name', 'email'],
      messages: deepLinking
        ? [{ type: MESSAGE_TYPES.deepLinking, target_link_uri: `${origin}/lti/launch`, label: 'Slatebox' }]
        : [],
    },
  }
}

/** Sends the registration. Answers the platform to store (normalizePlatform's shape, via 'dynamic'). */
export async function register({ config, token, origin, fetch, allowHttp = false }) {
  const body = toolConfiguration({ origin, config })
  const res = await fetch(cleanUrl(config.registration_endpoint, 'The LMS registration address', { allowHttp }), {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: JSON.stringify(body),
  })
  if (!res.ok) refuse(502, 'registration_failed', `The LMS refused the registration (${res.status}).`)
  const answer = await asJson(res, 'The LMS registration answer')
  if (typeof answer?.client_id !== 'string' || !answer.client_id) refuse(502, 'registration_failed', 'The LMS answered without a client id.')
  const deploymentId = answer[CLAIMS.toolConfiguration]?.deployment_id
  const product = config[CLAIMS.platformConfiguration]?.product_family_code
  return {
    ...normalizePlatform({
      name: productName(product) || new URL(config.issuer).host,
      issuer: config.issuer,
      clientId: answer.client_id,
      deploymentIds: typeof deploymentId === 'string' && deploymentId ? [deploymentId] : [],
      authLoginUrl: config.authorization_endpoint,
      authTokenUrl: config.token_endpoint,
      authServer: config.authorization_server,
      keysetUrl: config.jwks_uri,
      product,
    }, { allowHttp }),
    via: 'dynamic',
  }
}

/** The page's last step: tell the LMS the registration window may close (Dynamic Registration 3.6). */
export const CLOSE_SCRIPT = "(window.opener || window.parent).postMessage({ subject: 'org.imsglobal.lti.close' }, '*')"
