// The words of a presentation's steps in its PDF (api/common/export-words.mjs): over each page, with the step framed below
// them, where the slate does not say them itself. The person's download and the agent's file alike.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/pdf-step-words.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import sharp from 'sharp'
import { PDFDocument, PDFName } from 'pdf-lib'
import { wordsOnPage } from '../web/app/imports/api/common/export-words.mjs'
import { exportDeckFile } from '../web/app/server/common/slate-export.mjs'
import { renderSvgToPng } from '../web/app/server/common/render-svg.mjs'
import { makeDeckFile } from '../web/app/server/actions/presentations.mjs'
import { slidePage } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { deckPdfBytes, deckPptxBytes, presentationSteps } from '../web/app/imports/ui/components/slate/slatePdf.js'
import { pdfOfPages, picturesToPdf } from '../web/app/imports/api/common/export-pdf.mjs'
import { readPdf } from './pdf-words-read.mjs'

const note = (id, x, text) => ({ options: { id, text, xPos: x, yPos: 0, width: 200, height: 80, backgroundColor: '#ffffff', foregroundColor: '#000000', fontSize: 16 }, relationships: { associations: [] } })
const slate = () => ({ _id: 's1', shareId: 'abc', userId: 'u', options: { name: 'Bees', containerStyle: { backgroundColor: '#ffffff' } }, nodes: [note('a', 0, 'Bees'), note('b', 400, 'Hives')] })
const talk = (more = {}) => ({ _id: 'p', userId: 'u', name: 'Bees', stepWords: true, viewpoints: [{ nodeIds: ['a'], narrative: 'Bees feed the orchard', duration: 4000 }, { nodeIds: ['b'], duration: 4000 }], ...more })
/** How many pictures are on each page: the step's, and its words'. */
const pictures = async (bytes) => (await PDFDocument.load(bytes)).getPages().map((page) => page.node.Resources().lookup(PDFName.of('XObject')).keys().length)
const drawn = []
// raw: the sheet that is only read, to see which words show; it is on no page, and drawn as the server draws it
const sheets = () => drawn.filter(({ raw }) => !raw)
const render = async (svg, options = {}) => {
  const raw = options.raw === true
  const { width, height } = /width="(?<width>[\d.]+)" height="(?<height>[\d.]+)"/.exec(svg).groups
  drawn.push({ svg, width: +width, height: +height, raw })
  if (raw) return renderSvgToPng(svg, options)
  return { png: await sharp({ create: { width: Math.round(+width), height: Math.round(+height), channels: 3, background: '#fff' } }).jpeg().toBuffer(), width: +width, height: +height }
}

test('no words, no panel; long ones get smaller and none is lost, also without spaces and in any script', () => {
  assert.equal(wordsOnPage('  '), null)
  const short = wordsOnPage('Bees feed the orchard')
  assert.deepEqual([short.lines, short.size], [['Bees feed the orchard'], 32])
  assert.ok(short.place.x > 0 && short.place.x + short.place.width < 960 && short.over > short.height)
  for (const text of ['We sell bread. '.repeat(30).trim(), 'x'.repeat(400), '\u8702\u306f\u679c\u6a39\u5712'.repeat(40), 'One line\nand another']) {
    const made = wordsOnPage(text)
    assert.equal(made.lines.join('').replace(/\s/g, ''), text.replace(/\s/g, ''))
    assert.ok(made.over < 1080 / 2, 'the step keeps at least half of its page')
  }
})

test('the step stands below its words on the page', () => {
  const step = { box: { x: 0, y: 0, width: 400, height: 300 }, camera: { fill: 0.86 } }, { over } = wordsOnPage('Bees feed the orchard. '.repeat(12))
  const page = slidePage(step, null, { over })
  assert.ok((0 - page.frame.y) / page.frame.height * 1080 >= over - 1, 'its top is under them')
  assert.deepEqual(slidePage(step), slidePage(step, null, { over: 0 }))
})

test('an agent\'s PDF says what a person reads over the stage: a step\'s words, and nothing where there are none', async () => {
  drawn.length = 0
  const made = await makeDeckFile({ userId: 'u' }, { renderSvgToPng: render }, slate(), talk(), 'pdf', Date.now() + 60000)
  assert.deepEqual(await pictures(made.bytes), [2, 1])
  assert.equal(sheets().length, 3)
  const panel = drawn.find(({ width }) => width === 1800)
  assert.match(panel.svg, /data-note="words"/)
  assert.deepEqual(made.warnings.filter((line) => /words/i.test(line)), [])
  for (const [why, row] of Object.entries({
    'published before its words were shown': talk({ stepWords: undefined }),
    'its owner turned the words off': talk({ showNarrative: false }),
  })) assert.deepEqual(await pictures((await makeDeckFile({ userId: 'u' }, { renderSvgToPng: render }, slate(), row, 'pdf', Date.now() + 60000)).bytes), [1, 1], why)
  // a style writes them on the slate, which the page shows
  const { slate: worn, deck } = wearStyle(slate(), { id: 'neon' }, { name: 'Bees', direction: { style: 'neon', steps: [{ layout: 'group', nodeIds: ['a', 'b'], caption: 'What the bees do for us' }] } })
  const styled = await makeDeckFile({ userId: 'u' }, { renderSvgToPng: render }, { ...worn, _id: 's1', shareId: 'abc' }, talk({ style: { id: 'neon' }, deck, viewpoints: deck.steps }), 'pdf', Date.now() + 60000)
  assert.ok((await pictures(styled.bytes)).every((count) => count === 1))
  // PowerPoint has them as text already
  drawn.length = 0
  await exportDeckFile({ nodes: [{ id: 'a', x: 0, y: 0, w: 200, h: 80, shape: 'rectangle', text: '' }], lines: [], background: '#ffffff' }, [{ box: null, fill: 0.86, hide: [], caption: 'x', over: 'x' }], { format: 'pptx', render })
  assert.equal(sheets().length, 1)
})

test('so does the PDF a person downloads', async (t) => {
  const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#fff' } }).png().toBuffer(), written = []
  const was = globalThis.document
  t.after(() => { globalThis.document = was })
  globalThis.document = { querySelectorAll: () => [], querySelector: () => null, createElement: () => ({ getContext: () => ({ scale() {}, fillRect() {}, fillText: (text) => written.push(text) }), toBlob: (done) => done(new Blob([png])) }) }
  // (it tells its bounds; its picture is the engine's own, for no page draws one here)
  const bounds = () => { let asked = 0; return { get svg() { asked += 1; return asked === 1 ? () => '<svg viewBox="-40 -40 680 160" width="680" height="160"></svg>' : undefined } } }
  const engine = () => Object.assign(bounds(), { png: async () => new Blob([png]), nodes: { allNodes: [{ id: 'a' }, { id: 'b' }] } })
  const stepsOf = (own, published = null) => presentationSteps({ shareId: 'abc', slateJSON: slate(), call: async (_name, { asPublished }) => (asPublished ? { presentation: published } : { presentations: own }) })
  // (the server says of their own nothing about words: a person's own deck shows them)
  const own = await stepsOf([talk({ stepWords: undefined })])
  assert.deepEqual(own.map(({ over }) => over), ['Bees feed the orchard', ''])
  assert.deepEqual(await pictures((await deckPdfBytes(engine(), own)).bytes), [2, 1])
  assert.deepEqual(written, ['Bees feed the orchard'])
  await deckPptxBytes(engine(), own); assert.equal(written.length, 1, 'PowerPoint writes them as text')
  for (const [row, over] of [[talk({ stepWords: undefined }), ''], [talk(), 'Bees feed the orchard'], [talk({ showNarrative: false }), '']]) assert.equal((await stepsOf([], row))[0].over, over)
})

test('the words over a step can be selected and searched like the slate\'s, and what they cover is not in the file', async () => {
  const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#fff' } }).png().toBuffer()
  const { place, says, lines } = wordsOnPage('Bees feed the orchard. '.repeat(8))
  assert.deepEqual(says.map(({ text }) => text), lines)
  for (const { x, y, width, height } of says) assert.ok(x >= place.x && x + width <= place.x + place.width && y >= place.y && y + height <= place.y + place.height, 'on the panel')
  const word = (text, x, y, more = {}) => ({ text, x, y, width: 40, height: 12, ...more })
  const page = { size: [960, 540], png, panel: { png, place, says },
    words: [word('Covered', 400, place.y + 4), word('Turned', 470, place.y + 40, { angle: -90 }), word('Below', 400, place.y + place.height + 30), word('Beside', 10, place.y + 4)],
    links: [{ url: 'https://under.example', x: 400, y: place.y + 4, width: 40, height: 12 }, { url: 'https://seen.example', x: 400, y: 300, width: 40, height: 12 }] }
  const [read] = await readPdf(await picturesToPdf([page]))
  assert.deepEqual(read.runs.map(({ text }) => text), [...lines, 'Below', 'Beside'])
  assert.deepEqual(read.links.map(({ url }) => url), ['https://seen.example'])
  assert.deepEqual(await pictures(await picturesToPdf([page])), [2])
  // where words cannot be written the file has both pictures, and says it is bare
  const bad = { ...page, panel: { png, place, get says() { throw new Error('no words') } } }
  await assert.rejects(picturesToPdf([bad]))
  const bare = await pdfOfPages([{ ...page, words: [{ ...word('x', 1, 1), get text() { throw new Error('no words') } }] }])
  assert.equal(bare.bare, true); assert.deepEqual(await pictures(bare.bytes), [2]); assert.equal((await readPdf(bare.bytes))[0].text, '')
})

test('the agent\'s file and the person\'s say a step\'s words in letters', async (t) => {
  const made = await makeDeckFile({ userId: 'u' }, { renderSvgToPng: render }, slate(), talk(), 'pdf', Date.now() + 60000)
  const said = (await readPdf(made.bytes)).map((page) => page.text)
  assert.ok(said[0].startsWith('Bees feed the orchard'), said[0]); assert.ok(!said[1].includes('orchard'))
  const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#fff' } }).png().toBuffer(), was = globalThis.document
  t.after(() => { globalThis.document = was })
  globalThis.document = { querySelectorAll: () => [], querySelector: () => null, createElement: () => ({ getContext: () => ({ scale() {}, fillRect() {}, fillText() {} }), toBlob: (done) => done(new Blob([png])) }) }
  let asked = 0
  const engine = { get svg() { asked += 1; return asked === 1 ? () => '<svg viewBox="-40 -40 680 160" width="680" height="160"></svg>' : undefined }, png: async () => new Blob([png]), nodes: { allNodes: [{ id: 'a' }, { id: 'b' }] } }
  const steps = await presentationSteps({ shareId: 'abc', slateJSON: slate(), call: async () => ({ presentations: [talk()] }) })
  assert.ok((await readPdf((await deckPdfBytes(engine, steps)).bytes))[0].text.startsWith('Bees feed the orchard'))
})
