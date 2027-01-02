// A saved drawing stands on every open page before anybody is told that it does. On 2026-12-31 the chat said "29 notes drawn" over an empty
// slate: the plan the server handed out named one line twice, the page's engine refused all of it, and nothing looked again. The listener
// (ui/components/SlateOperationListener.jsx), the page's save, drawStored.mjs and standsHere.mjs are the app's own, and so is the engine's
// applying of a plan with what it refuses; the canvas and the server's answers are played here.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import test, { beforeEach } from 'node:test'

const APP = new URL('../web/app/imports/', import.meta.url).href
const world = globalThis.__stands = { observer: null, runs: [], call: null, draw: null, connected: true }
const RUNS = 'export const SlateOperationRuns = { find: ({ revision }) => ({ fetch: () => globalThis.__stands.runs.filter((run) => run.revision === revision), observe(observer) { globalThis.__stands.observer = observer; return { stop() {} } } }) }'
const STANDINS = {
  react: 'export default { useMemo: (make) => make(), useCallback: (one) => one, useRef: (current) => ({ current }), useEffect: (run) => { run() } }',
  'meteor/meteor': `const w = globalThis.__stands
    export const Meteor = { user: () => ({ _id: 'ana' }), userId: () => 'ana', settings: { public: {} }, Error, status: () => ({ connected: w.connected }), subscribe: () => ({ stop() {} }), callAsync: async (...asked) => w.call(...asked) }`,
  '../../api/common/models': RUNS, '../common/models': RUNS,
  '../../api/client/executeSlateOperations': 'export default (request) => globalThis.__stands.draw(request)',
  './connectionWatch': 'export const trackSave = (promise) => promise',
  './offlineDevice': 'export const getOpenPage = () => null',
  './letInAgain': 'export const letInAgain = async () => false',
}
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(APP)) {
      if (STANDINS[specifier]) return { url: `stands:${specifier}`, shortCircuit: true }
      if (specifier.startsWith('.') && !/\.\w+$/.test(specifier)) {
        const url = new URL(`${specifier}.js`, context.parentURL)
        if (existsSync(fileURLToPath(url))) return { url: url.href, format: 'module', shortCircuit: true }
      }
    }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url.startsWith('stands:')) return { format: 'module', source: STANDINS[url.slice(7)], shortCircuit: true }
    if (url.endsWith('SlateOperationListener.jsx')) return { format: 'module', source: readFileSync(new URL(url), 'utf8'), shortCircuit: true }
    return next(url, context)
  },
})
const { applyPlanToJSON } = await import(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('slateboxjs/operations'))
const { default: SlateOperationListener } = await import('../web/app/imports/ui/components/SlateOperationListener.jsx')
const { drewChange, exportForSave, leaveSaveOf, rememberSaveBase } = await import('../web/app/imports/api/client/saveSlateLite.js')
const { savePatch } = await import('../web/app/imports/api/common/slate-save-patch.mjs')
const { showingPreview } = await import('../web/app/imports/api/common/conversation-preview.mjs')
const { withStored } = await import('../web/app/imports/api/client/drawStored.mjs')
const { standsHere } = await import('../web/app/imports/api/client/standsHere.mjs')
const { ownRunsDrawn, partDrawn, runsDrawn } = await import('../web/app/imports/api/client/keptElsewhere.mjs')
const { expectOwnRuns } = await import('../web/app/imports/api/client/ownRuns.mjs')
const { keptReply } = await import('../web/app/imports/api/common/chat-words.mjs')

const copy = (value) => structuredClone(value)
const wait = (ms) => new Promise((done) => { setTimeout(done, ms) })
const until = async (met) => { for (let i = 0; i < 400; i += 1) { if (met()) return; await wait(10) } assert.fail(`never came: ${met}`) }
const add = (id, x) => ({ kind: 'add_nodes', count: 1, shape: 'rectangle', ids: [id], text: `Note ${id}`, x, y: 0, width: 100, height: 50 })
const NAMES = ['a', 'b', 'c']
const asked = () => ({ message: 'Drew it.', operations: [...NAMES.map((id, i) => add(id, i * 200)), { kind: 'connect_nodes', from: { ids: ['a'] }, to: { ids: ['b', 'c'] } }] })
/** The plan as the server handed it out on 2026-12-31: a line of it named twice. */
const twice = (plan) => ({ ...plan, operations: plan.operations.map((one) => (one.kind === 'connect_nodes' ? { ...one, ids: [...one.ids, one.ids[0]] } : one)) })

let slate, server, reports, calls
/** A page with `notes` open, and the slate as the server has it. */
function open(notes = []) {
  const steps = []
  const stored = server = { revision: 1, options: { id: 's1', name: 'Plan' }, nodes: copy(notes), reads: true }
  let page = { options: { id: 's1', name: 'Plan' }, nodes: copy(notes) }
  const nodeOf = (note) => ({ id: note.options.id, options: note.options, relationships: { associations: note.relationships.associations } })
  slate = { shareId: 'board', options: page.options, steps, saved: () => page, set: (next) => { page = next },
    exportJSON: () => JSON.stringify({ options: page.options, shareId: 'board', nodes: page.nodes }),
    nodes: { get allNodes() { return page.nodes.map(nodeOf) }, one: (id) => { const found = page.nodes.find((one) => one.options.id === id); return found && nodeOf(found) } },
    ownStep: async (draw) => { steps.push('own'); return draw() }, othersChange: async (draw) => { steps.push('others'); return draw() }, whenBuilt: () => null,
    invoker: { onSlateReplaced: async ({ data }) => { page = { ...page, nodes: JSON.parse(data.snapshot).nodes } } } }
  rememberSaveBase(slate)
  reports = []; calls = []
  world.runs = []; world.connected = true
  world.draw = async ({ plan, onDraw, as }) => {
    const next = applyPlanToJSON({ options: page.options, nodes: copy(page.nodes) }, plan, { replay: true }).slate // (throws for one it refuses, before anything is drawn)
    onDraw?.()
    steps.push(as)
    page = { ...page, nodes: next.nodes }
  }
  world.call = (name, given) => {
    calls.push(name)
    if (given?.landing) { reports.push(given.landing); return null }
    if (!stored.reads) throw new Error('away')
    return { slateBase: { revision: stored.revision, options: stored.options, nodes: copy(stored.nodes) } }
  }
  SlateOperationListener({ slate, revision: 1, reopen: async () => world.call('open', {}), onBehind: () => { slate.behind = true } })
}
/** The server saves a plan. → its run, as every open page is sent it */
function save(plan) {
  const out = applyPlanToJSON({ options: server.options, nodes: server.nodes }, plan)
  server.nodes = out.slate.nodes; server.revision += 1
  return { _id: `run-${server.revision}`, slateShareId: 'board', revision: server.revision, plan: out.materializedPlan }
}
const send = (run) => { world.runs.push(run); world.observer.added(run) }
const here = () => slate.saved().nodes.map(({ options }) => options.id)
const lines = () => slate.saved().nodes.flatMap(({ relationships }) => relationships.associations.map(({ id }) => id))
const unsaved = () => savePatch(slate.saveBase, exportForSave(slate))
const nothingToSave = () => { const patch = unsaved(); assert.deepEqual([patch.removed, patch.added, patch.changed], [[], [], []]) }
const lands = (more = {}) => standsHere({ shareId: 'board', slate, kept: { revisions: [2], nativeConversationRevision: 1 }, ids: NAMES, lines: 2, ms: 120, ...more })
const { warn, error } = console
beforeEach(() => { console.warn = () => {}; console.error = () => {} })
test.after(() => { console.warn = warn; console.error = error })

test('an edit the engine refuses is drawn from the slate as it is stored, on the page of whoever asked and on a teammate\'s', async () => {
  for (const own of [true, false]) {
    open([{ options: { id: 'old', text: 'Mine', xPos: 900, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } }])
    let preview = 'up'
    showingPreview(slate, NAMES.map((id) => `preview-${id}`), () => { preview = here().length === 1 ? 'down' : 'late' })
    const run = save(asked()), refused = { ...run, plan: twice(run.plan) }
    assert.throws(() => applyPlanToJSON({ options: {}, nodes: [] }, refused.plan, { replay: true }), /different connector ids/)
    if (own) expectOwnRuns(slate, Promise.resolve({ revisions: [run.revision] }), (kept) => kept.revisions)
    send(refused)
    await until(() => here().length === 4 && reports.length)
    assert.deepEqual(here().sort(), ['a', 'b', 'c', 'old'])
    assert.equal(new Set(lines()).size, 2)
    assert.deepEqual(slate.steps, [own ? 'own' : 'others'], 'one step: its person can undo their own, nobody else\'s')
    assert.equal(preview, 'down', 'what showed it stood until it was drawn')
    assert.deepEqual(reports.map(({ how, end, notes, here: at }) => [how, end, notes, at]), [['refused', 'drawn', 3, 3]])
    await until(() => slate.saveBase.notes.has('c'))
    nothingToSave()
    // the edits after it are drawn as ever
    send(save({ message: 'More', operations: [add('d', 700)] }))
    await until(() => here().includes('d'))
  }
})

test('... what this page\'s person changed meanwhile, and a note they took away, stay as they have them', () => {
  const note = (id, text) => ({ options: { id, text, xPos: 0, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } })
  open([note('mine', 'Before'), note('gone', 'Away'), note('theirs', 'Before'), note('old', 'Old')])
  slate.set({ ...slate.saved(), nodes: [note('mine', 'My words'), note('theirs', 'Before'), note('old', 'Old')] })
  const plan = { operations: [{ kind: 'update_nodes', target: { ids: ['mine', 'theirs', 'gone'] }, changes: { text: 'Agent' } }, { kind: 'delete_nodes', target: { ids: ['old'] } }, add('new', 0)] }
  const doc = withStored({ here: exportForSave(slate), stored: { options: {}, nodes: [note('mine', 'Agent'), note('gone', 'Agent'), note('theirs', 'Agent'), note('new', 'New')] }, base: slate.saveBase, plan })
  assert.deepEqual(doc.nodes.map(({ options }) => [options.id, options.text]), [['mine', 'My words'], ['theirs', 'Agent'], ['new', 'New']])
  assert.equal(withStored({ here: doc, stored: { options: {}, nodes: doc.nodes }, base: slate.saveBase, plan: { operations: [] } }), null, 'nothing lacks: nothing is drawn again')
})

test('... and when the slate can\'t be read either, the page says that it is behind instead of nothing', async () => {
  open()
  server.reads = false
  const { setTimeout: later } = globalThis
  globalThis.setTimeout = (run, ms, ...rest) => later(run, Math.min(ms, 20), ...rest)
  try {
    const run = save(asked())
    send({ ...run, plan: twice(run.plan) })
    await until(() => slate.behind)
  } finally { globalThis.setTimeout = later }
  assert.deepEqual(reports.map(({ how, end }) => [how, end]), [['refused', 'failed']])
})

test('landed and drawn as it should be: nothing more is asked, nothing is counted', async () => {
  open()
  const run = save(asked()), there = lands()
  await wait(40); send(run)
  assert.deepEqual(await there, { notes: 3, lines: 2 })
  assert.deepEqual([calls, reports], [[], []])
})

test('landed, and its edit never comes: nothing is said until the stored slate is drawn, one step; no save takes a note away meanwhile', async () => {
  open()
  save(asked())
  let said = false
  const there = lands().then((one) => { said = true; return one })
  await wait(60)
  assert.equal(said, false)
  assert.deepEqual([here(), unsaved().removed, unsaved().order], [[], [], null], 'a page that lacks the notes says nothing of them')
  assert.equal(leaveSaveOf({ slate, isGuest: true }), null, 'also as it is closed')
  const { how, end, notes, lines: at, waitedMs } = await there
  assert.deepEqual([how, end, notes, at], ['late', 'drawn', 3, 2])
  assert.ok(waitedMs >= 100)
  assert.deepEqual([here(), slate.steps], [NAMES, ['own']])
  nothingToSave()
  assert.deepEqual([...ownRunsDrawn(slate)], [2], 'this page has that edit: its person can take it back, and the server believes it')
  assert.deepEqual(reports, [{ how, end, waitedMs, notes: 3, here: 3 }], 'numbers, and none of their words')
})

test('... and the edit that comes after that changes nothing and doubles nothing', async () => {
  open()
  const run = save(asked())
  await lands()
  send(run)
  await wait(80)
  assert.deepEqual([here(), new Set(lines()).size, lines().length], [NAMES, 2, 2])
  nothingToSave()
})

test('... also when its person took the drawing off again before it came: it stays off', async () => {
  open()
  const run = save(asked()), kept = { revisions: [run.revision], nativeConversationRevision: 1 }
  expectOwnRuns(slate, Promise.resolve(kept), (one) => one.revisions)
  await lands()
  slate.set({ ...slate.saved(), nodes: [] }) // (Undo)
  send(run)
  await wait(80)
  assert.deepEqual(here(), [])
  // an edit of theirs that comes as it should is drawn as ever
  const next = save({ message: 'More', operations: [add('d', 700)] })
  expectOwnRuns(slate, Promise.resolve({ revisions: [next.revision] }), (one) => one.revisions)
  send(next)
  await until(() => here().includes('d'))
})

test('... a line from a note that was there comes with the new notes, and what the edit changed of older ones too, whether it comes late or never', async () => {
  const old = { options: { id: 'old', text: 'Mine', xPos: 900, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } }
  const more = (ops = []) => ({ message: 'More', operations: [add('a', 0), { kind: 'connect_nodes', from: { ids: ['old'] }, to: { ids: ['a'] } }, ...ops] })
  for (const changes of [[], [{ kind: 'update_nodes', target: { ids: ['old'] }, changes: { text: 'New words' } }]]) {
    open([old])
    const run = save(more(changes)), kept = { revisions: [run.revision], nativeConversationRevision: 1 }
    expectOwnRuns(slate, Promise.resolve(kept), (one) => one.revisions)
    const { notes, lines: at } = await lands({ ids: ['a'], lines: 1 })
    assert.deepEqual([notes, at, lines().length], [1, 1, 1], 'also when the edit never comes')
    assert.equal(slate.saved().nodes[0].options.text, changes.length ? 'New words' : 'Mine')
    nothingToSave()
    send(run)
    await wait(80)
    assert.deepEqual([here(), new Set(lines()).size, lines().length], [['old', 'a'], 1, 1])
    assert.equal(slate.saved().nodes[0].options.text, changes.length ? 'New words' : 'Mine')
    nothingToSave()
  }
})

test('... and one new note taken away by hand before the edit comes late stays away', async () => {
  open()
  const run = save(asked())
  expectOwnRuns(slate, Promise.resolve({ revisions: [run.revision] }), (one) => one.revisions)
  await lands()
  slate.set({ ...slate.saved(), nodes: slate.saved().nodes.filter(({ options }) => options.id !== 'b') })
  send(run)
  await wait(80)
  assert.deepEqual(here(), ['a', 'c'])
})

test('... and a line of their own at that older note, not saved yet, stands beside the saved one', () => {
  const lined = (...ids) => ({ options: { id: 'old', text: 'Mine', xPos: 0, yPos: 0 }, relationships: { associations: ids.map((id) => ({ id, parentId: 'old', childId: 'a' })) } })
  open([lined('gone')])
  const doc = withStored({ here: { options: {}, nodes: [lined('mine')] }, stored: { options: {}, nodes: [lined('gone', 'saved')] }, base: slate.saveBase })
  assert.deepEqual(doc.nodes[0].relationships.associations.map(({ id }) => id), ['mine', 'saved'], 'and one they took away stays away')
})

test('... what this page\'s person wrote in an older note, not saved yet, stays as the drawing is fetched', async () => {
  const old = { options: { id: 'old', text: 'Mine', xPos: 900, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } }
  open([old])
  save({ message: 'More', operations: [add('a', 0), { kind: 'update_nodes', target: { ids: ['old'] }, changes: { text: 'New words' } }] })
  slate.set({ ...slate.saved(), nodes: [{ ...old, options: { ...old.options, text: 'My own' } }] })
  await lands({ ids: ['a'], lines: 0 })
  assert.deepEqual(slate.saved().nodes.map(({ options }) => options.text), ['My own', 'Note a'])
  assert.deepEqual(unsaved().changed.map(({ id }) => id), ['old'], 'and is still to be saved')
})

/** While the stored slate is on its way here (it was read before that), `then` happens. */
const whileRead = (then) => { const plain = world.call; world.call = (name, given) => { const out = plain(name, given); return name === 'slates.open' ? wait(20).then(then).then(() => out) : out } }
const OLD = { options: { id: 'old', text: 'Mine', xPos: 900, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } }
/** Its person writes in the older note, and that save is answered. */
const theySave = (text) => {
  for (const nodes of [slate.saved().nodes, server.nodes]) nodes.find(({ options }) => options.id === 'old').options.text = text
  server.revision += 1
  rememberSaveBase(slate, exportForSave(slate), server.revision)
}
const oldWords = () => slate.saved().nodes.find(({ options }) => options.id === 'old').options.text

test('... and what they wrote there and saved while the slate was being read is not taken back, on the page or by their next save', async () => {
  open([OLD])
  save(asked())
  let once = 0
  whileRead(() => { if (!once++) theySave('Typed just now') })
  const { notes } = await lands()
  assert.deepEqual([notes, oldWords()], [3, 'Typed just now'])
  nothingToSave()
})

test('... nor is what an agent\'s edit changed there, drawn here while the slate was being read', async () => {
  open([OLD])
  save(asked())
  let once = 0
  whileRead(async () => { if (!once++) { send(save({ message: 'Later', operations: [{ kind: 'update_nodes', target: { ids: ['old'] }, changes: { text: 'By an agent' } }] })); await until(() => oldWords() === 'By an agent'); await wait(30) } })
  const { notes } = await lands()
  assert.deepEqual([notes, oldWords()], [3, 'By an agent'])
  nothingToSave()
})

test('... and where each reading is overtaken, or the next one fails, it ends: the new notes are drawn, and the older ones stay as the page has them', async () => {
  for (const fails of [false, true]) {
    open([OLD, { ...OLD, options: { ...OLD.options, id: 'taken' } }])
    save(asked())
    let times = 0
    whileRead(() => {
      times += 1
      if (times === 1) for (const one of [slate.saved(), server]) one.nodes = one.nodes.filter(({ options }) => options.id !== 'taken') // (taken away by hand, and saved)
      theySave(`Typed ${times}`)
      if (fails) server.reads = false
    })
    const { notes, end } = await lands()
    assert.deepEqual([notes, end, oldWords(), here().sort()], [3, 'drawn', `Typed ${times}`, ['a', 'b', 'c', 'old']])
    assert.ok(times <= 6, `${times} readings`)
    nothingToSave()
  }
})

// (as the server sends an import, or an undo, of more than 50 operations: one revision, a run for each part. slate-import-core.mjs)
const inParts = (run, n) => {
  const { operations } = run.plan, at = (i) => Math.floor((i * operations.length) / n)
  return Array.from({ length: n }, (_, i) => ({ ...run, _id: `${run._id}-${i}`, parts: n, plan: { ...run.plan, operations: operations.slice(at(i), at(i + 1)) } }))
}
const many = ['a', 'b', 'c', 'd', 'e', 'f']
const long = () => ({ message: 'Drew it.', operations: [...many.map((id, i) => add(id, i * 200)), ...many.slice(1).map((id, i) => ({ kind: 'connect_nodes', from: { ids: [many[i]] }, to: { ids: [id] } }))] })
for (const n of [2, 4, 7]) {
  test(`an edit of one's own in ${n} parts is drawn whole, for its person and on a teammate's page, and the page has it once the last is drawn`, async () => {
    for (const own of [true, false]) {
      open()
      const run = save(long()), parts = inParts(run, n)
      if (own) expectOwnRuns(slate, Promise.resolve({ revision: run.revision }), (one) => one.revision)
      send(parts[0])
      await until(() => slate.steps.length === 1)
      await wait(60)
      assert.equal(runsDrawn(slate).has(run.revision), false, 'not yet: the rest is on its way')
      assert.equal(ownRunsDrawn(slate).has(run.revision), own, 'whose it is, is known: an Undo now takes back what stands')
      parts.slice(1).forEach(send)
      await until(() => runsDrawn(slate).has(run.revision))
      assert.deepEqual([here(), lines().length], [many, 5])
      assert.deepEqual(slate.steps, parts.map(() => (own ? 'own' : 'others')))
      nothingToSave()
      send(parts[1]) // (told once more, as after a lost connection)
      await wait(40)
      assert.deepEqual([here(), lines().length], [many, 5])
    }
  })
  test(`... taken off again before its ${n} parts came: it stays off`, async () => {
    open()
    const run = save(long()), kept = { revisions: [run.revision], nativeConversationRevision: 1 }
    expectOwnRuns(slate, Promise.resolve(kept), (one) => one.revisions)
    assert.equal((await lands({ ids: many, lines: 5 })).notes, 6)
    slate.set({ ...slate.saved(), nodes: [] }) // (Undo)
    inParts(run, n).forEach(send)
    await wait(120)
    assert.deepEqual(here(), [])
  })
  test(`... and what is said counts all ${n} parts: where the line is lost after the first, the rest is fetched, and drawn once`, async () => {
    for (const ids of [many, null]) {
      open()
      const run = save(long()), parts = inParts(run, n), kept = { revisions: [run.revision], nativeConversationRevision: 1 }
      expectOwnRuns(slate, Promise.resolve(kept), (one) => one.revisions)
      send(parts[0])
      const said = await lands({ ids, lines: 5 })
      assert.deepEqual([said.notes, said.lines, said.end], [6, 5, 'drawn'])
      parts.slice(1).forEach(send)
      await wait(80)
      assert.deepEqual([here(), lines().length], [many, 5])
      nothingToSave()
    }
  })
  test(`... and where the slate could not be read either, its ${n} parts are drawn when they come`, async () => {
    open()
    const run = save(long()), parts = inParts(run, n), kept = { revisions: [run.revision], nativeConversationRevision: 1 }
    expectOwnRuns(slate, Promise.resolve(kept), (one) => one.revisions)
    server.reads = false
    send(parts[0])
    const said = await lands({ ids: many, lines: 5, ms: 60 })
    assert.ok(said.notes < 6 && said.end === 'failed', JSON.stringify(said))
    parts.slice(1).forEach(send)
    await until(() => runsDrawn(slate).has(run.revision))
    assert.deepEqual([here(), lines().length], [many, 5])
  })
}

test('what was held back of one part, and comes later, is no part of its own', () => {
  const page = {}
  const part = (n, more = {}) => ({ _id: `r-${n}`, revision: 7, parts: 3, ...more })
  partDrawn(page, part(0), true)
  for (const n of [1, 2]) partDrawn(page, part(0, { _id: `r-0 part ${n}`, from: 'r-0', later: () => null }), true)
  partDrawn(page, part(1), true)
  assert.deepEqual([runsDrawn(page).has(7), ownRunsDrawn(page).has(7)], [false, true])
  partDrawn(page, part(2, { _id: 'r-2 look 1', from: 'r-2', later: () => null }), true) // (all of it was held back)
  assert.equal(runsDrawn(page).has(7), true)
})

test('two edits kept at once, and the line is lost after the first: the second is fetched', async () => {
  for (const ids of [['a', 'b', 'c', 'd'], null]) {
    open()
    const one = save({ message: 'One.', operations: ['a', 'b'].map((id, i) => add(id, i * 200)) })
    const two = save({ message: 'Two.', operations: ['c', 'd'].map((id, i) => add(id, 400 + i * 200)) })
    const kept = { revisions: [one.revision, two.revision], nativeConversationRevision: 1 }
    expectOwnRuns(slate, Promise.resolve(kept), (each) => each.revisions)
    send(one)
    const said = await lands({ ids, kept })
    assert.deepEqual([said.notes, here()], [4, ['a', 'b', 'c', 'd']])
    nothingToSave()
  }
})

test('notes that stood and went again, with nobody taking them away, are drawn again', async () => {
  open()
  const run = save(asked()), there = lands({ lines: 9, ms: 400 })
  send(run)
  await until(() => here().length === 3 && slate.saveBase.notes.size === 3)
  await wait(120)
  slate.set({ ...slate.saved(), nodes: [] })
  const { how, end, notes } = await there
  assert.deepEqual([how, end, notes], ['emptied', 'drawn', 3])
  nothingToSave()
})

test('... but what its person took away themselves, right after it came, stays away', async () => {
  open()
  const run = save(asked()), there = lands({ lines: 9, ms: 400 })
  send(run)
  await until(() => here().length === 3 && slate.saveBase.notes.size === 3)
  await wait(120)
  drewChange(slate, { type: 'onNodesDeleted', data: { ids: ['a'] } }, true)
  slate.set({ ...slate.saved(), nodes: slate.saved().nodes.filter(({ options }) => options.id !== 'a') })
  assert.deepEqual([(await there).notes, here(), reports], [2, ['b', 'c'], []])
})

test('other notes on the slate are not taken for it: what is stored holds none of it', async () => {
  open([{ options: { id: 'old', text: 'Mine', xPos: 900, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } }])
  const { how, end } = await lands()
  assert.deepEqual([how, end, here()], ['missing', 'failed', ['old']])
})

test('the server has nothing of it either: the same drawing is put there once more, by itself; if that fails too, nothing is said to be there', async () => {
  open()
  let puts = 0
  const again = async () => { puts += 1; const run = save(asked()); setTimeout(() => send(run), 20); return { revisions: [run.revision], nativeConversationRevision: 2 } }
  const out = await lands({ again })
  assert.deepEqual([out.how, out.end, out.notes, out.kept.nativeConversationRevision, puts], ['missing', 'again', 3, 2, 1])
  for (const never of [null, async () => null, async () => { throw new Error('gone') }]) {
    open()
    const { how, end, notes } = await lands({ again: never })
    assert.deepEqual([how, end, notes, here()], ['missing', 'failed', 0, []])
  }
})

test('left, or the canvas made anew, before the notes stand: nothing is said to be missing, and no failure is counted', async () => {
  // while the feed is waited for, while the slate is read, and once the server had nothing of it
  for (const [when, given] of [['waiting', {}], ['reading', {}], ['again', { again: async () => { slate._destroyed = true; return { revisions: [3] } } }]]) {
    open()
    if (when !== 'again') save(asked())
    const { call } = world, there = lands(given)
    if (when === 'waiting') setTimeout(() => { slate._destroyed = true; slate.set({ ...slate.saved(), nodes: [] }) }, 40)
    if (when === 'reading') world.call = (name, ...more) => { if (name === 'slates.open') { slate._destroyed = true; slate.set({ ...slate.saved(), nodes: [] }) } return call(name, ...more) }
    assert.deepEqual([when, await there, reports], [when, { notes: null, lines: null }, []])
  }
  // the same for an edit the engine refused, on anybody's page
  open()
  const run = save(asked()), { call } = world
  world.call = (name, ...more) => { if (name === 'open') slate._destroyed = true; return call(name, ...more) }
  send({ ...run, plan: twice(run.plan) })
  await until(() => slate._destroyed)
  await wait(60)
  assert.deepEqual([reports, slate.behind], [[], undefined])
})

test('a tab nobody looks at, and a page without its server, are not taken for a drawing that will not come', async () => {
  open()
  const run = save(asked())
  world.connected = false
  const there = lands()
  await wait(300)
  assert.deepEqual(calls, [])
  world.connected = true
  send(run)
  assert.equal((await there).how, undefined)
})

test('what is said counts what stands on the page, not what was planned', () => {
  const labels = ['Uno', 'Dos', 'Tres', 'Cuatro', 'Cinco', 'Seis', 'Siete'].map((one) => `Paso ${one} para ahorrar con los equipos`)
  const draft = { format: 'drawing', mode: 'draw', labels, links: 70, canvas: { nodes: labels.map((text, i) => ({ options: { id: `n${i}`, text } })) } }
  assert.equal(keptReply({ ...draft, stands: 31, links: 30 }), '31 notas dibujadas, con 30 conexiones.')
  assert.equal(keptReply({ ...draft, labels: labels.map((_, i) => `Step number ${i}`), stands: 9, links: 8 }), 'Drew 9 notes, with 8 connections.')
})
