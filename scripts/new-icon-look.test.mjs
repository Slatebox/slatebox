// An icon picked from Custom Shape comes to the slate the way the list shows it (2026-12-26): the list painted a dark
// outline and the slate's fill, the new note wore the default note's look (no border, the sticky note's shadow), and an
// icon of thin lines was a pale smear. The list and the note now ask one place (note-style.mjs newIconLook).
//   node --import ./scripts/one-engine.mjs --test scripts/new-icon-look.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import * as noteStyle from '../web/app/imports/api/common/note-style.mjs'
import { STICKY_CURL } from '../web/app/imports/api/common/sticky-shape.mjs'
import { withIconLooks } from '../web/app/imports/api/common/icon-plan.mjs'
import { createShapeService } from '../web/app/server/shapes/shape-service.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { memoryMongo } from './memory-mongo.mjs'

const { customShapePackage, contrast } = noteStyle
const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

// The real addNote.js, its engine calls stood in for: what it hands the engine and collaborators is what is asked.
const NODE_DIR = new URL('../web/app/imports/ui/components/node/', import.meta.url)
async function loadAddNote() {
  const stand = `const cloneDeep = (x) => (x === undefined ? x : structuredClone(x))
const defaultShapes = [{ key: 'rect', path: 'M1,1 h18 v18 h-18 Z' }]
const pathAtOrigin = (p) => p
const Slatebox = {
  utils: { _transformPath: (p) => p, getBBox: () => ({ width: 60, height: 60 }), guid: () => 'n' + Math.random().toString(36).slice(2) },
  node: class { constructor(options) { this.options = options } position() {} },
}
`
  const source = read('imports/ui/components/node/addNote.js')
    .replace(/^import .* from '(?:lodash\.clonedeep|slateboxjs|\.\/defaultShapes|\.\/pathAtOrigin)'\n/gm, '')
    .replace(/from '(\.[^']+)'/g, (_, path) => `from '${new URL(path, NODE_DIR).href}'`)
  return import(`data:text/javascript,${encodeURIComponent(stand + source)}`)
}
const { default: addNote, noteBase } = await loadAddNote()

const ROCKET = { key: 'customShape', name: 'rocket', d: 'M50 0 L60 10 L60 90 L40 90 Z', path: 'M50 0 L60 10 L60 90 L40 90 Z', aspect: 1 }
const slateOf = (notes = [], style) => ({
  nodes: { allNodes: notes.map((options) => ({ options })), add(node) { this.allNodes.push(node) } },
  noteStyle: style,
  collab: { sent: [], send(pkg) { this.sent.push(pkg) } },
})
const STICKY = Object.freeze({
  id: 's', shape: 'stickynote', vectorPath: STICKY_CURL, backgroundColor: '#fdeea6', foregroundColor: '#1b1f1d',
  borderWidth: 0, borderOpacity: 0, filters: { vect: 'postItNote' }, width: 160, height: 150, xPos: 1, yPos: 1,
})
const shown = (o) => Number(o.borderWidth ?? 1) > 0 && Number(o.borderOpacity ?? 1) > 0
const effect = (o) => o.filters?.vect || null

test('a new icon on an empty slate has the outline the list shows, and no sticky shadow', () => {
  const slate = slateOf()
  const { options } = addNote(slate, ROCKET)
  assert.equal(options.borderWidth, 2)
  assert.equal(options.borderColor, '#333')
  assert.equal(options.borderOpacity, 1)
  assert.equal(effect(options), null)
  assert.equal(options.backgroundColor, '#fdeea6', 'the fill the list shows')
  // collaborators and the saved slate get the same
  assert.equal(slate.collab.sent[0].data.nodeOptions.borderWidth, 2)
})

test('after a sticky note too: its color stays, and the note itself is not touched', () => {
  const slate = slateOf([{ ...STICKY, backgroundColor: '#f8c8dc' }])
  const { options } = addNote(slate, ROCKET)
  assert.equal(options.backgroundColor, '#f8c8dc')
  assert.ok(shown(options))
  assert.equal(effect(options), null)
  assert.deepEqual(slate.nodes.allNodes[0].options, { ...STICKY, backgroundColor: '#f8c8dc' })
})

test('the outline and the fill are apart whatever the fill is, so one of them reads on a light and on a dark slate', () => {
  for (const fill of ['#fdeea6', '#ffffff', '#40709a', '#14201b', '#000000', '#7aa2c8', '#c0392b', '#808080']) {
    const { options } = addNote(slateOf([{ ...STICKY, backgroundColor: fill }]), ROCKET)
    const best = (canvas) => Math.max(contrast(options.borderColor, canvas), contrast(options.backgroundColor, canvas))
    for (const canvas of ['#ffffff', '#14201b']) assert.ok(best(canvas) >= 3, `${fill} on ${canvas}: ${best(canvas).toFixed(2)}`)
  }
})

test('a team\'s own note look keeps its fill, and the icon still has an outline', () => {
  const style = { backgroundColor: '#1f3d33', foregroundColor: '#ffffff', fontFamily: 'Manrope', fontSize: 18 }
  const { options } = addNote(slateOf([], style), ROCKET)
  assert.equal(options.backgroundColor, '#1f3d33')
  assert.equal(options.borderWidth, 2)
  assert.ok(contrast(options.borderColor, '#1f3d33') >= 4.5)
})

test('what somebody chose wins: a border, its color, its dashes, an effect, None on an icon', () => {
  const red = addNote(slateOf([{ ...STICKY, borderWidth: 6, borderColor: '#c0392b', borderOpacity: 1, borderStyle: '-' }]), ROCKET).options
  assert.deepEqual([red.borderWidth, red.borderColor, red.borderStyle], [6, '#c0392b', '-'])
  const soft = addNote(slateOf([{ ...STICKY, filters: { vect: 'dropShadow' } }]), ROCKET).options
  assert.equal(effect(soft), 'dropShadow')
  // an icon somebody took the outline off: the next one is like it
  const slate = slateOf()
  const first = addNote(slate, ROCKET)
  Object.assign(first.options, { borderWidth: 0 })
  assert.equal(shown(addNote(slate, ROCKET).options), false)
})

test('icon after icon; and an ordinary note after an icon is the note it was before', () => {
  const slate = slateOf()
  addNote(slate, ROCKET)
  assert.equal(addNote(slate, ROCKET).options.borderWidth, 2)
  // (the icon's outline is the icon's own: a rounded note after it has none, and the sticky shadow, as today)
  const box = addNote(slate, { key: 'roundedrectangle', path: 'M1,1 h18 v18 h-18 Z' }).options
  assert.equal(shown(box), false)
  assert.equal(effect(box), 'postItNote')
  // the icon's fill, changed by hand, is still what the next note takes
  const blue = slateOf()
  addNote(blue, ROCKET).options.backgroundColor = '#0b3d91'
  assert.equal(addNote(blue, { key: 'rect', path: 'M1,1 h18 v18 h-18 Z' }).options.backgroundColor, '#0b3d91')
  const next = addNote(blue, ROCKET).options
  assert.ok(contrast(next.borderColor, next.backgroundColor) >= 4.5, 'the outline follows the fill')
  // a border somebody gave the notes before the icon comes back too
  const bordered = slateOf([{ ...STICKY, borderWidth: 4, borderColor: '#c0392b', borderOpacity: 1 }])
  addNote(bordered, ROCKET)
  assert.equal(addNote(bordered, { key: 'rect', path: 'M1,1 h18 v18 h-18 Z' }).options.borderWidth, 4)
})

test('a sticky note turned into an icon gets the outline; any other note keeps its own look', () => {
  const packs = customShapePackage(ROCKET, STICKY)
  const after = noteStyle.shapedLook(STICKY)
  assert.deepEqual(packs.filter((p) => p.type === 'onNodeBorderPropertiesChanged').map((p) => [p.data.prop, p.data.val]), [
    ['borderColor', '#333'], ['borderOpacity', 1], ['borderWidth', 2],
  ])
  assert.deepEqual(packs.filter((p) => p.type === 'onNodeEffectChanged').map((p) => p.data.filter), [{ apply: 'vect', id: '' }])
  assert.deepEqual([after.borderWidth, after.borderColor, effect(after)], [2, '#333', null])
  const kept = [
    { ...STICKY, borderWidth: 1, borderColor: '#c0392b', borderOpacity: 1 },
    { ...STICKY, filters: { vect: null } },
    { ...STICKY, shape: 'custom', vectorPath: ROCKET.d }, // an icon already on the slate, however it looks
    { width: 100, backgroundColor: '#ffffff' },
  ]
  for (const options of kept) assert.deepEqual(customShapePackage(ROCKET, options).map((p) => p.type), ['onNodeShapeChanged'])
})

// The real actions on a slate in memory: what is stored afterwards.
async function agentWorld(t, options) {
  const w = makeExecWorld()
  t.after(() => w.close())
  const rows = memoryMongo()
  let n = 0
  const newest = (a, b) => (b.revision ?? 0) - (a.revision ?? 0)
  Object.assign(w.deps.operationRuns, {
    findOneAsync: async (selector) => (await rows.find(selector).toArray()).sort(newest)[0] ?? null,
    insertAsync: (row) => rows.insertOne({ _id: `run-${n++}`, ...row }),
    updateAsync: (selector, update) => rows.updateOne(selector, update),
  })
  w.deps.shapes = createShapeService({ shapes: memoryMongo(), newId: () => 'lib1', request: async () => ({}), run: (fn) => fn() })
  w.deps.loadUser = async (id) => ({ _id: id, orgId: null })
  const principal = await w.principalFor(['slates:read', 'slates:write'])
  const note = () => w.slate('demo').nodes.find((x) => x.options.id === 'welcome').options
  const start = note()
  for (const key of ['borderWidth', 'borderOpacity', 'borderColor', 'filters', 'shape', 'vectorPath', 'fillRule']) delete start[key]
  const { id, xPos, yPos, ...look } = options
  Object.assign(start, look)
  const run = (name, input) => w.registry.run(principal, name, { shareId: 'demo', ...input })
  const edit = (...operations) => run('slates.applyOperations', { plan: { message: 'An icon', operations }, expectedRevision: w.slate('demo').revision ?? 0 })
  return { note, run, edit, stored: () => w.slate('demo').nodes }
}
const lookOf = (o) => [o.shape, o.borderWidth, o.borderColor, o.borderOpacity, effect(o)]
const ICON = { name: 'rocket', d: ROCKET.d }
const shape = (changes = {}, target = { ids: ['welcome'] }) => ({ kind: 'update_nodes', target, changes: { shape: ICON, ...changes } })

test('an agent that gives an untouched sticky note an icon\'s shape gives it the outline: edit_slate and apply_shape', async (t) => {
  const w = await agentWorld(t, STICKY)
  await w.edit(shape())
  assert.deepEqual(lookOf(w.note()), ['custom', 2, '#333', 1, null])
  // and its undo puts the sticky note back (an undo cannot take a border's color off again: it has no width, so none shows)
  await w.run('slates.undo', {})
  assert.deepEqual([w.note().shape, w.note().borderWidth, w.note().borderOpacity, effect(w.note())], ['stickynote', 0, 0, 'postItNote'])
  const by = await agentWorld(t, STICKY)
  await by.run('shapes.apply', { ids: ['welcome'], shape: 'pack:cloud/database' })
  assert.deepEqual(lookOf(by.note()), ['custom', 2, '#333', 1, null])
  // named by its words, not by its id; with a dark fill in the same edit the outline is the light one
  const named = await agentWorld(t, { ...STICKY, text: 'Launch' })
  await named.edit(shape({ backgroundColor: '#14201b' }, { text: 'Launch' }))
  assert.deepEqual(lookOf(named.note()), ['custom', 2, '#fff', 1, null])
})

test('a look the agent names, or somebody chose, wins; an undo is left as it is', async (t) => {
  const asked = await agentWorld(t, STICKY)
  await asked.edit(shape({ borderWidth: 0 }))
  assert.deepEqual([asked.note().borderWidth, effect(asked.note())], [0, 'postItNote'])
  const later = await agentWorld(t, STICKY)
  await later.edit(shape(), { kind: 'update_nodes', target: { ids: ['welcome'] }, changes: { effect: 'postItNote' } })
  assert.deepEqual([later.note().borderWidth, effect(later.note())], [0, 'postItNote'])
  const red = await agentWorld(t, { ...STICKY, borderWidth: 4, borderColor: '#c0392b', borderOpacity: 1 })
  await red.edit(shape())
  assert.deepEqual([red.note().borderWidth, red.note().borderColor, effect(red.note())], [4, '#c0392b', 'postItNote'])
  // the plan of an undo or a Keep is never added to (Keep: agent-suggestions.test.mjs)
  assert.match(readFileSync(new URL('../web/app/server/actions/slate-operations.mjs', import.meta.url), 'utf8'), /const seen = asWas \? plan : withIconLooks\(/)
})

test('one edit for several notes: only the untouched sticky notes get the outline', () => {
  const nodes = [STICKY, { ...STICKY, borderWidth: 4, borderOpacity: 1 }, { ...STICKY, backgroundColor: '#14201b' }, { ...STICKY, isLocked: true }].map((o, i) => ({ options: { ...o, id: `n${i}` } }))
  const plan = { message: 'x', operations: [shape({}, { ids: ['n0', 'n1', 'n2', 'n3'] })] }
  const out = withIconLooks(nodes, plan)
  assert.deepEqual(out.operations.slice(1).map((op) => [op.target.ids, op.changes.borderColor]), [[['n0'], '#333'], [['n2'], '#fff']])
  assert.deepEqual(out.operations[0], plan.operations[0])
  const none = { message: 'x', operations: [shape({}, { ids: ['n1'] }), { kind: 'delete_nodes', target: { ids: ['n0'] } }] }
  assert.equal(withIconLooks(nodes, none), none, 'the same plan where there is nothing to do')
})

test('a note the same edit gives an icon\'s shape and removes again never stops the edit', () => {
  const nodes = [STICKY, { ...STICKY, borderWidth: 4, borderOpacity: 1 }, { ...STICKY, backgroundColor: '#14201b' }].map((o, i) => ({ options: { ...o, id: `n${i}` } }))
  const gone = { kind: 'delete_nodes', target: { ids: ['n0'] } }, both = shape({}, { ids: ['n0', 'n1', 'n2'] })
  for (const operations of [[both, gone], [gone, both]]) {
    const { slate } = applyPlanToJSON({ options: {}, nodes: structuredClone(nodes) }, withIconLooks(nodes, { message: 'x', operations }), { requireMatches: true })
    assert.deepEqual(slate.nodes.map(({ options: o }) => [o.id, o.borderWidth]), [['n1', 4], ['n2', 2]])
  }
})

test('an icon an agent adds with edit_slate has an outline of its own, and its own style wins', () => {
  const add = (style) => applyPlanToJSON({ nodes: [] }, { message: 'A rocket', operations: [{ kind: 'add_nodes', count: 1, x: 0, y: 0, shape: { name: 'rocket', d: ROCKET.d }, ...(style && { style }) }] }, {}).slate.nodes[0].options
  assert.ok(shown(add()))
  assert.equal(effect(add()), null)
  assert.equal(add({ borderWidth: 0 }).borderWidth, 0)
})

test('the list paints what the slate gets, on a desk, on a phone and from the style bar', () => {
  assert.match(read('imports/ui/components/node/QuickNodeActions.jsx'), /\.\.\.iconPaint\(shapeTargets\.length \? shapedLook\(shapeTargets\[0\]\.options\) : newIconLook\(baseOpts\)\)/)
  assert.match(read('imports/ui/components/stylebar/AddTools.jsx'), /\.\.\.iconPaint\(targets\.length \? shapedLook\(targets\[0\]\.options\) : newIconLook\(base\)\)/)
  assert.match(read('imports/ui/components/stylebar/NoteBar.jsx'), /\.\.\.iconPaint\(shapedLook\(options\[0\]\)\)/)
  // and starts from the same look as the note: the team's own, too
  for (const file of ['node/QuickNodeActions.jsx', 'stylebar/AddTools.jsx']) assert.match(read(`imports/ui/components/${file}`), /noteBase\(ownNotes, slate\?\.noteStyle\)/)
  assert.deepEqual(noteStyle.iconPaint(noteStyle.newIconLook(noteBase([]))), { fill: '#fdeea6', stroke: '#333' })
  assert.equal(noteStyle.iconPaint({ backgroundColor: '#fff', borderWidth: 0 }).stroke, 'none')
})
