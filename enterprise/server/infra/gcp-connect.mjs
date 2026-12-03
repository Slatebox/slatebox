// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Connecting Google Cloud: the same Google sign-in Slatebox already uses for Drive
// (enterprise/server/google/google.mjs): the page's Google Identity Services code client (popup,
// redirect_uri "postmessage", offline access) hands this server a one-time code, the server exchanges
// it with Slatebox's own Google OAuth client (settings.googleDocs.web) and seals the tokens in the
// person's vault (credentials.mjs) at its own address, google://cloud, apart from Drive's google://drive.
// The page asks for GCP_SCOPES only and include_granted_scopes false, so this sign-in carries no Drive
// access and Drive's carries no Cloud access. No token ever reaches a browser, a log line or an answer.
// Disconnecting revokes it at Google (vault.remove).
//
// Offered only once Google has verified the scope for Slatebox's OAuth app
// (settings.connectors.google.verifiedScopes holds it): the read-only Cloud scope is a "sensitive"
// scope. Until then the card says it is coming and Connect is refused.
//
// OWNER STEPS before this works live (Google Cloud console, the project that owns Slatebox's OAuth
// client, the same client settings.googleDocs.web names; nothing here makes accounts or keys):
//   1. APIs & Services > Library, in that project: turn on Cloud Resource Manager, Cloud Asset,
//      Compute Engine, Kubernetes Engine, Cloud SQL Admin, Cloud Storage, Cloud Run Admin, Cloud DNS,
//      Memorystore for Redis, Pub/Sub and Cloud Functions APIs. With a person's own sign-in, Google
//      checks quota against the OAuth client's project, so an API that is off there answers "API not
//      enabled" for every customer. Turning them on costs nothing; list calls are not billed. A
//      customer's project still needs the service itself in use for there to be anything to list.
//   2. Google Auth Platform > Data access: add https://www.googleapis.com/auth/cloud-platform.read-only.
//      Google lists it as sensitive.
//   3. While the app is in Testing (Audience > Test users), only listed test users can grant it, for
//      7 days a grant. To try it before verification: add the test accounts there, then set
//      settings.connectors.google.verifiedScopes to include the scope on the TEST cluster only.
//   4. Verification Center: submit the sensitive-scope verification: the privacy policy and home page
//      on the verified slatebox.com domain, a scope justification ("read-only inventory of the
//      customer's own Google Cloud resources to draw their architecture; no writes"), and a demo
//      video of the consent screen and the feature using it. Sensitive scopes need no CASA security
//      assessment (that is for restricted scopes). Expect days to a few weeks.
//   5. Once verified: add the scope to settings.connectors.google.verifiedScopes in prod settings.
//   6. Check which APIs honor the read-only scope with a test account (Google's discovery documents
//      list cloud-platform.read-only only on Resource Manager, Storage and DNS; the others list
//      cloud-platform or their own read-only scope). Any that answer "insufficient scopes" show as
//      skipped with reason "scope"; for those, either add their narrow read-only scope
//      (compute.readonly, container.read-only, run.readonly, redis.read-only) to the consent screen
//      and to settings.connectors.google.cloudScopes, through the same verification, or leave them
//      out. Cloud Asset Inventory, Cloud SQL Admin, Pub/Sub and Cloud Functions declare no read-only
//      scope at all: never ask for full cloud-platform for them (read-only by design).
import { randomBytes } from 'node:crypto'
import { SCOPE_WRONG, tokenResult } from '../oauth.mjs'
import { GOOGLE_CLOUD_ADDRESS } from '../credential-accounts.mjs'
import { CLOUD_READONLY_SCOPE, GCP_CARD, listProjects } from './providers/gcp.mjs'

// The vault address (credential-accounts.mjs knows it: the hourly sweep keeps it while its row stands).
export const GCP_ADDRESS = GOOGLE_CLOUD_ADDRESS
export const GCP_HOST = 'cloud.google.com'
export const GOOGLE_ISSUER = 'https://accounts.google.com'
// The narrow read-only scopes an owner may add after checking step 6 above, and nothing else.
export const GCP_NARROW_READ_SCOPES = Object.freeze([
  'https://www.googleapis.com/auth/compute.readonly',
  'https://www.googleapis.com/auth/container.read-only',
  'https://www.googleapis.com/auth/run.readonly',
  'https://www.googleapis.com/auth/redis.read-only',
])
const IDENTITY = new Set(['openid', 'email', 'profile', 'https://www.googleapis.com/auth/userinfo.email', 'https://www.googleapis.com/auth/userinfo.profile'])

/** The scopes the page asks for: the read-only Cloud scope, plus any narrow read-only ones configured. */
export function gcpScopes(settings = {}) {
  const extra = [].concat(settings.connectors?.google?.cloudScopes || []).filter((s) => GCP_NARROW_READ_SCOPES.includes(s))
  return [CLOUD_READONLY_SCOPE, ...new Set(extra)]
}
/** Offered when Google verified the read-only Cloud scope for this install's OAuth app. */
export const gcpOffered = (settings = {}) => [].concat(settings.connectors?.google?.verifiedScopes || []).includes(CLOUD_READONLY_SCOPE)

export class GcpConnectRefused extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}
const refuse = (status, code, message) => {
  throw new GcpConnectRefused(status, code, message)
}

/**
 * deps: vault (credentials.mjs), integrations (service.mjs's store), fetch (the guarded fetch),
 * config() -> googleSettings(...) (the OAuth client, bases.oauth), settings() -> the server's settings,
 * enabled() (the card is on in /admin/ai > Gallery), audit, now, log (scope names only, never tokens).
 */
export function createGcpConnect({ vault, integrations, fetch, config, settings = () => ({}), enabled = async () => true, audit = () => {}, now = Date.now, log = console }) {
  const integrationOf = async (userId) => (await integrations.findOne({ ownerId: userId, address: GCP_ADDRESS })) || null
  async function requireOn(principal) {
    if (!principal?.userId || principal.kind === 'guest' || principal.kind === 'visitor') refuse(401, 'sign_in', 'Save your account to connect Google Cloud.')
    if (!(await enabled())) refuse(403, 'disabled', 'Google Cloud is turned off on this server.')
    if (!gcpOffered(settings())) refuse(403, 'not_offered', 'Google Cloud is not available yet: Google is still reviewing Slatebox\'s read-only access.')
    const cfg = config()
    if (!cfg.clientId || !cfg.clientSecret) refuse(422, 'not_configured', 'Google is not set up on this server.')
    if (!vault?.available?.()) refuse(422, 'vault_off', 'Google Cloud needs the server\'s key-encryption key, which is not set.')
  }

  /** The person's read context for the provider: the vault's token, renewed on force. */
  const context = (userId, { signal = null } = {}) => ({ fetch, token: ({ force = false } = {}) => vault.tokenFor(userId, GCP_ADDRESS, { force }), signal })

  /** The card and this person's state: never a token. */
  async function status(principal) {
    const cfg = config()
    const row = principal?.userId ? await integrationOf(principal.userId) : null
    const on = await enabled()
    const offered = gcpOffered(settings())
    return {
      card: GCP_CARD,
      enabled: on,
      offered,
      configured: Boolean(cfg.clientId && cfg.clientSecret) && Boolean(vault?.available?.()),
      clientId: on && offered ? cfg.clientId : null,
      scopes: gcpScopes(settings()),
      connected: Boolean(row && row.status !== 'needs_sign_in'),
      ...(row && { integrationId: row._id, status: row.status, grantedScopes: row.scopes || [], account: row.account || null, projects: row.projects || [] }),
    }
  }

  /** The page's one-time code for tokens, sealed in the vault at google://cloud. */
  async function connect(principal, { code }) {
    await requireOn(principal)
    const cfg = config()
    const asked = gcpScopes(settings())
    if (typeof code !== 'string' || code.length < 8 || code.length > 2048) refuse(400, 'invalid_request', 'Google didn\'t send a sign-in code. Try again.')
    let json = null
    try {
      const params = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: 'postmessage', client_id: cfg.clientId, client_secret: cfg.clientSecret })
      const response = await fetch(`${cfg.bases.oauth}/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: params.toString() })
      json = await response.json().catch(() => null)
    } catch {
      refuse(502, 'google_unreachable', 'Couldn\'t reach Google. Try again in a minute.')
    }
    const tokens = tokenResult(json, now())
    if (!tokens || tokens.error) refuse(422, 'google_refused', 'Google didn\'t finish the sign-in. Try again.')
    const granted = tokens.scopes.length ? tokens.scopes : [...asked]
    const revokeNow = async () => {
      const params = new URLSearchParams({ token: tokens.refreshToken || tokens.accessToken })
      await fetch(`${cfg.bases.oauth}/revoke`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: params.toString() }).catch(() => {})
    }
    if (!granted.includes(CLOUD_READONLY_SCOPE)) {
      await revokeNow()
      refuse(422, 'scope_missing', 'Google didn\'t allow read-only access to Google Cloud. Connect again and leave that box ticked.')
    }
    // Anything beyond what was asked (full cloud-platform, Drive, ...): handed back, never kept.
    const extra = granted.filter((scope) => !asked.includes(scope) && !IDENTITY.has(scope))
    if (extra.length) {
      log.warn?.(`[gcp] scope_wrong: Google granted scopes Slatebox did not ask for: ${extra.join(' ')}`)
      await revokeNow()
      refuse(422, 'scope_wrong', SCOPE_WRONG('Google'))
    }
    if (!tokens.refreshToken) {
      await revokeNow()
      refuse(422, 'no_offline', 'Google didn\'t give Slatebox lasting access. Connect again.')
    }
    await vault.save({
      userId: principal.userId,
      address: GCP_ADDRESS,
      resource: null,
      issuer: GOOGLE_ISSUER,
      kind: 'oauth',
      registration: { kind: 'preregistered', provider: 'google', clientId: cfg.clientId },
      server: { issuer: GOOGLE_ISSUER, tokenEndpoint: `${cfg.bases.oauth}/token`, revocationEndpoint: `${cfg.bases.oauth}/revoke` },
      tokens: { ...tokens, scopes: granted },
    })
    // The projects the person can see, for the "pick the projects to draw" step (read-only).
    const projects = await listProjects(context(principal.userId)).catch(() => [])
    const at = new Date(now())
    const existing = await integrationOf(principal.userId)
    let integrationId = existing?._id
    const fields = { status: 'active', auth: { kind: 'oauth', issuer: GOOGLE_ISSUER }, scopes: granted, projects: projects.map((p) => ({ projectId: p.projectId, name: p.name })), updatedAt: at }
    if (existing) await integrations.update(existing._id, fields)
    else {
      integrationId = 'i' + randomBytes(9).toString('base64url').replace(/[^A-Za-z0-9]/g, 'x')
      await integrations.insert({
        _id: integrationId, ownerType: 'user', ownerId: principal.userId, kind: 'googlecloud', address: GCP_ADDRESS, host: GCP_HOST, galleryId: GCP_CARD.id,
        name: GCP_CARD.name, serverName: GCP_CARD.name, tools: [], rule: 'ask', colorIndex: 2, account: null, createdAt: at, lastUsedAt: null, ...fields,
      })
    }
    audit({ kind: 'gcp_connect', userId: principal.userId, scopes: granted.length, projects: projects.length })
    return { ok: true, integrationId, scopes: granted, projects: fields.projects }
  }

  /** Forget the sign-in: revoked at Google, unsealed from the vault, the row gone. */
  async function disconnect(principal) {
    if (!principal?.userId) refuse(401, 'sign_in', 'Sign in first.')
    const row = await integrationOf(principal.userId)
    await vault.remove(principal.userId, GCP_ADDRESS, { revoke: true }).catch(() => {})
    if (row) await integrations.remove(row._id)
    audit({ kind: 'gcp_disconnect', userId: principal.userId })
    return { ok: true }
  }

  return { status, connect, disconnect, context, integrationOf }
}
