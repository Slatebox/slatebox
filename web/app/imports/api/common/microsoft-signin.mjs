// Continue with Microsoft: the rules of our small Meteor OAuth service (server/social-signin/microsoft.js and
// imports/api/client/microsoft-signin.js), without Meteor.
//
// Why our own service and not a community accounts-microsoft package: Meteor ships no Microsoft
// login, the community packages are unmaintained or not Meteor 3 (async) ready, and the existing
// single sign-on code (server/sso/oidc.mjs) is per team connection with its own tickets and session
// rules. Meteor's own oauth and oauth2 packages do the hard parts (the popup or redirect, the state,
// the pending credential, the login handler); this file adds only Microsoft's endpoints and how to read
// its ID token. The app registration is multi-tenant with personal accounts ("common").
//
// The ID token comes straight from Microsoft's token endpoint over TLS, in exchange for our code and
// client secret, so its signature need not be checked again (OpenID Connect Core 3.1.3.7, item 6); its
// issuer, audience and lifetime still are.
export const MICROSOFT_TENANT = 'common'
export const MICROSOFT_AUTHORIZE = `https://login.microsoftonline.com/${MICROSOFT_TENANT}/oauth2/v2.0/authorize`
export const MICROSOFT_TOKEN = `https://login.microsoftonline.com/${MICROSOFT_TENANT}/oauth2/v2.0/token`
export const MICROSOFT_SCOPE = 'openid email profile'

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The claims of a JWT, unverified (see above), or null. */
export function jwtClaims(token) {
  if (typeof token !== 'string') return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  try {
    const claims = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'))
    return claims && typeof claims === 'object' ? claims : null
  } catch {
    return null
  }
}

/**
 * The checked claims of Microsoft's ID token for our client, or throws: issued by Microsoft for the
 * tenant it names, to this client, not expired, with a tenant and an object id.
 */
export function checkedMicrosoftClaims(idToken, { clientId, now = Date.now() }) {
  const claims = jwtClaims(idToken)
  if (!claims) throw new Error('Microsoft sent no readable ID token.')
  if (!GUID.test(String(claims.tid || '')) || !GUID.test(String(claims.oid || ''))) throw new Error('Microsoft\'s ID token names no tenant or account.')
  if (claims.iss !== `https://login.microsoftonline.com/${claims.tid}/v2.0`) throw new Error('Microsoft\'s ID token has another issuer.')
  const audience = Array.isArray(claims.aud) ? claims.aud : [claims.aud]
  if (!audience.includes(clientId)) throw new Error('Microsoft\'s ID token is for another app.')
  const seconds = Math.floor(now / 1000)
  if (!Number.isFinite(claims.exp) || claims.exp < seconds - 300) throw new Error('Microsoft\'s ID token has expired.')
  if (Number.isFinite(claims.nbf) && claims.nbf > seconds + 300) throw new Error('Microsoft\'s ID token is not valid yet.')
  return claims
}

/** What Meteor keeps under services.microsoft: who it is (tenant + object id), never a token. */
export function microsoftServiceData(claims) {
  const text = (value) => (typeof value === 'string' ? value.trim().slice(0, 320) : undefined)
  return {
    id: `${String(claims.tid).toLowerCase()}.${String(claims.oid).toLowerCase()}`,
    tid: String(claims.tid).toLowerCase(),
    oid: String(claims.oid).toLowerCase(),
    ...(text(claims.email) && { email: text(claims.email).toLowerCase() }),
    ...(claims.xms_edov !== undefined && { xms_edov: claims.xms_edov === true || claims.xms_edov === 'true' || claims.xms_edov === 1 }),
    ...(text(claims.name) && { name: text(claims.name) }),
    ...(text(claims.given_name) && { given_name: text(claims.given_name) }),
    ...(text(claims.family_name) && { family_name: text(claims.family_name) }),
    ...(text(claims.preferred_username) && { preferred_username: text(claims.preferred_username) }),
  }
}

/** The authorize address the browser opens (popup or redirect). */
export function microsoftAuthorizeUrl({ clientId, redirectUri, state, loginHint }) {
  const params = new URLSearchParams({
    client_id: clientId,
    response_type: 'code',
    response_mode: 'query',
    redirect_uri: redirectUri,
    scope: MICROSOFT_SCOPE,
    state,
    prompt: 'select_account',
  })
  if (typeof loginHint === 'string' && loginHint) params.set('login_hint', loginHint)
  return `${MICROSOFT_AUTHORIZE}?${params.toString()}`
}

/** The token request's form body. */
export function microsoftTokenBody({ clientId, secret, code, redirectUri }) {
  return new URLSearchParams({ client_id: clientId, client_secret: secret, code, grant_type: 'authorization_code', redirect_uri: redirectUri, scope: MICROSOFT_SCOPE }).toString()
}
