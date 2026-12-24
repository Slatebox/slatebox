// Every page of every finished design, in every size, with the words it was drawn with and with somebody's own: nothing lies on a word,
// crosses an edge of color it cannot be read on, hangs off the page or came loose. And that the check itself sees each of these.
import assert from 'node:assert/strict'
import test from 'node:test'
import { loadContent } from 'slateboxjs/design'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { act } from '../web/app/imports/api/common/design/act.mjs'
import { gridOf, isPlain, stretchedTo } from '../web/app/imports/api/common/design/paint-grid.mjs'
import { boxOf, readPages } from '../web/app/imports/api/common/design/pages.mjs'
import { inkOf } from '../web/app/imports/api/common/design/room.mjs'
import { SIZES, pageChange } from '../web/app/imports/api/common/design/sizes.mjs'
import { starterNames } from '../web/app/imports/api/common/make/starters.mjs'
import { KINDS, SAID, allPairs, designOn, drawnAs, placeFaults } from './design-resized.mjs'
import { pageWords } from './design-starters-still.mjs'
import { wordFaults } from './make-pages.mjs'

await loadContent()
await pageWords()

let pages = 0
for (const kind of KINDS) for (const name of starterNames(kind)) test(`${name} as ${kind}: clean in all ${SIZES.length} sizes`, async () => {
  const bad = []
  for await (const { text, size, was, now, faults } of allPairs({ kinds: [kind], only: [name], everyPage: true })) {
    pages += 1
    assert.ok(now, `${was.name} “${text}” ${size.id}: ${faults}`)
    if (faults.length) bad.push(`${was.name} “${text.slice(0, 20)}” ${size.id}: ${faults.join('; ')}`)
  }
  assert.deepEqual(bad, [])
})
test('all of them were looked at', () => {
  assert.ok(SIZES.length >= 25 && KINDS.length >= 8, `${SIZES.length} sizes, ${KINDS.length} kinds`)
  assert.ok(pages > 9000, String(pages))
  for (const kind of KINDS) assert.ok(SAID[kind]?.length > 1, kind)
})

const svg = (marks, view = '0 0 100 100') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view}">${marks}</svg>`
const page = { id: 'p', text: '', sbRole: 'background', xPos: 0, yPos: 0, width: 1000, height: 1000, backgroundColor: '#ffffff', page: { v: 1, unit: 'px', w: 1000, h: 1000 }, pageName: 'Post' }
const drawing = (id, [x, y, width, height], marks) => ({ id, partName: id, text: '', pageId: 'p', xPos: x, yPos: y, width, height, backgroundColor: 'transparent', svgContent: svg(marks), artwork: { svg: svg(marks), fit: 'fill' } })
const line = (id, text, [x, y, width, height], fontSize, color) => ({ id, partName: id, text, pageId: 'p', xPos: x, yPos: y, width, height, fontSize, fontFamily: 'Inter', textXAlign: 'left', textYAlign: 'middle', backgroundColor: 'transparent', foregroundColor: color })
const read = (...parts) => { const nodes = [page, ...parts].map((options) => ({ options })); return { nodes, page: readPages(nodes)[0] } }
const faultsOf = (...parts) => { const { nodes, page: one } = read(...parts); return wordFaults(drawnAs(nodes, one)) }

test('the check sees a line that crosses an edge of color, and one that lies dark on dark', () => {
  const title = line('Title', 'Yard sale', [60, 60, 800, 160], 120, '#111111'), half = drawing('Half', [0, 500, 500, 500], '<rect width="100" height="100" fill="#1c1c1c"/>')
  assert.deepEqual(faultsOf(half, title, line('Day', 'Saturday, March 6', [40, 300, 500, 60], 36, '#111111')), [])
  assert.match(faultsOf(half, title, line('Day', 'Saturday, March 6, at 9 am', [350, 700, 600, 60], 36, '#111111')).join(), /Saturday.*cannot be read on #1c1c1c/)
  // (a color that can be read on both, still cut by the line between them)
  const gray = drawing('Half', [0, 500, 1000, 230], '<rect width="100" height="100" fill="#dddddd"/>')
  assert.match(faultsOf(gray, title, line('Day', 'Saturday, March 6, at 9 am', [60, 700, 600, 60], 36, '#111111')).join(), /Saturday.*across an edge of color/)
  assert.match(faultsOf(drawing('All', [0, 0, 1000, 1000], '<rect width="100" height="100" fill="#141414"/>'), title).join(), /Yard sale.*cannot be read/)
})
test('the check sees a thing come loose, a drawing that ends in a line, a band that no longer spans, and words at the edge', () => {
  const cup = '<circle cx="50" cy="50" r="49" fill="#225577"/>', band = '<rect width="100" height="100" fill="#cc4422"/>', words = line('Day', 'Saturday', [100, 60, 400, 60], 40, '#111111')
  const was = read(drawing('Band', [0, 800, 1000, 200], band), drawing('Cup', [300, 500, 300, 320], cup), words).page
  assert.deepEqual(placeFaults(was, was), [])
  const now = (...parts) => placeFaults(was, read(...parts).page).join('; ')
  assert.match(now(drawing('Band', [0, 800, 1000, 200], band), drawing('Cup', [300, 300, 300, 320], cup), words), /came loose/)
  assert.match(now(drawing('Band', [0, 700, 1000, 200], band), drawing('Cup', [300, 500, 300, 320], cup), words), /Band ends in a line inside the page \(bottom\)/)
  assert.match(now(drawing('Band', [0, 800, 700, 200], band), drawing('Cup', [300, 500, 300, 320], cup), words), /Band no longer reaches from side to side/)
  assert.match(now(drawing('Band', [0, 800, 1000, 200], band), drawing('Cup', [300, 500, 300, 320], cup), line('Day', 'Saturday', [0, 60, 400, 60], 40, '#111111')), /Saturday.* from the edge/)
})

test('what a drawing covers of its box, and the sides it is cut at', () => {
  const box = { width: 200, height: 200 }, of = (marks) => gridOf({ svg: svg(marks), fit: 'meet' }, box)
  const whole = of('<circle cx="50" cy="50" r="49.9" fill="#112233"/>'), cut = of('<circle cx="100" cy="50" r="40" fill="#112233"/>')
  assert.deepEqual(whole.ends, { left: false, right: false, top: false, bottom: false }, 'a round thing that only touches the sides')
  assert.deepEqual(cut.ends, { left: false, right: true, top: false, bottom: false })
  assert.ok(Math.abs(cut.ink.x - 0.6) < 0.03 && cut.ink.x + cut.ink.width === 1, JSON.stringify(cut.ink))
  // a line drawn off the side of it, and a wash of color too faint to hide anything
  assert.equal(of('<path d="M10 50H100" stroke="#000000" stroke-width="4" fill="none"/>').ends.right, true)
  const wash = of('<rect x="50" width="50" height="100" fill="#cc8800" fill-opacity="0.16"/><circle cx="75" cy="50" r="10" fill="#112233"/>')
  assert.equal(wash.ends.right, true)
  assert.equal(wash.at[wash.n * 28 + 30], null, 'words over it are read on the page')
})
test('a frame in another shape keeps its lines as far from every edge', () => {
  const frame = svg('<rect x="4" y="4" width="92" height="92" fill="none" stroke="#887744" stroke-width="1"/>')
  assert.ok(isPlain(frame) && !isPlain(svg('<path d="M0 0C1 2 3 4 5 6S7 8 9 1Z" fill="#111111"/>'.repeat(9))))
  const wide = stretchedTo({ svg: frame, fit: 'meet' }, { width: 500, height: 500 }, { width: 1500, height: 500 }, 1)
  assert.match(wide.svg, /viewBox="0 0 300 100"/)
  assert.match(wide.svg, /<rect x="4" y="4" width="292" height="92"|(?=.*x="4")(?=.*y="4")(?=.*width="292")(?=.*height="92")/)
})

test('one size after another on the same page: no word is cut or lost, and no panel is left over from a shape it had', async () => {
  for (const [name, kind] of [['reef-knot', 'invitation'], ['evening', 'invitation'], ['paper-shapes', 'post'], ['bunday', 'post']]) {
    const made = await designOn(kind, name, SAID[kind][1])
    let slate = { options: {}, nodes: made.nodes }, n = 0
    const id = made.pages[0].id
    for (const to of ['square', 'wide', 'story', 'letter-wide', 'post']) {
      const out = act('size', { page: pageChange(SIZES.find((one) => one.id === to)) }, { slate, target: { page: id }, newId: () => `${to}${n += 1}` })
      slate = applyPlanToJSON(slate, { message: 'Size', operations: out.ops }).slate
      const now = readPages(slate.nodes).find((one) => one.id === id), panels = now.parts.filter(({ partName }) => partName === 'Panel')
      assert.deepEqual(wordFaults(drawnAs(slate.nodes, now)), [], `${name} ${to}`)
      assert.ok(panels.length < 2, `${name} ${to}`)
      for (const panel of panels) { const b = boxOf(panel); assert.ok(b.height >= now.box.height - 1 || b.width >= now.box.width - 1, `${name} ${to}: the panel fits this shape`) }
    }
  }
})
test('small print stays large enough to read in a small size', async () => {
  const made = await designOn('invitation', 'toasted', SAID.invitation[1])
  for (const id of ['business-card-us', 'a6', 'story']) {
    const size = SIZES.find((one) => one.id === id), { ops } = act('size', { page: pageChange(size) }, { slate: { nodes: made.nodes }, target: { page: made.pages[0].id } })
    const now = readPages(applyPlanToJSON({ options: {}, nodes: structuredClone(made.nodes), associations: [] }, { message: 'Size', operations: ops }).slate.nodes)[0], words = now.parts.filter((o) => String(o.text ?? '').trim())
    const least = Math.min(...words.map((o) => o.fontSize)), was = Math.min(...made.pages[0].parts.filter((o) => String(o.text ?? '').trim()).map((o) => o.fontSize))
    assert.ok(least >= Math.min(8 * 0.5 * (96 / 72), was), `${id}: ${least}`)
    assert.ok(words.every((o) => inkOf(o).width > 0))
  }
})
