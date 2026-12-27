// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Evidence destinations: the compliance tools a signed-off (attested) diagram version can be sent
// to, behind one interface. Each tool is a connector (./connectors/*.mjs); this service connects a
// person to it, keeps their key sealed, lists the controls (or documents, tests, tasks) it can go
// to, sends the version's file there and remembers where it went. Free on Slatebox Cloud and on
// every self-hosted install (owner, 2026-11-26).
//
// A connector:
//   id, name                  'drata', 'Drata'
//   auth                      'apiKey' (a key the customer makes in the tool), 'clientCredentials'
//                             (a client id and secret the customer makes; Slatebox trades them for a
//                             short-lived token, kept in memory only), 'oauth' (one-click Connect
//                             through an app an admin registered: needsApp), or 'delegate' (a
//                             connector with its own service, Vanta: enterprise/server/vanta)
//   fields                    what the person enters to connect: [{ id, label, secret?, required?,
//                             help?, options?: [{ id, name }], placeholder? }]. Secret fields are
//                             sealed in the vault (address evidence://<id>) and never leave the server.
//   links                     where in the tool the key is made and the tool's own page about it:
//                             [{ label, href }], https only (api/common/vendor-links.mjs); shown
//                             beside Connect, each in a new tab
//   accept, maxBytes          the file types the tool takes, best first, and its size limit
//   target                    { label, list (whether listTargets exists), hint, parse(raw) → id|null }
//   hosts(config)             the only hostnames the server calls for this connection
//   checkConfig(fields)       the non-secret fields, tidied (throws DestinationRefused 400)
//   token?(ctx)               clientCredentials: → { accessToken, expiresIn }
//   headers(ctx, token)       the auth headers for one call
//   verify?(ctx)              at connect: → { account? } (a name to show), throws when the key is wrong.
//                             A tool with no call to check a key with is connected as unchecked
//                             (checked: false): the page says its first send checks it.
//   listTargets?(ctx, input)  → [{ id, label }]
//   upload(ctx, bundle, id)   → { ref?, url? }
//   errors?                   { [status]: words } the tool's own copy for an answer
//   unconfirmed?              why it is not shown yet: some of its API could not be read (gated docs);
//                             an operator turns it on (settings.connectors.evidence.enable) after
//                             checking it against a real account
//   configure?(settings)      endpoints an operator enters (Thoropass, AuditBoard): null → hidden
//   revocationUrl?(operator)  oauth: where Disconnect ends the grant at the tool (RFC 7009)
//   sent?(principal, id)      delegate: the tool's own history of one version (Vanta keeps its own)
//
// What Slatebox keeps per person and tool: the non-secret fields, a name for the account, when
// connected and the status (evidenceAccounts), and one row per file sent (evidenceDeliveries).
// Never a key or a token in a row, a log line, an answer or the activity log.
import { randomBytes } from 'node:crypto'
import { DestinationRefused, refuse, vendorWords } from './http.mjs'
import { EvidenceRefused, evidenceBundleFor, evidenceBundlesReady } from '/server/evidence/bundles.mjs'
import { safeVendorLinks } from '/imports/api/common/vendor-links.mjs'
import { pastedSecretProblem } from '/imports/api/common/pasted-secret.mjs'
import { ownSignInProblem } from '/server/metering/key-box.mjs'

export const EVIDENCE_LIMITS = Object.freeze({ timeoutMs: 30000, uploadTimeoutMs: 90000, targets: 500, sentRows: 50 })
const ID = /^[a-z][a-z0-9-]{1,30}$/
const ATTESTATION = /^[A-Za-z0-9_-]{1,64}$/
export const FORMATS = Object.freeze({ pdf: 'application/pdf', zip: 'application/zip' })
const FORMAT_OF = Object.freeze({ 'application/pdf': 'pdf', 'application/zip': 'zip' })
export const addressOf = (id) => `evidence://${id}`

const mb = (bytes) => `${Math.round(bytes / (1024 * 1024))} MB`

/** The connector as a browser may see it: never a function, never a secret. */
export function publicShape(c) {
  return {
    id: c.id,
    name: c.name,
    auth: c.auth,
    fields: (c.fields || []).map((f) => ({ id: f.id, label: f.label, secret: Boolean(f.secret), mask: Boolean(f.secret) && f.mask !== false, required: f.required !== false, ...(f.help && { help: f.help }), ...(f.placeholder && { placeholder: f.placeholder }), ...(f.options && { options: f.options.map((o) => ({ id: o.id, name: o.name })) }) })),
    formats: (c.accept || []).map((t) => FORMAT_OF[t]).filter(Boolean),
    maxBytes: c.maxBytes || null,
    target: { label: c.target?.label || 'Control', list: Boolean(c.listTargets), hint: c.target?.hint || '' },
    checks: c.auth !== 'apiKey' && c.auth !== 'clientCredentials' ? true : Boolean(c.verify),
    links: safeVendorLinks(c.links),
    ...(c.setup && { setup: c.setup }),
  }
}

/**
 * deps: { connectors [..], vault (credentials.mjs), accounts { get(userId, id), put(doc), remove(userId, id),
 *         forUser(userId), removeFor(userId) }, deliveries { insert(doc), forAttestation(userId, attestationId),
 *         removeFor(userId) }, fetch (the guarded fetch: each connection narrows it to its tool's hosts),
 *         restrict(fetch, hosts, name) (hostOnlyFetch), bundles (evidenceBundleFor), ready() (a bundle
 *         provider is registered), settings() → { enable: [ids], <id>: {...} }, enabled() → bool,
 *         signIn (signin.mjs, oauth connectors), apps() (integration apps), audit, now, log }
 */
export function createEvidenceDestinations({
  connectors,
  vault,
  accounts,
  deliveries,
  fetch,
  restrict,
  bundles = evidenceBundleFor,
  ready = evidenceBundlesReady,
  settings = () => ({}),
  enabled = async () => true,
  signIn = null,
  apps = async () => ({}),
  emailsOf = async () => [],
  audit = () => {},
  now = Date.now,
  log = console,
  limits = EVIDENCE_LIMITS,
}) {
  const byId = new Map(connectors.map((c) => [c.id, c]))
  // clientCredentials tokens: in memory only, per person and tool, until a minute before they end.
  const tokens = new Map()
  const tokenKey = (userId, id) => `${userId}|${id}`

  function requirePerson(principal) {
    if (!principal?.userId || principal.kind === 'guest' || principal.kind === 'visitor') refuse(401, 'sign_in', 'Save your account to connect a compliance tool.')
  }

  /** Whether a connector shows here: confirmed (or turned on by an operator), its endpoints entered, its app registered. */
  async function visible(c) {
    const s = (await settings()) || {}
    if (c.unconfirmed && !(Array.isArray(s.enable) && s.enable.includes(c.id))) return false
    if (c.configure && !c.configure(s[c.id] || null)) return false
    if (c.needsApp) {
      const app = ((await apps()) || {})[c.needsApp]
      if (!app?.clientId || !app?.clientSecret) return false
    }
    if (c.auth === 'delegate') return Boolean(await c.available?.())
    return true
  }

  async function connectorFor(id) {
    const c = typeof id === 'string' && ID.test(id) ? byId.get(id) : null
    if (!c || !(await visible(c))) refuse(404, 'no_destination', 'That compliance tool is not available here.')
    return c
  }

  const operatorConfig = async (c) => (c.configure ? c.configure(((await settings()) || {})[c.id] || null) : null)

  /** One connection's context: its fields, its secrets, and a call that adds its auth and maps the tool's answers. */
  async function contextFor(c, row, secrets) {
    const operator = await operatorConfig(c)
    const config = { ...(row?.config || {}), ...(operator && { operator }) }
    const scoped = restrict(fetch, c.hosts(config), c.name)
    const timed = async (url, init, timeoutMs) => {
      const signal = AbortSignal.timeout(timeoutMs)
      try {
        return await scoped(url, { ...init, signal })
      } catch (error) {
        if (error instanceof DestinationRefused) throw error
        refuse(502, 'unreachable', `Couldn't reach ${c.name}. Try again in a minute.`)
      }
    }
    const ctx = {
      config,
      secrets,
      now,
      /** A call without the connection's auth (a token request). → { status, ok, json, headers } */
      async raw(method, url, { headers = {}, body, timeoutMs = limits.timeoutMs } = {}) {
        const response = await timed(url, { method, headers: { accept: 'application/json', ...headers }, ...(body !== undefined && { body }) }, timeoutMs)
        const text = await response.text().catch(() => '')
        let json = null
        try {
          json = text && text.length <= 2 * 1024 * 1024 ? JSON.parse(text) : null
        } catch {}
        return { status: response.status, ok: response.ok, json, headers: response.headers }
      },
      token: async ({ force = false } = {}) => {
        if (c.auth === 'oauth') {
          // The vault renews the grant (under its lease); force: a 401 said the token ended early.
          if (force) ctx.secrets = { accessToken: await oauthToken(row, c, { force: true }) }
          return ctx.secrets?.accessToken || null
        }
        if (c.auth !== 'clientCredentials') return null
        const key = tokenKey(row.ownerId, c.id)
        const held = tokens.get(key)
        if (!force && held && held.until > now()) return held.accessToken
        tokens.delete(key)
        let got
        try {
          got = await c.token(ctx)
        } catch (error) {
          if (error instanceof DestinationRefused) throw error
          refuse(502, 'unreachable', `Couldn't reach ${c.name}. Try again in a minute.`)
        }
        if (!got?.accessToken) refuse(401, 'bad_key', words(c, 401))
        const life = Math.max(60, Math.min(Number(got.expiresIn) || 3600, 24 * 3600))
        tokens.set(key, { accessToken: got.accessToken, until: now() + (life - 60) * 1000 })
        if (tokens.size > 5000) tokens.delete(tokens.keys().next().value)
        return got.accessToken
      },
      /**
       * A call with the connection's auth. allow: statuses the connector reads itself; any other
       * answer that is not ok is refused in the tool's words. upload: the longer timeout.
       */
      async call(method, url, { headers = {}, body, allow = [], upload = false } = {}) {
        const go = async (force) => {
          const token = await ctx.token({ force })
          const auth = await c.headers(ctx, token)
          return ctx.raw(method, url, { headers: { ...headers, ...auth }, body, timeoutMs: upload ? limits.uploadTimeoutMs : limits.timeoutMs })
        }
        let answer = await go(false)
        // A token that ended early: one new one, then the call again.
        if (answer.status === 401 && (c.auth === 'clientCredentials' || c.auth === 'oauth')) answer = await go(true)
        if (answer.ok || allow.includes(answer.status)) return answer
        throw failure(c, answer, ctx.secrets)
      },
    }
    return ctx
  }

  function words(c, status, json, secrets) {
    const own = c.errors?.[status]
    if (typeof own === 'string') return own
    const target = (c.target?.label || 'control').toLowerCase()
    const key = c.auth === 'clientCredentials' ? 'client id and secret' : c.auth === 'oauth' ? 'connection' : 'API key'
    if (status === 401) return `${c.name} did not accept the ${key}. Connect ${c.name} again with a new one.`
    if (status === 403) return `${c.name} refused: the ${key} may not add evidence. Give it that permission in ${c.name}, then try again.`
    if (status === 404) return `${c.name} has no ${target} with that id, or the ${key} cannot see it. Pick the ${target} again.`
    if (status === 413) return `${c.name} refused the file as too large${c.maxBytes ? ` (it takes up to ${mb(c.maxBytes)})` : ''}.`
    if (status === 415) return `${c.name} does not take this type of file.`
    if (status === 429) return `${c.name} is busy. Try again in a minute.`
    if (status === 400 || status === 422) {
      const said = scrub(vendorWords(json), secrets)
      return said ? `${c.name} did not take the file: ${said}` : `${c.name} did not take the file.`
    }
    return `${c.name} didn't take the file. Try again in a minute.`
  }

  // A tool that echoes the request back in its error: the person's own key never shows in an answer.
  function scrub(text, secrets) {
    let out = text
    for (const v of Object.values(secrets || {})) if (typeof v === 'string' && v.length >= 6) out = out.split(v).join('…')
    return out
  }

  function failure(c, answer, secrets) {
    const { status } = answer
    const code = { 401: 'bad_key', 403: 'forbidden', 404: 'no_target', 412: 'terms', 413: 'too_large', 415: 'wrong_type', 429: 'rate_limited' }[status] || (status === 400 || status === 422 ? 'refused' : 'vendor_failed')
    const retry = Number.parseInt(answer.headers?.get?.('retry-after'), 10)
    const out = status >= 400 && status < 500 ? status : 502
    return new DestinationRefused(out, code, words(c, status, answer.json, secrets), { ...(status === 429 && Number.isFinite(retry) && { retryAfter: retry }) })
  }

  // What an account has connected can stand still for a while (credentials.mjs held): the connection is as good as before.
  const standsStill = (error) => { if (error?.code === 'held') refuse(409, 'held', error.message) }

  async function oauthToken(row, c, { force = false } = {}) {
    let token
    try {
      token = await vault.tokenFor(row.ownerId, addressOf(c.id), { force })
    } catch (error) {
      standsStill(error)
      token = null
    }
    if (!token) {
      await accounts.put({ ...row, status: 'needs_reconnect', updatedAt: new Date(now()) }).catch(() => {})
      refuse(401, 'needs_reconnect', `${c.name} needs you to connect again.`)
    }
    return token
  }

  async function secretsOf(userId, c, row) {
    let sealed
    try {
      sealed = await vault.tokenFor(userId, addressOf(c.id))
    } catch (error) {
      standsStill(error)
      sealed = null
    }
    if (!sealed) {
      if (row) await accounts.put({ ...row, status: 'needs_reconnect', updatedAt: new Date(now()) }).catch(() => {})
      refuse(401, 'needs_reconnect', `${c.name} needs you to connect again.`)
    }
    if (c.auth === 'oauth') return { accessToken: sealed }
    try {
      return JSON.parse(sealed)
    } catch {
      refuse(401, 'needs_reconnect', `${c.name} needs you to connect again.`)
    }
  }

  async function connection(principal, c) {
    const row = await accounts.get(principal.userId, c.id)
    if (!row) refuse(409, 'not_connected', `Connect ${c.name} first.`)
    if (row.status !== 'active') refuse(401, 'needs_reconnect', `${c.name} needs you to connect again.`)
    const secrets = await secretsOf(principal.userId, c, row)
    const ctx = await contextFor(c, row, secrets)
    return { row, ctx }
  }

  // A refusal that means the key is no longer good marks the connection so the page says so.
  async function noteRefusal(row, error) {
    if (error instanceof DestinationRefused && error.code === 'bad_key' && row) await accounts.put({ ...row, status: 'needs_reconnect', updatedAt: new Date(now()) }).catch(() => {})
  }

  /** Every compliance tool shown here, and this person's connection to each. Never a key. */
  async function list(principal) {
    requirePerson(principal)
    const on = await enabled()
    const rows = new Map(((await accounts.forUser(principal.userId)) || []).map((r) => [r.destination, r]))
    const out = []
    for (const c of connectors) {
      if (!(await visible(c))) continue
      if (c.auth === 'delegate') {
        const s = await c.status(principal).catch(() => null)
        if (!s) continue
        out.push({ ...publicShape(c), connected: Boolean(s.connected), status: s.connected ? 'active' : s.status || 'none', account: s.account || null, connectedAt: s.connectedAt || null })
        continue
      }
      const row = rows.get(c.id)
      out.push({ ...publicShape(c), connected: Boolean(row && row.status === 'active'), status: row?.status || 'none', account: row?.account || null, connectedAt: row?.connectedAt || null, ...(row && { checked: row.checked !== false }) })
    }
    return { enabled: on, ready: Boolean(ready()), vault: Boolean(vault?.available?.()), destinations: out }
  }

  /** Connect: a key (checked with the tool before it is kept) or, for an oauth tool, its sign-in page. */
  async function connect(principal, input = {}) {
    requirePerson(principal)
    const c = await connectorFor(input?.destination)
    if (!(await enabled())) refuse(403, 'disabled', 'Compliance tools are turned off on this server.')
    if (c.auth === 'delegate') return { delegate: c.id }
    if (!vault?.available?.()) refuse(422, 'vault_off', `${c.name} needs the server's key-encryption key, which is not set.`)
    if (c.auth === 'oauth') {
      const app = ((await apps()) || {})[c.needsApp]
      const operator = await operatorConfig(c)
      try {
        return await signIn.startNative({ userId: principal.userId, kind: c.id, issuer: c.issuer(operator), scopes: c.scopes || [], pkce: true, authorize: (state, redirectUri, challenge) => c.authorizeUrl({ app, state, redirectUri, challenge, operator }) })
      } catch (error) {
        if (error?.code) refuse(422, error.code, error.message)
        throw error
      }
    }
    const given = input?.fields && typeof input.fields === 'object' ? input.fields : {}
    const secrets = {}
    const plain = {}
    for (const f of c.fields || []) {
      const raw = given[f.id]
      const value = typeof raw === 'string' ? raw.trim() : ''
      if (!value) {
        if (f.required !== false) refuse(400, 'invalid_request', `Enter ${f.label.toLowerCase()}.`)
        continue
      }
      if (value.length > 2000 || /[\r\n]/.test(value)) refuse(400, 'invalid_request', `${f.label} doesn't look right.`)
      if (f.options && !f.options.some((o) => o.id === value)) refuse(400, 'invalid_request', `Pick ${f.label.toLowerCase()}.`)
      // never a sign-in a browser filled in (2026-12-06): checked before the key is sent to the tool
      if (f.secret) {
        const problem = pastedSecretProblem(value, { label: f.label, emails: await Promise.resolve(emailsOf(principal.userId)).catch(() => []) })
        if (problem) refuse(400, 'invalid_key', problem)
      }
      if (f.secret) secrets[f.id] = value
      else plain[f.id] = value
    }
    const config = c.checkConfig ? c.checkConfig(plain) : plain
    // last, before the tool is asked: the person's own password, all fields in one try
    const own = await ownSignInProblem(principal.userId, (c.fields || []).filter((f) => f.secret).map((f) => ({ value: given[f.id], label: f.label })))
    if (own) refuse(400, 'invalid_key', own)
    const row = { _id: `${principal.userId}:${c.id}`, ownerId: principal.userId, destination: c.id, config, status: 'active' }
    const ctx = await contextFor(c, row, secrets)
    let found = {}
    try {
      found = (c.verify ? await c.verify(ctx) : {}) || {}
    } finally {
      // The token from checking the key is not kept: the first send asks for its own.
      tokens.delete(tokenKey(principal.userId, c.id))
    }
    await vault.save({ userId: principal.userId, address: addressOf(c.id), resource: null, issuer: 'key', kind: 'key', tokens: { accessToken: JSON.stringify(secrets) } })
    const at = new Date(now())
    const before = await accounts.get(principal.userId, c.id)
    const account = typeof found.account === 'string' ? found.account.slice(0, 120) : null
    const checked = Boolean(c.verify)
    await accounts.put({ ...row, config: { ...config, ...(found.config || {}) }, account, checked, connectedAt: before?.connectedAt || at, updatedAt: at })
    audit({ action: 'evidence.connected', userId: principal.userId, destination: c.id })
    return { connected: true, destination: c.id, account, checked }
  }

  /** The oauth sign-in's callback (signin.mjs finish, flows of a connector's kind). */
  async function finishInstall(flow, code, extra = {}) {
    const c = byId.get(flow.kind)
    if (!c || c.auth !== 'oauth') refuse(400, 'not_configured', 'That sign-in is not set up on this server.')
    // Settings can change while a sign-in is underway: the tool must still be shown here.
    if (!(await visible(c))) refuse(400, 'not_configured', `${c.name} is not set up on this server any more.`)
    const app = ((await apps()) || {})[c.needsApp]
    const operator = await operatorConfig(c)
    if (!operator || !app?.clientId) refuse(400, 'not_configured', `${c.name} is not set up on this server any more.`)
    const revocationEndpoint = c.revocationUrl?.(operator) || null
    const scoped = restrict(fetch, c.hosts({ operator }), c.name)
    const tokensGot = await c.exchange({ fetch: scoped, app, code, verifier: extra.verifier, redirectUri: flow.redirectUri, operator, now })
    await vault.save({ userId: flow.userId, address: addressOf(c.id), resource: null, issuer: c.issuer(operator), kind: 'oauth', registration: { kind: 'preregistered', provider: c.needsApp, clientId: app.clientId }, server: { issuer: c.issuer(operator), tokenEndpoint: operator.tokenUrl, noResource: true, ...(revocationEndpoint && { revocationEndpoint }) }, tokens: tokensGot })
    const at = new Date(now())
    const before = await accounts.get(flow.userId, c.id)
    await accounts.put({ _id: `${flow.userId}:${c.id}`, ownerId: flow.userId, destination: c.id, config: {}, status: 'active', account: null, connectedAt: before?.connectedAt || at, updatedAt: at })
    audit({ action: 'evidence.connected', userId: flow.userId, destination: c.id })
    return { host: new URL(operator.apiBase).host }
  }

  /** Disconnect: the key forgotten here. Files already sent stay in the tool. */
  async function disconnect(principal, input = {}) {
    requirePerson(principal)
    const c = byId.get(input?.destination)
    if (!c || c.auth === 'delegate') refuse(404, 'no_destination', 'That compliance tool is not available here.')
    const removed = await vault.remove(principal.userId, addressOf(c.id)).catch(() => null)
    await accounts.remove(principal.userId, c.id)
    tokens.delete(tokenKey(principal.userId, c.id))
    audit({ action: 'evidence.disconnected', userId: principal.userId, destination: c.id })
    // revoked: a one-click sign-in ended at the tool too. A key stays valid there until it is
    // deleted in the tool (the page says so).
    return { disconnected: true, destination: c.id, revoked: Boolean(removed?.revoked) }
  }

  /** The controls (documents, tests, tasks) one tool offers, for the picker. */
  async function targets(principal, input = {}) {
    requirePerson(principal)
    const c = await connectorFor(input?.destination)
    if (c.auth === 'delegate' || !c.listTargets) return { destination: c.id, list: false, targets: [] }
    const { row, ctx } = await connection(principal, c)
    const query = typeof input?.query === 'string' ? input.query.trim().slice(0, 100).toLowerCase() : ''
    let rows
    try {
      rows = (await c.listTargets(ctx, { query })) || []
    } catch (error) {
      await noteRefusal(row, error)
      throw error
    }
    const clean = rows
      .filter((t) => t && (typeof t.id === 'string' || typeof t.id === 'number'))
      .map((t) => ({ id: String(t.id).slice(0, 200), label: String(t.label || t.id).replace(/\s+/g, ' ').trim().slice(0, 200) }))
      .filter((t) => !query || t.label.toLowerCase().includes(query) || t.id.toLowerCase().includes(query))
      .slice(0, limits.targets)
    return { destination: c.id, list: true, targets: clean }
  }

  /**
   * Sends one signed-off version to one tool. input: { destination, attestationId, target (the
   * control, document, test or task: an id or a link), format ('pdf' or 'zip', when the tool takes both) }
   */
  async function send(principal, input = {}) {
    requirePerson(principal)
    const c = await connectorFor(input?.destination)
    if (typeof input?.attestationId !== 'string' || !ATTESTATION.test(input.attestationId)) refuse(400, 'invalid_request', 'Pick a signed-off version to send.')
    if (!(await enabled())) refuse(403, 'disabled', 'Compliance tools are turned off on this server.')
    if (c.auth === 'delegate') {
      // The tool's own service keeps its history and its server log line (Vanta: vantaDeliveries);
      // sent() reads it from there, so nothing is recorded twice. The activity log gets this
      // action's export.evidence entry only.
      const out = await c.send(principal, { attestationId: input.attestationId, target: input.target })
      const at = out.sentAt ? new Date(out.sentAt) : new Date(now())
      return { sent: true, destination: c.id, destinationName: c.name, target: String(out.target || '').slice(0, 200), ref: out.ref || null, url: httpsOnly(out.url), fileName: out.fileName, format: 'pdf', sentAt: at.toISOString(), ...(out.shareId && { shareId: out.shareId }) }
    }
    const targetId = c.target.parse(input?.target)
    if (!targetId) refuse(400, 'invalid_request', c.target.hint || `Pick ${/^[aeiou]/i.test(c.target.label || '') ? 'an' : 'a'} ${(c.target.label || 'control').toLowerCase()} in ${c.name}.`)
    const wanted = input?.format === undefined ? c.accept : [FORMATS[input.format]].filter((t) => t && c.accept.includes(t))
    if (!wanted.length) refuse(400, 'invalid_request', `${c.name} does not take that type of file.`)
    const { row, ctx } = await connection(principal, c)
    let bundle
    try {
      bundle = await bundles(principal, input.attestationId, { accept: wanted })
    } catch (error) {
      if (error instanceof EvidenceRefused) refuse(error.status, error.code, error.message)
      throw error
    }
    if (c.maxBytes && bundle.bytes.length > c.maxBytes) {
      const pdfToo = bundle.mimeType !== FORMATS.pdf && c.accept.includes(FORMATS.pdf)
      refuse(413, 'too_large', `${c.name} takes files up to ${mb(c.maxBytes)}, and this one is larger.${pdfToo ? ' Send the PDF report instead.' : ''}`)
    }
    let done
    try {
      done = (await c.upload(ctx, bundle, targetId)) || {}
    } catch (error) {
      await noteRefusal(row, error)
      throw error
    }
    const at = new Date(now())
    const ref = typeof done.ref === 'string' || typeof done.ref === 'number' ? String(done.ref).slice(0, 120) : null
    const url = httpsOnly(done.url)
    // A key no call could check at connect (Sprinto): this send checked it.
    if (row.checked === false) await accounts.put({ ...row, checked: true, updatedAt: new Date(now()) }).catch(() => {})
    const format = FORMAT_OF[bundle.mimeType]
    await recordSent(principal, c, input.attestationId, { target: targetId, ref, url, fileName: bundle.fileName, format, shareId: bundle.shareId || null }, at)
    return { sent: true, destination: c.id, destinationName: c.name, target: targetId, ref, url, fileName: bundle.fileName, format, sentAt: at.toISOString(), ...(bundle.shareId && { shareId: bundle.shareId }) }
  }

  function httpsOnly(raw) {
    if (!raw) return null
    try {
      const link = new URL(String(raw))
      return link.protocol === 'https:' ? link.href.slice(0, 500) : null
    } catch {
      return null
    }
  }

  async function recordSent(principal, c, attestationId, d, at) {
    try {
      await deliveries.insert({ _id: `ed_${randomBytes(9).toString('hex')}`, ownerId: principal.userId, attestationId, destination: c.id, target: String(d.target || '').slice(0, 200), ref: d.ref, url: d.url, fileName: d.fileName, format: d.format, sentAt: at })
    } catch {
      // The tool has the file: say so, and do not send it twice. The history row is what failed.
      log.warn?.(`[evidence] history_failed: a send to ${c.id} was not recorded`)
    }
    audit({ action: 'evidence.sent', userId: principal.userId, destination: c.id, attestationId })
  }

  /** Where one signed-off version went (newest first). */
  async function sent(principal, input = {}) {
    requirePerson(principal)
    if (typeof input?.attestationId !== 'string' || !ATTESTATION.test(input.attestationId)) refuse(400, 'invalid_request', 'Pick a signed-off version.')
    const rows = ((await deliveries.forAttestation(principal.userId, input.attestationId)) || []).map((d) => ({
      destination: d.destination,
      destinationName: byId.get(d.destination)?.name || d.destination,
      target: d.target || '',
      ref: d.ref || null,
      url: d.url || null,
      fileName: d.fileName,
      format: d.format || 'pdf',
      sentAt: new Date(d.sentAt).toISOString(),
    }))
    // A tool with its own service keeps its own history (Vanta): read it from there.
    for (const c of connectors) {
      if (c.auth !== 'delegate' || !c.sent) continue
      const theirs = await Promise.resolve(c.sent(principal, input.attestationId)).catch(() => [])
      for (const d of theirs || []) rows.push({ destination: c.id, destinationName: c.name, target: String(d.target || ''), ref: d.ref || null, url: httpsOnly(d.url), fileName: d.fileName, format: d.format || 'pdf', sentAt: new Date(d.sentAt).toISOString() })
    }
    rows.sort((a, b) => (a.sentAt < b.sentAt ? 1 : a.sentAt > b.sentAt ? -1 : 0))
    return { deliveries: rows.slice(0, limits.sentRows) }
  }

  /** A removed account: every key forgotten and its rows gone. */
  async function forgetPerson(userId) {
    for (const c of connectors) {
      if (c.auth === 'delegate') continue
      await vault.remove(userId, addressOf(c.id)).catch(() => {})
      tokens.delete(tokenKey(userId, c.id))
    }
    await accounts.removeFor(userId).catch(() => {})
    await deliveries.removeFor(userId).catch(() => {})
  }

  return { list, connect, finishInstall, disconnect, targets, send, sent, forgetPerson }
}
