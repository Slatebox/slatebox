// Drill stops (course-slate A8): a deck that moves between slates, played with the engine's drill zoom and no route
// change. A course too big for one slate is split per era (course-compile.mjs) and its tour drills into each era's
// slate through the era's door and back out; any slate presentation may carry a drill step too. These tests hold:
//   - the deck's slates, their tree, the move between any two steps and the slates fetched ahead (presentationDrill);
//   - the stack (liveDeckStack.mjs) on the real compiled AI course, with the real engine Camera: a drill in mounts the
//     era's slate in its own engine instance over the overview (kept alive, hidden), Back drills out and destroys it,
//     ten round trips leave no engine instance behind, the next slate's JSON is fetched before its step, the page's
//     address and history are never touched, and a resume inside an era slate mounts only that slate;
//   - a plain presentation: its deck keeps a drill step when saved (every other deck reads back as before), and Present
//     plays it (LiveStage mounts the stack only for a deck on several slates; the child comes from presentations.stepSlate).
// Run: node --test scripts/presentation-drill.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Camera } from 'slateboxjs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compileCourse, slateOperations } from '../web/app/imports/api/common/learn/course-compile.mjs'
import {
  ROOT_SLATE, isStacked, moveBetween, rootSlateOf, slateChain, slateTree, slatesAhead, stepSlates,
} from '../web/app/imports/ui/components/presentations/presentationDrill.mjs'
import { mountLiveDeckStack, mountPresentation } from '../web/app/imports/ui/components/presentations/liveDeckStack.mjs'
import { sanitizeBakedDeck } from '../web/app/server/methods/presentationDeck.mjs'
import { readStepSlate } from '../web/app/server/methods/presentationStepSlateRead.mjs'

const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')

// ---- the compiled AI course, split per era (each era its own slate, the tour drilling through the doors) ----------
const AI = LIBRARY_COURSES.find((entry) => entry.slug === 'ai-2010-2026')
const SPLIT = compileCourse(AI.script, { path: AI.steps, split: 'era' })
const TOUR = SPLIT.tour
const ROOT = TOUR.steps[0].slate
const drawSlate = (slate) => {
  let doc = { options: { name: slate.title, description: '' }, nodes: [] }
  const ops = slateOperations(slate)
  for (let i = 0; i < ops.length; i += 50) doc = applyPlanToJSON(doc, { message: 'test', operations: ops.slice(i, i + 50) }, { userMessage: 'test', requireMatches: true }).slate
  return doc
}
const JSONS = Object.fromEntries(SPLIT.slates.map((s) => [s.key, drawSlate(s)]))
const firstIndex = (pred) => TOUR.steps.findIndex(pred)
const DRILL_IN = firstIndex((s) => s.via === 'drill' && s.drill && !s.drill.exit)
const DRILL_OUT = firstIndex((s) => s.via === 'drill' && s.drill?.exit)
const CHILD = TOUR.steps[DRILL_IN].slate

// ---- a document and an engine just real enough: the real engine Camera over a canvas that records its viewbox -----
function fakeDocument() {
  const history = { pushes: 0, replaces: 0, pushState() { this.pushes += 1 }, replaceState() { this.replaces += 1 } }
  const location = { href: 'https://app.test/learn/ai-2010-2026', assign() { throw new Error('the page moved') } }
  const element = (tag) => {
    const el = {
      // every box fills the 1440 x 900 page (a layer is inset: 0 over the host), so the camera works in real numbers
      tag, children: [], parent: null, style: { setProperty() {} }, attributes: {}, className: '', id: '', textContent: '', inert: false, clientWidth: 1440, clientHeight: 900,
      setAttribute(k, v) { this.attributes[k] = String(v) },
      getAttribute(k) { return this.attributes[k] },
      removeAttribute(k) { delete this.attributes[k] },
      appendChild(child) { child.parent = this; this.children.push(child); return child },
      append(...kids) { kids.forEach((k) => this.appendChild(k)) },
      remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null },
      animate() {},
      querySelector: () => null,
      querySelectorAll: () => [],
    }
    return el
  }
  const doc = { getElementById: () => null, defaultView: { matchMedia: () => ({ matches: false }), history, location } }
  doc.createElement = (tag) => Object.assign(element(tag), { ownerDocument: doc })
  doc.head = doc.createElement('head')
  return { doc, history, location }
}

function fakeEngine() {
  const world = { made: 0, destroyed: 0, live: new Set(), drills: [] }
  function Facade() {
    const views = []
    const nodes = new Map()
    const slate = {
      canvas: { viewbox: (x, y, width, height) => { if (x === undefined) return views.at(-1); views.push({ x, y, width, height }) } },
      nodes: { allNodes: [], one: (id) => nodes.get(String(id)) || null },
      loadJSON: async (json) => {
        for (const node of json.nodes || []) {
          const o = node.options
          nodes.set(String(o.id), { options: { id: o.id, x: o.xPos, y: o.yPos, width: o.width, height: o.height } })
        }
        slate.name = json.options?.name
      },
      disablePanZoom() {},
      destroy() { if (world.live.delete(slate)) world.destroyed += 1 },
    }
    slate.camera = new Camera(slate)
    const drill = slate.camera.drill.bind(slate.camera)
    slate.camera.drill = (input, opts) => { world.drills.push({ slate: slate.name, kind: input.kind }); return drill(input, opts) }
    world.made += 1
    world.live.add(slate)
    this.init = async () => ({ v2: slate, destroy: () => slate.destroy() })
  }
  return { Slatebox: { slate: Facade }, world }
}

function stage({ deck = TOUR, start = 0, reduced = false, slateKey = null, jsons = JSONS } = {}) {
  const { doc, history, location } = fakeDocument()
  const host = { ownerDocument: doc, clientWidth: 1440, clientHeight: 900, children: [], appendChild(child) { child.parent = this; this.children.push(child); return child } }
  const { Slatebox, world } = fakeEngine()
  const loads = []
  const loadSlate = async (key) => { loads.push(key); return structuredClone(jsons[key]) }
  const steps = []
  const slates = []
  const mount = (extra = {}) => mountPresentation({
    host, Slatebox, deck, slateKey, slateJSON: structuredClone(jsons[rootSlateOf(deck, slateKey)]), loadSlate, start, reduced,
    onStep: (e) => steps.push(e), onSlate: (e) => slates.push(e.key), ...extra,
  })
  return { host, doc, history, location, world, loads, steps, slates, mount }
}
const layersIn = (host) => host.children[0]?.children?.filter((c) => c.className === 'sbp-layer') || []
const shownLayers = (host) => layersIn(host).filter((c) => c.attributes['data-hidden'] === undefined)

// ---- the deck's slates -------------------------------------------------------------------------------------------

test('a course split per era: every step names its slate, the eras sit under the overview, and each drill goes through a door note', () => {
  assert.equal(SPLIT.stats.split, 'era', 'compiled as a series of slates')
  assert.ok(SPLIT.slates.length >= 3)
  assert.ok(DRILL_IN > 0 && DRILL_OUT > DRILL_IN)
  const keys = stepSlates(TOUR)
  assert.equal(rootSlateOf(TOUR), ROOT)
  assert.ok(isStacked(TOUR))
  const tree = slateTree(TOUR)
  for (const s of SPLIT.slates.filter((x) => x.key !== ROOT)) {
    assert.equal(tree[s.key]?.parent, ROOT, `${s.key} drills out to the overview`)
    assert.ok(JSONS[ROOT].nodes.some((n) => n.options.id === tree[s.key].note), `${s.key}'s door note is on the overview`)
    assert.deepEqual(slateChain(tree, s.key), [ROOT, s.key])
  }
  // every change of slate in the tour is a drill (in or out), none a cut
  for (let i = 1; i < keys.length; i++) {
    const move = moveBetween(TOUR, i - 1, i)
    if (keys[i] === keys[i - 1]) assert.equal(move.kind, 'pan', `step ${i}`)
    else assert.ok(move.kind === 'in' || move.kind === 'out', `step ${i}: ${move.kind}`)
  }
  // Back undoes a drill with the opposite drill
  assert.equal(moveBetween(TOUR, DRILL_IN, DRILL_IN - 1).kind, 'out')
  assert.equal(moveBetween(TOUR, DRILL_OUT, DRILL_OUT - 1).kind, 'in')
  // a jump from one era's slate to another's crosses the tree: a cut
  const otherEra = keys.findIndex((k) => k !== ROOT && k !== CHILD)
  assert.equal(moveBetween(TOUR, DRILL_IN, otherEra).kind, 'cut')
  // the first landing anywhere is a cut onto that slate
  assert.deepEqual(moveBetween(TOUR, -1, DRILL_IN + 1), { kind: 'cut', key: CHILD })
})

test('a course tour names its root in its learn record: the root is that slate even when the first step plays elsewhere', () => {
  const deck = { version: 5, learn: { itemId: 'i', version: 1, root: 'overview', slates: {} }, steps: [{ slate: 'era-1' }, { slate: 'overview' }] }
  assert.equal(rootSlateOf(deck), 'overview')
  assert.equal(rootSlateOf(deck, 'host'), 'host', 'the host still says first')
  assert.equal(rootSlateOf({ steps: [{ slate: 'a' }] }), 'a')
})

test('the slates fetched ahead: the next slate the tour moves to, the one it came from, and the slate above', () => {
  const tree = slateTree(TOUR)
  // on the door stop (just before the drill), the era's slate is fetched
  assert.deepEqual(slatesAhead(TOUR, DRILL_IN - 1, { tree })[0], CHILD)
  // inside the era, the overview (Back, and the drill out) is fetched
  assert.ok(slatesAhead(TOUR, DRILL_IN + 1, { tree }).includes(ROOT))
  // never the slate shown
  for (let i = 0; i < TOUR.steps.length; i++) assert.ok(!slatesAhead(TOUR, i, { tree }).includes(stepSlates(TOUR)[i]))
})

test('a plain deck (no slate on its steps) is one slate: Present mounts the live presenter as it always has', async () => {
  const plain = { version: 5, decor: [], steps: [{ box: { x: 0, y: 0, width: 400, height: 300 }, lit: 'all', camera: { fill: 0.86 } }] }
  assert.equal(isStacked(plain), false)
  assert.equal(rootSlateOf(plain), ROOT_SLATE)
  const s = stage({ deck: plain, jsons: { [ROOT_SLATE]: { options: { name: 'Plain' }, nodes: [] } } })
  const player = await s.mount()
  assert.equal(player.stacked, undefined, 'mountLiveDeck itself, not the stack')
  assert.equal(s.host.children[0].className.split(' ')[0], 'sbp-host', 'the same DOM as before: no stack around it')
  player.destroy()
})

// ---- the stack on the compiled course ----------------------------------------------------------------------------

test('drilling into an era and back: a second engine instance over the overview, no route change, the overview kept alive', async () => {
  const s = stage()
  const player = await s.mount()
  assert.equal(s.world.made, 1, 'one engine to start')
  await player.goTo(0, { instant: true })
  for (let i = 1; i < DRILL_IN; i++) await player.goTo(i)
  assert.ok(s.loads.includes(CHILD), 'the era slate was fetched before its step')
  const fetchedBefore = s.loads.filter((k) => k === CHILD).length
  await player.goTo(DRILL_IN)
  assert.equal(player.slateKey(), CHILD)
  assert.deepEqual(player.layers(), [ROOT, CHILD], 'the overview kept alive under the era')
  assert.equal(s.world.live.size, 2)
  assert.equal(s.loads.filter((k) => k === CHILD).length, fetchedBefore, 'the drill used the JSON fetched ahead (no second fetch)')
  assert.deepEqual(s.world.drills.slice(-2).map((d) => d.kind), ['dive', 'enter'], 'the overview dives, the era enters')
  assert.equal(shownLayers(s.host).length, 1, 'one slate shown at a time')
  assert.equal(shownLayers(s.host)[0].attributes['data-slate-key'], CHILD)
  assert.equal(player.slate.name, JSONS[CHILD].options.name, 'the controller speaks for the slate shown')
  // the stack lands, then reports it: flying, then landed, on the drill step
  const onDrill = s.steps.filter((e) => e.index === DRILL_IN)
  assert.deepEqual(onDrill.map((e) => e.flying), [true, false])
  assert.deepEqual(s.slates, [ROOT, CHILD])
  // Back: the era shrinks into its door, is destroyed, and the overview returns
  await player.goTo(DRILL_IN - 1)
  assert.equal(player.slateKey(), ROOT)
  assert.deepEqual(player.layers(), [ROOT])
  assert.equal(s.world.live.size, 1)
  assert.equal(s.world.destroyed, 1)
  assert.deepEqual(s.world.drills.slice(-2).map((d) => d.kind), ['exit', 'return'])
  // no route change, ever
  assert.equal(s.history.pushes, 0)
  assert.equal(s.history.replaces, 0, 'the stack leaves the address to its host (learn mode replaces ?step=)')
  player.destroy()
  assert.equal(s.world.live.size, 0)
  assert.equal(s.host.children.length, 0, 'nothing left in the host')
})

test('ten round trips into an era and back leave no engine instance behind', async () => {
  const s = stage()
  const player = await s.mount()
  await player.goTo(DRILL_IN - 1, { instant: true })
  for (let trip = 0; trip < 10; trip++) {
    await player.goTo(DRILL_IN)
    assert.equal(s.world.live.size, 2, `trip ${trip + 1}: in`)
    await player.goTo(DRILL_IN - 1)
    assert.equal(s.world.live.size, 1, `trip ${trip + 1}: out`)
    assert.equal(layersIn(s.host).length, 1, `trip ${trip + 1}: one layer in the page`)
  }
  const stats = player.stats()
  assert.equal(stats.mounted - stats.destroyed, stats.alive)
  assert.equal(stats.alive, 1)
  assert.equal(s.world.made - s.world.destroyed, 1)
  assert.equal(s.loads.filter((k) => k === CHILD).length, 1, 'the era\'s JSON fetched once for all ten trips')
  player.destroy()
  assert.equal(s.world.made, s.world.destroyed)
})

test('the stack hands view() and look(box) to the slate on show, so a course resumes an explore view inside an era', async () => {
  const s = stage()
  const player = await s.mount()
  assert.equal(typeof player.view, 'function')
  assert.equal(typeof player.look, 'function')
  await player.goTo(DRILL_IN, { instant: true })
  assert.equal(player.slateKey(), CHILD)
  assert.equal(player.view(), null, 'resting on the stop: nothing to keep')
  player.destroy()
})

test('the whole tour forward and back: never more than two engines, and every slate left behind is destroyed', async () => {
  const s = stage()
  const player = await s.mount()
  await player.goTo(0, { instant: true })
  let most = 0
  for (let i = 1; i < TOUR.steps.length; i++) { await player.goTo(i); most = Math.max(most, s.world.live.size) }
  for (let i = TOUR.steps.length - 2; i >= 0; i--) { await player.goTo(i); most = Math.max(most, s.world.live.size) }
  assert.equal(most, 2)
  assert.equal(player.slateKey(), ROOT)
  assert.equal(s.world.live.size, 1)
  player.destroy()
})

test('a resume inside an era slate mounts only that slate, lands on the stop, and drills out to an overview it fetched ahead', async () => {
  const at = DRILL_IN + 2
  const s = stage({ start: at })
  const player = await s.mount()
  assert.equal(s.world.made, 1, 'one engine: the era, not the overview first')
  assert.equal(player.slateKey(), CHILD)
  await player.goTo(at, { instant: true })
  assert.equal(player.index(), at)
  assert.deepEqual(s.steps.filter((e) => !e.flying).map((e) => e.index), [at], 'it lands straight on the saved stop')
  assert.ok(s.loads.includes(ROOT) || player.stats().fetched.includes(ROOT), 'the overview fetched ahead for Back')
  await player.goTo(at - 1)
  await player.goTo(DRILL_IN - 1) // back across the door: a drill out
  assert.equal(player.slateKey(), ROOT)
  assert.equal(s.world.live.size, 1)
  assert.deepEqual(s.world.drills.slice(-2).map((d) => d.kind), ['exit', 'return'])
  player.destroy()
})

test('reduced motion: the next slate shows at once (no zoom), with the same stack', async () => {
  const s = stage({ reduced: true })
  const player = await s.mount()
  await player.goTo(DRILL_IN - 1, { instant: true })
  await player.goTo(DRILL_IN)
  assert.deepEqual(player.layers(), [ROOT, CHILD])
  assert.equal(s.world.drills.length, 0, 'no drill flown')
  await player.goTo(DRILL_IN - 1)
  assert.deepEqual(player.layers(), [ROOT])
  assert.equal(s.world.live.size, 1)
  player.destroy()
})

test('a slate that cannot be read: the move fails, the slate shown stays, and the next try fetches again', async () => {
  const s = stage()
  let fail = true
  const player = await s.mount({ loadSlate: async (key) => { s.loads.push(key); if (fail && key === CHILD) throw new Error('offline'); return structuredClone(JSONS[key]) } })
  await player.goTo(DRILL_IN - 1, { instant: true })
  const before = { ...player.slate.camera.current() }
  const errors = []
  const original = console.error
  console.error = (...args) => errors.push(args)
  await player.goTo(DRILL_IN).catch(() => null)
  console.error = original
  assert.equal(player.slateKey(), ROOT)
  assert.equal(s.world.live.size, 1)
  assert.ok(s.world.drills.some((d) => d.kind === 'dive'), 'the overview dove into the door before the era failed to load')
  const after = player.slate.camera.current()
  for (const k of ['cx', 'cy', 'scale']) assert.ok(Number.isFinite(before[k]) && Math.abs(after[k] - before[k]) < 1e-6 * Math.max(1, Math.abs(before[k])), `the overview flies back to the door stop, not left inside the note (${k}: ${before[k]} -> ${after[k]})`)
  assert.equal(player.index(), DRILL_IN - 1)
  fail = false
  await player.goTo(DRILL_IN)
  assert.equal(player.slateKey(), CHILD)
  player.destroy()
})

// ---- a plain presentation with a drill step ----------------------------------------------------------------------

const PARENT_SHARE = 'parentShare01'
const CHILD_SHARE = 'childShare002'
const note = (id, x, y, w = 300, h = 180) => ({ options: { id, text: id, xPos: x, yPos: y, width: w, height: h }, relationships: { associations: [] } })
const PLAIN_JSONS = {
  [PARENT_SHARE]: { options: { name: 'Platform' }, nodes: [note('api', 0, 0), note('db', 600, 0)] },
  [CHILD_SHARE]: { options: { name: 'API internals' }, nodes: [note('auth', 0, 0), note('routes', 500, 300)] },
}
const box = (x, y, width, height) => ({ x, y, width, height })
const PLAIN_DRILL = {
  version: 5, style: null, decor: [], stack: { root: PARENT_SHARE },
  steps: [
    { layout: 'group', box: box(0, 0, 900, 180), lit: 'all', own: [], hide: [], camera: { fill: 0.86, roll: 0 }, reveal: 'fade', duration: 3200, kicker: '', narrative: 'The platform', nodeIds: ['api', 'db'] },
    { layout: 'group', box: box(0, 0, 300, 180), lit: 'all', own: [], hide: [], camera: { fill: 0.86, roll: 0 }, reveal: 'fade', duration: 3200, kicker: '', narrative: 'The API', nodeIds: ['api'] },
    { layout: 'group', box: box(0, 0, 800, 480), lit: 'all', own: [], hide: [], camera: { fill: 0.86, roll: 0 }, reveal: 'fade', duration: 3200, kicker: '', narrative: 'Inside the API', nodeIds: [], slate: CHILD_SHARE, via: 'drill', drill: { from: PARENT_SHARE, to: CHILD_SHARE, note: 'api' } },
    { layout: 'group', box: box(600, 0, 300, 180), lit: 'all', own: [], hide: [], camera: { fill: 0.86, roll: 0 }, reveal: 'fade', duration: 3200, kicker: '', narrative: 'The database', nodeIds: ['db'] },
  ],
}

test('a plain presentation that says it drills (stack) keeps its drill steps when saved; any other deck reads back byte for byte', () => {
  const kept = sanitizeBakedDeck(structuredClone(PLAIN_DRILL))
  assert.deepEqual(kept.stack, { root: PARENT_SHARE })
  // without stack (and without learn) a deck keeps no drill field, as before
  const { stack: _stack, ...unsaid } = structuredClone(PLAIN_DRILL)
  const dropped = sanitizeBakedDeck(unsaid)
  assert.equal(dropped.stack, undefined)
  for (const field of ['slate', 'via', 'drill']) assert.equal(dropped.steps[2][field], undefined, field)
  // a stack keeps only the drill fields: no learn-mode field rides along
  const extra = sanitizeBakedDeck({ ...structuredClone(PLAIN_DRILL), steps: [{ ...PLAIN_DRILL.steps[2], id: 'x', gate: { component: 'c', need: 'answered' }, explore: { box: box(0, 0, 1, 1) } }] })
  for (const field of ['id', 'gate', 'explore']) assert.equal(extra.steps[0][field], undefined, field)
  assert.deepEqual(kept.steps[2].drill, { from: PARENT_SHARE, to: CHILD_SHARE, note: 'api' })
  assert.equal(kept.steps[2].slate, CHILD_SHARE)
  assert.equal(kept.steps[2].via, 'drill')
  for (const i of [0, 1, 3]) assert.equal(JSON.stringify(kept.steps[i]), JSON.stringify(sanitizeBakedDeck({ ...PLAIN_DRILL, steps: [PLAIN_DRILL.steps[i]] }).steps[0]))
  assert.ok(!('slate' in kept.steps[0]) && !('via' in kept.steps[0]) && !('drill' in kept.steps[0]), 'a step on the root gains nothing')
  // a hostile drill is dropped, never kept half made
  const bad = sanitizeBakedDeck({ ...structuredClone(PLAIN_DRILL), steps: [{ ...PLAIN_DRILL.steps[2], slate: '../x', drill: { from: '<p>', to: CHILD_SHARE, note: 'api' } }] })
  assert.ok(!('slate' in bad.steps[0]) && !('drill' in bad.steps[0]) && !('via' in bad.steps[0]))
  // the fixture of decks saved before A3 still reads back unchanged (the A3 test holds that file; here, one more check)
  const before = JSON.parse(readFileSync(new URL('./fixtures/presentation-decks-before-a3.json', import.meta.url), 'utf8'))
  assert.ok(before.decks.length >= 7)
  for (const { name, input, output } of before.decks) assert.equal(JSON.stringify(sanitizeBakedDeck(structuredClone(input))) ?? 'null', output, name)
})

test('a plain presentation plays its drill step: the API note opens its own slate, then the camera comes back to the database', async () => {
  const deck = sanitizeBakedDeck(structuredClone(PLAIN_DRILL))
  assert.equal(rootSlateOf(deck), PARENT_SHARE, 'the slate the first drill starts from is the deck\'s own')
  assert.ok(isStacked(deck))
  const s = stage({ deck, jsons: PLAIN_JSONS })
  const player = await s.mount()
  assert.equal(player.stacked, true)
  await player.goTo(0, { instant: true })
  await player.goTo(1)
  assert.ok(s.loads.includes(CHILD_SHARE), 'the API\'s slate fetched while the API is framed')
  await player.goTo(2)
  assert.equal(player.slateKey(), CHILD_SHARE)
  assert.deepEqual(s.world.drills.map((d) => d.kind), ['dive', 'enter'])
  await player.goTo(3)
  assert.equal(player.slateKey(), PARENT_SHARE)
  assert.deepEqual(s.world.drills.map((d) => d.kind), ['dive', 'enter', 'exit', 'return'])
  assert.equal(s.world.live.size, 1)
  player.destroy()
})

test('presentations.stepSlate: the slate a drill step opens, as the player draws it, only for someone who may read it', async () => {
  const slates = {
    [CHILD_SHARE]: { _id: 's1', shareId: CHILD_SHARE, userId: 'owner', options: { name: 'API internals', isUnlisted: true, secret: 'x' }, nodes: PLAIN_JSONS[CHILD_SHARE].nodes },
    privateOne: { _id: 's2', shareId: 'privateOne', userId: 'owner', options: { name: 'Private' }, nodes: [] },
  }
  const deps = {
    findSlate: async (shareId) => slates[shareId] || null,
    canRead: async (userId, slate) => slate.userId === userId || Boolean(slate.options.isUnlisted),
  }
  const out = await readStepSlate(deps, { userId: null, shareId: CHILD_SHARE })
  const json = JSON.parse(out.slateJSON)
  assert.equal(out.shareId, CHILD_SHARE)
  assert.deepEqual(json.nodes.map((n) => n.options.id), ['auth', 'routes'])
  assert.ok(!('secret' in json.options) && !('isUnlisted' in json.options), 'only what the player draws')
  await assert.rejects(readStepSlate(deps, { userId: 'stranger', shareId: 'privateOne' }), (e) => e.code === 'not_found')
  await assert.rejects(readStepSlate(deps, { userId: null, shareId: 'missing' }), (e) => e.code === 'not_found', 'a missing slate and a private one look the same')
  await assert.rejects(readStepSlate(deps, { userId: null, shareId: '../etc' }), (e) => e.code === 'invalid')
  assert.ok((await readStepSlate(deps, { userId: 'owner', shareId: 'privateOne' })).slateJSON)
})

// ---- wiring ------------------------------------------------------------------------------------------------------

test('Present wiring: LiveStage mounts through mountPresentation and passes the drill loader; BasePresent reads child slates through presentations.stepSlate', () => {
  const stageSrc = app('imports/ui/components/presentations/LiveStage.jsx')
  assert.match(stageSrc, /import \{ mountPresentation \} from '\.\/liveDeckStack\.mjs'/)
  assert.match(stageSrc, /mountPresentation\(\{[^}]*loadSlate/)
  // (there(): in a video's shape a step is the first of its own there; elsewhere it is the step itself)
  assert.match(stageSrc, /start: there\(wanted\.current\)/)
  assert.match(stageSrc, /if \(!from \|\| index < 0\) return index;/)
  const base = app('imports/ui/components/presentations/BasePresent.jsx')
  assert.match(base, /loadSlate=\{stepSlateLoader\(liveDeck\)\}/)
  const loader = app('imports/ui/components/presentations/stepSlate.js')
  assert.match(loader, /Meteor\.callAsync\('presentations\.stepSlate', \{ shareId \}\)/)
  // a course's tour names its slates by key: its learn record maps each to the slate's shareId
  assert.match(loader, /loadStepSlate\(deck\?\.learn\?\.slates\?\.\[key\] \|\| key\)/)
  const methods = app('server/methods/presentationStepSlate.js')
  assert.match(methods, /'presentations\.stepSlate'/)
  assert.match(methods, /canReadSlate/)
  // the stack adds no engine call of its own: only the camera's drill, boxOf and the live presenter (dual-engine rule)
  const stack = app('imports/ui/components/presentations/liveDeckStack.mjs')
  assert.doesNotMatch(stack, /slateEngine\.call/)
  assert.doesNotMatch(stack, /history\.|location\./, 'no route change: the stack never touches the address')
})
