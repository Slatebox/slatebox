// The PDF the server makes (Ask Slatebox, an agent, a save to Drive) holds its words, where the picture shows them and by the
// browser's rules: web/app/server/common/slate-words.mjs, imports/api/common/design/page-words.mjs. Drawn with the real renderer.
// SLATEBOX_SHOTS names a folder for the files.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { test } from 'node:test'
import { exportSlateFile } from '../web/app/server/common/slate-export.mjs'
import { makeSlateFile } from '../web/app/server/actions/slate-export.mjs'
import { slatePicture } from '../web/app/server/common/slate-picture.mjs'
import { MOST_PAGES_WITH_WORDS, pictureWords } from '../web/app/server/common/slate-words.mjs'
import { around } from '../web/app/imports/api/common/design/page-words.mjs'
import * as PAGES from './fixtures/design-pdf/pages.mjs'
import { readPdf } from './pdf-words-read.mjs'

const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')
const SHOTS = process.env.SLATEBOX_SHOTS || ''
if (SHOTS) mkdirSync(SHOTS, { recursive: true })
process.env.SLATEBOX_DESIGN = '1'
const RIGHT = /[\u0590-\u08ff]/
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
    assert.deepEqual(file.warnings, [])
  }
  // two pages, and a renderer that takes its time: the file waits once for all of them, and goes
  let clock = 0, drawn = 0
  const two = [0, 1].map((i) => ({ size: [300, 200], frame: { x: i * 600, y: 0, width: 600, height: 400 }, place: { x: 0, y: 0, width: 300, height: 200 }, pixelScale: 1 }))
  const late = await exportSlateFile(picture, { format: 'pdf', sheets: two, now: () => clock, render: async (svg, options) => { if (options.raw) { drawn += 1; assert.ok(options.timeoutMs <= 10_000); clock += 6000 } return renderSvgToPng(svg, { ...options, timeoutMs: 20_000, waitMs: 20_000 }) } })
  assert.equal(late.pages, 2)
  assert.ok(drawn <= 2 && clock <= 12_000, `${drawn} more drawings, ${clock} ms`)
  const wide = { options: { name: 'W' }, nodes: [like('one', { text: 'Left', xPos: 0, yPos: 0 }), like('two', { text: 'Right', xPos: 9000, yPos: 4000 })] }
  const { read } = await made('tiles', wide, { layout: 'tiled' })
  assert.ok(read.length > MOST_PAGES_WITH_WORDS)
  assert.ok(read.every((page) => page.text === ''))
})
test('other alphabets the server draws by its own fonts: Hindi, Japanese, Arabic beside an emoji, read back as they were written', async () => {
  const slate = { options: { name: 'Words' }, nodes: [['hindi', 'नमस्ते दुनिया'], ['japanese', '春の遠足のお知らせ'], ['arabic', 'مرحبا 🚀 2026'], ['chinese', '计划会议 Plan B']].map(([id, text], i) => like(id, { text, fontFamily: 'Inter', fontSize: 40, xPos: 0, yPos: i * 140, width: 900, height: 110, pageId: undefined, rotate: undefined, rotation: undefined })) }
  const { read: [page] } = await made('alphabets', slate), text = said(page).normalize('NFC')
  for (const words of ['नमस्ते दुनिया', '春の遠足のお知らせ', '计划会议 Plan B', '2026']) assert.ok(text.includes(words), `"${words}" in "${text}"`)
  assert.ok(text.includes([...'مرحبا'].reverse().join('')) && text.includes('🚀'), text)
  for (const run of page.runs) assert.ok(run.at[4] > 0 && run.at[4] + run.wide < page.size[0] + 1, `${run.text} lies on the page`)
})
test('a design\'s PDF has its own pages, each at its true size; a slate with anything beside them is one sheet, as before', async () => {
  const two = structuredClone(PAGES.resume.slate), moved = structuredClone(PAGES.resume.slate.nodes).map(({ options }) => ({ options: { ...options, id: `${options.id}-2`, xPos: options.xPos + 1000, ...(options.page ? { pageName: 'Second' } : { pageId: 'page-2' }) } }))
  const { read, pages, width, height } = await made('two-pages', { ...two, nodes: [...moved, ...two.nodes] })
  assert.equal(pages, 2)
  assert.deepEqual([width, height], [612, 792])
  assert.deepEqual(read.map((page) => page.size), [[612, 792], [612, 792]])
  for (const page of read) assert.ok(said(page).includes('Maya Okafor') && said(page).includes('Budgets'))
  const name = read[0].runs.find((run) => run.text === 'Maya')
  assert.ok(Math.abs(name.at[4] - 305 * 0.75) < 2, 'where it is on the page')
  const beside = await made('beside', { ...two, nodes: [...two.nodes, { options: { ...two.nodes.at(-1).options, id: 'loose', pageId: undefined, text: 'Ask Ana first', xPos: 3000 } }] })
  assert.equal(beside.read.length, 1)
  assert.ok(said(beside.read[0]).includes('Ask Ana first'))
  assert.notDeepEqual(beside.read[0].runs.find((run) => run.text === 'Maya').at, name.at)
  assert.ok((await made('tiled', two, { layout: 'tiled' })).read.length > 1)
})
