// A certificate, a menu, a flyer, a poster, a sign and a business card come on their paper when no size was asked for
// (web/app/server/exec/design-draft.mjs paperOf). On TEST 2026-12-27 a certificate was drawn 1056 x 1108, a menu 816 x 1085 and a
// business card 336 x 292: no printer has such paper. No model.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { designOf } from '../web/app/imports/api/common/design/request.mjs'
import { designContext, fitDesignPlan } from '../web/app/server/exec/design-draft.mjs'

const NOW = new Date('2026-12-27T12:00:00Z')
const add = (id, text, x, y, width, height, style = {}, shape = 'rectangle') => ({ kind: 'add_nodes', count: 1, shape, ids: [id], ...(text && { text }), x, y, width, height, style: { backgroundColor: text ? 'transparent' : '#1b4332', borderWidth: 0, ...(text && { fontSize: 30, foregroundColor: '#111111' }), ...style } })
const pageOf = (width, height) => add('design-page', '', 0, 0, width, height, { backgroundColor: '#ffffff' })
const drawn = (operations) => applyPlanToJSON({ options: {}, nodes: [] }, { message: 'm', operations }, { requireMatches: false }).slate.nodes
function putRight(kind, words, operations) {
  const fixed = fitDesignPlan(operations, operations.map(({ ids }) => ids), drawn(operations), designContext(designOf([kind]), words, null, NOW))
  return Object.fromEntries(drawn(fixed ?? operations).map(({ options }) => [options.id, options]))
}
const size = ({ width, height }) => [width, height]
const sheet = (width, height) => [pageOf(width, height), add('head', 'Open late', width * 0.1, height * 0.05, width * 0.8, height * 0.12), add('foot', 'Come in', width * 0.1, height * 0.8, width * 0.8, height * 0.12)]

test('a page drawn off its paper goes onto it, with all its words on the page', () => {
  for (const [kind, drawnAt, paper] of [
    ['certificate', [1056, 1108], [1056, 816]], ['certificate', [1200, 1200], [1056, 816]], ['menu', [816, 1085], [816, 1056]], ['menu', [816, 1600], [816, 1056]],
    ['flyer', [1080, 1080], [816, 1056]], ['poster', [1080, 1920], [816, 1056]], ['sign', [900, 900], [816, 1056]], ['business card', [336, 292], [336, 192]], ['business card', [336, 216], [336, 192]],
  ]) {
    const at = putRight(kind, `make a ${kind}: open late, come in`, sheet(...drawnAt)), page = at['design-page'], said = `${kind} ${drawnAt}`
    assert.deepEqual(size(page), paper, said)
    for (const id of ['head', 'foot']) assert.ok(at[id].xPos >= page.xPos - 1 && at[id].yPos >= page.yPos - 1 && at[id].xPos + at[id].width <= page.xPos + page.width + 1 && at[id].yPos + at[id].height <= page.yPos + page.height + 1, `${said}: ${id}`)
  }
})

test('the other way up stays, a whole sheet of small ones too, and a size they gave is the one they get', () => {
  assert.deepEqual(size(putRight('certificate', 'make a certificate: open late, come in', sheet(816, 1056))['design-page']), [816, 1056])
  assert.deepEqual(size(putRight('menu', 'make a menu: open late, come in', sheet(1056, 816))['design-page']), [1056, 816])
  assert.deepEqual(size(putRight('menu', 'make a menu: open late, come in', sheet(794, 1123))['design-page']), [794, 1123])
  assert.deepEqual(size(putRight('business card', 'make business cards: open late, come in', sheet(816, 1056))['design-page']), [816, 1056])
  assert.deepEqual(size(putRight('flyer', 'make an A5 flyer: open late, come in', sheet(816, 1056))['design-page']), [559, 794])
  assert.deepEqual(size(putRight('flyer', 'make a square flyer: open late, come in', sheet(816, 1056))['design-page']), [1080, 1080])
})

test('what is made for a screen keeps the shape it was drawn in', () => {
  assert.deepEqual(size(putRight('post', 'make a post: open late, come in', sheet(1080, 1080))['design-page']), [1080, 1080])
})

test('on its paper the letters shrink no more than the page, and a frame still goes from edge to edge', () => {
  const at = putRight('certificate', 'make a certificate: Daniel Osei, signed', [pageOf(1056, 1108), add('frame', '', 40, 40, 976, 1028, { backgroundColor: 'transparent', borderWidth: 3, borderColor: '#14264a' }),
    add('sun', '', 60, 60, 900, 900, { backgroundColor: '#f3e2b8' }, 'ellipse'), add('name', 'Daniel Osei', 200, 400, 656, 124, { fontSize: 84 }), add('small', 'Signed', 628, 960, 300, 40, { fontSize: 18 })])
  const page = at['design-page'], k = 816 / 1108
  assert.ok(Math.abs(at.name.fontSize - 84 * k) <= 0.5 && Math.abs(at.small.fontSize - 18 * k) <= 0.5, `${at.name.fontSize} and ${at.small.fontSize}`)
  const [left, right] = [at.frame.xPos - page.xPos, page.xPos + page.width - at.frame.xPos - at.frame.width]
  assert.ok(left > 0 && left <= 40 && Math.abs(left - right) <= 1, `${left} and ${right}`)
  assert.equal(at.sun.width, at.sun.height, 'a circle stays round')
})

test('a star, a seal or a drawing keeps its proportions however large it is; a frame and a line follow the paper', () => {
  const from = { width: 1056, height: 1108 }
  for (const [shape, size, x] of [['star', 896, 80], ['star', 1056, 0], ['star', 1100, -22], ['hexagon', 940, 58], ['ellipse', 1056, 0], ['ellipse', 1090, -17]]) {
    const at = putRight('certificate', 'make a certificate: Daniel Osei, signed', [pageOf(from.width, from.height), add('seal', '', x, 100, size, size, { backgroundColor: '#f3e2b8' }, shape),
      add('line', '', 60, 900, 936, 3), add('name', 'Daniel Osei', 200, 400, 656, 124, { fontSize: 84 }), add('small', 'Signed', 628, 960, 300, 40, { fontSize: 18 })])
    const page = at['design-page'], { seal, line } = at
    assert.deepEqual([page.width, page.height], [1056, 816])
    assert.ok(Math.abs(seal.width - seal.height) <= 1, `${shape} ${size}: ${seal.width} x ${seal.height}`)
    assert.ok(seal.xPos >= page.xPos - 1 && seal.yPos >= page.yPos - 1 && seal.xPos + seal.width <= page.xPos + page.width + 1 && seal.yPos + seal.height <= page.yPos + page.height + 1, `${shape} ${size} on the page`)
    assert.ok(line.width >= page.width * 0.85, `a line goes on from side to side: ${line.width}`)
  }
})

test('a shape drawn from a path of its own keeps its proportions too, whatever its older name says', () => {
  const operations = [pageOf(1080, 1080), add('leaf', '', 90, 90, 900, 900, { backgroundColor: '#f3e2b8' }), add('name', 'Open late', 200, 400, 656, 124, { fontSize: 84 })]
  for (const drawing of [{ vectorPath: 'M0 0 L100 0 L50 100 Z' }, { vectorPath: undefined, shape: 'M0 0 L100 0 L50 100 Z' }, { vectorPath: undefined, shape: { name: 'leaf', path: 'M0 0 L100 0 L50 100 Z' } }]) {
    const nodes = drawn(operations)
    Object.assign(nodes.find(({ options }) => options.id === 'leaf').options, drawing)
    const fixed = fitDesignPlan(operations, operations.map(({ ids }) => ids), nodes, designContext(designOf(['flyer']), 'make a flyer: open late', null, NOW))
    const leaf = drawn(fixed).find(({ options }) => options.id === 'leaf').options
    assert.ok(Math.abs(leaf.width - leaf.height) <= 1, `${JSON.stringify(drawing)}: ${leaf.width} x ${leaf.height}`)
  }
})
