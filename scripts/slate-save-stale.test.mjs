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
import { followNotes, hearing } from '../web/app/imports/api/common/came-back.mjs'
import { applySavePatch, foldIntoBase, isUnsureMarker, removedByRun, saveBaseOf, savePatch, validSavePatch, withoutLost } from '../web/app/imports/api/common/slate-save-patch.mjs'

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
  return { board, save: (user, request) => saveNativeSlate(deps, user, request) }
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
    edit(id, change) { nodes = nodes.map(n => (n.options.id === id ? change(clone(n)) : n)) },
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
