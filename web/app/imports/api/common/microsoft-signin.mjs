// Continue with Microsoft: the rules of our small Meteor OAuth service (server/social-signin/microsoft.js and
// imports/api/client/microsoft-signin.js), without Meteor.
//
// Why our own service and not a community accounts-microsoft package: Meteor ships no Microsoft
// login, the community packages are unmaintained or not Meteor 3 (async) ready, and the existing
// single sign-on code (server/sso/oidc.mjs) is per team connection with its own tickets and session
// rules. Meteor's own oauth and oauth2 packages do the hard parts (the popup or redirect, the state,
// the pending credential, the login handler); this file adds only Microsoft's address, and
// server/social-signin/microsoft-token.mjs how its ID token is read: every page has this one from the start, so nothing
// of the server's belongs here. The app registration is multi-tenant with personal accounts ("common").
export const MICROSOFT_TENANT = 'common'
export const MICROSOFT_AUTHORIZE = `https://login.microsoftonline.com/${MICROSOFT_TENANT}/oauth2/v2.0/authorize`
export const MICROSOFT_SCOPE = 'openid email profile'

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
