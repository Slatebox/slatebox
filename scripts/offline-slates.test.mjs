// Slates on this device (docs/offline.md): which slates are kept, how one opens with no connection,
// and how edits made offline are saved later as this person's changes only (offline-slates.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ACCESS, RECENT_LIMIT, UNCLAIMED_MS, accessOf, baseBefore, changedSince, goneFrom, hadWords, handedOver, keepsOffline, teamlessGuest, memoryBackend, offlineSlates, putBackOf, refusalOf, retryWait, stillMine, stillOld, takenBy, waitingAsText, withWaiting,
} from '../web/app/imports/api/common/offline-slates.mjs'
import { applySavePatch, saveBaseOf, savePatch, validSavePatch } from '../web/app/imports/api/common/slate-save-patch.mjs'

const note = (id, text, extra = {}) => ({ options: { id, text, xPos: 10, yPos: 10, ...extra } })
const slate = (nodes, options = {}) => ({ options: { id: 'slate1', name: 'Plan', ...options }, nodes })
const clock = (start = 1000) => { let t = start; const now = () => t; now.tick = (ms = 1) => { t += ms }; return now }
const store = (now = clock()) => ({ slates: offlineSlates({ backend: memoryBackend(), now }), now })

test('no team on either side: a student and someone who may only view or comment keep no copy of another person\'s slate; owners and editors as before', () => {
  const teacher = { ...slate([note('a', 'one')]), userId: 'teacher' }
  const student = { _id: 'sam', classroom: { student: true } }
  const adult = { _id: 'cal' }
  assert.equal(teamlessGuest({ user: student, slateBase: teacher, access: 'edit' }), true, 'a student with no team on a teacher\'s with no team')
  assert.equal(teamlessGuest({ user: adult, slateBase: teacher, access: 'read' }), true, 'view only')
  assert.equal(teamlessGuest({ user: adult, slateBase: teacher, access: 'edit' }), false, 'an editor: as today (the outsiders\' switch decides later)')
  assert.equal(teamlessGuest({ user: adult, slateBase: teacher, access: 'comment' }), true, 'may only comment')
  assert.equal(teamlessGuest({ user: { _id: 'teacher' }, slateBase: teacher, access: 'read' }), false, 'the owner, on their own slate')
  assert.equal(teamlessGuest({ user: { ...student, _id: 'teacher' }, slateBase: teacher, access: 'edit' }), false, 'a student\'s own slate')
  assert.equal(teamlessGuest({ user: { ...adult, orgId: 'o1' }, slateBase: { ...teacher, orgId: 'o1' }, access: 'read' }), false, 'one team: as today')
  assert.equal(teamlessGuest({ user: student, slateBase: { ...teacher, orgId: 'o2' }, access: 'edit' }), false, 'another team: requiresTracking already says no')
  assert.equal(teamlessGuest({ user: null, slateBase: teacher, access: 'read' }), false)
  assert.equal(keepsOffline({ userId: 'sam', slateBase: teacher, requiresTracking: false, asEmbed: false, access: 'edit', teamless: true }), false)
  assert.equal(keepsOffline({ userId: 'cal', slateBase: teacher, requiresTracking: false, asEmbed: false, access: 'edit', teamless: false }), true)
})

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

test('the words a person had before a change made offline are theirs to change again; any others are not', () => {
  const entry = { userId: 'u1', saveBase: saveBaseOf(slate([note('a', 'before "it"'), note('b', 'two')])), slate: slate([note('a', 'offline')]) }
  assert.equal(hadWords([entry], 'u1', 'a', 'before "it"'), true)
  assert.equal(hadWords([entry], 'u1', 'b', 'two'), true, 'a note they deleted offline')
  assert.equal(hadWords([entry], 'u1', 'a', 'a teammate\'s'), false)
  assert.equal(hadWords([entry], 'u1', 'c', 'two'), false)
  assert.equal(hadWords([], 'u1', 'a', 'before "it"'), false)
  assert.equal(hadWords([entry], 'u2', 'a', 'before "it"'), false, 'another account on this browser')
})

test('someone whose changes are not kept here never had words, as far as this device can tell', async () => {
  const { slates } = store()
  const before = slate([note('a', 'before')])
  // a member of the team has changes waiting for this same slate, on this same browser
  await slates.keepPending({ key: 'k1', userId: 'member', slate: slate([note('a', 'offline')]), saveBase: saveBaseOf(before), access: 'edit' })
  assert.equal(hadWords(await slates.waits('k1', 'member'), 'member', 'a', 'before'), true)
  for (const who of [
    { is: 'a visitor', userId: null },
    { is: 'a student in a class', userId: 'student', slateBase: { ...before, creative: { model: { kind: 'workshop' } } } },
    { is: 'someone outside the team', userId: 'outsider', requiresTracking: true },
  ]) {
    assert.equal(keepsOffline({ slateBase: before, requiresTracking: false, asEmbed: false, access: 'edit', ...who }), false, who.is)
    for (const entries of [await slates.waits('k1', who.userId), await slates.waits('k1', 'member')]) { // eslint-disable-line no-await-in-loop
      assert.equal(hadWords(entries, who.userId, 'a', 'before'), false, who.is)
    }
  }
})

test('a note the room says was deleted: by the deletion, or in the list of a whole slate that took its place', () => {
  const gone = goneFrom([
    { type: 'onNodeAdded', data: { id: 'here' } }, { type: 'onNodeDeleted', data: { id: 'a' } },
    { type: 'onSlateReplaced', data: { removed: ['b'], removedInFull: true } }, { type: 'onSlateReplaced', data: { removed: 7 } }, { type: 'onSlateReplaced' }, null, undefined, 7, 'x', { type: 'onNodeDeleted', data: null },
  ])
  assert.deepEqual(['a', 'b', 'here', 'c'].filter(gone), ['a', 'b'])
  // a note this person added offline, saved, which a teammate has deleted since and then undone something else
  const entry = { saveBase: saveBaseOf(slate([note('a', 'one')])), slate: slate([note('a', 'one'), note('new', 'mine')]), drawn: slate([note('a', 'one'), note('new', 'mine')]) }
  assert.deepEqual(stillMine(slate([note('a', 'one')]), [entry], { deleted: goneFrom([]) }).nodes.map((n) => n.options.id), ['a', 'new'])
  assert.equal(stillMine(slate([note('a', 'one')]), [entry], { deleted: goneFrom([{ type: 'onSlateReplaced', data: { removed: ['new'] } }]) }), null)
})

test('a note a whole slate names as removed, and which came back since: what the person did to it offline stays', () => {
  const says = goneFrom([{ type: 'onSlateReplaced', data: { removed: ['x', 'new'] } }, { type: 'onNodeAdded', data: { id: 'x' } }, { type: 'onNodeAdded', data: { id: 'new' } }])
  const before = saveBaseOf(slate([note('x', 'before')]))
  const mine = slate([note('x', 'offline'), note('new', 'mine')])
  // the room puts the older words back on the one, and has the other
  const page = slate([note('x', 'before'), note('new', 'mine')])
  assert.deepEqual(stillMine(page, [{ saveBase: before, slate: mine, drawn: mine }], { deleted: says }).nodes, mine.nodes)
})

test('of the notes a saved run took away, those this page put back into the room as it joined', () => {
  const added = (id, clientID = 7) => ({ type: 'onNodeAdded', data: { id, nodeOptions: [{ id }] }, clientID })
  const room = new Map([['kept:x', added('x')], ['kept:here', added('here')], ['one', added('mine')], ['kept:z', null], ['two', null]])
  assert.deepEqual(putBackOf(room.entries(), ['x', 'mine', 'never', 'z'], 7), ['x'])
  assert.deepEqual(putBackOf([], ['x'], 7), [])
  assert.deepEqual(putBackOf([], ['x'], undefined), [])
  // another page did: this one may have slept, and a later run have added the note again
  assert.deepEqual(putBackOf([['kept:x', added('x', 8)]], ['x'], 7), [])
  // someone added it there since, or took it away
  assert.deepEqual(putBackOf([...room, ['three', added('x', 8)]], ['x'], 7), [])
  assert.deepEqual(putBackOf([...room, ['gone:x', { type: 'onNodeDeleted', data: { id: 'x' } }]], ['x'], 7), [])
})

test('the notes the live room still has the words of from before a Keep', () => {
  const said = (id, text) => [`node-text:${id}`, { type: 'onNodeTextChanged', data: { id, text } }]
  const reworded = ['a', 'b', 'c', 'd'].map(id => ({ id, was: 'Before', now: 'Kept' }))
  const room = new Map([said('a', 'Before'), said('b', 'A teammate since'), said('d', undefined)])
  const ids = (...args) => stillOld(...args).map(one => one.id)
  assert.deepEqual(ids(room, reworded), ['a'], 'c: the room says nothing of it')
  const whole = JSON.stringify(slate(['a', 'b', 'c', 'd'].map(id => note(id, 'Before'))))
  assert.deepEqual(ids(room, reworded, whole), ['a', 'c'], 'a whole slate in the room says it, where no words came since')
  assert.deepEqual(ids(room, reworded, JSON.stringify(slate([note('c', 'Another')]))), ['a'])
  assert.deepEqual(ids(room, reworded, '{'), ['a'])
  assert.deepEqual(ids(room, [{ id: 'd', was: undefined, now: 'Kept' }, { id: 'e', was: undefined, now: 'Kept' }]), [], 'a note that had no words')
})

test('the notes changes made offline took away', () => {
  const saveBase = saveBaseOf(slate([note('a', 'one'), note('b', 'two'), note('c', 'three')]))
  assert.deepEqual(takenBy([]), [])
  assert.deepEqual(takenBy([{ saveBase, slate: slate([note('a', 'again'), note('new', 'added')]) }, { saveBase, slate: slate([note('a', 'one'), note('b', 'two'), note('c', 'x')]) }]), ['b', 'c'])
})

test('the notes the server handed over: for two minutes, by this computer\'s own clock, and none where it handed over nothing', () => {
  let now = 1000
  const asked = handedOver(slate([note('a', 'one'), {}, note('b', 'two')]), () => now)
  assert.deepEqual(asked(), ['a', 'b'])
  now += 60000 // (a slow connection)
  assert.deepEqual(asked(), ['a', 'b'])
  now += 60001
  assert.equal(asked(), null, 'the computer slept in between')
  now = 0
  assert.equal(asked(), null, 'its clock was set back')
  assert.deepEqual(handedOver(null)(), [])
})

test('what counts as stored follows the runs drawn since: what one brought in is, what one took away is not', () => {
  let now = 1000
  const asked = handedOver(slate([note('a', 'one'), note('b', 'two')]), () => now)
  asked.ran(['n'], [])
  assert.deepEqual(asked(), ['a', 'b', 'n'])
  asked.ran(['m'], ['n', 'b']) // (added by one run, removed by a later one)
  assert.deepEqual(asked(), ['a', 'm'])
  now += 120001
  asked.ran(['late'], [])
  assert.equal(asked(), null, 'still for two minutes from the load')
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

test('a slate kept whole is this person\'s slate, also where they took away a note whose name ends like a card\'s words', async () => {
  const { slates, now } = store()
  const server = slate([note('a', 'one'), note('card-words', 'mine to take away')])
  await slates.remember({ key: 'k1', userId: 'u1', slate: server, access: 'edit' })
  now.tick()
  await slates.keepPending({ key: 'k1', userId: 'u1', slate: slate([note('a', 'edited offline')]), saveBase: saveBaseOf(server) })
  const { unsent, slateBase } = await slates.open('k1', 'u1')
  assert.deepEqual([unsent, slateBase.nodes.map(n => n.options.text)], [true, ['edited offline']])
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

// ---------- A shared computer, and a server that keeps nothing (review 2026-12-19) ----------

/** One browser, read as two visits can read it: the same storage behind a server that keeps copies and one that does not. */
function browser() {
  const backend = memoryBackend()
  const now = clock()
  const on = { value: true }
  return { backend, now, on, slates: offlineSlates({ backend, now, enabled: () => on.value }), copies: async () => (await backend.all('slates')).map(entry => entry.key) }
}
async function withTwo({ slates, now }, userId = 'u1') {
  const server = slate([note('a', 'one')])
  for (const key of ['plain', 'waits']) await slates.remember({ key, userId, slate: server, access: 'edit' })
  now.tick()
  await slates.keepPending({ key: 'waits', userId, slate: slate([note('a', 'mine offline')]), saveBase: saveBaseOf(server) })
  now.tick()
}

test('someone else signs in: the copies of who was here go, but never one with changes waiting, which only they can save', async () => {
  const b = browser()
  await withTwo(b)
  await b.slates.keepOnlyFor('u1')
  assert.deepEqual(await b.copies(), ['plain', 'waits'], 'their own stay')
  await b.slates.keepOnlyFor('u2')
  assert.deepEqual(await b.copies(), ['waits'])
  assert.deepEqual(await b.slates.recent('u2'), [])
  // u2 opens the same slate here: the waiting changes keep their copy, and u2 keeps none
  assert.equal(await b.slates.remember({ key: 'waits', userId: 'u2', slate: slate([note('a', 'u2 reads')]), access: 'edit' }), false)
  assert.equal(await b.slates.keepPending({ key: 'waits', userId: 'u2', slate: slate([note('a', 'u2 edits')]), saveBase: saveBaseOf(slate([])) }), false)
  await b.slates.saved({ key: 'waits', userId: 'u2', slate: slate([note('a', 'u2 saved')]), at: b.now() + 100 })
  const sent = []
  assert.deepEqual(await b.slates.flush('waits', 'u1', async args => { sent.push(args.slate.nodes[0].options.text) }), { sent: true })
  assert.deepEqual(sent, ['mine offline'], 'back again, u1\'s changes are saved')
  // nobody signed in: the same
  await b.slates.keepOnlyFor(null)
  assert.deepEqual(await b.copies(), [])
})

const waitingOf = async ({ backend }) => (await backend.all('pending')).map(entry => `${entry.userId}:${entry.of ?? entry.key}`).sort()

test('a shared computer: another person signing in never deletes the waiting changes of someone whose account exists', async () => {
  const b = browser()
  await withTwo(b, 'u1')
  for (const next of ['u2', null, 'u3']) await b.slates.keepOnlyFor(next) // eslint-disable-line no-await-in-loop
  assert.deepEqual(await waitingOf(b), ['u1:waits'])
  assert.deepEqual(await b.slates.waitingFor('u1'), ['waits'])
})

test('a gone account (deleted, or its school is deleting it): everything of it goes here, nobody else\'s', async () => {
  const b = browser()
  await withTwo(b, 'u1')
  // someone else's changes wait on the same slate and on their own
  const server = slate([note('a', 'one')])
  await b.slates.remember({ key: 'theirs', userId: 'u2', slate: server, access: 'edit' })
  await b.slates.keepPending({ key: 'theirs', userId: 'u2', slate: slate([note('a', 'u2 offline')]), saveBase: saveBaseOf(server) })
  await b.slates.keepPending({ key: 'waits', userId: 'u2', slate: slate([note('a', 'u2 too')]), saveBase: saveBaseOf(server), access: 'edit', page: 'p2' })
  assert.equal(await b.slates.holds('u1'), true)
  assert.equal(await b.slates.holds('u9'), false)
  assert.equal(await b.slates.holds(null), false)
  await b.slates.forgetPerson('u1')
  assert.equal(await b.slates.holds('u1'), false, 'no change, no copy')
  assert.deepEqual(await waitingOf(b), ['u2:theirs', 'u2:waits'])
  assert.deepEqual(await b.copies(), ['theirs'], 'u1\'s copy goes even where u2\'s changes wait')
  await b.slates.forgetPerson(null)
  assert.deepEqual(await waitingOf(b), ['u2:theirs', 'u2:waits'])
})

test('changes nobody came back for go after 30 days, whoever made them; the person signed in keeps theirs', async () => {
  const b = browser()
  await withTwo(b, 'u1')
  b.now.tick(UNCLAIMED_MS - 10)
  await b.slates.keepOnlyFor('u2')
  assert.deepEqual(await waitingOf(b), ['u1:waits'], 'not yet 30 days')
  b.now.tick(20)
  await b.slates.keepOnlyFor('u1')
  assert.deepEqual(await waitingOf(b), ['u1:waits'], 'u1 is here: theirs are sent when the slate opens')
  await b.slates.keepOnlyFor('u2')
  assert.deepEqual(await waitingOf(b), [], 'over 30 days and someone else is here')
  // with nobody signed in (a session that ended, a page opened signed out) they wait, with their slate: the rest goes
  const c = browser()
  await withTwo(c, 'u1')
  c.now.tick(UNCLAIMED_MS + 1)
  await c.slates.keepOnlyFor(null)
  assert.deepEqual(await waitingOf(c), ['u1:waits'])
  assert.deepEqual(await c.copies(), ['waits'])
  // nor for a guest here
  await c.slates.keepOnlyFor('guest1', { member: false })
  assert.deepEqual(await waitingOf(c), ['u1:waits'])
})

test('their own waiting edits outlive 30 days and a session the server ended, until they sign in again', async () => {
  const b = browser()
  await withTwo(b, 'u1')
  assert.deepEqual(await waitingOf(b), ['u1:waits'], 'kept offline')
  b.now.tick(35 * 24 * 60 * 60 * 1000)
  await b.slates.keepOnlyFor('u1')
  assert.deepEqual(await waitingOf(b), ['u1:waits'], '35 days later, still signed in')
  await b.slates.keepOnlyFor(null)
  assert.deepEqual(await waitingOf(b), ['u1:waits'], 'the server ended the session')
  await b.slates.keepOnlyFor('u1')
  assert.deepEqual(await waitingOf(b), ['u1:waits'], 'they sign in again')
})

test('the server refuses a slate: that copy goes, unless changes wait, and nobody else\'s', async () => {
  const b = browser()
  await withTwo(b)
  await b.slates.forget('plain', 'u2')
  assert.deepEqual(await b.copies(), ['plain', 'waits'])
  await b.slates.forget('plain', 'u1')
  await b.slates.forget('waits', 'u1')
  assert.deepEqual(await b.copies(), ['waits'])
})

test('where offline use is off no copy is made; what was kept goes; changes that wait are kept until they are saved', async () => {
  const b = browser()
  b.on.value = false
  assert.equal(await b.slates.remember({ key: 'k1', userId: 'u1', slate: slate([note('a', 'one')]), access: 'edit' }), false)
  assert.equal(await b.slates.keepPending({ key: 'k1', userId: 'u1', slate: slate([]), saveBase: saveBaseOf(slate([])) }), false)
  assert.equal(await b.slates.saved({ key: 'k1', userId: 'u1', slate: slate([]) }), false)
  assert.deepEqual([await b.backend.all('slates'), await b.backend.all('pending')], [[], []])
  // turned off after some were kept
  b.on.value = true
  await withTwo(b)
  b.on.value = false
  assert.equal(await b.slates.open('plain', 'u1'), null, 'not opened, even before it has gone')
  assert.deepEqual((await b.slates.recent('u1')).map(entry => entry.key), ['waits'])
  await b.slates.keepOnlyFor('u1')
  assert.deepEqual(await b.copies(), ['waits'])
  const opened = await b.slates.open('waits', 'u1')
  assert.equal(opened.slateBase.nodes[0].options.text, 'mine offline')
  // edited on from there, still with no server: what waits follows
  b.now.tick()
  assert.equal(await b.slates.keepPending({ key: 'waits', userId: 'u1', slate: slate([note('a', 'mine, later')]), saveBase: opened.saveBase }), true)
  await assert.rejects(b.slates.flush('waits', 'u1', async () => { throw new TypeError('network down') }))
  assert.deepEqual(await b.copies(), ['waits'])
  const sent = []
  await b.slates.flush('waits', 'u1', async args => { sent.push(args.slate.nodes[0].options.text) })
  assert.deepEqual(sent, ['mine, later'])
  assert.deepEqual([await b.backend.all('slates'), await b.backend.all('pending')], [[], []], 'saved: nothing is left')
  // the same when the page itself saved it, or when the server refused it
  for (const end of [() => b.slates.saved({ key: 'waits', userId: 'u1', slate: slate([]), at: b.now() + 1 }), () => b.slates.flush('waits', 'u1', async () => { throw Object.assign(new Error('no'), { error: 403 }) })]) {
    b.on.value = true
    await withTwo(b)
    b.on.value = false
    await end()
    assert.deepEqual(await b.copies(), ['plain'])
    await b.slates.keepOnlyFor('u1')
    assert.deepEqual([await b.backend.all('slates'), await b.backend.all('pending')], [[], []])
  }
})

// ---- Changes that wait are never dropped without a word ----

const failing = (error, reason, details) => Object.assign(new Error(`${reason} [${error}]`), { error, reason, details })
const twoNotes = () => slate([note('a', 'one'), note('b', 'two')])
async function waitingEdit({ now, slates } = store()) {
  const server = twoNotes()
  await slates.remember({ key: 'k1', userId: 'u1', slate: server, access: 'edit' })
  now.tick()
  await slates.keepPending({ key: 'k1', userId: 'u1', slate: slate([note('a', 'one, offline'), note('b', 'two')]), saveBase: saveBaseOf(server), page: 'p1' })
  now.tick()
  return { now, slates, server }
}

test('a fault, a limit, a timeout or an ended session is no refusal: the changes wait, and the next try sends the same save', async () => {
  const faults = [
    failing(500, 'Internal server error'), failing('too-many-requests', 'Too many requests', { timeToReset: 4000 }), failing('invocation-failed', 'lost'),
    failing(401, 'Sign in again'), new Error('no answer in time'), new TypeError('Failed to fetch'),
  ]
  for (const fault of faults) {
    const { slates } = await waitingEdit()
    const ids = []
    await assert.rejects(slates.flush('k1', 'u1', async (args) => { ids.push(args.saveId); throw fault }), fault)
    assert.equal((await slates.pending('k1', 'u1')).slate.nodes[0].options.text, 'one, offline', fault.message)
    const sent = []
    assert.deepEqual(await slates.flush('k1', 'u1', async args => sent.push(args)), { sent: true })
    assert.ok(ids[0])
    assert.equal(sent[0].saveId, ids[0], 'one name for one save, so the server takes it once')
    assert.equal(await slates.pending('k1', 'u1'), null)
  }
})

test('only a clear no is a refusal', () => {
  for (const no of [403, '403', 404, 'save-denied', 'not-found']) assert.equal(refusalOf(failing(no, 'No')), 'No', String(no))
  for (const other of [500, 401, 409, 'too-many-requests', 'invocation-failed', undefined]) assert.equal(refusalOf(failing(other, 'Later')), null, String(other))
  assert.equal(refusalOf(null), null)
})

test('each try waits longer, up to a minute, and never less than the server asked', () => {
  const middle = () => 0.5
  assert.deepEqual([0, 1, 2, 5, 6, 40].map(tries => retryWait(tries, null, middle)), [2000, 4000, 8000, 60000, 60000, 60000])
  assert.equal(retryWait(0, failing('too-many-requests', '', { timeToReset: 45000 }), middle), 45000)
  assert.ok(retryWait(0, null, () => 0) < retryWait(0, null, () => 1), 'spread, so that browsers do not come back together')
})

test('a refused change stays on the device, out of the way, and is sent again when its person may edit once more', async () => {
  const { slates, now, server } = await waitingEdit()
  const told = []
  assert.deepEqual(await slates.flush('k1', 'u1', async () => { throw failing('save-denied', 'Access denied') }, {}, { onRefused: entry => told.push(entry.slate.nodes[0].options.text) }),
    { sent: false, refused: 'Access denied' })
  assert.deepEqual(told, ['one, offline'])
  assert.equal((await slates.open('k1', 'u1')).unsent, false, 'the slate opens as the server holds it')
  const [kept] = await slates.waits('k1', 'u1')
  assert.equal(kept.refused.reason, 'Access denied')
  assert.equal(kept.slate.nodes[0].options.text, 'one, offline')
  // later saves of the page do not clear it
  now.tick()
  await slates.saved({ key: 'k1', userId: 'u1', slate: server, page: 'p1' })
  assert.equal((await slates.waits('k1', 'u1')).length, 1)
  const sent = []
  await slates.flush('k1', 'u1', async args => sent.push(args.slate.nodes[0].options.text))
  assert.deepEqual(sent, ['one, offline'])
})

test('changes downloaded from a slate that is gone are never announced again: marking it gone again keeps the download', async () => {
  const { slates } = await waitingEdit()
  await slates.refuse('k1', 'u1', 'gone')
  await slates.refuse('k1', 'u1', 'downloaded', { downloaded: true })
  // every later visit to the address marks it gone again (offlineCanvas.js keptForGone)
  await slates.refuse('k1', 'u1', 'gone')
  await slates.refuse('k1', 'u1', 'no right to edit')
  const [kept] = await slates.waits('k1', 'u1')
  assert.equal(kept.refused.downloaded, true)
  assert.equal(kept.refused.reason, 'gone', 'the first reason stays')
  assert.equal(kept.slate.nodes[0].options.text, 'one, offline', 'still kept here until its person signs out')
  assert.deepEqual(await slates.waitingFor('u1'), [], 'and listed nowhere as waiting')
})

test('a gone mark read before a download and written after it does not take the download away', async () => {
  // (what keeps it: an entry is marked under a new key, so a mark made from what was read before goes nowhere, and an
  // entry read as refused already is never marked again but to say it was downloaded)
  const now = clock()
  const backend = memoryBackend()
  // the gone mark's write waits (as a second tab's, or a slow page's, can) until the download is written
  let hold = null
  const change = backend.changePending
  backend.changePending = async (key, fn) => {
    if (hold) { const wait = hold; hold = null; await wait }
    return change(key, fn)
  }
  const slates = offlineSlates({ backend, now })
  await waitingEdit({ now, slates })
  let release
  const gate = new Promise((resolve) => { release = resolve })
  // refuse('gone') reads what waits (one pass), then writes its mark: hold its second pass, the write
  let passes = 0
  const counting = backend.changePending
  backend.changePending = async (key, fn) => {
    passes += 1
    if (passes === 2) hold = gate
    return counting(key, fn)
  }
  const gone = slates.refuse('k1', 'u1', 'gone')
  await new Promise((resolve) => setTimeout(resolve, 0))
  backend.changePending = change
  await slates.refuse('k1', 'u1', 'downloaded', { downloaded: true })
  backend.changePending = counting
  release()
  await gone
  const [kept] = await slates.waits('k1', 'u1')
  assert.equal(kept.refused.downloaded, true, 'the download stays marked')
  assert.deepEqual(await slates.waitingFor('u1'), [])
})

test('two tabs each keep their own changes; both open, and both are saved', async () => {
  const { slates, now, server } = await waitingEdit()
  await slates.keepPending({ key: 'k1', userId: 'u1', slate: slate([note('a', 'one'), note('b', 'two, tab two')]), saveBase: saveBaseOf(server), page: 'p2' })
  now.tick()
  const opened = await slates.open('k1', 'u1')
  assert.deepEqual(opened.slateBase.nodes.map(one => one.options.text), ['one, offline', 'two, tab two'])
  assert.equal(opened.takes.length, 2)
  // a save of one tab lets only its own go
  await slates.saved({ key: 'k1', userId: 'u1', slate: server, page: 'p1' })
  assert.deepEqual((await slates.waits('k1', 'u1')).map(entry => entry.page), ['p2'])
  // a page that opened with them holds them: its copy takes their place
  await slates.keepPending({ key: 'k1', userId: 'u1', slate: opened.slateBase, saveBase: opened.saveBase, page: 'p3', takes: opened.takes })
  const left = await slates.waits('k1', 'u1')
  assert.deepEqual(left.map(entry => entry.page), ['p3'])
  assert.deepEqual(left[0].slate.nodes.map(one => one.options.text), ['one, offline', 'two, tab two'])
})

test('a save made before the last changes does not clear them, whenever its answer comes', async () => {
  const now = clock()
  const { slates } = store(now)
  const { server } = await waitingEdit({ slates, now })
  await slates.saved({ key: 'k1', userId: 'u1', slate: server, at: 1000, page: 'p1' })
  assert.ok(await slates.pending('k1', 'u1'))
})

test('a session that ended: the copies go, a slate with changes waiting stays for its own person alone', async () => {
  const { slates } = await waitingEdit()
  await slates.remember({ key: 'k2', userId: 'u1', slate: twoNotes(), access: 'edit' })
  await slates.keepOnlyFor(null)
  assert.deepEqual((await slates.recent('u1')).map(entry => [entry.key, entry.unsent]), [['k1', true]])
  assert.equal(await slates.open('k1', 'u2'), null)
  assert.equal((await slates.open('k1', 'u1')).slateBase.nodes[0].options.text, 'one, offline')
  const sent = []
  await slates.flush('k1', 'u1', async args => sent.push(args.patch.changed.map(one => one.id)))
  assert.deepEqual(sent, [['a']])
})

test('a browser with no room left: copies that can be loaded again make way; with none to give, the page is told', async () => {
  const backend = memoryBackend()
  let room = 0
  const { changePending } = backend
  backend.changePending = async (key, change) => changePending(key, (all) => {
    const then = change(all)
    if (then?.put && backend.full && (room -= 1) < 0) throw new Error('QuotaExceededError')
    return then
  })
  const slates = offlineSlates({ backend, now: clock() })
  const server = twoNotes()
  for (const key of ['k1', 'k2']) await slates.remember({ key, userId: 'u1', slate: server, access: 'edit' })
  const keep = () => slates.keepPending({ key: 'k1', userId: 'u1', slate: slate([note('a', 'x')]), saveBase: saveBaseOf(server), page: 'p1', access: 'edit' })
  backend.full = true
  await assert.rejects(keep(), /Quota/)
  const { dropCopies } = backend
  backend.dropCopies = async (test) => { room = 1; return dropCopies(test) }
  assert.equal(await keep(), true)
  assert.equal(await slates.open('k2', 'u1'), null)
  assert.ok(await slates.pending('k1', 'u1'))
})

test('a guest who signs in keeps what waited on this device', async () => {
  const { slates } = await waitingEdit()
  await slates.handOver('u1', 'm1')
  assert.equal(await slates.pending('k1', 'u1'), null)
  assert.equal((await slates.pending('k1', 'm1')).slate.nodes[0].options.text, 'one, offline')
})

test('changes not saved yet are drawn on the slate as it is now, and the next save sends exactly them', async () => {
  const base = twoNotes()
  const entry = { slate: slate([note('a', 'one, offline'), note('c', 'new')]), saveBase: saveBaseOf(base) }
  const server = slate([note('a', 'one', { xPos: 99 }), note('b', 'two'), note('d', 'a teammate\'s')], { name: 'Renamed' })
  const drawn = withWaiting(server, entry)
  assert.deepEqual(drawn.nodes.map(one => [one.options.id, one.options.text, one.options.xPos]).sort(), [['a', 'one, offline', 99], ['c', 'new', 10], ['d', 'a teammate\'s', 10]])
  assert.equal(drawn.options.name, 'Renamed')
  const patch = savePatch(baseBefore(saveBaseOf(drawn), server, [entry]), drawn)
  assert.deepEqual(patch.changed.map(one => [one.id, one.paths]), [['a', ['options.text']]])
  assert.deepEqual(patch.added.map(one => one.options.id), ['c'])
  assert.deepEqual(patch.removed, ['b'])
  assert.deepEqual(patch.options, {})
})

test('the live room puts back what was there before: the person\'s change is drawn again, someone else\'s later one stays', () => {
  const base = slate([note('a', 'one'), note('b', 'two'), note('c', 'three')])
  const entry = { slate: slate([note('a', 'one, offline'), note('c', 'three, offline')]), saveBase: saveBaseOf(base) }
  const back = stillMine(slate([note('a', 'one'), note('b', 'two'), note('c', 'three by a teammate')]), [entry])
  assert.deepEqual(back.nodes.map(one => [one.options.id, one.options.text]), [['a', 'one, offline'], ['c', 'three by a teammate']])
  assert.equal(stillMine(entry.slate, [entry]), null, 'nothing was put back')
  const edited = stillMine(slate([note('a', 'one, offline'), note('b', 'two, reworded'), note('c', 'three, offline')]), [entry])
  assert.equal(edited, null, 'a deleted note someone changed since stays')
})

test('a note of this person that lay under others goes back under them, and a teammate\'s note stays where it was laid', () => {
  const ids = (one) => one && one.nodes.map((n) => n.options.id)
  const mine = slate([note('new', 'new'), note('a', 'one'), note('b', 'two')])
  const entry = { slate: mine, saveBase: saveBaseOf(twoNotes()) }
  assert.deepEqual(savePatch(entry.saveBase, mine).placed, true)
  // the room took it away, and a teammate had laid one between the two meanwhile
  const page = slate([note('a', 'one'), note('theirs', 'theirs'), note('b', 'two')])
  assert.deepEqual(ids(stillMine(page, [{ ...entry, drawn: mine }])), ['new', 'a', 'theirs', 'b'])
  // the room has it on top of all others
  const onTop = slate([...page.nodes, note('new', 'new')])
  assert.deepEqual(ids(stillMine(onTop, [entry])), ['new', 'a', 'theirs', 'b'])
  assert.equal(stillMine(stillMine(onTop, [entry]), [entry]), null, 'once')
  // two of them, between a and b: what a teammate laid first, or between the two, keeps its place among the others
  const two = { slate: slate([note('a', 'one'), note('x', 'x'), note('y', 'y'), note('b', 'two')]), saveBase: entry.saveBase }
  const room = (...named) => slate(named.map((id) => [...two.slate.nodes, note('theirs', 'theirs')].find((n) => n.options.id === id)))
  assert.deepEqual(ids(stillMine(room('theirs', 'a', 'b', 'x', 'y'), [two])), ['theirs', 'a', 'x', 'y', 'b'])
  assert.deepEqual(ids(stillMine(room('a', 'theirs', 'b', 'x', 'y'), [two])), ['a', 'x', 'y', 'theirs', 'b'])
})

test('changes that cannot be saved can be read: the words of each note added, reworded and deleted', () => {
  const base = twoNotes()
  const text = waitingAsText([{ at: 0, saveBase: saveBaseOf(base), slate: slate([note('a', 'one, offline'), note('c', 'new')]) }])
  assert.match(text, /^Plan, 1970-01-01 00:00 UTC/)
  assert.match(text, /Notes you added\n- new\n/)
  assert.match(text, /Notes you reworded\n- one, offline\n {2}\(before: one\)/)
  assert.match(text, /Notes you deleted\n- two\n/)
})

test('what the server took a while ago is not drawn again over a teammate who has since undone it', () => {
  const base = slate([note('a', 'one'), note('b', 'two')], { name: 'Plan' })
  const entry = { slate: slate([note('a', 'one, offline'), note('n', 'new')], { name: 'Plan B' }), saveBase: saveBaseOf(base) }
  // a teammate put the words, the deleted note and the name back, and deleted the note added; the room agrees with the server
  const now = slate([note('a', 'one'), note('b', 'two')], { name: 'Plan' })
  assert.equal(stillMine(now, [{ ...entry, drawn: now }]), null)
  // the same page where the server still had them before the room was joined: the room is behind
  const back = stillMine(now, [{ ...entry, drawn: entry.slate }])
  assert.deepEqual(back.nodes.map(one => [one.options.id, one.options.text]), [['a', 'one, offline'], ['n', 'new']])
  assert.equal(back.options.name, 'Plan B')
  assert.equal(stillMine(back, [{ ...entry, drawn: entry.slate }]), null, 'once: nothing is left to put back')
})

test('a note added offline that the room takes away is put back as it was drawn, unless the room says it was deleted', () => {
  const base = twoNotes()
  const entry = { slate: slate([note('a', 'one'), note('b', 'two'), note('n', 'new')]), saveBase: saveBaseOf(base) }
  const drawn = slate([note('a', 'one'), note('b', 'two'), note('n', 'new, and a teammate\'s words')])
  assert.deepEqual(stillMine(base, [{ ...entry, drawn }]).nodes.map(one => one.options.text), ['one', 'two', 'new, and a teammate\'s words'])
  assert.equal(stillMine(base, [{ ...entry, drawn }], { deleted: id => id === 'n' }), null)
})

test('an entry the server took or refused is out of reach of an earlier release, which would send it again', async () => {
  const fresh = async () => { const backend = memoryBackend(); const now = clock(); const slates = offlineSlates({ backend, now }); await waitingEdit({ slates, now }); return { backend, slates } }
  const { slates, backend } = await fresh()
  await slates.flush('k1', 'u1', async () => {})
  assert.equal(await backend.get('pending', 'k1'), undefined)
  assert.deepEqual((await backend.all('pending')).map(entry => [entry.of, Boolean(entry.sent)]), [['k1', true]])
  const other = await fresh()
  await other.slates.flush('k1', 'u1', async () => { throw failing('save-denied', 'No') })
  assert.equal(await other.backend.get('pending', 'k1'), undefined)
  assert.equal((await other.slates.waits('k1', 'u1')).length, 1)
  assert.deepEqual(await other.slates.waitingFor('u1'), ['k1'], 'Sign out asks about it')
  await other.slates.refuse('k1', 'u1', 'x', { downloaded: true })
  assert.deepEqual(await other.slates.waitingFor('u1'), [])
})

test('what the server took does not stay in this browser for more than a day, opened again or not', async () => {
  let at = 1000
  const backend = memoryBackend()
  const slates = offlineSlates({ backend, now: () => (at += 1) })
  await waitingEdit({ slates, now: { tick() {} } })
  await slates.flush('k1', 'u1', async () => {})
  await slates.keepOnlyFor('u1')
  assert.equal((await backend.all('pending')).length, 1)
  at += 25 * 60 * 60 * 1000
  await slates.keepOnlyFor('u1')
  assert.deepEqual(await backend.all('pending'), [])
})

test('any mix of notes: a page that draws what waits sends exactly that, and the server ends where it would have', () => {
  // a small seeded generator: the same slates every run
  let seed = 7
  const rnd = (n) => { seed = (seed * 48271) % 2147483647; return seed % n }
  const ids = ['a', 'b', 'c', 'd', 'e', 'f']
  const shake = (from) => {
    let notes = structuredClone(from)
    for (let i = 0; i < 4; i += 1) {
      const id = ids[rnd(ids.length)]
      const at = notes.findIndex(one => one.options.id === id)
      const what = rnd(5)
      if (at < 0) notes.splice(rnd(notes.length + 1), 0, note(id, `t${rnd(9)}`))
      else if (what === 0) notes.splice(at, 1)
      else if (what === 1) notes = [...notes.filter((_, j) => j !== at), notes[at]]
      else if (what === 2) notes[at].options.xPos = rnd(50)
      else notes[at].options.text = `t${rnd(9)}`
    }
    return notes
  }
  const asStored = list => list.map(one => [one.options.id, one.options.text, one.options.xPos]).sort()
  for (let run = 0; run < 3000; run += 1) {
    const base = slate([note('a', 'one'), note('b', 'two'), note('c', 'three')])
    const mine = { slate: slate(shake(base.nodes)), saveBase: saveBaseOf(base) }
    const server = slate(shake(base.nodes))
    const drawn = withWaiting(server, mine)
    const patch = savePatch(baseBefore(saveBaseOf(drawn), server, [mine]), drawn)
    assert.ok(validSavePatch(patch))
    assert.deepEqual(asStored(applySavePatch(server.nodes, patch)), asStored(drawn.nodes), `run ${run}`)
    // the room replays the slate from before: all that was this person's is back, and nothing more is found to do
    const settled = { ...mine, drawn }
    const after = stillMine(base, [settled]) ?? base
    for (const { id, paths, note: changed } of savePatch(mine.saveBase, mine.slate).changed)
      for (const path of paths) if (base.nodes.some(one => one.options.id === id)) assert.equal(after.nodes.find(one => one.options.id === id).options[path.slice(8)], changed.options[path.slice(8)])
    assert.equal(stillMine(after, [settled]), null, `run ${run}: settled once`)
  }
})
