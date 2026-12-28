// An off-board ask on a board's slate is drawn beside the boards, never on them (server/actions/beside-boards.mjs,
// applied to the in-app conversation's plans in slates.applyOperations). Launch check 2026-12-05 on TEST: on the
// ?ref=hn launch plan, "Architecture diagram of our SaaS ..." and "Compare Postgres vs Mongo ..." were previewed,
// dashed, on top of the plan's timeline: the engine places new notes clear of notes, and a board's lanes, headers
// and title row are drawn from its model, not stored as notes. The launch slate here is the one ?ref=hn opens
// (first run: ship, with the team), and its board's area is read with boardBoxes + boardRoom, as Live does.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createRequire } from 'node:module'
import 'slateboxjs/workshops/behaviour'
import { firstSlatePlan } from '../web/app/imports/api/common/first-slate.mjs'
import { firstSlateContent } from '../web/app/server/first-slate-board.mjs'
import { boardAreas, besideBoardsOffset, besideBoardsPlan, keepClearAreas, pageAreas } from '../web/app/server/actions/beside-boards.mjs'
import { welcomeSlateContent } from '../web/app/server/first-slate-board.mjs'
import { ECOSYSTEM_PAGE_ID } from '../web/app/imports/api/common/welcome-ecosystem.mjs'
import { makeExecWorld } from './exec-test-world.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { applyPlanToJSON } = await import(appRequire.resolve('slateboxjs/operations'))

const launchSlate = () => {
  const content = firstSlateContent(firstSlatePlan({ job: 'ship', with: 'team' }))
  // (with a note of theirs beside the board)
  const nodes = [{ options: { id: 'their-note', text: 'What we said', xPos: -320, yPos: 40, width: 280, height: 171 }, relationships: { associations: [] } }]
  return { _id: 'slate-hn', shareId: 'hn', userId: 'owner', lastSaved: 1000, revision: 0, ...structuredClone(content), nodes }
}
const overlaps = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height
const boxOf = (node) => ({ x: node.options.xPos, y: node.options.yPos, width: node.options.width, height: node.options.height })
const apply = (slate) => (plan) => applyPlanToJSON(structuredClone({ ...slate, nodes: slate.nodes || [] }), { message: plan.message || 'Preview', operations: plan.operations }, { requireMatches: false })
const newNotes = (slate, plan) => {
  const before = new Set(slate.nodes.map((node) => node.options.id))
  return apply(slate)(plan).slate.nodes.filter((node) => !before.has(node.options.id))
}

// What the model wrote for "Architecture diagram of our SaaS: web app, API, database, queue, workers": a title,
// then the parts, each placed right of the one before (the first right of the slate's own note, which is
// beside the board's left edge), connected as the request says.
const ARCHITECTURE = {
  message: 'Architecture diagram',
  operations: [
    { kind: 'add_nodes', count: 1, ids: ['title'], shape: 'rectangle', text: 'Our SaaS architecture', placement: { relativeTo: 'their-note', direction: 'right' } },
    { kind: 'add_nodes', count: 1, ids: ['web'], shape: 'roundedrectangle', text: 'Web App', placement: { relativeTo: 'title', direction: 'below' } },
    { kind: 'add_nodes', count: 1, ids: ['api'], shape: 'roundedrectangle', text: 'API', placement: { relativeTo: 'web', direction: 'right', connect: true } },
    { kind: 'add_nodes', count: 1, ids: ['db'], shape: 'roundedrectangle', text: 'Database', placement: { relativeTo: 'api', direction: 'right', connect: true } },
    { kind: 'add_nodes', count: 2, ids: ['w1', 'w2'], shape: 'roundedrectangle', text: 'Worker {n}', placement: { relativeTo: 'api', direction: 'below' } },
    { kind: 'connect_nodes', from: { ids: ['api'] }, to: { ids: ['w1'] } },
  ],
}
// "Compare Postgres vs Mongo": two columns of notes, placed at x and y on top of the plan's timeline.
const COMPARISON = {
  message: 'Compare',
  operations: [
    { kind: 'add_nodes', count: 1, shape: 'roundedrectangle', text: 'Postgres', x: 520, y: 120, width: 220, height: 80 },
    { kind: 'add_nodes', count: 3, shape: 'roundedrectangle', text: 'Postgres pro {n}', x: 520, y: 220, width: 220, height: 90, placement: { arrangement: 'column', gap: 20 } },
    { kind: 'add_nodes', count: 1, shape: 'roundedrectangle', text: 'Mongo', x: 780, y: 120, width: 220, height: 80 },
    { kind: 'add_nodes', count: 3, shape: 'roundedrectangle', text: 'Mongo pro {n}', x: 780, y: 220, width: 220, height: 90, placement: { arrangement: 'column', gap: 20 } },
  ],
}

test("the launch plan's board area is read: its lanes and its title row above them", () => {
  const slate = launchSlate()
  const [area, ...more] = boardAreas(slate)
  assert.equal(more.length, 0)
  assert.equal(area.id, 'main')
  assert.ok(area.width >= 1000 && area.height >= 400, JSON.stringify(area))
  const origin = slate.options.workshopOrigin
  assert.ok(area.y < origin.y, 'the title row above the board is part of its area')
})

for (const [name, plan] of [['an architecture diagram placed beside a note', ARCHITECTURE], ['a comparison placed at x and y', COMPARISON]]) {
  test(`${name}: as written it lands on the board; moved, every new note is clear of it, in the same layout`, () => {
    const slate = launchSlate()
    const areas = boardAreas(slate)
    const drawn = newNotes(slate, plan)
    assert.ok(drawn.some((node) => areas.some((area) => overlaps(boxOf(node), area))), 'the failing case: as written, the drawing is on the board')

    const { plan: moved, changes } = besideBoardsPlan(plan, slate, { apply: apply(slate) })
    assert.equal(changes.length, 1)
    const after = newNotes(slate, moved)
    assert.equal(after.length, drawn.length)
    for (const node of after) {
      for (const area of areas) assert.ok(!overlaps(boxOf(node), area), `${node.options.text} is clear of the board`)
      for (const other of slate.nodes) assert.ok(!overlaps(boxOf(node), boxOf(other)), `${node.options.text} is clear of ${other.options.id}`)
    }
    // Beside the board: to its right, level with its top.
    const right = Math.max(...areas.map((a) => a.x + a.width))
    assert.ok(Math.min(...after.map((n) => n.options.xPos)) >= right, 'to the right of the board')
    assert.equal(Math.min(...after.map((n) => n.options.yPos)), Math.min(...areas.map((a) => a.y)))
    // The same drawing: each note moved by the same amount, the same size, the same words, the same lines.
    const dx = after[0].options.xPos - drawn[0].options.xPos
    const dy = after[0].options.yPos - drawn[0].options.yPos
    after.forEach((node, i) => {
      assert.equal(node.options.text, drawn[i].options.text)
      assert.deepEqual(boxOf(node), { ...boxOf(drawn[i]), x: drawn[i].options.xPos + dx, y: drawn[i].options.yPos + dy })
    })
    const lines = (nodes) => nodes.reduce((n, node) => n + (node.relationships?.associations?.length || 0), 0)
    const before = new Set(slate.nodes.map((node) => node.options.id))
    const all = (p) => apply(slate)(p).slate.nodes
    assert.equal(lines(all(moved)), lines(all(plan)))
    assert.equal(all(moved).filter((n) => before.has(n.options.id)).length, slate.nodes.length)
    // The same input gives the same plan (Keep replays the preview's input).
    assert.deepEqual(besideBoardsPlan(plan, slate, { apply: apply(slate) }).plan, moved)
  })
}

test('a drawing already clear of the boards, and a slate with no board, are left as they are', () => {
  const slate = launchSlate()
  const clear = { message: 'Below', operations: [{ kind: 'add_nodes', count: 2, shape: 'roundedrectangle', text: 'Risk {n}', x: 2000, y: 900, width: 200, height: 90 }] }
  assert.equal(besideBoardsPlan(clear, slate, { apply: apply(slate) }).plan, clear)
  const plain = { nodes: slate.nodes, options: { name: 'Plain' } }
  assert.equal(besideBoardsPlan(COMPARISON, plain, { apply: apply(plain) }).plan, COMPARISON)
  assert.equal(besideBoardsOffset([{ x: 0, y: 0, width: 10, height: 10 }], []), null)
})

test('the moved drawing passes notes already beside the board', () => {
  const area = { x: 0, y: 0, width: 100, height: 100 }
  const note = { x: 260, y: 0, width: 200, height: 100 }
  const { dx, dy } = besideBoardsOffset([{ x: 10, y: 10, width: 50, height: 50 }], [area], [note])
  const moved = { x: 10 + dx, y: 10 + dy, width: 50, height: 50 }
  assert.ok(!overlaps(moved, area) && !overlaps(moved, note))
  assert.ok(moved.x >= note.x + note.width)
})

test("through slates.applyOperations: the conversation's preview and Keep both draw the comparison beside the launch plan", async () => {
  const w = makeExecWorld()
  try {
    const slate = launchSlate()
    w.slates.push(structuredClone(slate))
    const areas = boardAreas(slate)
    const model = { kind: 'agent', userId: 'owner', tokenId: 'session:c1', tokenName: 'Slatebox conversation', scopes: ['slates:read', 'slates:write'], modelPlans: true }
    const input = { shareId: 'hn', expectedRevision: 0, plan: COMPARISON, userMessage: 'Compare Postgres vs Mongo for our app, as a pros and cons board' }
    const placed = async (mode) => {
      const result = await w.registry.run(model, 'slates.applyOperations', { ...input, mode })
      assert.ok(result.status < 300, JSON.stringify(result.body).slice(0, 300))
      return newNotes(slate, { message: 'x', operations: result.body.operations })
    }
    const preview = await placed('preview')
    assert.equal(preview.length, 8)
    for (const node of preview) for (const area of areas) assert.ok(!overlaps(boxOf(node), area), `${node.options.text} previewed clear of the board`)
    // Keep sends the preview's input again, in save mode.
    const kept = await placed('save')
    assert.deepEqual(kept.map(boxOf), preview.map(boxOf), 'Keep saves the drawing where the preview showed it')
  } finally {
    await w.close()
  }
})

test('a drawing is moved clear whichever way its colors are written, in the preview and in Keep', async () => {
  const places = []
  for (const color of ['#336699', 'rgb(51 102 153)', 'rgb(51 102 153 / 50%)']) {
    const w = makeExecWorld()
    try {
      const note = { options: { id: 'here', text: 'Already here', xPos: 0, yPos: 0, width: 240, height: 90, shape: 'rectangle', backgroundColor: '#ffffff' }, relationships: { associations: [] } }
      const slate = { _id: 'slate-c', shareId: 'colors', userId: 'owner', lastSaved: 1000, revision: 0, options: { id: 'slate-c', name: 'Colors' }, nodes: [note] }
      w.slates.push(structuredClone(slate))
      const model = { kind: 'agent', userId: 'owner', tokenId: 'session:c1', tokenName: 'Slatebox conversation', scopes: ['slates:read', 'slates:write'], modelPlans: true }
      const plan = { message: 'A part', operations: [{ kind: 'add_nodes', count: 1, ids: ['part'], shape: 'rectangle', text: 'Part', x: 0, y: 0, width: 300, height: 120, style: { backgroundColor: color } }] }
      for (const mode of ['preview', 'save']) {
        const result = await w.registry.run(model, 'slates.applyOperations', { shareId: 'colors', expectedRevision: 0, plan: structuredClone(plan), userMessage: 'Draw a part', mode })
        assert.ok(result.status < 300, JSON.stringify(result.body).slice(0, 300))
        const [part] = newNotes(slate, { message: 'x', operations: result.body.operations })
        assert.ok(!overlaps(boxOf(part), boxOf(note)), `${color} is clear of the note already there (${mode})`)
        places.push(boxOf(part))
      }
    } finally {
      await w.close()
    }
  }
  for (const place of places) assert.deepEqual(place, places[0])
})

// The launch welcome page ("Where Slatebox fits", /new?ref=hn) keeps its chip column clear the same way (TEST v2.12.0,
// 2026-12-06): the model placed the first chip's drawing over the next chips (1440: 6 kept notes over eco-chip-2; 390:
// over chips 1 and 2), so the next click landed on a kept note and that chip did not draw.
const welcomeSlate = () => ({ _id: 'slate-welcome', shareId: 'welcome', userId: 'guest', lastSaved: 1000, revision: 0, ...structuredClone(welcomeSlateContent()) })
const chipBoxes = (slate) => slate.nodes.filter((node) => /^eco-chip-\d+$/.test(node.options.id)).map(boxOf)
// What the model wrote for "Draw the architecture of a URL shortener" in the failing runs: parts at x and y, over the
// chip column on the right of the page.
const ON_CHIPS = {
  message: 'URL shortener architecture',
  operations: [
    { kind: 'add_nodes', count: 1, ids: ['client'], shape: 'roundedrectangle', text: 'Client', x: 1440, y: 600, width: 200, height: 80 },
    { kind: 'add_nodes', count: 1, ids: ['api'], shape: 'roundedrectangle', text: 'API', x: 1700, y: 600, width: 200, height: 80 },
    { kind: 'add_nodes', count: 3, ids: ['cache', 'db', 'stats'], shape: 'roundedrectangle', text: 'Store {n}', x: 1440, y: 760, width: 200, height: 90, placement: { arrangement: 'row', gap: 30 } },
  ],
}
// The same at phone width (NARROW_SCREEN: one column), over chips 1 and 2.
const NARROW = {
  message: 'Flowchart',
  operations: [{ kind: 'add_nodes', count: 4, shape: 'roundedrectangle', text: 'Step {n}', x: 1450, y: 560, width: 300, height: 90, placement: { arrangement: 'column', gap: 24 } }],
}

test('the welcome page is a keep-clear area that holds every chip', () => {
  const slate = welcomeSlate()
  const [page, ...more] = pageAreas(slate)
  assert.equal(more.length, 0)
  assert.equal(page.id, ECOSYSTEM_PAGE_ID)
  const chips = chipBoxes(slate)
  assert.equal(chips.length, 3)
  for (const chip of chips) assert.ok(chip.x >= page.x && chip.y >= page.y && chip.x + chip.width <= page.x + page.width && chip.y + chip.height <= page.y + page.height, 'the chip is on the page')
  assert.deepEqual(keepClearAreas(slate), [page], 'no boards: the page is the only area')
  assert.deepEqual(pageAreas(launchSlate()), [], 'other slates have no page')
})

for (const [name, plan] of [['at 1440, a drawing written over the chip column', ON_CHIPS], ['at 390, a one-column drawing over chips 1 and 2', NARROW]]) {
  test(`welcome page, ${name}: moved right of the page, every chip stays clickable`, () => {
    const slate = welcomeSlate()
    const chips = chipBoxes(slate)
    const drawn = newNotes(slate, plan)
    assert.ok(drawn.some((node) => chips.some((chip) => overlaps(boxOf(node), chip))), 'the failing case: as written, the drawing covers a chip')
    const { plan: moved, changes } = besideBoardsPlan(plan, slate, { apply: apply(slate) })
    assert.equal(changes.length, 1)
    assert.match(changes[0], /beside the slate's page/)
    const after = newNotes(slate, moved)
    assert.equal(after.length, drawn.length)
    const [page] = pageAreas(slate)
    for (const node of after) {
      assert.ok(!overlaps(boxOf(node), page), `${node.options.text} is clear of the page`)
      for (const chip of chips) assert.ok(!overlaps(boxOf(node), chip), `${node.options.text} is clear of the chips`)
    }
    assert.ok(Math.min(...after.map((n) => n.options.xPos)) >= page.x + page.width, 'right of the page')
    const dx = after[0].options.xPos - drawn[0].options.xPos
    const dy = after[0].options.yPos - drawn[0].options.yPos
    after.forEach((node, i) => assert.deepEqual(boxOf(node), { ...boxOf(drawn[i]), x: drawn[i].options.xPos + dx, y: drawn[i].options.yPos + dy }))
    assert.deepEqual(besideBoardsPlan(plan, slate, { apply: apply(slate) }).plan, moved, 'Keep replays the same placement')
  })
}

test('welcome page: a drawing already right of the page is left where the model drew it', () => {
  const slate = welcomeSlate()
  const [page] = pageAreas(slate)
  const clear = { message: 'Beside', operations: [{ kind: 'add_nodes', count: 2, shape: 'roundedrectangle', text: 'Part {n}', x: page.x + page.width + 120, y: 100, width: 200, height: 90 }] }
  assert.equal(besideBoardsPlan(clear, slate, { apply: apply(slate) }).plan, clear)
})

test("through slates.applyOperations: three chips in a row on the welcome page, each preview and Keep clear of the chips", async () => {
  const w = makeExecWorld()
  try {
    let slate = welcomeSlate()
    w.slates.push(structuredClone(slate))
    const chips = chipBoxes(slate)
    const [page] = pageAreas(slate)
    const model = { kind: 'agent', userId: 'guest', tokenId: 'session:c1', tokenName: 'Slatebox conversation', scopes: ['slates:read', 'slates:write'], modelPlans: true }
    // Every chip's drawing is written over the chips, as the failing runs were; each is kept before the next.
    const MIND_MAP = { message: 'Mind map', operations: [{ kind: 'add_nodes', count: 5, shape: 'ellipse', text: 'Use {n}', x: 1430, y: 520, width: 240, height: 100, placement: { arrangement: 'grid', gap: 20 } }] }
    for (const [i, plan] of [ON_CHIPS, NARROW, MIND_MAP].entries()) {
      const stored = w.slates.find((s) => s.shareId === 'welcome')
      const input = { shareId: 'welcome', expectedRevision: stored.revision ?? 0, plan: structuredClone(plan), userMessage: `chip ${i}` }
      const preview = await w.registry.run(model, 'slates.applyOperations', { ...input, mode: 'preview' })
      assert.ok(preview.status < 300, JSON.stringify(preview.body).slice(0, 300))
      const kept = await w.registry.run(model, 'slates.applyOperations', { ...input, mode: 'save' })
      assert.ok(kept.status < 300, JSON.stringify(kept.body).slice(0, 300))
      const placeOf = (ops) => ops.map(({ ids, ...op }) => op) // ids a plan leaves out are made fresh each run
      assert.deepEqual(placeOf(kept.body.operations), placeOf(preview.body.operations), 'Keep saves what the preview showed')
      const now = w.slates.find((s) => s.shareId === 'welcome')
      const added = now.nodes.filter((node) => !slate.nodes.some((old) => old.options.id === node.options.id))
      assert.ok(added.length > 0, `chip ${i} drew`)
      for (const node of now.nodes.filter((n) => !/^eco-/.test(n.options.id))) {
        assert.ok(!overlaps(boxOf(node), page), `${node.options.text} (chip ${i}) is clear of the page`)
        for (const chip of chips) assert.ok(!overlaps(boxOf(node), chip), `${node.options.text} is clear of the chips`)
      }
      const drawings = now.nodes.filter((n) => !/^eco-/.test(n.options.id))
      for (const a of added) for (const b of drawings) if (a !== b && !added.includes(b)) assert.ok(!overlaps(boxOf(a), boxOf(b)), `chip ${i}'s drawing passes the drawings before it`)
      slate = structuredClone(now)
    }
  } finally {
    await w.close()
  }
})

// TEST v2.12.1 run k390-3 (390, welcome page): the model added the notes, then placed the SAME new notes itself with
// one update_nodes per note giving absolute x and y (a two-column layout), over the chips. Moving only add_nodes x/y
// left the update_nodes placing them back, the re-check failed, and the plan was kept unmoved over the chips.
const PLACED_BY_UPDATES = {
  message: 'Two columns',
  operations: [
    { kind: 'add_nodes', count: 6, ids: ['k1', 'k2', 'k3', 'k4', 'k5', 'k6'], shape: 'roundedrectangle', text: 'Idea {n}', width: 220, height: 90 },
    ...[0, 1, 2, 3, 4, 5].map((i) => ({ kind: 'update_nodes', target: { ids: [`k${i + 1}`] }, changes: { x: 1440 + (i % 2) * 250, y: 540 + Math.floor(i / 2) * 120 } })),
  ],
}
// The same shape on a board's slate: the parts placed on the launch plan's timeline by update_nodes.
const ON_BOARD_BY_UPDATES = {
  message: 'Two columns on the board',
  operations: [
    { kind: 'add_nodes', count: 4, ids: ['b1', 'b2', 'b3', 'b4'], shape: 'roundedrectangle', text: 'Part {n}', width: 220, height: 90 },
    ...[0, 1, 2, 3].map((i) => ({ kind: 'update_nodes', target: { ids: [`b${i + 1}`] }, changes: { x: 520 + (i % 2) * 260, y: 120 + Math.floor(i / 2) * 120 } })),
  ],
}

for (const [name, slateOf, plan, clearOf] of [
  ['welcome page (k390-3)', welcomeSlate, PLACED_BY_UPDATES, (slate) => [...pageAreas(slate), ...chipBoxes(slate)]],
  ['launch board', launchSlate, ON_BOARD_BY_UPDATES, (slate) => boardAreas(slate)],
]) {
  test(`${name}: notes the plan adds and then places with update_nodes x/y are moved as a group, layout kept`, () => {
    const slate = slateOf()
    const keep = clearOf(slate)
    const drawn = newNotes(slate, plan)
    assert.equal(drawn.length, plan.operations[0].count)
    assert.ok(drawn.some((node) => keep.some((box) => overlaps(boxOf(node), box))), 'the failing case: as written, the drawing is on the kept-clear area')
    const { plan: moved, changes } = besideBoardsPlan(plan, slate, { apply: apply(slate) })
    assert.equal(changes.length, 1, 'the drawing is moved, not left where it was written')
    const after = newNotes(slate, moved)
    assert.equal(after.length, drawn.length)
    for (const node of after) for (const box of keep) assert.ok(!overlaps(boxOf(node), box), `${node.options.text} is clear`)
    const dx = after[0].options.xPos - drawn[0].options.xPos
    const dy = after[0].options.yPos - drawn[0].options.yPos
    after.forEach((node, i) => assert.deepEqual(boxOf(node), { ...boxOf(drawn[i]), x: drawn[i].options.xPos + dx, y: drawn[i].options.yPos + dy }))
    assert.deepEqual(besideBoardsPlan(plan, slate, { apply: apply(slate) }).plan, moved, 'Keep replays the same placement')
  })
}

test('through slates.applyOperations on the welcome page: the k390-3 plan previews and keeps clear of the chips', async () => {
  const w = makeExecWorld()
  try {
    const slate = welcomeSlate()
    w.slates.push(structuredClone(slate))
    const keep = [...pageAreas(slate), ...chipBoxes(slate)]
    const model = { kind: 'agent', userId: 'guest', tokenId: 'session:c1', tokenName: 'Slatebox conversation', scopes: ['slates:read', 'slates:write'], modelPlans: true }
    const input = { shareId: 'welcome', expectedRevision: 0, plan: structuredClone(PLACED_BY_UPDATES), userMessage: 'Mind map: ways a dev team could use a shared canvas with agents' }
    const preview = await w.registry.run(model, 'slates.applyOperations', { ...input, mode: 'preview' })
    assert.ok(preview.status < 300, JSON.stringify(preview.body).slice(0, 300))
    const kept = await w.registry.run(model, 'slates.applyOperations', { ...input, mode: 'save' })
    assert.ok(kept.status < 300, JSON.stringify(kept.body).slice(0, 300))
    assert.deepEqual(kept.body.operations, preview.body.operations, 'Keep saves what the preview showed')
    const now = w.slates.find((s) => s.shareId === 'welcome')
    const added = now.nodes.filter((n) => !/^eco-/.test(n.options.id))
    assert.equal(added.length, 6)
    for (const node of added) for (const box of keep) assert.ok(!overlaps(boxOf(node), box), `${node.options.text} is clear of the page and chips`)
  } finally {
    await w.close()
  }
})
