// A first slate's fill of several colors as text ("90-#031634-#2d579a": an angle, then its colors): every place that reads one
// outside the canvas shows what the canvas shows. All but one read it with the engine's olderFill; the PowerPoint builder, which
// imports nothing, has the one copy, and the same cases run against both here. The PDFs are looked at pixel by pixel.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/older-fills.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { infographicPptxBuilder, slateToEditablePptx } from '../web/app/imports/api/common/infographics/pptx-native.mjs'
import { fillOf } from '../web/app/imports/api/common/note-style.mjs'
import { contrastRatio, readableFloor } from '../web/app/imports/ui/components/presentations/presentationDim.mjs'
import { exportSlateFile } from '../web/app/server/common/slate-export.mjs'
import { slateSvg } from '../web/app/server/common/slate-export-svg.mjs'
import { slatePicture } from '../web/app/server/common/slate-picture.mjs'
import { readZip } from '../web/app/server/diagram-import/zip.mjs'
import { canvasShellBoard } from '../web/app/server/first-load/canvas-shell-board.mjs'
import { slateViewModel } from '../web/app/server/mcp/slate-view.mjs'
import { missing, openExportPage } from './lib/export-page.mjs'
import { browserSkip } from './lib/test-skips.mjs'

const need = createRequire(new URL('../web/app/package.json', import.meta.url)), sharp = need('sharp')
const { olderFill } = need('slateboxjs/operations')
const note = (backgroundColor, more) => ({ options: { id: 'n', text: '', xPos: 0, yPos: 0, width: 240, height: 160, shape: 'rectangle', vectorPath: 'rectangle', borderWidth: 0, backgroundColor, ...more }, relationships: { associations: [] } })
const slateOf = (backgroundColor, more) => ({ shareId: 's', options: { id: 's', name: 'Plan', isPublic: true, containerStyle: { backgroundColor: '#ffffff' } }, nodes: [note(backgroundColor, more)] })

// Every form in the tests and data of the app and the engine, and the odd ones a person or a program may have written.
const TAILS = ['#fff-#000', '#031634-#2D579A', '#ff0000-#00ff00-#0000ff', '#fff-#000:20-red', '#ff0000-#00ff00:20-#0000ff', 'rgb(1,2,3)-#fff', 'rgb(1, 2, 3)-rgb(10%, 20%, 30%)',
  '#ffffff-rgb(banana)', 'hsl(-10, 50%, 50%)-rgba(1,2,3,.5)', 'red:60-lime:20-blue:900', 'red-lime-blue:80-white', 'red:1.2.3-lime:-blue', '#fff', 'transparent']
const ODD = ['', '-', '--', '90', '90-', '-90-#fff-#000', '405-#fff-#000', '12.5-#fff-#000', ' 90 -#fff-#000', '1e3-#fff-#000', '#fff--#000', 'none', 'rgba(1,2,3,.5)', 'color(display-p3 1 0 0)',
  `90-${'rgba(10,20,30,0.5)-'.repeat(6)}#fff`, `${'a'.repeat(97)}-b`, `${'a'.repeat(96)}-b`, 'rgb(1,2-3', 'red)-(blue']

test('the PowerPoint builder\'s own copy reads every fill as the engine does, at every angle', () => {
  const copy = infographicPptxBuilder().olderFill, same = (fill) => assert.deepEqual(copy(fill), olderFill(fill), JSON.stringify(fill))
  for (const tail of TAILS) { same(tail); for (let angle = 0; angle < 360; angle += 1) same(`${angle}-${tail}`) }
  for (const fill of ODD) same(fill)
  // (that they agree says nothing if neither reads an angle)
  assert.deepEqual(copy('90-#fff-#000'), { angle: 270, stops: [{ offset: 0, color: '#fff' }, { offset: 1, color: '#000' }] })
})

test('PowerPoint: from the bottom up at 90, from left to right without an angle, each color where it says', () => {
  const slide = (fill) => readZip(Buffer.from(slateToEditablePptx(slateOf(fill), { frame: { x: 0, y: 0, width: 240, height: 160 }, title: 'Plan', date: new Date(0) }).bytes)).get('ppt/slides/slide1.xml')().toString('utf8')
  const drawn = (fill) => { const [, stops, angle] = /<a:gradFill rotWithShape="1"><a:gsLst>(.*?)<\/a:gsLst><a:lin ang="(\d+)"/.exec(slide(fill)) ?? []; return [Number(angle) / 60000, ...[...(stops ?? '').matchAll(/<a:gs pos="(\d+)"><a:srgbClr val="(\w+)"/g)].map(([, at, color]) => `${color} ${at / 1000}`)] }
  assert.deepEqual(drawn('90-#ff0000-#0000ff'), [270, 'FF0000 0', '0000FF 100'])
  assert.deepEqual(drawn('#ff0000-#0000ff'), [0, 'FF0000 0', '0000FF 100'])
  assert.deepEqual(drawn('45-#ff0000-#00ff00:20-#0000ff'), [315, 'FF0000 0', '00FF00 20', '0000FF 100'])
  assert.match(slide('90-#ff0000'), /<a:solidFill><a:srgbClr val="FF0000"\/>/, 'one color is a plain fill')
  assert.match(slide('#ff0000'), /<a:solidFill><a:srgbClr val="FF0000"\/>/)
})

test('the picture an agent gets of the slate has its angle and all its colors', async () => {
  const seen = (fill) => slateViewModel(slateOf(fill), { own: true }).nodes[0].gradient
  assert.deepEqual(seen('90-#ff0000-#0000ff'), { type: 'linear', angle: 270, stops: [{ offset: 0, color: '#ff0000' }, { offset: 1, color: '#0000ff' }] })
  assert.deepEqual(seen('#ff0000-#00ff00:20-#0000ff').stops.map(({ offset }) => offset), [0, 0.2, 1])
  assert.ok(!seen('#ff0000') && !seen('90-#ff0000'))
  const plain = (fill, own) => slateViewModel(slateOf(fill), { own }).nodes[0].fill
  assert.deepEqual([plain('90-#ff0000', true), plain('#ff0000', true), plain('none', true)], ['#ff0000', '#ff0000', 'none'], 'one color is a plain fill')
  assert.equal(plain('90-#ff0000-#0000ff', false), '#ff0000', 'where no gradient is drawn, its first color')
  assert.match(slateSvg(await slatePicture(slateOf('90-#ff0000-#0000ff'))), /<linearGradient id="[^"]*" x1="0.5" y1="1" x2="0.5" y2="0"><stop offset="0" stop-color="#ff0000"\/><stop offset="1" stop-color="#0000ff"\/>/)
  assert.ok(!JSON.stringify(seen('90-url(https://evil.example/x)-#ff0000') ?? null).includes('evil'), 'a color that is none is left out')
})

test('the first picture of a public slate, the style bar and the dimming in a presentation know its colors', () => {
  const first = (fill) => canvasShellBoard(slateOf(fill, { text: 'Plan' })).notes[0].fill
  assert.deepEqual(['90-#031634-#2d579a', '#031634-#2d579a', '#031634', 'none'].map(first), ['#031634', '#031634', '#031634', 'transparent'])
  assert.deepEqual(fillOf({ backgroundColor: '90-#aaaaaa-#bbbbbb' }), { colours: ['#aaaaaa', '#bbbbbb'], colour: '#bbbbbb' })
  assert.deepEqual(fillOf({ backgroundColor: 'rgb(1,2,3)-rgb(200,100,50):80' }).colour, '#c86432')
  // white words on a dark fill: how far the note may fade depends on that fill, not on the white slate under it
  const words = { text: 'Plan', fontColor: '#ffffff' }, floor = (backgroundColor) => readableFloor({ ...words, backgroundColor }, '#ffffff')
  assert.ok(contrastRatio('#ffffff', '#031634') > 10 && floor('#031634') > 0.3)
  assert.equal(floor('90-#031634-#2d579a'), floor('#031634'))
  assert.equal(floor('#031634-#2d579a'), floor('#031634'))
})

/** The one picture of a PDF's page, and the note's colors in it: at its bottom, middle and top. */
async function inPdf(bytes) {
  const { PDFDocument, PDFName, PDFRawStream, decodePDFRawStream } = need('pdf-lib'), found = []
  for (const [, one] of (await PDFDocument.load(bytes)).context.enumerateIndirectObjects()) {
    if (!(one instanceof PDFRawStream)) continue
    const of = (key) => one.dict.get(PDFName.of(key))
    if (String(of('Subtype')) !== '/Image' || !String(of('ColorSpace')).includes('RGB')) continue
    found.push(String(of('Filter')).includes('DCT') ? sharp(Buffer.from(one.contents))
      : sharp(Buffer.from(decodePDFRawStream(one).decode()), { raw: { width: of('Width').asNumber(), height: of('Height').asNumber(), channels: 3 } }))
  }
  assert.equal(found.length, 1, 'one page, one picture')
  const { data, info } = await found[0].removeAlpha().raw().toBuffer({ resolveWithObject: true })
  const at = (x, y) => [...data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3)], white = (rgb) => rgb.every((v) => v > 246)
  let left = info.width, right = -1, top = info.height, bottom = -1
  for (let y = 0; y < info.height; y += 1) for (let x = 0; x < info.width; x += 1) if (!white(at(x, y))) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y) }
  assert.ok(right - left > 100 && bottom - top > 60, `the note is on the page (${[left, top, right, bottom]})`)
  const x = Math.round((left + right) / 2), down = (share) => at(x, Math.round(top + (bottom - top) * share))
  return { bottom: down(0.95), middle: down(0.5), top: down(0.05) }
}
function risesFromRedToBlue({ bottom, middle, top }, what) {
  const said = `${what}: ${JSON.stringify({ bottom, middle, top })}`
  assert.ok(bottom[0] > 220 && bottom[2] < 40, said)
  assert.ok(middle.every((v, i) => (i === 1 ? v < 25 : Math.abs(v - 128) < 20)), said)
  assert.ok(top[2] > 220 && top[0] < 40, said)
}

test('the PDF an agent gets, made on the server, is drawn as the canvas draws it', async () => {
  const { bytes } = await exportSlateFile(await slatePicture(slateOf('90-#ff0000-#0000ff')), { format: 'pdf' })
  risesFromRedToBlue(await inPdf(bytes), 'the server\'s PDF')
})

test('the PDF a person downloads in the Export dialog too: the canvas draws it, so this proves the engine\'s half', { skip: browserSkip(missing), timeout: 120000 }, async (t) => {
  const site = await openExportPage()
  t.after(() => site.close())
  const tab = await site.page()
  await tab.evaluate((slate) => window.openSlate({ slate, boards: {}, row: null }), slateOf('90-#ff0000-#0000ff'))
  const [saved] = await Promise.all([tab.waitForEvent('download', { timeout: 60000 }), tab.locator('[data-export-pdf]').click()])
  risesFromRedToBlue(await inPdf(readFileSync(await saved.path())), 'the dialog\'s PDF')
})
