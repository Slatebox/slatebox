// Slates on this device (docs/offline.md): which slates are kept, how one opens with no connection,
// and how edits made offline are saved later as this person's changes only (offline-slates.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ACCESS, RECENT_LIMIT, accessOf, changedSince, keepsOffline, memoryBackend, offlineSlates,
} from '../web/app/imports/api/common/offline-slates.mjs'
import { applySavePatch, saveBaseOf, validSavePatch } from '../web/app/imports/api/common/slate-save-patch.mjs'
import { ASK_AGAIN_MS, OFFER_AFTER_MS, showInstallOffer } from '../web/app/imports/api/common/install-offer.mjs'

const note = (id, text, extra = {}) => ({ options: { id, text, xPos: 10, yPos: 10, ...extra } })
const slate = (nodes, options = {}) => ({ options: { id: 'slate1', name: 'Plan', ...options }, nodes })
const clock = (start = 1000) => { let t = start; const now = () => t; now.tick = (ms = 1) => { t += ms }; return now }
const store = (now = clock()) => ({ slates: offlineSlates({ backend: memoryBackend(), now }), now })

test('only a person\'s own or team slates are kept: not embeds, visitors, workshops, or with no account', () => {
  const base = slate([note('a', 'one')])
  assert.equal(keepsOffline({ userId: 'u1', slateBase: base, requiresTracking: false, asEmbed: false, access: 'edit' }), true)
  assert.equal(keepsOffline({ userId: 'u1', slateBase: base, requiresTracking: false, asEmbed: false, access: 'read' }), true)
  assert.equal(keepsOffline({ userId: null, slateBase: base, requiresTracking: false, asEmbed: false, access: 'edit' }), false)
  assert.equal(keepsOffline({ userId: 'u1', slateBase: base, requiresTracking: true, asEmbed: false, access: 'edit' }), false, 'another team\'s slate opened by link')
  assert.equal(keepsOffline({ userId: 'u1', slateBase: base, requiresTracking: false, asEmbed: true, access: 'edit' }), false)
  assert.equal(keepsOffline({ userId: 'u1', slateBase: { ...base, creative: { model: { kind: 'workshop' } } }, requiresTracking: false, asEmbed: false, access: 'edit' }), false)
  assert.equal(keepsOffline({ userId: 'u1', slateBase: slate([], { isEmbedded: true }), requiresTracking: false, asEmbed: false, access: 'edit' }), false)
  assert.equal(keepsOffline({ userId: 'u1', slateBase: base, requiresTracking: false, asEmbed: false, access: null }), false)
  const permissions = { edit: { id: 'E' }, comment: { id: 'C' }, read: { id: 'R' } }
  assert.deepEqual(['E', 'C', 'R', 'X'].map(level => accessOf(level, permissions)), ['edit', 'comment', 'read', null])
  assert.deepEqual(ACCESS, ['edit', 'comment', 'read'])
})

test('a kept slate opens offline for the person who kept it, and for nobody else', async () => {
  const { slates } = store()
  assert.equal(await slates.open('k1', 'u1'), null)
  await slates.remember({ key: 'k1', userId: 'u1', slate: slate([note('a', 'one')]), access: 'edit' })
  const opened = await slates.open('k1', 'u1')
  assert.equal(opened.access, 'edit')
  assert.equal(opened.unsent, false)
  assert.deepEqual(opened.slateBase.nodes, [note('a', 'one')])
  assert.deepEqual([...opened.saveBase.notes.keys()], ['a'])
  assert.equal(await slates.open('k1', 'u2'), null, 'another account on this browser')
  assert.deepEqual((await slates.recent('u2')), [])
  assert.deepEqual((await slates.recent('u1')).map(entry => [entry.key, entry.name, entry.unsent]), [['k1', 'Plan', false]])
})

test('edits kept offline reopen after a reload, measured from what the server last held', async () => {
  const { slates, now } = store()
  const server = slate([note('a', 'one'), note('b', 'two')])
  await slates.remember({ key: 'k1', userId: 'u1', slate: server, access: 'edit' })
  now.tick()
  const page = slate([note('a', 'one, edited offline'), note('b', 'two'), note('c', 'new offline')])
  assert.equal(await slates.keepPending({ key: 'k1', userId: 'u1', slate: page, saveBase: saveBaseOf(server) }), true)
  const opened = await slates.open('k1', 'u1')
  assert.equal(opened.unsent, true)
  assert.deepEqual(opened.slateBase.nodes.map(n => n.options.text), ['one, edited offline', 'two', 'new offline'])
  assert.deepEqual([...opened.saveBase.notes.keys()], ['a', 'b'], 'the base is the server\'s, not the offline copy\'s')
  assert.equal((await slates.recent('u1'))[0].unsent, true)
  // A slate that was never kept keeps nothing offline (a visitor's or another team's).
  assert.equal(await slates.keepPending({ key: 'other', userId: 'u1', slate: page, saveBase: saveBaseOf(server) }), false)
})

test('back online, the offline edits are saved as this person\'s changes: a teammate\'s work made meanwhile stays', async () => {
  const { slates, now } = store()
  const server = slate([note('a', 'one'), note('b', 'two')])
  await slates.remember({ key: 'k1', userId: 'u1', slate: server, access: 'edit' })
  now.tick()
  await slates.keepPending({ key: 'k1', userId: 'u1', slate: slate([note('a', 'mine offline'), note('b', 'two'), note('c', 'added offline')]), saveBase: saveBaseOf(server) })
  // Meanwhile a teammate changed b and added d on the server.
  const storedNow = [note('a', 'one'), note('b', 'teammate edit'), note('d', 'teammate note')]
  const sent = []
  const result = await slates.flush('k1', 'u1', async args => { sent.push(args) }, { nativeConversationRevision: 4 })
  assert.deepEqual(result, { sent: true })
  assert.equal(sent.length, 1)
  assert.equal(sent[0].nativeConversationRevision, 4, 'saved against the slate\'s revision as stored now')
  assert.equal(sent[0].routeKey, 'k1')
  assert.equal(sent[0].hasLocalEdit, true)
  assert.ok(validSavePatch(sent[0].patch))
  const stored = applySavePatch(storedNow, sent[0].patch)
  assert.deepEqual(stored.map(n => [n.options.id, n.options.text]),
    [['a', 'mine offline'], ['b', 'teammate edit'], ['d', 'teammate note'], ['c', 'added offline']])
  assert.equal(await slates.pending('k1', 'u1'), null, 'sent once')
  assert.deepEqual(await slates.flush('k1', 'u1', async () => assert.fail('nothing waits')), { sent: false })
})

test('a refused save is not retried forever; a network failure keeps the edits waiting', async () => {
  const { slates, now } = store()
  const server = slate([note('a', 'one')])
  await slates.remember({ key: 'k1', userId: 'u1', slate: server, access: 'edit' })
  now.tick()
  await slates.keepPending({ key: 'k1', userId: 'u1', slate: slate([note('a', 'two')]), saveBase: saveBaseOf(server) })
  await assert.rejects(slates.flush('k1', 'u1', async () => { throw new TypeError('network down') }), /network down/)
  assert.ok(await slates.pending('k1', 'u1'), 'still waits')
  const refusal = Object.assign(new Error('denied'), { error: 403, reason: 'Access denied' })
  assert.deepEqual(await slates.flush('k1', 'u1', async () => { throw refusal }), { sent: false, refused: 'Access denied' })
  assert.equal(await slates.pending('k1', 'u1'), null)
})

test('a save the server took ends what waited before it; a copy kept after it still waits', async () => {
  const { slates, now } = store()
  const server = slate([note('a', 'one')])
  await slates.remember({ key: 'k1', userId: 'u1', slate: server, access: 'edit' })
  now.tick()
  await slates.keepPending({ key: 'k1', userId: 'u1', slate: slate([note('a', 'offline')]), saveBase: saveBaseOf(server) })
  const keptAt = now()
  now.tick(10)
  await slates.saved({ key: 'k1', userId: 'u1', slate: slate([note('a', 'offline')]), at: now() })
  assert.equal(await slates.pending('k1', 'u1'), null)
  assert.equal((await slates.open('k1', 'u1')).slateBase.nodes[0].options.text, 'offline', 'the kept copy follows the save')
  // The page went offline again after that save: its new copy waits.
  now.tick(10)
  await slates.keepPending({ key: 'k1', userId: 'u1', slate: slate([note('a', 'later')]), saveBase: saveBaseOf(server) })
  assert.ok(await slates.pending('k1', 'u1'))
  // A save recorded late, for a save made before that copy, leaves it waiting.
  await slates.saved({ key: 'k1', userId: 'u1', slate: slate([note('a', 'offline')]), at: keptAt + 5 })
  assert.equal((await slates.pending('k1', 'u1')).slate.nodes[0].options.text, 'later')
  // Reloaded from the server, the kept copy is the server's; what waits still waits.
  await slates.remember({ key: 'k1', userId: 'u1', slate: server, access: 'edit' })
  assert.ok(await slates.pending('k1', 'u1'))
})

test(`at most ${RECENT_LIMIT} slates are kept, the oldest go first, and one with edits waiting stays`, async () => {
  const { slates, now } = store()
  await slates.remember({ key: 'k0', userId: 'u1', slate: slate([note('a', 'zero')]), access: 'edit' })
  now.tick()
  await slates.keepPending({ key: 'k0', userId: 'u1', slate: slate([note('a', 'waiting')]), saveBase: saveBaseOf(slate([])) })
  for (let i = 1; i <= RECENT_LIMIT + 3; i += 1) {
    now.tick()
    await slates.remember({ key: 'k' + i, userId: 'u1', slate: slate([note('a', String(i))]), access: 'edit' })
  }
  const kept = (await slates.recent('u1')).map(entry => entry.key)
  assert.ok(kept.includes('k0'), 'its edits are not lost')
  assert.ok(!kept.includes('k1') && !kept.includes('k3'))
  assert.equal(kept[0], 'k' + (RECENT_LIMIT + 3))
  assert.ok(kept.length <= RECENT_LIMIT + 1)
})

test('a page that changed nothing since the server last held it keeps nothing waiting', () => {
  const server = slate([note('a', 'one'), note('b', 'two')])
  const base = saveBaseOf(server)
  assert.equal(changedSince(base, structuredClone(server)), false)
  assert.equal(changedSince(base, slate([note('a', 'one!'), note('b', 'two')])), true, 'words')
  assert.equal(changedSince(base, slate([note('a', 'one')])), true, 'a note removed')
  assert.equal(changedSince(base, slate([note('b', 'two'), note('a', 'one')])), true, 'a new order')
  assert.equal(changedSince(base, slate([note('a', 'one'), note('b', 'two')], { name: 'Renamed' })), true, 'a setting')
  assert.equal(changedSince(base, slate([{ options: { text: 'no id' } }])), true, 'notes that cannot be named count as changed')
})

test('signing out forgets every kept slate and every waiting edit', async () => {
  const { slates, now } = store()
  await slates.remember({ key: 'k1', userId: 'u1', slate: slate([note('a', 'one')]), access: 'edit' })
  now.tick()
  await slates.keepPending({ key: 'k1', userId: 'u1', slate: slate([note('a', 'two')]), saveBase: saveBaseOf(slate([])) })
  await slates.forgetAll()
  assert.equal(await slates.open('k1', 'u1'), null)
  assert.equal(await slates.pending('k1', 'u1'), null)
})

test('the install offer: offered by the browser, on a computer, after a while on a slate, not again soon after Not now', () => {
  const ok = { offered: true, installed: false, wide: true, framed: false, onCanvas: true, sinceCanvasMs: OFFER_AFTER_MS, dismissedAt: null, now: 5e12 }
  assert.equal(showInstallOffer(ok), true)
  for (const change of [{ offered: false }, { installed: true }, { wide: false }, { framed: true }, { onCanvas: false }, { sinceCanvasMs: OFFER_AFTER_MS - 1 }]) {
    assert.equal(showInstallOffer({ ...ok, ...change }), false, JSON.stringify(change))
  }
  assert.equal(showInstallOffer({ ...ok, dismissedAt: String(ok.now - 1000) }), false)
  assert.equal(showInstallOffer({ ...ok, dismissedAt: String(ok.now - ASK_AGAIN_MS - 1) }), true)
  assert.equal(showInstallOffer({ ...ok, dismissedAt: 'junk' }), true)
})
