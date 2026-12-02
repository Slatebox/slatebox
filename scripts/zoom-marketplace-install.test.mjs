// Adding Slatebox from Zoom's side (enterprise/server/zoom-install.mjs, signin.mjs holdStateless,
// routes.mjs): the listing's Direct Install URL (GET /connectors/oauth/install/zoom: a state, PKCE,
// this browser's cookie) and Zoom App Marketplace's own Add button, whose callback carries a code
// and no state. A state-less code is used once, exchanged at once, held for the browser the callback
// answered for ten minutes, and linked to nobody until that browser, signed in, presses Connect on
// /integrations/zoom/installed: signed in, signed out (then signs in), a replayed code, another
// browser and another account. Also: "Add Slatebox to Zoom" defaults to this server's own install
// address once Zoom is set up, and the pilot list an administrator stores turns Zoom's in-meeting
// pieces on for those accounts only.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/zoom-marketplace-install.test.mjs
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createVault, credentialId } from '../enterprise/server/credentials.mjs'
import { createSignIn, STATELESS_CLAIM_MINUTES } from '../enterprise/server/signin.mjs'
import { CLAIM_PATH, COOKIE_PREFIX, INSTALL_PATHS, INSTALLED_PAGE, signInRoutes } from '../enterprise/server/routes.mjs'
import { createZoomInstall, ZOOM_ADDRESS } from '../enterprise/server/zoom-install.mjs'
import { createLiveStatus } from '../enterprise/server/live/status.mjs'
import { liveConfig, zoomFor } from '../enterprise/live/config.mjs'
import { inviteState } from '../enterprise/client/live/live-ui-model.mjs'
import { zoomInstalledView, ZOOM_CHOOSE_PATH, ZOOM_INSTALLED_WORDS } from '../enterprise/common/zoom-installed.mjs'
import { GALLERY } from '../enterprise/common/gallery.mjs'
import { loginDestination, recalledLoginReturn, rememberLoginReturn } from '../web/app/imports/api/common/login-return.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'

const ORIGIN = 'https://app.example'
const APP = { clientId: 'zoom-client-id', clientSecret: 'zoom-client-secret-not-real' }
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

// ---------- in-memory stores with the Mongo ones' rules (a duplicate _id is refused) ----------
function flowMemory() {
  const rows = new Map()
  return {
    rows,
    insert: async (doc) => {
      if (rows.has(doc._id)) throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 })
      rows.set(doc._id, structuredClone(doc))
    },
    get: async (id) => (rows.has(id) ? structuredClone(rows.get(id)) : null),
    async claim(id, from, set) {
      const row = rows.get(id)
      if (!row || row.status !== from) return null
      Object.assign(row, structuredClone(set))
      return structuredClone(row)
    },
    async takeByState(stateHash) {
      const row = [...rows.values()].find((r) => r.stateHash === stateHash && r.status === 'opened')
      if (!row) return null
      row.status = 'used'
      return structuredClone(row)
    },
    update: async (id, set) => void (rows.has(id) && Object.assign(rows.get(id), structuredClone(set))),
    heldDue: async (at) => [...rows.values()].filter((r) => r.install && r.status === 'held' && new Date(r.claimBy) <= at).map((r) => structuredClone(r)),
  }
}
function credentialMemory() {
  const rows = new Map()
  return {
    rows,
    get: async (id) => (rows.has(id) ? structuredClone(rows.get(id)) : null),
    put: async (doc) => void rows.set(doc._id, structuredClone(doc)),
    update: async (id, set) => void (rows.has(id) && Object.assign(rows.get(id), structuredClone(set))),
    claim: async () => true,
    release: async () => {},
    remove: async (id) => void rows.delete(id),
  }
}

// Zoom's token and revoke endpoints, as fakes: each request is kept (to check what was sent).
function fakeZoom({ refuse = false } = {}) {
  const requests = []
  let issued = 0
  const usedCodes = new Set()
  const fetch = async (url, init = {}) => {
    const body = new URLSearchParams(init.body)
    requests.push({ url, headers: init.headers || {}, body })
    if (url === 'https://zoom.us/oauth/token') {
      const code = body.get('code')
      // Zoom answers a code once (a second exchange is invalid_grant)
      if (refuse || usedCodes.has(code)) return new Response(JSON.stringify({ error: 'invalid_grant', reason: 'Invalid authorization code' }), { status: 400 })
      usedCodes.add(code)
      issued += 1
      return new Response(JSON.stringify({ access_token: `zoom-access-${issued}`, token_type: 'bearer', refresh_token: `zoom-refresh-${issued}`, expires_in: 3599, scope: 'meeting:read:search cloud_recording:read:content' }), { status: 200 })
    }
    if (url === 'https://zoom.us/oauth/revoke') return new Response(JSON.stringify({ status: 'success' }), { status: 200 })
    throw new Error(`unexpected fetch ${url}`)
  }
  return { fetch, requests, tokenCalls: () => requests.filter((r) => r.url === 'https://zoom.us/oauth/token') }
}

function world({ apps = { zoom: APP }, refuse = false, now = Date.now } = {}) {
  const master = loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') })
  const zoom = fakeZoom({ refuse })
  const flows = flowMemory()
  const credentials = credentialMemory()
  const vault = createVault({ store: credentials, master, fetch: zoom.fetch, secretFor: (reg) => apps[reg.provider]?.clientSecret || null, now })
  const natives = {}
  const claims = {}
  const drops = {}
  const signIn = createSignIn({ flows, clients: { get: async () => null, put: async () => {} }, vault, master, fetch: zoom.fetch, apps: () => apps, origin: () => ORIGIN, natives, claims, drops, stateless: ['zoom'], now })
  const audit = []
  const zoomInstall = createZoomInstall({ signIn, vault, apps: () => apps, fetch: zoom.fetch, audit: (entry) => audit.push(entry) })
  natives.zoom = (flow, code, extra) => zoomInstall.finishInstall(flow, code, extra)
  claims.zoom = (flow, userId, held) => zoomInstall.keepInstall(flow, userId, held)
  drops.zoom = (held) => zoomInstall.dropInstall(held)
  // the login-token lookup meteor.js does: saved accounts only (a guest's token is nobody's)
  const personFor = async (req) => ({ 'ada-token': 'ada', 'sam-token': 'sam' })[req.headers?.['x-slatebox-login-token']] || null
  const routes = signInRoutes({
    signIn: () => signIn, origin: () => ORIGIN, userFor: personFor, personFor,
    installers: { zoom: () => zoomInstall.install() },
    statelessInstall: (code) => zoomInstall.stateless(code),
  })
  const route = (method, path) => routes.find((r) => r.method === method && r.path === path).handler
  return { zoom, flows, credentials, vault, signIn, zoomInstall, route, audit }
}

function fakeRes() {
  const res = { statusCode: 200, headers: {}, body: null }
  res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v }
  res.status = (code) => { res.statusCode = code; return res }
  res.send = (body) => { res.body = body; return res }
  res.json = (body) => { res.body = body; return res }
  res.end = () => res
  return res
}
const cookiePair = (res) => res.headers['set-cookie'].split(';')[0]
const flowOfLocation = (res) => new URL(res.headers.location).searchParams.get('flow')

async function callback(w, query, headers = {}) {
  const res = fakeRes()
  await w.route('GET', '/connectors/oauth/callback')({ query, headers }, res)
  return res
}
async function preview(w, flow, cookie) {
  const res = fakeRes()
  await w.route('GET', CLAIM_PATH)({ query: { flow }, headers: cookie ? { cookie } : {} }, res)
  return res
}
async function claim(w, flow, { cookie, token } = {}) {
  const res = fakeRes()
  await w.route('POST', CLAIM_PATH)({ body: { flow }, headers: { ...(cookie && { cookie }), ...(token && { 'x-slatebox-login-token': token }) } }, res)
  return res
}

test('the Marketplace Add button (a code, no state), signed in: held for this browser, then linked only on Connect', async () => {
  const w = world()
  const back = await callback(w, { code: 'marketplace-code-1' })
  assert.equal(back.statusCode, 302)
  const flow = flowOfLocation(back)
  assert.equal(back.headers.location, `${ORIGIN}${INSTALLED_PAGE.zoom}?flow=${flow}`)
  assert.equal(INSTALLED_PAGE.zoom, '/integrations/zoom/installed')
  assert.match(back.headers['set-cookie'], new RegExp(`^${COOKIE_PREFIX}${flow}=[A-Za-z0-9_-]+; Path=/connectors/oauth; HttpOnly; SameSite=Lax; Max-Age=${STATELESS_CLAIM_MINUTES * 60}; Secure$`))
  assert.equal(STATELESS_CLAIM_MINUTES, 10)
  assert.equal(back.headers['cache-control'], 'no-store')
  // exchanged at once with the app's secret in a Basic header, the registered redirect, no verifier and no resource
  const [exchange] = w.zoom.tokenCalls()
  assert.equal(exchange.body.get('grant_type'), 'authorization_code')
  assert.equal(exchange.body.get('code'), 'marketplace-code-1')
  assert.equal(exchange.body.get('redirect_uri'), `${ORIGIN}/connectors/oauth/callback`)
  assert.equal(exchange.body.has('code_verifier'), false)
  assert.equal(exchange.body.has('resource'), false)
  assert.equal(exchange.body.has('client_secret'), false)
  assert.equal(exchange.headers.authorization, 'Basic ' + Buffer.from(`${APP.clientId}:${APP.clientSecret}`).toString('base64'))
  // held, sealed: nothing about the tokens is readable on the flow, and nobody has it yet
  const row = w.flows.rows.get(flow)
  assert.equal(row.status, 'held')
  assert.equal(row.userId, null)
  assert.equal(row.stateless, true)
  assert.ok(!JSON.stringify(row).includes('zoom-access-1'))
  assert.equal(w.credentials.rows.size, 0, 'no account is linked by the callback')
  // the page checks it is this browser's, then asks; only Connect (POST with the login token) links it
  const pair = cookiePair(back)
  const peek = await preview(w, flow, `other=1; ${pair}`)
  assert.deepEqual([peek.statusCode, peek.body], [200, { kind: 'zoom', workspace: null }])
  assert.equal(w.credentials.rows.size, 0, 'the preview links nothing')
  const done = await claim(w, flow, { cookie: pair, token: 'ada-token' })
  assert.deepEqual([done.statusCode, done.body], [200, { ok: true, host: 'Zoom' }])
  assert.match(done.headers['set-cookie'], /Max-Age=0/)
  // kept as Ada's Zoom sign-in, the record the Zoom card's own sign-in makes
  const saved = w.credentials.rows.get(credentialId('ada', ZOOM_ADDRESS))
  assert.equal(saved.address, GALLERY.find((card) => card.id === 'zoom').url)
  assert.deepEqual([saved.issuer, saved.resource, saved.kind, saved.registration], ['https://zoom.us', ZOOM_ADDRESS, 'oauth', { kind: 'preregistered', clientId: APP.clientId, provider: 'zoom' }])
  assert.equal(saved.server.tokenAuth, 'basic')
  assert.equal(await w.vault.tokenFor('ada', ZOOM_ADDRESS), 'zoom-access-1')
  assert.equal(w.flows.rows.get(flow).status, 'claimed')
  assert.equal(w.flows.rows.get(flow).held, null)
})

test('the Marketplace Add button, signed out: sign in (or make an account), come back, then Connect', async () => {
  const w = world()
  const back = await callback(w, { code: 'marketplace-code-2' })
  const flow = flowOfLocation(back)
  const pair = cookiePair(back)
  // signed out (no login token), or a guest (personFor knows no guest): refused, nothing linked, the cookie kept
  for (const token of [undefined, 'guest-token']) {
    const out = await claim(w, flow, { cookie: pair, token })
    assert.equal(out.statusCode, 401, String(token))
    assert.equal(out.body.error, 'signed_out')
    assert.equal(out.headers['set-cookie'], undefined)
  }
  assert.equal(w.credentials.rows.size, 0)
  assert.equal(w.flows.rows.get(flow).status, 'held')
  // the page's Sign in comes back here, and so does a remembered return
  assert.equal(loginDestination(new URLSearchParams(`zoominstall=${flow}`)), `/integrations/zoom/installed?flow=${flow}`)
  assert.equal(loginDestination(new URLSearchParams('zoominstall=https://evil.example')), '/')
  assert.equal(loginDestination(new URLSearchParams('zoom=panel')), '/zoom/panel', 'the panel\'s own return is unchanged')
  const storage = new Map()
  const store = { getItem: (k) => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v), removeItem: (k) => storage.delete(k) }
  rememberLoginReturn(store, `/integrations/zoom/installed?flow=${flow}`, 1000)
  assert.equal(recalledLoginReturn(store, 2000), `/integrations/zoom/installed?flow=${flow}`)
  rememberLoginReturn(store, '/integrations/zoom/installed?flow=https://evil', 1000)
  assert.equal(recalledLoginReturn(store, 2000), '/')
  // signed in now: Connect
  const done = await claim(w, flow, { cookie: pair, token: 'sam-token' })
  assert.equal(done.statusCode, 200)
  assert.equal(await w.vault.tokenFor('sam', ZOOM_ADDRESS), 'zoom-access-1')
  // after the claim window the held grant is refused, and the sweep revokes it at Zoom
  let at = Date.now()
  const late = world({ now: () => at })
  const lateBack = await callback(late, { code: 'marketplace-code-late' })
  at += (STATELESS_CLAIM_MINUTES + 1) * 60000
  const tooLate = await claim(late, flowOfLocation(lateBack), { cookie: cookiePair(lateBack), token: 'ada-token' })
  assert.equal(tooLate.body.error, 'expired')
  assert.deepEqual(await late.signIn.sweepInstalls(), { dropped: 1, failed: 0 })
  const revokes = late.zoom.requests.filter((r) => r.url === 'https://zoom.us/oauth/revoke')
  assert.deepEqual(revokes.map((r) => r.body.get('token')), ['zoom-access-1', 'zoom-refresh-1'])
  assert.equal(late.credentials.rows.size, 0)
})

test('a replayed code is refused before Zoom is asked again, and never links anyone', async () => {
  const w = world()
  const first = await callback(w, { code: 'marketplace-code-3' })
  assert.equal(first.statusCode, 302)
  const again = await callback(w, { code: 'marketplace-code-3' })
  assert.equal(again.statusCode, 400)
  assert.match(again.body, /already used/)
  assert.equal(again.headers['set-cookie'], undefined, 'no cookie for a replay')
  assert.equal(w.zoom.tokenCalls().length, 1, 'Zoom was asked once')
  // the first browser's install is untouched by the replay
  assert.equal(w.flows.rows.get(flowOfLocation(first)).status, 'held')
  // two callbacks with one code at the same moment: one holds, one is refused
  const race = world()
  const [a, b] = await Promise.all([callback(race, { code: 'marketplace-code-4' }), callback(race, { code: 'marketplace-code-4' })])
  assert.deepEqual([a.statusCode, b.statusCode].sort(), [302, 400])
  // a code Zoom refuses (expired, or used elsewhere): a plain page, the flow failed, nothing held
  const refused = world({ refuse: true })
  const bad = await callback(refused, { code: 'marketplace-code-5' })
  assert.equal(bad.statusCode, 400)
  assert.match(bad.body, /Zoom didn&#39;t finish the sign-in/)
  assert.ok(!bad.body.includes('Invalid authorization code'), 'Zoom\'s own words are never echoed')
  assert.equal([...refused.flows.rows.values()][0].status, 'failed')
  assert.equal(refused.credentials.rows.size, 0)
})

test('another browser, or another account, cannot finish someone\'s install', async () => {
  const w = world()
  const back = await callback(w, { code: 'marketplace-code-6' })
  const flow = flowOfLocation(back)
  const pair = cookiePair(back)
  // a forwarded link without this browser's cookie (or with a made-up one): nothing told, nothing linked
  for (const cookie of [undefined, `${COOKIE_PREFIX}${flow}=someone-elses-binding`]) {
    const peek = await preview(w, flow, cookie)
    assert.equal(peek.statusCode, 400, String(cookie))
    assert.equal(peek.body.error, 'unverified')
    const out = await claim(w, flow, { cookie, token: 'sam-token' })
    assert.equal(out.statusCode, 400, String(cookie))
    assert.equal(out.body.error, 'unverified')
  }
  assert.equal(w.credentials.rows.size, 0)
  // Ada connects it; Sam, later in the same browser, cannot take it again
  assert.equal((await claim(w, flow, { cookie: pair, token: 'ada-token' })).statusCode, 200)
  const second = await claim(w, flow, { cookie: pair, token: 'sam-token' })
  assert.equal(second.statusCode, 400)
  assert.equal(second.body.error, 'used')
  assert.equal(w.credentials.rows.has(credentialId('sam', ZOOM_ADDRESS)), false)
  assert.equal(await w.vault.tokenFor('ada', ZOOM_ADDRESS), 'zoom-access-1')
})

test('only a code with no state at all is state-less; Zoom not set up: refused as before', async () => {
  const w = world()
  // a state Slatebox never made: the usual refusal, no exchange
  const unknown = await callback(w, { code: 'c', state: 'not-ours' })
  assert.equal(unknown.statusCode, 400)
  assert.match(unknown.body, /couldn&#39;t be verified/)
  // Zoom's refusal (Cancel on its page) with no state: the usual refusal too
  const cancelled = await callback(w, { error: 'access_denied' })
  assert.equal(cancelled.statusCode, 400)
  assert.equal(w.zoom.tokenCalls().length, 0)
  // no Zoom app entered on this server: a state-less code is refused as any unverified callback
  const bare = world({ apps: {} })
  const res = await callback(bare, { code: 'marketplace-code-7' })
  assert.equal(res.statusCode, 400)
  assert.match(res.body, /couldn&#39;t be verified/)
  assert.equal(bare.flows.rows.size, 0)
  assert.equal(bare.zoom.tokenCalls().length, 0)
  // only kinds named stateless take a state-less code
  await assert.rejects(w.signIn.holdStateless({ kind: 'slack', issuer: 'https://slack.com', code: 'x' }), (e) => e.code === 'unverified')
})

test('the Direct Install URL: a state, PKCE and this browser\'s cookie, then the same Connect step', async () => {
  const w = world()
  assert.equal(INSTALL_PATHS.zoom, '/connectors/oauth/install/zoom')
  const start = fakeRes()
  await w.route('GET', INSTALL_PATHS.zoom)({ query: {}, headers: {} }, start)
  assert.equal(start.statusCode, 302)
  const to = new URL(start.headers.location)
  assert.equal(to.origin + to.pathname, 'https://zoom.us/oauth/authorize')
  assert.equal(to.searchParams.get('client_id'), APP.clientId)
  assert.equal(to.searchParams.get('redirect_uri'), `${ORIGIN}/connectors/oauth/callback`)
  assert.equal(to.searchParams.get('code_challenge_method'), 'S256')
  assert.ok(to.searchParams.get('state') && to.searchParams.get('code_challenge'))
  const pair = cookiePair(start)
  const back = await callback(w, { code: 'direct-code-1', state: to.searchParams.get('state') }, { cookie: pair })
  assert.equal(back.statusCode, 302)
  const flow = flowOfLocation(back)
  assert.equal(back.headers.location, `${ORIGIN}/integrations/zoom/installed?flow=${flow}`)
  // the verifier went with the code, and is gone from the held flow
  assert.ok(w.zoom.tokenCalls()[0].body.get('code_verifier'))
  assert.equal(w.flows.rows.get(flow).verifier, null)
  assert.equal(w.credentials.rows.size, 0)
  assert.equal((await claim(w, flow, { cookie: pair, token: 'ada-token' })).statusCode, 200)
  assert.equal(await w.vault.tokenFor('ada', ZOOM_ADDRESS), 'zoom-access-1')
  // no Zoom app entered: the install address says so, and starts nothing
  const bare = world({ apps: {} })
  const off = fakeRes()
  await bare.route('GET', INSTALL_PATHS.zoom)({ query: {}, headers: {} }, off)
  assert.equal(off.statusCode, 503)
  assert.match(off.body, /Zoom is not set up on this server yet/)
  assert.equal(off.headers['set-cookie'], undefined)
})

test('the finish page: sign in, confirm with Connect, then choose what Zoom may read', () => {
  const FLOW = `f${'Z'.repeat(43)}`
  assert.equal(zoomInstalledView({ flowId: '', user: null }).kind, 'no-flow')
  assert.equal(zoomInstalledView({ flowId: FLOW, user: null, loggingIn: true }).kind, 'wait')
  assert.equal(zoomInstalledView({ flowId: FLOW, user: null }).kind, 'sign-in')
  assert.equal(zoomInstalledView({ flowId: FLOW, user: { _id: 'g', isAnonymous: true } }).kind, 'sign-in')
  const saved = { _id: 'ada', emails: [{ address: 'ada@example.com' }] }
  assert.equal(zoomInstalledView({ flowId: FLOW, user: saved }).kind, 'checking')
  const ask = zoomInstalledView({ flowId: FLOW, user: saved, preview: { ok: true } })
  assert.equal(ask.kind, 'confirm')
  assert.match(ask.lines[0], /ada@example\.com/)
  assert.equal(zoomInstalledView({ flowId: FLOW, user: saved, preview: { ok: true }, confirmed: true }).kind, 'claiming')
  assert.equal(zoomInstalledView({ flowId: FLOW, user: saved, outcome: { ok: true } }).kind, 'done')
  assert.equal(zoomInstalledView({ flowId: FLOW, user: saved, outcome: { ok: false, message: 'x' } }).kind, 'refused')
  assert.equal(ZOOM_CHOOSE_PATH, '/integrations?connect=zoom')
  for (const line of [...Object.values(ZOOM_INSTALLED_WORDS).filter((v) => typeof v === 'string'), ...ZOOM_INSTALLED_WORDS.nextSteps]) {
    assert.ok(!/\bAI\b/.test(line), line)
  }
  // wired: the route, its slot (filled before the invited-agents switch), Integrations' ?connect=
  assert.match(read('web/app/imports/ui/SBRoutes.jsx'), /<Route path="\/integrations\/zoom\/installed" element=\{<EnterpriseSlot name="page\.zoomInstalled" \/>\} \/>/)
  const index = read('enterprise/client/index.jsx')
  assert.ok(index.indexOf("api.fill('page.zoomInstalled', ZoomInstalled)") > -1)
  assert.ok(index.indexOf("api.fill('page.zoomInstalled'") < index.indexOf('if (!context?.agentInvite) return'))
  assert.match(read('enterprise/client/IntegrationsPage.jsx'), /query\.get\('connect'\)/)
  assert.match(read('enterprise/client/InviteWalkthrough.jsx'), /start\?\.address/)
  // the server's wiring: installers.zoom, statelessInstall, and Zoom's natives, claims and drops
  const indexJs = read('enterprise/server/index.js')
  assert.match(indexJs, /zoom: \(\) => \{[\s\S]*?started\.zoomInstall\.install\(\)/)
  assert.match(indexJs, /statelessInstall: \(code\) => \{[\s\S]*?started\.zoomInstall\.stateless\(code\)/)
  const meteor = read('enterprise/server/meteor.js')
  for (const wire of ["stateless: ['zoom']", 'natives.zoom =', 'claims.zoom =', 'drops.zoom =']) assert.ok(meteor.includes(wire), wire)
})

test('"Add Slatebox to Zoom" goes to this server\'s own install address once Zoom is set up', async () => {
  const cfg = liveConfig({ live: { zoom: { rtms: true, panel: true } } })
  const statusWith = (ownInstallUrl, config = cfg) => createLiveStatus({
    config: () => config, cloud: false, person: async () => ({ user: { _id: 'ada', emails: [] }, org: null }), io: null, ownInstallUrl,
  }).status({ kind: 'person', userId: 'ada' }).catch(() => null)
  const own = `${ORIGIN}${INSTALL_PATHS.zoom}`
  const first = await statusWith(async () => own)
  assert.equal(first.zoom.installUrl, own)
  assert.equal((await statusWith(async () => null)).zoom.installUrl, null, 'Zoom not set up: no button')
  // the administrator's Marketplace page wins
  const named = liveConfig({ live: { zoom: { rtms: true, panel: true, installUrl: 'https://marketplace.zoom.us/apps/abc' } } })
  assert.equal((await statusWith(async () => own, named)).zoom.installUrl, 'https://marketplace.zoom.us/apps/abc')
  // the dialog shows it: this server's own install address, or a zoom.us page, never anything else
  assert.equal(inviteState({ zoom: { invite: 'ready', installUrl: own } }).installUrl, own)
  assert.equal(inviteState({ zoom: { invite: 'ready', installUrl: 'https://evil.example/connectors/oauth/install/zoom?x=1' } }).installUrl, null)
  assert.equal(inviteState({ zoom: { invite: 'ready', installUrl: 'https://evil.example/zoom.us' } }).installUrl, null)
})

test('the pilot list an administrator stores turns Zoom\'s in-meeting pieces on for those accounts only (a reviewer\'s test account)', () => {
  // the settings file keeps rtms and panel off for everyone; Admin stores the pilot list (no deploy)
  const cfg = liveConfig({ live: { zoom: { rtms: false, panel: false } } }, { zoom: { pilot: ['Reviewer@Example.com', 'AbCdEf123456'] } })
  assert.deepEqual([...cfg.zoomPilot.list], ['reviewer@example.com', 'AbCdEf123456'])
  const reviewer = zoomFor(cfg, { userId: 'someone', emails: ['reviewer@example.com'] })
  assert.deepEqual([reviewer.rtms, reviewer.panel, reviewer.pilot], [true, true, true])
  const byId = zoomFor(cfg, { userId: 'AbCdEf123456', emails: [] })
  assert.deepEqual([byId.rtms, byId.panel], [true, true])
  const everyoneElse = zoomFor(cfg, { userId: 'other', emails: ['other@example.com'] })
  assert.deepEqual([everyoneElse.rtms, everyoneElse.panel], [false, false])
  // an administrator who turned rtms off here turns the pilot off too
  const off = liveConfig({ live: { zoom: { rtms: false, panel: false } } }, { zoom: { pilot: ['reviewer@example.com'], rtms: false } })
  assert.equal(zoomFor(off, { emails: ['reviewer@example.com'] }).rtms, false)
})
