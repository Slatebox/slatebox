// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Slatebox Cloud Connect's addresses on Cloud (Express handlers, registered through api.addRoute):
//   POST   /connect/v1/installs               register a server's public keys (its device token, used up
//                                             at once; only the key and address /device showed)
//   DELETE /connect/v1/installs/self          the server disconnects itself
//   POST   /connect/v1/installs/self/keys     new keys, signed with the old ones
//   GET    /connect/v1/status                 what this server gets now (no prices)
//   GET    /connect/v1/usage                  this month's use
//   POST   /connect/v1/oauth/start            the broker (broker.mjs)
//   POST   /connect/v1/oauth/handoff
//   POST   /connect/v1/grants/:id/refresh     renew with the grant's key
//   POST   /connect/v1/grants/:id/revoke      end with the grant's key
//   POST   /connect/v1/grants/:id/forget      forget it with no key (the install lost it, or gave up)
//   DELETE /connect/v1/subjects/:subject      a person left the server
//   POST   /connect/v1/relay/chat/completions the model relay (relay/models.mjs)
//   GET    /connect/v1/upgrade/prices         the server's one-click upgrade (web/app/server/licenses/
//   POST   /connect/v1/upgrade/checkout       server-upgrade.mjs): Stripe's amounts, a checkout for the
//   POST   /connect/v1/upgrade/confirm        server's own sheet, whether it is paid (Stripe says so,
//   GET    /connect/v1/upgrade/license        never the browser), the server's license key, and a new
//   POST   /connect/v1/upgrade/seats          seat count (prorated)
//   GET    /connect/consent                   the browser's stop on the way to the vendor: the page
//   POST   /connect/consent                   its Continue (a nonce from the page and its cookie)
// Every address answers 404 while Connect is off (settings.cloudConnect.enabled, Cloud's key) or not
// started. Each request but the registration is signed by the server's own key (assertion.mjs); the
// bodies are read raw here (web/app/server/raw-body-paths.mjs) so the signature covers the exact
// bytes. Logs keep the route template, the status and the time only: never a body or a header.
import { requestBucket } from '/server/metering/client-address.mjs'
import { Buffer } from 'node:buffer'
import { CONNECT_LIMITS, CONNECT_PATHS, CONNECT_VENDORS, cleanOrigin, connectHubFlags } from '/imports/api/common/connect-protocol.mjs'
import { CONNECT_WORDS, PLANS_URL } from '/imports/api/common/connect-words.mjs'
import { HubError } from './store.mjs'

const json = (res, status, body, headers = {}) => {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v)
  res.end(JSON.stringify(body))
}
const fail = (res, error) => {
  const known = error instanceof HubError
  const status = known ? error.status : 500
  json(res, status, { error: { code: known ? error.code : 'server_error', message: known ? error.message : 'The request could not be completed.', ...(error?.retryAfter && { retryAfter: error.retryAfter }) } }, error?.retryAfter ? { 'Retry-After': String(error.retryAfter) } : {})
}

/** The raw body (the signature covers its exact bytes), up to limit bytes. */
export function readRaw(req, limit = 64 * 1024) {
  if (Buffer.isBuffer(req.rawBody)) return Promise.resolve(req.rawBody)
  if (req.body !== undefined && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return Promise.resolve(Buffer.from(Object.keys(req.body).length ? JSON.stringify(req.body) : ''))
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    // past the limit the rest is read and dropped, so the refusal still reaches the server that sent it
    req.on('data', (chunk) => {
      size += chunk.length
      if (size <= limit) chunks.push(chunk)
      else chunks.length = 0
      // far past it: not a server that went a little over, so the connection is dropped
      if (size > limit * 4) {
        reject(new HubError(413, 'invalid_request', 'The request body is too large.'))
        req.destroy?.()
      }
    })
    req.on('end', () => (size > limit ? reject(new HubError(413, 'invalid_request', 'The request body is too large.')) : resolve(Buffer.concat(chunks))))
    req.on('error', reject)
  })
}
const parseCookies = (header) => Object.fromEntries(String(header || '').split(';').map((part) => {
  const at = part.indexOf('=')
  return at > 0 ? [part.slice(0, at).trim(), part.slice(at + 1).trim()] : ['', '']
}).filter(([key]) => key))
// The consent form's fields (urlencoded), whether a body parser already read them or not.
async function readForm(req) {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body) && Object.keys(req.body).length) return Object.fromEntries(Object.entries(req.body).map(([k, v]) => [k, String(v)]))
  const raw = await readRaw(req, 4 * 1024)
  return Object.fromEntries(new URLSearchParams(raw.toString('utf8')))
}
const parse = (raw) => {
  if (!raw?.length) return {}
  try {
    const value = JSON.parse(raw.toString('utf8'))
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error()
    return value
  } catch {
    throw new HubError(400, 'invalid_request', 'Send the request fields as one JSON object.')
  }
}

/**
 * @param {object} deps
 * @param {() => object|null} deps.hub          the started hub (meteor.js), null while off or starting
 * @param {() => boolean} deps.on               Cloud's key and settings.cloudConnect.enabled
 * @param {() => object} deps.settings          server settings (flags)
 * @param {() => string} deps.origin
 * @param {(req) => Promise<{ userId: string, binding: { signingKey, origin } | null, consume: () => Promise<boolean>, done? } | null>} deps.authenticateDevice
 *   the device token (scope connect:pair), with the key and address its /device approval named, and
 *   consume() using the token up (true for the one request that did)
 * @param {(userId: string) => Promise<{ orgId, name, isAdmin, ownerConfirmed, pairedBy } | null>} deps.teamFor
 * @param {(req) => string|null} [deps.address]   the caller's address (bad signatures are counted by it)
 * @param {() => object|null} [deps.upgrade]   the server upgrade (server-upgrade.mjs createServerUpgrade), null where not sold
 */
export function connectHubRoutes({ hub, on, settings, origin, authenticateDevice, teamFor, upgrade = () => null, address = requestBucket, log = () => {} }) {
  const absent = (res) => json(res, 404, { error: { code: 'not_found', message: 'Nothing is published at this address.' } })
  const urlOf = (req) => origin() + (req.originalUrl || req.url || '').split('?')[0]

  // A signed route: the hub is running, the assertion checks out, the server is seen.
  const signed = (method, template, run, { limit, bodyOptional = false, service = null } = {}) => ({
    method,
    path: template,
    async handler(req, res) {
      const started = Date.now()
      const h = on() ? hub() : null
      if (!h) return absent(res)
      let status = 200
      try {
        const raw = await readRaw(req, limit)
        const { install } = await h.verifier.verify({ authorization: req.headers?.authorization, method, url: urlOf(req), rawBody: raw, bodyOptional, address: address(req) })
        if (service && !h.serviceOn(service, install.orgId)) throw new HubError(403, 'service_off', 'Slatebox Cloud does not offer that to this server yet.')
        await h.installs.touch(install._id)
        const out = await run({ h, install, req, res, raw, body: bodyOptional ? null : parse(raw) })
        if (out !== undefined && !res.writableEnded) json(res, 200, out)
      } catch (error) {
        status = error instanceof HubError ? error.status : 500
        if (!(error instanceof HubError)) log({ kind: 'error', route: template, error: error?.message })
        if (!res.headersSent) fail(res, error)
        else if (!res.writableEnded) res.end()
      }
      log({ kind: 'request', route: template, status, ms: Date.now() - started })
    },
  })

  // The server upgrade's routes: signed like every other, answered by server-upgrade.mjs, whose
  // refusals keep their code and words (not on sale: 503).
  const upgradeCall = (method, template, verb) => signed(method, template, async ({ install, body }) => {
    const sold = upgrade()
    if (!sold?.onSale()) throw new HubError(503, 'not_on_sale', 'Slatebox Cloud cannot take this payment just now. Try again later.')
    try {
      return await sold[verb](install, body)
    } catch (error) {
      if (Number.isInteger(error?.status) && typeof error?.code === 'string' && error.status < 500) throw new HubError(error.status, error.code, error.message)
      if (error?.code === 'not_on_sale') throw new HubError(503, error.code, error.message)
      throw error
    }
  }, { bodyOptional: method === 'GET' })

  // The consent page and its Continue: a page of Slatebox's own, framed by nobody, telling nobody
  // where it came from; its form may post only here, and lead only to the vendor it names.
  const consentRoute = (method) => ({
    method,
    path: CONNECT_PATHS.consent,
    async handler(req, res) {
      const h = on() ? hub() : null
      if (!h) return absent(res)
      try {
        const cookies = parseCookies(req.headers?.cookie)
        const out = method === 'GET'
          ? await h.broker.consent({ state: req.query?.state })
          : await h.broker.proceed({ form: await readForm(req), cookies })
        res.setHeader('Cache-Control', 'no-store')
        res.setHeader('Referrer-Policy', 'no-referrer')
        res.setHeader('X-Frame-Options', 'DENY')
        res.setHeader('Content-Security-Policy', `default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'${out.formTarget ? ` ${out.formTarget}` : ''}`)
        if (out.setCookie) res.setHeader('Set-Cookie', out.setCookie)
        if (out.location) {
          res.setHeader('Location', out.location)
          res.statusCode = 303
          return res.end()
        }
        res.statusCode = out.status
        res.setHeader('Content-Type', 'text/html; charset=utf-8')
        return res.end(out.html)
      } catch (error) {
        log({ kind: 'error', route: CONNECT_PATHS.consent, error: error?.message })
        if (!res.headersSent) fail(res, error)
      }
    },
  })

  return [
    {
      method: 'POST',
      path: CONNECT_PATHS.installs,
      async handler(req, res) {
        const h = on() ? hub() : null
        if (!h) return absent(res)
        try {
          const caller = await authenticateDevice(req)
          if (!caller) throw new HubError(401, 'unauthorized', 'Sign in to Slatebox Cloud again on this server.')
          const team = await teamFor(caller.userId)
          if (!team?.orgId || !team.isAdmin) throw new HubError(403, 'team_admin_required', 'Only a team owner or admin on Slatebox Cloud can pair a server.')
          if (team.orgId !== caller.teamId) throw new HubError(409, 'team_switched', 'You switched to another team on Slatebox Cloud since you approved this. Start pairing again on the server.')
          if (!team.ownerConfirmed) throw new HubError(403, 'email_unconfirmed', 'The team owner\'s email on Slatebox Cloud must be confirmed first.')
          if (!(h.pairAllowed ? h.pairAllowed(team.orgId) : h.orgAllowed(team.orgId))) throw new HubError(403, 'service_off', 'Slatebox Cloud Connect is not open to this team yet.')
          const body = parse(await readRaw(req, 8 * 1024))
          // Only the server the admin approved: the signing key and the address /device showed them.
          const bound = caller.binding
          if (!bound?.signingKey || !bound.origin || body.signJwk?.x !== bound.signingKey || cleanOrigin(body.origin) !== bound.origin)
            throw new HubError(403, 'binding_mismatch', 'This is not the server that was approved on Slatebox Cloud. Start pairing again on the server.')
          // The device token pairs one server, once: used up before anything is registered.
          if (!(await caller.consume())) throw new HubError(401, 'unauthorized', 'This approval was already used. Start pairing again on the server.')
          const doc = await h.installs.register({ orgId: team.orgId, pairedBy: team.pairedBy, label: body.label, origin: body.origin, version: body.version, signJwk: body.signJwk, boxJwk: body.boxJwk, maxInstalls: await h.maxInstalls(team.orgId) })
          await caller.done?.({ ok: true, message: `Paired ${doc.label} with ${team.name || 'your team'}.` })
          log({ kind: 'request', route: CONNECT_PATHS.installs, status: 200 })
          json(res, 200, { installId: doc._id, team: { id: team.orgId, name: team.name || '' }, pairedBy: team.pairedBy || null, fingerprint: doc.fingerprint, services: h.servicesFor(team.orgId) })
        } catch (error) {
          log({ kind: 'request', route: CONNECT_PATHS.installs, status: error?.status || 500 })
          fail(res, error)
        }
      },
    },
    signed('DELETE', CONNECT_PATHS.self, async ({ h, install }) => {
      await h.installs.revoke(install._id, { by: 'install', reason: 'disconnected' })
      return { ok: true }
    }),
    signed('POST', CONNECT_PATHS.keys, async ({ h, install, body }) => {
      await h.installs.rotateKeys(install._id, { signJwk: body.signJwk, boxJwk: body.boxJwk })
      return { ok: true }
    }),
    signed('GET', CONNECT_PATHS.status, async ({ h, install }) => {
      const services = h.servicesFor(install.orgId)
      const flags = connectHubFlags(settings())
      return {
        status: install.status,
        team: { id: install.orgId, name: (await h.teamName(install.orgId)) || '' },
        services,
        vendors: services.broker ? Object.keys(CONNECT_VENDORS).filter((v) => flags.vendors[v]) : [],
        included: services.models || services.listen ? CONNECT_WORDS.included : null,
        plansUrl: PLANS_URL,
      }
    }),
    signed('GET', CONNECT_PATHS.usage, async ({ h, install }) => ({ ...(await h.meter.usage(install._id)), grants: await h.grants.countsByVendor(install._id) })),
    signed('POST', CONNECT_PATHS.oauthStart, async ({ h, install, body }) => h.broker.start(install, body), { service: 'broker' }),
    signed('POST', CONNECT_PATHS.handoff, async ({ h, install, body }) => h.broker.redeem(install, body.code), { service: 'broker' }),
    signed('POST', `${CONNECT_PATHS.grants}/:id/refresh`, async ({ h, install, req, body }) => h.broker.refresh(install, req.params?.id, body.grantKey)),
    signed('POST', `${CONNECT_PATHS.grants}/:id/revoke`, async ({ h, install, req, body }) => h.broker.revoke(install, req.params?.id, body.grantKey, body.reason === 'person_removed' ? 'person_removed' : 'disconnected')),
    signed('POST', `${CONNECT_PATHS.grants}/:id/forget`, async ({ h, install, req }) => h.broker.forget(install, req.params?.id)),
    signed('DELETE', `${CONNECT_PATHS.subjects}/:subject`, async ({ h, install, req }) => ({ forgotten: await h.broker.forgetSubject(install, req.params?.subject) })),
    signed('POST', CONNECT_PATHS.relayModels, async ({ h, install, res, raw }) => {
      await h.relay.handle({
        install,
        rawBody: raw,
        respond: {
          json: (status, body) => json(res, status, body),
          sse: {
            start() {
              res.statusCode = 200
              res.setHeader('Content-Type', 'text/event-stream')
              res.setHeader('Cache-Control', 'no-store')
              res.flushHeaders?.()
            },
            write: (text) => res.write(text),
            end: () => res.end(),
          },
        },
      })
    }, { limit: CONNECT_LIMITS.maxRequestBytes, bodyOptional: true, service: 'models' }),
    upgradeCall('GET', CONNECT_PATHS.upgradePrices, 'prices'),
    upgradeCall('POST', CONNECT_PATHS.upgradeCheckout, 'checkout'),
    upgradeCall('POST', CONNECT_PATHS.upgradeConfirm, 'confirm'),
    upgradeCall('GET', CONNECT_PATHS.upgradeLicense, 'license'),
    upgradeCall('POST', CONNECT_PATHS.upgradeSeats, 'seats'),
    consentRoute('GET'),
    consentRoute('POST'),
  ]
}
