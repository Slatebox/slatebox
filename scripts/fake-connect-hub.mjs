// Slatebox Cloud Connect's hub on the stand-in Slatebox Cloud (scripts/fake-slatebox-cloud.mjs
// startFakeCloud({ connect: true })), built from the real code (enterprise/server/connect-hub) over
// memory stores, with a stand-in vendor (its authorize, token and revoke endpoints on the same test
// server, /__vendor/*) and a stand-in model binding. Only the stores, the vendor and the model are
// stand-ins. Loaded only by the connect tests, which run under scripts/enterprise-resolve.mjs.
import { randomBytes } from 'node:crypto'
import express from 'express'
import * as oauth from '../enterprise/server/oauth.mjs'
import { signInRoutes } from '../enterprise/server/routes.mjs'
import { createConnectHub } from '../enterprise/server/connect-hub/hub.mjs'
import { connectHubRoutes } from '../enterprise/server/connect-hub/routes.mjs'
import { HubError, memoryTable } from '../enterprise/server/connect-hub/store.mjs'
import { memoryMeterIo } from '../enterprise/server/connect-hub/meter.mjs'
import { memoryWindowCounter } from '../web/app/server/oauth/device.mjs'

export const TEAM = Object.freeze({ orgId: 'teamAcme0000001', name: 'Acme' })
export const VENDOR_RESOURCES = Object.freeze({ hubspot: 'https://mcp.hubspot.com', dropbox: 'https://mcp.dropbox.com', box: 'https://mcp.box.com' })

export const hubSettings = (overrides = {}) => ({
  cloudConnect: {
    enabled: true,
    orgs: [TEAM.orgId],
    services: { models: true, listen: true, broker: true },
    vendors: { hubspot: true, dropbox: true, box: true },
    ...overrides,
  },
})

/**
 * Mounts the hub on a stand-in Cloud's Express app.
 * @param {object} options
 * @param {import('express').Express} options.app
 * @param {string} options.origin
 * @param {object} options.device     the device flow (its resourceFor)
 * @param {object} options.tokens     createApiTokenService (authenticateApiRequest)
 * @param {object} options.apiTokens  the token rows (consume: a device token used up)
 * @param {object} options.account    the one Cloud account (approves /device)
 */
export function mountFakeConnectHub({ app, origin, device, tokens, apiTokens, account, now = Date.now }) {
  const state = { settings: hubSettings(), on: true, team: { ...TEAM, isAdmin: true, ownerConfirmed: true, pairedBy: account.firstName } }
  const io = memoryMeterIo()
  // the team's balance (wallet org:<team>), with nothing in it until a test adds some
  io.wallets.set(`org:${TEAM.orgId}`, { _id: `org:${TEAM.orgId}`, balanceMicros: 0, heldMicros: 0 })
  const vendor = { codes: new Map(), refresh: new Map(), revoked: [], tokenRequests: [], wide: false, ttl: 1800, noRefresh: false }
  const model = { requests: [], fail: false }
  const audits = []
  const alerts = []
  const telemetry = []
  const tables = { installs: memoryTable(), grants: memoryTable(), handoffs: memoryTable(), states: memoryTable(), seen: memoryTable() }
  let pool = null

  // the stand-in vendor: authorize hands out a code for the state; token and revoke as RFC 6749/7009
  const issuer = origin + '/__vendor'
  const server = { issuer, authorizationEndpoint: issuer + '/authorize', tokenEndpoint: issuer + '/token', revocationEndpoint: issuer + '/revoke' }
  app.post('/__vendor/token', express.urlencoded({ extended: false }), (req, res) => {
    const body = req.body || {}
    vendor.tokenRequests.push({ grant_type: body.grant_type, client_id: body.client_id, has_secret: Boolean(body.client_secret) })
    if (body.client_secret !== 'slatebox-app-secret') return res.status(401).json({ error: 'invalid_client' })
    const issue = (scope) => {
      const access = 'vat_' + randomBytes(12).toString('hex')
      const refresh = vendor.noRefresh ? undefined : 'vrt_' + randomBytes(12).toString('hex')
      if (refresh) vendor.refresh.set(refresh, scope)
      return { access_token: access, ...(refresh && { refresh_token: refresh }), token_type: 'bearer', expires_in: vendor.ttl, scope }
    }
    if (body.grant_type === 'authorization_code') {
      const asked = vendor.codes.get(body.code)
      if (!asked) return res.status(400).json({ error: 'invalid_grant' })
      vendor.codes.delete(body.code)
      return res.json(issue(vendor.wide ? `${asked} crm.write` : asked))
    }
    if (body.grant_type === 'refresh_token') {
      const scope = vendor.refresh.get(body.refresh_token)
      if (!scope) return res.status(400).json({ error: 'invalid_grant' })
      vendor.refresh.delete(body.refresh_token)
      return res.json(issue(scope))
    }
    return res.status(400).json({ error: 'unsupported_grant_type' })
  })
  app.post('/__vendor/revoke', express.urlencoded({ extended: false }), (req, res) => {
    vendor.revoked.push(req.body?.token)
    vendor.refresh.delete(req.body?.token)
    res.status(200).end()
  })
  /** What the vendor's authorize page does when the person allows: a code back to the callback. */
  vendor.allow = (authorizeUrl) => {
    const url = new URL(authorizeUrl)
    const code = 'vc_' + randomBytes(8).toString('hex')
    vendor.codes.set(code, url.searchParams.get('scope') || '')
    return `${origin}${oauth.CALLBACK_PATH}?code=${code}&state=${encodeURIComponent(url.searchParams.get('state'))}&iss=${encodeURIComponent(issuer)}`
  }

  const hub = createConnectHub({
    tables,
    kek: randomBytes(32),
    counter: memoryWindowCounter({ now }),
    io,
    settings: () => state.settings,
    origin: () => origin,
    poolFor: async () => pool,
    policy: async () => ({ cloudMicrosPerDay: state.cloudMicrosPerDay ?? Infinity, marginPercent: 10 }),
    teamDailyMicros: async () => state.teamDailyMicros ?? null,
    teamName: async () => TEAM.name,
    // as enterprise/server/connect-hub/meteor.js: a team may pair to buy the upgrade while it is on sale
    pairOpen: () => Boolean(state.upgrade?.onSale()),
    async vendorApp(vendorId, resource) {
      if (VENDOR_RESOURCES[vendorId] !== resource) throw new HubError(400, 'vendor_not_eligible', 'That address is not the vendor\'s.')
      return { server, client: { clientId: 'slatebox-app', clientSecret: 'slatebox-app-secret' }, scopes: ['crm.read'] }
    },
    oauth,
    fetch: globalThis.fetch,
    callbackPath: oauth.CALLBACK_PATH,
    // Cloud's binding: the real upstream (relay/upstream.mjs) over a stand-in provider when model.upstream
    // is set (scripts/connect-relay-meter.test.mjs), else a canned answer
    async complete(call) {
      const { surface, request, stream, write } = call
      model.requests.push({ surface, request })
      if (model.upstream) return model.upstream.complete(call)
      if (model.fail) throw Object.assign(new Error('down'), { code: 'upstream' })
      if (stream) {
        write('data: {"choices":[{"delta":{"content":"Hi"}}]}\n\n')
        write('data: [DONE]\n\n')
      }
      return { model: 'cloud-model-1', inputTokens: 120, outputTokens: 30, costMicros: 1500, usageKnown: true, response: { id: 'c1', object: 'chat.completion', model: `slatebox:${surface}`, choices: [{ index: 0, message: { role: 'assistant', content: 'Hello from Cloud' }, finish_reason: 'stop' }] } }
    },
    estimate: async (call) => (model.upstream ? model.upstream.estimate(call) : 0),
    priceOf: () => ({ estimateMicros: 1000, ceilingMicros: 5000 }),
    telemetry: (row) => telemetry.push(structuredClone(row)),
    toolNames: () => new Set(['emit_board']),
    audit: (entry) => audits.push(entry),
    alert: (entry) => alerts.push(entry),
    now,
  })
  const routeLog = []
  for (const route of connectHubRoutes({
    hub: () => hub,
    on: () => state.on,
    settings: () => state.settings,
    origin: () => origin,
    // as meteor.js authenticateDevice: the binding /device showed, and consume() using the token up
    async authenticateDevice(req) {
      const found = await tokens.authenticateApiRequest(req, { audience: device.resourceFor('slatebox-server', 'connect') })
      if (!found || !found.token.scopes?.includes('connect:pair')) return null
      const userId = found.account._id
      return {
        userId,
        binding: found.token.binding || null,
        teamId: found.token.orgId ?? null,
        consume: async () => (await apiTokens.updateAsync({ _id: found.token._id, userId, revokedAt: null }, { $set: { revokedAt: now() } })) === 1,
        done: () => {},
      }
    },
    teamFor: async (userId) => (userId === account._id ? state.team : null),
    // the server upgrade (web/app/server/licenses/server-upgrade.mjs), set by a test (scripts/selfhost-upgrade-connect.test.mjs)
    upgrade: () => state.upgrade || null,
    log: (entry) => routeLog.push(entry),
  })) app[route.method.toLowerCase()](route.path, route.handler)
  // the registered callback: Connect states first (the real route of enterprise/server/routes.mjs, connectCallback)
  const callback = signInRoutes({
    signIn: {}, origin: () => 'https://app.slatebox.com',
    connectCallback: async (...args) => (await hub.broker.callback(...args)) || { status: 404, html: 'not a connect state' },
  }).find((route) => route.method === 'GET' && route.path === oauth.CALLBACK_PATH)
  app.get(callback.path, callback.handler)
  return {
    hub, state, io, vendor, model, audits, alerts, telemetry, tables, routeLog, issuer,
    setPool: (value) => {
      pool = value
    },
  }
}

/**
 * A small stand-in Slatebox Cloud with only what Connect needs (the real device sign-in, the real
 * token check and the hub), for the connect tests: it loads no engine, so it runs on any computer.
 * fake-slatebox-cloud.mjs startFakeCloud({ connect: true }) mounts the same hub beside the move.
 */
export async function startConnectCloud({ now = Date.now, account = { _id: 'cloudAlice0000001', email: 'alice@acme.test', firstName: 'Alice' } } = {}) {
  const { memoryCollection, memoryDb } = await import('./team-export-store.mjs')
  const { createDeviceFlow } = await import('../web/app/server/oauth/device.mjs')
  const { mountDeviceFlow } = await import('../web/app/server/oauth/routes.mjs')
  const { createApiTokenService } = await import('../web/app/server/api-token-core.mjs')
  const view = (collection) => {
    let n = 0
    return {
      insertAsync: async (doc) => (await collection.insertOne({ ...doc, _id: doc._id || `${collection.name}-${(n += 1)}-${randomBytes(3).toString('hex')}` })).insertedId,
      findOneAsync: async (selector) => (await collection.findOne(selector)) ?? undefined,
      updateAsync: async (selector, update) => (await collection.updateOne(selector, update)).matchedCount,
      find: (selector) => ({ fetchAsync: () => collection.find(selector).toArray() }),
    }
  }
  const app = express()
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
  })
  const origin = `http://127.0.0.1:${server.address().port}`
  const db = memoryDb()
  await db.users.insertOne({ _id: account._id, orgId: TEAM.orgId, emails: [{ address: account.email, verified: true }], profile: { firstName: account.firstName } })
  const device = createDeviceFlow({
    grants: view(memoryCollection('grants')), apiTokens: view(db.apiTokens), users: view(db.users), origin, counter: memoryWindowCounter({ now }), enabled: () => true, now,
    context: async (purpose, user) => (purpose === 'connect' && user._id === account._id ? { team: TEAM.name, teamAdmin: true } : null),
  })
  const tokens = createApiTokenService({ apiTokens: view(db.apiTokens), users: view(db.users), slates: view(db.slates), slateAccess: view(db.slateAccess), now })
  mountDeviceFlow(app, { express, device })
  const connect = mountFakeConnectHub({ app, origin, device, tokens, apiTokens: view(db.apiTokens), account, now })
  return {
    origin,
    account,
    device,
    connect,
    // the page /device names the team its person is in
    approve: (userCode, allow = true) => device.decide({ userCode, user: { _id: account._id }, allow, teamId: TEAM.orgId }),
    close: () => new Promise((resolve) => server.close(() => resolve())),
  }
}
