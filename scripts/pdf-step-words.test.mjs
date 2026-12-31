// The words of a presentation's steps in its PDF (api/common/export-words.mjs): on a strip of their own above each step's
// picture, where the page does not say them itself. The person's download and the agent's file alike.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/pdf-step-words.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import sharp from 'sharp'
import { PDFDocument, PDFName, decodePDFRawStream } from 'pdf-lib'
import { wordedPages, wordsAfter, wordsOnPage, wordsOver } from '../web/app/imports/api/common/export-words.mjs'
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
  assert.deepEqual(short.place, { x: 0, y: 0, width: 960, height: short.over / 2 }, 'a strip as wide as the page')
  const look = (ground) => { const { paper, ink } = wordsOnPage('Bees', ground); return [paper, ink] }
  assert.deepEqual([look('#14213D'), look('#FFFDF5'), look('90-#1e3a8a-#7c3aed'), look(undefined)], [['#14213d', '#ffffff'], ['#fffdf5', '#1f2328'], ['#ffffff', '#1f2328'], ['#ffffff', '#1f2328']], 'in the slate\'s color, in letters that are read on it')
  for (const text of ['We sell bread. '.repeat(30).trim(), 'x'.repeat(400), '\u8702\u306f\u679c\u6a39\u5712'.repeat(40), 'One line\nand another']) {
    const made = wordsOnPage(text)
    assert.equal(made.lines.join('').replace(/\s/g, ''), text.replace(/\s/g, ''))
    assert.ok(made.over < 1080 / 2, 'the step keeps at least half of its page')
  }
})

const LONG = 'Bees feed the orchard. '.repeat(12).trim()
test('the picture stands below its words on the page, and shows all that the screen does, undistorted', () => {
  for (const camera of [{ fill: 0.86 }, { fill: 0.86, roll: 4 }]) for (const words of ['Bees', LONG]) {
    const step = { box: { x: 0, y: 0, width: 400, height: 300 }, camera }, { over, place: panel } = wordsOnPage(words), page = slidePage(step, null, { over }), screen = slidePage(step), { place, frame, bounds } = page
    assert.ok(place.y >= panel.y + panel.height, 'under them')
    assert.deepEqual([place.x, place.width, Math.round((place.y + place.height) * 100) / 100], [0, 960, 540])
    assert.ok(Math.abs(place.width / frame.width - place.height / frame.height) < 1e-9, 'as tall as it is wide')
    assert.ok(frame.y === screen.frame.y && frame.height === screen.frame.height && frame.x < screen.frame.x && frame.x + frame.width > screen.frame.x + screen.frame.width, 'nothing the screen shows is cut off')
    assert.ok(bounds.width >= frame.width && bounds.height >= frame.height && (!camera.roll || bounds.height > screen.bounds.height), 'a leaning one is drawn out to its corners')
  }
  const step = { box: { x: 0, y: 0, width: 400, height: 300 } }
  assert.deepEqual(slidePage(step), slidePage(step, null, { over: 0 }))
})

// 3,000 and 6,000 letters: sentences in paragraphs, one word without an end, and a script without spaces
const letters = (text) => text.replace(/[\s\u2026]/g, '')
const VERY_LONG = [3000, 6000].flatMap((count) => [Array.from({ length: count / 20 }, (_, i) => `Sentence ${i} of it.${i % 9 ? '' : '\n'}`).join(' '), 'x'.repeat(count), '\u8702\u306f\u679c\u6a39\u5712'.repeat(count / 5)])
test('words of 3,000 and 6,000 letters stop at half the page and go on on the pages behind it, none lost', () => {
  for (const text of VERY_LONG) {
    const said = wordsOnPage(text), after = wordsAfter(said), why = `${text.length} letters, ${text.slice(0, 9)}`
    assert.ok(said.over <= 1080 / 2, `${why}: a strip of ${said.over}`)
    const { place, frame } = slidePage({ box: { x: 0, y: 0, width: 400, height: 300 }, camera: { fill: 0.86 } }, null, { over: said.over })
    assert.ok(place.height >= 540 / 2 && Math.abs(place.width / frame.width - place.height / frame.height) < 1e-9, `${why}: the picture has the other half`)
    assert.ok(after.length >= 1 && after.length <= 6, `${why}: ${after.length} pages`)
    const all = [said, ...after]
    assert.equal(letters(all.flatMap(({ lines }) => lines).join('')), letters(text), why)
    for (const [i, page] of all.entries()) {
      assert.equal(page.lines[0].startsWith('\u2026'), i > 0, `${why}: it says that it goes on`)
      assert.equal(page.lines.at(-1).endsWith('\u2026'), i < all.length - 1, why)
      assert.deepEqual(page.says.map((one) => one.text), page.lines)
      for (const one of page.says) assert.ok(one.x >= 0 && one.x + one.width <= 960 && one.y >= 0 && one.y + one.height <= (i ? 540 : said.over / 2), why)
    }
    assert.ok(after.every(({ size, height }) => size >= 24 && height === 1080), why)
  }
  assert.deepEqual([wordsAfter(null), wordsAfter(wordsOnPage(LONG))], [[], []], 'words that fit have no page of their own')
})

test('a page that shows those very words itself, whole and large enough, has no strip', () => {
  const page = slidePage({ box: { x: 0, y: 0, width: 400, height: 300 }, camera: { fill: 0.86 } }), lane = { text: 'Lane 1', x: 10, y: 10, w: 200, h: 60, fontSize: 30 }
  assert.equal(wordsOver('Lane 1', page, [lane]), null)
  assert.equal(wordsOver(' lane  1', page, [lane]), null, 'the same words, however they are spaced')
  for (const [why, note] of Object.entries({ 'other words': { ...lane, text: 'Lane 12' }, 'cut by the edge': { ...lane, x: page.frame.x - 20 }, 'off the page': { ...lane, y: 5000 }, 'too small to read': { ...lane, fontSize: 4 }, 'no size known': { ...lane, fontSize: undefined } })) assert.deepEqual(wordsOver('Lane 1', page, [note]), wordsOnPage('Lane 1'), why)
  const corner = { ...lane, x: page.frame.x + 1, y: page.frame.y + 1 }
  assert.equal(wordsOver('Lane 1', page, [corner]), null)
  assert.ok(wordsOver('Lane 1', { ...page, roll: 12 }, [corner]), 'a page that leans has turned it out of its corner')
  assert.equal(wordsOver('', page, [lane]), null)
})

// where each picture of a page stands, in points from its top left, as the file has it
const placed = async (bytes) => (await PDFDocument.load(bytes)).getPages().map((page) => {
  const code = [].concat(page.node.Contents().asArray?.().map((ref) => page.doc.context.lookup(ref)) ?? page.node.Contents()).map((part) => Buffer.from(part.getUnencodedContents?.() ?? decodePDFRawStream(part).decode()).toString('latin1')).join('\n')
  const out = []
  for (const block of code.split(/^q$/m).filter((one) => / Do$/m.test(one))) {
    // (moved, then made as large as it is)
    const at = [...block.matchAll(/^(\S+) (\S+) (\S+) (\S+) (\S+) (\S+) cm$/gm)].map((one) => one.slice(1).map(Number)), [x, bottom] = at[0].slice(4), size = at.find(([wide]) => wide > 1.001)
    out.push({ x, y: page.getHeight() - bottom - size[3], width: size[0], height: size[3] })
  }
  return out
})
const meet = (a, b) => Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.01 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0.01

test('a page with a strip shows no more of the slate than the presenter did, and one that leaves the note with its words out has a strip', () => {
  const frameOf = (step, over) => slidePage(step, null, { over }), at = (id, x, y, width, height, more = {}) => ({ id, x, y, width, height, reads: true, ...more })
  const texts = (step, out) => said.filter(({ id }) => !out.has(id))
  const said = [{ id: 'own', x: 0, y: 0, w: 1200, h: 700, fontSize: 60, text: 'Own' }, { id: 'side', x: 1320, y: 200, w: 60, h: 60, fontSize: 40, text: 'Side' }]
  const notes = [at('own', 0, 0, 1200, 700, { letters: 60 }), at('side', 1320, 200, 60, 60, { letters: 40 })]
  const step = { box: { x: 0, y: 0, width: 1200, height: 700 }, camera: { fill: 0.9 }, lit: ['own'] }, plain = frameOf(step, 0).frame
  notes[1].x = said[1].x = plain.x + plain.width + 5
  const pages = (over, more) => wordedPages([{ ...step, over }], notes, { frameOf, worded: true, textsOf: texts, ...more })
  const [long] = pages('Words of the step')
  assert.ok(long.said && long.page.place.y > 0 && long.page.frame.width > plain.width, 'a strip, and a wider picture below it')
  assert.deepEqual([...long.out], ['side'], 'what stood just beside the screen is not brought in')
  assert.equal(pages('Own')[0].said, null, 'the note says it')
  assert.equal(pages('Words', { worded: false })[0].said, null, 'a file that has the words elsewhere')
  // (half a note at the screen's edge says the same words: it is cut, so the page leaves it out, and the words need their strip)
  notes[1].x = said[1].x = plain.x + plain.width - 20
  const [cut] = pages('Side')
  assert.ok(cut.said && cut.out.has('side'))
})

test('no page has its words over its picture, with short words and very long ones', async (t) => {
  const own = globalThis.document, png = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#fff' } }).png().toBuffer()
  t.after(() => { globalThis.document = own })
  for (const words of ['Bees feed the orchard', LONG, LONG.repeat(3), '\u8702\u306f\u679c\u6a39\u5712'.repeat(40)]) {
    const row = talk({ viewpoints: [{ nodeIds: ['a'], narrative: words, duration: 4000 }, { nodeIds: ['a', 'b'], narrative: words, duration: 4000 }, { nodeIds: ['a'], narrative: 'Bees', duration: 4000 }] })
    const agents = (await makeDeckFile({ userId: 'u' }, { renderSvgToPng: render }, slate(), row, 'pdf', Date.now() + 60000)).bytes
    globalThis.document = { querySelectorAll: () => [], querySelector: () => null, createElement: () => ({ getContext: () => ({ scale() {}, fillRect() {}, fillText() {} }), toBlob: (done) => done(new Blob([png])) }) }
    let asked = 0
    const notes = slate().nodes.map(({ options }) => ({ id: options.id, options }))
    const engine = { get svg() { asked += 1; return asked === 1 ? () => '<svg viewBox="-40 -40 680 160" width="680" height="160"></svg>' : undefined }, png: async () => new Blob([png]), nodes: { allNodes: notes } }
    const persons = (await deckPdfBytes(engine, await presentationSteps({ shareId: 'abc', slateJSON: slate(), call: async () => ({ presentations: [row] }) }))).bytes
    globalThis.document = own
    for (const [who, bytes] of Object.entries({ agents, persons })) {
      const pages = await placed(bytes)
      assert.deepEqual(pages.map((page) => page.length), [2, 2, 1], `${who}: "Bees" stands on the note itself`)
      for (const [picture, panel] of pages.slice(0, 2)) assert.ok(!meet(picture, panel) && picture.height > 540 / 2, `${who}: ${JSON.stringify([picture, panel])}`)
      assert.deepEqual(pages[2][0], { x: 0, y: 0, width: 960, height: 540 }, `${who}: the whole page`)
    }
  }
})

test('the agent\'s file and the person\'s have all of a step\'s very long words, on its page and the ones behind it', async (t) => {
  const own = globalThis.document, png = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#fff' } }).png().toBuffer()
  t.after(() => { globalThis.document = own })
  for (const words of [VERY_LONG[0], VERY_LONG[3]]) {
    const row = talk({ viewpoints: [{ nodeIds: ['a'], narrative: words, duration: 4000 }, { nodeIds: ['b'], narrative: 'The last step', duration: 4000 }] }), strip = wordsOnPage(words), parts = [strip, ...wordsAfter(strip)], more = parts.length - 1
    const agents = await makeDeckFile({ userId: 'u' }, { renderSvgToPng: render }, slate(), row, 'pdf', Date.now() + 60000), told = []
    globalThis.document = { querySelectorAll: () => [], querySelector: () => null, createElement: () => ({ getContext: () => ({ scale() {}, fillRect() {}, fillText() {} }), toBlob: (done) => done(new Blob([png])) }) }
    let asked = 0
    const engine = { get svg() { asked += 1; return asked === 1 ? () => '<svg viewBox="-40 -40 680 160" width="680" height="160"></svg>' : undefined }, png: async () => new Blob([png]), nodes: { allNodes: slate().nodes.map(({ options }) => ({ id: options.id, options })) } }
    const persons = await deckPdfBytes(engine, await presentationSteps({ shareId: 'abc', slateJSON: slate(), call: async () => ({ presentations: [row] }) }), { onPage: (...one) => told.push(one) })
    globalThis.document = own
    assert.deepEqual(told, [[1, 2 + more], [2 + more, 2 + more]], 'it says how many pages come')
    for (const [who, file] of Object.entries({ agents, persons })) {
      const pages = await placed(file.bytes), read = (await readPdf(file.bytes)).map(({ text }) => text)
      assert.equal(file.pages, pages.length, who)
      assert.deepEqual(pages.map((page) => page.length), [2, ...Array(more).fill(1), 2], `${who}: the step, its words, the next step`)
      assert.ok(pages[0][0].height >= 540 / 2, `${who}: ${JSON.stringify(pages[0])}`)
      for (const [n, { lines }] of parts.entries()) assert.ok(letters(read[n]).startsWith(letters(lines.join(''))), `${who}: the words of page ${n + 1}`)
      assert.match(read.at(-1), /^The last step/)
    }
    assert.deepEqual(agents.warnings.filter((line) => /words/i.test(line)), [])
  }
})

test('an agent\'s PDF says what a person reads over the stage: a step\'s words, and nothing where there are none', async () => {
  drawn.length = 0
  const made = await makeDeckFile({ userId: 'u' }, { renderSvgToPng: render }, slate(), talk(), 'pdf', Date.now() + 60000)
  assert.deepEqual(await pictures(made.bytes), [2, 1])
  assert.equal(sheets().length, 3)
  const panel = drawn.find(({ width }) => width === 2880)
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
    words: [word('Covered', 400, place.y + 4), word('Turned', 470, place.y + 40, { angle: -90 }), word('Below', 400, place.y + place.height + 30), word('Beside', 10, place.y + place.height + 4)],
    links: [{ url: 'https://under.example', x: 400, y: place.y + 4, width: 40, height: 12 }, { url: 'https://seen.example', x: 400, y: 300, width: 40, height: 12 }] }
  const [read] = await readPdf(await picturesToPdf([page]))
  assert.deepEqual(read.runs.map(({ text }) => text), [...lines, 'Below', 'Beside'])
  assert.deepEqual(read.links.map(({ url }) => url), ['https://seen.example'])
  assert.deepEqual(await pictures(await picturesToPdf([page])), [2])
  // where words cannot be written the file has both pictures, and says it is bare
  const bad = { ...page, panel: { png, place, get says() { throw new Error('no words') } } }
  await assert.rejects(picturesToPdf([bad]))
  const bare = await pdfOfPages([{ ...page, words: [{ ...word('x', 1, 300), get text() { throw new Error('no words') } }] }])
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
