// A page whose connection to the server was away for a while, its live room not: an agent changed a note, and a person changed
// the same thing after that. Back again, the page is sent the agent's edit it missed. What the person did since must stay on
// the page and in the store. The listener (ui/components/SlateOperationListener.jsx), the page's save (client/saveSlateLite.js),
// the engine's applying of a plan and the server's save are the app's own; the room and the connection are played here.
// Those are the ROUNDs; after them, one by one: an edit that is the newer, both on one note, two missed edits, no answer.
// Run: node --import ./scripts/one-engine.mjs --test scripts/missed-edit.test.mjs
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const APP = new URL('../web/app/imports/', import.meta.url).href
const world = globalThis.__missed = { observer: null, draw: null, call: null, callbacks: null }
const STANDINS = {
  react: 'export default { useMemo: (make) => make(), useCallback: (one) => one, useRef: (current) => ({ current }), useEffect: (run) => { run() } }',
  'meteor/meteor': `const w = globalThis.__missed
    export const Meteor = { user: () => ({ _id: 'ana', isAnonymous: false }), userId: () => 'ana', settings: { public: {} }, Error, subscribe: () => ({ stop() {} }), callAsync: (...asked) => w.call(...asked) }`,
  '../../api/common/models': 'export const SlateOperationRuns = { find: () => ({ observe(observer) { globalThis.__missed.observer = observer; return { stop() {} } } }) }',
  '../../api/client/executeSlateOperations': 'export default (request) => globalThis.__missed.draw(request)',
  './connectionWatch': 'export const trackSave = (promise) => promise',
  './offlineDevice': 'export const getOpenPage = () => globalThis.__missed.page',
  './letInAgain': 'export const letInAgain = async () => false',
}
registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.startsWith(APP)) {
      if (STANDINS[specifier]) return { url: `missed:${specifier}`, shortCircuit: true }
      if (specifier.startsWith('.') && !/\.\w+$/.test(specifier)) {
        const url = new URL(`${specifier}.js`, context.parentURL)
        if (existsSync(fileURLToPath(url))) return { url: url.href, format: 'module', shortCircuit: true }
      }
    }
    return next(specifier, context)
  },
  load(url, context, next) {
    if (url.startsWith('missed:')) return { format: 'module', source: STANDINS[url.slice(7)], shortCircuit: true }
    if (url.endsWith('SlateOperationListener.jsx')) return { format: 'module', source: readFileSync(new URL(url), 'utf8'), shortCircuit: true }
    return next(url, context)
  },
})
const { applyPlanToJSON } = await import(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('slateboxjs/operations'))
const { default: SlateOperationListener } = await import('../web/app/imports/ui/components/SlateOperationListener.jsx')
const { default: saveSlateLite, drewChange, drewRestored, exportForSave, followSlate, ownOn, rememberSaveBase, whileDrawn } = await import('../web/app/imports/api/client/saveSlateLite.js')
const { drawRestored } = await import('../web/app/imports/api/client/drawRestored.mjs')
const { savePatch } = await import('../web/app/imports/api/common/slate-save-patch.mjs')
const { followNotes } = await import('../web/app/imports/api/common/came-back.mjs')
const { expectOwnRuns } = await import('../web/app/imports/api/client/ownRuns.mjs')
const { saveNativeSlate } = await import('../web/app/server/methods/native-slate-save.mjs')
const { createSlateSaveCore } = await import('../web/app/server/slate-save-core.mjs')
const { createReplacedValues } = await import('../web/app/server/replaced-values.mjs')

const clone = (value) => structuredClone(value)
const wait = (ms) => new Promise((done) => { setTimeout(done, ms) })
// (the page looks again 5 s later: here after half a second)
const { setTimeout: later } = globalThis
globalThis.setTimeout = (run, ms, ...rest) => later(run, ms === 5000 ? 500 : ms, ...rest)
const note = (id, text, xPos) => ({ options: { id, text, xPos, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } })

// The stored slate, written by the app's save core.
function stored({ marks = true } = {}) {
  const kept = []
  const runs = { aggregate: ([{ $match }]) => ({ toArray: async () => kept.map(({ revision, replaced = [] }) => ({ revision, replaced: replaced.filter(({ id }) => $match['replaced.id'].$in.includes(id)) })).filter((one) => one.replaced.length) }) }
  const saved = []
  const replaced = createReplacedValues({ masterKey: marks ? Buffer.alloc(32, 7) : null, runs, savesAfter: async (_id, after) => saved.filter((row) => row.revision > after) })
  const board = { _id: 's1', userId: 'ana', orgId: 'team', shareId: 'board', revision: 1, recentTouches: [], options: { id: 's1', name: 'Plan' }, nodes: [note('a', 'First', 0), note('b', 'Other', 200)] }
  const set = (path, value) => { const keys = path.split('.'), last = keys.pop(); keys.reduce((at, key) => (at[key] ??= {}), board)[last] = value }
  const get = (path) => path.split('.').reduce((at, key) => at?.[key], board)
  const match = (selector) => Object.entries(selector).every(([key, value]) => (get(key) ?? null) === (value ?? null))
  const slates = {
    findOne: async (selector) => (match(selector) ? clone(board) : null),
    insertOne: async () => { throw new Error('unexpected insert') },
    async updateOne(selector, { $set = {}, $inc = {}, $push = {} }) {
      if (!match(selector)) return { matchedCount: 0 }
      for (const [path, value] of Object.entries($set)) set(path, clone(value))
      for (const [path, value] of Object.entries($inc)) set(path, (get(path) ?? 0) + value)
      for (const [path, { $each, $slice }] of Object.entries($push)) set(path, [...(get(path) ?? []), ...$each].slice($slice))
      return { matchedCount: 1 }
    },
  }
  const deps = { slates, saveCore: createSlateSaveCore({ slates, events: { insertOne: async (row) => { saved.push(row) } } }), denied: () => new Error('denied'), slateAdmin: async () => false, isTeamAdmin: async () => false,
    access: { find: () => ({ toArray: async () => [] }) }, guestViews: { findOne: async () => null }, replaced, rememberInvitedEdit: async () => {}, recordGuestEdit: async () => false, now: 1.8e12 }
  return {
    board,
    save: (request) => saveNativeSlate(deps, { _id: 'ana', orgId: 'team' }, request),
    // an agent's edit: saved, and kept as a run
    agent(plan) {
      const was = clone(board.nodes)
      const next = applyPlanToJSON({ options: board.options, nodes: board.nodes }, plan).slate
      board.nodes = next.nodes; board.options = next.options
      board.revision += 1
      kept.push({ revision: board.revision, ...replaced.of('s1', was, board.nodes) })
      return { _id: `run-${board.revision}`, slateShareId: 'board', revision: board.revision, plan }
    },
    // what slates.open answers a page that asks (methods/slates.js)
    ask: (roomSays) => replaced.answer(clone(board), roomSays, true, { mayEdit: true }),
  }
}

// (a plan writes one of a place's two names, the canvas the other)
const placeOf = ({ options: { x, xPos } }) => x ?? xPos
const placed = ({ options: { x, y, ...options }, ...rest }, to) => ({ ...rest, options: { ...options, xPos: to.x, yPos: to.y } })
const KINDS = {
  words: { changes: { text: 'Agent' }, change: (to) => ({ type: 'onNodeTextChanged', data: { id: 'a', text: to } }), newer: 'Newer', of: (one) => one.options.text },
  place: { changes: { x: 500 }, change: (to) => ({ type: 'onNodesMove', data: { nodes: [{ id: 'a', x: to, y: 0 }] } }), newer: 900, of: placeOf },
}
const moveOther = (x) => ({ type: 'onNodesMove', data: { nodes: [{ id: 'b', x, y: 0 }] } })

/** A page of Ana's with the slate open, listening. */
function openPage(server, drawing = 0) {
  let notes = clone(server.board.nodes)
  const slate = { invoker: { onSlateReplaced() {} }, shareId: 'board', options: { id: 's1', name: 'Plan' }, exportJSON: () => JSON.stringify({ options: slate.options, shareId: 'board', nodes: notes }) }
  slate.nodes = { get allNodes() { return notes }, one: (id) => notes.find((one) => one.options.id === id) }
  rememberSaveBase(slate)
  const follow = followNotes(notes.map((one) => one.options.id))
  followSlate(slate, follow)
  const draw = ({ type, data }) => { notes = notes.map((one) => {
    if (type === 'onNodeTextChanged' && one.options.id === data.id) return { ...one, options: { ...one.options, text: data.text } }
    const to = type === 'onNodesMove' && data.nodes.find(({ id }) => id === one.options.id)
    return to ? placed(one, to) : one
  }) }
  const mine = (pkg) => { draw(pkg); follow.heard(pkg); drewChange(slate, pkg, true) }
  const steps = { drawn: null, drawing: null }
  const drawingNow = new Promise((done) => { steps.drawing = done })
  const drawn = new Promise((done) => { steps.drawn = done })
  const plans = []
  // (each page its own: an earlier test's page may still look what is stored)
  world.draws ??= new Map()
  world.draw = (request) => world.draws.get(request.slate)(request)
  world.draws.set(slate, async ({ plan }) => {
    plans.push(plan)
    const drawn = applyPlanToJSON({ options: slate.options, nodes: notes }, plan, { replay: true }).slate
    notes = drawn.nodes; slate.options = drawn.options
    steps.drawing()
    await wait(drawing)
    setTimeout(steps.drawn, 5)
  })
  const page = { slate, draw, mine, steps, drawingNow, drawn, plans, holds: null, asked: [], lacks: 0, ask: server.ask, note: (id) => notes.find((one) => one.options.id === id) }
  page.theirs = (pkg) => { draw(pkg); follow.heard(pkg, false); drewChange(slate, pkg, false) }
  // (a whole slate from the room: the notes and settings as somebody else had them)
  page.whole = (nodes, options, did) => { notes = clone(nodes); slate.options = clone(options); follow.heard({ type: 'onSlateReplaced', data: { did } }, false); drewChange(slate, { type: 'onSlateReplaced', data: { did } }, false) }
  // (... as the engine tells it: at once, and drawn `ms` later)
  page.arrives = (nodes, options, did, ms, sent) => {
    const built = wait(ms).then(() => { notes = clone(nodes); slate.options = clone(options); slate.whenBuilt = () => null })
    slate.whenBuilt = () => built
    drewChange(slate, { type: 'onSlateReplaced', data: { did }, ...sent }, false)
    return built
  }
  // (its room: who is in it, and its line)
  page.room = (...here) => {
    const [on, states] = [{}, new Map(here.map((id) => [id, {}]))]
    const hears = (name, run) => { on[name] = run }
    const map = new Map()
    slate.collab = { synced: true, clientID: 1, collabMap: Object.assign(map, { observe: (run) => { on.map = run } }), awareness: { on: hears, getStates: () => states }, provider: { on: hears } }
    return {
      // (in the room, and not drawn here: the engine leaves out what is from before a whole slate)
      has: (pkg) => { map.set('one', pkg); on.map({ keysChanged: new Set(['one']) }) },
      drops: () => { on.status?.({ status: 'disconnected' }); on.status?.({ status: 'connected' }) },
      leaves: (id) => { states.delete(id); on.update({ added: [], updated: [], removed: [id] }) },
      joins: (id) => { states.set(id, {}); on.update({ added: [id], updated: [], removed: [] }) },
    }
  }
  // An earlier version is put back on the server, and this page draws it (drawRestored.mjs).
  slate.invoker.onSlateReplaced = ({ data }) => { const { nodes, options } = JSON.parse(data.snapshot); notes = nodes; slate.options = options }
  slate.othersChange = async (run) => run()
  page.version = async (nodes) => {
    const { board } = server
    await wait(5)
    const all = Date.now()
    // (the server says by name what the version changed: slate-versions/restored.mjs)
    const was = new Map(board.nodes.map((one) => [one.options.id, JSON.stringify(one)]))
    const restored = { complete: true, notes: nodes.filter((one) => was.get(one.options.id) !== JSON.stringify(one)).map((one) => one.options.id), removed: [], settings: [] }
    Object.assign(board, { nodes: clone(nodes), options: { ...board.options, collabBaseline: { id: 's1', t: all, c: 0, k: `restored_${all}`, all } }, revision: board.revision + 1 })
    follow.heard({ type: 'onSlateReplaced', data: {} }, false)
    await drawRestored(slate, { reopen: async () => ({ slateBase: clone(board), restored }), exported: exportForSave, ownOn, drawing: (...what) => whileDrawn(slate, ...what), drew: (...what) => { drewRestored(...what); return false } })
  }
  page.unsaved = () => savePatch(slate.saveBase, exportForSave(slate))
  page.adds = (one, own = true) => { notes = [...notes, one]; if (!own) follow.heard({ type: 'onNodeAdded', data: { id: one.options.id } }, false); drewChange(slate, { type: 'onNodeAdded', data: { id: one.options.id } }, own) }
  page.gone = (id) => { notes = notes.filter((one) => one.options.id !== id); drewChange(slate, { type: 'onNodeDeleted', data: { id } }, true) }
  page.hold = (until) => { page.holds = until }
  world.call = async (method, request) => { const result = await server.save(clone(request)); await page.holds; return result }
  world.page = page // (the one whose test runs: an earlier one's save would go to this server)
  page.save = () => saveSlateLite({ slate, hasLocalEdit: true, routeKey: 'board' })
  SlateOperationListener({ slate, revision: 1, onLacks: () => { page.lacks += 1 }, ask: (roomSays) => { page.asked.push(roomSays); return page.ask(roomSays) } })
  return page
}

/**
 * One round. kind: what is changed; by: who changed it after the agent, a teammate (heard in the room, saved by them) or
 * the page's own person (saved once the connection is back); saves: when this page's save goes that its person made meanwhile
 * by moving another note ('none', 'before' the agent's edit is drawn, 'while' it is); answered: when its answer comes;
 * drawing: how long the page draws the edit (ms).
 * → what the page shows and what is stored in the end, after one more move of the other note.
 */
async function round({ kind, by, saves, answered, drawing }) {
  const { changes, change, newer, of } = KINDS[kind]
  const server = stored()
  const { slate, draw, mine, save, note: shown, steps, drawingNow, drawn, hold } = openPage(server, drawing)

  // the connection is away: the agent's edit is saved, and somebody changes the same after it
  const run = server.agent({ message: 'x', operations: [{ kind: 'update_nodes', target: { ids: ['a'] }, changes }] })
  assert.equal(of(server.board.nodes[0]), of(applyPlanToJSON({ options: {}, nodes: [note('a', 'First', 0)] }, run.plan).slate.nodes[0]))
  const later = change(newer)
  if (by === 'teammate') {
    draw(later); drewChange(slate, later, false)
    const theirs = clone(server.board.nodes)
    if (kind === 'words') theirs[0].options.text = newer
    else theirs[0] = placed(theirs[0], { x: newer, y: 0 })
    server.board.nodes = theirs
    server.board.revision += 1
  } else mine(later)

  // and back: what waited is sent, and the edits that were missed come
  let release
  if (answered !== 'before') hold(new Promise((done) => { release = done }))
  let waiting = null
  if (saves !== 'none') mine(moveOther(300))
  if (saves === 'before' || by === 'herself') waiting = save()
  if (answered === 'before') await waiting
  else await wait(5)
  world.observer.added(run)
  // (an edit whose only change is held back draws nothing)
  await Promise.race([drawingNow, wait(30)])
  if (saves === 'while' && by !== 'herself') waiting = save()
  if (answered === 'while') { release(); await waiting }
  await Promise.race([drawn, wait(60)])
  if (answered === 'after') { release(); await waiting }
  hold(null)
  await wait(5)
  const shows = of(shown('a'))
  // later: the person moves the other note once more
  mine(moveOther(310))
  await save()
  const { board } = server
  assert.equal(placeOf(board.nodes[1]), 310, 'their own move is stored')
  return { newer, shows, holds: of(board.nodes[0]) }
}

const rounds = []
for (const kind of Object.keys(KINDS)) for (const by of ['teammate', 'herself']) for (const drawing of [0, 40]) {
  for (const saves of by === 'herself' ? ['before'] : ['none', 'before', 'while']) for (const answered of saves === 'none' ? ['before'] : ['before', 'while', 'after'].slice(saves === 'while' ? 1 : 0)) rounds.push({ kind, by, saves, answered, drawing })
}
const results = []
for (const one of rounds) results.push({ ...one, ...await round(one) }) // eslint-disable-line no-await-in-loop
for (const { kind, by, saves, answered, drawing, shows, holds, newer } of results) process.stdout.write(`ROUND ${kind} by ${by}, save ${saves}, answer ${answered}, drawing ${drawing} ms: page ${shows === newer ? 'newer' : `OLDER (${shows})`}, store ${holds === newer ? 'newer' : `OLDER (${holds})`}\n`)
const named = (list) => list.map(({ kind, by, saves, answered, drawing }) => [kind, by, saves, answered, drawing].join(' '))

test('an agent\'s edit that comes late is not shown over what a person changed after it', () => {
  assert.deepEqual(named(results.filter(({ shows, newer }) => shows !== newer)), [], `${results.length} rounds`)
})
test('... and what a person changed after it stays stored, whatever this page saves next', () => {
  assert.deepEqual(named(results.filter(({ holds, newer }) => holds !== newer)), [], `${results.length} rounds`)
})

const words = (id, to) => ({ type: 'onNodeTextChanged', data: { id, text: to } })
const rewords = (ids, changes) => ({ message: 'x', operations: [{ kind: 'update_nodes', target: { ids }, changes }] })
const settled = async (met) => { for (let i = 0; !met() && i < 100; i += 1) await wait(10); assert.ok(met()) } // eslint-disable-line no-await-in-loop
/** A teammate's change: heard in the room and, a moment later or at once, saved by their page. */
const teammate = (server, page, text) => { page.theirs(words('a', text)); server.board.nodes = server.board.nodes.map((one) => (one.options.id === 'a' ? { ...one, options: { ...one.options, text } } : one)); server.board.revision += 1 }

test('an agent\'s edit that is the newer is drawn over what was changed here before it, saved or heard, and asked about once', async () => {
  for (const by of ['herself', 'teammate']) {
    const server = stored(), page = openPage(server)
    if (by === 'herself') { page.mine(words('a', 'Hers')); await page.save() } else teammate(server, page, 'Theirs')
    world.observer.added(server.agent(rewords(['a', 'b'], { text: 'Agent' })))
    await settled(() => page.note('a').options.text === 'Agent' && page.slate.saveBase.notes.get('a')['options.text'] === '"Agent"')
    assert.deepEqual([page.note('b').options.text, page.asked.length], ['Agent', 1], by)
    // the next one meets nothing of anyone's: no question
    world.observer.added(server.agent(rewords(['a'], { text: 'Agent again' })))
    await settled(() => page.note('a').options.text === 'Agent again')
    assert.equal(page.asked.length, 1, by)
    page.mine(moveOther(310)); await page.save()
    assert.equal(server.board.nodes[0].options.text, 'Agent again', by)
  }
})

test('a note nobody changed is drawn without a question', async () => {
  const server = stored(), page = openPage(server)
  page.mine(words('b', 'Hers')); await page.save()
  world.observer.added(server.agent(rewords(['a'], { text: 'Agent' })))
  await settled(() => page.note('a').options.text === 'Agent')
  assert.deepEqual(page.asked, [])
})

test('the agent the color, a person the words: both stay, shown and stored', async () => {
  const server = stored(), page = openPage(server)
  const run = server.agent(rewords(['a'], { backgroundColor: '#ff8800', text: 'Agent' }))
  page.mine(words('a', 'Hers'))
  const saved = page.save()
  world.observer.added(run)
  await saved
  await settled(() => page.note('a').options.backgroundColor === '#ff8800')
  await wait(30)
  page.mine(moveOther(310)); await page.save()
  for (const one of [page.note('a'), server.board.nodes[0]]) assert.deepEqual([one.options.text, one.options.backgroundColor], ['Hers', '#ff8800'])
  assert.ok(page.plans.every((plan) => !JSON.stringify(plan).includes('Agent')), 'the older words were never drawn')
})

test('two edits missed, a teammate\'s words between them: the last edit stands; the words after both: they stand', async () => {
  for (const last of ['agent', 'teammate']) {
    const server = stored(), page = openPage(server)
    const first = server.agent(rewords(['a'], { text: 'One' }))
    if (last === 'agent') teammate(server, page, 'Theirs')
    const second = server.agent(rewords(['a'], { text: 'Two' }))
    if (last === 'teammate') teammate(server, page, 'Theirs')
    world.observer.added(first); world.observer.added(second)
    const right = last === 'agent' ? 'Two' : 'Theirs'
    await settled(() => page.note('a').options.text === right)
    await wait(60)
    page.mine(moveOther(310)); await page.save()
    assert.deepEqual([page.note('a').options.text, server.board.nodes[0].options.text], [right, right], last)
  }
})

test('words heard before their person\'s page has saved them stay', async () => {
  const server = stored(), page = openPage(server)
  const run = server.agent(rewords(['a'], { text: 'Agent' }))
  page.theirs(words('a', 'Theirs'))
  world.observer.added(run)
  await wait(100)
  assert.equal(page.note('a').options.text, 'Theirs')
  server.board.nodes[0].options.text = 'Theirs'; server.board.revision += 1
  await settled(() => page.slate.uncheckedRoom(JSON.parse(page.slate.exportJSON())) === null || page.asked.length > 1)
  await wait(50)
  assert.equal(page.note('a').options.text, 'Theirs')
})

test('a note a teammate added after this page opened: their words after the agent\'s stay, the agent\'s after theirs are drawn', async () => {
  for (const last of ['teammate', 'agent']) {
    const server = stored(), page = openPage(server)
    const added = note('c', 'Theirs', 400)
    page.whole([...server.board.nodes, added], page.slate.options, { added: ['c'] })
    server.board.nodes = [...server.board.nodes, clone(added)]; server.board.revision += 1
    const run = server.agent(rewords(['c'], { text: 'Agent' }))
    if (last === 'teammate') {
      page.theirs(words('c', 'Newer'))
      server.board.nodes[2] = { ...server.board.nodes[2], options: { ...server.board.nodes[2].options, text: 'Newer' } }; server.board.revision += 1
    }
    world.observer.added(run)
    await wait(1500)
    const [shows, holds] = [page.note('c').options.text, server.board.nodes[2].options.text]
    assert.deepEqual([shows, holds], last === 'teammate' ? ['Newer', 'Newer'] : ['Agent', 'Agent'])
  }
})

// (a teammate added the note, stored, and this page has saved nothing since)
const freshNote = (server, page) => {
  const added = note('c', 'Theirs', 400)
  page.whole([...server.board.nodes, added], page.slate.options, { added: ['c'] })
  server.board.nodes = [...server.board.nodes, clone(added)]; server.board.revision += 1
}
test('... she takes it away before the server has said which words are the newer: her next save says so', async () => {
  const server = stored(), page = openPage(server)
  freshNote(server, page)
  let answer; const until = new Promise((done) => { answer = done })
  page.ask = async (asked) => { await until; return server.ask(asked) }
  world.observer.added(server.agent(rewords(['c'], { text: 'Agent' })))
  await settled(() => page.asked.length > 0)
  page.gone('c')
  answer(); await wait(60)
  await page.save()
  assert.deepEqual(server.board.nodes.map((one) => one.options.id), ['a', 'b'])
})
test('... she moves it before the server has said which words are the newer: her next save says so', async () => {
  const server = stored(), page = openPage(server)
  freshNote(server, page)
  let answer; const until = new Promise((done) => { answer = done })
  page.ask = async (asked) => { await until; return server.ask(asked) }
  world.observer.added(server.agent(rewords(['c'], { text: 'Agent' })))
  await settled(() => page.asked.length > 0)
  page.mine({ type: 'onNodesMove', data: { nodes: [{ id: 'c', x: 900, y: 0 }] } })
  await page.save()
  answer(); await wait(60)
  await page.save()
  assert.deepEqual([server.board.nodes[2].options.text, placeOf(server.board.nodes[2])], ['Agent', 900])
})
test('... she writes in it on a page that has drawn an agent\'s edit of another note: her words are saved, and what she does after that', async () => {
  const server = stored(), page = openPage(server)
  world.observer.added(server.agent(rewords(['b'], { text: 'Agent' })))
  await page.drawn; await wait(20)
  const added = note('c', 'Theirs', 400)
  server.board.nodes = [...server.board.nodes, clone(added)]; server.board.revision += 1
  page.adds(added, false)
  // (as followDrawing has it, offlineCanvas.js: a note that is there, nothing more known of it, while the save base has no such note before
  // one of her saves is answered)
  page.slate.ownBase = () => { const { saveBase } = page.slate; return saveBase.notes.has('c') ? null : { ...saveBase, notes: new Map(saveBase.notes).set('c', {}), order: [...saveBase.order, 'c'] } }
  page.mine(words('c', 'Hers'))
  await page.save()
  assert.equal(server.board.nodes[2].options.text, 'Hers')
  page.mine(moveOther(300))
  await page.save()
  assert.equal(placeOf(server.board.nodes[1]), 300)
})
test('... and she moves it before the edit comes: her move is saved, the edit\'s words are drawn', async () => {
  const server = stored(), page = openPage(server)
  freshNote(server, page)
  page.mine({ type: 'onNodesMove', data: { nodes: [{ id: 'c', x: 900, y: 0 }] } })
  world.observer.added(server.agent(rewords(['c'], { text: 'Agent' })))
  await settled(() => page.note('c').options.text === 'Agent')
  await wait(60)
  await page.save()
  const [shows, holds] = [page.note('c'), server.board.nodes[2]].map((one) => [one.options.text, placeOf(one)])
  assert.deepEqual([shows, holds], [['Agent', 900], ['Agent', 900]])
})

test('a place heard in the room a rounding off what is stored: the agent\'s newer move is drawn, some seconds later', async () => {
  const server = stored(), page = openPage(server)
  page.theirs({ type: 'onNodesMove', data: { nodes: [{ id: 'a', x: 900.3, y: 0 }] } })
  server.board.nodes[0] = placed(server.board.nodes[0], { x: 900, y: 0 })
  world.observer.added(server.agent(rewords(['a'], { x: 500 })))
  for (let i = 0; placeOf(page.note('a')) !== 500 && i < 120; i += 1) await wait(50)
  assert.equal(placeOf(page.note('a')), 500)
})

test('no answer: what a person changed stays, the save says it is unchecked and stores nothing older, and the answer still comes', async () => {
  const server = stored(), page = openPage(server)
  // (saved, and its answer lost with the connection: this page does not know it)
  page.mine(words('a', 'Hers'))
  server.board.nodes[0].options.text = 'Hers'; server.board.revision += 1
  const run = server.agent(rewords(['a'], { text: 'Agent' }))
  let requests = []
  const { call } = world
  world.call = (method, request) => { requests.push(request); return call(method, request) }
  page.ask = async () => { throw new Error('no connection') }
  world.observer.added(run)
  await settled(() => page.asked.length === 1)
  assert.equal(page.note('a').options.text, 'Hers')
  page.mine(moveOther(310)); await page.save()
  assert.deepEqual(requests[0].unchecked, { only: [['a', 'options.text']] })
  assert.equal(server.board.nodes[0].options.text, 'Agent', 'the agent\'s newer words are not written over')
  page.ask = server.ask
  await settled(() => page.note('a').options.text === 'Agent').catch(() => {})
  for (let i = 0; page.note('a').options.text !== 'Agent' && i < 40; i += 1) await wait(50)
  assert.equal(page.note('a').options.text, 'Agent', 'asked again, it is drawn')
  requests = []
  page.mine(moveOther(320)); await page.save()
  assert.equal(requests[0].unchecked, undefined)
})

test('no answer: what a teammate changed stays on the page and is in none of its saves; the next answer decides', async () => {
  for (const [holds, right] of [['Theirs', 'Theirs'], ['Agent', 'Agent'], ['Somebody else\'s', 'Somebody else\'s']]) {
    const server = stored(), page = openPage(server)
    const requests = []
    const { call } = world
    world.call = (method, request) => { requests.push(clone(request)); return call(method, request) }
    const run = server.agent(rewords(['a'], { text: 'Agent' }))
    page.theirs(words('a', 'Theirs'))
    page.ask = async () => { throw new Error('no connection') }
    world.observer.added(run)
    await settled(() => page.asked.length === 1)
    page.mine(moveOther(310)); await page.save()
    assert.equal(page.note('a').options.text, 'Theirs')
    assert.deepEqual(requests[0].patch.changed.map((one) => [one.id, one.paths]), [['b', ['options.xPos']]], 'only what this person did')
    assert.equal(server.board.nodes[0].options.text, 'Agent')
    server.board.nodes[0].options.text = holds; server.board.revision += 1
    page.ask = server.ask
    for (let i = 0; !(page.note('a').options.text === right && page.asked.length > 3) && i < 130; i += 1) await wait(50)
    assert.equal(page.note('a').options.text, right)
  }
})

test('a save made before an edit was drawn is answered after it: what the edit changed still counts as stored', async () => {
  const server = stored(), page = openPage(server)
  let release
  page.hold(new Promise((done) => { release = done }))
  page.mine(moveOther(300))
  const waiting = page.save()
  await wait(5)
  world.observer.added(server.agent(rewords(['a'], { width: 230 })))
  await settled(() => page.note('a').options.width === 230 && page.slate.saveBase.notes.get('a')['options.width'] === '230')
  release(); await waiting; page.hold(null)
  // a teammate whose room is away makes it narrower: this page doesn't hear of it
  server.board.nodes[0].options.width = 150; server.board.revision += 1
  page.mine(moveOther(310)); await page.save()
  assert.deepEqual([server.board.nodes[0].options.width, placeOf(server.board.nodes[1])], [150, 310])
})

test('a place is one thing: moved to the side only after an edit that moved it down too, all of it is the person\'s', async () => {
  const server = stored(), page = openPage(server)
  const run = server.agent(rewords(['a'], { x: 500, y: 400, backgroundColor: '#ff8800' }))
  page.mine({ type: 'onNodesMove', data: { nodes: [{ id: 'a', x: 900, y: 0 }] } })
  const saved = page.save()
  world.observer.added(run)
  await saved
  await settled(() => page.note('a').options.backgroundColor === '#ff8800')
  await wait(50)
  const place = ({ options: { x, y, xPos, yPos } }) => [x ?? xPos, y ?? yPos]
  assert.deepEqual(place(page.note('a')), [900, 0])
  page.mine(moveOther(310)); await page.save()
  assert.deepEqual(place(server.board.nodes[0]), [900, 0])
  assert.ok(page.plans.every((plan) => !/500|400/.test(JSON.stringify(plan))), 'no half of the older place was drawn')
})

test('changed again while the server is asked: the answer is about what was there before, and is not drawn over it', async () => {
  const server = stored(), page = openPage(server)
  page.mine(words('a', 'Hers')); await page.save()
  let answer
  page.ask = (roomSays) => new Promise((done) => { const said = server.ask(roomSays); answer = () => done(said) })
  world.observer.added(server.agent(rewords(['a'], { text: 'Agent' })))
  await settled(() => page.asked.length === 1)
  page.mine(words('a', 'Hers again'))
  answer()
  await wait(60)
  assert.equal(page.note('a').options.text, 'Hers again')
  await page.save()
  assert.equal(server.board.nodes[0].options.text, 'Hers again')
})

// (offline-reviewer's orders: a teammate whose room is away, so that this page does not hear of what they do)
const unheard = (server, options) => { Object.assign(server.board.nodes[0].options, options); server.board.revision += 1 }

test('a place heard from a teammate and then moved on by somebody unheard is not sent back after an agent colored the note', async () => {
  const server = stored(), page = openPage(server)
  page.theirs({ type: 'onNodesMove', data: { nodes: [{ id: 'a', x: 900, y: 0 }] } })
  unheard(server, { xPos: 900 })
  world.observer.added(server.agent(rewords(['a'], { backgroundColor: '#ff8800' })))
  await settled(() => page.note('a').options.backgroundColor === '#ff8800')
  await wait(20)
  unheard(server, { xPos: 1200 })
  page.mine(moveOther(310)); await page.save()
  assert.equal(server.board.nodes[0].options.xPos, 1200)
})

test('saved words replaced by somebody unheard: the page shows what is stored, the agent\'s after them or theirs after the agent\'s', async () => {
  for (const [last, right] of [['agent', 'Agent'], ['teammate', 'Unheard']]) {
    const server = stored(), page = openPage(server)
    page.mine(words('a', 'Hers')); await page.save()
    if (last === 'agent') unheard(server, { text: 'Unheard' })
    const run = server.agent(rewords(['a'], { text: 'Agent' }))
    if (last === 'teammate') unheard(server, { text: 'Unheard' })
    world.observer.added(run)
    await settled(() => page.note('a').options.text === right)
    page.mine(moveOther(310)); await page.save()
    assert.equal(server.board.nodes[0].options.text, right)
    assert.equal(page.asked.length, 1)
  }
})

test('a saved place that somebody unheard moved on after the agent: all of it is as it is stored', async () => {
  const server = stored(), page = openPage(server)
  page.mine({ type: 'onNodesMove', data: { nodes: [{ id: 'a', x: 900, y: 0 }] } }); await page.save()
  const run = server.agent(rewords(['a'], { x: 500, y: 400 }))
  delete server.board.nodes[0].options.x; delete server.board.nodes[0].options.y
  unheard(server, { xPos: 1200, yPos: 300 })
  world.observer.added(run)
  const place = ({ options: { x, y, xPos, yPos } }) => [x ?? xPos, y ?? yPos]
  await settled(() => place(page.note('a'))[0] === 1200)
  page.mine(moveOther(310)); await page.save()
  assert.deepEqual([place(page.note('a')), place(server.board.nodes[0])], [[1200, 300], [1200, 300]])
})

test('words the server has already, their save\'s answer lost: an agent\'s edit of them is the newer; typed again they stay', async () => {
  for (const again of [false, true]) {
    const server = stored(), page = openPage(server)
    page.mine(words('a', 'Hers'))
    const { call } = world
    world.call = async (method, request) => { await call(method, request); throw new Error('no connection') }
    await page.save().catch(() => {})
    world.call = call
    assert.equal(server.board.nodes[0].options.text, 'Hers')
    const run = server.agent(rewords(['a'], { text: 'Agent' }))
    if (again) page.mine(words('a', 'Hers, more'))
    world.observer.added(run)
    await wait(80)
    page.mine(moveOther(310)); await page.save()
    const right = again ? 'Hers, more' : 'Agent'
    assert.deepEqual([page.note('a').options.text, server.board.nodes[0].options.text], [right, right])
  }
})

for (const whose of ['a teammate\'s', 'her own']) test(`${whose} words, in a save nobody answered and again in one that comes after an agent's edit of them: the edit stands`, async () => {
  for (const lost of [false, true]) {
    const server = stored(), page = openPage(server)
    if (whose === 'her own') page.mine(words('a', 'Hers')); else teammate(server, page, 'Theirs')
    const { call } = world
    world.call = async (method, request) => { await call(method, request); throw new Error('no connection') }
    page.mine(moveOther(290)); await page.save().catch(() => {})
    // (that one is answered later, or its answer is lost as well)
    world.call = lost ? async (method, request) => { await call(method, request); throw new Error('no connection') } : call
    const run = server.agent(rewords(['a'], { text: 'Agent' }))
    let release; page.hold(new Promise((done) => { release = done }))
    page.mine(moveOther(295)) // (the very same save is known to the server by its name)
    const again = page.save()
    // (made before the edit came. What a teammate did goes along only over what they changed it from: own-words.mjs onlyWhere)
    await settled(() => placeOf(server.board.nodes[1]) === 295)
    assert.equal(server.board.nodes[0].options.text, 'Agent')
    world.observer.added(run)
    await wait(30)
    release(); await again.catch(() => {}); page.hold(null)
    world.call = call
    await settled(() => page.note('a').options.text === 'Agent')
    // (nobody does anything more: the page saves that by itself)
    await settled(() => server.board.nodes[0].options.text === 'Agent')
    await wait(1200)
    page.mine(moveOther(310)); await page.save()
    assert.deepEqual([page.note('a').options.text, server.board.nodes[0].options.text], ['Agent', 'Agent'])
  }
})

// A teammate's page puts its whole slate in the room, from before an agent's edit: this page draws it, and nobody here changed that.
// (`did`: what somebody's whole slate says when they changed this themselves. An old one names what they did elsewhere: `ELSEWHERE`)
const ELSEWHERE = { changed: [{ id: 'b', keys: ['xPos', 'yPos'], lines: [] }] }
const EDITS = {
  words: { operation: { kind: 'update_nodes', target: { ids: ['a'] }, changes: { text: 'Agent' } }, did: { changed: [{ id: 'a', keys: ['text'], lines: [] }] }, of: ({ nodes }) => nodes.find((one) => one.options.id === 'a').options.text },
  place: { operation: { kind: 'update_nodes', target: { ids: ['a'] }, changes: { x: 500 } }, did: { changed: [{ id: 'a', keys: ['xPos', 'yPos'], lines: [] }] }, of: ({ nodes }) => placeOf(nodes.find((one) => one.options.id === 'a')) },
  'a note taken away': { operation: { kind: 'delete_nodes', target: { ids: ['a'] } }, did: { added: ['a'] }, of: ({ nodes }) => nodes.map((one) => one.options.id) },
  'a setting': { operation: { kind: 'update_slate', changes: { showGrid: true } }, did: { options: ['viewPort'] }, of: ({ options }) => options.viewPort },
}
for (const [what, { operation, of }] of Object.entries(EDITS)) for (const answered of ['before', 'after']) {
  test(`a teammate's old whole slate, drawn over an agent's edit (${what}, her save answered ${answered} it): the edit stays stored`, async () => {
    const server = stored(), page = openPage(server)
    const old = clone({ nodes: server.board.nodes, options: page.slate.options })
    let release; page.hold(new Promise((done) => { release = done }))
    page.mine(moveOther(290))
    const waiting = page.save()
    await wait(5)
    if (answered === 'before') { release(); await waiting }
    const run = server.agent({ message: 'x', operations: [operation] })
    const agents = clone(of(server.board))
    world.observer.added(run)
    await wait(60)
    assert.deepEqual(of({ nodes: JSON.parse(page.slate.exportJSON()).nodes, options: page.slate.options }), agents)
    page.whole(old.nodes.map((one) => (one.options.id === 'b' ? placed(one, { x: 290, y: 0 }) : one)), old.options, ELSEWHERE)
    release(); await waiting; page.hold(null)
    const orders = [], { call } = world
    world.call = (method, request) => { orders.push(request.patch.order); return call(method, request) }
    page.mine(moveOther(310)); await page.save()
    assert.deepEqual([of(server.board), placeOf(server.board.nodes.find((one) => one.options.id === 'b'))], [agents, 310])
    page.mine(moveOther(320)); await page.save()
    assert.deepEqual(of(server.board), agents)
    assert.deepEqual(orders, [null, null], 'nobody changed the order')
  })
}
for (const [what, { operation, did, of }] of Object.entries(EDITS)) {
  test(`a teammate's undo of an agent's edit (${what}) whose page is gone before it saves: this page's next save has it`, async () => {
    const server = stored(), page = openPage(server)
    const before = clone({ nodes: server.board.nodes, options: page.slate.options })
    world.observer.added(server.agent({ message: 'x', operations: [operation] }))
    await wait(60)
    page.whole(before.nodes, before.options, did)
    page.mine(moveOther(310)); await page.save()
    const plain = (value) => (Array.isArray(value) ? value.toSorted() : value ?? null)
    assert.deepEqual(plain(of(server.board)), plain(of(before)))
  })
}
for (const [what, theirs, of] of [
  ['words', words('a', 'Theirs'), (one) => one.options.text], ['place', { type: 'onNodesMove', data: { nodes: [{ id: 'a', x: 900, y: 0 }] } }, placeOf],
]) {
  test(`what a teammate changes by hand after an agent's edit (${what}), and their page is gone before it saves: this page's next save has it`, async () => {
    const server = stored(), page = openPage(server)
    world.observer.added(server.agent({ message: 'x', operations: [EDITS[what].operation] }))
    await wait(60)
    page.theirs(theirs)
    const shown = of(page.note('a'))
    assert.notDeepEqual(shown, of(server.board.nodes.find((one) => one.options.id === 'a')))
    page.mine(moveOther(310)); await page.save()
    assert.deepEqual(of(server.board.nodes.find((one) => one.options.id === 'a')), shown)
  })
}
test('... nor does what a teammate changed there before the edit make an old whole slate theirs', async () => {
  const server = stored(), page = openPage(server)
  teammate(server, page, 'Theirs')
  const old = clone({ nodes: JSON.parse(page.slate.exportJSON()).nodes, options: page.slate.options })
  world.observer.added(server.agent({ message: 'x', operations: [EDITS.words.operation] }))
  await settled(() => page.note('a').options.text === 'Agent')
  await wait(60)
  page.whole(old.nodes, old.options, ELSEWHERE)
  page.mine(moveOther(310)); await page.save()
  assert.equal(EDITS.words.of(server.board), 'Agent')
})
test('... and her page, which showed the old words again, shows the stored ones some seconds later; not over what she writes meanwhile', async () => {
  for (const writes of [false, true]) {
    const server = stored(), page = openPage(server)
    const old = clone({ nodes: server.board.nodes, options: page.slate.options })
    world.observer.added(server.agent({ message: 'x', operations: [EDITS.words.operation] }))
    await wait(60)
    page.whole(old.nodes, old.options, ELSEWHERE)
    page.mine(moveOther(310)); await page.save()
    assert.equal(page.note('a').options.text, 'First')
    if (writes) page.mine(words('a', 'Hers'))
    await wait(600)
    if (writes) await page.save()
    const says = writes ? 'Hers' : 'Agent'
    assert.deepEqual([page.note('a').options.text, EDITS.words.of(server.board)], [says, says])
  }
})
test('... also where a teammate did something else on that note right before it, which her page never drew', async () => {
  const server = stored(), page = openPage(server), room = page.room(7)
  const old = clone({ nodes: server.board.nodes, options: page.slate.options })
  world.observer.added(server.agent({ message: 'x', operations: [EDITS.words.operation] })); await wait(60)
  room.has({ type: 'onNodesMove', data: { nodes: [{ id: 'a', x: 40, y: 0 }] }, clientID: 7 })
  page.whole(old.nodes, old.options, ELSEWHERE)
  await wait(600)
  assert.equal(page.note('a').options.text, 'Agent')
})
test('... also where the whole slate does not say what it changed', async () => {
  const server = stored(), page = openPage(server)
  const old = clone({ nodes: server.board.nodes, options: page.slate.options })
  world.observer.added(server.agent({ message: 'x', operations: [EDITS.words.operation] })); await wait(60)
  page.whole(old.nodes, old.options)
  page.mine(moveOther(310)); await page.save()
  assert.deepEqual([page.note('a').options.text, EDITS.words.of(server.board)], ['First', 'Agent'])
  await wait(600)
  assert.equal(page.note('a').options.text, 'Agent')
})
test('... also where her page saves nothing; not over what she or a teammate writes there, nor over an undo that names it', async () => {
  const named = { options: [], added: [], removed: [], order: false, changed: [{ id: 'a', keys: ['text'], lines: [] }] }
  for (const [then, says] of [['nothing', 'Agent'], ['she writes', 'Hers'], ['a teammate writes', 'Theirs'], ['an undo that names it', 'First']]) {
    const server = stored(), page = openPage(server)
    const old = clone({ nodes: server.board.nodes, options: page.slate.options })
    world.observer.added(server.agent({ message: 'x', operations: [EDITS.words.operation] }))
    await wait(60)
    page.whole(old.nodes, old.options, then === 'an undo that names it' ? named : ELSEWHERE)
    if (then === 'she writes') page.mine(words('a', 'Hers'))
    if (then === 'a teammate writes') page.theirs(words('a', 'Theirs'))
    await wait(600)
    assert.equal(page.note('a').options.text, says, then)
    assert.equal(page.asked.length, then === 'nothing' ? 1 : 0, then)
  }
})
// Not only over an agent's edit: over what a teammate did too, on every page that has it, where the store keeps it.
const shape = (id, to) => ({ type: 'onNodeShapeChanged', data: { id, shape: to } })
const WIDE = { kind: 'update_nodes', target: { ids: ['a'] }, changes: { width: 333 } }
const inStore = (server, options) => { server.board.nodes = server.board.nodes.map((one) => (one.options.id === 'a' ? { ...one, options: { ...one.options, ...options } } : one)) }
for (const [what, key, to, change] of [['words', 'text', 'Theirs', words], ['a shape', 'shape', 'ellipse', shape]]) test(`a teammate's old whole slate over what another teammate did and saved (${what}): her page, which saves nothing, shows it again`, async () => {
  const server = stored()
  if (key === 'shape') inStore(server, { shape: 'rectangle' })
  const page = openPage(server), was = page.note('a').options[key]
  const old = clone({ nodes: server.board.nodes, options: page.slate.options })
  world.observer.added(server.agent({ message: 'x', operations: [WIDE] })); await wait(60)
  page.note('a').options[key] = to; drewChange(page.slate, change('a', to), false); inStore(server, { [key]: to })
  page.whole(old.nodes, old.options, ELSEWHERE)
  assert.equal(page.note('a').options[key], was)
  await wait(600)
  assert.equal(page.note('a').options[key], to)
  assert.equal(page.asked.length, 1)
  assert.equal(new Set(page.asked[0].map(({ id, path }) => `${id} ${path}`)).size, page.asked[0].length)
})
test('... the color of its letters, which goes by two names: asked about once, and shown again', async () => {
  const server = stored(), ink = (color) => ({ fontColor: color, foregroundColor: color })
  inStore(server, ink('#111111'))
  const page = openPage(server)
  const old = clone({ nodes: server.board.nodes, options: page.slate.options })
  world.observer.added(server.agent({ message: 'x', operations: [WIDE] })); await wait(60)
  Object.assign(page.note('a').options, ink('#222222')); drewChange(page.slate, { type: 'onNodeTextChanged', data: { id: 'a', fontColor: '#222222' } }, false); inStore(server, ink('#222222'))
  page.whole(old.nodes, old.options, ELSEWHERE)
  await wait(600)
  assert.equal(page.note('a').options.fontColor, '#222222')
  assert.deepEqual(page.asked.flat().filter(({ value }) => value.includes('#')).map(({ id, value }) => `${id} ${value}`), ['a "#111111"'])
})
test('her own undo over what a teammate did a moment before, which her page never drew: it shows that some seconds later; not over what she writes meanwhile, nor over what her undo set', async () => {
  const named = { options: [], added: [], removed: [], order: false, changed: [{ id: 'a', keys: ['text'], lines: [] }] }
  for (const [then, says] of [['nothing', 'Theirs'], ['she writes', 'Hers'], ['her undo names it', 'First']]) {
    const server = stored(), page = openPage(server), room = page.room(7)
    world.observer.added(server.agent({ message: 'x', operations: [{ ...WIDE, target: { ids: ['b'] } }] })); await wait(60)
    inStore(server, { text: 'Theirs' }); room.has({ ...words('a', 'Theirs'), clientID: 7 })
    drewChange(page.slate, { type: 'onSlateReplaced', data: { did: then === 'her undo names it' ? named : ELSEWHERE } }, true)
    if (then === 'her undo names it') inStore(server, { text: 'First' })
    if (then === 'she writes') page.mine(words('a', 'Hers'))
    await wait(600)
    assert.equal(page.note('a').options.text, says, then)
    assert.ok(page.asked.flat().every(({ id }) => id === 'a'), then)
    if (then === 'nothing') assert.equal(page.asked.length, 1)
  }
})
test('a teammate\'s undo that names what it changed, drawn here: not asked about, though the store still has the value from before it', async () => {
  const server = stored(), page = openPage(server), room = page.room(7)
  const old = clone({ nodes: server.board.nodes, options: page.slate.options })
  const did = { options: [], added: [], removed: [], order: false, changed: [{ id: 'a', keys: ['text'], lines: [] }] }
  world.observer.added(server.agent({ message: 'x', operations: [{ ...WIDE, target: { ids: ['b'] } }] })); await wait(60)
  inStore(server, { text: 'Theirs' })
  room.has({ type: 'onSlateReplaced', data: { did }, clientID: 7 }); await page.arrives(old.nodes, old.options, did, 20, { clientID: 7 })
  await wait(600)
  assert.equal(page.note('a').options.text, 'First')
})
test('a version put back, by her or a teammate, and a whole slate that brings what she has: nothing is asked', async () => {
  for (const how of ['hers', 'theirs', 'the same', 'the same, and saved']) {
    const server = stored(), page = openPage(server)
    const old = clone({ nodes: server.board.nodes, options: page.slate.options })
    world.observer.added(server.agent({ message: 'x', operations: [WIDE] })); await wait(60)
    page.theirs(words('a', 'Theirs'))
    page.note('a').options.shape = 'ellipse'; drewChange(page.slate, shape('a', 'ellipse'), false)
    if (how === 'the same, and saved') { page.mine(moveOther(310)); await page.save() }
    if (!how.startsWith('the same')) { page.note('a').options.text = old.nodes[0].options.text; page.note('a').options.shape = undefined }
    drewChange(page.slate, { type: 'onSlateReplaced', data: { action: how.startsWith('the same') ? 'undo' : 'restored', did: ELSEWHERE } }, how === 'hers')
    await wait(600)
    assert.equal(page.asked.length, 0, how)
  }
})
test('what a teammate undid by its name, after a save of hers that still said what they undid: her next save says it as they left it', async () => {
  const server = stored(), page = openPage(server)
  const old = clone({ nodes: server.board.nodes, options: page.slate.options })
  const did = { options: [], added: [], removed: [], order: false, changed: [{ id: 'a', keys: ['text'], lines: [] }] }
  world.observer.added(server.agent({ message: 'x', operations: [WIDE] })); await wait(60)
  page.theirs(words('a', 'Theirs'))
  let go; page.hold(new Promise((done) => { go = done }))
  page.mine(moveOther(310)); const saving = page.save()
  await page.arrives(old.nodes, old.options, did, 5, { clientID: 7 }); await wait(5)
  go(); await saving
  await wait(700)
  assert.equal(page.note('a').options.text, 'First')
  page.mine(moveOther(330)); await page.save()
  assert.equal(EDITS.words.of(server.board), 'First')
})
test('a teammate undoes, their line down, on a note an agent took away meanwhile: her page, which draws their whole slate, stores it', async () => {
  const server = stored(), page = openPage(server)
  teammate(server, page, 'Theirs'); page.mine(moveOther(310)); await page.save()
  const back = clone({ nodes: JSON.parse(page.slate.exportJSON()).nodes, options: page.slate.options })
  back.nodes[0].options.text = 'First'
  world.observer.added(server.agent({ message: 'x', operations: [{ kind: 'delete_nodes', target: { ids: ['a'] } }] })); await wait(60)
  assert.equal(page.note('a'), undefined)
  await page.arrives(back.nodes, back.options, { options: [], added: [], removed: [], order: false, changed: [{ id: 'a', keys: ['text'], lines: [] }] }, 5, { clientID: 7 }); await wait(5)
  page.mine(moveOther(330)); await page.save()
  assert.equal(server.board.nodes.find((one) => one.options.id === 'a')?.options.text, 'First')
})
test('an Undo pressed while it is asked about an agent\'s edit knows already that somebody else changed the note, and no value of hers counts as changed', async () => {
  const server = stored(), page = openPage(server), told = []
  page.slate.undoRedo = { beforeRemote: () => JSON.parse(page.slate.exportJSON()), absorbRemote: (before) => told.push([page.plans.length, before]) }
  page.mine(words('a', 'Hers'))
  let go; const held = new Promise((done) => { go = done }), { ask } = page
  page.ask = async (roomSays) => { await held; return ask(roomSays) }
  world.observer.added(server.agent({ message: 'x', operations: [EDITS.words.operation] })); await wait(30)
  assert.equal(page.asked.length, 1)
  assert.equal(told.length > 0, true)
  const [, before] = told[0], now = JSON.parse(page.slate.exportJSON())
  assert.deepEqual(before.nodes.map(({ options: { asked, ...options } }) => [Boolean(asked), options]), now.nodes.map(({ options }) => [options.id === 'a', options]))
  go(); await wait(60)
})
test('... her own changes in the room, and what a teammate did long before it, are not asked about', async () => {
  const server = stored(), page = openPage(server), room = page.room(7), { now } = Date
  world.observer.added(server.agent({ message: 'x', operations: [{ ...WIDE, target: { ids: ['b'] } }] })); await wait(60)
  room.has({ ...words('a', 'First'), clientID: 1 })
  try {
    Date.now = () => now() - 60000
    room.has({ ...words('b', 'Other'), clientID: 7 })
  } finally { Date.now = now }
  drewChange(page.slate, { type: 'onSlateReplaced', data: { did: ELSEWHERE } }, true); await wait(600)
  assert.equal(page.asked.length, 0)
})
for (const edit of ['before', 'after']) for (const saves of ['while it is drawn', 'after it']) test(`a teammate's old whole slate over what another teammate saved, the agent's edit ${edit} it, her save ${saves}: the store keeps it, and her page shows it again`, async () => {
  const server = stored(), page = openPage(server)
  const old = clone({ nodes: server.board.nodes, options: page.slate.options })
  const agent = async () => { world.observer.added(server.agent({ message: 'x', operations: [{ kind: 'update_nodes', target: { ids: ['a'] }, changes: { width: 333 } }] })); await wait(60) }
  teammate(server, page, 'Theirs')
  page.mine(moveOther(310)); await page.save()
  if (edit === 'before') await agent()
  const drawn = page.arrives(old.nodes, old.options, ELSEWHERE, 40)
  if (saves === 'while it is drawn') { page.mine(moveOther(320)); await page.save() }
  await drawn; await wait(5)
  assert.equal(page.note('a').options.text, 'First')
  if (edit === 'after') await agent()
  page.mine(moveOther(330)); await page.save()
  assert.equal(EDITS.words.of(server.board), 'Theirs')
  await wait(600)
  assert.equal(EDITS.words.of(server.board), 'Theirs')
  if (edit === 'before') assert.equal(page.note('a').options.text, 'Theirs')
})
test('... but what a teammate changed by its name after her last save goes along, also when a whole slate brings it again', async () => {
  const server = stored(), page = openPage(server)
  world.observer.added(server.agent({ message: 'x', operations: [{ kind: 'update_nodes', target: { ids: ['a'] }, changes: { width: 333 } }] })); await wait(60)
  page.theirs(words('a', 'Theirs'))
  const all = clone({ nodes: JSON.parse(page.slate.exportJSON()).nodes, options: page.slate.options })
  await page.arrives(all.nodes, all.options, ELSEWHERE, 20); await wait(5)
  page.mine(moveOther(330)); await page.save()
  assert.equal(EDITS.words.of(server.board), 'Theirs')
})
test('... and what comes with a teammate\'s change without being named, where no whole slate came', async () => {
  const server = stored(), page = openPage(server)
  world.observer.added(server.agent({ message: 'x', operations: [{ kind: 'update_nodes', target: { ids: ['a'] }, changes: { width: 333 } }] })); await wait(60)
  page.theirs(words('a', 'Theirs')); page.note('a').options.opacity = 0.5
  page.mine(moveOther(330)); await page.save()
  assert.deepEqual([EDITS.words.of(server.board), server.board.nodes[0].options.opacity], ['Theirs', 0.5])
})
test('... also where that is what it once was here', async () => {
  const server = stored(), page = openPage(server)
  const looks = (opacity) => { page.note('a').options.opacity = opacity; page.theirs({ type: 'onNodeOptionsChanged', data: { id: 'a', options: { opacity } } }) }
  world.observer.added(server.agent({ message: 'x', operations: [WIDE] })); await wait(60)
  looks(0.5); page.mine(moveOther(310)); await page.save()
  looks(0.9); page.mine(moveOther(320)); await page.save()
  assert.equal(server.board.nodes[0].options.opacity, 0.9)
  page.theirs(words('a', 'Theirs')); page.note('a').options.opacity = 0.5
  page.mine(moveOther(330)); await page.save()
  assert.deepEqual([EDITS.words.of(server.board), server.board.nodes[0].options.opacity], ['Theirs', 0.5])
})
for (const [what, change, of, before] of [['words', { text: 'Theirs' }, ({ nodes }) => nodes[0].options.text], ['a look', { opacity: 0.5 }, ({ nodes }) => nodes[0].options.opacity, { opacity: 1 }]]) test(`... and what her page never heard of by its name (${what}): another's whole slate may be all that is left of it, so her save has it, as heard`, async () => {
  const server = stored(), page = openPage(server)
  world.observer.added(server.agent({ message: 'x', operations: [{ kind: 'update_nodes', target: { ids: ['a'] }, changes: { width: 333, ...before } }] })); await wait(60)
  // (one she has had there that is less than 1 away: only a place or a size is rounded on its way)
  if (before) { drewChange(page.slate, { type: 'onNodeOptionsChanged', data: { id: 'a', options: before } }, false); page.mine(moveOther(310)); await page.save() }
  const all = clone({ nodes: JSON.parse(page.slate.exportJSON()).nodes, options: page.slate.options })
  Object.assign(all.nodes.find((one) => one.options.id === 'a').options, change)
  await page.arrives(all.nodes, all.options, ELSEWHERE, 20); await wait(5)
  const { save } = server
  let said
  server.save = (request) => { said = request; return save(request) }
  page.mine(moveOther(330)); await page.save()
  assert.equal(of(server.board), Object.values(change)[0])
  assert.match(JSON.stringify(said.heard), /"a"/)
  await wait(600)
  assert.equal(of({ nodes: [page.note('a')] }), Object.values(change)[0])
})
test('... also over what an agent\'s edit set: it stays on her page and goes along with her next save', async () => {
  const server = stored(), page = openPage(server)
  world.observer.added(server.agent({ message: 'x', operations: [EDITS.words.operation] })); await wait(60)
  const all = clone({ nodes: JSON.parse(page.slate.exportJSON()).nodes, options: page.slate.options })
  all.nodes.find((one) => one.options.id === 'a').options.text = 'Theirs'
  await page.arrives(all.nodes, all.options, ELSEWHERE, 20); await wait(700)
  assert.equal(page.note('a').options.text, 'Theirs')
  page.mine(moveOther(330)); await page.save()
  assert.equal(EDITS.words.of(server.board), 'Theirs')
})
test('... not a value a teammate named between two of her saves: that one she has had, and an old whole slate brings it', async () => {
  const server = stored(), page = openPage(server)
  world.observer.added(server.agent({ message: 'x', operations: [{ kind: 'update_nodes', target: { ids: ['a'] }, changes: { width: 333 } }] })); await wait(60)
  teammate(server, page, 'Theirs')
  const old = clone({ nodes: JSON.parse(page.slate.exportJSON()).nodes, options: page.slate.options })
  teammate(server, page, 'Later')
  page.mine(moveOther(310)); await page.save()
  await page.arrives(old.nodes, old.options, ELSEWHERE, 20); await wait(5)
  page.mine(moveOther(330)); await page.save()
  assert.equal(EDITS.words.of(server.board), 'Later')
})
// Her line to the room was down: the whole slate that comes next is all her page has of what others changed meanwhile.
const WIDER = { kind: 'update_nodes', target: { ids: ['a'] }, changes: { width: 333 } }
test('her line was down once: the first whole slate after it may hold what she missed, a second one is an old one again', async () => {
  const server = stored(), page = openPage(server), room = page.room(7)
  const old = clone({ nodes: server.board.nodes, options: page.slate.options })
  world.observer.added(server.agent({ message: 'x', operations: [WIDER] })); await wait(60)
  teammate(server, page, 'Theirs')
  page.mine(moveOther(310)); await page.save()
  room.drops()
  const same = clone({ nodes: JSON.parse(page.slate.exportJSON()).nodes, options: page.slate.options })
  await page.arrives(same.nodes, same.options, ELSEWHERE, 20); await wait(5)
  page.mine(moveOther(320)); await page.save()
  await page.arrives(old.nodes, old.options, ELSEWHERE, 20); await wait(5)
  page.mine(moveOther(330)); await page.save()
  assert.equal(EDITS.words.of(server.board), 'Theirs')
})
test('a save of hers after her line was down, with what a teammate did before that: the next whole slate may still hold what she missed', async () => {
  const server = stored(), page = openPage(server), room = page.room(7)
  const old = clone({ nodes: server.board.nodes, options: page.slate.options })
  world.observer.added(server.agent({ message: 'x', operations: [WIDER] })); await wait(60)
  page.theirs(words('a', 'Theirs'))
  room.drops()
  page.mine(moveOther(310)); await page.save()
  assert.equal(EDITS.words.of(server.board), 'Theirs')
  await page.arrives(old.nodes, old.options, ELSEWHERE, 20); await wait(5)
  page.mine(moveOther(330)); await page.save()
  assert.equal(EDITS.words.of(server.board), 'First')
})
for (const [when, gap, kept] of [['her line was down before it', true, 'First'], ['her line was up all the time', false, 'Theirs']]) test(`a value set back to what it once was here, only inside another's whole slate, ${when}: the store has '${kept}'`, async () => {
  const server = stored(), page = openPage(server), room = page.room(7)
  const old = clone({ nodes: server.board.nodes, options: page.slate.options })
  world.observer.added(server.agent({ message: 'x', operations: [WIDER] })); await wait(60)
  teammate(server, page, 'Theirs')
  page.mine(moveOther(310)); await page.save()
  if (gap) room.drops()
  await page.arrives(old.nodes, old.options, ELSEWHERE, 20); await wait(5)
  page.mine(moveOther(330)); await page.save()
  assert.equal(EDITS.words.of(server.board), kept)
  // (and the next one, with her line up, is an old one again)
  if (!gap) return
  teammate(server, page, 'Later')
  page.mine(moveOther(340)); await page.save()
  await page.arrives(old.nodes, old.options, ELSEWHERE, 20); await wait(5)
  page.mine(moveOther(350)); await page.save()
  assert.equal(EDITS.words.of(server.board), 'Later')
})
for (const [why, since] of [['long ago', 31000], ['a moment ago, and he did it after that', 0]]) test(`... her line was down ${why}: the store and her page have 'Theirs'`, async () => {
  const server = stored(), page = openPage(server), room = page.room(7), { now } = Date
  const old = clone({ nodes: server.board.nodes, options: page.slate.options })
  world.observer.added(server.agent({ message: 'x', operations: [WIDER] })); await wait(60)
  if (since) teammate(server, page, 'Theirs')
  try { Date.now = () => now() - since; room.drops() } finally { Date.now = now }
  if (!since) teammate(server, page, 'Theirs')
  page.mine(moveOther(310)); await page.save()
  await page.arrives(old.nodes, old.options, ELSEWHERE, 20); await wait(700)
  assert.equal(page.note('a').options.text, 'Theirs')
  page.mine(moveOther(330)); await page.save()
  assert.equal(EDITS.words.of(server.board), 'Theirs')
})
for (const [sent, kept] of [[1000, 'Agent'], [3000, 'First']]) for (const saves of [true, false]) test(`... over an agent's edit, sent ${sent < 2000 ? 'before' : 'after'} it (${saves ? 'she saves' : 'nobody saves'}): '${kept}'`, async () => {
  const server = stored(), page = openPage(server), room = page.room(7)
  const old = clone({ nodes: server.board.nodes, options: page.slate.options })
  world.observer.added({ ...server.agent({ message: 'x', operations: [EDITS.words.operation] }), createdAt: new Date(2000) }); await wait(60)
  room.drops()
  await page.arrives(old.nodes, old.options, ELSEWHERE, 20, { timestamp: sent }); await wait(5)
  if (saves) { page.mine(moveOther(330)); await page.save(); assert.equal(EDITS.words.of(server.board), kept) }
  await wait(700)
  assert.equal(page.note('a').options.text, kept)
})
// What her page only heard, and the base of her save has as well: its author may be gone before his own page saved it.
const undone = async (...here) => {
  const server = stored(), page = openPage(server), room = page.room(...here)
  world.observer.added(server.agent({ message: 'x', operations: [WIDER] })); await wait(60)
  teammate(server, page, 'Theirs')
  const says = (text) => { page.draw(words('a', text)); drewChange(page.slate, { ...words('a', text), clientID: 7 }, false) }
  says('First')
  return { server, page, room, says }
}
test('what a teammate undid and never saved, once they are out of the room: her page shows what is stored', async () => {
  const { page, room } = await undone(7, 8)
  await wait(700)
  assert.equal(page.note('a').options.text, 'First')
  room.leaves(8); await wait(700)
  assert.equal(page.note('a').options.text, 'First')
  room.leaves(7); await wait(700)
  assert.equal(page.note('a').options.text, 'Theirs')
})
test('... a shape too, by the name it is stored under', async () => {
  const server = stored(); inStore(server, { shape: 'ellipse' })
  const page = openPage(server), room = page.room(7, 8)
  world.observer.added(server.agent({ message: 'x', operations: [WIDER] })); await wait(60)
  page.note('a').options.shape = 'rectangle'; drewChange(page.slate, { ...shape('a', 'rectangle'), clientID: 7 }, false)
  page.mine(moveOther(310)); const { save } = server; server.save = async (request) => { const answer = await save(request); inStore(server, { shape: 'ellipse' }); return answer }; await page.save()
  room.leaves(7); await wait(700)
  assert.equal(page.note('a').options.shape, 'ellipse')
})
test('... also the color of its letters, where their undo names it as the canvas does', async () => {
  const ink = (color) => ({ fontColor: color, foregroundColor: color }), server = stored(); inStore(server, ink('#222222'))
  const page = openPage(server), room = page.room(7, 8)
  world.observer.added(server.agent({ message: 'x', operations: [WIDER] })); await wait(60)
  drewChange(page.slate, { type: 'onSlateReplaced', data: { did: { changed: [{ id: 'a', keys: ['fontColor'], lines: [] }] } }, clientID: 7 }, false)
  page.mine(moveOther(310)); await page.save(); await wait(700)
  assert.equal(page.note('a').options.fontColor, '#222222')
  // (their own page stored it after all, and is gone)
  inStore(server, ink('#111111')); room.leaves(7); await wait(700)
  assert.equal(page.note('a').options.fontColor, '#111111')
})
test('... also where they were gone already as she heard it', async () => {
  const { page } = await undone(8)
  await wait(700)
  assert.equal(page.note('a').options.text, 'Theirs')
})
test('... and once more when they are back, and have saved it', async () => {
  const { server, page, room } = await undone(7, 8)
  room.leaves(7); await wait(700)
  server.board.nodes = server.board.nodes.map((one) => (one.options.id === 'a' ? { ...one, options: { ...one.options, text: 'First' } } : one))
  room.joins(7); await wait(700)
  assert.equal(page.note('a').options.text, 'First')
})
test('... not what she wrote there since, nor what her own save will say', async () => {
  const { page, room } = await undone(7, 8)
  page.mine(words('a', 'First')); room.leaves(7); await wait(700)
  assert.equal(page.note('a').options.text, 'First')
  const other = await undone(7, 8)
  other.says('New'); other.room.leaves(7); await wait(700)
  assert.equal(other.page.note('a').options.text, 'New')
  other.page.mine(moveOther(330)); await other.page.save()
  assert.equal(EDITS.words.of(other.server.board), 'New')
})
test('... nor while her own line is down', async () => {
  const { page, room } = await undone(7, 8)
  page.slate.collab.synced = false; room.leaves(7); await wait(700)
  assert.equal(page.note('a').options.text, 'First')
  page.slate.collab.synced = true; room.joins(8); await wait(700)
  assert.equal(page.note('a').options.text, 'Theirs')
})
test('an edit drawn over what she had saved, and a teammate\'s save from before it that comes after: her page shows what is stored', async () => {
  for (const added of [false, true]) {
    const server = stored(), page = openPage(server)
    if (added) { page.adds(note('c', 'New', 400)); await page.save() } else { page.mine(words('a', 'Hers')); await page.save() }
    const [id, at] = added ? ['c', 2] : ['a', 0]
    world.observer.added(server.agent(rewords([id], { text: 'Agent' })))
    await settled(() => page.note(id).options.text === 'Agent')
    await wait(60)
    server.board.nodes = server.board.nodes.map((one, i) => (i === at ? { ...one, options: { ...one.options, text: 'Late' } } : one)); server.board.revision += 1
    await wait(600)
    assert.equal(page.note(id).options.text, 'Late')
    page.mine(moveOther(310)); await page.save()
    assert.equal(server.board.nodes[at].options.text, 'Late')
  }
})
test('... a note taken away and drawn again: she writes in it, and it is stored, hers', async () => {
  const server = stored(), page = openPage(server)
  const old = clone(server.board.nodes)
  world.observer.added(server.agent({ message: 'x', operations: [EDITS['a note taken away'].operation] }))
  await settled(() => !page.note('a'))
  await wait(20)
  page.whole(old, page.slate.options, ELSEWHERE)
  page.mine(moveOther(310)); await page.save()
  assert.deepEqual(server.board.nodes.map((one) => one.options.id), ['b'])
  page.mine(words('a', 'Hers')); await page.save()
  assert.deepEqual(server.board.nodes.map((one) => one.options.text).sort(), ['Hers', 'Other'])
})
test('... a note taken away that a save of hers had put back and taken away again, and somebody brings back: stored, for everybody sees it', async () => {
  const server = stored(), page = openPage(server)
  let release; page.hold(new Promise((done) => { release = done }))
  page.mine(words('a', 'Hers'))
  const waiting = page.save()
  await wait(5)
  world.observer.added(server.agent({ message: 'x', operations: [EDITS['a note taken away'].operation] }))
  await settled(() => !page.note('a'))
  await wait(20)
  release(); await waiting; page.hold(null)
  page.mine(moveOther(300)); await page.save()
  assert.deepEqual(server.board.nodes.map((one) => one.options.id), ['b'])
  page.whole([note('a', 'Hers', 0), page.note('b')], page.slate.options, ELSEWHERE)
  page.mine(moveOther(310)); await page.save()
  assert.deepEqual(server.board.nodes.map((one) => one.options.id).sort(), ['a', 'b'])
})
test('... a note taken away and drawn again by a teammate\'s undo of something else: it goes from her page, and she may write in the others', async () => {
  for (const saves of [false, true]) {
    const server = stored(), page = openPage(server)
    const old = clone(server.board.nodes)
    world.observer.added(server.agent({ message: 'x', operations: [EDITS['a note taken away'].operation] }))
    await settled(() => !page.note('a'))
    await wait(20)
    for (const x of [310, 320]) {
      page.whole(old, page.slate.options, ELSEWHERE)
      assert.ok(page.note('a'))
      if (saves) { page.mine(moveOther(x)); await page.save() }
      await settled(() => !page.note('a'))
      await wait(20)
    }
    page.mine(moveOther(330)); await page.save()
    assert.deepEqual([page.slate.nodes.allNodes, server.board.nodes].map((all) => all.map((one) => one.options.id)), [['b'], ['b']])
  }
})
test('... not where somebody brought it back by its name, writes in it, or it is stored; nor for good without an answer', async () => {
  const cases = {
    'their undo names it': (page, old) => page.whole(old, page.slate.options, { ...ELSEWHERE, added: ['a'] }),
    'she writes in it': (page, old) => { page.whole(old, page.slate.options, ELSEWHERE); page.mine(words('a', 'Hers')) },
    'they write in it': (page, old) => { page.whole(old, page.slate.options, ELSEWHERE); page.theirs(words('a', 'Theirs')) },
    'it is stored': (page, old, server) => { page.whole(old, page.slate.options, ELSEWHERE); server.board.nodes = clone(old) },
    'she writes in it while the server is asked': (page, old) => { page.whole(old, page.slate.options, ELSEWHERE); const { ask } = page; page.ask = async (all) => { page.mine(words('a', 'Hers')); return ask(all) } },
  }
  for (const [what, does] of Object.entries(cases)) {
    const server = stored(), page = openPage(server)
    const old = clone(server.board.nodes)
    world.observer.added(server.agent({ message: 'x', operations: [EDITS['a note taken away'].operation] }))
    await settled(() => !page.note('a'))
    await wait(20)
    does(page, old, server)
    await wait(700)
    assert.ok(page.note('a'), what)
  }
  const server = stored(), page = openPage(server)
  const old = clone(server.board.nodes)
  world.observer.added(server.agent({ message: 'x', operations: [EDITS['a note taken away'].operation] }))
  await settled(() => !page.note('a'))
  await wait(20)
  const { ask } = page
  let failed = 0
  page.ask = async (all) => { if (!failed) { failed += 1; throw new Error('away') } return ask(all) }
  page.whole(old, page.slate.options, ELSEWHERE)
  await wait(700)
  assert.ok(page.note('a'))
  await settled(() => !page.note('a'))
})
test('... not out of her hand: what she writes there stays and is stored, and without a change it goes once she lets go', async () => {
  for (const [hand, on] of [['writes', (one) => { one.editor = { isInlineEditing: () => true } }], ['drags', (one) => { one.isDragging = true }]]) {
    for (const changes of [true, false]) {
      const server = stored(), page = openPage(server)
      const old = clone(server.board.nodes)
      world.observer.added(server.agent({ message: 'x', operations: [EDITS['a note taken away'].operation] }))
      await settled(() => !page.note('a'))
      await wait(20)
      page.whole(old, page.slate.options, ELSEWHERE)
      const one = page.slate.nodes.allNodes.find(({ options }) => options.id === 'a')
      const { editor } = one
      on(one)
      await wait(1500)
      assert.ok(page.note('a'), `${hand}: taken out of her hand`)
      one.editor = editor; one.isDragging = false
      if (changes) { await wait(100); page.mine(hand === 'writes' ? words('a', 'Hers') : { type: 'onNodesMove', data: { nodes: [{ id: 'a', x: 700, y: 0 }] } }) }
      await wait(1800)
      await page.save()
      const ids = (all) => all.map(({ options }) => options.id)
      assert.deepEqual([ids(page.slate.nodes.allNodes), ids(server.board.nodes)].map((all) => all.toSorted()), changes ? [['a', 'b'], ['a', 'b']] : [['b'], ['b']], `${hand}, ${changes ? 'and changes it' : 'and changes nothing'}`)
    }
  }
})
test('... a thousand of them: one question, one drawing; none after an undo that brings nothing back; offline they stay', async () => {
  const ids = Array.from({ length: 1000 }, (_, i) => `n${i}`)
  const aboutNotes = (page) => page.asked.filter((all) => all.every(({ path, value }) => path === 'options.xPos' && value === 'null'))
  for (const offline of [false, true]) {
    const server = stored()
    server.board.nodes.push(...ids.map((id, i) => note(id, 'One of many', 10 * i)))
    const page = openPage(server)
    const old = clone(server.board.nodes)
    world.observer.added(server.agent({ message: 'x', operations: [{ kind: 'delete_nodes', target: { ids } }] }))
    await settled(() => !page.note('n0'))
    await wait(20)
    page.whole(page.slate.nodes.allNodes, page.slate.options, ELSEWHERE)
    await wait(700)
    assert.equal(aboutNotes(page).length, 0)
    const drawn = page.plans.length
    if (offline) page.ask = async () => { throw new Error('away') }
    page.whole(old, page.slate.options, ELSEWHERE)
    page.whole(old, page.slate.options, ELSEWHERE)
    await wait(1200)
    if (offline) {
      assert.deepEqual([page.slate.nodes.allNodes.length, page.plans.length], [1002, drawn])
    } else {
      assert.deepEqual(aboutNotes(page).map((all) => all.length), [1000])
      assert.deepEqual([page.slate.nodes.allNodes.map((one) => one.options.id), page.plans.length], [['a', 'b'], drawn + 1])
    }
  }
})
test('... and what she sets there herself afterwards is saved', async () => {
  const server = stored(), page = openPage(server)
  const old = clone(server.board.nodes)
  world.observer.added(server.agent(rewords(['a'], { text: 'Agent' })))
  await settled(() => page.note('a').options.text === 'Agent')
  await wait(20)
  page.whole(old, page.slate.options, ELSEWHERE)
  page.mine(moveOther(310)); await page.save()
  assert.equal(server.board.nodes[0].options.text, 'Agent')
  page.mine(words('a', 'Hers')); page.mine(words('a', 'First')); await page.save()
  // (the words her page shows are the ones she wants now)
  assert.equal(server.board.nodes[0].options.text, page.note('a').options.text)
})

test('words of hers another page put back by mistake: hers shows the agent\'s edit that replaced them', async () => {
  const server = stored(), page = openPage(server)
  page.mine(words('a', 'Hers')); await page.save()
  const run = server.agent(rewords(['a'], { text: 'Agent' }))
  unheard(server, { text: 'Hers' })
  world.observer.added(run)
  await settled(() => page.note('a').options.text === 'Agent')
})

test('an agent\'s edit somebody undid before it came here stays undone', async () => {
  const server = stored(), page = openPage(server)
  page.mine(words('a', 'Hers')); await page.save()
  const run = server.agent(rewords(['a'], { text: 'Agent' }))
  teammate(server, page, 'Hers')
  world.observer.added(run)
  await wait(4500)
  page.mine(moveOther(310)); await page.save()
  assert.deepEqual([page.note('a').options.text, server.board.nodes[0].options.text], ['Hers', 'Hers'])
  assert.ok(page.plans.every(({ operations }) => operations.every(({ changes }) => changes.text !== 'Agent')), 'and is not seen for a moment either')
})

test('asked before this person\'s words were saved and answered after it: the words stay', async () => {
  const server = stored(), page = openPage(server)
  const run = server.agent(rewords(['a'], { text: 'Agent' }))
  page.mine(words('a', 'Hers'))
  let answer
  page.ask = (roomSays) => { const said = server.ask(roomSays); return page.asked.length > 1 ? said : new Promise((done) => { answer = () => done(said) }) }
  world.observer.added(run)
  await settled(() => page.asked.length === 1)
  await page.save()
  answer()
  await settled(() => page.asked.length === 2)
  await wait(50)
  assert.deepEqual([page.note('a').options.text, server.board.nodes[0].options.text, page.plans.length], ['Hers', 'Hers', 0])
})

test('a person who may not open the slate any more: asked twice, then no more', async () => {
  const server = stored(), page = openPage(server)
  page.mine(words('a', 'Hers')); await page.save()
  page.ask = async () => null
  world.observer.added(server.agent(rewords(['a'], { text: 'Agent' })))
  await settled(() => page.note('a').options.text === 'Agent' || page.asked.length > 2).catch(() => {})
  await wait(4500)
  assert.deepEqual([page.asked.length, page.note('a').options.text], [2, 'Agent'])
})

test('typed again, the very words an agent once replaced, and not saved yet: they stay', async () => {
  const server = stored(), page = openPage(server)
  world.observer.added(server.agent(rewords(['a'], { text: 'One' })))
  await settled(() => page.note('a').options.text === 'One')
  page.mine(words('a', 'First'))
  world.observer.added(server.agent(rewords(['a'], { text: 'Two' })))
  await wait(80)
  assert.equal(page.note('a').options.text, 'First')
  page.mine(moveOther(310)); await page.save()
  assert.equal(server.board.nodes[0].options.text, 'First')
})

test('words typed and not saved when their person keeps an agent\'s words for the note: the kept ones stand', async () => {
  const server = stored(), page = openPage(server)
  page.mine(words('a', 'Hers'))
  const run = server.agent(rewords(['a'], { text: 'Kept' }))
  await expectOwnRuns(page.slate, Promise.resolve(run.revision))
  world.observer.added(run)
  await settled(() => page.note('a').options.text === 'Kept' && page.slate.saveBase.notes.get('a')['options.text'] === '"Kept"')
  page.mine(moveOther(310)); await page.save()
  assert.equal(server.board.nodes[0].options.text, 'Kept')
})

test('a page that only looks on asks nothing, and draws the edit as it always was', async () => {
  const server = stored(), page = openPage(server)
  page.slate.isReadOnly = () => true
  page.theirs(words('a', 'Theirs'))
  world.observer.added(server.agent(rewords(['a'], { text: 'Agent' })))
  await settled(() => page.note('a').options.text === 'Agent')
  assert.deepEqual(page.asked, [])
})

test('words and the size that comes with them are drawn in one step; where the words stay, the size is as it is stored', async () => {
  for (const newer of ['agent', 'herself']) {
    const server = stored(), page = openPage(server)
    if (newer === 'agent') { page.mine(words('a', 'Hers')); await page.save() }
    const run = server.agent(rewords(['a'], { text: 'Agent', width: 300, backgroundColor: '#ff8800' }))
    if (newer === 'herself') page.mine(words('a', 'Hers'))
    world.observer.added(run)
    await settled(() => page.note('a').options.width === 300 && page.slate.saveBase.notes.get('a')['options.width'] === '300')
    assert.equal(page.note('a').options.text, newer === 'agent' ? 'Agent' : 'Hers')
    const drawn = page.plans.map((plan) => plan.operations.flatMap(({ changes }) => Object.keys(changes)))
    assert.deepEqual(drawn, newer === 'agent' ? [['backgroundColor'], ['text', 'width']] : [['backgroundColor'], ['width']])
    page.mine(moveOther(310)); await page.save()
    assert.deepEqual([server.board.nodes[0].options.text, server.board.nodes[0].options.width], [page.note('a').options.text, 300], newer)
  }
})

test('while the server cannot say yet which words are the newer, the size that comes with them waits too', async () => {
  const server = stored(), page = openPage(server)
  page.theirs(words('a', 'Theirs'))
  world.observer.added(server.agent(rewords(['a'], { text: 'Agent', width: 300 })))
  for (let i = 0; page.note('a').options.text !== 'Agent' && i < 120; i += 1) await wait(50)
  assert.deepEqual([page.note('a').options.text, page.note('a').options.width], ['Agent', 300])
  assert.deepEqual(page.plans.map((plan) => plan.operations.flatMap(({ changes }) => Object.keys(changes))), [['text', 'width']])
})

test('a person\'s own Keep is drawn in one step, without what they changed after it', async () => {
  for (const after of [false, true]) {
    const server = stored(), page = openPage(server)
    page.mine(words('a', 'Hers')); await page.save()
    const run = server.agent(rewords(['a', 'b'], { text: 'Kept', backgroundColor: '#ff8800' }))
    await expectOwnRuns(page.slate, Promise.resolve(run.revision))
    if (after) page.mine(words('a', 'Hers again'))
    world.observer.added(run)
    await settled(() => page.note('b').options.text === 'Kept' && page.slate.saveBase.notes.get('b')['options.text'] === '"Kept"')
    await wait(50)
    assert.deepEqual([page.note('a').options.text, page.note('a').options.backgroundColor, page.plans.length], [after ? 'Hers again' : 'Kept', '#ff8800', 1])
    page.mine(moveOther(310)); await page.save()
    assert.equal(server.board.nodes[0].options.text, page.note('a').options.text)
  }
})

test('the server answers with values of the notes asked about, as they are stored, and nothing else', async () => {
  const server = stored()
  server.agent(rewords(['a'], { text: 'Agent' }))
  const asks = (id, path, value) => ({ id, path, value: JSON.stringify(value) })
  assert.deepEqual(await server.ask([asks('a', 'options.text', 'First'), asks('b', 'options.text', 'Hers'), asks('gone', 'options.text', 'x')]), {
    stored: [asks('a', 'options.text', 'Agent')],
    now: [{ ...asks('a', 'options.text', 'Agent'), by: [2] }, asks('b', 'options.text', 'Other'), { id: 'gone', path: 'options.text', value: 'null' }],
  })
  for (const wrong of [null, 'a', {}, [null], [{ id: { $ne: 1 }, path: 'options.text', value: '"x"' }], [asks('a', 'relationships', [])], [asks('a', 'options.id', 'a')], [{ id: 'a', path: 'options.text', value: 'no text' }], Array(2001).fill(asks('a', 'options.text', 'First'))]) assert.deepEqual(await server.ask(wrong), { stored: [], now: [] })
})

test('a server without the marks: drawn as it always was', async () => {
  const server = stored({ marks: false }), page = openPage(server)
  page.mine(words('a', 'Hers')); await page.save()
  world.observer.added(server.agent(rewords(['a'], { text: 'Agent' })))
  await settled(() => page.note('a').options.text === 'Agent')
  assert.equal(page.asked.length, 1)
})

test('an arranged group: the note a person moved after it stays where they put it, the others go', async () => {
  const server = stored(), page = openPage(server)
  const run = server.agent({ message: 'x', operations: [{ kind: 'arrange_nodes', target: { ids: ['a', 'b'] }, layout: 'align-left' }, { kind: 'update_nodes', target: { ids: ['b'] }, changes: { x: 700, text: 'Agent' } }] })
  page.mine(moveOther(900))
  const saved = page.save()
  world.observer.added(run)
  await saved
  await settled(() => page.note('b').options.text === 'Agent')
  await wait(50)
  page.mine(words('a', 'x')); await page.save()
  assert.deepEqual([placeOf(page.note('b')), placeOf(server.board.nodes[1])], [900, 900])
})

// A note that is stored and not on the page: only reading the slate anew brings it, so the page says so (NewerSlate).
const without = (page, id) => [clone(page.slate.nodes.allNodes.filter((one) => one.options.id !== id)), page.slate.options, { added: [], removed: [], changed: [] }]
const tells = async (page) => { await wait(900); return page.lacks }
test('her own words left the screen with a teammate\'s undo that did not take the note away: the page says so, once', async () => {
  const server = stored(), page = openPage(server)
  page.mine({ type: 'onNodeTextChanged', data: { id: 'a', text: 'Hers' } })
  await page.save()
  page.whole(...without(page, 'a'))
  assert.equal(await tells(page), 1)
  const { length } = page.asked
  page.theirs(moveOther(300))
  assert.equal(await tells(page), 1)
  assert.equal(page.asked.length, length, 'and asks no more')
})
test('... also where an agent took the note away and a teammate writes on it: it is stored again', async () => {
  const server = stored(), page = openPage(server)
  world.observer.added(server.agent({ message: 'x', operations: [{ kind: 'delete_nodes', target: { ids: ['a'] } }] }))
  await page.drawn
  server.board.nodes.push(note('a', 'Theirs', 0))
  page.theirs({ type: 'onNodeTextChanged', data: { id: 'a', text: 'Theirs' } })
  assert.equal(await tells(page), 1)
})
test('... written right before the page looks, and saved only after that: it looks once more', async () => {
  const server = stored(), page = openPage(server)
  world.observer.added(server.agent({ message: 'x', operations: [{ kind: 'delete_nodes', target: { ids: ['a'] } }] }))
  await page.drawn
  page.theirs({ type: 'onNodeTextChanged', data: { id: 'a', text: 'The' } })
  await wait(400)
  page.theirs({ type: 'onNodeTextChanged', data: { id: 'a', text: 'Theirs' } })
  await wait(250)
  assert.equal(page.asked.length, 1)
  server.board.nodes.push(note('a', 'Theirs', 0))
  assert.equal(await tells(page), 1)
})
test('... a whole slate that takes a while to draw is looked at once it is drawn', async () => {
  const server = stored(), page = openPage(server)
  page.mine({ type: 'onNodeTextChanged', data: { id: 'a', text: 'Hers' } })
  await page.save()
  page.arrives(...without(page, 'a'), 150)
  assert.equal(await tells(page), 1)
})
test('... not where the note is not stored any more, was taken away here, or stands on the page; and it is not asked for ever', async () => {
  const server = stored(), page = openPage(server)
  page.mine({ type: 'onNodeTextChanged', data: { id: 'a', text: 'Hers' } })
  assert.equal(await tells(page), 0)
  assert.equal(page.asked.length, 0, 'it stands on the page')
  server.board.nodes = server.board.nodes.filter((one) => one.options.id !== 'a')
  page.whole(...without(page, 'a'))
  assert.equal(await tells(page), 0)
  // (what was changed right before it asked may not have been saved: once more)
  for (const x of [300, 310, 320]) { page.theirs(moveOther(x)); assert.equal(await tells(page), 0) }
  assert.equal(page.asked.length, 2, 'nobody worked on it since')
  // (somebody writes on it again, and it is stored)
  server.board.nodes.push(note('a', 'Again', 0))
  page.theirs({ type: 'onNodeTextChanged', data: { id: 'a', text: 'Again' } })
  assert.equal(await tells(page), 1)
  const other = openPage(stored())
  other.mine({ type: 'onNodeTextChanged', data: { id: 'a', text: 'Hers' } })
  other.whole(...without(other, 'a').slice(0, 2), { added: [], removed: ['a'], changed: [] })
  assert.equal(await tells(other), 0)
  assert.equal(other.asked.length, 0, 'the undo took it away')
})
test('... nor to somebody who only looks, nor without an answer; a server without the marks says nothing of it', async () => {
  const lacks = async (server, more) => {
    const page = openPage(server)
    more(page)
    page.theirs({ type: 'onNodeTextChanged', data: { id: 'a', text: 'Theirs' } })
    page.whole(...without(page, 'a'))
    return [await tells(page), page.asked.length]
  }
  assert.deepEqual(await lacks(stored(), (page) => { page.slate.isReadOnly = () => true }), [0, 0])
  assert.deepEqual(await lacks(stored(), (page) => { page.slate.isCommentOnly = () => true }), [0, 0], 'only comments')
  assert.deepEqual(await lacks(stored(), (page) => { page.ask = async () => { throw new Error('no connection') } }), [0, 1])
  assert.deepEqual(await lacks(stored(), (page) => { page.ask = async () => null }), [0, 1])
  assert.deepEqual(await lacks(stored({ marks: false }), () => {}), [0, 1])
})
test('... nor where the slate was left while the server was asked', async () => {
  const server = stored(), page = openPage(server)
  page.ask = async (roomSays) => { page.slate.onDrew = null; return server.ask(roomSays) }
  page.theirs({ type: 'onNodeTextChanged', data: { id: 'a', text: 'Theirs' } })
  page.whole(...without(page, 'a'))
  assert.deepEqual([await tells(page), page.asked.length], [0, 1])
})

// An earlier version put back between agents' edits: what this page remembers of the edits before it is over (saveSlateLite.js drewRestored).
const V = () => [note('a', 'First', 0), note('b', 'Other', 200)]
test('a version is put back, and then a teammate\'s whole slate from before it comes: the version stays, here and stored', async () => {
  const server = stored(), page = openPage(server)
  world.observer.added(server.agent(rewords(['a'], { text: 'Agent' })))
  await settled(() => page.note('a').options.text === 'Agent')
  await page.version(V())
  assert.equal(page.note('a').options.text, 'First')
  world.observer.added(server.agent({ message: 'x', operations: [{ kind: 'update_nodes', target: { ids: ['a'] }, changes: { x: 40 } }] }))
  await settled(() => placeOf(page.note('a')) === 40)
  // (their undo of a move of b: it names b, and has a as it was before the version)
  page.whole([note('a', 'Agent', 40), note('b', 'Other', 260)], page.slate.options, { changed: [{ id: 'b', keys: ['xPos'] }], added: [], removed: [] })
  page.mine(moveOther(270)); await page.save()
  assert.equal(server.board.nodes[0].options.text, 'First')
  await settled(() => page.note('a').options.text === 'First')
})
test('an agent takes a note away, a teammate\'s old whole slate draws it again and she holds it, and a version that has it is put back: it stays once she lets go', async () => {
  const server = stored(), page = openPage(server)
  const old = clone(server.board.nodes)
  world.observer.added(server.agent({ message: 'x', operations: [EDITS['a note taken away'].operation] }))
  await settled(() => !page.note('a'))
  await wait(20)
  page.whole(old, page.slate.options, ELSEWHERE)
  page.slate.nodes.allNodes.find(({ options }) => options.id === 'a').isDragging = true
  await wait(1500)
  assert.ok(page.note('a'))
  // (it is drawn once nothing is in hand)
  const version = page.version(V())
  await wait(300)
  for (const one of page.slate.nodes.allNodes) one.isDragging = false
  await version
  await wait(2000)
  await page.save()
  assert.deepEqual([page.slate.nodes.allNodes, server.board.nodes].map((all) => all.map(({ options }) => options.id).toSorted()), [['a', 'b'], ['a', 'b']])
})
test('a save made before the version is answered after it: the edit from before the version stays over, the one after it is joined', async () => {
  const server = stored(), page = openPage(server)
  let release; page.hold(new Promise((done) => { release = done }))
  page.mine(moveOther(290))
  const saving = page.save()
  await settled(() => placeOf(server.board.nodes[1]) === 290)
  world.observer.added(server.agent(rewords(['a'], { text: 'Agent' })))
  await settled(() => page.note('a').options.text === 'Agent')
  await page.version(V())
  world.observer.added(server.agent({ message: 'x', operations: [{ kind: 'update_nodes', target: { ids: ['b'] }, changes: { text: 'After' } }] }))
  await settled(() => page.note('b').options.text === 'After')
  release(); await saving; page.hold(null)
  const { changed, added, removed } = page.unsaved()
  assert.deepEqual([changed.map(({ id, paths }) => [id, paths]), added, removed], [[], [], []])
  assert.deepEqual(server.board.nodes.map((one) => one.options.text), ['First', 'After'])
})
test('the version holds the very words that are being asked about: the edit from before it is not drawn over them', async () => {
  const server = stored(), page = openPage(server)
  page.mine(words('a', 'Hers')); await page.save()
  let answer; page.ask = async (roomSays) => { const said = await server.ask(roomSays); await new Promise((done) => { answer = done }); return said }
  world.observer.added(server.agent(rewords(['a'], { text: 'Agent' })))
  await settled(() => Boolean(answer))
  await page.version([note('a', 'Hers', 0), note('b', 'Other', 200)])
  page.ask = server.ask
  answer()
  await wait(200)
  assert.deepEqual([page.note('a').options.text, server.board.nodes[0].options.text], ['Hers', 'Hers'])
  page.mine(moveOther(270)); await page.save()
  assert.equal(server.board.nodes[0].options.text, 'Hers')
})
test('an agent rewords a and deletes b, a version brings both back: what is changed there back and forth is saved, and so is b taken away again', async () => {
  const server = stored(), page = openPage(server)
  world.observer.added(server.agent(rewords(['a'], { text: 'Agent' })))
  world.observer.added(server.agent({ message: 'x', operations: [{ kind: 'delete_nodes', target: { ids: ['b'] } }] }))
  await settled(() => page.note('a').options.text === 'Agent' && !page.note('b'))
  await page.version(V())
  page.mine(words('a', 'x')); await page.save()
  assert.equal(server.board.nodes[0].options.text, 'x')
  page.mine(words('a', 'First')); await page.save()
  assert.equal(server.board.nodes[0].options.text, 'First')
  // (a teammate sets the edit's value by its name: that is their change, and goes along)
  page.theirs(words('a', 'Agent')); page.mine(moveOther(270)); await page.save()
  assert.equal(server.board.nodes[0].options.text, 'Agent')
  page.gone('b'); await page.save()
  assert.deepEqual(server.board.nodes.map((one) => one.options.id), ['a'])
})
test('an agent\'s edit after a version is drawn at once: what this page saved or heard there before the version asks nothing any more', async () => {
  for (const before of ['saved here', 'heard']) {
    const server = stored(), page = openPage(server)
    if (before === 'heard') { server.board.nodes[0].options.text = 'First'; page.theirs(words('a', 'First')) } else { page.mine(words('a', 'Hers')); await page.save() } // eslint-disable-line no-await-in-loop
    await page.version(V()) // eslint-disable-line no-await-in-loop
    let asked = 0
    page.ask = async (roomSays) => { asked += 1; return server.ask(roomSays) }
    world.observer.added(server.agent(rewords(['a'], { text: 'After' })))
    await settled(() => page.note('a').options.text === 'After') // eslint-disable-line no-await-in-loop
    assert.equal(asked, 0, before)
  }
})
test('words written over a version stay when a teammate\'s old whole slate brings the version\'s words again', async () => {
  const server = stored(), page = openPage(server)
  await page.version([note('a', 'Earlier', 0), note('b', 'Other', 200)])
  world.observer.added(server.agent(rewords(['a'], { text: 'Agent' })))
  await settled(() => page.note('a').options.text === 'Agent')
  page.mine(words('a', 'x')); await page.save()
  page.whole([note('a', 'Earlier', 0), note('b', 'Other', 260)], page.slate.options, { changed: [{ id: 'b', keys: ['xPos'] }], added: [], removed: [] })
  page.mine(moveOther(270)); await page.save()
  assert.equal(server.board.nodes[0].options.text, 'x')
})
const oldWhole = (page, a) => page.whole([note('a', a, 0), note('b', 'Other', 260)], page.slate.options, { changed: [{ id: 'b', keys: ['xPos'] }], added: [], removed: [] })
test('the page looks what is stored, and a version is put back before the answer comes: what the answer says is not drawn over it', async () => {
  const server = stored(), page = openPage(server)
  world.observer.added(server.agent(rewords(['a'], { text: 'Agent' })))
  await settled(() => page.note('a').options.text === 'Agent')
  let answer; page.ask = async (roomSays) => { const said = await server.ask(roomSays); await new Promise((done) => { answer = done }); return said }
  oldWhole(page, 'First'); page.mine(moveOther(270)); await page.save()
  await settled(() => Boolean(answer))
  await page.version(V())
  answer()
  await wait(200)
  assert.deepEqual([page.note('a').options.text, server.board.nodes[0].options.text], ['First', 'First'])
})
test('a teammate\'s words the page asked about once, and a version that has the same: an agent\'s edit after it asks nothing', async () => {
  const server = stored(), page = openPage(server)
  page.theirs(words('a', 'Ben'))
  world.observer.added(server.agent(rewords(['a'], { text: 'Agent' })))
  server.board.nodes[0].options.text = 'Ben' // (Ben's own save, after the edit)
  await settled(() => page.asked.length === 1)
  await wait(50)
  assert.equal(page.note('a').options.text, 'Ben')
  await page.version([note('a', 'Ben', 80), note('b', 'Other', 200)])
  let asked = 0
  page.ask = async (roomSays) => { asked += 1; return server.ask(roomSays) }
  world.observer.added(server.agent(rewords(['a'], { text: 'After' })))
  await settled(() => page.note('a').options.text === 'After')
  assert.equal(asked, 0)
})
test('a teammate\'s words written over a version stay stored when another\'s old whole slate brings the version\'s words again', async () => {
  const server = stored(), page = openPage(server)
  await page.version([note('a', 'Earlier', 0), note('b', 'Other', 200)])
  page.theirs(words('a', 'Ben'))
  world.observer.added(server.agent(rewords(['a'], { text: 'Agent' })))
  server.board.nodes[0].options.text = 'Ben' // (Ben's own save, after the edit: the page asks, and has it as stored)
  await settled(() => page.asked.length === 1)
  await wait(50)
  page.mine(moveOther(250)); await page.save()
  oldWhole(page, 'Earlier'); page.mine(moveOther(270)); await page.save()
  assert.equal(server.board.nodes[0].options.text, 'Ben')
})
test('an old whole slate drew over an agent\'s words, and a version came after: words typed there and taken back say nothing of the note', async () => {
  const server = stored(), page = openPage(server)
  world.observer.added(server.agent(rewords(['a'], { text: 'Agent' })))
  await settled(() => page.note('a').options.text === 'Agent')
  oldWhole(page, 'First'); page.mine(moveOther(270)); await page.save()
  await page.version(V())
  page.mine(words('a', 'x')); page.mine(words('a', 'First')); page.mine(moveOther(280))
  server.board.nodes[0].options.text = 'Ben' // (a teammate's save this page has not heard of)
  await page.save()
  assert.equal(server.board.nodes[0].options.text, 'Ben')
})
test('a save answered after a version was drawn: an agent\'s edit after that asks nothing about what the save said', async () => {
  const server = stored(), page = openPage(server)
  let release; page.hold(new Promise((done) => { release = done }))
  page.mine(words('a', 'Hers'))
  const saving = page.save()
  await settled(() => server.board.nodes[0].options.text === 'Hers')
  await page.version(V())
  release(); await saving; page.hold(null)
  let asked = 0
  page.ask = async (roomSays) => { asked += 1; return server.ask(roomSays) }
  world.observer.added(server.agent(rewords(['a'], { text: 'After' })))
  await settled(() => page.note('a').options.text === 'After')
  assert.equal(asked, 0)
})
