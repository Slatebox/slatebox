// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Adding Slatebox from Zoom's side (the Zoom App Marketplace), before anyone signs in to Slatebox.
// Two ways in, one ending:
//   install()    the listing's Direct Install URL, GET <origin>/connectors/oauth/install/zoom
//                (routes.mjs): a flow with a state, tied to this browser, and a 302 to Zoom's own
//                Allow page (signin.mjs startInstall). Zoom recommends a landing page that makes the
//                state; this is it.
//   stateless(code)  Zoom's own Add button on the listing sends the person to the redirect URL with
//                a code and no state (Zoom documents no state for that path). signin.mjs holdStateless:
//                the code is used once, exchanged at once, and held for this browser for ten minutes.
// Either way Zoom's grant is held, sealed, on the flow until this same browser, signed in to
// Slatebox, presses Connect on /integrations/zoom/installed (claimInstall): then it is kept as that
// person's Zoom sign-in (keepInstall), the same record the Zoom card's own sign-in makes (its MCP
// address, Zoom's issuer, the pre-registered app), so choosing what Slatebox may read is the
// Integrations walkthrough's usual step. A grant nobody claimed is revoked at Zoom (dropInstall).
// The authorize address names no scopes: Zoom grants the app's own (read-only) scopes. The Direct
// Install URL uses PKCE (S256), as the card's sign-in does; a code from the Marketplace button has
// none (Zoom made it), so it is exchanged without. The app's secret goes in an Authorization header,
// as Zoom requires.
import { exchangeCode, revokeToken, SignInProblem } from './oauth.mjs'

export const ZOOM_ISSUER = 'https://zoom.us'
// the Zoom card's address (common/gallery.mjs), which is also its protected resource
export const ZOOM_ADDRESS = 'https://mcp.zoom.us/mcp/zoom/streamable'
export const ZOOM_AUTHORIZE = 'https://zoom.us/oauth/authorize'
// What Zoom's metadata says (https://zoom.us/.well-known/oauth-authorization-server, 2026-12-02) with
// KNOWN_PROVIDERS.zoom's revocation and client authentication: what the card's sign-in saves.
export const ZOOM_SERVER = Object.freeze({
  issuer: ZOOM_ISSUER,
  tokenEndpoint: 'https://zoom.us/oauth/token',
  revocationEndpoint: 'https://zoom.us/oauth/revoke',
  revocation: 'zoom',
  tokenAuth: 'basic',
})

const NOT_SET_UP = 'Zoom is not set up on this server yet.'
const fail = (code, message) => {
  throw new SignInProblem(code, message)
}

/**
 * signIn: signin.mjs createSignIn; vault: credentials.mjs; apps(): the Integration apps (apps.zoom:
 * { clientId, clientSecret }); fetch: the sign-in fetch; audit(entry).
 */
export function createZoomInstall({ signIn, vault, apps, fetch, audit = () => {} }) {
  async function appOf() {
    const app = (await Promise.resolve(apps()).catch(() => null))?.zoom
    return app?.clientId && app?.clientSecret ? app : null
  }
  const client = (app) => ({ clientId: app.clientId, clientSecret: app.clientSecret })

  /** Whether this server can take an install from Zoom (its Zoom app is entered). */
  const configured = async () => Boolean(await appOf())

  /** The Direct Install URL's start. → { authorizeUrl, binding, flowId } */
  async function install() {
    const app = await appOf()
    if (!app) fail('not_configured', NOT_SET_UP)
    return signIn.startInstall({
      kind: 'zoom',
      issuer: ZOOM_ISSUER,
      pkce: true,
      authorize: (state, redirectUri, challenge) => `${ZOOM_AUTHORIZE}?${new URLSearchParams({ response_type: 'code', client_id: app.clientId, redirect_uri: redirectUri, state, code_challenge: challenge, code_challenge_method: 'S256' })}`,
    })
  }

  /** A code with no state (the Marketplace's Add button). → signin.mjs holdStateless's answer */
  async function stateless(code) {
    if (!(await appOf())) fail('unverified', 'Sign-in couldn\'t be verified. Try again.')
    return signIn.holdStateless({ kind: 'zoom', issuer: ZOOM_ISSUER, code })
  }

  /** The code for Zoom's tokens (an install's flow only; verifier: the Direct Install URL's). → { host, held: tokens } */
  async function finishInstall(flow, code, { verifier = null } = {}) {
    if (!flow?.install) fail('not_configured', NOT_SET_UP)
    const app = await appOf()
    if (!app) fail('not_configured', NOT_SET_UP)
    // no resource (the code was issued without one); a verifier only where Slatebox made the challenge
    const tokens = await exchangeCode({ server: { ...ZOOM_SERVER, noResource: true }, client: client(app), code, verifier, redirectUri: flow.redirectUri, resource: null, fetch })
    if (!tokens || tokens.error || !tokens.accessToken) fail('token_failed', 'Zoom didn\'t finish the sign-in. Add Slatebox to Zoom again.')
    return { host: 'Zoom', held: { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken || null, expiresAt: tokens.expiresAt || null, scopes: tokens.scopes || [] } }
  }

  /** A held install, claimed by the person signed in in that browser: kept as their Zoom sign-in. */
  async function keepInstall(flow, userId, held) {
    const app = await appOf()
    if (!app) {
      await dropInstall(held)
      fail('not_configured', NOT_SET_UP)
    }
    if (!held?.accessToken) fail('token_failed', 'Zoom didn\'t finish connecting. Add Slatebox to Zoom again.')
    await vault.save({
      userId,
      address: ZOOM_ADDRESS,
      resource: ZOOM_ADDRESS,
      issuer: ZOOM_ISSUER,
      kind: 'oauth',
      registration: { kind: 'preregistered', clientId: app.clientId, provider: 'zoom' },
      server: ZOOM_SERVER,
      tokens: held,
    })
    audit({ kind: 'zoom_install_kept', stateless: Boolean(flow?.stateless) })
    return { host: 'Zoom' }
  }

  /** A held install nobody claimed: both tokens given back to Zoom. → true when Zoom confirmed */
  async function dropInstall(held) {
    const app = await appOf()
    if (!app || !held) return false
    const access = await revokeToken({ server: ZOOM_SERVER, client: client(app), token: held.accessToken, hint: 'access_token', fetch })
    const refresh = held.refreshToken ? await revokeToken({ server: ZOOM_SERVER, client: client(app), token: held.refreshToken, hint: 'refresh_token', fetch }) : true
    audit({ kind: 'zoom_install_dropped', revoked: access && refresh })
    return access && refresh
  }

  return { configured, install, stateless, finishInstall, keepInstall, dropInstall }
}
