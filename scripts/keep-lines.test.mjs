// Saves keep a slate's lines (web/app/imports/api/common/keep-lines.mjs): a page whose engine has no load guard opens a
// slate it can't draw a note of without its lines, and its next save would remove them for everyone.
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { saveNativeSlate } from '../web/app/server/methods/native-slate-save.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { saveBaseOf, savePatch } from '../web/app/imports/api/common/slate-save-patch.mjs'
import { LOAD_GUARD, hasLoadGuard, keepLines } from '../web/app/imports/api/common/keep-lines.mjs'
import { linesKeptBy, memoryBackend, offlineSlates, withKeptLines } from '../web/app/imports/api/common/offline-slates.mjs'

linesKeptBy(keepLines) // (as the canvas does, offlineCanvas.js)

const clone = value => structuredClone(value)
const line = (parentId, childId, extra = {}) => ({ id: `${parentId}-${childId}`, parentId, childId, ...extra })
const note = (id, lines = [], options = {}) => ({ options: { id, text: id, xPos: 10, yPos: 20, backgroundColor: '#ffffff', ...options }, relationships: { associations: lines } })
const BAD = { backgroundColor: 'rgb(1 2 3)' } // (the engine before the guard can't read it)

// A stored slate the save core really writes to, as slate-save-stale.test.mjs has it.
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
  let writes = 0
  const slates = {
    async findOne(selector) { return match(selector) ? clone(board) : null },
    async updateOne(selector, update) {
      if (!match(selector)) return { matchedCount: 0 }
      if (update.$inc?.revision) writes += 1
      for (const [path, value] of Object.entries(update.$set || {})) set(board, path, clone(value))
      for (const [path, value] of Object.entries(update.$inc || {})) set(board, path, (get(board, path) ?? 0) + value)
      for (const [path, { $each, $slice }] of Object.entries(update.$push || {})) set(board, path, [...(get(board, path) || []), ...$each].slice($slice))
      return { matchedCount: 1 }
    },
    async insertOne() { throw new Error('unexpected insert') },
  }
  const saveCore = createSlateSaveCore({ slates, events: { insertOne: async () => {}, find: () => ({ toArray: async () => [] }) } })
  const deps = {
    slates, saveCore, denied: () => new Error('denied'),
    access: { find: () => ({ toArray: async () => [] }) },
    guestViews: { findOne: async () => null }, slateAdmin: async () => false,
    rememberInvitedEdit: async () => {}, recordGuestEdit: async () => false, now: 1700000000000,
  }
  return { board, writes: () => writes, save: request => saveNativeSlate(deps, { _id: 'owner' }, request) }
}

const slateDoc = nodes => ({ _id: 's1', userId: 'owner', shareId: 'share1', revision: 1, recentTouches: [], options: { name: 'Plan', isPrivate: true }, nodes })
const exported = nodes => ({ options: { id: 's1', name: 'Plan' }, shareId: 'share1', nodes: clone(nodes) })
const withoutLines = nodes => nodes.map(one => ({ ...one, relationships: { associations: [] } }))
const linesOf = board => Object.fromEntries(board.nodes.map(one => [one.options.id, one.relationships.associations.map(l => l.id)]))

// A page that loaded `stored`, changed it with `edit`, and saves what it changed (saveSlateLite).
function saveFrom(stored, edit, extra = {}) {
  const base = saveBaseOf(exported(stored))
  const page = exported(edit(clone(stored)))
  const patch = savePatch(base, page)
  return { slate: page, ...(patch && { patch }), ...extra }
}

const chain = (bad = BAD) => [
  note('a', [line('a', 'b'), line('a', 'c')], bad),
  note('b', [line('b', 'c')]),
  note('c'),
]

async function logged(run) {
  const lines = []
  const warn = console.warn
  console.warn = (...args) => { lines.push(args.join(' ')) }
  try { return { result: await run(), lines } } finally { console.warn = warn }
}

test('a page without the guard keeps the stored lines when its save would remove them all', async () => {
  const { board, save } = store(slateDoc(chain()))
  const { result, lines } = await logged(() => save(saveFrom(board.nodes, withoutLines)))
  assert.equal(result, 1700000000000) // (the answer a save gets)
  assert.deepEqual(linesOf(board), { a: ['a-b', 'a-c'], b: ['b-c'], c: [] })
  assert.deepEqual(lines, ["Saves keep a slate's lines: s1"])
})

test('the value it cannot draw only in this save counts too, looked at before the save cleans it', async () => {
  const { board, save } = store(slateDoc(chain({})))
  await logged(() => save(saveFrom(board.nodes, nodes => withoutLines(nodes).map(one => (one.options.id === 'b' ? { ...one, options: { ...one.options, ...BAD } } : one)))))
  assert.deepEqual(linesOf(board), { a: ['a-b', 'a-c'], b: ['b-c'], c: [] })
  // (everything else of the save is stored: the color, as the save stores it)
  assert.notEqual(board.nodes.find(one => one.options.id === 'b').options.backgroundColor, '#ffffff')
})

test('a whole slate, sent without a patch, and a leave save keep them too', async () => {
  for (const extra of [{}, { hasLocalEdit: true, saveId: 'leave-1', kept: true }]) {
    const { board, save } = store(slateDoc(chain()))
    await logged(() => save({ slate: exported(withoutLines(board.nodes)), ...extra }))
    assert.deepEqual(linesOf(board), { a: ['a-b', 'a-c'], b: ['b-c'], c: [] })
  }
})

test('a value cleaned in the store since, which the page still holds, counts too, in a leave save as well', async () => {
  for (const leaving of [false, true]) {
    const s = store(slateDoc(chain()))
    const request = saveFrom(chain(), nodes => withoutLines(nodes))
    s.board.nodes[0].options.backgroundColor = '#010203' // (a teammate's save or an agent's cleaned it)
    if (leaving) request.slate.nodes = []
    await logged(() => s.save(request))
    assert.deepEqual(linesOf(s.board), { a: ['a-b', 'a-c'], b: ['b-c'], c: [] })
  }
})

test('lines deleted as the page closes stay deleted when its page can draw every note', async () => {
  const deleted = nodes => nodes.map(one => (one.options.id === 'a' ? { ...one, relationships: { associations: [] } } : one))
  for (const [undrawn, left] of [[false, []], [true, ['a-b', 'a-c']], [undefined, ['a-b', 'a-c']]]) {
    const s = store(slateDoc(chain({})))
    const request = saveFrom(chain({}), deleted, undrawn === undefined ? {} : { undrawn })
    request.slate.nodes = []
    await logged(() => s.save(request))
    assert.deepEqual(linesOf(s.board).a, left, `undrawn: ${undrawn}`)
  }
  // what the store holds still counts, whatever the page says
  const s = store(slateDoc(chain()))
  const request = saveFrom(chain(), deleted, { undrawn: false })
  request.slate.nodes = []
  await logged(() => s.save(request))
  assert.deepEqual(linesOf(s.board).a, ['a-b', 'a-c'])
})

test('the same save sent twice is stored once and logged once', async () => {
  const { board, save, writes } = store(slateDoc(chain()))
  const request = saveFrom(board.nodes, nodes => withoutLines(nodes).map(one => (one.options.id === 'c' ? { ...one, options: { ...one.options, text: 'new words' } } : one)), { saveId: 'twice', kept: true })
  const { lines } = await logged(async () => { await save(clone(request)); await save(clone(request)) })
  assert.equal(writes(), 1)
  assert.deepEqual(lines, ["Saves keep a slate's lines: s1"])
  assert.deepEqual(linesOf(board), { a: ['a-b', 'a-c'], b: ['b-c'], c: [] })
})

test('new words, a move and an added note in the same save are all stored', async () => {
  const { board, save } = store(slateDoc(chain()))
  await logged(() => save(saveFrom(board.nodes, nodes => [
    ...withoutLines(nodes).map((one) => {
      if (one.options.id === 'a') return { ...one, options: { ...one.options, text: 'Reworded' } }
      if (one.options.id === 'b') return { ...one, options: { ...one.options, xPos: 400 } }
      return one
    }),
    note('d'),
  ])))
  const by = id => board.nodes.find(one => one.options.id === id)
  assert.equal(by('a').options.text, 'Reworded')
  assert.equal(by('b').options.xPos, 400)
  assert.ok(by('d'))
  assert.deepEqual(linesOf(board), { a: ['a-b', 'a-c'], b: ['b-c'], c: [], d: [] })
})

test("a line a teammate drew after this page's last save stays, and so does one this page draws now", async () => {
  const loaded = chain()
  const { board, save } = store(slateDoc(chain()))
  board.nodes.find(one => one.options.id === 'c').relationships.associations.push(line('c', 'a')) // (a teammate's, meanwhile)
  await logged(() => save(saveFrom(loaded, nodes => withoutLines(nodes))))
  assert.deepEqual(linesOf(board), { a: ['a-b', 'a-c'], b: ['b-c'], c: ['c-a'] })

  const second = store(slateDoc(chain()))
  await logged(() => second.save({ slate: exported(withoutLines(second.board.nodes).map(one => (one.options.id === 'b' ? { ...one, relationships: { associations: [line('b', 'a')] } } : one))) }))
  assert.deepEqual(linesOf(second.board), { a: ['a-b', 'a-c'], b: ['b-c', 'b-a'], c: [] })
})

test('a note deleted in the same save takes its lines with it, the others stay', async () => {
  const nodes = [...chain(), note('d', [line('d', 'a'), line('d', 'b')])]
  const { board, save } = store(slateDoc(nodes))
  await logged(() => save(saveFrom(board.nodes, all => withoutLines(all).filter(one => one.options.id !== 'c'))))
  assert.deepEqual(linesOf(board), { a: ['a-b'], b: [], d: ['d-a', 'd-b'] })
})

test('a line with a free end needs only its own note', () => {
  const stored = [note('a', [line('a', '__free_1', { targetPoint: { x: 1, y: 2 } }), line('a', 'b')], BAD), note('b')]
  assert.deepEqual(keepLines(stored, withoutLines(stored)).map(one => one.relationships.associations.length), [2, 0])
})

test('nothing is held back from a page with the guard, a slate it can draw, or a save that does not remove every line', async () => {
  const cases = {
    'the page has the guard': [chain(), withoutLines, { loadGuard: LOAD_GUARD }],
    'a later guard': [chain(), withoutLines, { loadGuard: 2 }],
    'every note can be drawn': [chain({}), withoutLines, {}],
    'one line of several removed': [chain(), nodes => nodes.map(one => (one.options.id === 'b' ? { ...one, relationships: { associations: [] } } : one)), {}],
    'only one line on the slate': [[note('a', [line('a', 'b')], BAD), note('b')], withoutLines, {}],
    'all notes deleted': [chain(), () => [], {}],
    'all but one note deleted': [chain(), nodes => withoutLines(nodes).filter(one => one.options.id === 'a'), {}],
  }
  for (const [name, [nodes, edit, extra]] of Object.entries(cases)) {
    const plain = store(slateDoc(clone(nodes)))
    const request = saveFrom(plain.board.nodes, edit, extra)
    const { result, lines } = await logged(() => plain.save(clone(request)))
    assert.equal(result, 1700000000000, name)
    assert.deepEqual(lines, [], name)
    assert.deepEqual(plain.board.nodes.map(one => one.relationships.associations), edit(clone(nodes)).map(one => one.relationships.associations), name)
  }
})

test('a marker that is no number of at least 1 is no guard', async () => {
  for (const loadGuard of ['1', 0, 0.5, null, true, Number.NaN, Number.POSITIVE_INFINITY, { v: 1 }]) {
    assert.equal(hasLoadGuard(loadGuard), false, String(loadGuard))
    const { board, save } = store(slateDoc(chain()))
    await logged(() => save(saveFrom(board.nodes, withoutLines, { loadGuard })))
    assert.deepEqual(linesOf(board), { a: ['a-b', 'a-c'], b: ['b-c'], c: [] }, String(loadGuard))
  }
})

test('ordinary saves of slates it can draw are stored and answered exactly as with the guard', async () => {
  let seed = 7
  const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648 }
  const pick = list => list[Math.floor(random() * list.length)]
  for (let round = 0; round < 400; round += 1) {
    const count = 2 + Math.floor(random() * 6)
    const ids = Array.from({ length: count }, (_, i) => `n${i}`)
    const nodes = ids.map(id => note(id, ids.filter(other => other !== id && random() < 0.3).map(other => line(id, other)), { backgroundColor: pick(['#fff', 'red', 'rgba(1,2,3,0.5)', 'rgb(1,2,3)']) }))
    const edit = all => all
      .filter(() => random() > 0.15)
      .map(one => (random() < 0.5 ? { ...one, relationships: { associations: random() < 0.5 ? [] : one.relationships.associations } } : { ...one, options: { ...one.options, text: `t${round}` } }))
    const doc = slateDoc(nodes)
    const sent = saveFrom(doc.nodes, edit)
    const old = store(doc)
    const now = store(doc)
    const a = await logged(() => old.save({ ...clone(sent), loadGuard: LOAD_GUARD }))
    const b = await logged(() => now.save(clone(sent)))
    assert.deepEqual(b.result, a.result)
    assert.deepEqual(b.lines, [])
    assert.deepEqual(now.board.nodes, old.board.nodes)
  }
})

test('changes an old page kept are neither sent nor drawn before the canvas has handed the rule in, and stay as they were', async () => {
  const backend = memoryBackend()
  const device = offlineSlates({ backend })
  const stored = chain()
  const base = saveBaseOf(exported(stored))
  await device.remember({ key: 'share1', userId: 'u1', slate: exported(stored), access: 'edit' })
  await device.keepPending({ key: 'share1', userId: 'u1', slate: exported(withoutLines(stored)), saveBase: base, access: 'edit' })
  const before = JSON.stringify(await backend.all('pending'))
  linesKeptBy(null)
  try {
    const sent = []
    for (const look of [() => device.flush('share1', 'u1', async (args) => { sent.push(args) }), () => device.open('share1', 'u1'), () => device.pending('share1', 'u1'),
      () => device.waits('share1', 'u1'), () => device.refuse('share1', 'u1', 'gone')]) await assert.rejects(look, /wait for the canvas/)
    assert.deepEqual(sent, [], 'nothing went out without its lines')
    assert.equal(JSON.stringify(await backend.all('pending')), before, 'what waits is untouched')
    // sign-out still finds that something waits, and My slates lists it
    assert.deepEqual(await device.waitingFor('u1'), ['share1'])
    assert.equal((await device.recent('u1'))[0].unsent, true)
    // changes to a slate that had no line have none to lose
    const plain = saveBaseOf(exported(withoutLines(stored)))
    const entry = { slate: exported(withoutLines(stored)), saveBase: plain }
    assert.equal(withKeptLines(entry), entry)
  } finally { linesKeptBy(keepLines) }
  const sent = []
  await device.flush('share1', 'u1', async (args) => { sent.push(args) })
  assert.deepEqual(Object.fromEntries(sent[0].slate.nodes.map(one => [one.options.id, one.relationships.associations.length])), { a: 2, b: 1, c: 0 })
})

test('the canvas hands the rule in as it loads, and only it opens or sends what waits', () => {
  const read = (path) => readFileSync(new URL(`../web/app/imports/${path}`, import.meta.url), 'utf8')
  assert.match(read('api/client/offlineCanvas.js'), /^linesKeptBy\(keepLines\)$/m)
  const app = new URL('../web/app/imports/', import.meta.url)
  const callers = readdirSync(app, { recursive: true }).filter((path) => /\.(m?js|jsx)$/.test(path)).filter((path) => /deviceSlates\s*\??\.(open|pending|flush|refuse|waits)\(/.test(read(path)))
  assert.deepEqual(callers, ['api/client/offlineCanvas.js'])
})

test('changes an old page kept offline go on with their lines; a new page sends its own marker', async () => {
  const backend = memoryBackend()
  const device = offlineSlates({ backend })
  const stored = chain()
  const base = saveBaseOf(exported(stored))
  await device.remember({ key: 'share1', userId: 'u1', slate: exported(stored), access: 'edit' })
  // the old page lost the lines, and the person wrote new words
  const lost = exported(withoutLines(stored).map(one => (one.options.id === 'c' ? { ...one, options: { ...one.options, text: 'offline words' } } : one)))
  await device.keepPending({ key: 'share1', userId: 'u1', slate: lost, saveBase: base, access: 'edit' })
  const opened = await device.open('share1', 'u1')
  assert.deepEqual(Object.fromEntries(opened.slateBase.nodes.map(one => [one.options.id, one.relationships.associations.length])), { a: 2, b: 1, c: 0 })
  assert.equal(opened.slateBase.nodes.find(one => one.options.id === 'c').options.text, 'offline words')
  const sent = []
  await device.flush('share1', 'u1', async (args) => { sent.push(args) })
  assert.equal(sent.length, 1)
  assert.equal('loadGuard' in sent[0], false)
  assert.equal(savePatch(base, sent[0].slate).changed.map(one => one.paths).flat().includes('relationships'), false)

  // a page with the guard keeps its marker with what it keeps, and that is sent with it
  const other = offlineSlates({ backend: memoryBackend() })
  await other.remember({ key: 'share1', userId: 'u1', slate: exported(stored), access: 'edit' })
  await other.keepPending({ key: 'share1', userId: 'u1', slate: exported(withoutLines(stored)), saveBase: base, access: 'edit', loadGuard: LOAD_GUARD })
  const theirs = []
  await other.flush('share1', 'u1', async (args) => { theirs.push(args) })
  assert.equal(theirs[0].loadGuard, LOAD_GUARD)
  assert.deepEqual(theirs[0].slate.nodes.map(one => one.relationships.associations.length), [0, 0, 0])
})

test('an entry with nothing to keep is the same entry', () => {
  const entry = { slate: exported(chain({})), saveBase: saveBaseOf(exported(chain({}))) }
  assert.equal(withKeptLines(entry), entry)
  assert.equal(withKeptLines({ ...entry, loadGuard: 1 }).slate, entry.slate)
})
