// Import from Miro (enterprise/server/miro): a 1-click Connect through the Miro app Slatebox registers
// once (Admin › Integration apps), boards:read only, a board read page by page as the person and
// drawn by the app's own import (slate-diagram-import.mjs drawImport, the MIT Miro reader). Against a faked Miro.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createMiroService, miroAuthorizeUrl, miroBoardUrl, miroOnlyFetch, resolveMiroLimits, MIRO_ADDRESS, MIRO_RATE_LIMITS, MIRO_RETENTION, MIRO_SCOPES } from '../enterprise/server/miro/miro.mjs'
import { createWindowQuota } from '../web/app/server/actions/rate-limit.mjs'
import { miroActions } from '../enterprise/server/miro/actions.mjs'
import { NATIVE_APPS } from '../enterprise/server/native-apps.mjs'
import { APP_PROVIDERS, EDITABLE_PROVIDERS, VENDOR_CONSOLES } from '../enterprise/server/integration-apps.mjs'
import { clientIdProblem } from '../web/app/imports/api/common/integration-client-ids.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'

const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')
const fixtureBoard = JSON.parse(readFileSync(new URL('./fixtures/diagram-import/miro-board.json', import.meta.url), 'utf8'))
const board = fixtureBoard
const json = (status, body) => ({ status, ok: status < 300, text: async () => JSON.stringify(body), json: async () => body })
const ana = { kind: 'person', userId: 'ana', scopes: ['slates:read', 'slates:write'] }

function rig({ token = { access_token: 'miro_at', token_type: 'bearer', expires_in: 3599, scope: 'boards:read', refresh_token: 'miro_rt' }, app = { clientId: '3458764500000000000', clientSecret: 'secret' }, pages = 2, status401 = 0, logs = [], board = fixtureBoard, fetchImage = null, quota = null, limits = undefined, now = () => Date.UTC(2026, 10, 29), tokenError = null } = {}) {
  const calls = []
  const saved = []
  const accounts = new Map()
  let unauthorized = status401
  const forced = []
  const fetch = async (url, init = {}) => {
    calls.push({ url, init })
    const u = new URL(url)
    if (u.pathname === '/v1/oauth/token') return json(200, token)
    if (u.pathname === '/v2/oauth/revoke') return json(204, {})
    if (u.pathname === '/v1/oauth-token') return json(200, { team: { id: '3074457', name: 'Acme' }, user: { id: '30744', name: 'Ana' } })
    if (unauthorized > 0 && u.pathname.startsWith('/v2/boards')) {
      unauthorized -= 1
      return json(401, { message: 'expired' })
    }
    if (u.pathname === '/v2/boards') return json(200, { data: [{ id: 'uXjVOab12cd=', name: 'Customer journey', modifiedAt: '2026-11-28T10:00:00Z' }, { id: 'bad id!', name: 'x' }] })
    if (u.pathname === '/v2/boards/uXjVOab12cd%3D' || u.pathname === '/v2/boards/uXjVOab12cd=') return json(200, board.board)
    if (/\/v2\/boards\/[^/]+\/items$/.test(u.pathname)) {
      // The items in pages: the first half, then the rest (a cursor between them).
      const half = Math.ceil(board.items.length / pages)
      const at = Number(u.searchParams.get('cursor') || 0)
      const next = at + half < board.items.length ? String(at + half) : undefined
      return json(200, { data: board.items.slice(at, at + half), ...(next && { cursor: next }) })
    }
    if (/\/v2\/boards\/[^/]+\/connectors$/.test(u.pathname)) return json(200, { data: board.connectors })
    if (/\/v2\/boards\/[^/]+\/resources\/images\/[^/]+$/.test(u.pathname)) return json(200, { type: 'url', url: `https://miro-media.example/${u.pathname.split('/').pop()}.png?format=${u.searchParams.get('format')}&redirect=${u.searchParams.get('redirect')}` })
    if (u.pathname.startsWith('/v2/boards/')) return json(404, {})
    return json(404, {})
  }
  const vault = {
    available: () => true,
    save: async (doc) => saved.push(doc),
    remove: async () => ({ removed: true, revoked: true }),
    tokenFor: async (userId, address, { force = false } = {}) => {
      if (tokenError) throw Object.assign(new Error('renewal'), { code: tokenError })
      if (force) forced.push(address)
      return saved.some((d) => d.userId === userId && d.address === address) ? 'miro_at' : null
    },
  }
  const signIn = { startNative: async (args) => ({ flowId: 'f1', authHost: new URL(args.authorize('state1', 'https://app.example/connectors/oauth/callback')).host, args }) }
  const accountStore = { get: async (id) => accounts.get(id) || null, put: async (doc) => accounts.set(doc._id, doc), remove: async (id) => accounts.delete(id), all: async () => [...accounts.values()] }
  const audits = []
  const service = createMiroService({ vault, signIn, fetch, fetchImage, quota, limits, apps: async () => (app ? { miro: app } : {}), accounts: accountStore, audit: (e) => audits.push(e), now, log: { warn: (line) => logs.push(line) } })
  return { service, calls, saved, accounts, forced, audits, logs }
}
const connected = async (r) => {
  await r.service.finishInstall({ userId: 'ana', redirectUri: 'https://app.example/connectors/oauth/callback', scopes: [...MIRO_SCOPES] }, 'code1')
  return r
}

test('Miro is a native app an admin adds once in Integration apps (client id and secret, no signing secret); its client id is a long number', () => {
  assert.equal(NATIVE_APPS.miro.name, 'Miro')
  assert.equal(NATIVE_APPS.miro.signingSecret, false)
  assert.ok(APP_PROVIDERS.includes('miro') && EDITABLE_PROVIDERS.includes('miro'))
  assert.match(VENDOR_CONSOLES.miro.url, /^https:\/\/miro\.com\//)
  assert.equal(clientIdProblem('miro', '3458764500000000000'), null)
  assert.match(clientIdProblem('miro', 'abc'), /long number/)
})

test('nothing shows until the app is added: status says not configured, and Connect says an admin adds it', async () => {
  const { service } = rig({ app: null })
  const status = await service.status(ana)
  assert.equal(status.configured, false)
  assert.equal(status.connected, false)
  await assert.rejects(service.connect(ana), { code: 'not_configured', message: /Admin › AI control › Integration apps/ })
  await assert.rejects(service.status({ kind: 'guest', userId: 'g' }), { code: 'sign_in' })
})

test('Connect opens Miro\'s own page asking for boards:read only; the callback seals the grant and names the team', async () => {
  const r = rig()
  const started = await r.service.connect(ana)
  assert.equal(started.authHost, 'miro.com')
  assert.equal(started.args.kind, 'miro')
  const url = new URL(miroAuthorizeUrl({ clientId: 'cid', state: 's', redirectUri: 'https://app.example/connectors/oauth/callback' }))
  assert.equal(url.searchParams.get('scope'), 'boards:read')
  assert.equal(url.searchParams.get('response_type'), 'code')
  await connected(r)
  const token = r.calls.find((c) => c.url.endsWith('/v1/oauth/token'))
  const body = new URLSearchParams(token.init.body)
  assert.equal(body.get('grant_type'), 'authorization_code')
  assert.equal(body.get('client_secret'), 'secret')
  assert.equal(r.saved[0].address, MIRO_ADDRESS)
  assert.equal(r.saved[0].registration.provider, 'miro')
  assert.equal(r.saved[0].server.tokenEndpoint, 'https://api.miro.com/v1/oauth/token', 'refreshed at Miro\'s token endpoint')
  const status = await r.service.status(ana)
  assert.equal(status.connected, true)
  assert.equal(status.team, 'Acme')
  assert.ok(!JSON.stringify(status).includes('miro_at'), 'never a token')
})

test('a grant wider than boards:read is handed back and refused', async () => {
  const r = rig({ token: { access_token: 'at', token_type: 'bearer', expires_in: 3599, scope: 'boards:read boards:write', refresh_token: 'rt' } })
  await assert.rejects(r.service.finishInstall({ userId: 'ana', redirectUri: 'x' }, 'c'), { code: 'scope_wrong' })
  assert.ok(r.calls.some((c) => c.url.endsWith('/v2/oauth/revoke')))
  assert.equal(r.saved.length, 0)
})

test('only Miro\'s own hosts are reached', async () => {
  const guarded = miroOnlyFetch(async () => json(200, {}))
  await assert.rejects(async () => guarded('https://evil.example/v2/boards'), { code: 'blocked' })
  await assert.rejects(async () => guarded('http://api.miro.com/v2/boards'), { code: 'blocked' })
  assert.equal((await guarded('https://api.miro.com/v2/boards')).status, 200)
})

test('boards to pick from, and a board read page by page; an expired token is renewed once', async () => {
  const r = await connected(rig({ status401: 1 }))
  const { boards } = await r.service.boards(ana)
  assert.deepEqual(boards.map((b) => b.name), ['Customer journey'], 'ids that are not Miro board ids are dropped')
  assert.deepEqual(r.forced, [MIRO_ADDRESS], 'a 401 renews the token once')
  const read = await r.service.readBoard(ana, 'uXjVOab12cd=')
  assert.equal(read.items.length, board.items.length, 'every page of items')
  assert.equal(read.connectors.length, 3)
  assert.equal(read.board.name, 'Customer journey')
  await assert.rejects(r.service.readBoard(ana, 'bad id!'), { code: 'invalid_request' })
  await assert.rejects(rig().service.readBoard(ana, 'uXjVOab12cd='), { code: 'not_connected' })
})

test('miro.importBoard draws the board as a new private slate through the app\'s own import', async () => {
  const r = await connected(rig())
  const made = []
  const registry = createAppRegistry({
    extraActions: miroActions(() => r.service),
    deps: {
      loadUser: async (id) => ({ _id: id, orgId: 'org' }),
      applySlateOperationPlanToJSON: applyPlanToJSON,
      generateShareId: async () => 'fromMiro',
      newId: () => 'slateid',
      appOrigin: () => 'https://app.example',
      saveCore: { create: async ({ row }) => { made.push(row); return { revision: 1 } } },
    },
  })
  const out = await registry.run(ana, 'miro.importBoard', { board: 'https://miro.com/app/board/uXjVOab12cd=/' })
  assert.equal(out.status, 201)
  assert.equal(out.body.format, 'miro')
  assert.match(out.body.message, /^Imported a Miro diagram: 5 notes, 2 lines, 1 frame\.$/)
  assert.equal(made[0].options.name, 'Customer journey')
  assert.equal(made[0].importedFrom.format, 'Miro')
  // A companion, not a move: the new slate links back to its board on Miro ("Open original").
  assert.equal(made[0].importedFrom.sourceUrl, 'https://miro.com/app/board/uXjVOab12cd=/')
  const texts = made[0].nodes.map((n) => n.options.text)
  assert.ok(texts.includes('Sees an ad') && texts.includes('Discover'))
  await assert.rejects(registry.run(ana, 'miro.importBoard', { board: 'https://evil.example/board' }), { status: 400 })
  // A person who never connected is told to connect.
  await assert.rejects(registry.run({ ...ana, userId: 'bo' }, 'miro.importBoard', { board: 'uXjVOab12cd=' }), { status: 401 })
})

test('a board\'s images come in as photo notes: asked of Miro\'s API as the person, the picture fetched without the token through the safe fetcher', async () => {
  const { cleanPhoto } = await import('../web/app/server/common/photo-clean.mjs')
  const { uploadKey } = await import('../web/app/server/common/upload-keys.mjs')
  const team = readFileSync(new URL('./fixtures/diagram-import/pictures/team.png', import.meta.url))
  const image = (id, url, x) => ({ id, type: 'image', data: { imageUrl: url, title: 'Team photo' }, position: { x, y: 300, origin: 'center' }, geometry: { width: 96, height: 64 } })
  const items = [
    ...fixtureBoard.items.filter((item) => item.type !== 'image'),
    image('img1', 'https://api.miro.com/v2/boards/uXjVOab12cd=/resources/images/3458764511?format=preview&redirect=false', 900),
    image('img2', 'https://api.miro.com/v2/boards/uXjVOab12cd=/resources/../../oauth-token', 1100),
  ]
  const images = []
  const r = await connected(rig({ board: { ...fixtureBoard, items }, fetchImage: async (url, options) => {
    images.push({ url, options })
    return { bytes: team, contentType: 'image/png' }
  } }))
  const made = []
  const stored = new Map()
  let n = 0
  const registry = createAppRegistry({
    extraActions: miroActions(() => r.service),
    deps: {
      loadUser: async (id) => ({ _id: id, orgId: 'org' }),
      applySlateOperationPlanToJSON: applyPlanToJSON,
      generateShareId: async () => 'fromMiro',
      newId: () => 'slateid',
      appOrigin: () => 'https://app.example',
      saveCore: { create: async ({ row }) => { made.push(row); return { revision: 1 } } },
      photos: {
        clean: (bytes, options) => cleanPhoto(bytes, options),
        store: async ({ bytes, ext }) => { const key = uploadKey('A1111111111111111', `R${String(++n).padStart(16, '0')}`, ext); stored.set(key, bytes); return { key, url: `https://files.example/${key}` } },
        remove: async (key) => stored.delete(key),
      },
      // Never used for a Miro image: those go through the Miro connection.
      fetchPicture: async () => { throw new Error('a Miro image is never fetched as a plain link') },
    },
  })
  const out = await registry.run(ana, 'miro.importBoard', { board: 'uXjVOab12cd=' })
  assert.equal(out.body.photos, 1)
  assert.match(out.body.message, /, 1 picture\.$/)
  const photo = made[0].nodes.find((node) => node.options.photo)
  assert.equal(photo.options.photo.alt, 'Team photo')
  assert.deepEqual([Math.round(photo.options.width), Math.round(photo.options.height)], [96, 64])
  // Miro's API, as the person, for where the original is kept; then that address, with no token.
  const asked = r.calls.filter((c) => /resources\/images/.test(c.url))
  assert.equal(asked.length, 1)
  assert.match(asked[0].url, /^https:\/\/api\.miro\.com\/v2\/boards\/uXjVOab12cd=\/resources\/images\/3458764511\?format=original&redirect=false$/)
  assert.match(asked[0].init.headers.authorization, /^Bearer /)
  assert.deepEqual(images.map((i) => i.url), ['https://miro-media.example/3458764511.png?format=original&redirect=false'])
  // An image address that is not a Miro image resource is a plain link, through the app's safe fetcher, which refused it.
  assert.ok(out.body.warnings.some((w) => /1 linked picture is left out/.test(w)), out.body.warnings.join(' | '))
  await assert.rejects(r.service.pictureOf(ana, 'https://evil.example/v2/boards/uXjVOab12cd=/resources/images/1'), { code: 'blocked' })
})

// ---------- Miro's Developer Terms: one board at a time, a link back, data gone after an uninstall ----------

// The apiRateWindows collection as the quota uses it (findOneAndUpdate with $inc, updateOne to give back).
function windowsCollection() {
  const rows = new Map()
  return {
    rows,
    async findOneAndUpdate({ _id }, update) {
      const doc = rows.get(_id) || { _id, count: 0, ...update.$setOnInsert }
      doc.count += update.$inc.count
      rows.set(_id, doc)
      return { ...doc }
    },
    async updateOne({ _id }, update) {
      const doc = rows.get(_id)
      if (doc) doc.count += update.$inc.count
    },
  }
}

test('the window quota counts per key over an hour and a day, gives back what it refused, and starts again with the next window', async () => {
  let at = Date.UTC(2026, 10, 30, 10, 0, 0)
  const quota = createWindowQuota({ collection: windowsCollection(), now: () => at })
  const windows = [{ count: 2, seconds: 3600 }, { count: 3, seconds: 86400 }]
  assert.equal((await quota.take('k', windows)).allowed, true)
  assert.equal((await quota.take('k', windows)).allowed, true)
  const third = await quota.take('k', windows)
  assert.deepEqual({ ...third }, { allowed: false, limit: 2, seconds: 3600, retryAfter: 3600 })
  assert.equal((await quota.take('other', windows)).allowed, true, 'another key has its own allowance')
  // Trying again while refused does not use up the day.
  for (let i = 0; i < 5; i += 1) assert.equal((await quota.take('k', windows)).allowed, false)
  at += 3600000
  assert.equal((await quota.take('k', windows)).allowed, true, 'the next hour: the day still has one left')
  const day = await quota.take('k', windows)
  assert.equal(day.allowed, false)
  assert.equal(day.seconds, 86400)
  assert.equal((await quota.take('k', [{ count: 0, seconds: 3600 }, { count: 'x', seconds: 60 }])).allowed, true, 'no positive count is no limit')
})

test('Miro\'s allowance is config-driven: only known keys, only positive integers', () => {
  assert.deepEqual({ ...MIRO_RATE_LIMITS }, { importsPerHour: 5, importsPerDay: 20, listsPerHour: 20, listsPerDay: 60 })
  assert.deepEqual({ ...resolveMiroLimits({ importsPerHour: 2, importsPerDay: -1, listsPerDay: 1.5, bulk: 1000 }) }, { importsPerHour: 2, importsPerDay: 20, listsPerHour: 20, listsPerDay: 60 })
  assert.deepEqual({ ...resolveMiroLimits(null) }, { ...MIRO_RATE_LIMITS })
})

test('no bulk: 5 boards an hour per person, and the page, agents and personal tokens share the one allowance; preview counts', async () => {
  const r = await connected(rig({ quota: createWindowQuota({ collection: windowsCollection(), now: () => Date.UTC(2026, 10, 29, 10) }) }))
  const registry = createAppRegistry({
    extraActions: miroActions(() => r.service),
    deps: {
      loadUser: async (id) => ({ _id: id, orgId: 'org' }),
      applySlateOperationPlanToJSON: applyPlanToJSON,
      generateShareId: async () => 'fromMiro',
      newId: () => 'slateid',
      appOrigin: () => 'https://app.example',
      saveCore: { create: async () => ({ revision: 1 }) },
    },
  })
  const agent = { kind: 'agent', userId: 'ana', tokenId: 'tok1', scopes: ['slates:read', 'slates:write'] }
  for (const caller of [ana, agent, ana, agent]) assert.equal((await registry.run(caller, 'miro.importBoard', { board: 'uXjVOab12cd=' })).status, 201)
  assert.equal((await registry.run(agent, 'miro.importBoard', { board: 'uXjVOab12cd=', mode: 'preview' })).status, 200)
  const refused = await registry.run(ana, 'miro.importBoard', { board: 'uXjVOab12cd=' }).catch((error) => error)
  assert.equal(refused.status, 429)
  assert.equal(refused.code, 'miro_limit')
  assert.match(refused.message, /up to 5 Miro boards an hour, one at a time\. Try again in 1 hour\./)
  assert.equal(refused.retryAfter, 3600)
  const before = r.calls.length
  await assert.rejects(registry.run(agent, 'miro.importBoard', { board: 'uXjVOab12cd=' }), { status: 429, code: 'miro_limit' })
  assert.equal(r.calls.length, before, 'a refused import never reaches Miro')
  assert.ok(r.audits.some((a) => a.action === 'miro.limited' && a.kind === 'import'))
})

test('no bulk: 20 boards a day, and the board list has its own allowance (20 an hour)', async () => {
  let at = Date.UTC(2026, 10, 29, 0, 5)
  const r = await connected(rig({ quota: createWindowQuota({ collection: windowsCollection(), now: () => at }) }))
  for (let hour = 0; hour < 4; hour += 1) {
    for (let i = 0; i < 5; i += 1) await r.service.readBoard(ana, 'uXjVOab12cd=')
    await assert.rejects(r.service.readBoard(ana, 'uXjVOab12cd='), { code: 'miro_limit', message: /an hour/ })
    at += 3600000
  }
  await assert.rejects(r.service.readBoard(ana, 'uXjVOab12cd='), { status: 429, code: 'miro_limit', message: /up to 20 Miro boards a day/ })
  for (let i = 0; i < 20; i += 1) await r.service.boards(ana)
  await assert.rejects(r.service.boards(ana), { status: 429, code: 'miro_limit', message: /lists your Miro boards up to 20 times an hour.*paste a board link/ })
  // A smaller allowance from settings holds the same way.
  const small = await connected(rig({ quota: createWindowQuota({ collection: windowsCollection(), now: () => at }), limits: resolveMiroLimits({ importsPerHour: 1 }) }))
  await small.service.readBoard(ana, 'uXjVOab12cd=')
  await assert.rejects(small.service.readBoard(ana, 'uXjVOab12cd='), { code: 'miro_limit', message: /up to 1 Miro board an hour/ })
})

test('the link back is the board on Miro; listing or importing marks the sign-in as used', async () => {
  assert.equal(miroBoardUrl('uXjVOab12cd='), 'https://miro.com/app/board/uXjVOab12cd=/')
  let at = Date.UTC(2026, 10, 29)
  const r = await connected(rig({ now: () => at }))
  assert.equal(r.accounts.get('ana').lastUsedAt, undefined)
  at += 3 * 86400000
  const { boards } = await r.service.boards(ana)
  assert.equal(boards[0].url, 'https://miro.com/app/board/uXjVOab12cd=/')
  assert.equal(r.accounts.get('ana').lastUsedAt.getTime(), at)
  at += 86400000
  const read = await r.service.readBoard(ana, 'uXjVOab12cd=')
  assert.equal(read.url, 'https://miro.com/app/board/uXjVOab12cd=/')
  assert.equal(r.accounts.get('ana').lastUsedAt.getTime(), at)
})

test('a renewal that failed for a moment is not an ended grant: try again, and the account stays connected', async () => {
  const r = await connected(rig({ tokenError: 'refresh_failed' }))
  await assert.rejects(r.service.boards(ana), { status: 503, code: 'miro_busy' })
  assert.equal(r.accounts.get('ana').status, 'active')
  const ended = await connected(rig({ tokenError: 'needs_sign_in' }))
  await assert.rejects(ended.service.boards(ana), { status: 401, code: 'needs_sign_in' })
  assert.equal(ended.accounts.get('ana').status, 'needs_sign_in')
})

// The sweep against a vault and a Miro that say what each person's grant is now.
function sweepRig({ people, available = true, now = Date.UTC(2026, 11, 20) }) {
  const accounts = new Map()
  const sealed = new Map()
  const removed = []
  const audits = []
  const probes = []
  for (const p of people) {
    if (p.account !== false) accounts.set(p.id, { _id: p.id, ownerId: p.id, teamId: 't', teamName: 'Acme', status: p.status || 'active', connectedAt: new Date(p.connectedAt ?? now - 2 * 86400000), ...(p.lastUsedAt && { lastUsedAt: new Date(p.lastUsedAt) }) })
    if (p.vault !== null) sealed.set(p.id, { status: p.vault || 'ok', grant: p.grant || 'ok', createdAt: new Date(p.createdAt ?? now - 2 * 86400000) })
  }
  const vault = {
    available: () => available,
    describe: async (userId) => (sealed.has(userId) ? { kind: 'oauth', status: sealed.get(userId).status } : null),
    tokenFor: async (userId, address, { force = false } = {}) => {
      const doc = sealed.get(userId)
      if (!doc) return null
      // Miro refused the refresh token (the app was removed in Miro): the vault marks it, as credentials.mjs does.
      if (doc.grant === 'refresh_refused') {
        doc.status = 'needs_sign_in'
        throw Object.assign(new Error('Sign in again'), { code: 'needs_sign_in' })
      }
      if (doc.grant === 'unreachable') throw Object.assign(new Error('Try again'), { code: 'refresh_failed' })
      return force ? `fresh_${userId}` : `at_${userId}`
    },
    remove: async (userId, address, { revoke = true } = {}) => {
      removed.push({ userId, address, revoke })
      sealed.delete(userId)
      return { removed: true, revoked: revoke }
    },
  }
  const fetch = async (url, init) => {
    const user = init.headers.authorization.replace(/^Bearer (fresh_|at_)/, '')
    probes.push({ url, user })
    const grant = sealed.get(user)?.grant
    if (grant === 'revoked') return json(401, { message: 'revoked' })
    if (grant === 'network') throw new Error('socket hang up')
    return json(200, { team: { id: 't', name: 'Acme' }, user: { id: user } })
  }
  const service = createMiroService({
    vault,
    fetch,
    signIn: {},
    apps: async () => ({}),
    accounts: { get: async (id) => accounts.get(id) || null, put: async (doc) => accounts.set(doc._id, doc), remove: async (id) => accounts.delete(id), all: async () => [...accounts.values()] },
    audit: (e) => audits.push(e),
    now: () => now,
  })
  const credentialRows = async () => [...sealed.entries()].map(([ownerId, doc]) => ({ ownerId, createdAt: doc.createdAt }))
  return { service, accounts, sealed, removed, audits, probes, credentialRows, now }
}

test('the daily sweep forgets a grant that stopped working (the app removed in Miro, a refresh refused, a token revoked) and keeps the rest', async () => {
  const r = sweepRig({
    people: [
      { id: 'working' },
      { id: 'uninstalled', grant: 'refresh_refused' },
      { id: 'revoked', grant: 'revoked' },
      { id: 'marked', status: 'needs_sign_in', vault: 'needs_sign_in' },
      { id: 'flaky', grant: 'unreachable' },
      { id: 'offline', grant: 'network' },
      { id: 'tokenless', vault: null },
    ],
  })
  const out = await r.service.sweep({ credentialRows: r.credentialRows })
  assert.deepEqual(out, { forgotten: 4, unused: 0, ended: 4, orphans: 0 })
  assert.deepEqual([...r.accounts.keys()].sort(), ['flaky', 'offline', 'working'], 'a failure that may pass keeps the grant: never on doubt')
  // An ended grant is forgotten here without asking Miro again: Miro already ended it.
  for (const id of ['uninstalled', 'revoked', 'marked', 'tokenless']) {
    assert.ok(!r.accounts.has(id), id)
    if (id !== 'tokenless') assert.deepEqual(r.removed.find((x) => x.userId === id), { userId: id, address: MIRO_ADDRESS, revoke: false })
  }
  assert.ok(!r.sealed.has('uninstalled') && !r.sealed.has('revoked'), 'tokens gone')
  // A token Miro refuses is renewed once before it counts as revoked.
  assert.deepEqual(r.probes.filter((p) => p.user === 'revoked').length, 2)
  assert.ok(r.probes.every((p) => p.url === 'https://api.miro.com/v1/oauth-token'))
  assert.equal(r.audits.filter((a) => a.action === 'miro.forgotten' && a.reason === 'ended').length, 4)
  assert.equal(MIRO_RETENTION.sweepHours, 24, 'daily: well inside the 14 business days Miro\'s terms allow')
})

test('the daily sweep forgets a Miro sign-in unused for 14 days, ending its grant at Miro first; use resets the clock', async () => {
  const now = Date.UTC(2026, 11, 20)
  const day = 86400000
  const r = sweepRig({
    now,
    people: [
      { id: 'idle', connectedAt: now - 15 * day },
      { id: 'idleUsedLongAgo', connectedAt: now - 40 * day, lastUsedAt: now - 14 * day - 60000 },
      { id: 'usedLately', connectedAt: now - 40 * day, lastUsedAt: now - 13 * day },
      { id: 'newish', connectedAt: now - 13 * day },
    ],
  })
  const out = await r.service.sweep({ credentialRows: r.credentialRows })
  assert.deepEqual(out, { forgotten: 2, unused: 2, ended: 0, orphans: 0 })
  assert.deepEqual([...r.accounts.keys()].sort(), ['newish', 'usedLately'])
  assert.deepEqual(r.removed.map((x) => [x.userId, x.revoke]).sort(), [['idle', true], ['idleUsedLongAgo', true]], 'an unused grant is ended at Miro')
  assert.ok(!r.sealed.has('idle') && !r.sealed.has('idleUsedLongAgo'))
  assert.equal(MIRO_RETENTION.unusedDays, 14)
})

test('the sweep also forgets sealed Miro tokens with no account (a connect that never finished), and does nothing without the vault key', async () => {
  const now = Date.UTC(2026, 11, 20)
  const r = sweepRig({ now, people: [{ id: 'halfway', account: false, createdAt: now - 2 * 3600000 }, { id: 'justNow', account: false, createdAt: now - 60000 }, { id: 'working' }] })
  const out = await r.service.sweep({ credentialRows: r.credentialRows })
  assert.deepEqual(out, { forgotten: 0, unused: 0, ended: 0, orphans: 1 })
  assert.ok(!r.sealed.has('halfway') && r.sealed.has('justNow') && r.sealed.has('working'))
  const off = sweepRig({ available: false, people: [{ id: 'idle', connectedAt: 0 }] })
  assert.deepEqual(await off.service.sweep({ credentialRows: off.credentialRows }), { forgotten: 0, unused: 0, ended: 0, orphans: 0 })
  assert.ok(off.accounts.has('idle'), 'nothing is forgotten on doubt')
})

test('the server runs the sweep daily, keeps a connected person\'s Miro sign-in from the hourly connector sweep, and reads the allowance from settings', () => {
  const src = readFileSync(new URL('../enterprise/server/meteor.js', import.meta.url), 'utf8')
  // The hourly connector sweep keeps a Miro sign-in while its account row is (credential-accounts.mjs;
  // behaviour in scripts/connector-sweep.test.mjs).
  // Restated 2026-12-03 (Google Classroom): its classroomLinks rows keep its sign-in from the sweep too.
  // Restated 2026-12-21 (Google Cloud and Azure): their cloudAccounts rows keep their sign-ins too.
  assert.match(src, /createAccountRecords\(\{ linear: linearAccountsStore, miro: miroAccountsStore, canva: canvaAccountsStore, microsoft: microsoftAccountsStore, vanta: vantaAccountsStore, evidence: evidenceAccountsStore, classroom: classroomAccountsStore, clouds: cloudAccountsStore \}\)/)
  // daily, on one server (singleton: every server's timer, one run per period)
  assert.match(src, /singleton\('miro\.sweep', MIRO_RETENTION\.sweepHours \* 3600000, sweepMiro, \{ firstAfterMs: 5 \* 60000 \}\)/)
  assert.match(src, /limits: resolveMiroLimits\(Meteor\.settings\.connectors\?\.miroLimits\)/)
  assert.match(src, /quota,\n/)
  // The sweep is not behind the enterprise license check: deleting data is a promise.
  const sweepLine = src.split('\n').find((line) => line.includes('const sweepMiro'))
  assert.ok(sweepLine && !/isUnlocked/.test(sweepLine))
})

test('no copy near Import from Miro talks of switching or moving off Miro', () => {
  const files = ['../enterprise/client/MiroImport.jsx', '../enterprise/server/miro/actions.mjs', '../enterprise/server/miro/miro.mjs', '../web/app/imports/ui/components/slate/ImportDiagramDialog.jsx', '../web/app/imports/ui/components/slate/ImportedFrom.jsx']
  for (const file of files) {
    const text = readFileSync(new URL(file, import.meta.url), 'utf8')
    assert.doesNotMatch(text, /\bswitch(ing)? (from|away)|move (off|away from)|moving off|migrat(e|ion) (from|off)|leave miro|replace miro/i, file)
  }
})

test('a Miro team that has not allowed the app: the callback\'s error becomes plain words naming where the admin allows it', async () => {
  const { createSignIn } = await import('../enterprise/server/signin.mjs')
  const { miroCallbackRefusal, MIRO_NOT_ALLOWED, MIRO_NOT_FINISHED } = await import('../enterprise/common/miro-words.mjs')
  assert.equal(MIRO_NOT_ALLOWED, 'Miro didn\'t let Slatebox connect. Your Miro team admin may need to allow the Slatebox app (in Miro: Team settings › Apps & integrations).')
  assert.match(MIRO_NOT_FINISHED, /Install & authorize was grayed out.*Team settings › Apps & integrations/)
  assert.equal(miroCallbackRefusal({ code: 'c' }), null)
  assert.deepEqual(miroCallbackRefusal({ error: 'access_denied', error_description: '<script>x</script>' }), { code: 'miro_not_allowed', message: MIRO_NOT_ALLOWED, miroError: 'access_denied' })
  assert.equal(miroCallbackRefusal({ error: 'not <a code>' }).miroError, 'unknown', 'only Miro\'s short code is kept, for the log')
  const rows = new Map()
  const flows = {
    insert: async (doc) => { rows.set(doc._id, structuredClone(doc)) },
    get: async (id) => (rows.has(id) ? structuredClone(rows.get(id)) : null),
    async claim(id, from, set) {
      const row = rows.get(id)
      if (!row || row.status !== from) return null
      Object.assign(row, set)
      return structuredClone(row)
    },
    async takeByState(stateHash) {
      const row = [...rows.values()].find((x) => x.stateHash === stateHash && x.status === 'opened')
      if (!row) return null
      Object.assign(row, { status: 'used', authorizeUrl: null })
      return structuredClone(row)
    },
    update: async (id, set) => { if (rows.has(id)) Object.assign(rows.get(id), set) },
  }
  const natives = {}
  const refusals = { miro: miroCallbackRefusal }
  const signIn = createSignIn({ flows, clients: { get: async () => null, put: async () => {} }, vault: { available: () => true }, master: null, fetch: async () => { throw new Error('no fetch') }, origin: () => 'https://app.example', natives, refusals, now: () => Date.UTC(2026, 10, 29) })
  const real = createMiroService({ vault: { available: () => true, save: async () => {} }, signIn, fetch: async () => { throw new Error('no fetch') }, apps: async () => ({ miro: { clientId: 'cid', clientSecret: 'secret' } }), accounts: { get: async () => null, put: async () => {}, remove: async () => {}, all: async () => [] } })
  natives.miro = (flow, code) => real.finishInstall(flow, code)
  for (const error of ['access_denied', 'unauthorized_client', 'invalid_request']) {
    const started = await real.connect(ana)
    const { authorizeUrl, binding } = await signIn.begin({ flowId: started.flowId, userId: 'ana' })
    const done = await signIn.finish({ query: { state: new URL(authorizeUrl).searchParams.get('state'), error, error_description: 'App installation is restricted by your team admin' }, bindingFor: () => binding })
    assert.equal(done.ok, false)
    assert.equal(done.code, 'miro_not_allowed', error)
    assert.equal(done.message, MIRO_NOT_ALLOWED)
    // The dialog asks the flow's status: the same words reach it.
    assert.equal(rows.get(started.flowId).message, MIRO_NOT_ALLOWED)
  }
  // Another vendor without its own words keeps the generic answer.
  const plain = createSignIn({ flows, clients: { get: async () => null, put: async () => {} }, vault: { available: () => true }, master: null, fetch: async () => { throw new Error('no fetch') }, origin: () => 'https://app.example', natives, now: () => Date.UTC(2026, 10, 29) })
  const started = await real.connect(ana)
  const { authorizeUrl, binding } = await plain.begin({ flowId: started.flowId, userId: 'ana' })
  const done = await plain.finish({ query: { state: new URL(authorizeUrl).searchParams.get('state'), error: 'access_denied' }, bindingFor: () => binding })
  assert.equal(done.code, 'cancelled')
})

test('the dialog says where a team admin allows the app when Miro\'s window is closed or left (Install & authorize greyed out)', () => {
  const src = readFileSync(new URL('../enterprise/client/MiroImport.jsx', import.meta.url), 'utf8')
  assert.match(src, /outcome\.code === 'cancelled' \|\| outcome\.code === 'timeout' \|\| !outcome\.message \? MIRO_NOT_FINISHED : outcome\.message/)
  const server = readFileSync(new URL('../enterprise/server/meteor.js', import.meta.url), 'utf8')
  assert.match(server, /refusals\.miro = \(query\) =>/)
  assert.match(server, /\n    refusals,\n  \}\)/)
})
