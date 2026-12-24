// Photos added to a slate through a link, without an account (2026-12-21): off by default, its limits for a person, a link
// and an address, Report, Stop, and removal that clears the stored file; the slate's side as actions (photoLinks.*).
import './enterprise-resolve.mjs'
import assert from 'node:assert/strict'
import { connect } from 'node:net'
import { test } from 'node:test'
import { createRequire } from 'node:module'
import express from 'express'
import { createPhotoLinks, PHOTO_LINK_LIMITS, PHOTO_LINKS_OFF, photoLinkLimits } from '../web/app/server/photos/links.mjs'
import { isPhotoLinkPath, photoLinksRouter } from '../web/app/server/photos/links-http.mjs'
import { cleanPhoto } from '../web/app/server/common/photo-clean.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { buildClientManifest } from '../web/app/server/actions/client-render.mjs'
import { buildOpenApi } from '../web/app/server/actions/openapi.mjs'
import { uploadKey } from '../web/app/server/common/upload-keys.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { memoryStores } from './photo-link-stores.mjs'

const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')
const FILES = 'https://files.slatebox.test'
const DAY = 24 * 60 * 60 * 1000
const jpeg = await sharp({ create: { width: 60, height: 40, channels: 3, background: '#36c' } }).withExif({ IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '51/1 30/1 0/1' } }).jpeg().toBuffer()
const VISITOR = (n) => `visitor-${String(n).padStart(12, '0')}`

function rig(limits = PHOTO_LINK_LIMITS) {
  let at = Date.parse('2026-12-21T12:00:00Z')
  let n = 0
  const { rows, stores } = memoryStores()
  const stored = new Map()
  const inUse = new Set()
  const turns = []
  const lost = new Set()
  const links = createPhotoLinks({
    ...stores,
    files: {
      clean: (bytes, options) => { turns.push(options.who); return cleanPhoto(bytes, options) },
      store: async ({ userId, bytes, ext }) => { const key = uploadKey(userId.padEnd(17, 'x'), `R${String(++n).padStart(16, '0')}`, ext); stored.set(key, bytes); return { key, url: `${FILES}/${key}` } },
      remove: async (key) => { stored.delete(key) },
      letGo: async (key) => { if (!inUse.has(key)) stored.delete(key) },
    },
    token: () => `token${String(++n).padStart(27, '0')}`,
    id: () => `photo${++n}`,
    keyed: async (text) => Buffer.from(text).toString('base64url'),
    mayEdit: async (userId, slateId) => { if (lost.has('fails')) throw new Error('no database'); return !lost.has(`${userId} ${slateId}`) },
    limits,
    now: () => at,
  })
  return { links, rows, stored, inUse, turns, lost, wait: (ms) => { at += ms } }
}
const add = (r, token, visitor = 1, more = {}) => r.links.add(token, { bytes: jpeg, visitor: VISITOR(visitor), address: '203.0.113.9', ...more })
const code = (work) => work.then(() => 'ok', (error) => error.code)

test('the numbers, and an operator\'s own within reason', () => {
  assert.deepEqual({ ...PHOTO_LINK_LIMITS }, { perPersonDay: 30, perLink: 300, perLinkHour: 100, perAddressDay: 120, days: 30, reportsToStop: 3 })
  assert.equal(photoLinkLimits({ design: { photoLinks: { perLink: 50, perPersonDay: -1, perLinkHour: 1e9 } } }).perLink, 50)
  assert.deepEqual([photoLinkLimits({ design: { photoLinks: { perPersonDay: -1 } } }).perPersonDay, photoLinkLimits({ design: { photoLinks: { perLinkHour: 1e9 } } }).perLinkHour], [30, 100])
})

test('a photo waits beside the slate, cleaned; the visitor may take it back, and then its file is gone', async () => {
  const r = rig()
  const link = await r.links.start({ slateId: 's1', userId: 'u1' })
  assert.equal((await r.links.start({ slateId: 's1', userId: 'u2' })).token, link.token, 'one open link a slate')
  const mine = await add(r, link.token, 1, { from: ' <b>Mia</b> ' })
  const { photos } = await r.links.forSlate('s1')
  assert.deepEqual([photos.length, photos[0].from, photos[0].width], [1, 'b Mia /b', 60])
  assert.equal((await sharp([...r.stored.values()][0]).metadata()).exif, undefined)
  assert.equal(await code(r.links.takeBack(link.token, { photoId: mine.id, key: 'guess' })), 'not_found', 'only who added it')
  await r.links.takeBack(link.token, { photoId: mine.id, key: mine.key })
  assert.deepEqual([r.stored.size, r.rows.photos.size], [0, 0])
})

test('limits: a person a day, a link in all, a link an hour, an address a day; a refused one costs nothing', async () => {
  const r = rig({ ...PHOTO_LINK_LIMITS, perPersonDay: 2, perLink: 5, perLinkHour: 4, perAddressDay: 100 })
  const { token } = await r.links.start({ slateId: 's1', userId: 'u1' })
  await add(r, token, 1)
  await add(r, token, 1)
  assert.equal(await code(add(r, token, 1)), 'rate_limited', 'a person')
  assert.equal(await code(add(r, token, 2, { bytes: Buffer.from('not a photo') })), 'unsupported_photo')
  await add(r, token, 2)
  await add(r, token, 2)
  assert.equal(await code(add(r, token, 3)), 'rate_limited', 'the hour')
  r.wait(2 * 60 * 60 * 1000)
  await add(r, token, 3)
  assert.equal(await code(add(r, token, 3)), 'link_full')
  assert.equal(r.stored.size, 5, 'nothing kept for a refused one')
  const crowd = rig({ ...PHOTO_LINK_LIMITS, perAddressDay: 1 })
  const other = (await crowd.links.start({ slateId: 's1', userId: 'u1' })).token
  await add(crowd, other, 1)
  assert.equal(await code(add(crowd, other, 2)), 'rate_limited', 'a new browser id is not a way round')
})

test('the photos of one link share one turn in the line for pictures, whoever sends them', async () => {
  const r = rig()
  const link = await r.links.start({ slateId: 's1', userId: 'u1' })
  for (const visitor of [1, 2, 3]) await add(r, link.token, visitor)
  assert.deepEqual(r.turns, Array(3).fill(`link:${link.token}`))
})

test('three people\'s reports stop a link, one person counts once; stopped, ended and made-up links answer alike', async () => {
  const r = rig()
  const { token } = await r.links.start({ slateId: 's1', userId: 'u1' })
  for (const visitor of [1, 1, 2]) await r.links.report(token, { visitor: VISITOR(visitor), address: `198.51.100.${visitor}`, reason: 'unkind' })
  assert.equal(await code(add(r, token)), 'ok')
  await r.links.report(token, { visitor: VISITOR(3), address: '198.51.100.3', reason: 'nonsense' })
  assert.deepEqual([await code(add(r, token)), await code(add(r, 'x'.repeat(32)))], ['link_closed', 'link_closed'])
  const { link, photos } = await r.links.forSlate('s1')
  assert.deepEqual([link.on, link.stoppedBy, link.reports, photos.length], [false, 'reports', 3, 1])
  const next = await r.links.start({ slateId: 's1', userId: 'u1' })
  assert.notEqual(next.token, token)
  r.wait(31 * DAY)
  assert.equal(await code(add(r, next.token)), 'link_closed')
  await r.links.sweep()
  assert.equal(r.stored.size, 0, 'a month after a link stopped, what nobody placed is gone')
})

test('a link stops for good once the person who made it can no longer edit the slate, and another editor makes a new one', async (t) => {
  const r = rig()
  const { token } = await r.links.start({ slateId: 's1', userId: 'ben' })
  const { token: elsewhere } = await r.links.start({ slateId: 's2', userId: 'ben' })
  const mine = await add(r, token)
  const base = await page(t, r)
  r.lost.add('ben s1')
  assert.equal((await fetch(`${base}/photos/${token}`)).status, 404)
  assert.deepEqual([await code(add(r, token)), await code(add(r, elsewhere))], ['link_closed', 'ok'], 'the slate he can still edit keeps its link')
  r.lost.clear()
  assert.equal(await code(add(r, token)), 'link_closed', 'a stopped link never opens again')
  const { link, photos } = await r.links.forSlate('s1')
  assert.deepEqual([link.on, link.stoppedBy, photos.length], [false, 'access', 1], 'what waits is the editors\' to choose from')
  await r.links.takeBack(token, { photoId: mine.id, key: mine.key })
  // nobody opened it in between: its editors are told the same, and a new link is never the old one
  const second = await r.links.start({ slateId: 's1', userId: 'ben' })
  r.lost.add('ben s1')
  assert.deepEqual([(await r.links.forSlate('s1')).link.on, (await r.links.start({ slateId: 's1', userId: 'ana' })).token === second.token], [false, false])
  // a right that could not be read lets nobody in, and stops nothing
  r.lost.clear()
  r.lost.add('fails')
  await assert.rejects(add(r, elsewhere), /no database/)
  r.lost.clear()
  assert.equal(await code(add(r, elsewhere)), 'ok')
})

test('one person never stops a link: new browser ids from one address count once, and so does one browser at many', async (t) => {
  const r = rig()
  const { token } = await r.links.start({ slateId: 's1', userId: 'u1' })
  const reports = async () => (await r.links.forSlate('s1')).link.reports
  for (let n = 1; n <= 9; n += 1) await r.links.report(token, { visitor: VISITOR(n), address: '203.0.113.9', reason: 'spam' })
  assert.equal(await reports(), 1)
  for (let n = 1; n <= 9; n += 1) await r.links.report(token, { visitor: VISITOR(1), address: `198.51.100.${n}`, reason: 'spam' })
  assert.equal(await reports(), 1)
  for (let n = 20; n <= 29; n += 1) await r.links.report(token, { visitor: VISITOR(n), reason: 'spam' })
  assert.equal(await reports(), 2, 'callers whose address the server cannot tell count once between them')
  // over the page's own call, which reads the address itself
  const base = await page(t, r)
  for (let n = 40; n <= 45; n += 1) assert.equal((await fetch(`${base}/photos/${token}/report`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ visitor: VISITOR(n), address: `192.0.2.${n}`, reason: 'spam' }) })).status, 200)
  assert.deepEqual([await reports(), await code(add(r, token))], [2, 'ok'])
  assert.doesNotMatch(JSON.stringify(r.rows.links.get(token).reports), /203\.0\.113/)
})

test('an editor\'s Remove deletes the file at once, unless a note shows it by now', async () => {
  const r = rig()
  const { token } = await r.links.start({ slateId: 's1', userId: 'u1' })
  const [a, b] = [await add(r, token), await add(r, token, 2)]
  r.inUse.add(r.rows.photos.get(b.id).key)
  assert.equal(await r.links.remove({ slateId: 'other', ids: [a.id] }), 0, 'another slate\'s photos are out of reach')
  assert.equal(await r.links.remove({ slateId: 's1', ids: [a.id, b.id] }), 2)
  assert.deepEqual([...r.stored.keys()], [...r.inUse])
})

// ---- the page -------------------------------------------------------------------------------------

async function page(t, r, on = () => true, more = {}) {
  const app = express()
  app.use('/photos', photoLinksRouter({ links: r.links, on, nameOf: async () => 'Ana & <Ben>', addressOf: () => '203.0.113.9', script: () => 'void 0', maxBytes: 200000, ...more }))
  const server = await new Promise((resolve) => { const s = app.listen(0, () => resolve(s)) })
  t.after(() => server.close())
  return `http://127.0.0.1:${server.address().port}`
}

test('the page needs no account, says the slate\'s name and nothing else, and lets nothing from elsewhere in', async (t) => {
  const r = rig()
  const { token } = await r.links.start({ slateId: 's1', userId: 'u1' })
  const base = await page(t, r)
  const answer = await fetch(`${base}/photos/${token}`)
  const html = await answer.text()
  assert.equal(answer.status, 200)
  assert.match(html, /Ana &amp; &lt;Ben&gt;/)
  assert.match(html, /Report this link/)
  assert.match(answer.headers.get('content-security-policy'), /default-src 'none'; script-src 'nonce-/)
  assert.deepEqual([answer.headers.get('referrer-policy'), answer.headers.get('x-robots-tag'), answer.headers.get('set-cookie')], ['no-referrer', 'noindex, nofollow', null])
  const post = (path, body, headers = {}) => fetch(`${base}/photos/${token}/${path}`, { method: 'POST', body, headers })
  const added = await post('add', jpeg, { 'x-photo-visitor': VISITOR(1), 'x-photo-from': encodeURIComponent('Zoë') })
  assert.equal(added.status, 200)
  assert.equal((await r.links.forSlate('s1')).photos[0].from, 'Zoë')
  assert.equal((await post('add', jpeg, { 'x-photo-visitor': VISITOR(1), 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal((await post('add', Buffer.alloc(200001), { 'x-photo-visitor': VISITOR(1) })).status, 413)
  assert.equal((await post('add', Buffer.from('<svg/>'), { 'x-photo-visitor': VISITOR(1) })).status, 415)
  const back = await post('take-back', JSON.stringify(await added.json()), { 'content-type': 'application/json' })
  assert.equal(back.status, 200)
  assert.equal(r.stored.size, 0)
  assert.equal((await fetch(`${base}/photos/${'y'.repeat(32)}`)).status, 404)
  assert.deepEqual([isPhotoLinkPath(`/photos/${token}/add`), isPhotoLinkPath('/photos'), isPhotoLinkPath('/api/v1/photos/x/add')], [true, false, false])
})

test('phones on a slow connection never keep the next one waiting for a place, and one that stalls is let go', async (t) => {
  const r = rig()
  const { token } = await r.links.start({ slateId: 's1', userId: 'u1' })
  const base = new URL(await page(t, r, undefined, { busy: 1, slow: 400 }))
  const send = (n) => fetch(`${base.origin}/photos/${token}/add`, { method: 'POST', body: jpeg, headers: { 'x-photo-visitor': VISITOR(n) } })
  const stalled = connect(base.port, base.hostname)
  t.after(() => stalled.destroy())
  const closed = new Promise((done) => { stalled.once('close', done); stalled.on('error', () => {}) })
  stalled.write(`POST /photos/${token}/add HTTP/1.1\r\nHost: x\r\nContent-Type: image/jpeg\r\nContent-Length: 5000\r\n\r\nabc`)
  await new Promise((go) => { setTimeout(go, 60) })
  assert.deepEqual((await Promise.all([send(1), send(2), send(3)])).map((answer) => answer.status), [200, 200, 200], 'three at once, one worked on at a time')
  await closed
  assert.equal((await send(4)).status, 200)
})

test('a file that is no photo costs its sender a try, so nobody makes the server read bad files all day; Take back twice frees one place', async () => {
  const r = rig({ ...PHOTO_LINK_LIMITS, perAddressDay: 2 })
  const { token } = await r.links.start({ slateId: 's1', userId: 'u1' })
  const mine = await add(r, token)
  await add(r, token, 2)
  await Promise.all([1, 2].map(() => r.links.takeBack(token, { photoId: mine.id, key: mine.key }).catch(() => {})))
  assert.equal(r.rows.links.get(token).added, 1)
  const bad = []
  for (let i = 0; i < 7; i += 1) bad.push(await code(add(r, token, 10 + i, { bytes: Buffer.from('not a photo'), address: '198.51.100.7' })))
  assert.deepEqual(bad, [...Array(6).fill('unsupported_photo'), 'rate_limited'])
  // and where the server cannot tell the caller's address, a link takes only so many tries an hour, whoever makes them
  const dim = rig({ ...PHOTO_LINK_LIMITS, perLinkHour: 2 })
  const [one, two] = [await dim.links.start({ slateId: 's1', userId: 'u1' }), await dim.links.start({ slateId: 's2', userId: 'u1' })].map((link) => link.token)
  const tries = async (held, from) => { const said = []; for (let i = 0; i < 7; i += 1) said.push(await code(add(dim, held, from + i, { bytes: Buffer.from('not a photo'), address: null }))); return said }
  assert.deepEqual(await tries(one, 10), [...Array(6).fill('unsupported_photo'), 'rate_limited'])
  assert.equal(await code(add(dim, one, 30, { address: null })), 'rate_limited')
  assert.equal(await code(add(dim, two, 30, { address: null })), 'ok', 'another link is not held up')
  dim.wait(2 * 60 * 60 * 1000)
  assert.equal(await code(add(dim, one, 30, { address: null })), 'ok')
})

test('off, the default: every address answers 404 and nothing is read or kept', async (t) => {
  const r = rig()
  const { token } = await r.links.start({ slateId: 's1', userId: 'u1' })
  const base = await page(t, r, () => false)
  assert.equal((await fetch(`${base}/photos/${token}`)).status, 404)
  const answer = await fetch(`${base}/photos/${token}/add`, { method: 'POST', body: jpeg, headers: { 'x-photo-visitor': VISITOR(1) } })
  assert.deepEqual([answer.status, (await answer.json()).message], [404, PHOTO_LINKS_OFF])
  assert.equal(r.stored.size, 0)
})

// ---- the slate's side ------------------------------------------------------------------------------

const IDS = ['photoLinks.start', 'photoLinks.get', 'photoLinks.stop', 'photoLinks.place', 'photoLinks.remove']
const person = { kind: 'person', userId: 'owner', tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write', 'slates:share'] }

test('off by default on every surface; on, all five are in exec, the client and OpenAPI, their tools held', async () => {
  const available = (options) => createAppRegistry(options).available().filter((action) => action.id.startsWith('photoLinks.'))
  assert.deepEqual(available({}), [])
  const names = (options) => buildClientManifest(createAppRegistry(options)).methods.filter((m) => m.name.startsWith('photoLinks.'))
  assert.equal(buildOpenApi(createAppRegistry({ photoLinks: true })).paths['/slates/{shareId}/photo-link'].post.operationId, 'startPhotoLink')
  assert.deepEqual(names({ photoLinks: true }).map((m) => m.name).sort(), [...IDS].sort())
  for (const id of IDS) assert.equal(createAppRegistry({ photoLinks: true }).get(id).heldTool, true)
  await assert.rejects(createAppRegistry({ photoLinks: false }).run(person, 'photoLinks.get', { shareId: 'demo' }), { status: 501, message: PHOTO_LINKS_OFF })
})

test('start, see, place in rows as one edit, remove, stop: only someone who may edit', async () => {
  const w = makeExecWorld()
  const r = rig()
  w.deps.photoLinks = r.links
  w.deps.appOrigin = () => 'https://slatebox.test/'
  w.deps.photoAllowed = (url) => url.startsWith(`${FILES}/`)
  w.deps.resolveSlateForUser = async (shareId, userId) => { const slate = w.slate(shareId); return slate ? { slate, canRead: true, canEdit: slate.userId === userId } : null }
  const registry = createAppRegistry({ deps: w.deps, photoLinks: true })
  const run = async (id, input = {}, who = person) => { const out = await registry.run(who, id, { shareId: 'demo', ...input }); return out.body ?? out }
  const nodes = () => { const { nodes: held } = w.slate('demo'); return typeof held === 'string' ? JSON.parse(held) : held }
  const { link } = await run('photoLinks.start')
  const token = link.url.replace('https://slatebox.test/photos/', '')
  for (const visitor of [1, 2, 3, 4]) await add(r, token, visitor)
  const { photos } = await run('photoLinks.get')
  assert.equal(photos.length, 4)
  const before = { count: nodes().length, revision: w.slate('demo').revision ?? 0 }
  const placed = await run('photoLinks.place', { photoIds: photos.slice(0, 3).map((photo) => photo.id) })
  assert.deepEqual([nodes().length - before.count, w.slate('demo').revision - before.revision, placed.nodeIds.length], [3, 1, 3], 'three notes, one save')
  assert.deepEqual((await run('photoLinks.get')).photos.map((photo) => photo.id), [photos[3].id])
  assert.equal(r.stored.size, 4, 'the slate names their files now')
  await assert.rejects(run('photoLinks.place', { photoIds: [photos[0].id] }), { status: 409 })
  assert.deepEqual(await run('photoLinks.remove', { photoIds: [photos[3].id] }), { ok: true, shareId: 'demo', removed: 1, mode: 'save' })
  assert.equal(r.stored.size, 3)
  assert.equal((await run('photoLinks.stop')).link.on, false)
  assert.equal(await code(add(r, token)), 'link_closed')
  for (const id of ['photoLinks.start', 'photoLinks.get', 'photoLinks.stop']) await assert.rejects(run(id, {}, { ...person, userId: 'stranger' }), (error) => [403, 404].includes(error.status), id)
  w.deps.photoLinkRefusal = async () => 'Student accounts cannot make a photo link.'
  await assert.rejects(run('photoLinks.start'), { status: 403 })
})
