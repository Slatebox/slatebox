// A presentation's PDF, its PowerPoint file and the slides sent to another app say whose pictures they show, as the stage does. The
// encyclopedia's pictures (settings.pictureSearch.wikipedia) may ask for their maker's name: with that switch on and no such line in
// the files, these tests are red. Made by the page's own Export dialog in Chromium (lib/export-page.mjs), from a talk in a style.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { after, before, test } from 'node:test'
import { wordsOnPage } from '../web/app/imports/api/common/export-words.mjs'
import { slidePage } from '../web/app/imports/ui/components/presentations/presentationCamera.mjs'
import { PICTURE_CREDITS_ID, citeWithPicture, creditRows, creditText, stepCredit } from '../web/app/imports/api/common/picture-credit.mjs'
import { creditedPage, lettersOn, sourcesOf } from '../web/app/imports/ui/components/slate/creditedPage.mjs'
import { wearStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { readZip } from '../web/app/server/diagram-import/zip.mjs'
import { pictureSwitches } from '../web/app/server/pictures/choice.mjs'
import { makeDeckFile } from '../web/app/server/actions/presentations.mjs'
import { missing, openExportPage } from './lib/export-page.mjs'
import { readPdf } from './pdf-words-read.mjs'
import { browserSkip } from './lib/test-skips.mjs'

const need = createRequire(new URL('../web/app/package.json', import.meta.url)), sharp = need('sharp')
const BY = { license: 'CC BY 4.0', licenseUrl: 'https://creativecommons.org/licenses/by/4.0/' }, CC0 = { license: 'CC0 1.0', licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/' }
const FOUND = {
  article: [{ title: 'Volcano at dusk', by: 'Łucja Wiśniewska', source: 'Wikimedia Commons', page: 'https://commons.wikimedia.org/wiki/File:Volcano.jpg', ...BY }],
  three: ['The Mill', 'Harbor in the evening', 'Boats on the shore'].map((title, k) => ({ title, by: ['John Crome', 'Claude Monet', 'Unidentified maker'][k], date: `18${k}6`, source: 'The Metropolitan Museum of Art', page: `https://www.metmuseum.org/art/collection/search/${k}`, ...CC0 })),
}
const COLORS = ['#c0392b', '#2471a3', '#1e8449']
const picture = (color) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300"><rect width="400" height="300" fill="${color}"/></svg>`)}`
const nodes = [0, 1, 2, 3].map((k) => ({ options: { id: `n${k}`, xPos: (k % 2) * 320, yPos: k > 1 ? 220 : 0, width: 240, height: 110, text: `Point ${k + 1} of the harbor`, fontSize: 18, shape: 'rectangle', backgroundColor: '#ffffff', foregroundColor: '#111111' }, relationships: { associations: [] } }))
const ids = nodes.map(({ options }) => options.id)

/** The talk in a style, one step with these pictures. */
function talk(found, style) {
  const images = found.map((credit, k) => ({ query: `q${k}`, prompt: '', why: 'pictures it', url: `https://a.example/p${k}.svg`, source: 'search', credit: creditText(credit) }))
  const step = images.length > 1 ? { images } : { image: images[0] }
  const worn = wearStyle(JSON.stringify({ options: { id: 's', name: 'Harbor' }, nodes }), style, { direction: { style: { id: style }, title: 'Harbor day', steps: [{ layout: 'overview', nodeIds: ids, caption: 'All of it' }, { layout: images.length > 1 ? 'sweep' : 'split', nodeIds: images.length > 1 ? ids : ids.slice(0, 2), caption: 'Why it matters', ...step }, { layout: 'group', nodeIds: ids.slice(2), caption: 'What next' }] } })
  const text = found.reduce((said, _, k) => said.replaceAll(`https://a.example/p${k}.svg`, picture(COLORS[k])), typeof worn.slate === 'string' ? worn.slate : JSON.stringify(worn.slate))
  return { slate: JSON.parse(text), row: { viewpoints: worn.deck.steps, deck: worn.deck, style: { id: style } }, deck: worn.deck }
}
/** The same talk without what is said of its pictures. */
const unsaid = (one) => { const bare = structuredClone(one); for (const { steps } of [bare.deck, bare.row.deck]) steps.forEach((step) => { delete step.credits }); return bare }

test('the words are the stage\'s, whole, in rows that hold an address too', () => {
  const [volcano] = FOUND.article
  assert.equal(pictureSwitches({ settings: { pictureSearch: { wikipedia: true } } }).wikipedia, true, 'the switch this line stands for')
  const said = sourcesOf({ credits: [creditText(volcano).split(' · ')[0]] })
  assert.equal(said, 'Pictures: Volcano at dusk, Łucja Wiśniewska. Wikimedia Commons. CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), resized.')
  assert.equal(said, stepCredit([creditText(volcano).split(' · ')[0]]))
  assert.equal(sourcesOf({}), '')
  for (const width of [12, 30, 80, 400]) {
    const rows = creditRows(said, width, (text) => text.length)
    assert.ok(rows.every((row) => row.length <= width), `${width}`)
    assert.equal(rows.join('').replaceAll(' ', ''), said.replaceAll(' ', ''), `${width}: every letter`)
  }
  assert.deepEqual([[255, 255, 255], [20, 20, 30], [250, 220, 90], [120, 20, 20]].map(lettersOn), ['#000000', '#ffffff', '#000000', '#ffffff'])
})

test('the note that names the makers is on the slate, and on a step only where the slate\'s own notes show such a picture', () => {
  const on = ({ slate, deck }) => [slate.nodes.some(({ options }) => options.id === PICTURE_CREDITS_ID), deck.steps.filter((step) => !step.hide.includes(PICTURE_CREDITS_ID)).length]
  const found = talk(FOUND.article, 'editorial'), free = talk(FOUND.three, 'stage')
  assert.deepEqual(on(found), [true, 0], 'the step with the picture says it itself, and the title card shows no such picture')
  assert.equal(on(free)[0], false, 'CC0 asks for nobody\'s name')
  assert.ok(free.deck.steps.every((step) => !step.hide.includes(PICTURE_CREDITS_ID)))
  const [volcano] = FOUND.article, url = picture(COLORS[0]), mine = nodes.map((node, k) => (k ? node : { ...node, options: { ...node.options, image: url, cite: citeWithPicture(null, url, volcano) } }))
  const own = wearStyle(JSON.stringify({ options: { id: 's', name: 'Harbor' }, nodes: mine }), 'editorial', { direction: { style: { id: 'editorial' }, title: 'Harbor day', steps: [{ layout: 'overview', nodeIds: ids, caption: 'All of it' }] } })
  const doc = typeof own.slate === 'string' ? JSON.parse(own.slate) : own.slate
  assert.deepEqual(on({ slate: doc, deck: own.deck }), [true, own.deck.steps.length], 'a picture of the slate itself is named nowhere else')
})

test('a page with words above its picture and a credit under it: the picture is between them, and nothing lies over it', async (t) => {
  const was = { document: globalThis.document, createImageBitmap: globalThis.createImageBitmap }
  t.after(() => Object.assign(globalThis, was))
  let drawn = null
  globalThis.document = { createElement: () => ({ getContext: () => ({ fillRect() {}, fillText() {}, getImageData: () => ({ data: [255, 255, 255, 255] }), measureText: (text) => ({ width: text.length * 12 }), drawImage: (_, ...at) => { drawn = at } }), toBlob: (done) => done(new Blob(['page'])) }) }
  for (const words of ['', 'Short.', 'The mill by the harbor in the evening, as three painters saw it. '.repeat(14)]) for (const credit of ['One line.', 'Pictures: Volcano at dusk, a very long name. '.repeat(12)]) {
    const said = wordsOnPage(words), { place, size, frame } = slidePage({ box: { x: 0, y: 0, width: 400, height: 300 } }, null, { over: said?.over })
    const pixels = { width: 1920, height: Math.round((1920 * frame.height) / frame.width) }
    globalThis.createImageBitmap = async () => pixels
    const made = await creditedPage(new Uint8Array(1), credit, { place, page: size[1] }), near = (a, b, why) => assert.ok(Math.abs(a - b) < 0.6, `${why}: ${a}, ${b}`)
    near(made.place.y, place.y, 'it begins where it did, under the words')
    assert.ok(!said || made.place.y >= said.place.y + said.place.height)
    near(made.place.y + made.place.height, 540 - made.foot * place.height, 'and ends where the credit begins')
    near(made.place.width / made.place.height, place.width / place.height, 'in its own shape'); near(made.place.x + made.place.width / 2, 480, 'in the middle')
    near(drawn[3] / pixels.height, made.place.height / place.height, 'as it is drawn')
    for (const row of made.says) assert.ok(row.y >= made.place.y + made.place.height - 0.6 && row.y + row.height <= 540.6, 'each row is on the page, under the picture')
    near(made.says[0].size, 540 * 0.02, 'its letters are as large with words as without')
  }
  assert.equal((await creditedPage(new Uint8Array(1), '', { place: slidePage({ box: { x: 0, y: 0, width: 4, height: 3 } }).place })).foot, 0)
})

let site = null
const skip = browserSkip(missing)
before(async () => { if (!skip) site = await openExportPage() }, { timeout: 120000 })
after(async () => { await site?.close() })

const raw = async (bytes) => { const { data, info } = await sharp(bytes).flatten({ background: '#ffffff' }).removeAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, ...info } }
const pdfPages = async (bytes) => {
  const { PDFDocument, PDFName, decodePDFRawStream } = need('pdf-lib'), doc = await PDFDocument.load(bytes)
  return Promise.all(doc.getPages().map(async (page) => {
    const found = page.node.Resources().lookup(PDFName.of('XObject')), one = found.lookup(found.keys()[0]), of = (key) => one.dict.lookup(PDFName.of(key))
    if (String(of('Filter')).includes('DCT')) return raw(Buffer.from(one.contents))
    return { data: Buffer.from(decodePDFRawStream(one).decode()), width: of('Width').asNumber(), height: of('Height').asNumber(), channels: 3 }
  }))
}
async function files(t, made) {
  const tab = await site.page()
  t.after(() => tab.context().close())
  await tab.evaluate((all) => window.openSlate(all), { slate: made.slate, boards: {}, row: made.row })
  const press = async (button) => { const [saved] = await Promise.all([tab.waitForEvent('download', { timeout: 60000 }), button.click()]); return readFileSync(await saved.path()) }
  const steps = await Promise.all((await tab.evaluate(() => window.pictures.steps())).map((text) => raw(Buffer.from(text, 'base64'))))
  await tab.locator('[data-export-pptx]').click() // (its menu: Editable notes, or the presentation's slides)
  const pptx = readZip(await press(tab.locator('[data-export-deck-pptx]')))
  const names = [...pptx.keys()], numbered = (pattern) => names.filter((name) => pattern.test(name)).sort((a, b) => Number(/(\d+)\./.exec(a)[1]) - Number(/(\d+)\./.exec(b)[1]))
  const slides = numbered(/^ppt\/slides\/slide\d+\.xml$/).map((name) => Buffer.from(pptx.get(name)()).toString('utf8'))
  const media = await Promise.all(numbered(/^ppt\/media\/image\d+\./).map((name) => raw(Buffer.from(pptx.get(name)()))))
  await tab.getByRole('button', { name: 'More PDF downloads' }).click()
  const saved = await press(tab.locator('[data-export-deck-pdf]'))
  return { ways: { slides: steps, PowerPoint: media, PDF: await pdfPages(saved) }, slides, letters: await readPdf(saved) }
}
const at = ({ data, width }, x, y) => [0, 1, 2].map((k) => data[(y * width + x) * 3 + k])
const far = (a, b) => Math.max(...a.map((part, k) => Math.abs(part - b[k])))
/** The credit's band at the foot of a page: how high it is (a part of the page) and how many of its points are letters. */
function band(page, bare) {
  const { width, height } = page
  // the step's picture stands whole above it, smaller: the foot is what fits best
  let best = { off: Infinity }
  for (let foot = 0; foot < 0.3; foot += 0.002) {
    const part = 1 - foot, side = (width * (1 - part)) / 2
    let off = 0, count = 0
    for (let y = 0.02; y < 0.98; y += 0.04) for (let x = 0.02; x < 0.98; x += 0.03) { off += far(at(page, Math.round(side + x * width * part), Math.round(y * height * part)), at(bare, Math.round(x * width), Math.round(y * height))); count += 1 }
    if (off / count < best.off) best = { off: off / count, foot }
  }
  const top = Math.round(height * (1 - best.foot)) + 2, ground = at(page, 3, height - 3)
  let ink = 0, count = 0
  for (let y = top; y < height; y += 1) for (let x = 0; x < width; x += 1) { count += 1; if (far(at(page, x, y), ground) > 90) ink += 1 }
  return { ...best, ink: count ? ink / count : 0 }
}

test('a file the server draws (an agent\'s export, a shared link\'s PowerPoint, Save to Canva) shows no found picture, says so, and so names no maker', { timeout: 120000 }, async () => {
  // The day the server draws them (this test is red then), its pages owe the credit a person's download has: creditedPage.mjs.
  for (const [kind, style] of [['article', 'editorial'], ['three', 'stage']]) {
    const { slate, row, deck } = talk(FOUND[kind], style)
    assert.ok(slate.nodes.some(({ options }) => String(options.image).includes(encodeURIComponent(COLORS[0]))), `${kind}: its picture is on the slate`)
    for (const format of ['pdf', 'pptx']) {
      const made = await makeDeckFile({ userId: 'u' }, {}, { ...slate, _id: 's1', shareId: 'abc' }, { _id: 'p1', ...row }, format, Date.now() + 60000), where = `${kind} in ${style}, ${format}`
      const zip = format === 'pptx' && readZip(Buffer.from(made.bytes))
      const pages = zip ? await Promise.all([...zip.keys()].filter((name) => name.startsWith('ppt/media/')).map((name) => raw(Buffer.from(zip.get(name)())))) : await pdfPages(made.bytes)
      assert.equal(pages.length, deck.steps.length, where)
      if (process.env.SHOTS) for (const [i, page] of pages.entries()) await sharp(page.data, { raw: { width: page.width, height: page.height, channels: 3 } }).png().toFile(`${process.env.SHOTS}/server-${kind}-${style}-${format}-${i + 1}.png`)
      for (const [i, page] of pages.entries()) {
        const near = [0, 0, 0]
        for (let k = 0; k < page.data.length; k += 3) for (const [n, color] of COLORS.entries()) if (far([page.data[k], page.data[k + 1], page.data[k + 2]], [1, 3, 5].map((c) => parseInt(color.slice(c, c + 2), 16))) < 12) near[n] += 1
        assert.ok(near.every((count) => count < page.width * page.height * 0.002), `${where}, page ${i + 1}: ${near}`)
      }
      assert.ok(made.warnings.some((line) => /holds? a picture: the export draws its note without the picture/.test(line)), `${where}: ${made.warnings}`)
    }
  }
})

test('every file of a talk shows the credit of the pictures on a step under it, over nothing, and no other page is changed', { skip, timeout: 300000 }, async (t) => {
  let read = 0
  for (const [kind, style] of [['article', 'editorial'], ['three', 'stage'], ['article', 'voyage']]) {
    const said = talk(FOUND[kind], style), named = said.deck.steps.map(sourcesOf)
    assert.ok(named.some(Boolean), `${kind}: a step has pictures`)
    const [made, bare] = [await files(t, said), await files(t, unsaid(said))]
    for (const [way, pages] of Object.entries(made.ways)) {
      assert.equal(pages.length, named.length, way)
      for (const [i, page] of pages.entries()) {
        const where = `${kind} in ${style}, ${way} ${i + 1}`, plain = bare.ways[way][i]
        assert.deepEqual([page.width, page.height], [plain.width, plain.height], where)
        if (!named[i]) {
          // (one tab in eight smooths the edges of its letters another way than the next, up to 68 of 255 on a point here and there:
          // a letter that is new, gone or a point further on is 150 and more)
          let most = 0, changed = 0
          page.data.forEach((value, k) => { const off = Math.abs(value - plain.data[k]); if (off > 2) changed += 1; if (off > most) most = off })
          assert.ok(most <= 96 && changed < page.data.length * 0.01, `${where}: as it was, ${JSON.stringify({ most, changed })}`)
          continue
        }
        const seen = band(page, plain)
        if (process.env.SHOTS) await sharp(page.data, { raw: { width: page.width, height: page.height, channels: 3 } }).png().toFile(`${process.env.SHOTS}/${kind}-${style}-${way}-${i + 1}.png`)
        assert.ok(seen.foot > 0.03 && seen.foot < 0.25, `${where}: a foot, ${JSON.stringify(seen)}`)
        assert.ok(seen.off < 12, `${where}: the step's picture is whole above it, ${JSON.stringify(seen)}`)
        assert.ok(seen.ink > 0.03, `${where}: letters stand in it, ${JSON.stringify(seen)}`)
        if (way !== 'PDF') continue
        // what can be selected and searched stands where it is seen: the step's own words smaller with their picture, then the credit's rows at the foot
        const [now, was] = [made.letters[i], bare.letters[i]], [wide, tall] = now.size, part = 1 - seen.foot, own = now.runs.slice(0, was.runs.length), rows = now.runs.slice(was.runs.length)
        assert.deepEqual(own.map(({ text }) => text), was.runs.map(({ text }) => text), where)
        for (const [k, { text, at: [, , , , x, y] }] of own.entries()) {
          const [left, up] = was.runs[k].at.slice(4), off = Math.max(Math.abs(x - (wide * seen.foot) / 2 - left * part), Math.abs(y - tall * seen.foot - up * part))
          assert.ok(off < 3, `${where}: ${JSON.stringify(text)} is ${off} points from its letters`)
        }
        const plainly = (text) => text.replace(/\s+/g, '')
        assert.equal(plainly(rows.map(({ text }) => text).join('')), plainly(named[i]), where)
        assert.ok(rows.every(({ at: [, , , , x, y], wide: long }) => x > 0 && x + long < wide && y > 0 && y < tall * seen.foot), `${where}: the credit's rows are at the foot`)
        read += own.length
      }
    }
    // and who cannot see the slide hears it
    for (const [i, xml] of made.slides.entries()) assert.equal(xml.includes('Pictures: '), Boolean(named[i]), `${kind}: slide ${i + 1}`)
    if (kind === 'article') assert.ok(made.slides.join('').includes('Łucja Wiśniewska. Wikimedia Commons. CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/), resized.'))
  }
  assert.ok(read > 0, 'a step with pictures has words of its own')
  assert.deepEqual(site.errors, [])
})

test('a file asked for while its fonts are still on their way has the words it has once they are here', { skip, timeout: 120000 }, async (t) => {
  // (the styles' own fonts are the page's, fonts.css, and written into every picture; any other is asked for as its note is drawn)
  const made = talk(FOUND.article, 'editorial')
  for (const { options } of made.slate.nodes) if (options.id === 'n0') options.fontFamily = 'Bebas Neue'
  const tab = await site.page()
  t.after(() => tab.context().close())
  let held = 0
  await tab.route('**/fonts/lib/**', async (route) => { held += 1; await new Promise((go) => setTimeout(go, 3000)); await route.continue() })
  await tab.evaluate((all) => window.openSlate(all), { slate: made.slate, boards: {}, row: made.row })
  const draw = async () => Promise.all((await tab.evaluate(() => window.pictures.steps())).map((text) => raw(Buffer.from(text, 'base64'))))
  const early = await draw(), asked = held
  await tab.waitForTimeout(8000)
  const late = await draw()
  assert.ok(asked > 0, 'its font was asked for')
  assert.equal(early.length, made.deck.steps.length)
  const off = early.map((page, i) => { let most = 0, changed = 0; page.data.forEach((value, k) => { const by = Math.abs(value - late[i].data[k]); if (by > 2) changed += 1; if (by > most) most = by }); return { most, changed } })
  assert.ok(off.every(({ most, changed }, i) => most <= 96 && changed < early[i].data.length * 0.01), JSON.stringify(off))
})
