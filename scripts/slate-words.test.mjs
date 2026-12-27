// The PDF the server makes (Ask Slatebox, an agent, a save to Drive) holds its words, where the picture shows them and by the
// browser's rules: web/app/server/common/slate-words.mjs, imports/api/common/design/page-words.mjs. Drawn with the real renderer.
// SLATEBOX_SHOTS names a folder for the files.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { test } from 'node:test'
import { exportSlateFile } from '../web/app/server/common/slate-export.mjs'
import exportSlate, { makeSlateFile } from '../web/app/server/actions/slate-export.mjs'
import { createRegistry } from '../web/app/server/actions/registry.mjs'
import { slatePicture } from '../web/app/server/common/slate-picture.mjs'
import { MOST_TILES_WITH_WORDS, MOST_WORDS, pictureWords } from '../web/app/server/common/slate-words.mjs'
import { designSheets } from '../web/app/imports/api/common/design/page-file.mjs'
import { readPages } from '../web/app/imports/api/common/design/pages.mjs'
import { around } from '../web/app/imports/api/common/design/page-words.mjs'
import * as PAGES from './fixtures/design-pdf/pages.mjs'
import { readPdf } from './pdf-words-read.mjs'

const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')
const SHOTS = process.env.SLATEBOX_SHOTS || ''
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
process.env.SLATEBOX_DESIGN = '1'
const RIGHT = /[\u0590-\u08ff]/
const ALONE = 'The words in this PDF are part of the picture: they cannot be selected, searched or read aloud.'
const said = ({ runs }) => [...Map.groupBy(runs, (run) => run.line).values()].map((line) => line.map(({ text }) => text).join('')).join('\n')
const slateOf = (slate, shareId = 'W1') => ({ shareId, ...structuredClone(slate) })
const made = async (name, slate, options = {}) => {
  const file = await makeSlateFile(slateOf(slate), { format: 'pdf', ...options })
  if (SHOTS) writeFileSync(join(SHOTS, `${name}.pdf`), file.bytes)
  return { ...file, read: await readPdf(file.bytes) }
}
const like = (id, more) => ({ options: { ...structuredClone(PAGES.accents.slate.nodes[1].options), id, ...more } })

test('a resume: every word once, in the order it is read, and its links', async () => {
  const { read: [page] } = await made('resume', PAGES.resume.slate), text = said(page)
  let at = -1
  for (const words of PAGES.resume.order) { const next = text.indexOf(words, at + 1); assert.ok(next > at, `"${words}" after what is read before it, in "${text}"`); at = next }
  const letters = (words) => [...words.replace(/\s+/g, '')].sort().join('')
  assert.equal(letters(text), letters(PAGES.resume.slate.nodes.map(({ options }) => options.text).join('')))
  assert.deepEqual(page.links.map(({ url }) => url), PAGES.resume.links)
  assert.ok(page.runs.every(({ mode }) => mode === 3), 'nothing is drawn')
})
test('accents, a turned word, and what a note opens', async () => {
  const { read: [page] } = await made('accents', PAGES.accents.slate), text = said(page)
  for (const words of PAGES.accents.order) assert.ok(text.includes(words), `"${words}" in "${text}"`)
  assert.deepEqual(page.links.map(({ url }) => url), PAGES.accents.links)
  const turned = page.runs.find((run) => run.text === 'Straße')
  assert.ok(Math.abs(Math.atan2(-turned.at[1], turned.at[0]) * (180 / Math.PI) - 30) < 0.5, 'turned as it is on the page')
})
test('Hebrew lies as it is drawn, its line turned round and the number in it not', async () => {
  const { read: [page] } = await made('hebrew', PAGES.hebrew.slate), lines = said(page).split('\n')
  const turn = (words) => [...words].reverse().join('')
  assert.ok(lines.includes(`${turn('לכולם')} ${turn('שלום')}`), lines.join(' | '))
  assert.ok(lines.includes(`${turn('במאי')} 12 ${turn('ביום')} ${turn('מסיבה')}`), lines.join(' | '))
  assert.ok(lines.includes(`Café ${turn('אביב')} ${turn('בתל')}`), lines.join(' | '))
  assert.ok(RIGHT.test(lines[0]))
})
test('the words lie on the ink: what changes when they are left out is inside their boxes', async () => {
  for (const name of ['resume', 'accents']) {
    const picture = await slatePicture(slateOf(PAGES[name].slate)), empty = { ...picture, nodes: picture.nodes.map((node) => ({ ...node, text: '' })) }
    const dots = async (one) => sharp((await exportSlateFile(one, { format: 'png', scale: 1 })).bytes).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    const [a, b] = [await dots(picture), await dots(empty)], { width, height } = a.info
    const { pictureBounds } = await import('../web/app/server/common/slate-export-svg.mjs'), frame = pictureBounds(picture)
    const boxes = pictureWords(picture, frame).flatMap(({ lines }) => lines.flat()).map((run) => around([run]))
    let ink = 0, outside = 0
    for (let i = 0; i < a.data.length; i += 3) {
      if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) < 60) continue
      const x = ((i / 3) % width) * (frame.width / width), y = Math.floor(i / 3 / width) * (frame.height / height)
      ink += 1
      if (!boxes.some((box) => x > box.x - 2 && x < box.x + box.width + 2 && y > box.y - 2 && y < box.y + box.height + 2)) outside += 1
    }
    assert.ok(ink > 1000, name)
    assert.ok(outside / ink < 0.01, `${name}: ${outside} of ${ink} dots of ink outside the words' boxes`)
  }
})
test('a word nobody can see is not in the file: under a card, in the color of the page, cut off by its page', async () => {
  const { slate } = structuredClone(PAGES.accents), at = (id, more) => like(id, { yPos: 1340, width: 420, height: 120, ...more })
  slate.nodes.push(at('answer', { text: 'Answer forty-two', fontSize: 40 }), at('card', { text: 'Turn me over', fontSize: 40, backgroundColor: '#ffd54a', backgroundOpacity: 1 }),
    at('pale', { text: 'Keywords nobody sees', xPos: 1560, fontSize: 30, fontColor: '#ffffff' }), at('faint', { text: 'Small print', xPos: 1560, yPos: 1450, height: 60, fontSize: 14, fontColor: '#9aa4ad' }),
    like('photo', { text: 'Put your photo here', slot: 'picture', yPos: 1480, height: 60, fontSize: 14 }))
  const { read: [page] } = await made('unseen', slate), text = said(page)
  for (const words of ['Turn me over', 'Small print', 'Crème brûlée']) assert.ok(text.includes(words), `"${words}" in "${text}"`)
  for (const words of ['Answer', 'forty-two', 'Keywords', 'photo']) assert.ok(!text.includes(words), `"${words}" is in "${text}"`)
})
test('a line\'s label is among the words of a drawing without pages', async () => {
  const box = (id, xPos, text) => ({ options: { id, text, xPos, yPos: 0, width: 160, height: 80, vectorPath: 'rectangle', fontSize: 16 }, relationships: { associations: id === 'a' ? [{ id: 'l1', childId: 'b', parentId: 'a', lineLabel: 'sends', labelText: 'sends', label: 'sends' }] : [] } })
  const { read: [page] } = await made('diagram', { options: { name: 'D' }, nodes: [box('a', 0, 'Order form'), box('b', 500, 'Kitchen')] }), text = said(page)
  for (const words of ['Order form', 'Kitchen', 'sends']) assert.ok(text.includes(words), `"${words}" in "${text}"`)
})
test('a file is never refused for its words: a renderer that is slow, fails or knows no dots, and a file of many pages, give the picture alone', async () => {
  const picture = await slatePicture(slateOf(PAGES.accents.slate)), { renderSvgToPng } = await import('../web/app/server/common/render-svg.mjs')
  for (const second of [async () => { throw new Error('no') }, async (svg, options) => renderSvgToPng(svg, { ...options, raw: false })]) {
    const file = await exportSlateFile(picture, { format: 'pdf', render: (svg, options) => (options.raw ? second(svg, options) : renderSvgToPng(svg, options)) }), [page] = await readPdf(file.bytes)
    assert.equal(page.text, '')
    assert.deepEqual(file.warnings, [ALONE], 'and says so')
  }
  // two pages, and a renderer that takes its time: the file waits once for all of them, and goes
  let clock = 0, drawn = 0
  const two = [0, 1].map((i) => ({ size: [300, 200], frame: { x: 1050, y: 580 + i * 360, width: 960, height: 640 }, place: { x: 0, y: 0, width: 300, height: 200 }, pixelScale: 1 }))
  const late = await exportSlateFile(picture, { format: 'pdf', sheets: two, now: () => clock, render: async (svg, options) => { if (options.raw) { drawn += 1; assert.ok(options.timeoutMs <= 10_000); clock += 6000 } return renderSvgToPng(svg, { ...options, timeoutMs: 20_000, waitMs: 20_000 }) } })
  assert.equal(late.pages, 2)
  assert.deepEqual([(await readPdf(late.bytes)).every((page) => page.text), late.warnings], [true, []], 'one drawing was enough for both')
  assert.ok(drawn <= 2 && clock <= 12_000, `${drawn} more drawings, ${clock} ms`)
  // no time left at all: the pages come, and the answer says what they lack
  let spent = 0
  const none = await exportSlateFile(picture, { format: 'pdf', sheets: two, now: () => spent, render: async (svg, options) => { const out = await renderSvgToPng(svg, { ...options, timeoutMs: 20_000, waitMs: 20_000 }); if (!options.raw) spent += 29_800; return out } })
  assert.deepEqual([(await readPdf(none.bytes)).map((page) => page.text), none.warnings], [['', ''], [ALONE]])
  const wide = { options: { name: 'W' }, nodes: [like('one', { text: 'Left', xPos: 0, yPos: 0 }), like('two', { text: 'Right', xPos: 9000, yPos: 4000 })] }
  const { read, warnings } = await made('tiles', wide, { layout: 'tiled' })
  assert.ok(warnings.includes(ALONE))
  assert.ok(read.length > MOST_TILES_WITH_WORDS)
  assert.ok(read.every((page) => page.text === ''))
})
test('small print on ten posters of 24 x 36 in is found, at the size a file of ten pages is looked over', async () => {
  const [w, h] = [24 * 96, 36 * 96], page = PAGES.resume.slate.nodes.find(({ options }) => options.page).options
  const nodes = Array.from({ length: 10 }, (_, i) => [
    { options: { ...structuredClone(page), id: `p${i}`, page: { unit: 'in', w: 24, h: 36 }, xPos: i * 3000, yPos: 0, width: w, height: h } },
    ...[['big', 60, 200], ['small', 10.7, 3000]].map(([kind, fontSize, y]) => like(`${kind}${i}`, { text: `${kind} words of poster ${i}`, fontSize, xPos: i * 3000 + 200, yPos: y, width: 1800, height: 120, pageId: `p${i}`, rotate: undefined, rotationAngle: 0, link: undefined })),
  ]).flat()
  const { renderSvgToPng } = await import('../web/app/server/common/render-svg.mjs')
  let looks = 0
  const { read } = await made('posters', { options: { name: 'P' }, nodes }, { render: (svg, options) => { if (options.raw) looks += 1; return renderSvgToPng(svg, options) } })
  assert.equal(looks, 1, 'twenty looks in one drawing: each one of its own took the file twice as long')
  assert.equal(read.length, 10)
  for (const [i, sheet] of read.entries()) for (const kind of ['big', 'small']) assert.ok(said(sheet).includes(`${kind} words of poster ${i}`), `${kind} ${i}: "${said(sheet)}"`)
})
test('a slate of very many words has its file: with them up to a bound, and never refused for them', async () => {
  const slate = (count, each) => ({ options: { name: 'M' }, nodes: Array.from({ length: count }, (_, i) => ({ options: { id: `n${i}`, text: Array.from({ length: each }, (_, w) => `w${(i * each + w).toString(36)}`).join(' '), xPos: (i % 30) * 220, yPos: Math.floor(i / 30) * 130, width: 200, height: 110, vectorPath: 'rectangle', fontSize: 13 } })) })
  // (one call of the PDF's library with every word of this one was more than the language takes)
  const many = await made('many', slate(900, 11))
  assert.ok(many.read[0].runs.length > 15_000 && many.read[0].runs.length <= MOST_WORDS, `${many.read[0].runs.length}`)
  const more = await made('more', slate(1100, 12))
  assert.equal(more.pages, 1)
  assert.equal(more.read[0].text, '')
  assert.ok(more.warnings.includes(ALONE) && !many.warnings.includes(ALONE))
})
test('a design of thirty pages has the words of each', async () => {
  const nodes = Array.from({ length: 30 }, (_, k) => structuredClone(PAGES.resume.slate.nodes).map(({ options: o }) => ({ options: { ...o, id: `${o.id}-${k}`, xPos: o.xPos + k * 1000, ...(o.page ? {} : { pageId: `${o.pageId}-${k}` }) } }))).flat()
  const { read, warnings } = await made('thirty', { options: { name: 'T' }, nodes })
  assert.equal(read.length, 30)
  assert.equal(warnings.filter((line) => line.includes('part of the picture')).length, 0)
  assert.ok(read.every((page) => said(page).includes('Maya Okafor')))
})
test('a long design\'s words are laid out once, not once more for every page', async () => {
  const reads = async (pages) => {
    const nodes = Array.from({ length: pages }, (_, k) => structuredClone(PAGES.resume.slate.nodes).map(({ options: o }) => ({ options: { ...o, id: `${o.id}-${k}`, xPos: o.xPos + k * 1000, ...(o.page ? {} : { pageId: `${o.pageId}-${k}` }) } }))).flat()
    const picture = await slatePicture(slateOf({ options: { name: 'R' }, nodes })), { renderSvgToPng } = await import('../web/app/server/common/render-svg.mjs')
    let read = 0
    for (const node of picture.nodes) { const { textOpacity } = node; Object.defineProperty(node, 'textOpacity', { enumerable: true, get: () => { read += 1; return textOpacity } }) }
    await exportSlateFile(picture, { format: 'pdf', sheets: designSheets(nodes).sheets, render: renderSvgToPng })
    return read / picture.nodes.length
  }
  const [few, many] = [await reads(4), await reads(16)]
  assert.ok(many < few * 1.5, `${few} looks at a note in 4 pages, ${many} in 16`)
})
test('one page the renderer refuses does not cost the others their words', async () => {
  const picture = await slatePicture(slateOf(twoPages())), { sheets } = designSheets(twoPages().nodes), { renderSvgToPng } = await import('../web/app/server/common/render-svg.mjs')
  const refused = [], render = async (svg, options) => {
    // (the second page's own drawing, alone or on a sheet with the first's)
    if (options.raw && svg.includes(`viewBox="${sheets[1].frame.x} `)) { refused.push(svg.length); throw new Error('no') }
    return renderSvgToPng(svg, options)
  }
  const file = await exportSlateFile(picture, { format: 'pdf', sheets, render }), read = await readPdf(file.bytes)
  assert.ok(refused.length > 1)
  assert.ok(said(read[0]).includes('Maya Okafor'))
  assert.equal(read[1].text, '')
  assert.deepEqual(file.warnings, ['The words on page 2 are part of the picture: they cannot be selected, searched or read aloud.'])
  // nothing to read, nothing to say
  const bare = { ...picture, nodes: picture.nodes.map((node) => ({ ...node, text: '' })) }
  assert.deepEqual((await exportSlateFile(bare, { format: 'pdf', sheets, render })).warnings, [])
  assert.match(designSheets(Array.from({ length: 49 }, (_, i) => like(`p${i}`, { ...PAGES.resume.slate.nodes.find(({ options }) => options.page).options, id: `p${i}`, xPos: i * 1000 }))).says, /^This design has 49 pages, more than the 48 a PDF made here can have, so this PDF shows the whole slate\. To have/)
})
test('other alphabets the server draws by its own fonts: Hindi, Japanese, Arabic beside an emoji, read back as they were written', async () => {
  const slate = { options: { name: 'Words' }, nodes: [['hindi', 'नमस्ते दुनिया'], ['japanese', '春の遠足のお知らせ'], ['arabic', 'مرحبا 🚀 2026'], ['chinese', '计划会议 Plan B']].map(([id, text], i) => like(id, { text, fontFamily: 'Inter', fontSize: 40, xPos: 0, yPos: i * 140, width: 900, height: 110, pageId: undefined, rotate: undefined, rotation: undefined })) }
  const { read: [page] } = await made('alphabets', slate), text = said(page).normalize('NFC')
  for (const words of ['नमस्ते दुनिया', '春の遠足のお知らせ', '计划会议 Plan B', '2026']) assert.ok(text.includes(words), `"${words}" in "${text}"`)
  assert.ok(text.includes([...'مرحبا'].reverse().join('')) && text.includes('🚀'), text)
  for (const run of page.runs) assert.ok(run.at[4] > 0 && run.at[4] + run.wide < page.size[0] + 1, `${run.text} lies on the page`)
})
function twoPages() {
  const moved = structuredClone(PAGES.resume.slate.nodes).map(({ options }) => ({ options: { ...options, id: `${options.id}-2`, xPos: options.xPos + 1000, ...(options.page ? { pageName: 'Second' } : { pageId: 'page-2' }) } }))
  return { ...structuredClone(PAGES.resume.slate), nodes: [...moved, ...structuredClone(PAGES.resume.slate.nodes)] }
}
const loose = (id, text, xPos, yPos = 0) => ({ options: { ...structuredClone(PAGES.resume.slate.nodes.at(-1).options), id, pageId: undefined, groupId: undefined, text, xPos, yPos } })
test('a design\'s PDF has its own pages, each at its true size, in the order the page\'s own Download has them', async () => {
  const two = twoPages(), { read, pages, width, height, warnings } = await made('two-pages', two)
  assert.equal(pages, 2)
  assert.deepEqual([width, height], [612, 792])
  assert.deepEqual(read.map((page) => page.size), [[612, 792], [612, 792]])
  for (const page of read) assert.ok(said(page).includes('Maya Okafor') && said(page).includes('Budgets'))
  const name = read[0].runs.find((run) => run.text === 'Maya')
  assert.ok(Math.abs(name.at[4] - 305 * 0.75) < 2, 'where it is on the page')
  assert.equal(warnings[0], 'This PDF has the design\'s 2 pages, each at its true size: 8.5 x 11 in.')
  assert.deepEqual(designSheets(two.nodes).sheets.map(({ frame }) => frame.x), readPages(two.nodes).map(({ box }) => box.x))
})
test('one loose note beside a design leaves its pages as they are, and the answer names what is not in the file', async () => {
  const two = twoPages(), beside = await made('beside', { ...two, nodes: [...two.nodes, loose('sticky', 'Ask Ana first', 3000)] })
  assert.deepEqual(beside.read.map((page) => page.size), [[612, 792], [612, 792]])
  assert.ok(!beside.read.some((page) => said(page).includes('Ask Ana first')))
  assert.equal(beside.warnings[0], 'This PDF has the design\'s 2 pages, each at its true size: 8.5 x 11 in. 1 other note on the slate is not in it: ask for the whole slate to have everything.')
  // one that lies on a page is drawn with it, so it is not named as left out
  const on = PAGES.resume.slate.nodes.find(({ options }) => options.page).options
  assert.equal(designSheets([...PAGES.resume.slate.nodes, loose('on', 'x', on.xPos + 20, on.yPos + 20)]).says, 'This PDF is the design\'s page at its true size: 8.5 x 11 in.')
  // asked for by its layout or its paper, it is the whole slate, as before, with nothing said of pages
  for (const [more, options] of [['whole', { whole: true }], ['tiled', { layout: 'tiled' }]]) {
    const all = await made(more, { ...two, nodes: [...two.nodes, loose('sticky', 'Ask Ana first', 3000)] }, options)
    assert.ok(all.read.some((page) => said(page).includes('Ask Ana first')))
    assert.ok(!all.warnings.some((line) => line.includes('This PDF')))
  }
})
test('a board of 40 notes with one flyer on it is still the whole slate, and the answer says how to have the flyer', async () => {
  const forty = Array.from({ length: 40 }, (_, i) => loose(`n${i}`, `Idea ${i}`, 2000 + (i % 8) * 260, Math.floor(i / 8) * 160))
  const flyer = PAGES.resume.slate.nodes.slice(0, 9), board = await made('board', { ...PAGES.resume.slate, nodes: [...flyer, ...forty] })
  assert.equal(board.read.length, 1)
  assert.ok(said(board.read[0]).includes('Idea 39'))
  assert.equal(board.warnings[0], 'This PDF shows the whole slate, with its design. To have the design alone at its true size, choose its page on the slate and press Download.')
  // a flyer that is one picture, with a few remarks beside it, is a design all the same
  assert.equal(designSheets([...PAGES.resume.slate.nodes.slice(0, 2), ...forty.slice(0, 5)]).sheets.length, 1)
  assert.equal(designSheets([...PAGES.resume.slate.nodes.slice(0, 2), ...forty.slice(0, 6)]).sheets, null)
  assert.equal(designSheets(forty), null)
})
test('exports.slate: pages when no layout or paper was sent, though both have a default; sent, the whole slate', async () => {
  const slate = slateOf({ ...twoPages(), nodes: [...twoPages().nodes, loose('sticky', 'Ask Ana first', 3000)] }), sent = []
  const files = { room: async () => {}, put: async ({ bytes }) => { sent.push(bytes); return { ticket: 't', expiresAt: 1 } } }
  const registry = createRegistry({ scopes: ['slates:read'], actions: [{ ...exportSlate, load: async () => slate }], deps: { exportFiles: files, appOrigin: () => 'https://slates.test' } })
  const ask = async (input) => (await registry.run({ kind: 'person', userId: 'u1', scopes: ['slates:read'] }, 'exports.slate', { shareId: 'W1', ...input })).body
  for (const [input, pages] of [[{}, 2], [{ format: 'pdf' }, 2], [{ layout: 'fit' }, 1], [{ paper: 'a4' }, 1]]) {
    const answer = await ask(input)
    assert.equal(answer.pages, pages, JSON.stringify(input))
    assert.equal(answer.warnings.some((line) => line.includes('1 other note')), pages === 2)
  }
})
