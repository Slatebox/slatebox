// A slate's SVG for its hosted link (server/common/hosted-drawing.mjs): a note's drawing that is more than a slate can draw
// at once is left out, the answer says so, and everything else is there.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { sanitizeExportSvg } from '../web/app/imports/api/common/export-svg-sanitize.mjs'
import { hostedDrawing } from '../web/app/server/common/hosted-drawing.mjs'
import { OVER, UNDER } from './drawing-samples.mjs'

const slate = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600"><rect data-background="" width="900" height="600" fill="#fff"/><g class="viewport">${inner}</g></svg>`
const inside = (svg, id) => svg.replace(/^<svg[^>]*>|<\/svg>$/g, '').replace(/"(#?)s"/g, `"$1s${id}"`)
const note = (id, drawing) => `<g data-node-id="${id}"><rect width="9" height="9"/>${inside(drawing, id)}</g>`
const LEFT = "can't be read, so"

test("a hosted slate leaves out the note's drawing that is too much, says so, and keeps the rest", async () => {
  const [before, after] = [note('a', UNDER), '<g data-node-id="c"><text>Later &amp; more</text></g><path d="M0 0h9"/>']
  const { svg, left } = await hostedDrawing(slate(before + note('b', OVER) + after))
  assert.equal(svg, sanitizeExportSvg(slate(before + after)).svg)
  assert.equal(left, "1 drawing can't be read, so it is left out; everything else is kept. It is more than a slate can draw at once.")
})

test('an ordinary slate is hosted as it was, however many notes it has', async () => {
  const tiles = (id) => `<defs><pattern id="p${id}" width="9" height="9">${'<rect width="1" height="1"/>'.repeat(100)}</pattern></defs>${`<rect width="9" height="9" fill="url(#p${id})"/>`.repeat(200)}`
  const whole = slate(Array.from({ length: 60 }, (_, i) => `<g data-node-id="n${i}">${tiles(i)}</g>`).join(''))
  assert.deepEqual(await hostedDrawing(whole), { svg: sanitizeExportSvg(whole).svg })
})

test('what one note uses of another counts too', async () => {
  const [, words, uses] = /(<text[^]*<\/text>)([^]*)<\/svg>/.exec(OVER)
  const each = uses.replace(/<use[^>]*>/g, (use) => `<g data-node-id="b">${use}</g>`)
  const { svg, left } = await hostedDrawing(slate(`<g data-node-id="a">${words}</g>${each}`))
  assert.match(left, new RegExp(LEFT))
  assert.doesNotMatch(svg, /<use|word/)
  const few = slate(`<g data-node-id="a">${words}</g>${each.slice(0, each.length / 2 - (each.length / 2) % (each.length / 100))}`)
  assert.equal((await hostedDrawing(few)).left, undefined)
})

test('a file that names no notes is one drawing: too much, it keeps only its size', async () => {
  const { svg, left } = await hostedDrawing(OVER)
  assert.match(svg, /<svg [^>]*viewBox="0 0 90 90"[^>]*><\/svg>$/)
  assert.match(left, new RegExp(LEFT))
  assert.equal(sanitizeExportSvg(svg).svg.length > 0, true)
  assert.equal((await hostedDrawing(UNDER)).left, undefined)
})

test('source: the hosted link is made of it, and the page shows what was left out', () => {
  const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
  assert.match(read('server/methods/cloudLinks.js'), /const hosted = await hostedDrawing\(imgData\)\n\s+imgBuffer = hosted\.svg\n\s+left = hosted\.left/)
  assert.match(read('server/methods/cloudLinks.js'), /return \{ slateImageUrl, \.\.\.\(left && \{ left \}\) \}/)
  assert.match(read('imports/ui/components/slate/SlateExport.jsx'), /'Copied the hosted link\.', missingPicturesWords\(pictures\.missing\), urlDetails\.left\]/)
})
