// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A person signing in to an outside agent's server, in a popup, without Meteor:
//
//   plan    what signing in takes (read from the server's own metadata, every check in oauth.mjs)
//   start   a sign-in flow for one person and one address: PKCE verifier (sealed), a single-use
//           state, the registration (pre-registered app, CIMD, DCR or a pasted client id).
//           → a flow id. Nothing a token holder could forward: no address to open.
//   begin   the start route (POST, from the signed-in Slatebox page itself, with its login token):
//           only the person the flow belongs to may claim it, once; it is tied to this browser (an
//           HttpOnly cookie, so a callback link sent to someone else cannot finish it), and the
//           page sends its popup to the server's sign-in page. Someone sent a flow id cannot open
//           it: their browser is not signed in as the flow's owner.
//   finish  the callback route (<origin>/connectors/oauth/callback): the state is taken once, the
//           browser must be the one that began, and the one that began must be the flow's owner, `iss` is checked, the code is exchanged with the
//           verifier and the resource, and the tokens go into the vault (credentials.mjs)
//   status  the walkthrough's poll: pending, done or failed (with plain words)
//   again   Try again on the callback page after a Cancel on the provider's page (POST, from that page,
//           with the login token this browser holds): only the owner of a canceled native flow, once;
//           restarts[kind] makes a new flow the way Connect does, and it is begun for this browser
//   startNative  a native integration's own sign-in (Slack's OAuth v2): the same flow, state,
//           binding cookie and callback, with no MCP discovery; its callback hands the code to the
//           integration's own finisher (natives[kind]) instead of exchanging it here
//   startInstall  an install that starts at the vendor's listing, before anyone signs in to Slatebox
//           (Slack Marketplace's direct install: GET <origin>/connectors/oauth/install/slack answers a
//           302 to Slack): a flow with no owner yet, tied to this browser at once (the same HttpOnly
//           cookie). Its callback's finisher checks the grant and hands back what it issued; that is
//           held on the flow, sealed, until this same browser, signed in to Slatebox, claims it
//   claimInstall  the claim (POST, from the signed-in page, with its login token and the browser's
//           cookie): once, by whoever is signed in there, within INSTALL_LIMITS.claimMinutes of the
//           vendor's Allow; claims[kind] keeps it as theirs. Held installs nobody claimed are given
//           back to the vendor (drops[kind]: revoked) by sweepInstalls
//   holdStateless  an install whose code reaches the callback with no state at all (Zoom App
//           Marketplace's own Add button sends the person to the redirect URL with only a code): only
//           for the kinds named in `stateless`. The code is used once (a replay is refused before the
//           vendor is asked), exchanged at once, and what it issued is held, sealed, exactly as a held
//           install, tied to the browser the callback answers (a new HttpOnly cookie) for
//           STATELESS_CLAIM_MINUTES. Nobody's account is involved until that browser, signed in,
//           presses Connect (claimInstall): a code someone else forwards links nothing by itself.
//
// Flows expire after 10 minutes and are used once; a used or unknown state is refused.
import { isReturnPath } from './recipes/install-return.mjs'
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { open, seal } from '/server/metering/vault.mjs'
import {
  authorizationUrl, checkCallback, chooseRegistration, chooseScopes, discoverSignIn, exchangeCode, knownProvider, KNOWN_PROVIDERS, newState,
  OAUTH_LIMITS, parseChallenge, pkcePair, reachOf, redirectUriFor, registerClient, SignInProblem,
} from './oauth.mjs'
import { McpFetchRefused } from './mcp-fetch.mjs'

const hash = (text) => createHash('sha256').update(String(text)).digest('hex')
const sameHash = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b))
const fail = (code, message) => {
  throw new SignInProblem(code, message)
}

export const FLOW_ID = /^f[A-Za-z0-9_-]{20,64}$/
// The native integrations' names, as the callback page says them ("You canceled connecting Canva.")
export const PROVIDER_NAMES = Object.freeze({ azure: 'Azure', canva: 'Canva', google: 'Google', googlecloud: 'Google Cloud', linear: 'Linear', miro: 'Miro', slack: 'Slack', thoropass: 'Thoropass', vanta: 'Vanta', zoom: 'Zoom' })
// A held install: claimed within claimMinutes of the vendor's Allow, else revoked; the flow row goes
// after keepMinutes (its TTL).
export const INSTALL_LIMITS = Object.freeze({ claimMinutes: 30, keepMinutes: 60 })
// A state-less install (holdStateless) is claimed within 10 minutes of the vendor's redirect.
export const STATELESS_CLAIM_MINUTES = 10
const CLAIM_FAILED = 'Slack didn\'t finish connecting. Add Slatebox to Slack again.'
const claimFailed = (kind) => (kind === 'zoom' ? 'Zoom didn\'t finish connecting. Add Slatebox to Zoom again.' : CLAIM_FAILED)
const STATELESS_UNVERIFIED = 'Sign-in couldn\'t be verified. Try again.'
const STATELESS_USED = 'This install link was already used. Add Slatebox again.'
export const KEY_PATTERN = /^[\x21-\x7e]{8,4096}$/
export const CLIENT_ID_PATTERN = /^[\x21-\x7e]{1,500}$/

/**
 * Asks the server once, with no token, and reads its sign-in challenge.
 * → { open: true } (no sign-in) | { challenge } (401 Bearer) | throws McpFetchRefused
 */
export async function probe(address, fetch) {
  const response = await fetch(address, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', 'mcp-protocol-version': '2025-06-18' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'Slatebox', version: '1.0.0' } } }),
  })
  await response.body?.cancel?.().catch(() => {})
  if (response.status === 401) return { challenge: parseChallenge(response.headers.get('www-authenticate')) || {} }
  return { open: true, status: response.status }
}

/**
 * flows: { insert(doc), get(id), claim(id, from, set) -> doc|null (atomic status change),
 *          takeByState(stateHash) -> doc|null (atomic: 'opened' → 'used'), update(id, set) }
 * clients: { get(id), put(doc) } (automatic registrations, kept per issuer and redirect address)
 * vault: credentials.mjs; master: the app's master key; fetch: the sign-in fetch (GET allowed, no redirects)
 * apps(): the pre-registered apps (settings.connectors.oauthApps with Admin › AI control › Integration apps on top,
 *   integration-apps.mjs), or a promise of them: asked again on every plan, start and callback
 * origin(): this Slatebox's own origin
 */
// natives: { [kind]: async (flow, code) -> { host } }: a native integration's callback (Slack's
//   finishInstall), which exchanges the code and saves what it issued itself; it throws
//   SignInProblem with plain words when it refuses.
// claims: { [kind]: async (flow, userId, held) -> { host, workspace? } }: keeps a held install as the
//   person's (Slack's keepInstall); drops: { [kind]: async (held) -> void }: gives an unclaimed one back.
// flows (installs): heldDue(at) -> [flow] (held, not claimed, claimBy passed)
// stateless: the kinds whose install may reach the callback with a code and no state (['zoom']).
export function createSignIn({ flows, clients, vault, master, fetch, apps = () => ({}), origin, devOrigins = [], natives = {}, claims = {}, drops = {}, refusals = {}, restarts = {}, stateless = [], refusedTo = async () => null, now = Date.now, random = randomBytes }) {
  // refusedTo(userId): the words that say why this account connects no outside app (a student's), or null. Asked before anything
  // is sent to a vendor: as a sign-in starts, and again as it comes back.
  const checkAccount = async (userId) => {
    const words = await refusedTo(userId)
    if (words) fail('classroom_blocked', words)
  }
  const sealed = (owner, text) => seal({ master, owner, plaintext: text })
  const opened = (owner, cipher) => open({ master, owner, cipher })
  const flowOwner = (flow) => ({ ownerType: 'mcp-flow', ownerId: flow.userId, provider: flow._id })
  const heldOwner = (flow) => ({ ownerType: 'install-flow', ownerId: flow._id, provider: flow.kind })
  const clientOwner = (issuer) => ({ ownerType: 'mcp-client', ownerId: issuer, provider: redirectUriFor(origin()) })

  async function discoverFor(address, challenge) {
    try {
      return await discoverSignIn({ address, challenge, fetch, devOrigins })
    } catch (error) {
      if (error instanceof McpFetchRefused) fail('sign_in_unsafe', 'This server\'s sign-in details point somewhere Slatebox won\'t go.')
      throw error
    }
  }

  /** What signing in to this address takes, in words the walkthrough shows. */
  async function plan({ address, challenge }) {
    if (!vault.available()) fail('vault_off', 'Agents that need sign-in are not available on this server.')
    const found = await discoverFor(address, challenge)
    const registration = chooseRegistration({ server: found.server, apps: await apps(), origin: origin(), resource: found.resource })
    const provider = knownProvider(found.issuer)
    let authHost = ''
    let sendsTo = ''
    try {
      authHost = new URL(found.server.authorizationEndpoint).host
      sendsTo = new URL(found.resource).host
    } catch {}
    const scopes = chooseScopes({ app: registration.app, scopes: found.scopes, server: found.server, resource: found.resource })
    return {
      method: 'oauth',
      authHost,
      // Where what the sign-in issues is sent: always the invited server itself (shown beside the sign-in host).
      sendsTo,
      reach: reachOf(scopes),
      provider: provider ? KNOWN_PROVIDERS[provider].name : null,
      registration: registration.kind,
      needsClientId: registration.kind === 'needs_client_id',
      scopes,
    }
  }

  async function dcrClient(server) {
    const id = hash(`${server.issuer}\n${redirectUriFor(origin())}`)
    const cached = await clients.get(id)
    if (cached?.clientId && cached.issuer === server.issuer) {
      return { clientId: cached.clientId, ...(cached.clientSecret && { clientSecret: opened(clientOwner(server.issuer), cached.clientSecret) }) }
    }
    const registered = await registerClient({ server, origin: origin(), fetch })
    await clients.put({
      _id: id,
      issuer: server.issuer,
      redirectUri: redirectUriFor(origin()),
      clientId: registered.clientId,
      clientSecret: registered.clientSecret ? sealed(clientOwner(server.issuer), registered.clientSecret) : null,
      createdAt: new Date(now()),
    })
    return registered
  }

  /** A sign-in flow for this person and address. → { flowId, authHost } */
  async function start({ userId, address, challenge, clientId: pasted = null }) {
    await checkAccount(userId)
    if (!vault.available()) fail('vault_off', 'Agents that need sign-in are not available on this server.')
    if (pasted !== null && (typeof pasted !== 'string' || !CLIENT_ID_PATTERN.test(pasted))) fail('bad_client_id', 'That client id doesn\'t look right.')
    const found = await discoverFor(address, challenge)
    let registration = chooseRegistration({ server: found.server, apps: await apps(), origin: origin(), pastedClientId: pasted, resource: found.resource })
    if (registration.kind === 'needs_client_id') fail('needs_client_id', 'This server needs a registered app. Paste a client id from the server, or paste a key or token.')
    if (registration.kind === 'dcr') registration = { kind: 'dcr', ...(await dcrClient(found.server)) }
    const scopes = chooseScopes({ app: registration.app, scopes: found.scopes, server: found.server, resource: found.resource })
    const pkce = pkcePair(random)
    const state = newState(random)
    const flowId = 'f' + random(24).toString('base64url')
    const redirectUri = redirectUriFor(origin())
    const flow = {
      _id: flowId,
      userId,
      address,
      resource: found.resource,
      issuer: found.issuer,
      ...(found.server.metadataIssuer && { metadataIssuer: found.server.metadataIssuer }),
      issParameter: found.server.issParameter,
      server: {
        issuer: found.server.issuer,
        tokenEndpoint: found.server.tokenEndpoint,
        ...(found.server.revocationEndpoint && { revocationEndpoint: found.server.revocationEndpoint }),
        ...(found.server.revocation && { revocation: found.server.revocation }),
        ...(registration.app?.tokenAccept && { tokenAccept: registration.app.tokenAccept }),
        // a known provider's documented exceptions (oauth.mjs KNOWN_PROVIDERS), kept for refresh and revocation
        ...(found.server.noResource && { noResource: true }),
        ...(found.server.tokenAuth && { tokenAuth: found.server.tokenAuth }),
      },
      registration: { kind: registration.kind, clientId: registration.clientId, ...(registration.app && { provider: registration.app.provider }) },
      scopes,
      stateHash: hash(state),
      redirectUri,
      status: 'created',
      createdAt: new Date(now()),
      expiresAt: new Date(now() + OAUTH_LIMITS.flowMinutes * 60000),
    }
    flow.verifier = sealed(flowOwner(flow), pkce.verifier)
    // A registration secret (DCR) travels with the flow, sealed; a pre-registered app's stays in settings.
    if (registration.kind === 'dcr' && registration.clientSecret) flow.clientSecret = sealed(flowOwner(flow), registration.clientSecret)
    flow.authorizeUrl = authorizationUrl({ server: found.server, clientId: registration.clientId, redirectUri, challenge: pkce.challenge, state, resource: found.resource, scopes })
    await flows.insert(flow)
    let authHost = ''
    try {
      authHost = new URL(found.server.authorizationEndpoint).host
    } catch {}
    return { flowId, authHost }
  }

  /**
   * A native integration's sign-in flow (Slack): authorize(state, redirectUri) builds the vendor's
   * own sign-in address. Single use, 10 minutes, tied to the browser that begins it, like any flow.
   * scopes: what this sign-in asks the vendor for, kept on the flow for its finisher (the stored
   * address is cleared when the callback takes the flow, so the finisher cannot read it back).
   * returnTo: the recipe install wizard's or a slate chat's address (install-return.mjs, worked out on the
   * server): the callback sends this same tab back there instead of showing its close-this-window page.
   * → { flowId, authHost }
   */
  async function startNative({ userId, kind, issuer, authorize, scopes = null, pkce = false, returnTo = null }) {
    await checkAccount(userId)
    if (!vault.available()) fail('vault_off', 'Agents that need sign-in are not available on this server.')
    if (typeof natives[kind] !== 'function' || typeof authorize !== 'function') fail('not_configured', 'That sign-in is not set up on this server.')
    const state = newState(random)
    const flowId = 'f' + random(24).toString('base64url')
    const redirectUri = redirectUriFor(origin())
    // pkce: the vendor wants a code challenge (S256); the verifier is sealed on the flow and handed
    // to the finisher with the code (natives[kind](flow, code, { verifier })).
    const pair = pkce ? pkcePair(random) : null
    const authorizeUrl = authorize(state, redirectUri, pair?.challenge)
    const flow = {
      _id: flowId,
      kind,
      userId,
      issuer,
      issParameter: false,
      redirectUri,
      stateHash: hash(state),
      status: 'created',
      authorizeUrl,
      ...(Array.isArray(scopes) && { scopes: scopes.map((x) => String(x).slice(0, 80)).slice(0, 20) }),
      ...(isReturnPath(returnTo) && { returnTo }),
      createdAt: new Date(now()),
      expiresAt: new Date(now() + OAUTH_LIMITS.flowMinutes * 60000),
    }
    if (pair) flow.verifier = sealed(flowOwner(flow), pair.verifier)
    await flows.insert(flow)
    let authHost = ''
    try {
      authHost = new URL(authorizeUrl).host
    } catch {}
    return { flowId, authHost }
  }

  /**
   * An install started at the vendor (Slack's direct install link), before anyone signs in here: a
   * flow with no owner, opened at once and tied to this browser. → { authorizeUrl, binding, flowId }
   * (binding goes in an HttpOnly cookie; the route answers a 302 to authorizeUrl)
   */
  // pkce: the vendor's sign-in address gets a code challenge (S256); the verifier is sealed on the flow
  // and handed to the finisher with the code (Zoom's Direct Install URL).
  async function startInstall({ kind, issuer, authorize, pkce = false }) {
    if (!vault.available()) fail('vault_off', 'Agents that need sign-in are not available on this server.')
    if (typeof natives[kind] !== 'function' || typeof claims[kind] !== 'function' || typeof authorize !== 'function') fail('not_configured', 'That sign-in is not set up on this server.')
    const state = newState(random)
    const flowId = 'f' + random(24).toString('base64url')
    const binding = random(32).toString('base64url')
    const redirectUri = redirectUriFor(origin())
    const pair = pkce ? pkcePair(random) : null
    const authorizeUrl = authorize(state, redirectUri, pair?.challenge)
    const at = now()
    const flow = {
      _id: flowId,
      kind,
      install: true,
      userId: null,
      issuer,
      issParameter: false,
      redirectUri,
      stateHash: hash(state),
      // opened at once: the vendor's page is where it goes next, in this same window
      status: 'opened',
      bindingHash: hash(binding),
      openedAt: new Date(at),
      createdAt: new Date(at),
      expiresAt: new Date(at + OAUTH_LIMITS.flowMinutes * 60000),
    }
    if (pair) flow.verifier = sealed(flowOwner(flow), pair.verifier)
    await flows.insert(flow)
    return { authorizeUrl, binding, flowId }
  }

  /**
   * The claim: the signed-in person in the browser that started the install keeps it (once).
   * → { ok: true, host, workspace? } or throws SignInProblem
   */
  async function claimInstall({ flowId, userId, binding }) {
    if (typeof flowId !== 'string' || !FLOW_ID.test(flowId)) fail('unverified', 'This install link is not valid. Add Slatebox again.')
    if (typeof userId !== 'string' || !userId) fail('signed_out', 'Sign in to Slatebox in this browser to finish.')
    await checkAccount(userId)
    const flow = await flows.get(flowId)
    // a flow that is not an install, or someone else's browser: as if there were none
    if (!flow?.install || !binding || !sameHash(hash(binding), flow.bindingHash)) fail('unverified', 'This install link is not valid here. Add Slatebox again from this browser.')
    if (flow.status === 'claimed') fail('used', 'This install was already finished. Open Integrations to see it.')
    if (flow.status === 'failed') fail('token_failed', claimFailed(flow.kind))
    if (flow.status !== 'held' || !flow.held || now() > new Date(flow.claimBy).getTime()) fail('expired', 'That install took too long to finish. Add Slatebox again.')
    const taken = await flows.claim(flowId, 'held', { status: 'claimed', claimedBy: userId, claimedAt: new Date(now()), held: null })
    if (!taken) fail('used', 'This install was already finished. Open Integrations to see it.')
    // The grant is no longer held on the flow: if keeping it fails, it is given back to the vendor
    // (revoked) here, and the flow says so, so a retry is not told it was finished.
    let held = null
    try {
      held = JSON.parse(opened(heldOwner(flow), flow.held))
      const done = await claims[flow.kind]({ ...flow, userId }, userId, held)
      return { ok: true, host: done?.host || '', ...(done?.workspace && { workspace: done.workspace }) }
    } catch (error) {
      if (held) await Promise.resolve(drops[flow.kind]?.(held)).catch(() => {})
      await flows.update(flowId, { status: 'failed', code: 'token_failed', message: claimFailed(flow.kind) }).catch(() => {})
      // A refusal with its own words (Slack not set up here) keeps them; anything else is plain.
      if (error instanceof SignInProblem && error.code !== 'token_failed') throw error
      fail('token_failed', claimFailed(flow.kind))
    }
  }

  /**
   * What a held install is, for the page that asks to claim it: the workspace's name, for the
   * browser that started it only (the same binding cookie). → { kind, workspace } or throws
   */
  async function previewInstall({ flowId, binding }) {
    if (typeof flowId !== 'string' || !FLOW_ID.test(flowId)) fail('unverified', 'This install link is not valid. Add Slatebox again.')
    const flow = await flows.get(flowId)
    if (!flow?.install || !binding || !sameHash(hash(binding), flow.bindingHash)) fail('unverified', 'This install link is not valid here. Add Slatebox again from this browser.')
    if (flow.status === 'claimed') fail('used', 'This install was already finished. Open Integrations to see it.')
    if (flow.status === 'failed') fail('token_failed', claimFailed(flow.kind))
    if (flow.status !== 'held' || now() > new Date(flow.claimBy).getTime()) fail('expired', 'That install took too long to finish. Add Slatebox again.')
    return { kind: flow.kind, workspace: flow.workspace || null }
  }

  // What an install's finisher issued, held on its flow, sealed, until claimMinutes from now.
  async function hold(flow, done, claimMinutes) {
    const at = now()
    await flows.update(flow._id, {
      status: 'held', held: sealed(heldOwner(flow), JSON.stringify(done.held)), heldAt: new Date(at), verifier: null,
      // The workspace's name, plain, so the claim page can say which one it is.
      workspace: typeof done.held?.teamName === 'string' ? done.held.teamName.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 80) : null,
      claimBy: new Date(at + claimMinutes * 60000), expiresAt: new Date(at + INSTALL_LIMITS.keepMinutes * 60000),
    })
  }

  /**
   * A code that reached the callback with no state (Zoom App Marketplace's own Add button): only for
   * a kind in `stateless`. Used once: the flow's id is the code's hash, so a second callback with the
   * same code finds it taken and is refused before the vendor is asked. Exchanged at once (natives
   * [kind] with flow.install), and what it issued is held for STATELESS_CLAIM_MINUTES, tied to the
   * browser the callback answers. → { flowId, binding, kind, claimMinutes } or throws SignInProblem
   */
  async function holdStateless({ kind, issuer, code }) {
    if (!stateless.includes(kind) || typeof natives[kind] !== 'function' || typeof claims[kind] !== 'function') fail('unverified', STATELESS_UNVERIFIED)
    if (typeof code !== 'string' || !code || code.length > 2000 || /\s/.test(code)) fail('unverified', STATELESS_UNVERIFIED)
    if (!vault.available()) fail('vault_off', 'Agents that need sign-in are not available on this server.')
    const flowId = 'f' + createHash('sha256').update(`stateless:${kind}:${code}`).digest('base64url')
    if (await flows.get(flowId)) fail('used', STATELESS_USED)
    const binding = random(32).toString('base64url')
    const at = now()
    const flow = {
      _id: flowId,
      kind,
      install: true,
      stateless: true,
      userId: null,
      issuer,
      issParameter: false,
      redirectUri: redirectUriFor(origin()),
      stateHash: null,
      // taken at once: the code is never exchanged twice from here
      status: 'used',
      bindingHash: hash(binding),
      openedAt: new Date(at),
      createdAt: new Date(at),
      expiresAt: new Date(at + OAUTH_LIMITS.flowMinutes * 60000),
    }
    // Two callbacks with one code at once: the store's unique id lets only one insert.
    try {
      await flows.insert(flow)
    } catch {
      fail('used', STATELESS_USED)
    }
    let done = null
    try {
      done = await natives[kind](flow, code)
      if (!done?.held) fail('token_failed', 'Sign-in didn\'t finish. Try again.')
      await hold(flow, done, STATELESS_CLAIM_MINUTES)
      return { flowId, binding, kind, host: done.host || '', claimMinutes: STATELESS_CLAIM_MINUTES }
    } catch (error) {
      // issued but not held: given back to the vendor at once
      if (done?.held) await Promise.resolve(drops[kind]?.(done.held)).catch(() => {})
      const failed = await failFlow(flow, error)
      fail(failed.code, failed.message)
    }
  }

  /**
   * Held installs nobody claimed in time: given back to the vendor (revoked), then forgotten.
   * dropped counts the ones the vendor confirmed revoked (drops[kind] answered true, or answered
   * nothing); failed, the ones it could not open or the vendor did not confirm. → { dropped, failed }
   */
  async function sweepInstalls() {
    let dropped = 0
    let failed = 0
    for (const flow of (await flows.heldDue?.(new Date(now()))) || []) {
      const taken = await flows.claim(flow._id, 'held', { status: 'dropped', held: null })
      if (!taken) continue
      try {
        const held = JSON.parse(opened(heldOwner(flow), flow.held))
        const revoked = await drops[flow.kind]?.(held)
        if (revoked === false) failed += 1
        else dropped += 1
      } catch {
        failed += 1
      }
    }
    return { dropped, failed }
  }

  /**
   * The start route: once per flow, and only by the person it belongs to (userId: whoever the
   * request's login token signs in, or null). → { authorizeUrl, binding } (binding goes in an
   * HttpOnly cookie)
   */
  async function begin({ flowId, userId }) {
    if (typeof flowId !== 'string' || !FLOW_ID.test(flowId)) fail('unverified', 'This sign-in link is not valid. Start again from Slatebox.')
    if (typeof userId !== 'string' || !userId) fail('signed_out', 'Sign in to Slatebox in this browser, then start again from your slate.')
    await checkAccount(userId)
    const owned = await flows.get(flowId)
    // Someone else's flow looks exactly like a missing one: nothing about it is told.
    if (!owned || owned.userId !== userId) fail('unverified', 'This sign-in link is not valid. Start again from Slatebox.')
    const binding = random(32).toString('base64url')
    const flow = await flows.claim(flowId, 'created', { status: 'opened', bindingHash: hash(binding), openedBy: userId, openedAt: new Date(now()) })
    if (!flow) fail('unverified', 'This sign-in link was already used. Start again from Slatebox.')
    if (now() > new Date(flow.expiresAt).getTime()) fail('expired', 'That sign-in took too long. Start again from Slatebox.')
    return { authorizeUrl: flow.authorizeUrl, binding, flowId }
  }

  async function failFlow(flow, error) {
    const code = error instanceof SignInProblem ? error.code : 'token_failed'
    const message = error instanceof SignInProblem ? error.message : 'Sign-in didn\'t finish. Try again.'
    if (flow) await flows.update(flow._id, { status: 'failed', code, message, verifier: null, clientSecret: null }).catch(() => {})
    return {
      ok: false, flowId: flow?._id || null, code, message, ...(flow?.returnTo && { returnTo: flow.returnTo, kind: flow.kind }),
      // a Cancel on the provider's page: whom it was for, and whether Try again can restart it here
      ...(flow && code === 'cancelled' && { provider: providerName(flow), again: Boolean(flow.userId && flow.kind && typeof restarts[flow.kind] === 'function') }),
    }
  }

  /** Who a flow was connecting, in words (a native kind's name, a known provider's, or the agent's host). */
  function providerName(flow) {
    if (flow.kind && flow.kind !== 'mcp') return PROVIDER_NAMES[flow.kind] || flow.kind.charAt(0).toUpperCase() + flow.kind.slice(1)
    const known = flow.issuer ? knownProvider(flow.issuer) : null
    if (known && KNOWN_PROVIDERS[known]?.name) return KNOWN_PROVIDERS[known].name
    try {
      return new URL(flow.address).host || 'this agent'
    } catch {
      return 'this agent'
    }
  }

  /**
   * Try again after a Cancel on the provider's page: a new flow made the way Connect makes it
   * (restarts[kind]), begun at once for this browser. Only the canceled flow's owner, once. The restart
   * is given the canceled flow, for what the person had typed (Azure's Directory ID, in its issuer).
   * → { authorizeUrl, binding, flowId } (the new flow's)
   */
  async function again({ userId, flowId }) {
    if (!userId) fail('signed_out', 'Sign in to Slatebox in this browser, then connect again from Integrations.')
    await checkAccount(userId)
    const old = typeof flowId === 'string' && FLOW_ID.test(flowId) ? await flows.get(flowId) : null
    // Someone else's flow looks exactly like a missing one.
    if (!old || old.userId !== userId || old.status !== 'failed' || old.code !== 'cancelled' || typeof restarts[old.kind] !== 'function') fail('unverified', 'Connect again from Integrations.')
    if (!(await flows.claim(flowId, 'failed', { status: 'retried' }))) fail('unverified', 'Connect again from Integrations.')
    const started = await restarts[old.kind]({ kind: 'person', userId }, old)
    return begin({ flowId: started.flowId, userId })
  }

  /**
   * The callback route. bindingFor(flowId) reads this browser's cookie for that flow.
   * → { ok, flowId, host?, code?, message? } (never throws: the route always shows a page)
   */
  async function finish({ query = {}, bindingFor }) {
    const state = typeof query.state === 'string' && query.state.length <= 200 ? query.state : null
    if (!state) return failFlow(null, new SignInProblem('unverified', 'Sign-in couldn\'t be verified. Try again.'))
    const flow = await flows.takeByState(hash(state))
    if (!flow) return failFlow(null, new SignInProblem('unverified', 'Sign-in couldn\'t be verified. Try again.'))
    try {
      const binding = bindingFor(flow._id)
      if (!binding || !sameHash(hash(binding), flow.bindingHash)) fail('unverified', 'Sign-in couldn\'t be verified. Finish it in the window Slatebox opened.')
      if (!flow.install && (!flow.openedBy || flow.openedBy !== flow.userId)) fail('unverified', 'Sign-in couldn\'t be verified. Start again from Slatebox.')
      if (!flow.install) await checkAccount(flow.userId)
      // A vendor's own words for its refusal (Miro: a team admin who has not allowed the app), in place of
      // the generic "cancelled" when the vendor answers the callback with an error.
      let code
      try {
        ;({ code } = checkCallback(query, flow, now()))
      } catch (error) {
        const own = error instanceof SignInProblem && typeof query.error === 'string' && typeof refusals[flow.kind] === 'function' ? refusals[flow.kind](query) : null
        if (own) fail(own.code, own.message)
        throw error
      }
      // An install from the vendor's side: what it issued is held, sealed, for this browser to claim.
      if (flow.install) {
        if (typeof natives[flow.kind] !== 'function') fail('not_configured', 'That sign-in is not set up on this server.')
        const done = flow.verifier ? await natives[flow.kind](flow, code, { verifier: opened(flowOwner(flow), flow.verifier) }) : await natives[flow.kind](flow, code)
        if (!done?.held) fail('token_failed', 'Sign-in didn\'t finish. Try again.')
        await hold(flow, done, INSTALL_LIMITS.claimMinutes)
        return { ok: true, flowId: flow._id, host: done.host || '', install: true, kind: flow.kind }
      }
      // A native integration finishes its own sign-in (Slack: oauth.v2.access, both tokens sealed).
      if (flow.kind && flow.kind !== 'mcp') {
        if (typeof natives[flow.kind] !== 'function') fail('not_configured', 'That sign-in is not set up on this server.')
        const done = await natives[flow.kind](flow, code, flow.verifier ? { verifier: opened(flowOwner(flow), flow.verifier) } : {})
        await flows.update(flow._id, { status: 'done', verifier: null, doneAt: new Date(now()) })
        return { ok: true, flowId: flow._id, host: done?.host || '', ...(flow.returnTo && { returnTo: flow.returnTo, kind: flow.kind }) }
      }
      const verifier = opened(flowOwner(flow), flow.verifier)
      const app = flow.registration.kind === 'preregistered' ? ((await apps()) || {})[flow.registration.provider] : null
      const clientSecret = app?.clientSecret || (flow.clientSecret ? opened(flowOwner(flow), flow.clientSecret) : null)
      const client = { clientId: flow.registration.clientId, ...(clientSecret && { clientSecret }) }
      const tokens = await exchangeCode({ server: flow.server, client, code, verifier, redirectUri: flow.redirectUri, resource: flow.resource, fetch, accept: flow.server.tokenAccept })
      if (tokens.error) fail('token_failed', 'The server didn\'t finish the sign-in. Try again.')
      await vault.save({
        userId: flow.userId,
        address: flow.address,
        resource: flow.resource,
        issuer: flow.issuer,
        kind: 'oauth',
        registration: { ...flow.registration, ...(flow.registration.kind === 'dcr' && clientSecret && { clientSecret }) },
        server: flow.server,
        tokens,
      })
      await flows.update(flow._id, { status: 'done', verifier: null, clientSecret: null, doneAt: new Date(now()) })
      let host = ''
      try {
        host = new URL(flow.address).host
      } catch {}
      return { ok: true, flowId: flow._id, host }
    } catch (error) {
      return failFlow(flow, error)
    }
  }

  /** The walkthrough's poll (only the person who started it). */
  async function status({ userId, flowId }) {
    const flow = typeof flowId === 'string' && FLOW_ID.test(flowId) ? await flows.get(flowId) : null
    if (!flow || flow.userId !== userId) return { status: 'unknown', message: 'Start the sign-in again.' }
    if (flow.status === 'done') return { status: 'done' }
    if (flow.status === 'failed') return { status: 'failed', code: flow.code, message: flow.message }
    if (flow.status === 'retried') return { status: 'failed', code: 'cancelled', message: 'Sign-in was canceled.' }
    if (now() > new Date(flow.expiresAt).getTime()) return { status: 'failed', code: 'expired', message: 'That sign-in took too long. Sign in again.' }
    return { status: 'pending', opened: flow.status !== 'created' }
  }

  return { plan, start, startNative, startInstall, holdStateless, claimInstall, previewInstall, sweepInstalls, begin, finish, again, status }
}

export { parseChallenge }
