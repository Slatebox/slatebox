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
import { boardAreas, besideBoardsOffset, besideBoardsPlan } from '../web/app/server/actions/beside-boards.mjs'
import { makeExecWorld } from './exec-test-world.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { applyPlanToJSON } = await import(appRequire.resolve('slateboxjs/operations'))

const launchSlate = () => {
  const content = firstSlateContent(firstSlatePlan({ job: 'ship', with: 'team' }))
  return { _id: 'slate-hn', shareId: 'hn', userId: 'owner', lastSaved: 1000, revision: 0, ...structuredClone(content) }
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
    { kind: 'add_nodes', count: 1, ids: ['title'], shape: 'rectangle', text: 'Our SaaS architecture', placement: { relativeTo: 'first-run-how', direction: 'right' } },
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
