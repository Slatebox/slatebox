// A line on a design is as thin as it was drawn (web/app/server/exec/design-draft.mjs fitDesignPlan). On TEST 2026-12-27 the lines
// under a resume's headings and on a price list were bars 20 thick, over the words beside them: putting a page right raised every
// note to the least size notes had before 3D. No model.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { loadKernel, solidEngine } from 'slateboxjs/solid'
import { designOf } from '../web/app/imports/api/common/design/request.mjs'
import { renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { pictureOf, pixelsOf } from '../web/app/server/design/picture.mjs'
import { createCanvasConversation, sessionPrincipal } from '../web/app/server/exec/conversation.mjs'
import { designContext, fitDesignPlan } from '../web/app/server/exec/design-draft.mjs'
import { EXEC_LIMITS } from '../web/app/server/exec/limits.mjs'
import { makeExecWorld } from './exec-test-world.mjs'

const wasm = readFileSync(new URL('../web/app/private/solid/manifold.wasm', import.meta.url))
const ASK = 'make me a flyer about Jordan Blake, store manager', NOW = new Date('2026-12-27T12:00:00Z')
const add = (id, text, x, y, width, height, style = {}) => ({ kind: 'add_nodes', count: 1, shape: 'rectangle', ids: [id], ...(text && { text }), x, y, width, height, style: { backgroundColor: text ? 'transparent' : '#1b4332', borderWidth: 0, ...(text && { fontSize: 24, foregroundColor: '#111111' }), ...style } })
const pageOf = (width = 816, height = 1056) => add('design-page', '', 0, 0, width, height, { backgroundColor: '#ffffff' })
const drawn = (operations) => applyPlanToJSON({ options: {}, nodes: [] }, { message: 'm', operations }, { requireMatches: false }).slate.nodes
function putRight(operations) {
  const fixed = fitDesignPlan(operations, operations.map(({ ids }) => ids), drawn(operations), designContext(designOf(['flyer']), 'make a flyer about Jordan Blake', null, NOW))
  return Object.fromEntries(drawn(fixed ?? operations).map(({ options }) => [options.id, options]))
}
// 3D on or off, as the server's own switch says it, for one test
const with3D = (t, on) => { const was = process.env.SLATEBOX_3D; process.env.SLATEBOX_3D = on ? '1' : '0'; t.after(() => { if (was === undefined) delete process.env.SLATEBOX_3D; else process.env.SLATEBOX_3D = was }) }

test('lines across and down a page, and a small dot, keep the size they were drawn at', (t) => {
  with3D(t, true)
  const sizes = { across: [696, 2], thicker: [696, 6], down: [3, 500], dot: [8, 8] }
  const at = putRight([pageOf(), add('name', 'Jordan Blake', 60, 60, 600, 60), ...Object.entries(sizes).map(([id, size], i) => add(id, '', 60, 200 + i * 40, ...size))])
  for (const [id, size] of Object.entries(sizes)) assert.deepEqual([at[id].width, at[id].height], size, id)
})

test('a line gets thinner with a page that takes its size, and never too thin to be stored', (t) => {
  with3D(t, true)
  // (drawn at twice the size of Letter)
  const at = putRight([pageOf(1632, 2112), add('name', 'Jordan Blake', 120, 120, 1200, 120, { fontSize: 72 }), add('eight', '', 120, 400, 1392, 8), add('two', '', 120, 600, 1392, 2)])
  assert.equal(at['design-page'].width, 816)
  assert.deepEqual([at.eight.height, at.two.height], [4, 2])
})

test('with 3D off no note is under 20, which is all such a server takes', (t) => {
  with3D(t, false)
  const at = putRight([pageOf(1632, 2112), add('name', 'Jordan Blake', 120, 120, 1200, 120, { fontSize: 72 }), add('line', '', 120, 400, 1392, 20)])
  assert.equal(at.line.height, 20)
})

test('a frame of four thin sides keeps them, and small words are given the room they had', (t) => {
  with3D(t, true)
  const sides = { top: [40, 40, 736, 3], foot: [40, 1013, 736, 3], left: [40, 40, 3, 976], right: [773, 40, 3, 976] }
  const at = putRight([pageOf(), add('name', 'Jordan Blake', 60, 60, 600, 60), add('small', 'No. 7', 60, 400, 200, 14, { fontSize: 14 }), ...Object.entries(sides).map(([id, box]) => add(id, '', ...box))])
  for (const [id, box] of Object.entries(sides)) assert.deepEqual([at[id].xPos, at[id].yPos, at[id].width, at[id].height], box, id)
  assert.equal(at.small.height, 20, 'a note with words is never lower than 20')
})

test('words over a thin line keep the color that is read on the page: dark on a light page, light on a dark one', (t) => {
  with3D(t, true)
  const [dark, light] = ['#111111', '#ffffff'], ink = (ground, line, color, box = [60, 446, 696, 3]) => putRight([
    pageOf(816, 1056), add('name', 'Jordan Blake', 60, 60, 600, 60, { foregroundColor: ground === light ? dark : light }), add('line', '', ...box, { backgroundColor: line }),
    add('words', 'Open house', 200, 400, 416, 96, { fontSize: 40, foregroundColor: color }),
  ].map((op) => (op.ids[0] === 'design-page' ? { ...op, style: { ...op.style, backgroundColor: ground } } : op))).words.foregroundColor
  for (const box of [[60, 446, 696, 3], [60, 444, 696, 8], [406, 200, 4, 600]]) {
    assert.equal(ink(light, dark, dark, box), dark, `dark words over a dark line ${box}`)
    assert.equal(ink(dark, light, light, box), light, `light words over a light line ${box}`)
    // (words nobody could read on the page are mended by the page, never by the line)
    assert.equal(ink(light, dark, light, box), '#141414', `light words on a light page ${box}`)
    assert.equal(ink(dark, light, dark, box), light, `dark words on a dark page ${box}`)
  }
  // a band as high as the words is what they stand on
  assert.equal(ink(light, dark, dark, [60, 410, 696, 76]), light)
  assert.equal(ink(dark, light, light, [60, 410, 696, 76]), '#141414')
})

test('a line 2 thick is drawn on the picture, and can be a part in 3D', async (t) => {
  with3D(t, true)
  const notes = [pageOf(), add('across', '', 60, 200, 696, 2), add('down', '', 60, 300, 2, 400)], nodes = drawn(notes)
  const { data, width } = await pixelsOf(await (await pictureOf(notes, { width: 816, height: 1056 }))({ width: 816 }))
  const dark = (x, y) => data[(y * width + x) * 3] < 90
  assert.deepEqual([197, 200, 201, 204].map((y) => dark(400, y)), [false, true, true, false], 'across')
  assert.deepEqual([57, 60, 61, 64].map((x) => dark(x, 500)), [false, true, true, false], 'down')
  const engine = solidEngine({ kernel: () => loadKernel(wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength)) })
  const answer = await engine.write({ slate: { options: { space3d: { v: 1, mmPerUnit: 0.1, thickness: 20 } }, nodes }, format: 'stl', name: 'page' })
  assert.ok(answer.bytes?.length > 84, JSON.stringify(answer.issues ?? answer).slice(0, 300))
})

test('asked in the chat, a thin line under a heading is previewed thin and off the words, and kept as it was shown', async (t) => {
  with3D(t, true)
  const world = makeExecWorld({ limits: { ...EXEC_LIMITS, cpuMs: 1500, wallMs: 8000, killGraceMs: 2000 } })
  t.after(() => world.close())
  const tool = (({ name, description, inputSchema }) => ({ name, description, parameters: inputSchema }))(renderExecTool(world.exec.manifest).exec)
  const conversation = createCanvasConversation({ registry: world.registry, gate: world.exec.gate, service: world.exec.service, manifest: world.exec.manifest, tool })
  const operations = [pageOf(), add('name', 'Jordan Blake', 60, 60, 600, 60), add('line', '', 60, 190, 696, 2), add('heading', 'Experience', 60, 196, 400, 46), add('job', 'Store manager', 60, 260, 600, 46)]
  // (first with a line 1 high, which no slate takes: it is refused by its number and drawn again)
  const told = []
  const model = async (turn) => { told.push(JSON.stringify(turn)); const drew = told.length > 1 ? operations : operations.map((op) => (op.ids[0] === 'line' ? { ...op, height: 1 } : op)); return { toolCall: { name: 'exec', arguments: { intent: 'Draw', design: ['flyer'], code: `return await slatebox.slates.applyOperations({shareId:"demo", expectedRevision:0, plan:${JSON.stringify({ message: 'Drew it', operations: drew })}})` } }, rejected: () => {} } }
  const preview = await conversation.preview({ principal: sessionPrincipal('owner', 'conn-1'), shareId: 'demo', board: structuredClone(world.slate('demo')), message: ASK, id: 'B'.repeat(17), useAI: true, model })
  const at = Object.fromEntries(preview.canvas.nodes.map(({ options }) => [options.id, options])), line = at.line
  assert.equal(told.length, 2)
  assert.match(told[1], /height must be a number from 2 to 5000/)
  assert.equal(line.height, 2)
  assert.ok(line.yPos + line.height <= at.heading.yPos, 'the line ends above the heading')
  // what the person saw is what is stored
  await conversation.keep({ principal: sessionPrincipal('owner', 'conn-1'), writes: preview.writes, execId: preview.execId ?? preview.id })
  const kept = Object.fromEntries(world.slate('demo').nodes.map(({ options }) => [options.id, options]))
  for (const id of Object.keys(at)) assert.deepEqual(['xPos', 'yPos', 'width', 'height'].map((key) => kept[id]?.[key]), ['xPos', 'yPos', 'width', 'height'].map((key) => at[id][key]), id)
})
