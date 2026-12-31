// A design's look changed by an agent's plan (update_nodes, changes.page.look on the set note): while the studio is off it
// is refused and nothing is said of it; on, the words, colors and drawings of the design change in the one step, whoever
// keeps or undoes it. And a drawing placed by its x and y is on the page it lands on.
// Run: node --import ./scripts/one-engine.mjs --test scripts/design-look-plan.test.mjs
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { readArt } from 'slateboxjs/art'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { withWholeLook } from '../web/app/imports/api/common/design-art/look.mjs'
import { placeArt } from '../web/app/imports/api/common/design-art/plan.mjs'
import { keptSlate } from '../web/app/imports/api/common/suggestion-keep.mjs'
import { createSuggestionStore, pageActions } from '../web/app/server/agents/suggestions.mjs'
import { memoryCollection, makeExecWorld } from './exec-test-world.mjs'
import { memoryMongo } from './memory-mongo.mjs'

const WARM = { accent: '#ffc229', ink: '#1c2458', accent2: '#cf2a1b', soft: '#2f9a57', paper: '#fff4da', headFont: 'Rubik' }
const COOL = { ...WARM, accent: '#7fd1ff', ink: '#2b1038' }
const svg = await readFile(new URL('./fixtures/design-art/scene-market.svg', import.meta.url), 'utf8')
const scene = readArt(svg, { describe: 'market', kind: 'scene', colors: ['accent', 'ink', 'accent2', 'soft', 'paper'].map((name) => ({ name, hex: WARM[name] })) }).art

const add = (id, x, y, width, height, style = {}, text = '') => ({ kind: 'add_nodes', count: 1, ids: [id], shape: 'rectangle', text, x, y, width, height, style })
const base = () => {
  const made = applyPlanToJSON({ options: { id: 's' }, nodes: [] }, { message: 'A design', operations: [
    add('set', -500, 0, 200, 100, { page: { set: {}, look: { name: 'Warm', tokens: WARM } } }, 'The look'),
    add('front', 0, 0, 800, 1000, { page: { unit: 'px', w: 800, h: 1000, name: 'Front', set: 'set' } }),
    add('back', 1000, 0, 800, 1000, { page: { unit: 'px', w: 800, h: 1000, name: 'Back', set: 'set' } }),
    add('head', 100, 60, 600, 120, { design: { page: 'front', part: 'Headline', wears: { text: 'accent' } } }, 'Bake sale'),
    add('slot', 100, 240, 600, 400, { design: { page: 'front', slot: 'picture' } }),
  ] }).slate.nodes
  return applyPlanToJSON({ options: { id: 's' }, nodes: made }, placeArt(made, scene, { noteId: 'slot' }).plan).slate.nodes
}
const look = (target = { ids: ['set'] }) => [{ kind: 'update_nodes', target, changes: { page: { look: { name: 'Cool', tokens: COOL } } } }]

// direct: an app without suggestions, where an agent's edit saves at once
function world(t, on, { direct = false } = {}) {
  const was = process.env.SLATEBOX_DESIGN
  process.env.SLATEBOX_DESIGN = on ? '1' : '0'
  t.after(() => { if (was === undefined) delete process.env.SLATEBOX_DESIGN; else process.env.SLATEBOX_DESIGN = was })
  const w = makeExecWorld()
  t.after(() => w.close())
  let n = 0
  const waiting = memoryCollection()
  if (!direct) w.deps.suggestions = createSuggestionStore({
    collection: waiting, controls: memoryCollection(), identify: w.presence.identify,
    applyPlan: async () => { throw new Error('keep and undo pass their own save') }, findName: async () => 'Ada', newId: () => `s${++n}`,
  })
  const runs = memoryMongo()
  w.deps.operationRuns = {
    findOneAsync: async (selector, { sort = {} } = {}) => (await runs.find(selector).toArray()).sort((a, b) => Object.entries(sort).reduce((order, [key, way]) => order || Math.sign((a[key] ?? -Infinity) - (b[key] ?? -Infinity)) * way || 0, 0))[0] ?? null,
    insertAsync: (row) => runs.insertOne({ _id: `run-${runs.docs().length}`, ...row }),
    updateAsync: (selector, update) => runs.updateOne(selector, update),
    all: () => runs.docs(),
  }
  w.deps.resolveSlateForUser = async (shareId, userId) => { const slate = w.slate(shareId); return slate ? { slate, canRead: slate.userId === userId, canEdit: slate.userId === userId } : null }
  const demo = w.slates.find((slate) => slate.shareId === 'demo')
  demo.nodes = base()
  const at = (id) => w.slate('demo').nodes.find((node) => node.options.id === id)?.options
  const seen = () => [at('set').look.name, at('head').foregroundColor, at('slot').artwork.tokens.accent, at('slot').artwork.tokens.ink]
  const edit = (who, operations) => w.registry.run(who, 'slates.applyOperations', { shareId: 'demo', expectedRevision: w.slate('demo').revision ?? 0, plan: { message: 'A cooler look', operations } })
  return { w, at, seen, edit, waiting, agent: () => w.principalFor(['slates:read', 'slates:write']), ada: { kind: 'person', userId: 'owner', tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write'] } }
}
const up = (id, changes) => ({ kind: 'update_nodes', target: { ids: [id] }, changes })
const BEFORE = ['Warm', '#ffc229', '#ffc229', '#1c2458']
const AFTER = ['Cool', '#7fd1ff', '#7fd1ff', '#2b1038']

test('off: an agent\'s plan with a look, a page or a part is refused in plain words, and changes nothing', async (t) => {
  const { edit, seen, agent } = world(t, false)
  const who = await agent()
  for (const operations of [look(), [add('p', 0, 0, 100, 100, { page: { unit: 'px', w: 100, h: 100 } })], [{ kind: 'update_nodes', target: { ids: ['head'] }, changes: { design: null } }]])
    await assert.rejects(edit(who, operations), (error) => error.status === 501 && error.code === 'not_available' && /design studio is not turned on/.test(error.message))
  assert.deepEqual(seen(), BEFORE)
})

test('on: the look, the words that wear it and the drawings change as one suggestion; Keep saves them all, Undo puts them all back', async (t) => {
  const { w, edit, seen, agent, ada } = world(t, true)
  assert.deepEqual(seen(), BEFORE)
  const out = await edit(await agent(), look())
  assert.equal(out.status, 202, JSON.stringify(out.body))
  assert.deepEqual(seen(), BEFORE, 'nothing is saved until someone keeps it')
  const { actionId, items } = out.body.suggestion
  assert.deepEqual(items.map((item) => item.nodeId).sort(), ['head', 'set', 'slot'])
  assert.deepEqual(items.find((item) => item.nodeId === 'set').changes, { page: { look: { name: 'Cool', tokens: COOL } } })
  const kept = await w.registry.run(ada, 'suggestions.decide', { shareId: 'demo', decision: 'keep', actionId })
  assert.deepEqual([kept.body.refused, seen()], [[], AFTER])
  await w.registry.run(ada, 'suggestions.decide', { shareId: 'demo', decision: 'undo', actionId })
  assert.deepEqual(seen(), BEFORE)
  // Keep on the look's own note alone is a Keep of all it changes: nothing is left waiting with nothing in it, and Discard likewise
  for (const [decision, after] of [['discard', BEFORE], ['keep', AFTER]]) {
    const next = (await edit(await agent(), look())).body.suggestion
    const runs = w.deps.operationRuns.all().length
    await w.registry.run(ada, 'suggestions.decide', { shareId: 'demo', decision, actionId: next.actionId, itemIds: [next.items.find((item) => item.nodeId === 'set').id] })
    assert.deepEqual(seen(), after)
    const { actions } = (await w.registry.run(ada, 'suggestions.list', { shareId: 'demo' })).body
    assert.deepEqual(actions.find((action) => action.actionId === next.actionId).items.map((item) => item.state), Array(3).fill(decision === 'keep' ? 'kept' : 'discarded'))
    assert.equal(w.deps.operationRuns.all().length - runs, decision === 'keep' ? 1 : 0, 'one save')
  }
  // while the drawing's own Keep is the drawing's alone
  const one = (await edit(await agent(), [{ kind: 'update_nodes', target: { ids: ['set'] }, changes: { page: { look: { name: 'Warm', tokens: WARM } } } }])).body.suggestion
  await w.registry.run(ada, 'suggestions.decide', { shareId: 'demo', decision: 'keep', actionId: one.actionId, itemIds: [one.items.find((item) => item.nodeId === 'slot').id] })
  assert.deepEqual(seen(), ['Cool', '#7fd1ff', '#ffc229', '#1c2458'])
})

test('on: a page and what is on it move as one choice, whichever of them is kept or discarded, and back as one', async (t) => {
  const { w, at, edit, agent, ada } = world(t, true)
  const where = () => ['front', 'head', 'slot', 'back'].map((id) => at(id).xPos)
  const was = [0, 100, 100, 1000], move = [{ kind: 'update_nodes', target: { ids: ['front'] }, changes: { x: 2000 } }]
  assert.deepEqual(where(), was)
  const decide = async (input) => (await w.registry.run(ada, 'suggestions.decide', { shareId: 'demo', ...input })).body
  for (const first of ['front', 'head', 'slot']) for (const decision of ['discard', 'keep']) {
    const { actionId, items } = (await edit(await agent(), move)).body.suggestion
    assert.deepEqual(items.map((item) => item.nodeId).sort(), ['front', 'head', 'slot'])
    await decide({ decision, actionId, itemIds: [items.find((item) => item.nodeId === first).id] })
    const { actions } = (await w.registry.run(ada, 'suggestions.list', { shareId: 'demo' })).body
    assert.ok(actions.find((action) => action.actionId === actionId).items.every((item) => item.state === (decision === 'keep' ? 'kept' : 'discarded')), `${decision} on ${first}: nothing of it waits`)
    assert.deepEqual(where(), decision === 'keep' ? [2000, 2100, 2100, 1000] : was, `${decision} on ${first}`)
    if (decision === 'keep') { await decide({ decision: 'undo', actionId }); assert.deepEqual(where(), was, 'and back') }
  }
  // a note suggested somewhere else on the page is a choice of its own, and new words wait for theirs
  const { actionId, items } = (await edit(await agent(), [...move, { kind: 'update_nodes', target: { ids: ['head'] }, changes: { x: 2300 } }, { kind: 'update_nodes', target: { ids: ['slot'] }, changes: { text: 'A photo of the hall' } }])).body.suggestion
  const of = (id) => items.find((item) => item.nodeId === id).id
  await decide({ decision: 'keep', actionId, itemIds: [of('front')] })
  assert.deepEqual([where(), at('slot').text], [[2000, 2100, 2100, 1000], ''])
  await decide({ decision: 'keep', actionId, itemIds: [of('slot')] })
  await decide({ decision: 'keep', actionId, itemIds: [of('head')] })
  assert.deepEqual([where(), at('slot').text], [[2000, 2300, 2100, 1000], 'A photo of the hall'])
})

// what a Keep of the page took along is the agent's work too; what a person moves since is theirs
test('on: a note of a page the agent moved lands where the same answer puts it once the page is kept; moved by hand since, it stays', async (t) => {
  for (const order of [['front', 'head'], [null]]) for (const by of [null, 'head', 'front']) {
    const { w, at, edit, agent, ada, waiting } = world(t, true)
    const answer = (await edit(await agent(), [{ kind: 'update_nodes', target: { ids: ['front'] }, changes: { x: 2000 } }, { kind: 'update_nodes', target: { ids: ['head'] }, changes: { x: 2300 } }])).body.suggestion
    const press = async (id) => (await w.registry.run(ada, 'suggestions.decide', { shareId: 'demo', decision: 'keep', actionId: answer.actionId, ...(id && { itemIds: [answer.items.find((item) => item.nodeId === id).id] }) })).body
    // as an open page is told of it: a note the page took along isn't somebody's own
    const shown = async () => { const all = await waiting.find({}).toArray(); return pageActions(all, { canEdit: true, slate: w.slate('demo'), all }).flatMap(({ items }) => items).find((item) => item.nodeId === 'head') }
    const first = await press(order[0])
    assert.deepEqual(first.refused, [])
    if (order[0] === 'front') assert.deepEqual([at('head').xPos, (await shown()).stands?.x], [2100, 2100], 'it went along')
    if (by) for (const { options } of w.slates.find(({ shareId }) => shareId === 'demo').nodes) if (options.id === by || (by === 'front' && options.pageId === 'front')) options.xPos += 50
    const before = at('head').xPos
    if (order[1] && by) assert.equal((await shown()).stands?.x, undefined, 'somebody moved it since')
    if (!order[1]) { assert.equal(before, by ? 2350 : 2300); continue }
    const { refused } = await press(order[1])
    if (!by) assert.deepEqual([at('head').xPos, at('front').xPos, refused], [2300, 2000, []])
    else assert.deepEqual([at('head').xPos, refused.length], [before, 1], `${by} by hand`)
  }
})

// Keep is pressed on the page and on a note of it in any order, or once for both: where the notes stand, and where an Undo puts them, is the same
const HEAD = { 'elsewhere on the page': { x: 2300, y: 500 }, 'along with it, with new words': { x: 2100, text: 'New words' }, 'further down only': { y: 700 } }
for (const [what, changes] of Object.entries(HEAD)) test(`on: a page and a note of it (${what}) end in the same places whichever is kept first, are shown there in 3D, and go back in one Undo`, async (t) => {
  const ends = []
  for (const order of [['front', 'head'], ['head', 'front'], ['head', 'front', 'slot'], [null]]) {
    const { w, at, edit, agent, ada, waiting } = world(t, true)
    const places = () => ['front', 'head', 'slot', 'back'].map((id) => [at(id).xPos, at(id).yPos]), was = places(), words = at('head').text
    const { actionId, items } = (await edit(await agent(), [up('front', { x: 2000, y: 50 }), up('head', changes)])).body.suggestion
    const decide = async (input) => (await w.registry.run(ada, 'suggestions.decide', { shareId: 'demo', actionId, ...input })).body
    for (const id of order) {
      const all = await waiting.find({}).toArray(), slate = structuredClone(w.slate('demo')), told = [true, false].map((canEdit) => JSON.parse(JSON.stringify(pageActions(all, { canEdit, slate, all }))))
      const mine = told[0].find((one) => one.actionId === actionId)
      const itemIds = id && [items.find((item) => item.nodeId === id).id]
      if (id && mine.items.find((item) => item.id === itemIds[0]).state !== 'pending') continue
      const shown = told.map((page) => keptSlate(slate, page, page.find((one) => one.actionId === actionId)))
      assert.deepEqual((await decide({ decision: 'keep', ...(id && { itemIds }) })).refused, [], `${order}: ${id}`)
      // (the page in 3D shows all that waits: compared once nothing does)
      if (!(await waiting.find({}).toArray()).some((one) => one.items.some((item) => item.state === 'pending'))) for (const { slate: seen } of shown) assert.deepEqual(['front', 'head', 'slot'].map((one) => { const { xPos, yPos } = seen.nodes.find(({ options }) => options.id === one).options; return [xPos, yPos] }), places().slice(0, 3), `${order}: 3D shows what Keep stores, to who may edit and who may not`)
    }
    ends.push(places())
    assert.deepEqual((await decide({ decision: 'undo' })).left, [])
    assert.deepEqual([places(), at('head').text], [was, words], `${order}: and back`)
  }
  for (const end of ends) assert.deepEqual(end, ends[0])
  assert.deepEqual(ends[0], [[2000, 50], [changes.x ?? 2100, changes.y ?? 110], [2100, 290], [1000, 0]])
})

test('on: a kept note taken elsewhere by hand goes along with its page as anything on it does; a locked one too; and more notes than one save takes keep their places', async (t) => {
  const { w, at, edit, agent, ada } = world(t, true)
  const demo = w.slates.find((slate) => slate.shareId === 'demo'), many = Array.from({ length: 60 }, (_, n) => `n${n}`)
  for (const id of many) demo.nodes.push({ options: { ...structuredClone(at('head')), id, name: id, text: id, xPos: 100 + Number(id.slice(1)) }, relationships: { associations: [] } })
  const { actionId, items } = (await edit(await agent(), [up('front', { x: 2000 }), up('head', { x: 2300 }), up('slot', { x: 2400 }), { kind: 'update_nodes', target: { ids: many }, changes: { y: 900 } }])).body.suggestion
  const keep = async (ids) => (await w.registry.run(ada, 'suggestions.decide', { shareId: 'demo', decision: 'keep', actionId, itemIds: items.filter((item) => ids.includes(item.nodeId)).map(({ id }) => id) })).body
  await keep(['head', 'slot', ...many])
  at('head').xPos += 7; at('slot').isLocked = true
  const { refused, revisions } = await keep(['front'])
  assert.deepEqual([refused, revisions?.length ?? 2, at('front').xPos, at('head').xPos, at('slot').xPos], [[], 2, 2000, 4307, 4400])
  assert.deepEqual(many.map((id) => [at(id).xPos, at(id).yPos]), many.map((_, n) => [2100 + n, 900]))
})

test('on: a page and what is on it are removed as one choice, whichever of them is kept or discarded, and an Undo brings all of it back', async (t) => {
  const { w, at, edit, agent, ada } = world(t, true)
  const demo = w.slates.find((slate) => slate.shareId === 'demo')
  const ids = () => w.slate('demo').nodes.map((node) => node.options.id)
  const decide = async (input) => (await w.registry.run(ada, 'suggestions.decide', { shareId: 'demo', ...input })).body
  const states = async (actionId) => (await w.registry.run(ada, 'suggestions.list', { shareId: 'demo' })).body.actions.find((action) => action.actionId === actionId).items.map((item) => item.state)
  const kept = (id) => { const { xPos, yPos, width, height, text, page, pageId, slot, partName, styleRefs, artwork, svgContent } = at(id); return { xPos, yPos, width, height, text, page, pageId, slot, partName, styleRefs, artwork, svgContent } }
  const all = ids(), was = all.map(kept)
  for (const asked of [['front'], ['head', 'front']]) for (const first of ['front', 'head', 'slot', null]) for (const decision of ['discard', 'keep']) {
    const { actionId, items } = (await edit(await agent(), [{ kind: 'delete_nodes', target: { ids: asked } }])).body.suggestion
    assert.deepEqual(items.map((item) => `${item.kind} ${item.nodeId}`).sort(), ['remove front', 'remove head', 'remove slot'])
    const revision = demo.revision ?? 0
    await decide({ decision, actionId, ...(first && { itemIds: [items.find((item) => item.nodeId === first).id] }) })
    assert.deepEqual(await states(actionId), Array(3).fill(decision === 'keep' ? 'kept' : 'discarded'), `${decision} on ${first}: nothing of it waits`)
    if (decision === 'discard') { assert.deepEqual(ids().sort(), [...all].sort()); continue }
    assert.deepEqual([ids(), demo.revision - revision], [['set', 'back'], 1], 'one save')
    assert.deepEqual((await decide({ decision: 'undo', actionId })).left, [])
    assert.deepEqual([ids().sort(), all.map(kept)], [[...all].sort(), was], `${first}: all of it is back`)
    assert.deepEqual(ids().filter((id) => id !== 'set' && id !== 'back'), all.filter((id) => id !== 'set' && id !== 'back'), 'drawn in the same order')
    assert.deepEqual(await states(actionId), Array(3).fill('undone'), 'and nothing of it waits again')
  }
  // one note of a page, with the page staying, is a choice of its own
  const one = (await edit(await agent(), [{ kind: 'delete_nodes', target: { ids: ['head'] } }])).body.suggestion
  await decide({ decision: 'keep', actionId: one.actionId })
  assert.deepEqual([...ids()].sort(), ['back', 'front', 'set', 'slot'])
  await decide({ decision: 'undo', actionId: one.actionId })
  // what a teammate put on the page while the removal waited goes with it, and comes back with it
  const { actionId } = (await edit(await agent(), [{ kind: 'delete_nodes', target: { ids: ['front'] } }])).body.suggestion
  const late = applyPlanToJSON({ options: { id: 's' }, nodes: demo.nodes }, { message: 'x', operations: [add('late', 100, 800, 200, 50, { design: { page: 'front' } }, 'See you there')] }).slate.nodes
  demo.nodes = late
  await decide({ decision: 'keep', actionId })
  assert.deepEqual(ids(), ['set', 'back'])
  await decide({ decision: 'undo', actionId })
  assert.deepEqual([[...ids()].sort(), at('late').text, at('late').pageId], [['back', 'front', 'head', 'late', 'set', 'slot'], 'See you there', 'front'])
})

test('on: a page that holds more than one save can carry comes back whole, and what a failed save left out can be undone again', async (t) => {
  const { w, edit, agent, ada } = world(t, true)
  const demo = w.slates.find((slate) => slate.shareId === 'demo')
  const state = () => demo.nodes.map(({ options: o }) => [o.id, o.text, o.pageId, o.xPos, o.yPos]).sort((a, b) => (a[0] < b[0] ? -1 : 1))
  for (const from of [0, 40]) demo.nodes = applyPlanToJSON({ options: { id: 's' }, nodes: demo.nodes }, { message: 'x', operations: Array.from({ length: 40 }, (_, i) => add(`n${from + i}`, 100, 10 * (from + i), 200, 20, { design: { page: 'front' } }, `Line ${from + i}`)) }).slate.nodes
  const was = state()
  const { actionId } = (await edit(await agent(), [{ kind: 'delete_nodes', target: { ids: ['front'] } }])).body.suggestion
  const decide = (decision) => w.registry.run(ada, 'suggestions.decide', { shareId: 'demo', decision, actionId })
  await decide('keep')
  assert.equal(demo.nodes.length, 2)
  const { applySlateOperationPlanToJSON: save } = w.deps
  let saves = 0
  w.deps.applySlateOperationPlanToJSON = (...args) => { if (args[1].operations.length > 1 && (saves += 1) === 2) throw new Error('the server stopped'); return save(...args) }
  await assert.rejects(decide('undo'))
  assert.ok(demo.nodes.length > 2 && demo.nodes.length < was.length, `part of it is back: ${demo.nodes.length}`)
  w.deps.applySlateOperationPlanToJSON = save
  assert.deepEqual((await decide('undo')).body.left, [])
  assert.deepEqual(state(), was)
})

test('two notes joined by a line, removed by an agent and kept, come back with their line', async (t) => {
  const { w, edit, agent, ada } = world(t, false)
  const demo = w.slates.find((slate) => slate.shareId === 'demo')
  const box = { width: 180, height: 100, xPos: 0, yPos: 0, vectorPath: 'rectangle' }
  demo.nodes = [{ options: { ...box, id: 'ask', text: 'Ask' }, relationships: { associations: [{ id: 'l1', parentId: 'ask', childId: 'do' }] } }, { options: { ...box, id: 'do', text: 'Do', xPos: 400 }, relationships: { associations: [] } }]
  const { actionId } = (await edit(await agent(), [{ kind: 'delete_nodes', target: { ids: ['ask', 'do'] } }])).body.suggestion
  const decide = (decision) => w.registry.run(ada, 'suggestions.decide', { shareId: 'demo', decision, actionId })
  await decide('keep')
  assert.equal(demo.nodes.length, 0)
  assert.deepEqual((await decide('undo')).body.left, [])
  assert.deepEqual(demo.nodes.map((node) => [node.options.id, node.relationships.associations.map((line) => `${line.id} ${line.childId}`)]), [['ask', ['l1 do']], ['do', []]])
})

test('on: a page an agent added, with its notes named first, is undone whole', async (t) => {
  const { w, edit, agent, ada } = world(t, true)
  const ids = () => w.slate('demo').nodes.map((node) => node.options.id).sort()
  const was = ids()
  const { actionId } = (await edit(await agent(), [add('p3', 2000, 0, 800, 1000, { page: { unit: 'px', w: 800, h: 1000, name: 'Third', set: 'set' } }), add('h3', 2100, 60, 600, 120, { design: { page: 'p3' } }, 'Third')])).body.suggestion
  const decide = (decision) => w.registry.run(ada, 'suggestions.decide', { shareId: 'demo', decision, actionId })
  await decide('keep')
  assert.deepEqual(ids(), [...was, 'h3', 'p3'].sort())
  await decide('undo')
  assert.deepEqual(ids(), was)
})

test('on: saved by an agent that edits directly, found by its words; its undo and redo take the drawings along, and leave another\'s change', async (t) => {
  const { w, at, edit, seen, agent } = world(t, true, { direct: true })
  const who = await agent()
  assert.equal((await edit(who, look({ text: 'The look', match: 'exact' }))).status, 201)
  assert.deepEqual(seen(), AFTER)
  const step = async (method) => (await w.registry.run(who, method, { shareId: 'demo' })).body
  assert.deepEqual((await step('slates.undo')).left, [])
  assert.deepEqual(seen(), BEFORE)
  assert.deepEqual((await step('slates.redo')).left, [])
  assert.deepEqual(seen(), AFTER)
  // someone renames a page and an agent changes its size: the undo takes back the size and leaves the name
  assert.equal((await edit(who, [{ kind: 'update_nodes', target: { ids: ['back'] }, changes: { page: { w: 600 } } }])).status, 201)
  const other = await w.principalFor(['slates:read', 'slates:write'])
  assert.equal((await edit(other, [{ kind: 'update_nodes', target: { ids: ['back'] }, changes: { page: { name: 'Inside' } } }])).status, 201)
  assert.deepEqual([at('back').page.w, at('back').width, at('back').pageName], [600, 600, 'Inside'])
  await step('slates.undo')
  assert.deepEqual([at('back').page.w, at('back').width, at('back').pageName], [800, 800, 'Inside'])
})

test('a drawing placed by x and y is on the page it lands on, in its colors; beside the pages it is on none', () => {
  const nodes = base()
  const land = (where) => applyPlanToJSON({ options: { id: 's' }, nodes: structuredClone(nodes) }, placeArt(nodes, { ...scene, kind: 'sticker', width: 200, height: 200, words: null }, { ...where, newId: () => 'art' }).plan).slate.nodes.find((n) => n.options.id === 'art').options
  assert.equal(land({ x: 1200, y: 300 }).pageId, 'back')
  assert.equal(land({ x: 300, y: 700, width: 100 }).pageId, 'front')
  // its middle decides: hanging over the edge it is still the page's, and past it, it is not
  assert.equal(land({ x: 720, y: 300, width: 100 }).pageId, 'front')
  assert.equal(land({ x: 790, y: 300, width: 100 }).pageId, undefined)
  assert.equal(land({}).pageId, undefined)
  // in a browser the engine's design part comes later: the plan names the page all the same, and is carried out once it is there
  const early = execFileSync(process.execPath, ['--conditions=browser', '--input-type=module', '-e', `
    import { validatePlan } from 'slateboxjs/operations'
    import { placeArt } from './web/app/imports/api/common/design-art/plan.mjs'
    const { plan } = placeArt(${JSON.stringify(nodes)}, ${JSON.stringify({ ...scene, words: null })}, { x: 1200, y: 300 })
    console.log(JSON.stringify([validatePlan(plan).valid, plan.operations[0].style.design]))`], { cwd: new URL('..', import.meta.url), encoding: 'utf8' })
  assert.deepEqual(JSON.parse(early), [false, { page: 'back' }])
  // a page that is named wins over the place
  assert.equal(land({ x: 1200, y: 300, pageId: 'front' }).pageId, 'front')
})

test('what the plan paints itself, what someone colored by hand and what is locked stay; a plan with no look is left as it is', () => {
  const nodes = applyPlanToJSON({ options: { id: 's' }, nodes: base() }, { message: 'More', operations: [
    add('hand', 100, 800, 100, 40, { design: { page: 'front', wears: { text: 'accent' } } }, 'By hand'),
    add('shut', 300, 800, 100, 40, { design: { page: 'back', wears: { text: 'accent' } } }, 'Locked'),
    { kind: 'update_nodes', target: { ids: ['hand'] }, changes: { foregroundColor: '#123456' } },
  ] }).slate.nodes
  nodes.find((node) => node.options.id === 'shut').options.isLocked = true
  const plan = { message: 'Cool', operations: look() }
  const touched = (made) => made.operations.slice(plan.operations.length).flatMap((op) => op.target.ids)
  assert.deepEqual(touched(withWholeLook(nodes, plan)), ['slot', 'head'])
  assert.deepEqual(touched(withWholeLook(nodes, { ...plan, operations: [...plan.operations, { kind: 'update_nodes', target: { ids: ['head'] }, changes: { foregroundColor: '#00aa00' } }] })), ['head', 'slot'], 'only the plan\'s own change to the headline')
  const plain = { message: 'x', operations: [{ kind: 'update_nodes', target: { ids: ['head'] }, changes: { text: 'x' } }] }
  assert.equal(withWholeLook(nodes, plain), plain)
})

test('an agent that writes 0.00 over a price gives one: nothing on the page waits for it any more', async (t) => {
  const { w, edit, agent } = world(t, true, { direct: true })
  const demo = w.slates.find((slate) => slate.shareId === 'demo')
  demo.nodes = applyPlanToJSON({ options: { id: 's' }, nodes: demo.nodes }, { message: 'x', operations: [add('price', 100, 700, 100, 30, { design: { page: 'front', slot: 'words' } }, 'Price')] }).slate.nodes
  const price = () => demo.nodes.find(({ options }) => options.id === 'price').options
  assert.equal(price().slot, 'words')
  await edit(await agent(), [{ kind: 'update_nodes', target: { ids: ['price'] }, changes: { text: '0.00' } }])
  assert.deepEqual([price().text, price().slot], ['0.00', undefined])
})
