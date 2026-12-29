// The slate as its canvas shows it, for an app that only draws it (GET /api/v1/slates/{id}?drawn=true: the phone app). A board's
// columns and cards live in its model, so include=full has none of them, and an app that drew that showed an empty page.
// What a board keeps back is asked of every reader in hidden-notes-reads.test.mjs.
// Run: node --import ./scripts/one-engine.mjs --test scripts/drawn-slate-read.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
import { createApiTokenService } from '../web/app/server/api-token-core.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { createIdempotencyStore } from '../web/app/server/actions/idempotency.mjs'
import { createRateLimiter } from '../web/app/server/actions/rate-limit.mjs'
import { principalFromToken } from '../web/app/server/actions/principal.mjs'
import { createSlateReader } from '../web/app/server/slate-read.mjs'
import { boardPaint } from '../web/app/server/common/board-paint.mjs'
import { memoryDriverCollection, memoryMeteorCollection, serve } from './action-test-stores.mjs'

const requireApp = createRequire(new URL('../web/app/package.json', import.meta.url))
const model = requireApp('slateboxjs/workshops/model')
await import('slateboxjs/workshops/behaviour')
const rules = await import('slateboxjs/workshops/rules')
const samples = await import('slateboxjs/workshops/samples')
const { kitFor } = await import('slateboxjs/boards')
await import('slateboxjs/boards/nest'); await import('slateboxjs/boards/grid'); await import('slateboxjs/boards/axis')
const { applyPlanToJSON, sanitizeArtwork } = requireApp('slateboxjs/operations')

const made = (sample) => structuredClone(typeof sample === 'function' ? sample() : sample)
const retro = { version: 1, title: 'Retro', lanes: ['well', 'wrong', 'try'].map((id) => ({ id, label: id })), cards: [{ id: 'one', label: 'Shipped search on time', laneId: 'well' }, { id: 'two', label: 'Release ran late', laneId: 'wrong' }] }
const BOARDS = { retro, release: made(model.releasePlan), launch: made(rules.launchPlanSample), hiring: made(rules.hiringPlanSample), pipeline: made(rules.samplePipeline), budget: made(rules.sampleBudget),
  nest: made(samples.sortEvidenceSample), tree: made(samples.discoveryTreeSample), sheet: made(rules.worksheetSample), timeline: made(rules.timelineSample) }

const note = (id, text, xPos, yPos, lines = []) => ({ options: { id, text, xPos, yPos, width: 200, height: 100, vectorPath: 'rectangle' }, relationships: { associations: lines.map((childId) => ({ id: `${id}->${childId}`, parentId: id, childId })) } })
const board = (workshop, revision = 1) => ({ revision, model: { version: 1, kind: 'workshop', workshop } })
const slate = (shareId, more) => ({ _id: `${shareId}-id`, shareId, userId: 'owner', lastSaved: 1, created: Date.UTC(2026, 11, 20), revision: 3, nodes: [], ...more, options: { id: `opt-${shareId}`, name: shareId, isPublic: true, workshopOrigin: { x: 40, y: 40 }, ...more?.options } })

async function world(t, slates) {
  const users = memoryMeteorCollection('user'), rows = memoryMeteorCollection('slate'), grants = memoryMeteorCollection('grant'), tokens = memoryMeteorCollection('token')
  users.docs.push({ _id: 'owner' }, { _id: 'reader' })
  rows.docs.push(...slates)
  const service = createApiTokenService({ apiTokens: tokens, users, slates: rows, slateAccess: grants, now: () => 5000 })
  const readSlate = createSlateReader({ listComments: async () => [], findPresentation: async () => null, appOrigin: () => 'https://app.example', embedOrigin: () => 'https://api.example', now: () => 1000 })
  const registry = createAppRegistry({ deps: { authorizeTokenForSlate: service.authorizeTokenForSlate, readSlate }, idempotency: createIdempotencyStore({ collection: memoryDriverCollection() }), limiter: createRateLimiter({ collection: memoryDriverCollection(), now: () => 0 }) })
  const call = await serve(t, registry, async (req) => principalFromToken(await service.authenticateApiRequest(req)))
  const token = (await service.createApiToken({ userId: 'owner', name: 'Phone', scopes: ['slates:read'] })).token
  const read = async (shareId, query, as = { token }) => {
    const answer = await call(`/api/v1/slates/${shareId}?${query}`, as)
    assert.equal(answer.status, 200, JSON.stringify(answer.body).slice(0, 300))
    return answer.body
  }
  return { registry, read, rows }
}
const ids = (drawing) => drawing.nodes.map((node) => node.options.id)
const placeOf = ({ options: { xPos, yPos, width, height } }) => [xPos, yPos, width, height]

test('every kind of board is drawn whole: each column and card a note, where the canvas has it', async (t) => {
  const { read } = await world(t, Object.entries(BOARDS).map(([name, workshop]) => slate(name, { nodes: [note('own', 'Beside it', -400, 40)], creative: board(workshop) })))
  for (const [name, workshop] of Object.entries(BOARDS)) {
    const { drawing, document } = await read(name, 'drawn=true&include=full&limit=1')
    const drawn = new Map(drawing.nodes.map((node) => [node.options.id, node]))
    assert.equal(drawn.size, drawing.nodes.length, `${name}: no note twice`)
    assert.ok(drawn.has('own'), name)
    for (const card of workshop.cards) assert.ok(drawn.has(`card-${card.id}`), `${name}: ${card.label}`)
    for (const lane of workshop.lanes) assert.ok(drawn.has(`lane-${lane.id}`) && drawn.has(`column-${lane.id}`), `${name}: ${lane.label}`)
    assert.deepEqual(ids(drawing).filter((id) => /handle-/.test(id)), [], `${name}: nothing here can be held`)
    // a board with a kit of its own stands where that kit puts it (a plan's bars by their days), as on the canvas
    const kit = ['launch-plan', 'hiring-plan', 'pipeline', 'budget', 'nest', 'grid', 'axis'].includes(workshop.kind) && kitFor(workshop.kind)
    if (kit) for (const node of kit.notes(workshop, {}, { x: 40, y: 40 }, {}).filter(({ options }) => options.id.startsWith('card-'))) assert.deepEqual(placeOf(drawn.get(node.options.id)), placeOf(node), `${name}: ${node.options.id}`)
    // the slate itself is what it was: a board's notes are never among its own
    assert.deepEqual(document.nodes.map((node) => node.options.id), ['own'], name)
  }
})

test('what the canvas paints beside a board comes too: its name, a timeline\'s line and years, a plan\'s days', async (t) => {
  const { read } = await world(t, Object.entries(BOARDS).map(([name, workshop]) => slate(name, { creative: board(workshop) })))
  const painted = {}
  for (const [name, workshop] of Object.entries(BOARDS)) {
    const { nodes } = (await read(name, 'drawn=true')).drawing, all = nodes.map((node) => node.options)
    const text = all.filter(({ id }) => id.startsWith('layer-text-')).map((one) => one.text), art = all.filter(({ id }) => id.startsWith('layer-art')), columns = all.filter(({ id }) => id.startsWith('column-'))
    assert.ok(text.some((one) => one.replace(/\s+/g, ' ').includes(workshop.title.slice(0, 12))), `${name}: its name (${text.join(' | ').slice(0, 200)})`)
    for (const one of art) {
      const clean = sanitizeArtwork(one.svgContent)
      assert.ok(clean.ok, `${name}: ${clean.message}`)
      assert.deepEqual(clean.viewBox, one.artwork.viewBox)
      // (the engine lays a note that wholly holds another behind it: such a drawing would lie unseen under the column)
      const held = columns.filter((c) => one.xPos <= c.xPos && one.yPos <= c.yPos && one.xPos + one.width >= c.xPos + c.width && one.yPos + one.height >= c.yPos + c.height)
      assert.deepEqual(held.map(({ id }) => id), [], `${name}: ${one.id} holds a column`)
    }
    // over the columns, under the names and the cards
    const at = (id) => all.findIndex((one) => one.id.startsWith(id)), last = all.findLastIndex(({ id }) => id.startsWith('column-'))
    assert.ok(last < at('layer-') && all.findLastIndex(({ id }) => id.startsWith('layer-')) < at('lane-'), name)
    for (const one of all) for (const key of ['xPos', 'yPos', 'width', 'height', 'fontSize']) if (one[key] !== undefined) assert.ok(Number.isFinite(one[key]), `${name} ${one.id} ${key}`)
    painted[name] = [art.length, text.length]
  }
  assert.deepEqual(Object.keys(painted).filter((name) => painted[name][0]).sort(), ['budget', 'hiring', 'launch', 'pipeline', 'timeline', 'tree'])
  assert.ok(painted.timeline[1] > 4 && painted.launch[1] > 4, JSON.stringify(painted))
  assert.equal('document' in globalThis, false, 'the painter\'s page is gone again')
})

test('of what a kit paints, the ends to pull at stay out, and a color or a path can never be markup', () => {
  const bad = '#fff"/><script>alert(1)</script><path d="'
  const kit = { layer: ({ canvas }) => ({ draw() {
    const group = canvas.node.appendChild(document.createElementNS('', 'g'))
    const paint = (name, attrs) => { const mark = document.createElementNS('', name); for (const [key, value] of Object.entries(attrs)) mark.setAttribute(key, value); group.appendChild(mark) }
    paint('line', { x1: 10, y1: 10, x2: 90, y2: 10, stroke: bad })
    paint('rect', { x: 400, y: 10, width: 8, height: 8, fill: '#123456', 'data-board-layer': 'grip-end' })
    paint('path', { d: 'M 500 10 H 600', stroke: '#123456', 'data-board-layer': 'edge-a-b' })
  } }) }
  const [art, ...rest] = boardPaint(retro, { origin: { x: 0, y: 0 }, style: {}, size: { width: 700, height: 300 }, kit, columns: [] })
  assert.deepEqual([art.options.id, rest.filter(({ options }) => options.svgContent).length], ['layer-art-1', 0])
  assert.doesNotMatch(art.options.svgContent, /<script|#123456/)
  assert.equal(art.options.svgContent.match(/<(?!\/)/g).length, 2, 'the drawing and its one line')
  assert.ok(art.options.xPos + art.options.width < 100, 'no room is kept for what is left out')
})

test('several boards on one slate all come, each in its place and under names of its own', async (t) => {
  const slates = [slate('many', { nodes: [note('own', 'Beside them', -400, 40)], creative: board(BOARDS.retro), boards: { b2: { ...board(BOARDS.launch), origin: { x: 1500, y: 40 } }, b3: { ...board({ ...BOARDS.retro, title: 'Again' }), origin: { x: 40, y: 1500 } } } })]
  const { drawing } = await (await world(t, slates)).read('many', 'drawn=true')
  const all = ids(drawing)
  assert.equal(new Set(all).size, all.length)
  for (const id of ['own', 'card-one', 'card-two', 'b3:card-one', 'b3:card-two', ...BOARDS.launch.cards.map((card) => `b2:card-${card.id}`)]) assert.ok(all.includes(id), id)
  const at = (id) => placeOf(drawing.nodes.find((node) => node.options.id === id))
  assert.deepEqual([at('b3:card-one')[0], at('b3:card-one')[1]], [at('card-one')[0], at('card-one')[1] + 1460])
  assert.ok(at(`b2:card-${BOARDS.launch.cards[0].id}`)[0] >= 1500)
})

test('a slate\'s own note that has a card\'s name keeps it, on a plan too', async (t) => {
  const first = `card-${BOARDS.launch.cards[0].id}`
  const { drawing } = await (await world(t, [slate('names', { nodes: [note(first, 'My own', -400, 40)], creative: board(BOARDS.launch) })])).read('names', 'drawn=true')
  const all = ids(drawing)
  assert.equal(new Set(all).size, all.length)
  assert.equal(drawing.nodes.find((node) => node.options.id === first).options.text, 'My own')
  assert.ok(all.includes(`${first}--2`))
})

test('a slate without a board is drawn as it is, and a read that does not ask gets no drawing', async (t) => {
  const { read } = await world(t, [slate('plain', { nodes: [note('a', 'Start', 0, 0, ['b']), note('b', 'End', 400, 0)] }), slate('retro', { creative: board(BOARDS.retro) })])
  const { drawing, document } = await read('plain', 'drawn=true&include=full')
  assert.deepEqual(drawing.nodes, document.nodes)
  assert.deepEqual(Object.keys(drawing).sort(), ['nodes', 'options', 'shareId'])
  for (const query of ['', 'include=full', 'drawn=false']) assert.equal('drawing' in await read('retro', query), false, query)
  // whoever opens a public slate signed out gets it too
  assert.ok(ids((await read('retro', 'drawn=true', {})).drawing).includes('card-one'))
})

test('a board\'s notes never become the slate\'s own: no write takes a drawing, and what is read, edited and read again is the same', async (t) => {
  const { read, registry, rows } = await world(t, [slate('retro', { nodes: [note('own', 'Beside it', -400, 40)], creative: board(BOARDS.retro) })])
  const takes = registry.list().filter((action) => action.kind !== 'read' && ['drawing', 'document', 'slate', 'nodes'].some((name) => ['object', 'array'].includes(action.input?.properties?.[name]?.type)))
  assert.deepEqual(takes.map(({ id }) => id), [])
  const before = await read('retro', 'drawn=true&include=full')
  // an agent that names every note it was drawn moves the slate's own; the board's are not there to be moved
  const stored = rows.docs[0]
  const move = (id, x, y) => ({ message: 'Moved it.', operations: [{ kind: 'update_nodes', target: { ids: [id] }, changes: { x, y } }] })
  const own = before.drawing.nodes.find((node) => node.options.id === 'own')
  const same = applyPlanToJSON(structuredClone(stored), move('own', own.options.xPos, own.options.yPos))
  Object.assign(stored, same.slate ?? same)
  for (const id of ids(before.drawing).filter((id) => id !== 'own')) {
    let after = null
    try { const result = applyPlanToJSON(structuredClone(stored), move(id, 0, 0)); after = result.slate ?? result } catch { /* no such note */ }
    if (after) assert.deepEqual(after.nodes.map((node) => node.options.id), ['own'], id)
  }
  const after = await read('retro', 'drawn=true&include=full')
  assert.deepEqual(after.document.nodes.map((node) => node.options.id), ['own'])
  assert.deepEqual(after.drawing.nodes, before.drawing.nodes)
  assert.deepEqual(stored.creative, board(BOARDS.retro))
})

test('300 cards are drawn in a moment and stay a size a phone loads', async (t) => {
  // (a board holds 24 cards at most: 300 are twelve full boards and a half one)
  const lanes = ['a', 'b', 'c', 'd'].map((id) => ({ id, label: `Column ${id}` }))
  const full = (part, count = 24) => ({ version: 1, title: `Part ${part}`, lanes, cards: Array.from({ length: count }, (_, i) => ({ id: `c${i}`, label: `Card ${i} of part ${part}: what somebody wrote down in a meeting`, laneId: lanes[i % 4].id })) })
  const boards = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`b${i + 2}`, { ...board(full(i + 2, i === 11 ? 12 : 24)), origin: { x: 40, y: (i + 1) * 1200 } }]))
  const { read } = await world(t, [slate('big', { creative: board(full(1)), boards })])
  await read('big', 'drawn=true&limit=1')
  const plain = performance.now(); const without = await read('big', 'include=full&limit=1')
  const begun = performance.now(); const body = await read('big', 'drawn=true&limit=1')
  const took = performance.now() - begun, bytes = JSON.stringify(body.drawing).length
  t.diagnostic(`300 cards: ${bytes} bytes drawn (the read without: ${JSON.stringify(without).length}), ${took.toFixed(0)} ms (without: ${(begun - plain).toFixed(0)} ms)`)
  assert.equal(body.drawing.nodes.filter((node) => /card-/.test(node.options.id)).length, 300)
  assert.ok(bytes < 400_000, `${bytes} bytes`)
})
