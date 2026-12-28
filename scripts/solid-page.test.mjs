// 3D on the slate page: what it says, what it sends and what it reads again (imports/api/common/solids/page.mjs), and
// that nothing of it is on a page that never opens it.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { JSDOM } from 'jsdom'
import { SOLID_FORMATS } from 'slateboxjs/solid'
import { applyPlanToJSON, normalizePlan, validatePlan } from 'slateboxjs/operations'
import { artworkPreview, combinePreview } from '../web/app/imports/ui/components/solid/designPreview.mjs'
import { MAKE, NEEDS_SIZE, ROWS, address3d, asks3d, boxPlan, cannotLines, cardOf, changedIds, checkTitle, fieldPlan, filesFor, formPlan, keepsWords, keptThickness, kindOf, kindPlan, layersApart, learn, lengthWords, madeOf, measured, offered, peersOf, plain, realWords, refusalIssues, sizeOf, sizeWords, sortIssues, touching, viewKey } from '../web/app/imports/api/common/solids/page.mjs'
import { sizePlans } from '../web/app/imports/ui/components/solid/sizePlans.mjs'
import { suggestsWords } from '../web/app/imports/api/common/solids/suggested.mjs'
import { moreRows } from '../web/app/imports/api/common/note-style.mjs'
import { presentPeople } from '../web/app/imports/api/common/presence.mjs'
import { asShown, liveSlate } from '../web/app/imports/ui/components/solid/liveSlate.mjs'
import { boardsSettled, boardStands } from '../web/app/imports/ui/common/boardPlaces.mjs'
import { openSession } from '../web/app/imports/ui/components/solid/solidSession.mjs'
import { NEAR, noteBox, noteView } from '../web/app/imports/ui/components/solid/noteView.mjs'
import { hiddenSettled, hideInFiles } from '../web/app/imports/ui/common/hiddenNotes.mjs'

const MM = { mmPerUnit: 0.1, unit: 'mm' }, NONE = { mmPerUnit: null, unit: 'mm' }
const note = (id, x, y, width, height, more = {}) => ({ id, text: id, xPos: x, yPos: y, width, height, shape: 'rectangle', backgroundColor: '#336699', ...more })
const stored = (...notes) => ({ options: { id: 's' }, nodes: notes.map((options) => ({ options, relationships: { associations: [] } })) })

test('the address says 3D and nothing else of it changes', () => {
  assert.equal(address3d('https://x.test/canvas/abc?p=k#n', true), '/canvas/abc?p=k&view=3d#n')
  assert.equal(address3d('https://x.test/canvas/abc?p=k&view=3d', false), '/canvas/abc?p=k')
  assert.equal(asks3d('?view=3d'), true)
  assert.equal(asks3d('?view=2d'), false)
})

test('Shift+3 and Shift+2 by the key, never with another key held', () => {
  assert.equal(viewKey({ code: 'Digit3', key: '#', shiftKey: true }), '3d')
  assert.equal(viewKey({ code: 'Digit2', key: '@', shiftKey: true }), '2d')
  for (const other of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }, { repeat: true }, { shiftKey: false }]) assert.equal(viewKey({ code: 'Digit3', shiftKey: true, ...other }), null)
})

test('a change names the notes to read again: none for a look, any for one that may touch others', () => {
  assert.deepEqual(changedIds({ type: 'onMouseMoved', data: {} }), [])
  assert.deepEqual(changedIds({ type: 'onNodeColorChanged', data: { id: 'a', color: '#fff' } }), ['a'])
  assert.deepEqual(changedIds({ type: 'onNodesMove', data: { dur: 350, nodes: [{ id: 'a', x: 1, y: 2 }, { id: 'b', x: 1, y: 2 }] } }), ['a', 'b'])
  assert.deepEqual(changedIds({ type: 'onNodesMove', data: { nodeOptions: [{ id: 'a' }] } }), ['a'])
  assert.equal(changedIds({ type: 'onNodeDeleted', data: { id: 'a' } }), null)
  assert.equal(changedIds({ type: 'onNodesMove', data: {} }), null)
})

test('lengths are in the slate’s unit, and in units with no real size', () => {
  assert.equal(lengthWords(30, MM), '3 mm')
  assert.equal(lengthWords(40, NONE), '40 units')
  assert.equal(sizeWords(1000, 600, 170, MM), '100 × 60 × 17 mm')
  assert.equal(sizeWords(254, 127, 25.4, { mmPerUnit: 1, unit: 'in' }), '10 × 5 × 1 in')
  assert.equal(realWords({ x: 6, y: 4.5, z: 0.25, unit: 'in' }), '6 × 4.5 × 0.25 in')
})

test('the card says what was set and what is automatic, from the engine’s own build', async () => {
  const { solidEngine } = await import('slateboxjs/solid')
  const slate = stored(note('plate', 0, 0, 400, 200, { solidThickness: 60 }), note('boss', 100, 50, 100, 100), note('hole', 300, 50, 40, 40, { solidKind: 'cut' }), note('stray', 900, 900, 40, 40, { solidKind: 'cut' }))
  slate.options.space3d = { v: 1, mmPerUnit: 0.1, unit: 'mm' }
  const engine = solidEngine({}), known = learn(null, await engine.build({ slate }))
  const options = (id) => slate.nodes.find((n) => n.options.id === id).options
  const plate = cardOf([options('plate')], known), boss = cardOf([options('boss')], known)
  assert.deepEqual(plate.thickness, { value: 60, mixed: false, auto: false })
  assert.equal(boss.thickness.auto, true)
  assert.ok(boss.thickness.value > 0)
  assert.deepEqual([boss.base.value, boss.rests], [60, 'on top of plate'])
  assert.deepEqual([cardOf([options('hole')], known).depth, cardOf([options('hole')], known).cutsNothing], [{ value: null, mixed: false, through: true }, false])
  assert.equal(cardOf([options('stray')], known).cutsNothing, true)
  const both = cardOf([options('plate'), options('boss')], known)
  assert.deepEqual([both.name, both.kind, both.thickness.mixed, both.joinable, both.uneven, both.width], ['2 notes', 'add', true, false, true, null])
  assert.equal(cardOf([options('plate'), options('hole')], known).kind, 'mixed')
  assert.equal(cardOf([], known), null)
  assert.deepEqual(Object.keys(sizeOf(known)), ['x', 'y', 'z'])
  // A later build names only what changed, and what it leaves out stands.
  const moved = structuredClone(slate)
  moved.nodes[1].options.xPos = 150
  const again = learn(known, await engine.build({ slate: moved, changed: ['boss'] }))
  assert.equal(again.parts.size, known.parts.size)
  engine.destroy()
})

test('what is asked for is a plan the slate takes', () => {
  for (const plan of [kindPlan(['a'], 'cut'), kindPlan(['a'], 'flat'), fieldPlan(['a'], 'thickness', 60), fieldPlan(['a'], 'thickness', null), fieldPlan(['a'], 'depth', 12.5), fieldPlan(['a'], 'base', -20), boxPlan('a', 'width', 120), boxPlan('a', 'y', -40)]) {
    const read = validatePlan(normalizePlan(plan).plan, { userMessage: plan.message })
    assert.ok(read.valid, plan.message + ': ' + JSON.stringify(read))
  }
})

test('a drawn cylinder has a height and a diameter, keeps standing when its height is set, and a later build can lay it flat', async () => {
  const { solidEngine } = await import('slateboxjs/solid')
  const { SHAPE_PACKS } = await import('../web/app/imports/api/common/shape-packs.mjs'), d = SHAPE_PACKS[0].shapes.find(({ name }) => name === 'Database').d
  const db = (id, more) => note(id, id === 'a' ? 0 : 400, 0, 100, 130, { shape: d, vectorPath: d, ...more }), slate = stored(db('a', { solidForm: 'metal' }), db('b'), note('c', 800, 0, 100, 100))
  const engine = solidEngine({}), known = learn(null, await engine.build({ slate })), of = (...ids) => cardOf(slate.nodes.map(({ options }) => options).filter(({ id }) => ids.includes(id)), known)
  assert.deepEqual([of('a').stands, of('a').across, of('a').held], ['cylinder', 100, { a: 'cylinder metal' }])
  assert.deepEqual([of('c').stands, of('c').across, of('a', 'c').stands], [null, null, null])
  const all = ['a', 'b', 'c'], plan = fieldPlan(all, 'thickness', 60, of(...all))
  assert.equal(fieldPlan(['a'], 'thickness', 60, of('a')).message, 'Set the height')
  assert.deepEqual(plan.operations, [['a', 'cylinder metal'], ['b', 'cylinder'], ['c']].map(([id, form]) => ({ kind: 'update_nodes', target: { ids: [id] }, changes: { solid: { thickness: 60, ...(form && { form }) } } })))
  assert.ok(validatePlan(normalizePlan(plan).plan, { userMessage: plan.message }).valid)
  assert.deepEqual(fieldPlan(['a'], 'base', 20, of('a')).operations[0].changes, { solid: { base: 20 } })
  // A bare note over it becomes a hole through it, and it goes on standing.
  const over = note('d', 30, 50, 40, 30, { text: '' }), beside = note('e', 200, 0, 40, 30, { text: '' })
  assert.deepEqual(kindPlan(['d'], 'cut', cardOf([over], known)).operations.slice(1), [{ kind: 'update_nodes', target: { ids: ['a'] }, changes: { solid: { form: 'cylinder metal' } } }])
  assert.deepEqual([kindPlan(['e'], 'cut', cardOf([beside], known)).operations.length, kindPlan(['d'], 'flat', cardOf([over], known)).operations.length], [1, 1])
  slate.nodes[0].options.solidForm = 'slab'
  const flat = learn(known, await engine.build({ slate, changed: ['a'] }))
  assert.equal(cardOf([slate.nodes[0].options], flat).stands, null, 'nothing of the cylinder is left')
  // The older word is a talk's: with a real size the note is flat, and the card says why. What it offers instead is a cylinder.
  slate.nodes[0].options.solidForm = 'drum metal'; slate.options.space3d = { v: 1, mmPerUnit: 0.5, unit: 'mm' }
  const sized = learn(null, await engine.build({ slate })), card = cardOf([slate.nodes[0].options], sized)
  assert.deepEqual([card.stands, card.keeps, card.thickness.value], [null, { kind: 'cylinder', why: 'size' }, 40])
  assert.equal(keepsWords(card.keeps), 'Drawn as a cylinder, but flat because the slate has a real size. Choose Cylinder to stand it up.')
  assert.deepEqual([offered('body', 'drum').some(([word]) => word === 'drum'), offered('body', null).some(([word]) => word === 'drum')], [true, false])
  assert.deepEqual(formPlan(card.form, 'body', 'cylinder').operations[0].changes, { solid: { form: 'cylinder metal' } })
  for (const why of ['size', 'hole', 'card']) assert.doesNotMatch(keepsWords({ kind: 'box', why }), /undefined/)
  assert.equal(cardOf(slate.nodes.slice(0, 1).concat(slate.nodes[2]).map(({ options }) => options), sized).keeps, null, 'not one reason for all')
  engine.destroy()
})

test('of all the shapes in the menu, those that are drawn as a cylinder or a box stand as one, and no other', async () => {
  const { resolveSolids } = await (await import('slateboxjs/solid')).loadSolids()
  const { SHAPE_PACKS } = await import('../web/app/imports/api/common/shape-packs.mjs'), stands = {}
  for (const { id, name, d, fillRule, kind } of SHAPE_PACKS.flatMap(({ shapes }) => shapes)) {
    if (kind !== 'shape') continue
    const { solids } = resolveSolids(stored(note(id, 0, 0, 120, 100, { shape: d, vectorPath: d, fillRule })))
    for (const { body } of solids) if (body) stands[name] = body.kind
  }
  assert.deepEqual(stands, { Database: 'cylinder', 'Search index': 'cylinder', Cache: 'cylinder', 'Persistent volume': 'cylinder', 'Data store': 'cylinder', 'Deployment node': 'box' })
})

test('the size question is about the chosen note, else the largest that stands up', () => {
  const notes = [note('page', 0, 0, 900, 900), note('part', 0, 0, 300, 200), note('small', 0, 0, 20, 20)]
  const known = { parts: new Map([['part', { noteIds: ['part'] }], ['small', { noteIds: ['small'] }]]) }
  assert.equal(measured(notes, [], known).id, 'part')
  assert.equal(measured(notes, ['small'], known).id, 'small')
  assert.equal(measured(notes, [], null).id, 'page')
})

test('a set thickness is asked about once a size changes, by its own words', () => {
  const slate = stored(note('a', 0, 0, 10, 10, { solidThickness: 30 }), note('b', 0, 0, 10, 10))
  assert.equal(keptThickness(slate, MM), '3 mm')
  assert.equal(keptThickness(slate, NONE), '')
  slate.nodes[1].options.solidDepth = 50
  assert.equal(keptThickness(slate, MM), 'as it is')
  assert.equal(keptThickness(stored(note('a', 0, 0, 10, 10)), MM), '')
})

test('the check says how it stands first, and good-to-know facts are not listed as faults', () => {
  const issue = (code, level = 'warn') => ({ code, level, noteIds: [], message: code })
  assert.equal(checkTitle(sortIssues([]), 1), 'Ready. One solid piece.')
  assert.equal(checkTitle(sortIssues([issue('words_left_out'), issue('several_bodies')]), 3), 'Ready. 3 separate pieces.')
  assert.equal(checkTitle(sortIssues([issue('thin_part')]), 1), 'Ready, with one thing to look at')
  assert.equal(checkTitle(sortIssues([issue('outline_crosses', 'stop'), issue('thin_part')]), 1), 'One thing to fix first')
  // A body somebody chose is in the file in place of the flat outline: that is not ready, and said before the rest.
  const chosen = sortIssues([issue('thin_part'), issue('shape_chosen')])
  assert.deepEqual(chosen.warns.map(({ code }) => code), ['shape_chosen', 'thin_part'])
  assert.deepEqual([checkTitle(chosen, 1), checkTitle(sortIssues([issue('shape_chosen')]), 1), checkTitle(sortIssues([issue('shape_chosen')]), 1, ['step'])], ['Look at these first', 'Look at this first', 'Look at these first'])
})

test('every file the engine writes is offered once, and the ones that need a real size ask for it', () => {
  const rows = MAKE.flatMap((group) => group.files), files = rows.filter((file) => !file.purpose), offered = files.map((file) => file.format)
  assert.deepEqual([...offered].sort(), Object.keys(SOLID_FORMATS).sort())
  for (const { format, label } of files) assert.deepEqual([label, NEEDS_SIZE.has(format)], [SOLID_FORMATS[format].label, SOLID_FORMATS[format].needsScale], format)
  assert.match(MAKE[0].files.map((file) => file.about).join(' '), /Flat parts, no bends/)
  // the engine says "Choose Workshop to keep them" of pockets a cutting service's DXF leaves out: that file is a row of its own
  assert.deepEqual(rows.filter((file) => file.purpose).map(({ key, format, purpose }) => [key, format, purpose]), [['dxf-workshop', 'dxf', 'workshop']])
  assert.deepEqual([...ROWS.keys()], rows.map((file) => file.key ?? file.format))
})

test('people as the view takes them', () => {
  assert.deepEqual(peersOf([{ clientID: 7, userName: '', color: '#123456', view: '3d', cursor: { x: 1, y: 2 }, drag: { ids: ['a'], thickness: 9 } }]), [{ id: '7', name: 'Guest', color: '#123456', view: '3d', cursor: { x: 1, y: 2 }, drag: { ids: ['a'], thickness: 9 } }])
})

test('a suggestion is called what it is', () => {
  const landing = (kinds) => kinds.map((kind) => ({ item: { kind } })), says = (...kinds) => suggestsWords('  Codex ', landing(kinds))
  assert.equal(says('update', 'update'), 'Codex suggests changes to 2 notes')
  assert.equal(says('update'), 'Codex suggests a change to one note')
  assert.equal(says('add', 'add', 'link'), 'Codex suggests 2 new notes and a line')
  assert.equal(says('add', 'update', 'update', 'remove'), 'Codex suggests a new note, changes to 2 notes and removing one note')
  assert.equal(says('remove', 'remove', 'unlink', 'unlink'), 'Codex suggests removing 2 notes and removing 2 lines')
  assert.equal(suggestsWords('', landing(['add'])), 'Your agent suggests a new note')
  // a line that changes is its two halves, under one id: said once, as a change
  const half = (kind, id) => ({ item: { kind, association: { id } } })
  assert.equal(suggestsWords('Codex', [half('unlink', 'a'), half('link', 'a'), half('link', 'b')]), 'Codex suggests a line and a change to one line')
})

test('Make one part is offered where the engine then makes one part, and the card says why where it does not', async () => {
  const { solidEngine } = await import('slateboxjs/solid')
  const foot = (more) => note('a', 0, 0, 600, 120, more), arm = (more) => note('b', 0, 0, 120, 400, more), under = note('h', -100, -100, 900, 900, { solidThickness: 30 })
  const scenes = {
    'as they come': [foot(), arm()], 'one is 8 mm': [foot(), arm({ solidThickness: 80 })], 'both 8 mm': [foot({ solidThickness: 80 }), arm({ solidThickness: 80 })], 'one is raised': [foot(), arm({ solidBase: 20 })],
    'one is set on the floor': [foot(), arm({ solidBase: 0 })], 'one stands on the other': [note('a', 0, 0, 600, 400), note('b', 50, 50, 120, 100)], 'both on a third': [foot(), arm(), under], 'one on a third': [note('a', 0, 0, 100, 100), note('b', 100, 0, 400, 100), note('h', -100, -100, 200, 900, { solidThickness: 30 })],
  }
  const seen = {}
  for (const [name, notes] of Object.entries(scenes)) for (const thickness of [undefined, 80]) {
    const build = async (list) => learn(null, await solidEngine().build({ slate: { ...stored(...list), options: { ...(thickness && { space3d: { v: 1, mmPerUnit: 0.1, thickness } }) } } }))
    const card = cardOf(notes.slice(0, 2), await build(notes)), after = await build(notes.map((one) => (one.id === 'h' ? one : { ...one, groupId: 'g' })))
    const one = [...after.parts.values()].some((part) => part.noteIds.includes('a') && part.noteIds.includes('b'))
    assert.deepEqual([card.joinable, card.uneven], [one, !one], `${name}, ${thickness}`)
    seen[one] = true
  }
  assert.deepEqual(Object.keys(seen).sort(), ['false', 'true'])
  const apart = cardOf([note('a', 0, 0, 10, 10), note('b', 90, 90, 10, 10)], null)
  assert.deepEqual([apart.joinable, apart.uneven], [false, false])
})

test('Made of N notes counts the notes: those of one part each, and the holes that cut', async () => {
  const { solidEngine } = await import('slateboxjs/solid')
  const hole = (id, x, y) => note(id, x, y, 50, 50, { shape: 'ellipse', vectorPath: 'ellipse', solidKind: 'cut' })
  const bracket = stored(note('foot', 0, 0, 600, 120, { groupId: 'g' }), note('arm', 0, 0, 120, 400, { groupId: 'g' }), hole('h1', 35, 35), hole('h2', 500, 35), hole('stray', 2000, 0))
  const known = learn(null, await solidEngine().build({ slate: bracket }))
  assert.deepEqual([known.parts.size, madeOf(known)], [1, 4])
  assert.equal(madeOf(null), 0)
})

test('the files that cannot be made are said before the download, each reason once', () => {
  const no = (format, message, code = 'outline_crosses') => ({ format, code, noteIds: ['a'], message })
  const cannot = [no('step', 'The oval cuts the edge.'), no('dxf', 'The oval cuts the edge.'), no('svg', 'It is not flat.'), no('stl', 'Set the real size.', 'scale_needed'), no('glb', 'Too much.')]
  const lines = cannotLines(cannot, [{ message: 'Too much.' }])
  assert.deepEqual(lines.map(({ words, message, noteIds }) => [words, message, noteIds]), [['STEP or DXF', 'The oval cuts the edge.', ['a']], ['SVG', 'It is not flat.', ['a']]])
  assert.deepEqual(cannotLines(undefined), [], 'an engine that does not say')
  assert.equal(checkTitle(sortIssues([]), 1, lines.flatMap((line) => line.formats)), 'Ready, but not as STEP, DXF or SVG')
  assert.equal(checkTitle(sortIssues([{ level: 'stop', code: 'x' }]), 1, cannot), 'One thing to fix first')
})

test('a refused file says what stops it, and not again what is said under every file', () => {
  const issue = (code, level) => ({ code, level, noteIds: [], message: code })
  assert.deepEqual(refusalIssues([issue('words_left_out', 'warn'), issue('thin_part', 'warn'), issue('outline_crosses', 'stop')]).map((one) => one.code), ['outline_crosses', 'thin_part'])
})

test('who may not download is told what would let them', () => {
  const of = (more) => filesFor({ canExport: false, account: 'none', editable: false, copyable: false, ...more })
  assert.equal(of({ canExport: true }), null)
  assert.equal(of({ account: 'loading' }), null)
  assert.deepEqual([of({ editable: true }).sign, of({ copyable: true }).sign, of({}).sign, of({ account: 'member', copyable: true }).sign], [true, true, false, false])
  assert.match(of({ copyable: true }).words, /^With a free account you can make your own copy/)
  assert.match(of({}).words, /^People who can edit this slate/)
})

test('a size that takes a thickness past what a slate holds is refused in words, and the other answer still works', async () => {
  const slate = stored(note('plate', 0, 0, 600, 400, { solidThickness: 30 }))
  slate.options.space3d = { v: 1, mmPerUnit: 0.1, unit: 'mm' }
  const next = { v: 1, mmPerUnit: 0.2 / 600, unit: 'mm' }
  await assert.rejects(sizePlans(slate, next, 'thickness'), (error) => { assert.match(error.message, /thick/i); return true })
  const [plan, ...more] = await sizePlans(slate, next, 'proportions')
  assert.equal(more.length, 0)
  assert.deepEqual(validatePlan(normalizePlan(plan).plan, { userMessage: plan.message }).errors ?? [], [])
})

test('someone in 3D on any of their tabs is marked, and nobody else', () => {
  const people = presentPeople([{ clientID: 1, key: 'k', userName: 'Ana', view: '2d' }, { clientID: 2, key: 'k', userName: 'Ana', view: '3d' }, { clientID: 3, key: 'j', userName: 'Bo' }], 'me')
  assert.deepEqual(people.map((person) => [person.userName, person.solid]), [['Ana', true], ['Bo', undefined]])
})

test('More has Thickness and holes only where 3D is on', () => {
  const row = (options, more) => moreRows([{ options }], more).find((each) => each.key === 'solid')
  assert.equal(row(note('a', 0, 0, 1, 1)), undefined)
  assert.equal(row(note('a', 0, 0, 1, 1), { solid: true }).value, 'Automatic')
  assert.equal(row(note('a', 0, 0, 1, 1, { solidKind: 'cut' }), { solid: true }).value, 'Hole')
  assert.equal(kindOf({ id: 'a' }, { flats: [{ noteId: 'a' }] }), 'flat')
})

/** Enough of the canvas's engine for a session: notes, their JSON, a view box, a selection and an undo history. */
function canvas(slate) {
  const nodes = slate.nodes.map((node) => ({ ...node, get id() { return node.options.id } }))
  const v2 = {
    reads: [], gestures: [], chosen: [], room: [], box: { x: 10, y: 20, width: 800, height: 500 },
    nodes: { allNodes: nodes }, element: { clientWidth: 1600, getAttribute: () => null },
    getNode: (id) => nodes.find((node) => node.options.id === id),
    exportJSON: (list) => { v2.reads.push(list.map((node) => node.options.id)); return JSON.stringify({ options: slate.options, nodes: list.map(({ options, relationships }) => ({ options, relationships })) }) },
    canvas: { viewbox: (...to) => { if (to.length) v2.box = { x: to[0], y: to[1], width: to[2], height: to[3] }; return v2.box } },
    selectNodes: (list) => { v2.chosen = list.map((node) => node.options.id) }, clearSelection: () => { v2.chosen = [] },
    undoRedo: { beginGesture: () => v2.gestures.push('begin'), endGesture: () => v2.gestures.push('end') },
    collab: { updateUserData: (data) => v2.room.push(data), updateCursor: () => {}, getCollabUsers: () => [] },
  }
  return v2
}

test('the stored slate is read note by note, and a note on its way is already there', () => {
  const v2 = canvas(stored(note('a', 0, 0, 10, 10), note('b', 0, 0, 10, 10), note('c', 0, 0, 10, 10)))
  const live = liveSlate(v2), first = live.get()
  v2.getNode('b')._glide = { x: 50, y: 60, cancelled: false }
  live.changed(['b'])
  assert.deepEqual(v2.reads, [['a', 'b', 'c'], ['b']])
  const next = live.get()
  const { x, y, xPos, yPos } = next.nodes[1].options // a live note keeps x and y, a stored one xPos and yPos: both say so
  assert.deepEqual([x, y, xPos, yPos], [50, 60, 50, 60])
  assert.equal(next.nodes[0], first.nodes[0])
  // Deleted, it is gone at once; made, it is read though nobody named it.
  v2.nodes.allNodes = [v2.nodes.allNodes[0], { options: note('d', 0, 0, 5, 5), relationships: {} }]
  live.changed(['b'])
  assert.deepEqual(live.get().nodes.map((node) => node.options.id), ['a', 'd'])
})

test('the boards on the canvas are in the slate 3D reads, each with its name and the box it is drawn in, and nothing else of them', () => {
  const v2 = canvas(stored(note('a', 0, 0, 10, 10))), live = liveSlate(v2), moves = []
  assert.deepEqual(Object.keys(live.get()).sort(), ['nodes', 'options'])
  const stop = live.watch(() => moves.push(live.get().creative?.box.width))
  const board = { value: { title: 'Retro', cards: [{ label: 'Pair more often' }] }, frame: { x: 420, y: 40, width: 700, height: 300 } }
  const gone = boardStands(v2, 'main', () => board)
  boardStands({ v2 }, 'b2', () => ({ value: { title: 'Votes' }, frame: { x: 0, y: 500, width: 200, height: 100 } }))
  boardStands(v2, 'b3', () => ({ value: { title: 'On its way' } })) // not drawn yet: it has no box
  const { creative, boards } = live.get()
  assert.deepEqual([creative, boards], [{ model: { kind: 'workshop', workshop: { title: 'Retro' } }, box: { x: 420, y: 40, width: 700, height: 300 } }, { b2: { model: { kind: 'workshop', workshop: { title: 'Votes' } }, box: { x: 0, y: 500, width: 200, height: 100 } } }])
  // It hears of a change, and only of one.
  assert.deepEqual(moves, [700, 700])
  boardsSettled(v2)
  board.frame = { ...board.frame, width: 900 }
  boardsSettled(v2)
  gone()
  stop()
  boardStands(v2, 'main', () => board)
  assert.deepEqual(moves, [700, 700, 900, undefined])
})

test('on the dark canvas 3D has its paper and its lifted ink, and the stored slate keeps its own', () => {
  const slate = stored(note('card', 0, 0, 10, 10), note('words', 0, 0, 10, 10, { backgroundColor: 'transparent', fontColor: '#222222' }))
  slate.options.containerStyle = { backgroundColor: '#ffffff' }
  slate.nodes[0].relationships.associations = [{ id: 'l', lineColor: '#333333' }, { id: 'm', lineColor: '#ffcc00' }]
  const element = { getAttribute: () => dark }
  let dark = null
  const shown = asShown(element)
  assert.equal(shown(slate), slate)
  dark = 'dark'
  const seen = shown(slate)
  assert.deepEqual([seen.options.containerStyle.backgroundColor, seen.nodes[1].options.fontColor], ['#14201b', '#eef1e8'])
  assert.deepEqual(seen.nodes[0].relationships.associations.map((one) => one.lineColor), ['#a9bcab', '#ffcc00'])
  assert.equal(seen.nodes[0].options, slate.nodes[0].options)
  assert.equal(shown(slate).nodes[0], seen.nodes[0])
  assert.deepEqual([slate.options.containerStyle.backgroundColor, slate.nodes[1].options.fontColor], ['#ffffff', '#222222'])
})

test('a stay in 3D: 2D’s tools step aside before the first frame, others see where we are, and the way back lands on the 2D frame', async () => {
  const dom = new JSDOM('<html><body><div id="host"></div></body></html>', { pretendToBeVisual: true }), was = {}
  for (const name of ['window', 'document', 'MutationObserver', 'requestAnimationFrame', 'cancelAnimationFrame']) { was[name] = globalThis[name]; globalThis[name] = name === 'window' ? dom.window : typeof dom.window[name] === 'function' && /Frame/.test(name) ? dom.window[name].bind(dom.window) : dom.window[name] }
  try {
    const v2 = canvas(stored(note('a', 0, 0, 10, 10))), host = document.getElementById('host'), heard = [], shots = [], plans = []
    let options, root, peers
    const mount = (to, asked) => {
      options = asked
      root = document.createElement('div'); root.className = 'sbv'; root.style.visibility = 'hidden'; to.append(root)
      return { refresh: (ids) => heard.push(['refresh', ids]), setPeers: (list) => { peers = list }, setGhosts: () => {}, select: () => {}, frame2d: () => ({ x: 0, y: 0, width: 400, height: 250 }), shot: async (to3d, how) => { shots.push([to3d, how]) }, destroy: () => root.remove() }
    }
    const engine = { build: async () => ({ parts: [{ id: 'a', noteIds: ['a'], name: 'a' }], removed: [], cuts: [], flats: [], layers: [], issues: [], bounds: { min: [0, 0, 0], max: [1, 1, 1] } }) }
    const session = openSession({ host, slate: { v2 }, mount, engine, run: async (_slate, plan) => { plans.push(plan) }, editable: true, phone: false, grid: true, chosen: ['a'], hear: { onSettled: () => heard.push(['settled']), onKnown: () => heard.push(['known']) } })
    const state = () => document.documentElement.dataset.sbSolid, wait = (ms = 60) => new Promise((done) => setTimeout(done, ms))
    assert.deepEqual(options.startView, { x: 10, y: 20, width: 800, height: 500 })
    assert.equal(options.grid, true)
    assert.deepEqual(v2.room, [{ view: '3d' }])
    assert.equal(state(), undefined)
    await options.engine.build({ slate: options.slate })
    assert.equal(state(), 'moving')
    root.dataset.state = 'still'; await wait() // drawn unseen: not open yet
    assert.deepEqual([state(), heard.some(([what]) => what === 'settled')], ['moving', false])
    root.style.visibility = ''; root.dataset.state = 'still'; await wait(1); root.dataset.state = 'moving'; await wait()
    assert.equal(state(), 'moving')
    root.dataset.state = 'still'; await wait()
    assert.deepEqual([state(), heard.some(([what]) => what === 'settled')], ['open', true])
    // One change is one plan, and the view is told of that note alone.
    await options.onEdit({ message: 'm', operations: [{ kind: 'update_nodes', target: { ids: ['a'] }, changes: { x: 5 } }] })
    await wait()
    assert.equal(plans.length, 1)
    assert.deepEqual(heard.filter(([what]) => what === 'refresh').at(-1), ['refresh', ['a']])
    // What someone else drags stays where they have it until the note itself is there, then it is the note that shows it.
    const drag = { ids: ['a'], dx: 9, dy: -4 }, who = { clientID: 4, userName: 'Bo', color: '#123456' }
    session.setUsers([{ ...who, drag }])
    session.setUsers([{ ...who, drag: null }])
    assert.deepEqual(peers.map((peer) => peer.drag), [drag])
    await options.engine.build({ slate: options.slate, changed: ['a'] })
    await wait()
    assert.deepEqual(peers.map((peer) => peer.drag), [null])
    session.setUsers([{ ...who, drag }]) // the same drag again, from the room's next word about anything else
    assert.deepEqual(peers.map((peer) => peer.drag), [null])
    session.setUsers([{ ...who, drag: 5 }])
    await session.leave()
    assert.deepEqual([shots[0][0].tilt, shots[0][0].turn, shots[0][0].rise, shots[0][1].ms], [0, 0, 0, 450])
    assert.deepEqual([shots[0][0].frame, v2.box], [options.startView, options.startView], '2D is just as it was left')
    assert.deepEqual([state(), document.querySelector('.sbv'), v2.room.at(-1)], [undefined, null, { view: '2d', drag: null }])
  } finally { Object.assign(globalThis, was) }
})

test('back in 2D: as it was left, and as near in a window of another size', async () => {
  const left = async (how, resized) => {
    const page = await stay(PLATE), { session, v2 } = page
    try {
      document.querySelector('.sbv').dataset.state = 'still' // drawn
      await page.settle(20)
      Object.assign(v2.element, resized)
      session.view.frame2d = () => ({ x: 300, y: 200, width: 200, height: 125 })
      await session.leave(how)
      return v2.box
    } finally { page.end() }
  }
  const was = { x: 10, y: 20, width: 800, height: 500 }
  assert.deepEqual(await left(), was)
  assert.deepEqual(await left({}, { clientWidth: 800 }), { x: 210, y: 20, width: 400, height: 500 })
  assert.deepEqual(await left({ note: 'not on the canvas' }), { x: 300, y: 200, width: 200, height: 125 })
})

/** Where a view box puts the middle of a note on a canvas this wide, in pixels, and how near it is. */
const onScreen = (view, options, size) => { const box = noteBox(options), zoom = size.w / view.width; return { x: (box.x + box.width / 2 - view.x) * zoom, y: (box.y + box.height / 2 - view.y) * zoom, wide: box.width * zoom, tall: box.height * zoom, zoom } }
const near = (got, want) => { for (const key of Object.keys(want)) assert.ok(Math.abs(got[key] - want[key]) < 0.01, `${key}: ${got[key]}, not ${want[key]}`) }

test('a note opened from 3D stands in the middle of the room that is free, close enough to read', () => {
  const size = { w: 1200, h: 800 }, card = note('card', 3000, -900, 200, 100, { fontSize: 18 }), at = (more, options = card) => onScreen(noteView({ note: options, seen: 1, size, ...more }), options, more.size ?? size)
  near(at({}), { x: 600, y: 400, zoom: 1 })
  // as near as it was in 3D or in 2D; never further out than 60%, nor nearer than 150% unless it was
  near(at({ seen: 0.2, left: 0.3 }), { zoom: 14 / 18 })
  near(at({ seen: 0.2 }, { ...card, fontSize: 40 }), { zoom: NEAR.least })
  near(at({ seen: 0.2, left: 1 }), { zoom: 1 })
  near(at({ seen: 0.2, left: 4 }), { zoom: NEAR.most })
  near(at({ seen: 3 }), { zoom: 3 })
  near(at({ seen: 0.5 }, { ...card, fontSize: 4 }), { zoom: NEAR.most })
  // in the middle of what a conversation at the side or a phone's keyboard leaves, whatever small thing is in a corner
  const foot = [{ x: 16, y: 740, width: 240, height: 40 }, { x: 1000, y: 740, width: 180, height: 40 }], map = { x: 560, y: 10, width: 200, height: 150 }
  near(at({ covered: foot }), { x: 600, y: 400 })
  near(at({ free: { w: 780, h: 800 }, covered: [...foot, map] }), { x: 390, y: 400, zoom: 1 })
  near(at({ size: { w: 390, h: 780 }, free: { w: 390, h: 380 } }), { x: 195, y: 190 })
  // aside only as far as a card over the middle asks: 12 off it, and the margin
  near(at({ covered: [{ x: 640, y: 0, width: 560, height: 800 }] }), { x: 640 - 12 - 24 - 100, y: 400 })
  // a note larger than the room is all in it
  const long = at({ seen: 2, margin: { x: 32, y: 88 } }, { ...card, width: 6000, height: 90 }), big = at({ margin: { x: 32, y: 88 } }, { ...card, width: 900, height: 3000 })
  near(long, { x: 600, y: 400, wide: 1136 })
  near(big, { x: 600, y: 400, tall: 624 })
  // and under no map: smaller, beside it or below it
  const tall = at({ free: { w: 780, h: 800 }, covered: [map], margin: { x: 32, y: 88 } }, { ...card, width: 700, height: 700 })
  assert.ok(tall.x + tall.wide / 2 <= 560 - 12 || tall.y - tall.tall / 2 >= 160 + 12, JSON.stringify(tall))
  // turned, it turns about its own middle and takes the room it is seen to take
  const turned = { ...card, width: 2000, height: 100, rotate: { rotationAngle: 90 } }
  assert.deepEqual(Object.values(noteBox(turned)).map(Math.round), [3950, -1850, 100, 2000])
  near(at({ margin: { x: 32, y: 88 } }, turned), { x: 600, y: 400, tall: 624 })
  // a live note keeps x and y, a stored one xPos and yPos
  near(onScreen(noteView({ note: { x: 40, y: 60, width: 10, height: 10 }, seen: 1, size }), note('n', 40, 60, 10, 10), size), { x: 600, y: 400 })
})

test('a note opened from 3D: 2D has its place and its words open before the glide, once, and only for who may write in it', async () => {
  for (const [how, mayWrite, want] of [[{}, true, ['a']], [{ editable: false }, true, []], [{}, false, []]]) {
    const page = await stay(PLATE, how), { session, v2, view } = page, wrote = [], glides = []
    try {
      document.querySelector('.sbv').dataset.state = 'still'
      await page.settle(20)
      v2.element.clientHeight = 1000
      v2.element.getBoundingClientRect = () => ({ left: 0, top: 0, right: 1600, bottom: 1000, width: 1600, height: 1000 })
      Object.assign(window, { innerWidth: 1600, innerHeight: 1000 })
      v2.getNode('disc').canEditTextInline = () => mayWrite
      let arrive
      session.view.shot = (to, { ms }) => { glides.push([to.frame, ms]); return new Promise((done) => { arrive = done }) }
      const places = [], { viewbox } = v2.canvas
      v2.canvas.viewbox = (...to) => { if (to.length) places.push(to); return viewbox(...to) }
      const before = JSON.stringify(page.at.stored), gone = session.leave({ note: 'disc', write: (id) => { assert.equal(places.length, 1, 'the place first'); wrote.push(id) } })
      // in the same turn as the press, with nothing waited for
      assert.deepEqual(wrote, want.map(() => 'disc'))
      near(onScreen(v2.box, PLATE.nodes[1].options, { w: 1600 }), { x: 800, y: 500, zoom: 4 })
      assert.deepEqual(glides, [[v2.box, 600]])
      // a finger's own mouse press, and one more tap or the 2D button on the way
      const press = new window.MouseEvent('mousedown', { bubbles: true, cancelable: true })
      document.querySelector('.sbv').dispatchEvent(press)
      assert.equal(press.defaultPrevented, true)
      const again = session.leave()
      arrive()
      await Promise.all([gone, again])
      assert.deepEqual([glides.length, places.length, wrote.length, document.querySelector('.sbv'), v2.gestures, JSON.stringify(page.at.stored)], [1, 1, want.length, null, [], before])
      assert.ok(view)
    } finally { page.end() }
  }
})

test('Layers is offered for a few layers that can be read, never for a tower of cards', () => {
  const known = (counts, air) => {
    const layers = counts.map((count, i) => ({ id: i ? `f${i}` : '#ground', solidIds: Array.from({ length: count }, (_, k) => `${i}-${k}`), apart: [0, 0, i * air] }))
    return { layers, parts: new Map(layers.flatMap(({ solidIds }) => solidIds.map((id) => [id, { base: 0, thickness: 50 }]))), bounds: { min: [0, 0, 0], max: [1000, 600, 50] } }
  }
  assert.equal(layersApart(known([10, 4, 5], 400)), 1)
  assert.equal(layersApart(known([1, 5, 5], 575)), 1000 / 1200) // no higher than the slate is wide
  assert.equal(layersApart(known([1, 5, 5], 800)), 0)
  assert.equal(layersApart(known([1, 2, 2], 400)), 0) // cards with an icon each
  assert.equal(layersApart(known([1, 3, 3, 3, 3, 3], 100)), 0)
  assert.equal(layersApart(known([12], 0)), 0)
  assert.equal(layersApart(null), 0)
})

/** A page with a session on it, and a view that only builds what it is told to draw. → { session, view, v2, settle } */
async function stay(slate, { chosen = [], editable = true, hear = {}, run = async () => {}, drawMs } = {}) {
  const { solidEngine } = await import('slateboxjs/solid')
  const dom = new JSDOM('<html><body><div id="host"></div></body></html>', { pretendToBeVisual: true }), was = {}
  for (const name of ['window', 'document', 'MutationObserver', 'requestAnimationFrame', 'cancelAnimationFrame']) { was[name] = globalThis[name]; globalThis[name] = name === 'window' ? dom.window : /Frame/.test(name) ? dom.window[name].bind(dom.window) : dom.window[name] }
  const at = { stored: structuredClone(slate) }, v2 = canvas(at.stored), host = document.getElementById('host')
  Object.defineProperty(v2.nodes, 'allNodes', { get: () => at.stored.nodes, configurable: true })
  v2.getNode = (id) => at.stored.nodes.find((node) => node.options.id === id)
  v2.exportJSON = (nodes) => structuredClone({ options: at.stored.options, nodes: nodes ?? at.stored.nodes })
  const view = { fits: 0, ghosts: [], options: null, drawn: null, selected: null }
  const real = solidEngine(), engine = { builds: 0, build(request) { engine.builds++; return real.build(JSON.parse(JSON.stringify(request))) } }
  const mount = (to, options) => {
    view.options = options
    const root = document.createElement('div'); root.className = 'sbv'; to.append(root)
    const draw = async (ids) => { const slate = options.slate; await options.engine.build({ slate, ...(ids && { changed: ids }) }); view.drawn = JSON.stringify(slate.nodes) }
    draw()
    return { refresh: draw, fit: () => { view.fits++; view.fitted = view.selected }, setGhosts: (list) => { view.ghosts = list }, setPeers: () => {}, select: (ids) => { view.selected = ids }, frame2d: () => ({ x: 0, y: 0, width: 400, height: 250 }), shot: async () => { throw new Error('the graphics are gone') }, destroy: () => root.remove() }
  }
  const session = openSession({ host, slate: { v2 }, mount, engine, run, editable, phone: false, chosen, hear, drawMs })
  const settle = (ms = 80) => new Promise((done) => setTimeout(done, ms))
  await settle()
  return { session, view, v2, at, settle, engine, end: () => { session.destroy(); Object.assign(globalThis, was) } }
}
const waits = (changes, more = {}) => ({ actionId: 'k', agentId: 'codex', label: 'Codex', items: [{ id: 'i', kind: 'update', state: 'pending', nodeId: 'plate', changes }], ...more })
const PLATE = stored(note('plate', 0, 0, 400, 200, { solidThickness: 60 }), note('disc', 50, 50, 60, 60, { shape: 'ellipse', vectorPath: 'ellipse' }))
PLATE.options.space3d = { v: 1, mmPerUnit: 0.1, unit: 'mm' }

test('Community garden shows all three pages in 3D. The saved slate and the file check keep the original artwork', async () => {
  const { solidEngine } = await import('slateboxjs/solid')
  const { DESIGN_STARTERS } = await import('../web/app/imports/api/common/library-designs/index.mjs')
  const { librarySlateContent } = await import('../web/app/server/library/slate-pack.mjs')
  const slate = librarySlateContent(DESIGN_STARTERS.find(starter => starter.slug === 'design-dig-in'), applyPlanToJSON).slate
  const original = structuredClone(slate), engine = solidEngine()
  const pages = slate.nodes.filter(n => n.options.sbRole === 'background').map(n => n.options.id)
  const art = slate.nodes.filter(n => n.options.sbRole === 'art').map(n => n.options.id)
  assert.deepEqual([pages.length, art.length], [3, 9])
  let notices = 0
  const { session, view, engine: worker, end } = await stay(slate, { hear: { onArtworkPreview: () => { notices++ } } })
  try {
    const checkShown = () => {
      const known = session.known()
      const ids = new Set([...known.parts.values()].flatMap(part => part.noteIds).concat(known.flats.map(flat => flat.noteId)))
      assert.deepEqual(ids, new Set(original.nodes.map(node => node.options.id)))
      for (const id of pages) assert.ok(known.parts.has(id), id)
      for (const id of art) assert.ok(known.flats.some(flat => flat.noteId === id && flat.reason === 'set'), id)
      assert.ok(known.issues.some(issue => issue.code === 'too_complex' && issue.level === 'stop'))
      assert.equal(notices, 1)
    }
    checkShown()
    assert.equal(worker.builds, 2)
    // The opening redraw is a new copy of the very same input. Only draw the preview this time.
    const copy = structuredClone(view.options.slate)
    const repeated = await view.options.engine.build({ slate: copy })
    assert.equal(worker.builds, 3)
    assert.deepEqual(repeated.removed, [])
    assert.ok(repeated.parts.every(part => part.mesh))
    checkShown()
    // The same IDs with simpler artwork should stand up again, with no stale warning.
    const simpler = structuredClone(copy)
    for (const node of simpler.nodes) if (art.includes(node.options.id)) delete node.options.svgContent
    const changed = await view.options.engine.build({ slate: simpler })
    assert.equal(worker.builds, 4)
    assert.ok(changed.parts.length > 0)
    assert.ok(!changed.issues.some(issue => issue.code === 'too_complex'))
    assert.ok(!changed.flats.some(flat => flat.reason === 'set'))
    // An incremental redraw still gets the whole preview. The message is shown just once.
    const again = await view.options.engine.build({ slate: view.options.slate, changed: [art[0]], coarse: true })
    assert.equal(worker.builds, 6)
    assert.ok(again.parts.every(part => part.mesh))
    const redrawn = new Set(again.parts.map(part => part.id))
    assert.deepEqual(new Set(again.removed), new Set(changed.parts.map(part => part.id).filter(id => !redrawn.has(id))))
    checkShown()
    // A stale removal must not replay on the next refresh, even if the caller supplies changed IDs.
    const refreshed = await view.options.engine.build({ slate: structuredClone(copy), changed: [art[1]], coarse: true })
    assert.equal(worker.builds, 7)
    assert.deepEqual(refreshed.removed, [])
    assert.ok(refreshed.rev > again.rev)
    checkShown()
    assert.deepEqual(session.slate().nodes, original.nodes)
    assert.deepEqual(slate, original)
    const checked = await engine.check({ slate: session.slate(), for: 'any' })
    assert.equal(checked.ok, false)
    assert.ok(checked.issues.some(issue => issue.code === 'too_complex'))
    await assert.rejects(engine.write({ slate: session.slate(), format: 'glb' }), error =>
      error.name === 'SolidRefusal' && error.issues.some(issue => issue.code === 'too_complex'))
  } finally { end(); engine.destroy() }
})

test('only a whole-view complexity refusal on a design may flatten artwork. A partial drawing, a cut or a real part must stay exact', () => {
  const sheet = note('page', 0, 0, 200, 280, { sbRole: 'background' })
  const art = note('art', 20, 20, 90, 100, { sbRole: 'art', svgContent: '<svg><circle cx="30" cy="30" r="20"/></svg>' })
  const design = stored(sheet, art)
  const refused = { parts: [], flats: [], cuts: [], lines: [], removed: ['old', 'page'], issues: [{ code: 'too_complex', level: 'stop' }] }
  const next = artworkPreview(design, refused)
  assert.equal(next.nodes[0], design.nodes[0])
  assert.equal(next.nodes[1].options.solidKind, 'flat')
  assert.equal(art.solidKind, undefined)
  assert.equal(artworkPreview(stored(art), refused), null)
  for (const key of ['parts', 'flats', 'lines', 'cuts']) assert.equal(artworkPreview(design, { ...refused, [key]: [{}] }), null)
  for (const issues of [[], [{ code: 'nothing_solid', level: 'stop' }], [{ code: 'too_complex', level: 'warn' }]]) {
    assert.equal(artworkPreview(design, { ...refused, issues }), null)
  }
  for (const solid of [{ solidKind: 'cut' }, { solidKind: 'add' }, { solidForm: 'box' }, { solidDepth: 1 }, { solidBase: 0 }, { solidThickness: 30 }]) {
    assert.equal(artworkPreview(stored(sheet, art, note('made', 0, 0, 50, 50, solid)), refused), null)
  }
  assert.equal(artworkPreview({ ...design, boards: { board: {} } }, refused), null)
  assert.equal(artworkPreview({ ...design, creative: { model: {} } }, refused), null)
  assert.equal(artworkPreview({ ...design, options: PLATE.options }, refused), null)
  const built = combinePreview(refused, { parts: [{ id: 'page' }], removed: ['another'], issues: [], rev: 3 })
  assert.deepEqual(built.removed, ['old', 'another'])
  assert.deepEqual(built.issues, refused.issues)
  assert.equal(built.rev, 3)
})

test('a suggestion is what 3D shows, marked and not to be changed, while the cards go on being about the slate; Keep holds it until the canvas has it, all in view', async () => {
  const offers = [], known = []
  const { session, view, at, settle, end } = await stay(PLATE, { hear: { onSuggestion: (offer) => offers.push(offer), onKnown: (now) => known.push(sizeOf(now).z) } })
  try {
    const before = view.drawn
    session.setSuggestions([waits({ solid: { thickness: 120 } })])
    await settle()
    const thick = (json) => JSON.parse(json).find((node) => node.options.id === 'plate').options.solidThickness
    assert.deepEqual([thick(before), thick(view.drawn), view.options.readOnly], [60, 120, true])
    assert.deepEqual([offers.at(-1).label, offers.at(-1).shown, offers.at(-1).more, offers.at(-1).size.z > 120], ['Codex suggests a change to one note', true, 0, true])
    assert.deepEqual([view.ghosts.length, view.ghosts[0].noteIds], [1, ['plate']])
    assert.equal(known.at(-1), known[0], 'the size of the slate is still the slate’s')
    assert.equal(view.fits, 1, 'it grew, so all of it is brought into view')
    // back and forth
    session.showSuggestion(false); await settle()
    assert.deepEqual([view.drawn, view.options.readOnly, view.ghosts, offers.at(-1).shown], [before, false, [], false])
    // what is not on screen cannot be kept
    let asked = 0
    await session.answer('keep', async () => { asked++ })
    assert.equal(asked, 0)
    session.showSuggestion(true); await settle()
    const shown = view.drawn, fits = view.fits
    const done = session.answer('keep', async (id) => { assert.equal(id, 'k'); await settle(40); return { kept: ['i'] } })
    session.setSuggestions([{ ...waits({}), items: [{ id: 'i', kind: 'update', state: 'kept', nodeId: 'plate', changes: {} }] }])
    await done
    assert.deepEqual([view.drawn, offers.at(-1)], [shown, null], 'it stays as it was shown')
    at.stored.nodes[0] = structuredClone(at.stored.nodes[0]); at.stored.nodes[0].options.solidThickness = 120
    // the canvas chooses a note as it adds it, which the page hands on: the view would fit that note alone
    session.select(['disc'])
    session.changed(null); await settle()
    assert.deepEqual([thick(view.drawn), view.options.readOnly, view.ghosts, view.fits > fits], [120, false, [], true])
    assert.deepEqual(view.fitted, [], 'all of the slate, not one note of it')
    session.select(['disc'])
    assert.deepEqual(view.selected, ['disc'], 'and a note can be chosen again')
    assert.ok(known.at(-1) > known[0])
  } finally { end() }
})

test('a note that only the slate as it is has, or only the suggestion, is in view with the rest, though the size stays the same', async () => {
  const corners = stored(note('arm', 0, 0, 60, 200), note('foot', 0, 140, 400, 60), note('spare', 300, 0, 100, 60))
  const { session, view, settle, end } = await stay(corners)
  try {
    const removes = { ...waits({}), items: [{ id: 'i', kind: 'remove', state: 'pending', nodeId: 'spare', node: structuredClone(corners.nodes[2]) }] }
    session.setSuggestions([removes]); await settle()
    assert.equal(JSON.parse(view.drawn).length, 2)
    const fits = view.fits
    session.showSuggestion(false); await settle()
    assert.deepEqual([JSON.parse(view.drawn).length, view.fits], [3, fits + 1], 'the note that would go is in view again')
    session.showSuggestion(true); await settle()
    assert.deepEqual([JSON.parse(view.drawn).length, view.fits], [2, fits + 1], 'nothing new to see: the view stays')
  } finally { end() }
  const without = await stay({ ...corners, nodes: corners.nodes.slice(0, 2) })
  try {
    without.session.setSuggestions([{ ...waits({}), items: [{ id: 'i', kind: 'add', state: 'pending', nodeId: 'spare', node: structuredClone(corners.nodes[2]) }] }]); await without.settle()
    assert.deepEqual([JSON.parse(without.view.drawn).length, without.view.fits], [3, 1])
    without.session.changed(null); await without.settle()
    assert.equal(without.view.fits, 1, 'and a change someone else makes does not move it again')
  } finally { without.end() }
})

test('3D that is open draws what a board shows or hides the moment it does, and no longer once it is closed', async () => {
  const { session, view, v2, settle, end } = await stay(PLATE), drawn = () => JSON.parse(view.drawn).map(({ options }) => options.id)
  try {
    let waiting = ['disc']
    v2.nodes.one = v2.getNode // (as the engine has it)
    assert.deepEqual([drawn(), session.hides('disc')], [['plate', 'disc'], false])
    const stop = hideInFiles(v2, 'main', () => waiting); hiddenSettled(v2); await settle()
    assert.deepEqual([drawn(), session.hides('disc')], [['plate'], true])
    waiting = []; hiddenSettled(v2); await settle()
    assert.deepEqual([drawn(), session.hides('disc')], [['plate', 'disc'], false])
    stop()
  } finally { end() }
  const last = view.drawn, stop = hideInFiles(v2, 'main', () => ['disc'])
  hiddenSettled(v2); await settle()
  assert.equal(view.drawn, last)
  stop()
})

test('a suggestion waits to be asked for while someone has a note in hand, and for who only looks; choosing a note shows the slate as it is', async () => {
  for (const how of [{ chosen: ['disc'] }, { editable: false }]) {
    const offers = [], { session, view, settle, end } = await stay(PLATE, { ...how, hear: { onSuggestion: (offer) => offers.push(offer) } })
    try {
      const before = view.drawn
      session.setSuggestions([waits({ solid: { kind: 'cut' } })]); await settle()
      assert.deepEqual([view.drawn, offers.at(-1).shown], [before, false])
      session.showSuggestion(true); await settle()
      assert.notEqual(view.drawn, before)
      assert.deepEqual(view.selected, [])
      if (how.editable === false) continue
      view.options.onSelect(['disc']); await settle()
      assert.deepEqual([view.drawn, offers.at(-1).shown], [before, false])
    } finally { end() }
  }
})

test('Keep is about the picture on screen: none while the agent’s newer version is drawn, then that one; what cannot be drawn may be kept and is said not to be shown', async () => {
  const offers = [], { session, view, engine, settle, end } = await stay(PLATE, { drawMs: 250, hear: { onSuggestion: (offer) => offers.push(offer) } })
  const thick = () => JSON.parse(view.drawn).find((node) => node.options.id === 'plate').options.solidThickness
  const version = (thickness, mark) => [waits({ solid: { thickness } }, { prints: [`i.${mark}`] })], sent = []
  const keep = () => session.answer('keep', async (_id, list) => { sent.push(list[0].prints[0]); throw Object.assign(new Error('x'), { reason: 'Changed' }) }).then(() => 'nothing', ({ reason }) => reason)
  const build = engine.build, refresh = session.view.refresh
  session.view.refresh = (ids) => refresh(ids).catch(() => {})
  try {
    session.setSuggestions(version(120, 'm1'))
    assert.deepEqual([offers.at(-1).shown, offers.at(-1).keep, await keep(), sent], [true, 'drawing', 'nothing', []], 'nothing is kept before its first picture')
    await settle()
    assert.deepEqual([thick(), offers.at(-1).keep, await keep(), sent.splice(0)], [120, 'ready', 'Changed', ['i.m1']])
    // the agent changes it, and the drawing takes a while: the old picture is still there, and no Keep
    let go
    engine.build = async (request) => { await new Promise((done) => { go = done }); return build(request) }
    await settle()
    session.setSuggestions(version(5, 'm2')); await settle(20)
    assert.deepEqual([thick(), offers.at(-1).keep, await keep(), sent], [120, 'drawing', 'nothing', []])
    engine.build = build; go(); await settle()
    assert.deepEqual([thick(), offers.at(-1).keep, await keep(), sent.splice(0)], [5, 'ready', 'Changed', ['i.m2']])
    // a list that says the same of it (another answer came) is no newer version: Keep stays
    session.setSuggestions([...version(5, 'm2'), waits({ solid: { thickness: 9 } }, { actionId: 'later', prints: ['i.other'] })])
    assert.equal(offers.at(-1).keep, 'ready')
    // (and names what was drawn, not that other answer nobody has seen here yet)
    await session.answer('keep', async (_id, list) => { sent.push(list.length); throw new Error('x') }).catch(() => {})
    assert.deepEqual(sent.splice(0), [1])
    await settle()
    // it takes too long: Keep is back, for the version nobody can see, and says so
    engine.build = async (request) => { await new Promise((done) => { go = done }); return build(request) }
    session.setSuggestions(version(30, 'm3')); await settle(20)
    assert.equal(offers.at(-1).keep, 'drawing')
    await settle(300)
    assert.deepEqual([thick(), offers.at(-1).keep], [5, 'unshown'])
    // and is drawn after all
    engine.build = build; go(); await settle()
    assert.deepEqual([thick(), offers.at(-1).keep, await keep(), sent.splice(0)], [30, 'ready', 'Changed', ['i.m3']])
    await settle()
    // it cannot be drawn: the same, at once
    engine.build = async () => { throw new Error('the engine is gone') }
    session.setSuggestions(version(40, 'm4')); await settle(20)
    assert.deepEqual([thick(), offers.at(-1).keep, await keep(), sent.splice(0)], [30, 'unshown', 'Changed', ['i.m4']])
    engine.build = async () => ({ parts: [], flats: [], cuts: [], lines: [], removed: [], issues: [{ code: 'too_complex', level: 'stop' }] })
    session.setSuggestions(version(50, 'm5')); await settle(20)
    assert.equal(offers.at(-1).keep, 'unshown', 'a drawing the engine refuses is no picture')
  } finally { engine.build = build; end() }
})

test('Keep in 3D goes by the picture last drawn, also one a newer slate has overtaken; each suggestion has its own time to be drawn', async () => {
  const offers = [], { session, view, engine, settle, end } = await stay(PLATE, { drawMs: 700, hear: { onSuggestion: (offer) => offers.push(offer) } })
  const thick = () => JSON.parse(view.drawn).find((node) => node.options.id === 'plate').options.solidThickness, keep = () => offers.at(-1)?.keep
  const version = (thickness, mark, id = 'k') => waits({ solid: { thickness } }, { actionId: id, prints: [`${id}.${mark}`] })
  const build = engine.build, slow = (ms) => { engine.build = async (request) => { await settle(ms); return build(request) } }
  try {
    session.setSuggestions([version(120, 'm1')]); await settle()
    // a teammate's page saves without a pause, each drawing is overtaken by the next slate: the new version is on screen all the same
    slow(150); session.setSuggestions([version(5, 'm2')])
    const from = performance.now(), said = new Set()
    while (performance.now() - from < 1000) { session.changed(null); await settle(50); said.add(keep()) }
    assert.deepEqual([thick(), keep(), said.has('unshown')], [5, 'ready', false])
    await settle(500)
    // changed and changed back before the first is drawn: no Keep over the picture of the other
    session.setSuggestions([version(30, 'm3')]); await settle(60); session.setSuggestions([version(5, 'm2')])
    const wrong = []
    for (let i = 0; i < 30; i++) { await settle(20); if (thick() === 30 && keep() === 'ready') wrong.push(i) }
    assert.ok(wrong.length < 2, `Keep over the other version's picture: ${wrong}`)
    assert.deepEqual([thick(), keep()], [5, 'ready'])
    // the slate as it is, then the suggestion again: no Keep before it stands there again
    session.showSuggestion(false); await settle(400)
    session.showSuggestion(true); await settle(20)
    assert.deepEqual([thick(), keep()], [60, 'drawing'])
    await settle(500); assert.equal(keep(), 'ready')
    // one that waited nearly its whole time is discarded: the next has all of its own
    slow(3000); session.setSuggestions([version(40, 'm1', 'a'), version(50, 'm1', 'b')]); await settle(500)
    await session.answer('discard', async () => ({})); await settle(400)
    assert.equal(keep(), 'drawing')
    await settle(400); assert.equal(keep(), 'unshown')
  } finally { engine.build = build; end() }
})

test('a Keep that fails, or keeps nothing, says so and leaves the suggestion to be answered; Discard goes back to the slate', async () => {
  const offers = [], { session, view, settle, end } = await stay(PLATE, { hear: { onSuggestion: (offer) => offers.push(offer) } })
  try {
    const before = view.drawn
    session.setSuggestions([waits({ solid: { kind: 'cut' } })]); await settle()
    await assert.rejects(session.answer('keep', async () => { throw Object.assign(new Error('x'), { reason: 'Not now' }) }), { reason: 'Not now' })
    assert.equal(offers.at(-1).shown, true)
    await assert.rejects(session.answer('keep', async () => ({ kept: [], refused: [{}] })), /could not be kept/)
    await session.answer('discard', async () => ({ discarded: ['i'] })); await settle()
    assert.deepEqual([view.drawn, offers.at(-1), view.options.readOnly], [before, null, false])
  } finally { end() }
})

test('a camera that will not move does not keep anyone in 3D', async () => {
  const { session, v2, end } = await stay(PLATE)
  try {
    document.querySelector('.sbv').dataset.state = 'still' // drawn
    await new Promise((done) => setTimeout(done, 20))
    await session.leave()
    assert.deepEqual([document.querySelector('.sbv'), document.documentElement.dataset.sbSolid, v2.box.x], [null, undefined, 10])
  } finally { end() }
})

test('the page holds the switch’s import and nothing else of 3D, and only where 3D is on', () => {
  const read = (path) => readFileSync(new URL('../web/app/imports/ui/' + path, import.meta.url), 'utf8')
  const canvasPage = read('pages/Canvas.jsx')
  assert.match(canvasPage, /const SolidButton = lazy\(\(\) => solidWanted\(\)\.then\(\(\) => import\('\.\.\/components\/solid\/SolidButton'\)\)\)\nSolidButton\.what = '3D'/)
  assert.match(canvasPage, /\{solidsHere\(\) && boardLoaded && [^\n]*\(\n\s*<React\.Suspense fallback=\{null\}>\n\s*<SolidButton /)
  const button = read('components/solid/SolidButton.jsx')
  assert.doesNotMatch(button, /from '(slateboxjs|\.\/SolidStage|\.\/here)/)
  for (const [file, gate] of [['components/slate/SlateExport.jsx', /solids=\{solidsHere\(\) && /], ['components/stylebar/NoteBar.jsx', /const solid = solidsHere\(\) && /], ['components/presence/PeopleList.jsx', /person\.solid && solidsHere\(\)/]]) assert.match(read(file), gate, file)
})

test('the worker is fetched beside the stage, once, and again only when it did not come', async () => {
  const { engineBeside } = await import('../web/app/imports/ui/components/solid/beside.mjs')
  const { SOLID_FILES } = await import('../web/app/imports/api/common/solids/files.mjs')
  const asked = []
  const answer = (ok) => async (url) => { asked.push(url); return { ok, arrayBuffer: async () => new ArrayBuffer(1) } }
  assert.equal(await engineBeside(async () => { throw new TypeError('Failed to fetch') }), false)
  assert.equal(await engineBeside(answer(false)), false)
  assert.equal(await engineBeside(answer(true)), true)
  await engineBeside(answer(true))
  assert.deepEqual(asked, [SOLID_FILES.worker, SOLID_FILES.worker])
  // Not the mesh kernel: most slates never need it.
  assert.ok(!asked.includes(SOLID_FILES.manifold))
  // As the switch is pointed at, pressed, or opened by the address.
  const button = readFileSync(new URL('../web/app/imports/ui/components/solid/SolidButton.jsx', import.meta.url), 'utf8')
  assert.match(button, /const load = \(\) => \{ engineBeside\(\); return import\('\.\/SolidStage'\) \}/)
  // And as a presentation's first step in 3D is about to be shown, where there is a chip to draw it.
  const lift = readFileSync(new URL('../web/app/imports/ui/components/presentations/liftLoader.mjs', import.meta.url), 'utf8')
  assert.match(lift, /throw new Error\('no_webgl'\)\n[^\n]*\n  import\('\.\.\/solid\/beside\.mjs'\)\.then\(\(\{ engineBeside \}\) => engineBeside\(\)\)\.catch\(\(\) => \{\}\)\n/)
})

test('a long text on a note is read once from left to right, and an ordinary one gives its name as before', () => {
  const from = performance.now(); plain('<'.repeat(80000)); assert.ok(performance.now() - from < 500)
  assert.equal(plain('<b>Lid</b><br>12&nbsp;cm <i>wide</i>'), '<b>Lid</b><br>12&nbsp;cm <i>wide</i>', 'as it stands on the note')
})

test('the card names every shape it offers: those that stand on the slate and in files, and those that only show when presenting', async () => {
  const { FORM_LISTS, formWords, shapeGroups } = await import('../web/app/imports/api/common/solids/page.mjs')
  const [[here, stand], [later, talk]] = shapeGroups(null)
  assert.deepEqual([here, stand.map(([, said]) => said), later, talk.map(([, said]) => said)], ['In 3D and in files', ['Flat outline', 'Cylinder', 'Box'], 'Only when presenting', ['Rounded', 'Ball', 'Gem', 'Pillow', 'Paper', 'Panel', 'Relief']])
  assert.deepEqual(stand.concat(talk), offered('body'), 'the same words, none twice and none lost')
  assert.ok(shapeGroups('drum')[1][1].some(([word]) => word === 'drum'), 'the older word, where a note has it')
  const say = (body, surface = null, more = {}) => formWords({ form: { body, surface }, stands: null, keeps: null, ...more })
  assert.deepEqual([say(null), say('slab', 'matte'), say(undefined, undefined)], [[], [], []], 'nothing to excuse where it is seen as chosen, and nothing said of notes that differ')
  for (const word of Object.keys(FORM_LISTS.body)) {
    const stands = ['cylinder', 'box'].includes(word) ? word : null, [first] = say(word, null, { stands })
    assert.equal(Boolean(first?.now), !stands && word !== 'slab', word)
  }
  assert.deepEqual(say('ball', 'glass'), [{ text: 'Ball shows when you present. In 3D and in files it stays flat.', now: true }, { text: 'Print and cutting files leave the surface out. GLB and USDZ keep it.', now: false }])
  assert.equal(say('drum', null, { stands: 'cylinder' })[0].text, 'Drum shows when you present. In 3D and in files it stays a cylinder.')
})

test('what 3D and files make of each shape is what the card says of it', async () => {
  const { solidEngine } = await import('slateboxjs/solid'), engine = solidEngine({}), { shapeGroups } = await import('../web/app/imports/api/common/solids/page.mjs')
  const [[, stand], [, talk]] = shapeGroups('drum'), words = [...stand, ...talk].map(([word]) => word)
  const slate = stored(...words.flatMap((word, i) => [note(word, 200 * i, 0, 120, 100, { solidForm: `${word} glass` })])), { parts } = await engine.build({ slate })
  for (const word of words) {
    const part = parts.find(({ id }) => id === word)
    assert.equal(part.body?.kind ?? null, ['cylinder', 'box'].includes(word) ? word : null, word)
    assert.equal(part.surface, 'glass', 'and its surface is seen whatever its shape')
  }
  engine.destroy()
})
