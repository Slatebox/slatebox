// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Connecting Google Cloud and Azure for Living architecture: infrastructure. One click opens the vendor's
// own page in the sign-in window, the person approves, and they pick the projects or subscriptions to draw
// (the recipe's own settings hold the picks: a run reads those and nothing else).
//
// Both go through Slatebox's sign-in (signin.mjs startNative), like Microsoft, Miro and Canva: a random
// single-use state, PKCE S256, tied to the browser that began it, over in 10 minutes, and one address the
// vendor sends people back to: <this Slatebox>/connectors/oauth/callback. Nobody makes an app of their own:
//   gcp    the Google OAuth client Drive and Classroom use (settings.googleDocs.web), asking for
//          read-only scopes only (providers/gcp.mjs askScopes)
//   azure  a Microsoft app of its own (Admin › AI control › Integration apps, Microsoft Azure), asking for
//          Azure Service Management user_impersonation. Microsoft has no read-only one, so what keeps it to
//          reading is providers/azure.mjs readOnlyFetch. It is never the app "Continue with Microsoft" uses,
//          and is turned down if someone enters that one: a school approves the sign-in app for everyone in
//          it, and must never be asked about Azure.
//
// Off until the owner's step is done (docs/infra-gcp.md, docs/infra-azure.md):
//   gcp    settings.connectors.google.verifiedScopes names a read-only scope that lists projects. The
//          others are named there too: each is asked for only once Google verified it.
//   azure  its app is entered, and settings.infra.azure.enabled is true
//
// Where things are kept: the tokens sealed in the vault (credentials.mjs: google://cloud, infra:azure),
// renewed there under its lease, never in a browser, a log line or an answer. One row per person and cloud
// (cloudAccounts, `${userId}:gcp`) says it is connected on purpose, with the names of the projects or
// subscriptions they can see, shown to them alone, and to an agent of theirs whose token holds recipes:grant
// (recipes/service.mjs pickerOptions). A connection is a person's own: a recipe reads with
// its owner's, so someone who leaves a team takes theirs along and that team's recipes stop
// (recipes/service.mjs ownerLostAccess). In two teams, each team's recipe reads only what was picked in it.
//
// Google ends everything a person allowed this client when any one token is revoked, so Cloud is revoked at
// Google only when neither Drive nor Classroom is connected too (sharesGoogle); else it is forgotten here.
// Microsoft has no address that ends one sign-in: Disconnect forgets it and says where to remove Slatebox.
import { randomBytes } from 'node:crypto'
import { GOOGLE_CLOUD_ADDRESS, AZURE_ACCOUNT_ADDRESS } from '../credential-accounts.mjs'
import { SCOPE_WRONG, SignInProblem, tokenResult } from '../oauth.mjs'
import { DRIVE_FILE_SCOPE, GOOGLE_ISSUER } from '../google/google.mjs'
import { microsoftCallbackRefusal } from '../../common/microsoft-words.mjs'
import { ALL_CLASSROOM_SCOPES } from '/imports/api/common/google-classroom.mjs'
import { GCP_READ_SCOPES, askScopes, leftOut, listProjects, listsProjects } from './providers/gcp.mjs'
import { AZURE_SCOPE, AZURE_SIGNIN, azureAuthorizeUrl, checkGrantedScopes, listSubscriptions } from './providers/azure.mjs'

export const GOOGLE_AUTHORIZE = 'https://accounts.google.com/o/oauth2/v2/auth'
export const CLOUD_KINDS = Object.freeze({ gcp: 'googlecloud', azure: 'azure' })
const ADDRESS = Object.freeze({ gcp: GOOGLE_CLOUD_ADDRESS, azure: AZURE_ACCOUNT_ADDRESS })
export const CLOUD_CONNECT_LIMITS = Object.freeze({ places: 500, freshMs: 10 * 60 * 1000, waitMs: 10 * 1000 })
export const MANAGE_URL = Object.freeze({ gcp: 'https://myaccount.google.com/connections', azure: 'https://myapplications.microsoft.com/' })

const IDENTITY = new Set(['openid', 'email', 'profile', 'https://www.googleapis.com/auth/userinfo.email', 'https://www.googleapis.com/auth/userinfo.profile'])
const SHARED_GOOGLE = new Set([DRIVE_FILE_SCOPE, ...ALL_CLASSROOM_SCOPES])
const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const azureIssuer = (directory) => `https://login.microsoftonline.com/${directory}/v2.0`
const directoryOf = (issuer) => /^https:\/\/login\.microsoftonline\.com\/([0-9a-z-]+)\/v2\.0$/i.exec(issuer || '')?.[1] || AZURE_SIGNIN.authority

export const AZURE_WORDS = Object.freeze({
  admin: 'Your organization wants an administrator to approve Slatebox first. Ask a Microsoft Entra administrator to connect Azure in Slatebox once and tick "Consent on behalf of your organization", then connect again.',
  personal: 'That is a personal Microsoft account, or one from outside that directory. Type the Directory ID your Azure subscription is in (Azure portal, Microsoft Entra ID, Overview: Tenant ID) and connect again.',
})
export const EMPTY_WORDS = Object.freeze({
  gcp: 'This Google account sees no Google Cloud projects. Connect with the account you use for Google Cloud, or ask for the Viewer role on a project.',
  azure: 'This Microsoft account sees no Azure subscriptions. Connect with the account you use for Azure, or ask for the Reader role on a subscription.',
})
const LIST_FAILED = Object.freeze({
  gcp: 'Google did not list your projects just now. Open this again in a minute.',
  azure: 'Azure did not list your subscriptions just now. Open this again in a minute.',
})
// It answered too late, or asked for a longer wait than somebody at the settings is kept waiting (CLOUD_CONNECT_LIMITS.waitMs).
export const BUSY_WORDS = Object.freeze({
  gcp: 'Google Cloud is busy and did not list your projects. Try again in a minute.',
  azure: 'Azure is busy and did not list your subscriptions. Try again in a minute.',
})
// Google took the sign-in and then would not list projects with it: ours to fix, not the person's.
export const LIST_REFUSED = 'Google does not let Slatebox list your projects with the access it asked for. This is for Slatebox to fix; nothing is wrong with your account.'

/** The scopes to ask Google for: the read-only ones Google verified for this Slatebox, and no other. */
export const gcpScopes = (settings = {}) => askScopes([].concat(settings?.connectors?.google?.verifiedScopes || []))
/** Offered once Google verified a read-only scope that lists projects for this Slatebox's OAuth client. */
export const gcpOffered = (settings = {}) => listsProjects(gcpScopes(settings))
export const azureOffered = (settings = {}) => settings?.infra?.azure?.enabled === true

/** The sign-in address on Google's own page. include_granted_scopes false: nothing but these comes with it. */
export function gcpAuthorizeUrl({ clientId, redirectUri, state, challenge, scopes }) {
  const params = new URLSearchParams({
    client_id: clientId, response_type: 'code', redirect_uri: redirectUri, scope: scopes.join(' '), state,
    code_challenge: challenge, code_challenge_method: 'S256', access_type: 'offline', include_granted_scopes: 'false', prompt: 'consent select_account',
  })
  return `${GOOGLE_AUTHORIZE}?${params}`
}

const refuse = (status, code, message) => {
  throw Object.assign(new Error(message), { status, code })
}
const failSignIn = (code, message) => {
  throw new SignInProblem(code, message)
}

/**
 * deps: { vault, accounts { get(id), put(doc), update(id, set), remove(id) }, signIn (signin.mjs), fetch (the clouds' guarded
 *         fetch), google() → googleSettings(...), azureApp() → { clientId, clientSecret } | null (the app of its
 *         own), signInClientId() → the client id "Continue with Microsoft" uses, or null, settings(),
 *         sharesGoogle(userId) → whether Drive or Classroom stands on the same Google grant, audit (this server's
 *         own lines), record(entry) (the activity log), now, log, waitMs: how long a list of places may take }
 */
export function createCloudConnect({ vault, accounts, signIn, fetch, google, azureApp, signInClientId = async () => null, settings = () => ({}), sharesGoogle = async () => false, audit = () => {}, record = async () => {}, now = Date.now, log = console, waitMs = CLOUD_CONNECT_LIMITS.waitMs }) {
  const rowId = (userId, provider) => `${userId}:${provider}`
  const rowOf = (userId, provider) => accounts.get(rowId(userId, provider))
  const gone = (changed) => changed === 0 || changed === false
  // unsure whether Drive or Classroom stands on the grant: then it is never revoked
  const shares = (userId) => Promise.resolve().then(() => sharesGoogle(userId)).catch(() => true)

  function known(provider) {
    if (!Object.hasOwn(CLOUD_KINDS, provider)) refuse(400, 'invalid_request', 'That cloud connects another way.')
  }

  /** What a run or a list reads with: the person's token, asked for (and renewed) as it is needed. */
  function contextFor(userId, provider, { scopes = null } = {}) {
    const token = ({ force = false } = {}) => vault.tokenFor(userId, ADDRESS[provider], { force })
    return provider === 'gcp' ? { fetch, token, ...(scopes && { scopes }) } : { fetch, accessToken: () => token() }
  }

  // Asked while somebody looks at the settings, or in the sign-in window: over after waitMs, whatever the cloud asks for.
  async function listPlaces(userId, provider) {
    const busy = () => Object.assign(new Error('The cloud is busy.'), { code: 'busy' })
    const until = performance.now() + waitMs
    const sleep = (ms) => (performance.now() + ms >= until ? Promise.reject(busy()) : new Promise((resolve) => setTimeout(resolve, ms)))
    let timer
    const late = new Promise((_, reject) => { timer = setTimeout(() => reject(busy()), waitMs) })
    try {
      return await Promise.race([readPlaces(userId, provider, sleep), late])
    } finally {
      clearTimeout(timer)
    }
  }
  async function readPlaces(userId, provider, sleep) {
    if (provider === 'gcp') {
      const capped = []
      const found = await listProjects({ ...contextFor(userId, 'gcp'), limits: { projects: CLOUD_CONNECT_LIMITS.places } }, { capped })
      return { places: found.map((p) => ({ id: p.projectId, name: p.name })).sort((a, b) => a.name.localeCompare(b.name)), more: capped.length > 0 }
    }
    const found = await listSubscriptions({ ...contextFor(userId, 'azure'), sleep }, { max: CLOUD_CONNECT_LIMITS.places })
    return { places: found.items, more: found.more }
  }

  /**
   * Whether the person connected this cloud, and what they can pick, never a token:
   * { connected, again? (the sign-in ended: connect again), places, more?, note?, retry? (worth asking again), left? (what a box left
   * unticked at Google keeps out, in words) }. The names are read again when older than ten minutes.
   */
  async function status(userId, provider) {
    known(provider)
    let row = await rowOf(userId, provider)
    if (!row) return { connected: false }
    const ended = async () => {
      const doc = await vault.describe(userId, ADDRESS[provider]).catch(() => null)
      return !doc || doc.status === 'needs_sign_in'
    }
    if (await ended()) return { connected: false, again: true }
    let { places = [], more = false } = row
    let failed = null
    const at = row.placesAt ? new Date(row.placesAt).getTime() : 0
    if (!places.length || now() - at > CLOUD_CONNECT_LIMITS.freshMs) {
      try {
        ;({ places, more } = await listPlaces(userId, provider))
        // disconnected, or signed in anew, while it was listed: what this sign-in saw is neither kept nor shown
        if (gone(await accounts.update(row._id, { places, more, placesAt: new Date(now()) }, { signInId: row.signInId ?? null }))) {
          row = await rowOf(userId, provider)
          if (!row) return { connected: false }
          ;({ places = [], more = false } = row)
          // the new sign-in is still listing its own
          if (!places.length) failed = 'later'
        }
      } catch (error) {
        // the vendor refused the sign-in on the way: say so instead of showing yesterday's list
        if (await ended()) return { connected: false, again: true }
        failed = `${error?.code || 'failed'}`.slice(0, 60)
        log.warn?.(`[clouds] ${provider} did not list ${provider === 'gcp' ? 'projects' : 'subscriptions'}: ${failed}`)
      }
    }
    const left = provider === 'gcp' ? leftOut(gcpScopes(settings()), row.scopes || []) : []
    const note = places.length ? null : failed ? (provider === 'gcp' && failed === 'scope' ? LIST_REFUSED : (failed === 'busy' ? BUSY_WORDS : LIST_FAILED)[provider]) : EMPTY_WORDS[provider]
    return { connected: true, places, ...(more && { more: true }), ...(note && { note }), ...(!places.length && failed && failed !== 'scope' && { retry: true }), ...(left.length && { left }) }
  }

  async function appFor(provider) {
    if (provider === 'gcp') {
      const cfg = google()
      return cfg?.clientId && cfg?.clientSecret ? { provider: 'google', clientId: cfg.clientId, clientSecret: cfg.clientSecret, oauth: cfg.bases.oauth } : null
    }
    const app = await azureApp()
    if (!app?.clientId || !app?.clientSecret) return null
    // Schools approve the sign-in app for everyone in them: Azure is never asked for through it.
    if (`${(await signInClientId()) || ''}`.toLowerCase() === app.clientId.toLowerCase()) {
      log.warn?.('[clouds] azure is off: the app entered for it is the one Continue with Microsoft uses. Register an app only for Azure.')
      return null
    }
    // provider: what the vault asks secretFor with on a renewal
    return { provider: 'azure', clientId: app.clientId, clientSecret: app.clientSecret }
  }
  /** Whether Connect can work here for this cloud: its owner step is done and there is an app to sign in with. */
  async function ready(provider) {
    known(provider)
    if (!(provider === 'gcp' ? gcpOffered(settings()) : azureOffered(settings()))) return false
    return Boolean((await appFor(provider)) && vault.available())
  }

  /** Connect: → { flowId, authHost } for the sign-in window. directory: Azure only, the Directory ID to sign in to. */
  async function start(userId, provider, { directory = null } = {}) {
    known(provider)
    if (typeof userId !== 'string' || !userId) refuse(401, 'sign_in', 'Sign in to Slatebox first.')
    if (!(await ready(provider))) refuse(409, 'not_set_up', provider === 'gcp' ? 'Google Cloud is not set up on this Slatebox yet.' : 'Azure is not set up on this Slatebox yet.')
    const app = await appFor(provider)
    const at = `${directory ?? ''}`.trim().toLowerCase()
    if (provider === 'azure' && at && !GUID.test(at)) refuse(400, 'invalid_request', 'A Directory ID looks like 1a2b3c4d-1a2b-1a2b-1a2b-1a2b3c4d5e6f. Leave it empty to use your work account\'s own directory.')
    const tenant = at || AZURE_SIGNIN.authority
    const scopes = provider === 'gcp' ? gcpScopes(settings()) : [...AZURE_SIGNIN.scopes]
    try {
      return await signIn.startNative({
        userId, kind: CLOUD_KINDS[provider], pkce: true, scopes,
        issuer: provider === 'gcp' ? GOOGLE_ISSUER : azureIssuer(tenant),
        authorize: (state, redirectUri, challenge) => (provider === 'gcp'
          ? gcpAuthorizeUrl({ clientId: app.clientId, redirectUri, state, challenge, scopes })
          : azureAuthorizeUrl({ clientId: app.clientId, redirectUri, state, codeChallenge: challenge, tenant })),
      })
    } catch (error) {
      if (error instanceof SignInProblem) refuse(422, error.code, error.message)
      throw error
    }
  }

  async function exchange(app, endpoint, flow, code, verifier, extra, vendor) {
    let json = null
    try {
      const body = new URLSearchParams({ grant_type: 'authorization_code', code, redirect_uri: flow.redirectUri, client_id: app.clientId, client_secret: app.clientSecret, code_verifier: verifier, ...extra })
      const response = await fetch(endpoint, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: body.toString() })
      json = await response.json().catch(() => null)
    } catch {
      failSignIn('token_failed', `Couldn't reach ${vendor}. Try again in a minute.`)
    }
    const tokens = tokenResult(json, now())
    if (!tokens || tokens.error) failSignIn('token_failed', `${vendor} didn't finish the sign-in. Try again.`)
    return tokens
  }

  async function keep(flow, provider, app, { issuer, server, tokens, scopes, extra = {} }) {
    await vault.save({
      userId: flow.userId, address: ADDRESS[provider], resource: null, issuer, kind: 'oauth',
      registration: { kind: 'preregistered', provider: app.provider, clientId: app.clientId }, server, tokens: { ...tokens, scopes },
    })
    // The row first, then the names to pick from, written only while it stands: a disconnect, a removed account or
    // another sign-in while they are listed is the last word. None, or a list that failed, still leaves it connected.
    const id = rowId(flow.userId, provider)
    const at = new Date(now())
    const before = await rowOf(flow.userId, provider)
    const signInId = randomBytes(9).toString('hex')
    await accounts.put({ _id: id, ownerId: flow.userId, provider, scopes, places: [], more: false, placesAt: null, signInId, connectedAt: before?.connectedAt || at, updatedAt: at, ...extra })
    if (!(await vault.describe(flow.userId, ADDRESS[provider]))) return void (await accounts.remove(id))
    // The activity log, as for a pasted key (recipes/service.mjs cloudsConnect; a disconnect is written there too). The vendor's answer
    // arrives with no session, so the person is named here. Which cloud, and nothing of what is in it.
    await Promise.resolve(record({ action: 'recipe.cloud_connected', actor: { kind: 'person', userId: flow.userId }, via: 'app', details: { provider } })).catch(() => {})
    const found = await listPlaces(flow.userId, provider).catch(() => null)
    if (found) await accounts.update(id, { places: found.places, more: Boolean(found.more), placesAt: new Date(now()) }, { signInId })
    audit({ action: 'cloud.connected', userId: flow.userId, provider, scopes: scopes.length, places: found?.places.length ?? null })
  }

  /** Google's callback (signin.mjs finish, kind 'googlecloud'). Throws SignInProblem with plain words. */
  async function finishGoogle(flow, code, { verifier } = {}) {
    const app = await appFor('gcp')
    if (!app) failSignIn('not_configured', 'Google is not set up on this server.')
    if (!verifier) failSignIn('unverified', 'Sign-in couldn\'t be verified. Try again.')
    const asked = (flow.scopes || []).filter((scope) => GCP_READ_SCOPES.includes(scope))
    const tokens = await exchange(app, `${app.oauth}/token`, flow, code, verifier, {}, 'Google')
    const granted = tokens.scopes.length ? tokens.scopes : asked
    const kept = asked.filter((scope) => granted.includes(scope))
    const shared = await shares(flow.userId)
    // A sign-in not kept is handed back, unless that would end one that stands (Drive's, Classroom's, or the
    // Cloud one from before this try).
    const giveBack = async () => {
      if (shared || (await rowOf(flow.userId, 'gcp'))) return
      const body = new URLSearchParams({ token: tokens.refreshToken || tokens.accessToken })
      await fetch(`${app.oauth}/revoke`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: body.toString() }).catch(() => {})
    }
    if (!listsProjects(kept)) {
      await giveBack()
      failSignIn('scope_missing', 'Google didn\'t allow a read-only look at your Google Cloud projects. Connect again and leave that box ticked.')
    }
    // More than was asked for is never kept. (Google may name what Drive or Classroom already hold from the
    // same client, only where the person connected them.)
    const extra = granted.filter((scope) => !asked.includes(scope) && !IDENTITY.has(scope) && !(shared && SHARED_GOOGLE.has(scope)))
    if (extra.length) {
      log.warn?.(`[clouds] scope_wrong: Google granted scopes Slatebox did not ask for: ${extra.join(' ')}`)
      await giveBack()
      failSignIn('scope_wrong', SCOPE_WRONG('Google'))
    }
    if (!tokens.refreshToken) {
      await giveBack()
      failSignIn('no_offline', 'Google didn\'t give Slatebox lasting access. Connect again.')
    }
    // A box left unticked: kept with what was allowed; the settings say what is left out (status().left).
    await keep(flow, 'gcp', app, {
      issuer: GOOGLE_ISSUER, tokens, scopes: kept,
      server: { issuer: GOOGLE_ISSUER, tokenEndpoint: `${app.oauth}/token`, revocationEndpoint: `${app.oauth}/revoke` },
    })
    return { host: 'accounts.google.com' }
  }

  /** Microsoft's callback (kind 'azure'). */
  async function finishAzure(flow, code, { verifier } = {}) {
    const app = await appFor('azure')
    if (!app) failSignIn('not_configured', 'Microsoft is not set up on this server.')
    if (!verifier) failSignIn('unverified', 'Sign-in couldn\'t be verified. Try again.')
    const directory = directoryOf(flow.issuer)
    const endpoint = AZURE_SIGNIN.token.replace('{tenant}', directory)
    const tokens = await exchange(app, endpoint, flow, code, verifier, { scope: AZURE_SIGNIN.scopes.join(' ') }, 'Microsoft')
    let scopes
    try {
      scopes = checkGrantedScopes(tokens.scopes.length ? tokens.scopes : [...AZURE_SIGNIN.scopes])
    } catch (error) {
      if (error?.code === 'scope_wrong') log.warn?.('[clouds] scope_wrong: Microsoft granted more than Slatebox asked for')
      failSignIn(error?.code || 'token_failed', error?.message || 'Microsoft didn\'t finish the sign-in. Try again.')
    }
    if (!tokens.refreshToken) failSignIn('no_offline', 'Microsoft didn\'t give Slatebox lasting access. Connect again.')
    await keep(flow, 'azure', app, {
      issuer: flow.issuer, tokens, scopes, extra: { directory: directory === AZURE_SIGNIN.authority ? null : directory },
      // Microsoft wants the scopes again on every renewal; one that comes back with more is dropped.
      server: { issuer: flow.issuer, tokenEndpoint: endpoint, noResource: true, refreshScopes: [...AZURE_SIGNIN.scopes], allowedScopes: [AZURE_SCOPE, 'https://management.azure.com/.default', 'offline_access', 'openid', 'profile', 'email'] },
    })
    return { host: 'login.microsoftonline.com' }
  }

  /** What the vendor's own error on the way back means, in words, or null for the usual "canceled". */
  function refusal(provider, query = {}) {
    if (provider === 'azure') {
      // the person pressed Cancel on Microsoft's own approval page (AADSTS65004): the usual "canceled"
      if (/\bAADSTS65004\b/.test(`${query.error_description ?? ''}`)) return null
      const said = microsoftCallbackRefusal(query)
      if (!said) return null
      log.warn?.(`[clouds] azure connect refused: ${said.microsoftError}`)
      return { code: said.code, message: said.code === 'microsoft_admin_needed' ? AZURE_WORDS.admin : AZURE_WORDS.personal }
    }
    if (query.error === 'admin_policy_enforced' || query.error === 'org_internal') return { code: 'google_admin_needed', message: 'Your Google Workspace administrator has to allow Slatebox first (Google Admin console, Security, API controls, App access control). Ask them, then connect again.' }
    return null
  }

  /** Forgets the sign-in and what it could see. → { connected: false, manageUrl } (where to end it at the vendor too) */
  async function disconnect(userId, provider) {
    known(provider)
    const revoke = provider === 'gcp' ? !(await shares(userId)) : true
    const out = await vault.remove(userId, ADDRESS[provider], { revoke })
    await accounts.remove(rowId(userId, provider))
    audit({ action: 'cloud.disconnected', userId, provider, revoked: Boolean(out?.revoked) })
    return { connected: false, ...(!out?.revoked && { manageUrl: MANAGE_URL[provider] }) }
  }

  /** The account is being removed: both clouds forgotten, whatever one of them answers. */
  async function forgetPerson(userId) {
    for (const provider of Object.keys(CLOUD_KINDS)) {
      const revoke = provider === 'gcp' ? !(await shares(userId)) : true
      await vault.remove(userId, ADDRESS[provider], { revoke }).catch(() => {})
      await accounts.remove(rowId(userId, provider)).catch(() => {})
    }
  }

  return {
    ready, start, status, refusal, disconnect, forgetPerson,
    /** Try again after a Cancel (signin.mjs again): the canceled flow's own directory, where one was typed. */
    restart: (userId, provider, flow = null) => {
      const directory = provider === 'azure' ? directoryOf(flow?.issuer) : null
      return start(userId, provider, { directory: directory && directory !== AZURE_SIGNIN.authority ? directory : null })
    },
    /** One run's read context, with the scopes the person allowed; null when they have not connected it. */
    async contextOf(userId, provider) {
      known(provider)
      const row = await rowOf(userId, provider)
      return row ? contextFor(userId, provider, { scopes: row.scopes || [] }) : null
    },
    natives: { [CLOUD_KINDS.gcp]: finishGoogle, [CLOUD_KINDS.azure]: finishAzure },
  }
}
