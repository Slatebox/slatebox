// Import from Miro (enterprise/server/miro): a 1-click Connect through the Miro app Slatebox registers
// once (Admin › Integration apps), boards:read only, a board read page by page as the person and
// drawn by the app's own import (slate-diagram-import.mjs drawImport, the MIT Miro reader). Against a faked Miro.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createMiroService, miroAuthorizeUrl, miroOnlyFetch, MIRO_ADDRESS, MIRO_SCOPES } from '../enterprise/server/miro/miro.mjs'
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

function rig({ token = { access_token: 'miro_at', token_type: 'bearer', expires_in: 3599, scope: 'boards:read', refresh_token: 'miro_rt' }, app = { clientId: '3458764500000000000', clientSecret: 'secret' }, pages = 2, status401 = 0, logs = [], board = fixtureBoard, fetchImage = null } = {}) {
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
      if (force) forced.push(address)
      return saved.some((d) => d.userId === userId && d.address === address) ? 'miro_at' : null
    },
  }
  const signIn = { startNative: async (args) => ({ flowId: 'f1', authHost: new URL(args.authorize('state1', 'https://app.example/connectors/oauth/callback')).host, args }) }
  const accountStore = { get: async (id) => accounts.get(id) || null, put: async (doc) => accounts.set(doc._id, doc), remove: async (id) => accounts.delete(id) }
  const audits = []
  const service = createMiroService({ vault, signIn, fetch, fetchImage, apps: async () => (app ? { miro: app } : {}), accounts: accountStore, audit: (e) => audits.push(e), now: () => Date.UTC(2026, 10, 29), log: { warn: (line) => logs.push(line) } })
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
