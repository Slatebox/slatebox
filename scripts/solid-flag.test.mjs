// 3D, the app's part before anything of it is seen: the switch (on unless the operator said no), what is left out and refused while it
// is off, a saved run kept twice for pages opened before 3D, the real size held with an agent's notes, undo of a value
// that was not there, and the chat's passes leaving measured parts where they are.
//
// Some of it can only run on an engine whose contract has note key solid and slate key space3d. Those tests are named in
// NEEDS_ENGINE and skipped on an engine without them; everything else runs on either.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { NOTE_LEAST_OFF, SOLIDS_OFF, noteLeast, solidsHere, solidsOn } from '../web/app/imports/api/common/solids/flag.mjs'
import { applyAll } from '../web/app/server/actions/slate-import-core.mjs'
import { appliesToCanvas, runFields, runPlan } from '../web/app/imports/api/common/slate-operation-runs.mjs'
import { fieldsDiff, mergeFields, namesSolids, realSizeSentence, solidOperations, space3dOf, splitRunPlan, stepFields, withoutSolids } from '../web/app/server/common/solid-fields.mjs'
import { applyToCanvas } from '../web/app/server/actions/slate-operations.mjs'
import { slateComponentsFor } from '../web/app/server/actions/slate-schemas.mjs'
import { createSuggestionStore, noteChanges, publicAction, withOwnGhosts } from '../web/app/server/agents/suggestions.mjs'
import { stepPlan, undoRecord } from '../web/app/server/actions/slate-undo-record.mjs'
import { fitModelPlan } from '../web/app/server/actions/model-plan-fit.mjs'
import { deOverlapPlan } from '../web/app/server/actions/drawing-keep-clear.mjs'
import { besideBoardsPlan } from '../web/app/server/actions/beside-boards.mjs'
import { shapePlan, vendorIconBox } from '../web/app/server/shapes/shape-service.mjs'
import { teachPlanError } from '../web/app/server/actions/plan-grammar.mjs'
import { createSlateReader } from '../web/app/server/slate-read.mjs'
import { memoryCollection, makeExecWorld } from './exec-test-world.mjs'

const engine = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')
const { applyPlanToJSON, NODE_KEYS, SLATE_KEYS, NODE_STYLE_KEYS, slateOperationPlanSchema } = engine
const HAS_SOLID = Boolean(NODE_KEYS.solid && SLATE_KEYS.space3d)

/** The tests that need an engine with note key solid and slate key space3d. */
const NEEDS_ENGINE = [
  'off: no schema, tool or refusal this server gives names solid or space3d, whatever the engine has',
  'on: the published plan and a read carry both keys',
  'on: a saved plan that sets 3D is kept twice, and its fullPlan draws what was saved',
  'an agent sends its notes and the real size in one plan: held, said, saved on Keep, put back on Undo',
  'a real size on its own joins the agent\'s latest waiting notes, and is refused when none wait',
  'a real size sent on an older read of the slate is refused when someone changed it since',
  'an agent builds on the size it still holds; discarding its notes sets nothing',
  'undo of a size leaves the field a person changed since',
  'an agent that edits directly: its undo takes the parts and the real size back',
  'slates.undo and slates.redo take 3D back and make it again, one field at a time',
  'off again: what was suggested while 3D was on is still kept and undone',
  'a cleared real size is stored as none',
  'off: no note under 20 units is saved, previewed or described; on, one is',
]
const engineTest = (name, run) => {
  assert.ok(NEEDS_ENGINE.includes(name), `${name} is not in NEEDS_ENGINE`)
  test(name, { skip: HAS_SOLID ? false : 'needs an engine with note key solid' }, run)
}

const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
/** 3D on (or off) for one test. */
function with3d(t, on) {
  const was = process.env.SLATEBOX_3D
  process.env.SLATEBOX_3D = on ? '1' : '0'
  t.after(() => { if (was === undefined) delete process.env.SLATEBOX_3D; else process.env.SLATEBOX_3D = was })
}
const plan = (...operations) => ({ message: 'Done.', operations })
const add = (id, extra = {}) => ({ kind: 'add_nodes', count: 1, ids: [id], shape: 'rectangle', text: id, x: 0, y: 0, width: 100, height: 60, ...extra })
const size = (space3d) => ({ kind: 'update_slate', changes: { space3d } })

// ---------- the switch ----------

test('3D is on unless the operator said no, and the page and the server read one answer', (t) => {
  with3d(t, true)
  // every word in the environment beside every setting: a yes or a no we know wins there, any other word is a no unless the settings say yes
  const yeses = [true, 1, 'true', 'on', 'yes', ' On', '1'].flatMap((yes) => [{ solids: { on: yes } }, { solids: yes }, { public: { solids: { on: yes } } }]).concat({ solids: { off: false } }, { solids: { off: 'no' } }, { solids: { enabled: true } })
  const nothing = [undefined, {}, { solids: null }, { solids: {} }, { solids: { on: null } }, { solids: { on: '' } }, { solids: [] }, { public: {} }, { public: { solids: {} } }]
  // a no is a no in whatever words it was written: each of these kept 3D off while it had to be turned on
  // (anything said that is not a yes is one), at either place in the settings
  const nos = [false, 0, 'false', 'off', 'no', '0', ' Off', 'disabled', 'none', 'never', 'toString'].flatMap((no) => [{ solids: { on: no } }, { solids: no }])
    .concat([true, 1, 'yes', 'true', 'on', 'disabled', 'never'].map((off) => ({ solids: { off } })), { solids: { enabled: false } }, { solids: { disabled: true } })
    .flatMap((given) => [given, { public: given }])
  const at = (word) => (word === undefined ? {} : { SLATEBOX_3D: word })
  for (const word of [undefined, '', ' ', 'disabled', 'toString']) {
    for (const given of nothing) assert.equal(solidsOn(at(word), given), !word?.trim(), `${word} beside ${JSON.stringify(given)}`)
    for (const given of yeses) assert.equal(solidsOn(at(word), given), true, `${word} beside ${JSON.stringify(given)}`)
    for (const no of nos) assert.equal(solidsOn(at(word), no), false, `${word} beside ${JSON.stringify(no)}`)
  }
  for (const given of [...nothing, ...yeses, ...nos]) {
    for (const word of ['1', 'true', 'ON ', 'yes']) assert.equal(solidsOn(at(word), given), true, `${word} beside ${JSON.stringify(given)}`)
    for (const word of ['0', 'false', ' Off', 'no']) assert.equal(solidsOn(at(word), given), false, `${word} beside ${JSON.stringify(given)}`)
  }
  assert.equal(solidsOn(undefined, undefined), true)
  // the server's own part of the settings wins over the page's
  assert.equal(solidsOn({}, { solids: { on: true }, public: { solids: { on: false } } }), true)
  assert.equal(solidsOn({}, { solids: { on: false }, public: { solids: { on: true } } }), false)
  // where there is no Meteor, and before the answer is published
  delete process.env.SLATEBOX_3D
  assert.equal(solidsHere(), true)
  globalThis.Meteor = { settings: { solids: { on: false } } }
  t.after(() => { delete globalThis.Meteor })
  assert.equal(solidsHere(), false)
  process.env.SLATEBOX_3D = '0'
  globalThis.Meteor = { settings: {} }
  assert.equal(solidsHere(), false)
  // what the server published wins over what this process can see
  globalThis.Meteor = { settings: { public: { solids: { on: true } } } }
  assert.equal(solidsHere(), true)
  process.env.SLATEBOX_3D = '1'
  globalThis.Meteor = { settings: { public: { solids: { on: false } } } }
  assert.equal(solidsHere(), false)
  // published at start, before the registry is built from it
  assert.match(app('server/solids/meteor.js'), /public\.solids = \{.*on: solidsOn\(process\.env, Meteor\.settings\) \}/)
  assert.match(app('server/actions/mount.js'), /import '\.\.\/solids\/meteor'/)
})

// ---------- off: left out and refused ----------

test('a schema loses both keys wherever they are properties or names, and the border style solid stays', () => {
  const schema = {
    description: 'update_slate: name, infographic, space3d.',
    properties: { solid: { type: 'object' }, space3d: { type: 'object' }, borderStyle: { enum: ['solid', 'dashed'] }, changes: { properties: { solid: {}, text: {} } } },
  }
  assert.deepEqual(withoutSolids(schema), {
    description: 'update_slate: name, infographic.',
    properties: { borderStyle: { enum: ['solid', 'dashed'] }, changes: { properties: { text: {} } } },
  })
  assert.deepEqual(withoutSolids({ noteKeys: { solid: {}, text: {} }, noteStyleKeys: ['opacity', 'solid'], slateKeys: { space3d: {}, name: {} }, styles: ['solid'] }),
    { noteKeys: { text: {} }, noteStyleKeys: ['opacity'], slateKeys: { name: {} }, styles: ['solid'] })
  const plain = { properties: { text: { type: 'string' } }, list: ['a'] }
  assert.equal(withoutSolids(plain), plain, 'nothing to take out: the same object')
})

const NAMED = {
  'add_nodes style': { ...add('n1'), style: { solid: { kind: 'cut' } } },
  'add_nodes itself': { ...add('n1'), solid: { thickness: 3 } },
  'add_nodes nodes[]': { kind: 'add_nodes', nodes: [{ text: 'a', solid: { thickness: 3 } }] },
  'update_nodes changes': { kind: 'update_nodes', target: { ids: ['welcome'] }, changes: { solid: null } },
  'update_nodes ids beside it': { kind: 'update_nodes', ids: ['welcome'], solid: { thickness: 3 } },
  'update_slate': size({ mmPerUnit: 0.1 }),
}

test('off: a plan that sets 3D is refused with solids_off, saved or previewed, from an agent or a person, and nothing changes', async (t) => {
  with3d(t, false)
  const w = makeExecWorld()
  t.after(() => w.close())
  const agent = await w.principalFor(['slates:read', 'slates:write'])
  const before = structuredClone(w.slate('demo'))
  for (const [where, operation] of Object.entries(NAMED)) {
    assert.equal(namesSolids(plan(operation)), true, where)
    for (const mode of ['save', 'preview'])
      await assert.rejects(w.registry.run(agent, 'slates.applyOperations', { shareId: 'demo', expectedRevision: 0, plan: plan(add('x1'), operation), mode }, { mode }),
        (error) => error.code === 'solids_off' && error.status === 501 && error.message === SOLIDS_OFF, `${where}, ${mode}`)
  }
  // the in-app conversation's own plans, and a plan with other mistakes in it, are told this first
  const unlike = { ...NAMED['add_nodes style'], color: '#ff0000', foregroundColor: '#00ff00' }
  for (const who of [agent, { ...agent, modelPlans: true }])
    await assert.rejects(w.registry.run(who, 'slates.applyOperations', { shareId: 'demo', expectedRevision: 0, plan: plan(unlike) }), { code: 'solids_off' })
  assert.deepEqual(w.slate('demo'), before)
  assert.equal(w.runs.length, 0)
})

test('off: a plan that only reads like one is not refused (a border drawn solid, a token or a record named solid)', () => {
  for (const operation of [
    { ...add('n1'), style: { borderStyle: 'solid', artwork: { svg: '<svg/>', tokens: { solid: '#fff' } } } },
    { kind: 'update_slate', changes: { infographic: { solid: 1, space3d: 2 } } },
    { ...add('n1'), text: 'solid space3d' },
  ]) assert.equal(namesSolids(plan(operation)), false)
  assert.equal(namesSolids(null), false)
  assert.equal(namesSolids({ operations: 'x' }), false)
})

engineTest('off: no schema, tool or refusal this server gives names solid or space3d, whatever the engine has', async (t) => {
  with3d(t, false)
  const names = (value) => JSON.stringify(value).match(/"solid":|space3d/g)
  assert.ok(names(slateComponentsFor({ solids: true })), 'the engine has them')
  assert.equal(names(slateComponentsFor({ solids: false })), null)
  assert.equal(names(withoutSolids(engine.SLATE_OPERATION_TOOL)), null)
  const described = withoutSolids(engine.describeOperations())
  assert.equal(names(described), null)
  assert.equal(described.noteStyleKeys.includes('solid'), false)
  assert.deepEqual(described.noteKeys.borderStyle, engine.describeOperations().noteKeys.borderStyle)
  for (const [kind, extra] of [['add_nodes', { count: 1, style: { sparkle: 1 } }], ['update_nodes', { target: { ids: ['a'] }, changes: { sparkle: 1 } }], ['update_slate', { changes: { sparkle: 1 } }]]) {
    const wrong = plan({ kind, ...extra })
    const taught = teachPlanError({ message: 'x', details: { errors: engine.validatePlan(wrong).errors } }, wrong, { nodes: [{ options: { id: 'a' } }] })
    const allowed = taught.details.allowed.style || taught.details.allowed.changes
    assert.ok(allowed.length > 5 && !allowed.includes('solid') && !allowed.includes('space3d'), kind)
    process.env.SLATEBOX_3D = '1'
    const on = teachPlanError({ message: 'x', details: { errors: engine.validatePlan(wrong).errors } }, wrong, { nodes: [{ options: { id: 'a' } }] }).details.allowed
    assert.ok((on.style || on.changes).includes(kind === 'update_slate' ? 'space3d' : 'solid'), `${kind}, on`)
    process.env.SLATEBOX_3D = '0'
  }
})

const reader = (on) => createSlateReader({ listComments: async () => [], findPresentation: async () => null, appOrigin: () => 'http://slatebox.test', embedOrigin: () => 'http://slatebox.test', solids: () => on })
const storedPart = { _id: 's', shareId: 'demo', revision: 1, options: { id: 's', name: 'x', space3d: { v: 1, mmPerUnit: 0.1 } }, nodes: [{ options: { id: 'a', text: 'A', xPos: 0, yPos: 0, width: 100, height: 60, solidKind: 'cut' }, relationships: { associations: [] } }] }

test('off: a read says nothing of what is stored for 3D, nor offers it as a field', async () => {
  const body = await reader(false)(storedPart, { role: 'EDIT', canEdit: true, isOwner: true })
  assert.equal('space3d' in body, false)
  assert.equal('solid' in body.nodes[0], false)
  const words = await reader(false)(storedPart, { role: 'EDIT', canEdit: true, isOwner: true }, { fields: 'text,solid' }).then(() => '', (error) => error.message)
  assert.match(words, /^Unknown note field: solid \(3D is off\)\./)
  assert.doesNotMatch(words, /, solid[,.]/, 'the list of fields does not offer it')
  assert.deepEqual((await reader(false)(storedPart, { role: 'EDIT' }, { fields: 'text' })).nodes, [{ id: 'a', text: 'A' }])
})

engineTest('on: the published plan and a read carry both keys', async () => {
  const on = JSON.stringify(slateComponentsFor({ solids: true }).CanvasPlan)
  assert.match(on, /"solid":\{/)
  assert.match(on, /"space3d":\{/)
  assert.ok(slateComponentsFor({ solids: true }).SlateRead.properties.space3d)
  assert.equal(JSON.stringify(slateComponentsFor({ solids: true, design: true }).CanvasPlan), JSON.stringify(slateOperationPlanSchema()))
  const body = await reader(true)(storedPart, { role: 'EDIT', canEdit: true, isOwner: true })
  assert.deepEqual(body.space3d, { mmPerUnit: 0.1 })
  assert.deepEqual(body.nodes[0].solid, { kind: 'cut' })
  assert.deepEqual((await reader(true)(storedPart, { role: 'EDIT' }, { fields: 'solid' })).nodes, [{ id: 'a', solid: { kind: 'cut' } }])
})

// ---------- a saved run, kept twice ----------

test('a run whose plan sets 3D is kept twice: without the two keys for a page opened before 3D, and as it was', () => {
  const full = plan(
    { ...add('plate'), style: { opacity: 1, solid: { thickness: 3 } } },
    { ...add('hole'), style: { solid: { kind: 'cut' } } },
    { kind: 'update_nodes', target: { ids: ['plate'] }, changes: { text: 'Plate', solid: { base: 2 } } },
    { kind: 'update_nodes', target: { ids: ['plate'] }, changes: { solid: { base: 2 } } },
    size({ mmPerUnit: 0.1 }),
    { kind: 'update_slate', changes: { name: 'Bracket', space3d: { unit: 'mm' } } },
  )
  const kept = splitRunPlan(full)
  assert.equal(kept.fullPlan, full)
  assert.equal(namesSolids(kept.plan), false)
  assert.deepEqual(kept.plan, plan(
    { ...add('plate'), style: { opacity: 1 } },
    add('hole'),
    { kind: 'update_nodes', target: { ids: ['plate'] }, changes: { text: 'Plate' } },
    { kind: 'update_slate', changes: { name: 'Bracket' } },
  ))
  assert.equal(engine.validatePlan(kept.plan).valid, true, 'an engine without the keys takes it')
  assert.deepEqual(applyPlanToJSON({ options: { name: 'x' }, nodes: [] }, kept.plan).slate.nodes.map((n) => n.options.id), ['plate', 'hole'], 'with every note')
  // any other plan is kept as it always was, with no second copy
  const plain = plan(add('n1'))
  assert.deepEqual(splitRunPlan(plain), { plan: plain })
  assert.equal(splitRunPlan(plain).plan, plain)
})

test('a page draws fullPlan where there is one, and is sent it', () => {
  const run = { _id: 'r1', plan: plan(), fullPlan: plan(size({ mmPerUnit: 1 })) }
  assert.equal(runPlan(run), run.fullPlan)
  assert.equal(runPlan({ plan: run.fullPlan }), run.fullPlan)
  assert.equal(runPlan(null), undefined)
  assert.equal(appliesToCanvas(run), true, 'a run that sets only the real size is drawn')
  assert.equal(appliesToCanvas({ _id: 'r1', plan: plan() }), false)
  for (const canEdit of [true, false]) assert.equal(runFields(canEdit).fullPlan, 1)
  const listener = app('imports/ui/components/SlateOperationListener.jsx')
  assert.match(listener, /const plan = await knowsFonts\(runPlan\(run\)\) \? runPlan\(run\) : run\.plan\n/)
  assert.match(listener, /let shown = run\.later \? run\.later\(\) : plan\n/)
  assert.match(listener, /\n              plan: shown,\n/)
  assert.equal(listener.split(/run\.plan\b/).length, 2, 'the other plan only for a page that does not have its font')
  // every place that saves a canvas plan's run splits it
  for (const file of ['slate-operations', 'slate-import-core', 'slate-security']) assert.match(app(`server/actions/${file}.mjs`), /\.\.\.splitRun\((?:result\.)?materializedPlan, (?:result\.slate|drawn)\)/, file)
})

engineTest('on: a saved plan that sets 3D is kept twice, and its fullPlan draws what was saved', async (t) => {
  with3d(t, true)
  const w = makeExecWorld()
  t.after(() => w.close())
  const agent = await w.principalFor(['slates:read', 'slates:write'])
  const before = structuredClone(w.slate('demo'))
  await w.registry.run(agent, 'slates.applyOperations', { shareId: 'demo', expectedRevision: 0, plan: plan({ ...add('hole'), style: { solid: { kind: 'cut', depth: 4 } } }, size({ mmPerUnit: 0.1 })) })
  const run = w.runs.at(-1)
  assert.equal(namesSolids(run.plan), false)
  assert.deepEqual(run.plan.operations.map((op) => op.kind), ['add_nodes'])
  assert.equal(namesSolids(run.fullPlan), true)
  const saved = w.slate('demo')
  assert.deepEqual(saved.options.space3d, { v: 1, mmPerUnit: 0.1 })
  const drawn = applyPlanToJSON(before, runPlan(run)).slate
  assert.deepEqual(drawn.nodes.at(-1).options, saved.nodes.at(-1).options)
  assert.deepEqual([saved.nodes.at(-1).options.solidKind, saved.nodes.at(-1).options.solidDepth], ['cut', 4])
})

engineTest('a cleared real size is stored as none', async (t) => {
  with3d(t, true)
  const w = makeExecWorld()
  t.after(() => w.close())
  const agent = await w.principalFor(['slates:read', 'slates:write'])
  const edit = (...operations) => w.registry.run(agent, 'slates.applyOperations', { shareId: 'demo', expectedRevision: w.slate('demo').revision ?? 0, plan: plan(...operations) })
  await edit(size({ mmPerUnit: 0.1, unit: 'cm' }))
  await edit(size({ unit: null }))
  assert.deepEqual(space3dOf(w.slate('demo')), { mmPerUnit: 0.1 })
  await edit(size(null))
  assert.equal(w.slate('demo').options.space3d, null, 'null, not undefined: MongoDB would leave the old one there')
  assert.equal(space3dOf(w.slate('demo')), null)
})

// ---------- how changes merge ----------

test('a change merges field by field, and its difference and undo do too', () => {
  assert.deepEqual(mergeFields({ kind: 'cut', depth: 2 }, { depth: null, base: 1 }), { kind: 'cut', base: 1 })
  assert.equal(mergeFields({ kind: 'cut' }, { kind: null }), null)
  assert.equal(mergeFields({ kind: 'cut' }, null), null)
  assert.deepEqual(mergeFields(null, { kind: 'cut' }), { kind: 'cut' })
  assert.deepEqual(fieldsDiff({ kind: 'cut', depth: 2 }, { kind: 'cut', base: 1 }), { depth: null, base: 1 })
  assert.equal(fieldsDiff(null, null), null)
  assert.equal(fieldsDiff({ kind: 'cut' }, { kind: 'cut' }), null)
  for (const [from, to] of [[null, { kind: 'cut' }], [{ kind: 'cut', depth: 2 }, null], [{ base: 1 }, { base: 2, thickness: 3 }]])
    assert.deepEqual(mergeFields(from, fieldsDiff(from, to)), to)
  // an undo from { thickness 5, base 1 } to { thickness 3 } after someone set the base to 9
  assert.deepEqual(stepFields({ thickness: 5, base: 1 }, { thickness: 3 }, { thickness: 5, base: 9 }), { change: { thickness: 3 }, left: ['base'] })
  assert.deepEqual(stepFields({ thickness: 5 }, null, { thickness: 5, kind: 'cut' }), { change: { thickness: null }, left: [] })
  assert.deepEqual(stepFields({ thickness: 5 }, { thickness: 3 }, { thickness: 3 }), { change: null, left: [] }, 'there already')
  assert.deepEqual(space3dOf({ options: { space3d: { v: 1, unit: 'mm' } } }), { unit: 'mm' })
  assert.equal(space3dOf({ options: { space3d: null } }), null)
  assert.equal(space3dOf({}), null)
})

test('what a waiting suggestion says of the real size', () => {
  assert.equal(realSizeSentence({ mmPerUnit: 0.1 }), 'Also sets the real size: 0.1 mm per unit.')
  assert.equal(realSizeSentence({ mmPerUnit: 1, unit: 'cm', thickness: 30 }), 'Also sets the real size: 1 mm per unit, shown in cm, notes 30 units thick.')
  assert.equal(realSizeSentence({ thickness: 30 }), 'Also sets how thick notes are: 30 units.')
  assert.equal(realSizeSentence({ mmPerUnit: null }), 'Also takes off the real size.')
  for (const none of [null, undefined, {}]) assert.equal(realSizeSentence(none), '')
  assert.match(app('imports/ui/components/SuggestionChoice.jsx'), /data-suggestion-also-sets="">\{alsoSets\}</)
  // (the agent's panel: over all that waits of it, alsoDone; keep-on-phone-render.test.mjs)
  assert.match(app('imports/ui/components/AgentPresenceListener.jsx'), /data-agent-also-sets="">\{alsoDone\(openAgent\.actions\)\}</)
})

// ---------- undo of a value that was not there ----------

const note = (id, extra = {}) => ({ options: { id, text: id, xPos: 0, yPos: 0, width: 100, height: 60, backgroundColor: '#ffffff', ...extra }, relationships: { associations: [] } })
const person = { kind: 'person', userId: 'ada' }
const agentOf = { kind: 'agent', userId: 'ada', tokenId: 't1', tokenName: 'Claude' }
const identity = { agentId: 'ag', label: 'Claude' }
/** A suggestion store on one slate in memory, saved to as the app saves (the engine on the stored slate). */
function store(slate) {
  let n = 0
  const collection = memoryCollection()
  const s = createSuggestionStore({ collection, controls: memoryCollection(), identify: async () => identity, applyPlan: async () => { throw new Error('unused') }, findName: async () => 'Ada', newId: () => `s${++n}` })
  const at = { slate: { _id: 's', shareId: 'demo', revision: 1, options: { name: 'x' }, ...slate } }
  const apply = async (_principal, from, sent) => {
    const { slate: next } = applyPlanToJSON(structuredClone(at.slate), sent, { requireMatches: true })
    at.slate = { ...at.slate, options: next.options, nodes: next.nodes, revision: from.revision + 1 }
    return { revision: at.slate.revision }
  }
  const suggest = (operations, more = {}) => s.suggest(agentOf, at.slate, { base: at.slate, after: applyPlanToJSON(structuredClone(at.slate), plan(...operations)).slate, message: 'Ideas', identity, ...more })
  return { s, at, apply, suggest, collection }
}

test('an agent gives a note a link it did not have: undoing its work takes the link off again', async () => {
  const w = store({ nodes: [note('a')] })
  const { action, items } = await w.suggest([{ kind: 'update_nodes', target: { ids: ['a'] }, changes: { link: 'https://example.com/a', backgroundColor: '#ff0000' } }])
  assert.equal(items[0].previous.link, null)
  await w.s.keep(person, w.at.slate, { actionId: action._id }, w.apply)
  assert.equal(NODE_KEYS.link.read(w.at.slate.nodes[0].options), 'https://example.com/a')
  const undone = await w.s.undo(person, w.at.slate, { actionId: action._id }, w.apply)
  assert.deepEqual(undone.left, [])
  assert.equal(NODE_KEYS.link.read(w.at.slate.nodes[0].options), null)
  assert.equal(w.at.slate.nodes[0].options.backgroundColor, '#ffffff')
})

test('an agent takes a link off: that is a change people keep, and undo puts it back; a link changed since stays', async () => {
  const w = store({ nodes: [note('a')] })
  w.at.slate.nodes = applyPlanToJSON(w.at.slate, plan({ kind: 'update_nodes', target: { ids: ['a'] }, changes: { link: 'https://example.com/a' } })).slate.nodes
  const off = await w.suggest([{ kind: 'update_nodes', target: { ids: ['a'] }, changes: { link: null } }])
  assert.deepEqual(off.items.map((item) => [item.kind, item.changes]), [['update', { link: null }]])
  await w.s.keep(person, w.at.slate, { actionId: off.action._id }, w.apply)
  assert.equal(NODE_KEYS.link.read(w.at.slate.nodes[0].options), null)
  await w.s.undo(person, w.at.slate, { actionId: off.action._id }, w.apply)
  assert.equal(NODE_KEYS.link.read(w.at.slate.nodes[0].options), 'https://example.com/a')
  // someone else's link, set after the agent's, is not the undo's to touch
  const again = await w.suggest([{ kind: 'update_nodes', target: { ids: ['a'] }, changes: { link: 'https://example.com/b' } }])
  await w.s.keep(person, w.at.slate, { actionId: again.action._id }, w.apply)
  await w.apply(person, w.at.slate, plan({ kind: 'update_nodes', target: { ids: ['a'] }, changes: { link: 'https://example.com/person' } }))
  const undone = await w.s.undo(person, w.at.slate, { actionId: again.action._id }, w.apply)
  assert.equal(undone.undone.length, 0)
  assert.equal(NODE_KEYS.link.read(w.at.slate.nodes[0].options), 'https://example.com/person')
})

const TAKES_NULL = { link: 'https://example.com/a', groupId: 'g1', elevation: 'e2', shadowColor: '#1e293b', glow: { color: '#38bdf8', radius: 18, opacity: 0.5 }, fillGradient: { type: 'linear', angle: 135, stops: [{ offset: 0, color: '#0ea5e9' }, { offset: 1, color: '#1e3a8a' }] }, templateCategory: 'Costs' }
test('every note key an edit takes null for goes back to none, by suggestions.decide and by slates.undo; then again by redo', () => {
  const before = { options: { name: 'x' }, nodes: [note('a')] }
  for (const [key, value] of Object.entries(TAKES_NULL)) {
    if (!NODE_KEYS[key]) continue
    const after = applyPlanToJSON(structuredClone(before), plan({ kind: 'update_nodes', target: { ids: ['a'] }, changes: { [key]: value } })).slate
    const record = undoRecord(before, after)
    const undo = stepPlan(record, after, 'undo')
    assert.equal(undo.operations[0]?.changes?.[key], null, key)
    assert.deepEqual(undo.left.filter((left) => left.key === key), [], key)
    const back = applyPlanToJSON(structuredClone(after), plan(...undo.operations)).slate
    assert.equal(NODE_KEYS[key].read(back.nodes[0].options) ?? null, null, key)
    const redo = stepPlan(record, back, 'redo')
    const again = applyPlanToJSON(structuredClone(back), plan(...redo.operations)).slate
    assert.deepEqual(NODE_KEYS[key].read(again.nodes[0].options), NODE_KEYS[key].read(after.nodes[0].options), key)
    assert.equal(noteChanges(after.nodes[0], back.nodes[0]).changes[key], null, `${key}, as a suggestion`)
  }
})

// ---------- the real size, held with an agent's notes ----------

const settingsOf = async (w, id) => (await w.collection.find({ _id: id }).toArray())[0]

test('a real size on its own is never held with a board to be deleted, whose Keep would leave it behind', async () => {
  const w = store({ nodes: [] }), sized = (space3d) => w.s.suggest(agentOf, w.at.slate, { base: w.at.slate, after: w.at.slate, message: 'Size', identity, space3d })
  const wipe = () => w.s.suggestBoard(agentOf, w.at.slate, { board: { boardId: 'b2', title: 'Retro', cards: 3 }, message: 'Done', identity })
  await wipe()
  await assert.rejects(sized({ mmPerUnit: 1 }), { code: 'needs_direct_edit' })
  assert.equal((await sized(null)).heldSize, null)
  const [alone] = (await w.s.list('s')).map((action) => publicAction(action))
  assert.deepEqual([alone.alsoSets, alone.space3d], ['Deletes the board “Retro” with its 3 cards. Undo brings it back.', undefined])
  // with a note waiting as well, the note's action holds it, though the board was asked for later
  const next = store({ nodes: [] }), { action } = await next.suggest([add('a')])
  await next.s.suggestBoard(agentOf, next.at.slate, { board: { boardId: 'b2', title: 'Retro', cards: 3 }, message: 'Done', identity })
  await next.s.suggest(agentOf, next.at.slate, { base: next.at.slate, after: next.at.slate, message: 'Size', identity, space3d: { mmPerUnit: 1 } })
  assert.deepEqual((await settingsOf(next, action._id)).settings, [size({ mmPerUnit: 1 })])
})

test('a held real size keeps what the action held before, is replaced by a later one, and never lands on work already decided', async () => {
  const w = store({ nodes: [] })
  const record = [{ kind: 'update_slate', changes: { infographic: { v: 1, title: 'Held' } } }]
  const { action, heldSize } = await w.suggest([add('a')], { settings: record, space3d: { mmPerUnit: 0.1 } })
  assert.deepEqual(heldSize, { mmPerUnit: 0.1 })
  assert.deepEqual(action.settings, [...record, size({ mmPerUnit: 0.1 })])
  assert.equal(publicAction(action).alsoSets, 'Also sets the real size: 0.1 mm per unit.')
  assert.equal('settings' in publicAction(action), false)
  // on its own: the same action, the record it held still there
  const later = await w.s.suggest(agentOf, w.at.slate, { base: w.at.slate, after: w.at.slate, message: 'Bigger', identity, space3d: { mmPerUnit: 1 } })
  assert.equal(later.changedEarlier, true)
  assert.deepEqual((await settingsOf(w, action._id)).settings, [...record, size({ mmPerUnit: 1 })])
  // a board to be deleted is named beside the size
  const both = await settingsOf(w, action._id)
  assert.equal(publicAction({ ...both, items: [...both.items, { id: 'b', kind: 'board', state: 'pending', boardId: 'b2', title: 'Retro', cards: 3 }] }).alsoSets,
    'Deletes the board “Retro” with its 3 cards. Undo brings it back. Also sets the real size: 1 mm per unit.')
  // a new record that comes with a change to its waiting note alone takes the old one's place, and the size stays
  const redone = [{ kind: 'update_slate', changes: { infographic: { v: 1, title: 'Redone' } } }]
  const seen = withOwnGhosts(w.at.slate, [await settingsOf(w, action._id)])
  await w.s.suggest(agentOf, w.at.slate, { base: seen, after: applyPlanToJSON({ ...structuredClone(seen), options: { name: 'x' } }, plan({ kind: 'update_nodes', target: { ids: ['a'] }, changes: { text: 'A, again' } })).slate, message: 'Again', identity, settings: redone })
  assert.deepEqual((await settingsOf(w, action._id)).settings, [...redone, size({ mmPerUnit: 1 })])
  // the slate as the agent sees it carries the size
  assert.deepEqual(space3dOf(withOwnGhosts(w.at.slate, [await settingsOf(w, action._id)])), { mmPerUnit: 1 })
  // the size the slate has already: nothing is held any more
  await w.s.suggest(agentOf, w.at.slate, { base: w.at.slate, after: w.at.slate, message: 'As it was', identity, space3d: null })
  const cleared = await settingsOf(w, action._id)
  assert.deepEqual(cleared.settings, redone)
  assert.equal('alsoSets' in publicAction(cleared), false)
  assert.equal('space3d' in withOwnGhosts(w.at.slate, [cleared]).options, false)
  // nothing waits: refused in the words that say what to send
  await w.s.discard(person, w.at.slate, { actionId: action._id })
  await assert.rejects(w.s.suggest(agentOf, w.at.slate, { base: w.at.slate, after: w.at.slate, message: 'Size', identity, space3d: { mmPerUnit: 1 } }),
    { status: 409, code: 'needs_direct_edit', message: 'Send space3d in the same plan as the notes, or pass mmPerUnit to solids.*.' })
  assert.deepEqual((await settingsOf(w, action._id)).settings, redone)
  // another agent's waiting notes are not this agent's to hang a size on
  await w.s.suggest(agentOf, w.at.slate, { base: w.at.slate, after: { ...w.at.slate, nodes: [note('b')] }, message: 'Mine', identity: { agentId: 'other', label: 'Other' } })
  await assert.rejects(w.s.suggest(agentOf, w.at.slate, { base: w.at.slate, after: w.at.slate, message: 'Size', identity, space3d: { mmPerUnit: 1 } }), { code: 'needs_direct_edit' })
})

const SCOPES = ['slates:read', 'slates:write']
/** The app's registry with a suggestion store (as scripts/agent-suggestions.test.mjs), 3D on. */
function world(t) {
  with3d(t, true)
  const w = makeExecWorld()
  t.after(() => w.close())
  let n = 0
  const flags = { editDirectly: false }
  w.deps.suggestions = createSuggestionStore({ collection: memoryCollection(), controls: memoryCollection(), identify: w.presence.identify, applyPlan: async () => { throw new Error('unused') }, findName: async () => 'Ada', newId: () => `s${++n}` })
  w.deps.agentOptions = { editDirectly: () => flags.editDirectly }
  w.deps.resolveSlateForUser = async (shareId) => ({ slate: w.slate(shareId), canRead: true, canEdit: true })
  const owner = { kind: 'person', userId: 'owner', tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write', 'slates:delete'] }
  const edit = (who, ...operations) => w.registry.run(who, 'slates.applyOperations', { shareId: 'demo', expectedRevision: w.slate('demo').revision ?? 0, plan: plan(...operations) })
  const decide = (input) => w.registry.run(owner, 'suggestions.decide', { shareId: 'demo', ...input })
  const list = async () => (await w.registry.run(owner, 'suggestions.list', { shareId: 'demo' })).body.actions
  /** A change to the slate's size by someone else, as their page saves it. */
  const setSize = (space3d) => { const row = w.slate('demo'); row.options = { ...row.options, space3d } }
  return { ...w, flags, owner, edit, decide, list, setSize, size: () => space3dOf(w.slate('demo')) }
}

engineTest('an agent sends its notes and the real size in one plan: held, said, saved on Keep, put back on Undo', async (t) => {
  const w = world(t)
  w.setSize({ v: 1, unit: 'cm' })
  const agent = await w.principalFor(SCOPES)
  const out = await w.edit(agent, { ...add('plate'), style: { solid: { thickness: 3 } } }, { kind: 'update_nodes', target: { ids: ['welcome'] }, changes: { solid: { kind: 'flat' } } }, size({ mmPerUnit: 0.1 }))
  assert.equal(out.status, 202)
  assert.match(out.body.message, /Also sets the real size: 0\.1 mm per unit\.$/)
  assert.equal(out.body.suggestion.alsoSets, 'Also sets the real size: 0.1 mm per unit.')
  assert.deepEqual(w.size(), { unit: 'cm' }, 'nothing is saved yet')
  const { actionId } = out.body.suggestion
  await w.decide({ decision: 'keep', actionId })
  assert.deepEqual(w.size(), { mmPerUnit: 0.1, unit: 'cm' })
  assert.equal(w.slate('demo').nodes.find((n) => n.options.id === 'plate').options.solidThickness, 3)
  assert.equal(w.slate('demo').nodes.find((n) => n.options.id === 'welcome').options.solidKind, 'flat')
  assert.equal((await w.list())[0].alsoSets, undefined, 'said only while it waits')
  // a page opened before 3D is sent no operation it would refuse
  for (const run of w.runs) assert.equal(namesSolids(run.plan), false)
  const undone = await w.decide({ decision: 'undo', actionId })
  assert.deepEqual(undone.body.left, [])
  assert.deepEqual(w.size(), { unit: 'cm' }, 'as it was before the agent')
  assert.equal(w.slate('demo').nodes.some((n) => n.options.id === 'plate'), false)
  assert.equal('solidKind' in w.slate('demo').nodes.find((n) => n.options.id === 'welcome').options, false, 'a field the note did not have is gone')
})

engineTest('a real size on its own joins the agent\'s latest waiting notes, and is refused when none wait', async (t) => {
  const w = world(t)
  const agent = await w.principalFor(SCOPES)
  const alone = (value) => w.edit(agent, size(value))
  await assert.rejects(alone({ mmPerUnit: 0.1 }), { status: 409, code: 'needs_direct_edit', message: 'Send space3d in the same plan as the notes, or pass mmPerUnit to solids.*.' })
  // any other setting is still a person's, beside a size too
  await assert.rejects(w.edit(agent, { kind: 'update_slate', changes: { name: 'Renamed', space3d: { mmPerUnit: 0.1 } } }), { status: 409, code: 'needs_direct_edit', message: /^Slate settings/ })
  await w.edit(agent, add('one'))
  const second = await w.edit(agent, add('two', { x: 300 }))
  const joined = await alone({ mmPerUnit: 0.1 })
  assert.equal(joined.status, 202)
  assert.match(joined.body.message, /^Your waiting suggestions were changed\. Also sets the real size: 0\.1 mm per unit\./)
  assert.deepEqual((await w.list()).map((action) => action.alsoSets), [undefined, 'Also sets the real size: 0.1 mm per unit.'])
  await w.decide({ decision: 'keep', actionId: second.body.suggestion.actionId })
  assert.deepEqual(w.size(), { mmPerUnit: 0.1 })
})

engineTest('a real size sent on an older read of the slate is refused when someone changed it since', async (t) => {
  const w = world(t)
  const agent = await w.principalFor(SCOPES)
  const read = w.slate('demo').revision ?? 0
  await applyToCanvas(w.owner, { plan: plan(size({ mmPerUnit: 5 })), expectedRevision: read }, { deps: w.deps, mode: 'save', now: Date.now, idempotencyKey: null, resource: w.slate('demo') })
  const late = (...operations) => w.registry.run(agent, 'slates.applyOperations', { shareId: 'demo', expectedRevision: read, plan: plan(...operations) })
  await assert.rejects(late(add('one'), size({ mmPerUnit: 0.1 })), { status: 409, code: 'slate_changed' })
  assert.equal((await late(add('one'))).status, 202, 'notes alone are not refused for it')
})

engineTest('an agent builds on the size it still holds; discarding its notes sets nothing', async (t) => {
  const w = world(t)
  const agent = await w.principalFor(SCOPES)
  const first = await w.edit(agent, add('one'), size({ mmPerUnit: 0.1 }))
  const { actionId } = first.body.suggestion
  await w.edit(agent, size({ unit: 'cm' }))
  assert.equal((await w.list())[0].alsoSets, 'Also sets the real size: 0.1 mm per unit, shown in cm.')
  // a change to its own waiting note keeps the size; the same plan may change both
  await w.edit(agent, { kind: 'update_nodes', target: { ids: ['one'] }, changes: { solid: { thickness: 4 } } })
  assert.equal((await w.list())[0].alsoSets, 'Also sets the real size: 0.1 mm per unit, shown in cm.')
  await w.edit(agent, { kind: 'update_nodes', target: { ids: ['one'] }, changes: { solid: { thickness: 5 } } }, size({ mmPerUnit: 2 }))
  assert.equal((await w.list())[0].alsoSets, 'Also sets the real size: 2 mm per unit, shown in cm.')
  await w.decide({ decision: 'discard', actionId })
  assert.equal(w.size(), null)
})

engineTest('undo of a size leaves the field a person changed since', async (t) => {
  const w = world(t)
  const agent = await w.principalFor(SCOPES)
  const { body } = await w.edit(agent, add('one'), size({ mmPerUnit: 0.1, unit: 'cm' }))
  const { actionId } = body.suggestion
  await w.decide({ decision: 'keep', actionId })
  w.setSize({ v: 1, mmPerUnit: 5, unit: 'cm' })
  const undone = await w.decide({ decision: 'undo', actionId })
  assert.deepEqual(w.size(), { mmPerUnit: 5 }, 'their size stays, the agent\'s unit goes')
  assert.deepEqual(undone.body.left, [{ setting: 'space3d', reason: 'Someone changed the real size since.' }])
})

engineTest('an agent that edits directly: its undo takes the parts and the real size back', async (t) => {
  const w = world(t)
  w.flags.editDirectly = true
  const agent = await w.principalFor(SCOPES)
  const { agentId } = await w.presence.identify(agent, w.slate('demo'))
  await w.registry.run(w.owner, 'agents.control', { shareId: 'demo', agentId, editing: 'direct' })
  await w.edit(agent, { kind: 'update_nodes', target: { ids: ['welcome'] }, changes: { solid: { kind: 'cut', depth: 2 } } }, size({ mmPerUnit: 0.1 }))
  assert.deepEqual(w.size(), { mmPerUnit: 0.1 })
  const [action] = await w.list()
  assert.equal(action.mode, 'direct')
  await w.edit(agent, { kind: 'update_nodes', target: { ids: ['welcome'] }, changes: { solid: { base: 7, depth: 9 } } })
  await w.decide({ decision: 'undo', actionId: action.actionId })
  assert.equal(w.size(), null)
  const { options } = w.slate('demo').nodes.find((n) => n.options.id === 'welcome')
  assert.deepEqual([options.solidKind, options.solidDepth, options.solidBase], [undefined, 9, 7], 'only its own fields, and only those nobody changed since')
})

engineTest('slates.undo and slates.redo take 3D back and make it again, one field at a time', () => {
  const before = { options: { name: 'x', space3d: { v: 1, unit: 'cm' } }, nodes: [note('a')] }
  const after = applyPlanToJSON(structuredClone(before), plan({ kind: 'update_nodes', target: { ids: ['a'] }, changes: { solid: { kind: 'cut', depth: 2 } } }, size({ mmPerUnit: 0.1 }))).slate
  const record = undoRecord(before, after, ['space3d'])
  const now = applyPlanToJSON(structuredClone(after), plan({ kind: 'update_nodes', target: { ids: ['a'] }, changes: { solid: { depth: 9 } } })).slate
  const undo = stepPlan(record, now, 'undo')
  assert.deepEqual(undo.left, [{ kind: 'note', id: 'a', key: 'solid', reason: 'changed since by someone else' }])
  const back = applyPlanToJSON(structuredClone(now), plan(...undo.operations)).slate
  assert.deepEqual(NODE_KEYS.solid.read(back.nodes[0].options), { depth: 9 })
  assert.deepEqual(space3dOf(back), { unit: 'cm' })
  const redo = applyPlanToJSON(structuredClone(before), plan(...stepPlan(record, before, 'redo').operations)).slate
  assert.deepEqual(NODE_KEYS.solid.read(redo.nodes[0].options), { kind: 'cut', depth: 2 })
  assert.deepEqual(space3dOf(redo), { mmPerUnit: 0.1, unit: 'cm' })
})

engineTest('off again: what was suggested while 3D was on is still kept and undone', async (t) => {
  const w = world(t)
  const agent = await w.principalFor(SCOPES)
  const { body } = await w.edit(agent, { ...add('one'), style: { solid: { thickness: 3 } } }, size({ mmPerUnit: 0.1 }))
  process.env.SLATEBOX_3D = '0'
  await assert.rejects(w.edit(agent, size({ mmPerUnit: 1 })), { code: 'solids_off' })
  await w.decide({ decision: 'keep', actionId: body.suggestion.actionId })
  assert.deepEqual(w.size(), { mmPerUnit: 0.1 }, 'a value a person kept is stored')
  await w.decide({ decision: 'undo', actionId: body.suggestion.actionId })
  assert.equal(w.size(), null)
})

// ---------- the chat's passes leave a measured part where it is ----------

/** The engine on a copy, told nothing of `solid` (so these run on either engine). */
const onCopy = (slate) => (sent) => applyPlanToJSON(structuredClone(slate), splitRunPlan(sent).plan, { requireMatches: false })
const boxes = (slate, sent) => Object.fromEntries(onCopy(slate)(sent).slate.nodes.map(({ options: o }) => [o.id, [o.xPos, o.yPos, o.width, o.height]]))
const long = 'A mounting plate with a great many words on it, far more than its height has room for at this size'

test('which operations say what a note is in 3D: automatic (null) is not a measurement', () => {
  const { adds, updates } = solidOperations(plan(add('a'), { ...add('b'), style: { solid: { kind: 'cut' } } }, { kind: 'update_nodes', target: { ids: ['a'] }, changes: { solid: { thickness: 2 } } }, { kind: 'update_nodes', target: { ids: ['a'] }, changes: { solid: null } }))
  assert.deepEqual([[...adds], [...updates]], [[1], [2]])
})

test('chat: a part is not made taller for its words or moved off its plate; the drawing\'s other notes still are', () => {
  const plate = add('plate', { text: long, width: 200, height: 30 })
  const hole = add('hole', { text: '', x: 20, y: 5, width: 10, height: 10, style: { solid: { kind: 'cut' } } })
  const label = add('label', { text: long, x: 0, y: 40, width: 200, height: 20 })
  const under = add('under', { x: 0, y: 70, width: 200, height: 40 })
  const fitted = fitModelPlan(plan(plate, hole, label, under)).plan.operations
  assert.deepEqual(fitted[0], plate, 'the plate a hole is cut in keeps its size')
  assert.deepEqual(fitted[1], hole)
  assert.ok(fitted[2].height > 20 && fitted[3].y > 70, 'ordinary notes are fitted as before')
  // without the hole's solid, the plate would have grown
  assert.ok(fitModelPlan(plan(plate, { ...hole, style: {} }, label, under)).plan.operations[0].height > 30)
  // set by a later operation of the plan, by id or in words
  const later = (target) => fitModelPlan(plan(plate, { kind: 'update_nodes', target, changes: { solid: { thickness: 3 } } })).plan.operations[0]
  assert.deepEqual(later({ ids: ['plate'] }), plate)
  assert.deepEqual(later({ all: true }), plate)
  assert.ok(later({ ids: ['other'] }).height > 30)
})

test('chat: a note above a part does not grow over it unseen, nor push it', () => {
  const words = add('words', { text: long, width: 200, height: 20, y: 0 })
  const part = add('part', { y: 30, width: 200, height: 40, style: { solid: { thickness: 3 } } })
  const [moved, stays] = fitModelPlan(plan(words, part)).plan.operations
  assert.deepEqual(stays, part)
  assert.ok(moved.height > 30 && moved.y >= 70, 'the note goes past the part instead')
})

test('chat: overlapping parts are not spread apart; other notes are, and never onto a part', () => {
  const slate = { options: { name: 'x' }, nodes: [] }
  const apply = onCopy(slate)
  const parts = [add('p1', { width: 100, height: 100 }), add('p2', { x: 50, width: 100, height: 100, style: { solid: { base: 10 } } })]
  const bare = plan(...parts.map((op) => ({ ...op, style: {} })))
  assert.notEqual(deOverlapPlan(bare, slate, { apply }).plan, bare, 'two ordinary notes are spread')
  const measured = plan(...parts)
  assert.equal(deOverlapPlan(measured, slate, { apply }).plan, measured)
  // notes away from the parts are still spread
  const far = [add('n1', { x: 1000, width: 100, height: 100 }), add('n2', { x: 1050, width: 100, height: 100 })]
  const mixed = plan(...parts, ...far)
  const spread = deOverlapPlan(mixed, slate, { apply }).plan
  const [was, is] = [boxes(slate, mixed), boxes(slate, spread)]
  assert.deepEqual([is.p1, is.p2], [was.p1, was.p2])
  assert.ok(is.n2[0] >= is.n1[0] + 100 || is.n2[1] >= is.n1[1] + 100, 'the two others are clear of each other')
  // and when spreading them would put one on a part, the drawing stays as it was drawn
  const tight = plan(add('n1', { x: 0, width: 100, height: 100 }), add('n2', { x: 60, width: 100, height: 100 }), add('part', { x: 165, width: 100, height: 100, style: { solid: { base: 10 } } }))
  assert.equal(deOverlapPlan(tight, slate, { apply }).plan, tight)
})

test('chat: a drawing of parts is not moved aside; one of ordinary notes is', () => {
  const slate = { options: { name: 'x' }, nodes: [note('there', { width: 400, height: 400 })] }
  const apply = onCopy(slate)
  const drawn = (style) => plan(add('a', { x: 350, y: 350, style }))
  assert.notDeepEqual(besideBoardsPlan(drawn({}), slate, { apply }).plan, drawn({}))
  const part = drawn({ solid: { thickness: 3 } })
  assert.equal(besideBoardsPlan(part, slate, { apply }).plan, part)
  // a change to a note already there does not hold an ordinary drawing where it would cover it
  const change = plan(add('a', { x: 350, y: 350 }), { kind: 'update_nodes', target: { ids: ['there'] }, changes: { opacity: 1, solid: { thickness: 3 } } })
  assert.notEqual(besideBoardsPlan(change, slate, { apply }).plan, change)
})

// ---------- small notes ----------

test('a shape given to a note may make it as low as a plan may here, never lower: 20 with 3D off, the engine\'s limit with it on', (t) => {
  with3d(t, false)
  assert.equal(engine.validatePlan(plan(add('a', { width: 10 }))).valid, HAS_SOLID)
  const wide = { custom: { name: 'bar', d: 'M0 0H100V10H0Z', fillRule: 'nonzero', aspect: 10 } }
  const heightOf = (width) => shapePlan(wide, ['a'], { nodes: [note('a', { width })] }).operations[0].changes.height
  assert.equal(heightOf(400), 40)
  assert.equal(heightOf(150), 20)
  assert.equal(heightOf(10), 20)
  with3d(t, true)
  const least = NODE_KEYS.height.spec().min
  assert.ok(HAS_SOLID ? least === 2 : least === 20)
  assert.equal(heightOf(150), Math.max(least, 15))
  assert.equal(heightOf(10), least)
  // an icon stays big enough to make out
  const icon = vendorIconBox({ x: 0, y: 0, width: 30, height: 20 }, 3)
  assert.equal(Math.min(icon.width, icon.height), 20)
})

engineTest('off: no note under 20 units is saved, previewed or described; on, one is', async (t) => {
  with3d(t, false)
  assert.deepEqual([noteLeast(false), noteLeast(true)], [{ noteMin: NOTE_LEAST_OFF }, {}])
  const w = makeExecWorld()
  t.after(() => w.close())
  const agent = await w.principalFor(['slates:read', 'slates:write'])
  const small = [plan(add('x1', { width: 10 })), plan({ kind: 'update_nodes', target: { ids: ['welcome'] }, changes: { height: 19 } })]
  const before = structuredClone(w.slate('demo'))
  for (const one of small) for (const mode of ['save', 'preview'])
    await assert.rejects(w.registry.run(agent, 'slates.applyOperations', { shareId: 'demo', expectedRevision: 0, plan: one, mode }, { mode }), (error) => error.status === 400 && /(width|height) must be a number from 20 to 5000/.test(JSON.stringify([error.message, error.details])))
  assert.deepEqual(w.slate('demo'), before)
  const least = (value) => new Set(JSON.stringify(value).match(/"(?:width|height)":\{[^{}]*?"min(?:imum)?":\d+,"max(?:imum)?":5000/g).map((each) => Number(each.match(/"min(?:imum)?":(\d+)/)[1])))
  assert.deepEqual([least(slateComponentsFor({ solids: false })), least(slateComponentsFor({ solids: true })), least(withoutSolids(engine.describeOperations()))], [new Set([20]), new Set([2]), new Set([20])])
  // it is exactly what the engine says of itself when told so
  assert.deepEqual(withoutSolids(engine.describeOperations()), withoutSolids(engine.describeOperations({ noteMin: 20 })))
  with3d(t, true)
  await w.registry.run(agent, 'slates.applyOperations', { shareId: 'demo', expectedRevision: 0, plan: small[0] })
  assert.equal(w.slate('demo').nodes.find((n) => n.options.id === 'x1').options.width, 10)
})

test('a diagram put on a slate keeps to the same least size: 20 with 3D off, the engine\'s own with it on', (t) => {
  const asked = [], deps = { applySlateOperationPlanToJSON: (slate, _plan, options) => { asked.push(options); return { slate } } }
  for (const on of [false, true]) { with3d(t, on); applyAll(deps, {}, [plan(add('a'))], 'Import') }
  assert.deepEqual(asked, [{ noteMin: NOTE_LEAST_OFF, userMessage: 'Import', requireMatches: true }, { userMessage: 'Import', requireMatches: true }])
})

test('Present: the 3D button and its settings are there only with the switch on, and who follows a live talk is sent no marks of hidden lines', () => {
  const present = app('imports/ui/components/PresentSlate.jsx')
  assert.match(present, /const lifting = solidsHere\(\)\n/)
  assert.match(present, /const liftButton = lifting && /)
  assert.match(present, /\{lifting && liveDeck && <LiftOptions /)
  assert.equal(present.match(/<LiftOptions/g).length, 1)
  // (what a follower is sent of a style is pageLook.mjs's to say)
  assert.match(present, /live\?\.onDeck\(\{[^\n]*\.\.\.lookToFollow\(look, solidsHere\(\)\) \}\)/)
  assert.match(app('imports/ui/components/presentations/pageLook.mjs'), /lookToFollow = \(look, stage = false\) => \(look \? \{ style: look\.style, direction: withoutMarks\(followed\(look\.direction\)\), \.\.\.\(stage && \{ stage: true \}\) \} : \{\}\)/)
})

test('a run with a note under 20 units is kept twice too: at 20 for a page opened before 3D, which would refuse all of it, and as it was', () => {
  const full = plan(add('plate'), add('bore', { width: 10, height: 6 }), { kind: 'add_nodes', nodes: [{ text: 'a', width: 4 }, { text: 'b', style: { height: 5 } }] },
    { kind: 'update_nodes', target: { ids: ['bore'] }, changes: { height: 12, solid: { kind: 'cut' } } },
    { kind: 'add_nodes', count: 1, ids: ['p'], photo: { url: '/files/a.png', width: 9, height: 9 } })
  const was = structuredClone(full)
  const kept = splitRunPlan(full)
  assert.equal(kept.fullPlan, full)
  assert.deepEqual(full, was, 'never changed in place')
  assert.deepEqual(kept.plan, plan(add('plate'), add('bore', { width: 20, height: 20 }), { kind: 'add_nodes', nodes: [{ text: 'a', width: 20 }, { text: 'b', style: { height: 20 } }] },
    { kind: 'update_nodes', target: { ids: ['bore'] }, changes: { height: 20 } }, full.operations[4]), 'a photo\'s own pixels are not a note\'s size')
  // An outline takes the side the plan leaves out from the one it gives: both are said then.
  const bar = plan({ kind: 'update_nodes', target: { ids: ['a'] }, changes: { shape: { name: 'Bar', d: 'M0 0H100V10H0Z' }, height: 4 } })
  assert.deepEqual(splitRunPlan(bar, { nodes: [note('a', { width: 40, height: 4 })] }).plan.operations[0].changes, { ...bar.operations[0].changes, width: 40, height: 20 })
})

test('the note style keys this file\'s plans use are the engine\'s', () => {
  assert.equal(NODE_STYLE_KEYS.includes('solid'), HAS_SOLID)
})
