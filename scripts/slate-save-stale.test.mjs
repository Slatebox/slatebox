// A canvas save from a page that is behind never overwrites notes its person did not change.
//
// The repro (app e2e app-save-path, with no relay): the owner types "Draft by the owner" and it is
// saved; the guest's page never hears of it, the guest types into another note, and the guest's
// whole-canvas save turned the owner's note back into "Draft". A page now sends what it changed
// since what it last knew the server held (slate-save-patch.mjs), and the server applies that to
// the slate as stored.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { saveNativeSlate } from '../web/app/server/methods/native-slate-save.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { ownPatch } from '../web/app/imports/api/common/heard-changes.mjs'
import { followNotes, hearing } from '../web/app/imports/api/common/came-back.mjs'
import { STOOD_MOST, whereStands } from '../web/app/server/replaced-values.mjs'
import { applySavePatch, foldIntoBase, isUnsureMarker, removedByRun, saveBaseOf, savePatch, validSavePatch, withoutLost, withoutNotes } from '../web/app/imports/api/common/slate-save-patch.mjs'

const clone = value => structuredClone(value)
const note = (id, text, extra = {}) => ({ options: { id, text, xPos: 10, yPos: 20, ...extra.options }, relationships: { associations: [] }, ...extra.top })

// A stored slate the save core really writes to: $set (dotted paths), $inc and $push applied.
function store(doc) {
  const board = clone(doc)
  const get = (at, path) => path.split('.').reduce((v, k) => v?.[k], at)
  const set = (at, path, value) => {
    const keys = path.split('.')
    const last = keys.pop()
    const parent = keys.reduce((v, k) => (v[k] ??= {}), at)
    parent[last] = value
  }
  const match = selector => Object.entries(selector).every(([key, value]) => (get(board, key) ?? null) === (value ?? null))
  const slates = {
    async findOne(selector) { return match(selector) ? clone(board) : null },
    async updateOne(selector, update) {
      if (!match(selector)) return { matchedCount: 0 }
      for (const [path, value] of Object.entries(update.$set || {})) set(board, path, clone(value))
      for (const [path, value] of Object.entries(update.$inc || {})) set(board, path, (get(board, path) ?? 0) + value)
      for (const [path, { $each, $slice }] of Object.entries(update.$push || {})) set(board, path, [...(get(board, path) || []), ...$each].slice($slice))
      return { matchedCount: 1 }
    },
    async insertOne() { throw new Error('unexpected insert') },
  }
  const saveCore = createSlateSaveCore({ slates, events: { insertOne: async () => {} } })
  const deps = {
    slates, saveCore, denied: () => new Error('denied'),
    access: { find: () => ({ toArray: async () => [{ slateId: board._id, type: 'unlisted', userId: null, accessKey: 'editkey', slateAccessPermissionId: 'EDIT' }] }) },
    guestViews: { findOne: async () => ({ _id: 'receipt' }) }, isTeamAdmin: async () => false,
    rememberInvitedEdit: async () => {}, recordGuestEdit: async () => false, now: 1700000000000,
  }
  return { board, slates, deps, save: (user, request) => saveNativeSlate(deps, user, request) }
}

const owner = { _id: 'owner' }
const guest = { _id: 'guest' }
const slateDoc = () => ({
  _id: 'slate1', userId: 'owner', shareId: 'share1', revision: 1, recentTouches: [],
  options: { name: 'Plan', isUnlisted: true, theme: 'light' },
  nodes: [note('draft', 'Draft'), note('review', 'Review'), note('ship', 'Ship')],
})
const exported = (nodes, options = { name: 'Plan', theme: 'light' }) => ({ options: { id: 'slate1', ...options }, nodes: clone(nodes) })

// A page: it loads the stored slate, edits its own copy, and saves the way saveSlateLite does.
// `follows`: it follows which notes go and come back, as this release's canvas does (false: a page of the release before).
function page(from, { follows = true } = {}) {
  let nodes = clone(from.nodes)
  let options = { name: from.options.name, theme: from.options.theme }
  let base = saveBaseOf(exported(nodes, options))
  const seen = follows ? followNotes(base.notes.keys()) : null
  return {
    // the whole slate put back by an undo, its own or one from the room, with its marker
    undo(put, marker, { own = true, ...more } = {}) {
      nodes = clone(put)
      options = { ...options, collabBaseline: marker }
      seen?.heard({ type: 'onSlateReplaced', data: { snapshot: JSON.stringify(exported(nodes, options)), ...more } }, own)
    },
    // (`own` given: the page is told of it too, as this person's or a teammate's)
    edit(id, change, own) { nodes = nodes.map(n => (n.options.id === id ? change(clone(n)) : n)); if (own !== undefined) seen?.heard({ type: 'onNodeTextChanged', data: { id } }, own) },
    add(n) { nodes.push(n); seen?.heard({ type: 'onNodeAdded', data: { id: n.options.id } }) },
    remove(id) { nodes = nodes.filter(n => n.options.id !== id); seen?.heard({ type: 'onNodeDeleted', data: { id } }) },
    reorder(ids) { nodes = ids.map(id => nodes.find(n => n.options.id === id)) },
    setOption(key, value) { options = { ...options, [key]: value } },
    unsetOption(key) { const { [key]: _gone, ...rest } = options; options = rest },
    nodes: () => nodes,
    fold(notes, removed) { foldIntoBase(base, notes, removed) },
    async save(store, user, { leaving = false } = {}) {
      const slate = exported(nodes, options)
      const back = seen?.back()
      const all = savePatch(base, slate, back?.said ? back.ids.keys() : null)
      const patch = withoutLost(all, base, seen?.lost(all?.removed ?? []) ?? [])
      if (leaving) slate.nodes = []
      await store.save(user, { slate, ...(patch && { patch }), routeKey: 'share1' })
      base = saveBaseOf(exported(nodes, options))
      seen?.saved(back, patch?.back ? new Set(patch.back.map(one => one.note.options.id)) : null)
    },
  }
}
const text = (board, id) => board.nodes.find(n => n.options.id === id)?.options.text
const ids = board => board.nodes.map(n => n.options.id)

test('repro: a page that is behind saves its own edit and leaves the note someone else changed as they left it', async () => {
  const s = store(slateDoc())
  const ownerPage = page(s.board)
  const guestPage = page(s.board)
  ownerPage.edit('draft', n => ((n.options.text = 'Draft by the owner'), n))
  await ownerPage.save(s, owner)
  assert.equal(text(s.board, 'draft'), 'Draft by the owner')
  // The guest's page never heard of it (no relay) and changes another note.
  guestPage.edit('ship', n => ((n.options.text = 'Ship by the guest'), n))
  await guestPage.save(s, guest)
  assert.equal(text(s.board, 'ship'), 'Ship by the guest')
  assert.equal(text(s.board, 'draft'), 'Draft by the owner', 'the guest\'s save does not turn the owner\'s note back')
  assert.equal(s.board.revision, 3)
})

test('the undo marker a page holds is stored with every save of that page, and another page\'s save never leaves it on', async () => {
  const s = store(slateDoc())
  const a = page(s.board)
  const b = page(s.board)
  // a's undo: the drawing now holds that replacement, and the save says so
  const marker = { id: 'slate1', t: 1700000000500, c: 7, k: 'onSlateReplaced_1' }
  a.undo(a.nodes(), marker)
  a.edit('ship', n => ((n.options.text = 'Shi'), n))
  await a.save(s, owner)
  assert.deepEqual(s.board.options.collabBaseline, marker)
  // the next edit changes a note alone: the marker is the same as before, and still there (it was taken off, and opening
  // the slate put every page back to the notes of the undo)
  a.edit('ship', n => ((n.options.text = 'Ship it'), n))
  await a.save(s, owner)
  assert.deepEqual(s.board.options.collabBaseline, marker)
  // b never saw the undo: its save takes the marker off, so the undo is replayed when the slate opens
  b.edit('review', n => ((n.options.text = 'Reviewed'), n))
  await b.save(s, guest)
  assert.equal(s.board.options.collabBaseline, null)
  assert.equal(validSavePatch({ ...savePatch(saveBaseOf(exported([])), exported([])), marker: { t: 'x' } }), false)
  assert.equal(validSavePatch({ ...savePatch(saveBaseOf(exported([])), exported([])), marker: { t: 1, $set: 1 } }), false)
})

test('a marker a page repeats does not come back once another page saved without it', async () => {
  const s = store(slateDoc())
  const a = page(s.board)
  const b = page(s.board)
  a.remove('ship')
  await a.save(s, owner)
  b.remove('ship') // b's page heard of that through the room, then lost the room
  // a's undo brings the note back
  const marker = { id: 'slate1', t: 1700000000500, c: 7, k: 'onSlateReplaced_1' }
  a.undo([...a.nodes(), note('ship', 'Ship')], marker)
  await a.save(s, owner)
  assert.deepEqual([ids(s.board), s.board.options.collabBaseline], [['draft', 'review', 'ship'], marker])
  // b never saw the undo: its save takes the note away again, and the marker off
  b.edit('review', n => ((n.options.text = 'Reviewed'), n))
  await b.save(s, guest)
  assert.deepEqual(ids(s.board), ['draft', 'review'])
  // the stored slate no longer holds the undo, so a's next save must not say it does: whoever opens the slate gets the
  // undo, and the note, from the room
  a.edit('draft', n => ((n.options.text = 'Next'), n))
  await a.save(s, owner)
  assert.equal(text(s.board, 'draft'), 'Next')
  assert.equal(s.board.options.collabBaseline, null)
  // an undo of its own after that is stored, and stays
  const later = { ...marker, t: marker.t + 5, k: 'onSlateReplaced_2' }
  a.undo(a.nodes(), later)
  await a.save(s, owner)
  a.edit('draft', n => ((n.options.text = 'Again'), n))
  await a.save(s, owner)
  assert.deepEqual(s.board.options.collabBaseline, later)
})

// The notes of slateDoc with a line from the first to the last and one back.
const line = (parentId, childId) => ({ id: `${parentId}-${childId}`, parentId, childId })
const lined = () => { const doc = slateDoc(); doc.nodes[0].relationships.associations = [line('draft', 'review')]; doc.nodes[1].relationships.associations = [line('review', 'ship')]; return doc }
const lineIds = board => board.nodes.map(n => n.relationships.associations.map(l => l.id))
const without = (p, id) => { p.remove(id); for (const n of p.nodes()) p.edit(n.options.id, m => { m.relationships.associations = m.relationships.associations.filter(l => l.childId !== id); return m }) }
const undone = { id: 'slate1', t: 1700000000500, c: 7, k: 'onSlateReplaced_1' }

test('an undo brings back a note a teammate\'s save already took off: it is stored, in its place, with its lines, and so is the marker', async () => {
  for (const leaving of [false, true]) {
    const s = store(lined())
    const a = page(s.board)
    const b = page(s.board)
    // a deletes a note, not saved yet; b hears of it and saves
    without(a, 'review')
    without(b, 'review')
    b.edit('ship', n => ((n.options.text = 'By b'), n))
    await b.save(s, guest)
    assert.deepEqual(ids(s.board), ['draft', 'ship'])
    // a's undo: its save base has the note, so has its page
    a.undo(lined().nodes, undone)
    await a.save(s, owner, { leaving })
    assert.deepEqual(ids(s.board), ['draft', 'review', 'ship'])
    assert.deepEqual(lineIds(s.board), [['draft-review'], ['review-ship'], []])
    assert.equal(text(s.board, 'ship'), 'By b')
    assert.deepEqual(s.board.options.collabBaseline, undone)
    a.edit('draft', n => ((n.options.text = 'Next'), n))
    await a.save(s, owner)
    assert.deepEqual([ids(s.board), s.board.options.collabBaseline], [['draft', 'review', 'ship'], undone])
  }
})

test('a page that only received the undo stores the note it brought back too', async () => {
  const s = store(slateDoc())
  const [a, b, c] = [page(s.board), page(s.board), page(s.board)]
  for (const p of [a, b, c]) p.remove('review')
  await a.save(s, owner)
  a.undo(slateDoc().nodes, undone)
  await a.save(s, owner)
  c.undo(slateDoc().nodes, undone)
  // b never saw the undo
  b.edit('ship', n => ((n.options.text = 'By b'), n))
  await b.save(s, guest)
  assert.deepEqual([ids(s.board), s.board.options.collabBaseline], [['draft', 'ship'], null])
  c.edit('draft', n => ((n.options.text = 'By c'), n))
  await c.save(s, guest)
  assert.deepEqual([ids(s.board), s.board.options.collabBaseline], [['draft', 'review', 'ship'], undone])
})

test('a note a teammate deleted, which the page that undoes has not heard of, stays deleted', async () => {
  const s = store(slateDoc())
  const a = page(s.board)
  const b = page(s.board)
  a.edit('draft', n => ((n.options.text = 'Typed'), n))
  await a.save(s, owner)
  b.remove('review')
  await b.save(s, guest)
  a.undo(slateDoc().nodes, undone) // (its words; the note was there all along on a's page)
  await a.save(s, owner)
  assert.deepEqual([ids(s.board), text(s.board, 'draft'), s.board.options.collabBaseline], [['draft', 'ship'], 'Draft', undone])
  // one it heard of after its undo stays deleted as well
  const again = store(slateDoc())
  const c = page(again.board)
  c.remove('review')
  c.undo(slateDoc().nodes, undone)
  c.remove('review')
  await c.save(again, owner)
  assert.deepEqual(ids(again.board), ['draft', 'ship'])
})

test('a note brought back is put back once: deleted by a teammate after that save, it stays deleted', async () => {
  const s = store(slateDoc())
  const a = page(s.board)
  a.remove('review')
  a.undo(slateDoc().nodes, undone)
  await a.save(s, owner)
  const b = page(s.board)
  b.remove('review')
  await b.save(s, guest)
  a.undo(slateDoc().nodes, { ...undone, t: undone.t + 1, k: 'onSlateReplaced_2' })
  await a.save(s, owner)
  assert.deepEqual(ids(s.board), ['draft', 'ship'])
})

test('a new marker from a page that does not say what came back goes with the next save, as it did', async () => {
  const s = store(slateDoc())
  const a = page(s.board, { follows: false })
  const b = page(s.board)
  b.remove('review')
  await b.save(s, guest)
  a.undo(slateDoc().nodes, undone)
  await a.save(s, owner)
  const kept = s.board.options.collabBaseline
  assert.ok(isUnsureMarker(kept))
  assert.deepEqual([kept.id, kept.t, kept.c], [undone.id, undone.t, undone.c], 'whoever opens the slate now is not put back')
  // a page opened on it repeats it; it goes all the same
  const c = page(s.board)
  c.setOption('collabBaseline', kept)
  c.edit('draft', n => ((n.options.text = 'By c'), n))
  await c.save(s, owner)
  assert.equal(s.board.options.collabBaseline, null)
})

test('an undo the page was not told of: it does not say what came back, so the marker goes with the next save', async () => {
  const s = store(slateDoc())
  const a = page(s.board)
  a.setOption('collabBaseline', undone) // (the drawing holds it, no event came)
  await a.save(s, owner)
  assert.ok(isUnsureMarker(s.board.options.collabBaseline))
  // one it is told of after that is stored
  const later = { ...undone, t: undone.t + 1, k: 'onSlateReplaced_2' }
  a.undo(slateDoc().nodes, later)
  await a.save(s, owner)
  assert.deepEqual(s.board.options.collabBaseline, later)
  // and the one after, again not told, is not taken for it
  a.setOption('collabBaseline', { ...undone, t: undone.t + 2, k: 'onSlateReplaced_3' })
  await a.save(s, owner)
  assert.ok(isUnsureMarker(s.board.options.collabBaseline))
})

test('the canvas hands this page\'s changes and other people\'s to what follows the notes, and its own handlers still run', async () => {
  const heard = []
  const ran = []
  const events = hearing({ onSlateChanged: async (...args) => { ran.push(args); return 'own' }, onCollaboration: async (...args) => { ran.push(args); return 'theirs' }, other: 1 }, pkg => { heard.push(pkg.type); if (pkg.fails) throw new Error('no') })
  assert.equal(await events.onSlateChanged({ type: 'onNodeDeleted' }, ['users']), 'own')
  assert.equal(await events.onCollaboration({ type: 'onSlateReplaced' }), 'theirs')
  assert.deepEqual(heard, ['onNodeDeleted', 'onSlateReplaced'])
  const { warn } = console
  console.warn = () => {}
  try { assert.equal(await events.onCollaboration({ type: 'x', fails: true }), 'theirs') } finally { console.warn = warn }
  assert.deepEqual(ran, [[{ type: 'onNodeDeleted' }, ['users']], [{ type: 'onSlateReplaced' }], [{ type: 'x', fails: true }]])
  assert.equal(events.other, 1)
  // the canvas is made with them
  const canvas = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.match(canvas, /createSlate\(\s*sBase,\s*hearing\(events, cameBack\.heard\),/)
  assert.match(canvas, /\n    followSlate\(slate\.current, cameBack\)\n/)
})

test('an undo heard before its marker is there is named by the save that has it; what came back without one is not kept for later', () => {
  const follow = followNotes(['a', 'b'])
  const snapshot = ids => ({ type: 'onSlateReplaced', data: { snapshot: { nodes: ids.map(id => note(id, id)) } } })
  follow.heard({ type: 'onNodeDeleted', data: { id: 'b' } })
  follow.heard(snapshot(['a', 'b']))
  const early = follow.back()
  assert.deepEqual([[...early.ids.keys()], early.said], [['b'], true])
  follow.saved(early, null) // (no marker in that save)
  assert.deepEqual([[...follow.back().ids.keys()], follow.back().said], [['b'], true])
  follow.saved(follow.back(), new Set(['b']))
  assert.deepEqual([[...follow.back().ids.keys()], follow.back().said], [[], false])
  // deleted and drawn again by itself: the save that follows holds it
  follow.heard({ type: 'onNodeDeleted', data: { id: 'a' } })
  follow.heard({ type: 'onNodeAdded', data: { id: 'a' } })
  follow.saved(follow.back(), null)
  assert.deepEqual([...follow.back().ids.keys()], [])
})

test('a note an agent saved that a page from before 3D takes off every screen with its undo stays stored, whatever the others do next', async (t) => {
  const marker = { id: 'slate1', t: 2000, c: 7, k: 'old' }
  const line = { id: 'l', parentId: 'draft', childId: 'agent' }
  // the agent's run: stored, and drawn and folded into the base of the page that is open
  const start = () => {
    const s = store(slateDoc())
    const mine = page(s.board)
    const run = [{ ...note('draft', 'Draft'), relationships: { associations: [line] } }, note('review', 'Review'), note('ship', 'Ship'), note('agent', 'By the agent')]
    s.board.nodes = clone(run)
    mine.edit('draft', () => clone(run[0]))
    mine.add(run[3])
    mine.fold([run[0], run[3]], [])
    return { s, mine }
  }
  const before = slateDoc().nodes // (the older page never had the note, nor the line to it)
  const stored = (s) => [ids(s.board), s.board.nodes[0].relationships.associations.map(({ id }) => id)]
  const there = [['draft', 'review', 'ship', 'agent'], ['l']]
  for (const [name, more] of [['no list', {}], ['a list that is not whole', { removed: ['agent'], removedInFull: false }], ['a list that names another', { removed: ['other'] }]]) await t.test(name, async () => {
    const { s, mine } = start()
    mine.undo(before, marker, { own: false, ...more })
    mine.edit('review', (n) => ({ ...n, options: { ...n.options, text: 'Reviewed' } }))
    await mine.save(s, owner)
    assert.deepEqual(stored(s), there)
    assert.equal(text(s.board, 'review'), 'Reviewed')
    assert.deepEqual(s.board.options.collabBaseline, marker, 'so whoever opens the slate has the note, and does not draw that undo over it')
    // its own undo, and one more save
    mine.undo(before, { ...marker, t: 3000, k: 'own' }, { did: { added: [], removed: [], changed: [{ id: 'review', keys: ['text'], lines: [] }] } })
    await mine.save(s, owner)
    assert.deepEqual(stored(s), there)
    assert.equal(text(s.board, 'review'), 'Review')
  })
  await t.test('undone before the page saved', async () => {
    const { s, mine } = start()
    mine.undo(before, marker, { own: false })
    mine.undo(before, { ...marker, t: 3000, k: 'own' }, { did: { added: [], removed: [], changed: [] } })
    await mine.save(s, owner)
    assert.deepEqual(stored(s), there)
  })
  await t.test('with a line this person drew from the same note', async () => {
    const { s, mine } = start()
    mine.undo(before, marker, { own: false })
    mine.edit('draft', (n) => ({ ...n, relationships: { associations: [{ id: 'new', parentId: 'draft', childId: 'ship' }] } }))
    await mine.save(s, owner)
    assert.deepEqual([stored(s)[0], stored(s)[1].sort()], [there[0], ['l', 'new']])
  })
})

test('a note somebody did take away goes with the next save of any page that saw it go', async (t) => {
  const marker = { id: 'slate1', t: 2000, c: 7, k: 'new' }
  const without = slateDoc().nodes.slice(0, 2)
  for (const [name, more] of [['an undo that says so', { did: { removed: ['ship'] } }], ['a whole list', { removed: ['ship'], removedInFull: true }], ['this person\'s own', { own: true, removed: ['ship'] }]]) await t.test(name, async () => {
    const s = store(slateDoc())
    const mine = page(s.board)
    mine.undo(without, marker, { own: false, ...more })
    await mine.save(s, owner)
    assert.deepEqual(ids(s.board), ['draft', 'review'])
  })
  await t.test('deleted before an older page\'s undo, or once it was back', async () => {
    const s = store(slateDoc())
    const mine = page(s.board)
    mine.remove('ship')
    mine.undo(without, marker, { own: false })
    mine.undo(without.slice(0, 1), { ...marker, t: 2500 }, { own: false })
    mine.add(note('review', 'Review'))
    mine.remove('review')
    await mine.save(s, owner)
    assert.deepEqual(ids(s.board), ['draft'])
  })
})

// The page whose undo it is had the note once and lacks it since (an agent took it away, somebody's save brought it back): it still
// names it as gone, though its step did not take it.
test('a note only in the list of what is gone of a teammate\'s undo, not in what that undo did: no save takes it away', async (t) => {
  const marker = { id: 'slate1', t: 2000, c: 7, k: 'new' }
  const without = slateDoc().nodes.slice(0, 2)
  const list = { own: false, removed: ['ship'], removedInFull: true, did: { added: [], removed: [], changed: [{ id: 'draft', keys: ['text'], lines: [] }] } }
  const start = async (own) => {
    const s = store(slateDoc()), mine = page(s.board)
    if (own !== null) mine.edit('ship', (n) => ({ ...n, options: { ...n.options, text: 'Shipped' } }), own)
    await mine.save(s, owner)
    return { s, mine }
  }
  for (const [name, own, says] of [['she wrote on it', true, 'Shipped'], ['a teammate did', false, 'Shipped']]) await t.test(name, async () => {
    const { s, mine } = await start(own)
    mine.undo(without, marker, list)
    mine.edit('review', (n) => ({ ...n, options: { ...n.options, text: 'Reviewed' } }))
    await mine.save(s, owner)
    assert.deepEqual([ids(s.board), text(s.board, 'ship'), text(s.board, 'review')], [['draft', 'review', 'ship'], says, 'Reviewed'])
    await mine.save(s, owner)
    assert.deepEqual(ids(s.board), ['draft', 'review', 'ship'])
  })
  await t.test('she put it back by an undo of hers', async () => {
    const s = store(slateDoc()), mine = page(s.board)
    mine.remove('ship')
    await mine.save(s, owner)
    mine.undo(slateDoc().nodes, { ...marker, t: 1500, k: 'back' }, { did: { added: ['ship'], removed: [], changed: [] } })
    await mine.save(s, owner)
    mine.undo(without, marker, list)
    await mine.save(s, owner)
    assert.deepEqual(ids(s.board), ['draft', 'review', 'ship'])
  })
  await t.test('she did, deleted it, and only an older undo brought it back: it goes', async () => {
    const { s, mine } = await start(true)
    mine.remove('ship')
    await mine.save(s, owner)
    mine.undo(slateDoc().nodes, { ...marker, t: 1500, k: 'old' }, { ...list, removed: [] })
    await mine.save(s, owner)
    mine.undo(without, marker, list)
    await mine.save(s, owner)
    assert.deepEqual(ids(s.board), ['draft', 'review'])
  })
  await t.test('nobody did: it goes, as whoever took it away meant', async () => {
    const { s, mine } = await start(null)
    mine.undo(without, marker, { ...list, did: { ...list.did, changed: [{ id: 'ship', keys: ['text'], lines: [] }] } })
    await mine.save(s, owner)
    assert.deepEqual(ids(s.board), ['draft', 'review'])
  })
  for (const [name, take] of [['the undo itself took it away', (mine) => mine.undo(without, marker, { ...list, did: { removed: ['ship'] } })], ['deleted after that', (mine) => { mine.remove('ship'); mine.undo(without, marker, list) }]]) await t.test(name, async () => {
    const { s, mine } = await start(true)
    take(mine)
    await mine.save(s, owner)
    assert.deepEqual(ids(s.board), ['draft', 'review'])
  })
})

test('what came back is checked like the rest of a patch', () => {
  const empty = savePatch(saveBaseOf(exported([])), exported([]))
  const one = { note: note('x', 'X'), after: null, lines: [{ on: 'y', line: line('y', 'x') }] }
  assert.equal(validSavePatch({ ...empty, back: [one] }), true)
  for (const back of [null, {}, [null], [{ ...one, note: {} }], [{ ...one, after: 5 }], [{ ...one, lines: null }], [{ ...one, lines: [{ on: 5, line: {} }] }], [{ ...one, lines: [{ on: 'y', line: [] }] }]])
    assert.equal(validSavePatch({ ...empty, back }), false, JSON.stringify(back))
})

test('a page that repeats an older undo\'s marker does not keep a later one another page stored', async () => {
  const s = store(slateDoc())
  const a = page(s.board)
  const b = page(s.board)
  a.undo(a.nodes(), undone)
  await a.save(s, owner)
  const later = { ...undone, t: undone.t + 5, k: 'onSlateReplaced_2' }
  b.undo(b.nodes(), later)
  await b.save(s, guest)
  assert.deepEqual(s.board.options.collabBaseline, later)
  // a never heard of b's undo
  a.edit('draft', n => ((n.options.text = 'Next'), n))
  await a.save(s, owner)
  assert.equal(s.board.options.collabBaseline, null)
})

test('a marker of another slate, or one that is not a marker, is not stored, and the rest of the save is', async () => {
  for (const marker of [{ id: 'slate2', t: 5, c: 1, k: 'x' }, { t: 5, c: 1 }, { id: 'slate1', t: 'soon' }, { id: 'slate1', t: 1e300, c: 0, k: 'x' }, { id: 'slate1', t: 1700000000000.5, c: 0, k: 'x' }, { id: 'slate1', t: 1700000000000 + 2 * 366 * 864e5, c: 0, k: 'x' }, 'x', 5]) {
    const s = store(slateDoc())
    const a = page(s.board)
    a.setOption('collabBaseline', marker)
    for (const words of ['one', 'two']) {
      a.edit('ship', n => ((n.options.text = words), n))
      await a.save(s, owner)
      assert.equal(text(s.board, 'ship'), words)
      assert.equal(s.board.options.collabBaseline, null)
    }
  }
})

test('only the properties a page changed are written: a move on one page and a retype on another both stay', async () => {
  const s = store(slateDoc())
  const a = page(s.board)
  const b = page(s.board)
  a.edit('review', n => ((n.options.xPos = 400), n))
  await a.save(s, owner)
  b.edit('review', n => ((n.options.text = 'Review, retyped'), n))
  await b.save(s, guest)
  const review = s.board.nodes.find(n => n.options.id === 'review')
  assert.equal(review.options.xPos, 400)
  assert.equal(review.options.text, 'Review, retyped')
})

test('a behind page keeps notes others added, removes only what it removed, and adds its own', async () => {
  const s = store(slateDoc())
  const a = page(s.board)
  const b = page(s.board)
  a.add(note('qa', 'QA by the owner'))
  await a.save(s, owner)
  b.remove('review')
  b.add(note('docs', 'Docs by the guest'))
  await b.save(s, guest)
  assert.deepEqual(ids(s.board), ['draft', 'ship', 'qa', 'docs'])
  assert.equal(text(s.board, 'qa'), 'QA by the owner')
})

test('a note someone removed that a behind page then changed is kept as that page has it: nothing written is lost', async () => {
  const s = store(slateDoc())
  const a = page(s.board)
  const b = page(s.board)
  a.remove('ship')
  await a.save(s, owner)
  b.edit('ship', n => ((n.options.text = 'Ship, still wanted'), n))
  await b.save(s, guest)
  assert.equal(text(s.board, 'ship'), 'Ship, still wanted')
})

test('a new order is the page\'s for the notes it knows; notes added by others since keep their place after them', async () => {
  const s = store(slateDoc())
  const a = page(s.board)
  const b = page(s.board)
  a.add(note('qa', 'QA'))
  await a.save(s, owner)
  b.reorder(['ship', 'draft', 'review'])
  await b.save(s, guest)
  assert.deepEqual(ids(s.board), ['ship', 'draft', 'review', 'qa'])
})

test('a behind page writes only the settings it changed', async () => {
  const s = store(slateDoc())
  const a = page(s.board)
  const b = page(s.board)
  a.setOption('name', 'Plan, renamed by the owner')
  await a.save(s, owner)
  b.setOption('theme', 'dark')
  b.edit('draft', n => ((n.options.text = 'Draft by the guest'), n))
  await b.save(s, guest)
  assert.equal(s.board.options.name, 'Plan, renamed by the owner')
  assert.equal(s.board.options.theme, 'dark')
})

test('a setting the page took away is taken away where it is stored (a style removed, its original used up)', async () => {
  const s = store(slateDoc())
  const a = page(s.board)
  a.setOption('style', { id: 'neon', v: 4 })
  a.setOption('styleOriginal', { v: 1, nodes: [], options: {} })
  await a.save(s, owner)
  assert.deepEqual(s.board.options.style, { id: 'neon', v: 4 })
  a.unsetOption('style')
  a.unsetOption('styleOriginal')
  await a.save(s, owner)
  // Stored as none (null): a reload wears no style and keeps no original, and the room is not told otherwise.
  assert.equal(s.board.options.style ?? null, null)
  assert.equal(s.board.options.styleOriginal ?? null, null)
  assert.equal(s.board.options.name, 'Plan')
})

test('a run the page drew (not made) is folded into its base, so its next save does not write those words back', async () => {
  const s = store(slateDoc())
  const p = page(s.board)
  // An agent run saved on the server and drawn on this page; the owner then changes that note again.
  const run = note('review', 'Review by the agent')
  s.board.nodes = s.board.nodes.map(n => (n.options.id === 'review' ? clone(run) : n))
  p.edit('review', () => clone(run))
  p.fold([run])
  s.board.nodes = s.board.nodes.map(n => (n.options.id === 'review' ? note('review', 'Review by the owner, later') : n))
  p.edit('draft', n => ((n.options.text = 'Draft by the guest'), n))
  await p.save(s, guest)
  assert.equal(text(s.board, 'review'), 'Review by the owner, later')
  assert.equal(text(s.board, 'draft'), 'Draft by the guest')
})

test('a page with nothing to patch from (a previous release, or notes it cannot name) saves its whole slate as before', async () => {
  const s = store(slateDoc())
  await s.save(owner, { slate: exported([note('draft', 'Only note')]), routeKey: 'share1' })
  assert.deepEqual(ids(s.board), ['draft'])
  assert.equal(savePatch(saveBaseOf(exported([note('a', 'A')])), exported([{ options: { text: 'no id' } }])), null)
})

test('a patch that is not the shape a page makes is refused, and nothing is written', async () => {
  const s = store(slateDoc())
  const slate = exported(s.board.nodes)
  for (const patch of [
    { v: 2, changed: [], added: [], removed: [], order: null, options: {} },
    { v: 1, changed: [{ id: 'draft', paths: ['$where'], note: note('draft', 'x') }], added: [], removed: [], order: null, options: {} },
    { v: 1, changed: [{ id: 'draft', paths: ['options.text'], note: note('other', 'x') }], added: [], removed: [], order: null, options: {} },
    { v: 1, changed: [], added: [{ options: {} }], removed: [], order: null, options: {} },
    { v: 1, changed: [], added: [], removed: [], order: null, options: { 'a.b': 1 } },
  ]) {
    assert.equal(validSavePatch(patch), false, JSON.stringify(patch))
    await assert.rejects(() => s.save(owner, { slate, patch, routeKey: 'share1' }), /denied/)
  }
  assert.equal(s.board.revision, 1)
})

test('the patch round-trips: applying a page\'s patch to its own base gives the page', () => {
  const before = exported([note('a', 'A'), note('b', 'B'), note('c', 'C')])
  const after = exported([note('c', 'C2'), note('a', 'A', { options: { color: 'red' } }), note('d', 'D')])
  const patch = savePatch(saveBaseOf(before), after)
  assert.ok(validSavePatch(patch))
  assert.deepEqual(applySavePatch(before.nodes, patch), after.nodes)
})

test('a note a run took away and the person\'s undo brought back is saved, on its page too', async () => {
  const s = store(slateDoc())
  const p = page(s.board)
  const before = clone(p.nodes())
  // An agent's removal is kept: the server saves it, and the page draws the run.
  s.board.nodes = s.board.nodes.filter(n => n.options.id !== 'ship')
  p.remove('ship')
  p.fold([], removedByRun({ operations: [{ kind: 'delete_nodes', target: { ids: ['ship'] } }] }, before, p.nodes()))
  p.add(before.find(n => n.options.id === 'ship')) // Undo, before the page saved anything itself
  await p.save(s, owner)
  assert.equal(text(s.board, 'ship'), before.find(n => n.options.id === 'ship').options.text)
})

test('a run is taken to have removed what it names, and never a note the person took away meanwhile', () => {
  const [sheet, head, mine] = [note('sheet', ''), note('head', 'Hello', { options: { pageId: 'sheet' } }), note('mine', 'Mine')]
  const plan = target => ({ operations: [{ kind: 'update_nodes', target: {} }, { kind: 'delete_nodes', target }] })
  assert.deepEqual(removedByRun(plan({ ids: ['sheet'] }), [sheet, head, mine], []), ['sheet', 'head'])
  assert.deepEqual(removedByRun(plan({ ids: ['sheet'] }), [sheet, head, mine], [sheet, head, mine]), [])
  assert.deepEqual(removedByRun(plan({ textIncludes: 'M' }), [sheet, head, mine], [sheet, head]), ['mine'])
  assert.deepEqual(removedByRun({ operations: [{ kind: 'update_nodes' }] }, [mine], []), [])
})

test('a stroke a run tidied into a shape: Undo brings the stroke back, and it is saved in the shape\'s place', async () => {
  const s = store(slateDoc())
  s.board.nodes.push(note('stroke', ''))
  const p = page(s.board)
  const before = clone(p.nodes())
  const shape = note('shape', '')
  s.board.nodes = [...s.board.nodes.filter(n => n.options.id !== 'stroke'), clone(shape)]
  p.remove('stroke')
  p.add(clone(shape))
  p.fold([shape], removedByRun({ operations: [{ kind: 'tidy_ink', target: { ids: ['stroke'] }, ids: ['shape'] }] }, before, p.nodes()))
  p.remove('shape') // Undo
  p.add(before.find(n => n.options.id === 'stroke'))
  await p.save(s, owner)
  assert.deepEqual(s.board.nodes.map(n => n.options.id).filter(id => ['stroke', 'shape'].includes(id)), ['stroke'])
})

test('a first save makes a private slate at its own address, with the settings a save holds', async () => {
  const made = []
  const user = { _id: 'kid', orgId: 'school', classroom: { role: 'student' } }
  const options = {
    id: 'mine', shareId: 'other', name: 'My slate', background: '#fff', isPublic: true, isUnlisted: true, isPrivate: false,
    url_name: 'name', accessKey: 'key', userId: 'kid', orgId: 'school', allowCopy: false, up: { shareId: 'above' }, level: 'Code', startTalk: { v: 1, state: 'built' },
  }
  await saveNativeSlate({
    slates: { findOne: async () => null }, access: { findOne: async () => null }, denied: () => new Error('denied'), now: 5,
    saveCore: { create: async ({ row }) => { made.push(row); return { created: true } } },
  }, user, { slate: { shareId: 'share', nodes: [], options } })
  assert.equal(made.length, 1)
  assert.equal(made[0].shareId, 'share')
  assert.deepEqual(made[0].options, { name: 'My slate', background: '#fff', id: 'mine', shareId: 'share', isPrivate: true, isUnlisted: false, isPublic: false })
})

test('what someone else changed on the page of a save is taken only where the slate holds what it was, and the answer says what stayed', async () => {
  // Ben's page shows a teammate's words, changed from 'Review'; he moves a note himself.
  const patch = () => {
    const nodes = clone(slateDoc().nodes)
    nodes[1].options.text = 'By a teammate'
    nodes[2].options.xPos = 90
    return { ...savePatch(saveBaseOf(exported(slateDoc().nodes)), exported(nodes)), where: [{ id: 'review', path: 'options.text', was: ['"Review"'] }] }
  }
  const request = () => ({ slate: { shareId: 'share1', nodes: [], options: { id: 'slate1' } }, patch: patch() })
  const words = (board) => [board.nodes[1].options.text, board.nodes[2].options.xPos]
  const free = store(slateDoc())
  assert.equal((await free.save(owner, request())).stood, undefined)
  assert.deepEqual(words(free.board), ['By a teammate', 90])
  // an agent's words are stored between this save's reading of the slate and its writing: it reads again, and leaves them
  const busy = store(slateDoc())
  const write = busy.slates.updateOne
  let tries = 0
  busy.slates.updateOne = async (...given) => {
    tries += 1
    if (tries > 1) return write(...given)
    busy.board.nodes[1].options.text = 'By an agent'
    busy.board.revision += 1
    return { matchedCount: 0 }
  }
  const answer = await busy.save(owner, request())
  assert.ok(tries > 1)
  assert.deepEqual(answer.stood, [{ id: 'review', path: 'options.text', value: '"By an agent"' }])
  assert.deepEqual(words(busy.board), ['By an agent', 90])
})

test('the answer to a save says only what the slate holds where that save writes, and nothing of what no page decides', async () => {
  const asked = [
    ...['startTalk', 'up', 'accessKey', 'userId', 'learn', 'creationBrief', 'theme'].map((path) => ({ id: null, path, was: [] })),
    { id: 'draft', path: 'options.text', was: [] }, { id: 'review', path: '*', was: [] }, { id: 'ship', path: 'options.xPos', was: [] },
  ]
  const doc = slateDoc()
  Object.assign(doc.options, { startTalk: { v: 1, state: 'built', words: 'the owner only' }, up: { shareId: 'above' }, accessKey: 'secret', learn: { course: 'c' }, creationBrief: 'typed by the owner' })
  for (const settings of [{}, { startTalk: { v: 1 }, up: null, accessKey: 'x', userId: 'guest', learn: null }]) {
    const { board, save } = store(doc)
    const before = clone(board.options)
    const nodes = clone(doc.nodes)
    nodes[2].options.xPos = 90
    const patch = { ...savePatch(saveBaseOf(exported(doc.nodes)), exported(nodes)), where: asked }
    Object.assign(patch.options, settings)
    const answer = await save(owner, { slate: { shareId: 'share1', nodes: [], options: { id: 'slate1' } }, patch })
    assert.deepEqual(answer.stood, [{ id: 'ship', path: 'options.xPos', value: '10' }])
    for (const key of Object.keys(before)) assert.deepEqual(board.options[key], before[key], key)
  }
})

test("a note deleted meanwhile: a teammate's older change of it leaves it deleted, this person's own brings it back whole, and the answer says which", async () => {
  for (const own of [false, true]) {
    const { board, save } = store({ ...slateDoc(), nodes: slateDoc().nodes.filter((one) => one.options.id !== 'review') })
    const nodes = clone(slateDoc().nodes)
    nodes[1].options.text = 'By a teammate'
    if (own) nodes[1].options.xPos = 70
    nodes[2].options.xPos = 90
    const patch = { ...savePatch(saveBaseOf(exported(slateDoc().nodes)), exported(nodes)), where: [{ id: 'review', path: 'options.text', was: ['"Review"'] }] }
    const answer = await save(owner, { slate: { shareId: 'share1', nodes: [], options: { id: 'slate1' } }, patch })
    assert.deepEqual(board.nodes.map((one) => one.options.id).sort(), own ? ['draft', 'review', 'ship'] : ['draft', 'ship'])
    assert.deepEqual(answer.stood, own ? undefined : [{ id: 'review', path: '*', value: 'null' }])
    if (own) assert.deepEqual(board.nodes.find((one) => one.options.id === 'review').options, nodes[1].options)
  }
})

test('the answer to a save names each thing once, whatever it is asked, and is never larger than its limit; what it leaves unsaid stays too', () => {
  const empty = { v: 1, changed: [], added: [], removed: [], order: null, options: {} }
  const long = 'x'.repeat(STOOD_MOST / 2)
  const again = (one) => Array.from({ length: 500 }, () => one)
  for (const [patch, current] of [
    [{ ...empty, options: { description: 'z' }, where: again({ id: null, path: 'description', was: ['"y"'] }) }, { nodes: [], options: { description: long } }],
    [{ ...empty, added: [note('big', 'z')], where: again({ id: 'big', path: '*', was: [] }) }, { nodes: [note('big', long)] }],
    [{ ...empty, changed: [{ id: 'big', paths: ['options.text'], note: note('big', 'z') }], where: again({ id: 'big', path: 'options.text', was: ['"y"'] }) }, { nodes: [note('big', long)] }],
    [{ ...empty, changed: [{ id: 'big', paths: ['options.text'], note: note('big', 'z') }], where: again({ id: 'big', path: 'options.text', was: ['"y"'] }) }, { nodes: [] }],
  ]) {
    assert.ok(validSavePatch(patch))
    assert.equal(whereStands(patch, current).stood.length, 1)
  }
  const nodes = Array.from({ length: 50 }, (_, i) => note(`n${i}`, long))
  const patch = { ...empty, changed: nodes.map(({ options: { id } }) => ({ id, paths: ['options.text'], note: note(id, 'z') })), where: nodes.map(({ options: { id } }) => ({ id, path: 'options.text', was: ['"y"'] })) }
  const { stood, without } = whereStands(patch, { nodes })
  assert.ok(stood.some((one) => one.value) && JSON.stringify(stood).length < STOOD_MOST * 1.1)
  // (what did not fit is named all the same)
  assert.deepEqual(stood.map((one) => one.id), nodes.map((one) => one.options.id))
  assert.ok(stood.every((one) => (one.cut === true) !== (typeof one.value === 'string')))
  assert.deepEqual(without(patch).changed, [])
})

test('each note is read once, however much is asked of it', () => {
  let reads = 0
  const big = note('big', 'x')
  Object.defineProperty(big.options, 'text', { enumerable: true, get() { reads += 1; return 'stored' } })
  const keys = Array.from({ length: 150 }, (_, i) => `options.k${i}`)
  const patch = { changed: [{ id: 'big', paths: keys, note: note('big', 'z') }], added: [], removed: [], options: {}, where: keys.map((path) => ({ id: 'big', path, was: ['1'] })) }
  whereStands(patch, { nodes: [big] })
  assert.ok(reads > 0 && reads < 5, `${reads} times`)
})

test('the answer names the revision a save was stored as only where it was', async () => {
  const { board, save } = store(slateDoc())
  const change = (text) => exported(board.nodes.map((one) => (one.options.id === 'draft' ? note('draft', text) : one)))
  const base = saveBaseOf({ options: board.options, nodes: board.nodes })
  const send = (slate, saveId) => save(owner, { slate, patch: savePatch(base, slate), hasLocalEdit: true, saveId, asksRevision: true, knows: 1 })
  const at = board.revision ?? 0
  const hers = change('Ana')
  const first = await send(hers, 'one-save-of-hers')
  assert.deepEqual([first.revision, 'own' in first], [at + 1, false])
  const ship = exported(board.nodes.map((one) => (one.options.id === 'ship' ? note('ship', 'Ben') : one)))
  await save(owner, { slate: ship, patch: savePatch(saveBaseOf({ options: board.options, nodes: board.nodes }), ship), hasLocalEdit: true, saveId: 'one-save-of-his' })
  const [again, idle] = [await send(hers, 'one-save-of-hers'), await send(hers, 'another-save-of-hers')]
  assert.deepEqual([again.revision, again.own], [at + 2, at + 1])
  assert.deepEqual([idle.revision, idle.own], [at + 2, null])
})

// What a save says its page knew of the words it goes over, and what the server makes of it.
test('words a save goes over that its page did not know are named in the answer, and the slate as it was goes to who keeps it', async () => {
  const { shortOf } = await import('../web/app/imports/api/common/slate-save-patch.mjs')
  const known = (text) => shortOf(JSON.stringify(text))
  const played = async ({ knew, mine = 'Ana', before = 'Ben', by = { _id: 'ben' }, failing = false, late = false, ids = ['draft'] }) => {
    const { board, deps, save } = store({ ...slateDoc(), options: { ...slateDoc().options, isUnlisted: true } })
    const kept = []
    deps.keepFor = (...args) => { kept.push(args); if (failing) return Promise.reject(new Error('disk')); return Promise.resolve(late ? new Promise(() => {}) : ids) }
    const base = saveBaseOf({ options: board.options, nodes: board.nodes })
    const change = (text) => exported(board.nodes.map((one) => (one.options.id === 'draft' ? note('draft', text) : one)))
    const theirs = change(before)
    await save(by, { slate: theirs, patch: savePatch(base, theirs), routeKey: 'editkey', hasLocalEdit: true, saveId: 'one-save-of-theirs' })
    kept.length = 0
    const hers = change(mine)
    const answer = await save(owner, { slate: hers, patch: savePatch(base, hers), hasLocalEdit: true, saveId: 'one-save-of-hers', asksRevision: true, knows: 1, ...(knew && { knew }) })
    return { answer, kept, text: board.nodes[0].options.text }
  }
  const unseen = await played({ knew: [['draft', [known('Draft')]]] })
  assert.equal(unseen.text, 'Ana')
  assert.deepEqual(unseen.answer.overKept, ['draft'])
  for (const how of [{ ids: [] }, { failing: true }, { late: true }]) { const { answer, text } = await played({ knew: [['draft', [known('Draft')]]], ...how }); assert.deepEqual([text, answer.over.length, answer.overKept], ['Ana', 1, undefined], JSON.stringify(how)) } // eslint-disable-line no-await-in-loop
  assert.deepEqual(unseen.answer.over.map(({ options }) => [options.id, options.text]), [['draft', 'Ben']])
  assert.deepEqual(unseen.kept.map(([slate, ids, saver]) => [slate.nodes[0].options.text, ids, saver]), [['Ben', ['draft'], 'owner']])
  for (const [what, how] of Object.entries({
    'she had read them': { knew: [['draft', [known('Ben')]]] },
    'an older page, which says nothing': {},
    'something else than a list': { knew: 'draft' },
    'a list of something else': { knew: [['draft', 'Draft'], null, 7] },
    'another note': { knew: [['ship', [known('Ship')]]] },
    'her own': { knew: [['draft', [known('Draft')]]], by: owner },
  })) {
    const { answer, kept, text } = await played(how) // eslint-disable-line no-await-in-loop
    assert.deepEqual([text, answer?.over ?? [], kept], ['Ana', [], []], what)
  }
})

test('a line drawn from a note that is stored without any, while another note went from the page by itself: the save says the line, and not the note that went', () => {
  const at = (id, relationships) => ({ options: { id, text: id, xPos: 0, yPos: 0 }, ...(relationships && { relationships }) })
  const line = { id: 1, parentId: 'a', childId: 'b' }
  const base = saveBaseOf({ options: {}, nodes: [at('a'), at('b'), at('gone')] })
  const all = savePatch(base, { options: {}, nodes: [at('a', { associations: [line] }), at('b')] })
  const patch = withoutLost(all, base, ['gone'])
  assert.deepEqual([patch.changed.map(({ id, paths, note }) => [id, paths, note.relationships.associations]), patch.removed], [[['a', ['relationships'], [line]]], []])
})

test('a teammate\'s change goes over what this page\'s own saves put there meanwhile, on their way or taken; never over anybody else\'s', async () => {
  const { overOwn } = await import('../web/app/imports/api/common/slate-save-patch.mjs')
  const note = (text) => ({ options: { id: 'a', text }, relationships: { associations: [] } })
  const patch = (text, where) => ({ changed: [{ id: 'a', paths: ['options.text'], note: note(text) }], added: [], removed: [], options: {}, ...(where && { where }) })
  const theirs = [{ id: 'a', path: 'options.text', was: ['"first"'] }, { id: 'b', path: '*', was: [] }]
  const [over, whole] = overOwn(theirs, [patch('mine'), patch('mine, longer')])
  assert.deepEqual([over.was, whole], [['"first"', '"mine"', '"mine, longer"'], theirs[1]])
  assert.equal(overOwn(theirs, Array.from({ length: 9 }, (_, i) => patch(`mine ${i}`)))[0].was.length, 5)
  assert.equal(overOwn(theirs, [])[0], theirs[0])
  // the page was away: only where nobody named it since, but for this person's own saves
  const touch = (revision, savesBy) => ({ revision, properties: [['a', 'options.text']], fields: [], savesBy })
  const stands = (by, stored = 'mine') => whereStands(patch('theirs', [{ ...over, unnamed: true, since: 1 }]), { revision: 2, nodes: [note(stored)], recentTouches: [touch(1, 'ana'), touch(2, by)] }, 'me').stood.length
  assert.deepEqual([stands('me'), stands('ana'), stands('me', 'something newer')], [0, 1, 1])
  // (and what others saved before this person's own last save of it is no doubt either)
  const [theirsFirst, theirsLast] = [['ana', 'me'], ['me', 'ana']].map((names) => whereStands(patch('theirs', [{ ...over, unnamed: true, since: 1 }]), { revision: 3, nodes: [note('mine')], recentTouches: [touch(1, 'ana'), ...names.map((name, i) => touch(i + 2, name))] }, 'me').stood.length)
  assert.deepEqual([theirsFirst, theirsLast], [0, 1])
})
test('the same writing sent once more says so, and what this page had put there; the server takes it over words its writer had read too, and over nothing else', async () => {
  const { ownWhere } = await import('../web/app/imports/api/common/slate-save-patch.mjs')
  const note = (text) => ({ options: { id: 'a', text }, relationships: { associations: [] } })
  const patch = (text, where) => ({ changed: [{ id: 'a', paths: ['options.text'], note: note(text) }], added: [], removed: [], options: {}, ...(where && { where }) })
  const base = saveBaseOf({ nodes: [note('first')], options: {} })
  const own = [{ id: 'a', path: 'options.text', was: ['"first"'], own: true }]
  const [again] = ownWhere(patch('mine'), base, [patch('mine')])
  assert.deepEqual(again, { id: 'a', path: 'options.text', was: ['"first"', '"mine"'], own: true, again: true })
  assert.equal(ownWhere(patch('mine'), base, [patch('mine', own)])[0].again, undefined, 'an undo sent once more is held to what it took back')
  const stands = (one, read) => whereStands(patch('mine', [one]), { revision: 1, nodes: [note('somebody else')], recentTouches: [] }, 'me', false, () => read).stood.length
  assert.deepEqual([stands(again, true), stands(again, false), stands({ ...again, again: undefined }, true)], [0, 1, 1])
  assert.deepEqual(ownWhere(patch('first'), base, [patch('mine')]), [{ id: 'a', path: 'options.text', was: ['"first"', '"mine"'], own: true }], 'back to what was there')
  assert.deepEqual(ownWhere(patch('mine'), base, [patch('mine'), patch('mine, longer')])[0].was, ['"first"', '"mine"', '"mine, longer"'])
})
test('the same writing sent once more, through the whole save: over a teammate\'s stored words its writer had read, never over words they had not', async () => {
  const { printOf } = await import('../web/app/imports/api/common/word-times.mjs')
  const { ownWhere } = await import('../web/app/imports/api/common/slate-save-patch.mjs')
  const played = async (heard) => {
    const { board, save } = store(slateDoc())
    const base = saveBaseOf({ options: board.options, nodes: board.nodes })
    const change = (text) => exported(slateDoc().nodes.map((one) => (one.options.id === 'draft' ? note('draft', text) : one)))
    const [hers, theirs] = [change('Ana'), change('Ben')]
    const first = savePatch(base, hers)
    const says = (at, had) => ({ draft: { at, heard: had, over: printOf('Draft') } })
    // (Ana's first save is never answered; Ben's page, which had not read hers, stores his words over them; hers sends the same words once more)
    await save(owner, { slate: hers, patch: first, hasLocalEdit: true, saveId: 'one-save-of-hers', wordsAt: says([1699999999300, 1], []) })
    await save({ _id: 'ben' }, { slate: theirs, patch: savePatch(base, theirs), routeKey: 'editkey', hasLocalEdit: true, saveId: 'one-save-of-theirs', wordsAt: says([1699999999200, 2], []) })
    assert.equal(board.nodes[0].options.text, 'Ben')
    const again = savePatch(base, hers)
    const answer = await save(owner, { slate: hers, patch: { ...again, where: ownWhere(again, base, [first]) }, hasLocalEdit: true, saveId: 'the-same-once-more', asksRevision: true, wordsAt: says([1699999999300, 1], heard) })
    return [board.nodes[0].options.text, answer.stood ?? []]
  }
  assert.deepEqual(await played([[2, 1699999999200]]), ['Ana', []])
  assert.deepEqual(await played([]), ['Ben', [{ id: 'draft', path: 'options.text', value: '"Ben"' }]])
})

test('notes a Redo or an Undo brings back lie where they lay, not on top: an infographic\'s page stays behind its lines', async () => {
  const s = store(slateDoc())
  const p = page(s.board)
  // an infographic's page and card, kept at the very back; taken back by Undo, then brought again by Redo
  const all = [note('ig-1-frame', ''), note('ig-1-card', ''), ...clone(p.nodes()), note('ig-1-dot', '1')]
  p.undo(p.nodes(), { id: 'm1', t: 1, c: 'a' })
  await p.save(s, owner)
  p.undo(all, { id: 'm2', t: 2, c: 'a' })
  await p.save(s, owner)
  assert.deepEqual(ids(s.board), ['ig-1-frame', 'ig-1-card', 'draft', 'review', 'ship', 'ig-1-dot'])
  // a note taken away from the middle, saved, and brought back; someone else's note meanwhile is kept, on top
  const before = clone(p.nodes())
  p.remove('review')
  await p.save(s, owner)
  s.board.nodes.push(note('theirs', 'Theirs'))
  p.undo(before, { id: 'm3', t: 3, c: 'a' })
  await p.save(s, owner)
  assert.deepEqual(ids(s.board), ['ig-1-frame', 'ig-1-card', 'draft', 'review', 'ship', 'ig-1-dot', 'theirs'])
})

test('a note brought back takes its place among the notes as they are stored now: nobody else\'s order is put back', async () => {
  const cases = [
    ['a teammate sent ship to the back', (b) => { b.nodes.reverse() }, 'review', ['ship', 'draft', 'review']],
    ['an infographic was kept meanwhile', (b) => { b.nodes.unshift(note('ig-9-frame', ''), note('ig-9-card', '')); b.nodes.push(note('ig-9-dot', '1')) }, 'review', ['ig-9-frame', 'ig-9-card', 'draft', 'review', 'ship', 'ig-9-dot']],
    ['the lowest one: right under the note above it', (b) => { b.nodes.unshift(note('ig-9-frame', '')) }, 'draft', ['ig-9-frame', 'draft', 'review', 'ship']],
    ['the note it lay on is gone', (b) => { b.nodes = b.nodes.filter((one) => one.options.id !== 'draft') }, 'review', ['review', 'ship']],
    ['nobody did anything', () => {}, 'review', ['draft', 'review', 'ship']],
  ]
  for (const [label, theirs, one, stored] of cases) {
    const s = store(slateDoc())
    const p = page(s.board)
    const before = clone(p.nodes())
    p.remove(one)
    await p.save(s, owner)
    theirs(s.board)
    p.undo(before, { id: 'm9', t: 1, c: 'a' })
    await p.save(s, owner)
    assert.deepEqual(ids(s.board), stored, label)
  }
})

test('a save sent again because its answer was lost does not put a note back under what a teammate laid it on since', () => {
  const base = exported([note('a', 'A'), note('b', 'B')])
  const under = savePatch(saveBaseOf(base), exported([note('new', 'N'), note('a', 'A'), note('b', 'B')]))
  const stored = applySavePatch(base.nodes, under)
  assert.deepEqual(stored.map((one) => one.options.id), ['new', 'a', 'b'])
  const brought = [stored[1], stored[2], stored[0]]
  assert.deepEqual(applySavePatch(brought, under).map((one) => one.options.id), ['a', 'b', 'new'])
})

test('a note added on top says no order, and one placed under others says it only while it is the page\'s own to add', () => {
  const base = exported([note('a', 'A'), note('b', 'B')])
  const top = savePatch(saveBaseOf(base), exported([note('a', 'A'), note('b', 'B'), note('new', 'N')]))
  assert.deepEqual([top.order, 'placed' in top], [null, false])
  const under = savePatch(saveBaseOf(base), exported([note('new', 'N'), note('a', 'A'), note('b', 'B')]))
  assert.deepEqual([under.order, under.placed], [['new', 'a', 'b'], true])
  assert.ok(validSavePatch(under))
  // drawn by someone else in the room: nothing of it is this page's, so its save says nothing at all
  assert.deepEqual([ownPatch(under, { notes: ['new'], paths: [] }).added, ownPatch(under, { notes: ['new'], paths: [] }).order], [[], null])
  assert.deepEqual(ownPatch(under, { notes: [], paths: [] }).order, ['new', 'a', 'b'])
  assert.equal(withoutNotes(under, saveBaseOf(base), new Set(['new'])).order, null)
  // an order this page did change is said either way
  const both = savePatch(saveBaseOf(base), exported([note('b', 'B'), note('new', 'N'), note('a', 'A')]))
  assert.deepEqual([both.placed, ownPatch(both, { notes: ['new'], paths: [] }).order], [undefined, ['b', 'new', 'a']])
})
