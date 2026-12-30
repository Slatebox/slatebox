// The PDF the server makes (Ask Slatebox, an agent, a save to Drive) holds its words, where the picture shows them and by the
// browser's rules: web/app/server/common/slate-words.mjs, imports/api/common/design/page-words.mjs. Drawn with the real renderer.
// SLATEBOX_SHOTS names a folder for the files.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { test } from 'node:test'
import { exportDeckFile, exportSlateFile } from '../web/app/server/common/slate-export.mjs'
import exportSlate, { makeSlateFile } from '../web/app/server/actions/slate-export.mjs'
import { createRegistry } from '../web/app/server/actions/registry.mjs'
import { noteFont } from '../web/app/server/common/note-fonts.mjs'
import { renderSvgToPng } from '../web/app/server/common/render-svg.mjs'
import { slatePicture } from '../web/app/server/common/slate-picture.mjs'
import { pictureWords } from '../web/app/server/common/slate-words.mjs'
import { seenPieces } from '../web/app/server/common/seen-order.mjs'
import { designSheets } from '../web/app/imports/api/common/design/page-file.mjs'
import { readPages } from '../web/app/imports/api/common/design/pages.mjs'
import { addressIn, around, barsIn, barsOf, barSteps, crowdedIn, crowdedSteps, inkIn, inkSteps, laidWords, markAddresses, MOST_TILES_WITH_WORDS, MOST_WORDS, pagesSaid, pictureLine, turnSteps, wordTurns } from '../web/app/imports/api/common/design/page-words.mjs'
import { COUNT, covered, coveredParts, LINES, SAID, told, wordsOf } from './fixtures/design-pdf/covered.mjs'
import * as PAGES from './fixtures/design-pdf/pages.mjs'
import { readPdf } from './pdf-words-read.mjs'
import { measure, styleOf, textWidths } from '../web/app/server/common/text-widths.mjs'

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
/** The words of these notes as they are written into the file, whether they are seen or not. */
const wordsPlaced = async (nodes) => laidWords(await wordsOf(nodes), { wide: 1000, tall: 700, place: { x: 0, y: 0, width: 1000, height: 700 } }).words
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
test('a line with Arabic digits, or a sign beside Hebrew, is read in the order it is drawn in, and a covered one stays out', async () => {
  // (each piece from the left, <…> one that is read from the right; as the Unicode rules for such lines have it)
  const order = (text) => seenPieces(text)?.map(({ emoji, space, text: words, back }) => emoji ?? (space ? ' ' : back ? `<${words}>` : words)).join('|') ?? null
  const NINE = '\u0669', EIGHT = '\u0668', SHALOM = '\u05e9\u05dc\u05d5\u05dd'
  for (const [text, want] of [
    [`office ${NINE}`, `office| |${NINE}`], [`${NINE} office`, `${NINE}| |office`], [`${NINE} - ${EIGHT}`, `${EIGHT}| |<->| |${NINE}`], [`a${NINE}${EIGHT}b`, `a|${NINE}${EIGHT}|b`],
    [`${NINE}-${EIGHT} x`, `${EIGHT}|<->|${NINE}| |x`], [`${NINE}/${EIGHT} x`, `${NINE}/${EIGHT}| |x`], ['\u066a 5 abc', '\u066a 5 abc'], ['abc\u060c 5 def', 'abc\u060c 5 def'], [`(${NINE}) x`, `(|${NINE}|) x`],
  ]) assert.equal(order(text), want, text)
  assert.equal(order(`abc\u202e ${SHALOM}`), null, 'a line that sets its own order')
  assert.equal(order('Total 5 - 6'), 'Total 5 - 6')
  const note = (text, fontFamily = 'Roboto') => plainNote('a', text, { xPos: 40, yPos: 30, width: 420, height: 60, fontSize: 28, fontFamily, textXAlign: 'left', textAlign: 'left' })
  // One digit or letter swapped for another and covered: where the two pictures are the same, so are the words of the two files.
  // (plain numbers beside Hebrew are drawn in the fonts of the Hebrew, whatever the note's own is)
  for (const [text, at, other, font] of [[`${SHALOM} 1/2 3`, 2, '\u05e9', 'Georgia'], [`${SHALOM} 1/2 3`, 5, '7', 'Georgia'], [`office ${NINE}`, 7, '\u0663'], [`office ${NINE}`, 5, 'z'], [`office ${NINE} - ${EIGHT}`, 7, '\u0663'], [`${NINE} abc ${SHALOM}`, 0, '\u0663'], [`${NINE} abc ${SHALOM}`, 2, 'z']]) {
    const swapped = note(text.slice(0, at) + other + text.slice(at + 1), font), card = await cardOver(note(text, font), swapped)
    const [one] = await inFile([note(text, font), card]), [two] = await inFile([swapped, card])
    assert.equal(one, two, `${text}, its letter ${at} covered`)
    assert.ok((await inFile([note(text, font)]))[0].includes(text[at]), `${text}: seen without the card`)
  }
})
test('a last sign that leans or hangs out of its word\'s box, or is as fine as a hair, is not in the file under a card', async () => {
  for (const [text, more] of [["aff'", { fontFamily: 'Caveat', fontSize: 24, rotate: { rotationAngle: 15 } }], ['Tj_', { fontFamily: 'Bodoni Moda', fontSize: 10, fontWeight: '300', fontStyle: 'italic', rotate: { rotationAngle: 45 } }], ['j`', { fontFamily: 'Kalam', fontSize: 18, fontStyle: 'italic' }], ['Ta`', { fontFamily: 'Graduate', fontSize: 14, fontStyle: 'italic', letterSpacing: -0.1 }]]) {
    const note = (say) => plainNote('a', say, { xPos: 100, yPos: 100, width: 300, height: 90, textXAlign: 'left', textAlign: 'left', ...more })
    assert.ok((await inFile([note(text)]))[0].includes(text.at(-1)), `${text}: all of it is seen`)
    const [there] = await inFile([note(text), await cardOver(note(text), note(text.slice(0, -1)))])
    assert.ok(!there.includes(text.at(-1)), `${text}: "${there}"`)
  }
})
test('a thin letter in a line, of which the edge of a card leaves a hair, is not in the file and its page is named', async () => {
  const line = '\u05d0\u05d1\u05d2\u05d3\u05d4\u05d5\u05d6\u05d7\u05d8\u05d9\u05db\u05dc\u05de\u05e0', page = plainNote('page', '', { width: 1000, height: 300, backgroundColor: '#ffffff' })
  const note = plainNote('a', line, { xPos: 20, yPos: 60, width: 800, height: 60, fontSize: 20, textAlign: 'right', textXAlign: 'right' })
  const under = async (from) => (await exportSlateFile(await slatePicture(slateOf({ options: { name: 'S' }, nodes: [page, note, plainNote('card', '', { xPos: from, yPos: 65, width: 830 - from, height: 50, backgroundColor: '#ffd54f' })] })), { format: 'pdf' }))
  const { left, right } = await vavOf(note)
  const words = async (file) => (await readPdf(file.bytes))[0].runs.map(({ text }) => text).join('')
  const hair = await under(left + 0.35 * (right - left)), most = await under(left + 0.8 * (right - left))
  assert.ok(!(await words(hair)).includes('\u05d5'), 'a third of it shows'); assert.equal(hair.warnings.filter((one) => /could be partly covered/.test(one)).length, 1, hair.warnings.join())
  assert.ok((await words(most)).includes('\u05d5'), 'most of it shows'); assert.ok((await words(most)).includes('\u05d6'))
})
test('letters that touch, with nothing over them, are all in the file and nothing is said', async () => {
  // (a pale word behind them: their bars do not tell, and they are looked at by their ink)
  const page = plainNote('page', '', { width: 3600, height: 2400, backgroundColor: '#fbf7ee' }), mark = plainNote('mark', 'DRAFT', { xPos: 0, yPos: 0, width: 1500, height: 900, fontSize: 560, foregroundColor: '#f1e9d6', backgroundColor: 'transparent' })
  const lines = [['Quiet hours for low alarms', 26.2], ['I chart at 3 a.m., one-handed.', 130], ['of 40 said alarms drown today\u2019s signal', 70]]
  for (const fontStyle of ['normal', 'italic']) {
    const file = await exportSlateFile(await slatePicture(slateOf({ options: { name: 'S' }, nodes: [page, mark, ...lines.map(([text, fontSize], i) => plainNote(`t${i}`, text, { xPos: 30, yPos: 20 + i * 280, width: 1440, height: 250, fontSize, fontFamily: 'Caveat', fontStyle, backgroundColor: 'transparent' }))] })), { format: 'pdf' })
    const words = (await readPdf(file.bytes))[0].runs.map(({ text }) => text).join('')
    for (const [text] of lines) for (const word of text.split(' ')) assert.ok(words.includes(word), `${fontStyle}: "${word}" of "${text}" in "${words}"`)
    assert.deepEqual(file.warnings, [])
  }
})
test('letters set apart, of an alphabet whose signs join: what follows them is looked for where it is drawn', async () => {
  for (const words of ['\u0bb5\u0bbf\u0bb2\u0bc8 \u0bb0\u0bc2\u0baa\u0bbe\u0baf\u0bcd', '\u1781\u17d2\u1798\u17c2\u179a', '\u101b\u103e\u1031\u1037 \u1000\u103b\u1015\u103a']) for (const letterSpacing of [0.3, -0.1]) {
    const note = (last) => plainNote('a', `${words} ${last}`, { xPos: 100, yPos: 100, width: 800, height: 90, fontSize: 28, letterSpacing, textXAlign: 'left', textAlign: 'left' }), card = await cardOver(note('\u0e53\u0e54'), note('\u0e59\u0e58'))
    const [[one], [two]] = [await inFile([note('\u0e53\u0e54'), card]), await inFile([note('\u0e59\u0e58'), card])]
    assert.equal(one, two, `${words}, set ${letterSpacing} apart`)
    assert.ok((await inFile([note('\u0e53\u0e54')]))[0].includes('\u0e53\u0e54'), `${words}: seen without the card`)
  }
})
test('small words wholly under a very large letter of another note, far past its own box: not in the file', async (t) => {
  const small = (text, x, y) => plainNote('small', text, { xPos: x - 4, yPos: y - 8, width: 60, height: 25, fontSize: 8, textXAlign: 'left', textAlign: 'left', backgroundColor: 'transparent', foregroundColor: '#cc0000' })
  const large = (text) => plainNote('large', text, { xPos: 300, yPos: 200, width: 600, height: 400, fontSize: 240, fontWeight: '700', textXAlign: 'middle', textAlign: 'center', backgroundColor: 'transparent' }), ends = [plainNote('e1', '', { width: 8, height: 8 }), plainNote('e2', '', { xPos: 1192, yPos: 792, width: 8, height: 8 })]
  const dots = async (...nodes) => sharp((await makeSlateFile({ shareId: 'S1', options: { name: 'S' }, nodes: [...ends, ...nodes] }, { format: 'png', scale: 2 })).bytes).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  let hidden = 0
  // (one sign as wide as a phrase; marks heaped under a letter; a sign its font gives no width)
  for (const letter of ['\ufdfd', 'Q\u0323\u0331\u0331\u0331\u0331\u0331\u0331', '\u0dd2']) {
    // The boxes this machine's font fills with the letter's ink: the one farthest down or up, and the one farthest aside.
    const { data, info } = await dots(large(letter)), edge = (info.width / 2 - 1200) / 2, dark = (x, y) => data[(Math.round((y + edge) * 2) * info.width + Math.round((x + edge) * 2)) * 3] < 5, filled = []
    for (let y = 0; y < 790; y += 4) for (let x = 0; x < 1170; x += 6) if ([0, 3, 6, 9].every((down) => [0, 4, 8, 12, 16, 20, 24].every((along) => dark(x + along, y + down)))) filled.push([x, y])
    const far = (side, middle) => filled.toSorted((a, b) => Math.abs(b[side] - middle) - Math.abs(a[side] - middle))[0]
    for (const [x, y] of filled.length ? [far(1, 400), far(0, 600)] : []) {
      if (!(await dots(small('4821', x, y), large(letter))).data.equals((await dots(large(letter))).data)) continue
      hidden += 1
      const [text] = await inFile([...ends, small('4821', x, y), large(letter)])
      assert.ok(!/[4821]/.test(text), `under ${letter} at ${x}, ${y}: ${text}`)
      // (and on a presentation's steps: the whole slate, level and as a camera rolls)
      const steps = [0, 12, -75].map((roll) => ({ box: { x: -100, y: -100, width: 1400, height: 1000 }, fill: 0.9, hide: [], camera: { fill: 0.9, roll } }))
      const deck = await exportDeckFile(await slatePicture(slateOf({ options: { name: 'S' }, nodes: [...ends, small('4821', x, y), large(letter)] })), steps, { format: 'pdf', name: 'Steps' })
      for (const [i, { runs }] of (await readPdf(deck.bytes)).entries()) assert.ok(!runs.some((run) => /[4821]/.test(run.text)), `under ${letter} at ${x}, ${y}, step ${i + 1}`)
    }
  }
  t.diagnostic(`${hidden} places covered`)
  assert.ok(hidden > 1, `${hidden} places covered`)
})
test('letters set apart, signs over and under them, in a line set by its end or its middle: a covered number is not in the file', async () => {
  // (the renderer sets such a sign with its letter, and the picture reckons a gap for each: the line stands that much further on)
  for (const [before, after] of [['\u178f\u1798\u17d2\u179b\u17c3 ', ' \u179a\u17c0\u179b'], ['\u0e19\u0e49\u0e33 ', ' \u0e17\u0e35\u0e48'], ['\u0645\u064e\u0631\u0652\u062d\u064e\u0628\u064b\u0627 ', ' x']]) for (const [letterSpacing, side] of [[-0.1, 'right'], [0.3, 'middle']]) {
    const note = (number) => plainNote('a', before + number + after, { xPos: 100, yPos: 100, width: 700, height: 90, fontSize: 28, letterSpacing, textXAlign: side, textAlign: side }), card = await cardOver(note('7'), note('6'))
    const [[one], [two], [open]] = [await inFile([note('7'), card]), await inFile([note('6'), card]), await inFile([note('7')])]
    assert.deepEqual([one, /7/.test(one), /7/.test(open)], [two, false, true], `${before}, set ${letterSpacing} apart, ${side}`)
  }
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
test('a heading that runs past the edge of its page, level and turned: only the letters on the page are in the file', async () => {
  for (const rotationAngle of [0, 8]) {
    const { slate } = structuredClone(PAGES.accents)
    slate.nodes.push(like('long', { text: 'Opening night with Somebodyfamous Unannouncedguest', xPos: 1650, yPos: 1330, width: 2400, height: 90, fontSize: 44, rotate: { rotationAngle } }))
    const { read: [page] } = await made(`edge-${rotationAngle}`, slate), text = said(page)
    assert.ok(text.includes('Opening') && !text.includes('guest'), text)
    for (const { at, wide, text: word } of page.runs) assert.ok(at[4] >= -1 && at[4] + at[0] * wide <= page.size[0] + 12, `"${word}" ends ${Math.round(at[4] + at[0] * wide)} of ${page.size[0]}`)
  }
})
// (a wide slate is looked over at a fraction of its size: there a dot of the word beside or above stood in the covered word's box)
for (const [kind, angle] of [...Object.keys(SAID).map((one) => [one, 0]), ['the second line', -30]]) {
  test(`${kind} of a note is covered${angle ? ', the note turned' : ''}: not in the file on a slate of any width, and every word that is seen is`, async () => {
    for (const fontSize of [14, 20]) for (const wide of [1500, 3500, 4500, 6000, 8000, 11_000, 14_000]) {
      const nodes = [...await covered(kind, { fontSize, angle }), like('far', { text: 'far', xPos: wide - 100, yPos: 0, width: 100, height: 40, fontSize: 14, pageId: undefined, rotate: undefined, link: undefined })]
      const { read, warnings } = await made(`covered-${kind}-${angle}-${fontSize}-${wide}`, { options: { name: 'C' }, nodes })
      assert.deepEqual(told(read), [2 * COUNT, []], `size ${fontSize}, ${wide} wide`)
      assert.ok(!warnings.some((one) => /part of the picture/.test(one)), 'nothing is said of words nobody sees')
    }
  })
}
// (a line in Chinese, Japanese or Thai is one word to the file: a card over a part of it hid nothing of it there)
for (const [kind, line] of Object.entries(LINES)) for (const angle of [0, -30]) {
  test(`${kind}: a part of a line without spaces is covered${angle ? ', the note turned' : ''}: that part is not in the file, and what is seen stands in it in one piece`, async () => {
    for (const fontSize of [14, 20]) for (const wide of [1600, 4500, 14_000]) {
      const { nodes, seen } = await coveredParts(line, { fontSize, angle, y: 300 }), far = like('far', { text: 'far', xPos: wide - 100, yPos: 0, width: 100, height: 40, fontSize: 14, pageId: undefined, rotate: undefined, link: undefined })
      const { read, warnings } = await made(`parts-${kind}-${angle}-${fontSize}-${wide}`, { options: { name: 'C' }, nodes: [...nodes, far] })
      const there = read.flatMap(({ runs }) => runs.map(({ text }) => text.normalize('NFC'))).filter((text) => text.trim() && text !== 'far').sort(), want = seen.flat().map((text) => text.normalize('NFC')).sort(), at = `size ${fontSize}, ${wide} wide`
      assert.deepEqual(there, want, at)
      assert.ok(!warnings.some((one) => /part of the picture/.test(one)), at)
    }
  })
}
// (the server lays letters out that only its own fonts hold by a guess of how wide they are: words stood up to a third of their line beside their ink)
const GUESSED = { Kannada: 'ಸರಿಯಾದ ಉತ್ತರ ಯಾವುದು ಮೈಸೂರು', Burmese: 'ကျောင်းသားများ စာကြည့်တိုက်သို့ သွားကြသည် ရန်ကုန်', Armenian: 'Այսօրվա հանդիպմանը կքննարկենք Երևան', Tamil: 'இன்றைய கூட்டத்தில் புதிய திட்டத்தை', Korean: '오늘 회의에서 새로운 서울', Arabic: 'ما هي عاصمة فرنسا الجواب باريس', Hebrew: 'מהי בירת צרפת התשובה פריז', mixed: 'Plan B ಸರಿಯಾದ ಉತ್ತರ 2027' }
const plainNote = (id, text, more) => ({ options: { id, text, xPos: 0, yPos: 0, width: 900, height: 60, vectorPath: 'rectangle', fontFamily: 'Roboto', fontSize: 24, backgroundColor: '#ffffff', foregroundColor: '#000000', borderWidth: 0, ...more } })
/** The columns of a picture where two slates of the same size differ, in the slate's units: [from, to] or null. */
async function between(one, other) {
  const [a, b] = await Promise.all([one, other].map(async (nodes) => sharp((await makeSlateFile({ shareId: 'G', options: { name: 'G' }, nodes: structuredClone(nodes) }, { format: 'png', scale: 2 })).bytes).removeAlpha().raw().toBuffer({ resolveWithObject: true })))
  assert.deepEqual([a.info.width, a.info.height], [b.info.width, b.info.height])
  let from = Infinity, to = -1
  for (let i = 0; i < a.data.length; i += 3) if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 24) { const x = (i / 3) % a.info.width; from = Math.min(from, x); to = Math.max(to, x + 1) }
  return to < 0 ? null : [from / 2 - 40, to / 2 - 40]
}
for (const [kind, line] of Object.entries(GUESSED)) test(`${kind}: words lie on their ink, all are in the file, and one under a card is not`, async () => {
  for (const textXAlign of ['left', 'middle', 'right']) {
    const note = plainNote('a', line, { textXAlign, textAlign: textXAlign }), [ink, words] = await Promise.all([between([note], [plainNote('a', '', {})]), wordsOf([note])])
    const runs = words[0].lines.flat().filter(({ text }) => text !== ' '), name = `${textXAlign}`
    const ends = [Math.min(...runs.map(({ x }) => x)), Math.max(...runs.map(({ x, width }) => x + width))]
    assert.ok(Math.abs(ends[0] - ink[0]) < 5 && Math.abs(ends[1] - ink[1]) < 5, `${name}: words ${ends.map(Math.round)}, ink ${ink.map(Math.round)}`)
    const said = async (nodes) => { const { read, warnings } = await made(`guessed-${kind}-${textXAlign}`, { options: { name: 'G' }, nodes }); return { there: read.flatMap((page) => page.runs.map(({ text }) => text.normalize('NFC'))).filter((text) => text.trim()), told: warnings.some((one) => /part of the picture/.test(one)) } }
    const whole = await said([note])
    assert.deepEqual([whole.there.length, whole.told], [runs.length, false], name)
    for (const i of runs.keys()) {
      const { x, width } = runs[i], { there, told: named } = await said([note, plainNote('card', '', { xPos: x - 2, width: width + 4, backgroundColor: '#ffd54f' })])
      assert.deepEqual([there, named], [whole.there.filter((text) => text !== whole.there[i]), false], `${name}, word ${i} covered`)
    }
  }
})
test('a renderer that cannot measure letters of its own fonts: their words stay out, their page is named, and the others are there', async () => {
  const nodes = [plainNote('a', GUESSED.Kannada), plainNote('b', 'Plan B', { yPos: 100 }), plainNote('c', 'Plan C ಸರಿಯಾದ', { yPos: 200 })]
  const render = async (svg, how) => { if (svg.includes('#ff0000')) throw new Error('no'); return renderSvgToPng(svg, how) }
  const { bytes, warnings } = await makeSlateFile({ shareId: 'G', options: { name: 'G' }, nodes }, { format: 'pdf', render }), [page] = await readPdf(bytes)
  assert.deepEqual(page.runs.map(({ text }) => text).filter((text) => text.trim()), ['Plan', 'B', 'Plan', 'C'])
  assert.ok(warnings.some((one) => /^Some words .*part of the picture/.test(one)), warnings.join())
})
test('an address broken over lines opens the whole of it; where a part of it is not seen, nothing', async () => {
  const whole = 'https://forms.example.com/pages/responsepage.aspx?id=abc123', note = (id, text, more) => plainNote(id, text, { width: 170, height: 160, fontSize: 14, ...more })
  const links = async (nodes) => (await made('addresses', { options: { name: 'G' }, nodes })).read.flatMap((page) => page.links.map(({ url }) => url))
  const open = await links([note('a', whole)])
  assert.ok(open.length > 1 && open.every((url) => url === whole), open.join())
  assert.deepEqual(await links([note('a', whole), plainNote('card', '', { yPos: 100, width: 170, backgroundColor: '#ffd54f' })]), [])
  // (a line that ends where its author ended it is an address of its own)
  assert.deepEqual(await links([plainNote('a', 'https://a.example.com/x\nnext', { height: 90 })]), ['https://a.example.com/x'])
  // (whose text nobody knows: the end of a line may be half of an address)
  const line = (text) => [{ text }], [[half], [rest], [own]] = markAddresses([line('https://www.example.com'), line('/plans'), line('Yours')], undefined)
  assert.deepEqual([half.opens, rest.opens, own.opens, markAddresses([line('https://www.example.com')], undefined)[0][0].opens], [null, undefined, undefined, undefined])
  assert.deepEqual((await links([plainNote('a', '(see https://en.example.org/wiki/Mercury_(planet)).')])).map(decodeURIComponent), ['https://en.example.org/wiki/Mercury_(planet)'])
})
test('an address opens itself and no other: two that differ in their capitals, a line that ends in the beginning of another, signs around it', async () => {
  const opened = (text, ...lines) => markAddresses(lines.map((line) => line.split(' ').map((word) => ({ text: word }))), text).flat().map(({ opens }) => opens?.url ?? null)
  assert.deepEqual(opened('Ours https://bit.ly/3xYzAb theirs https://bit.ly/3XyZaB', 'Ours https://bit.ly/3xYzAb', 'theirs https://bit.ly/3XyZaB'), [null, 'https://bit.ly/3xYzAb', null, 'https://bit.ly/3XyZaB'])
  assert.deepEqual(opened('https://shop.example.com/p1\n2 pieces\nhttps://shop.example.com/p12', 'https://shop.example.com/p1', '2 pieces', 'https://shop.example.com/p12'), ['https://shop.example.com/p1', null, null, 'https://shop.example.com/p12'])
  assert.deepEqual(opened('see https://bit.ly/3xYzAb now', 'SEE HTTPS://BIT.LY/3XYZAB NOW'), [null, 'https://bit.ly/3xYzAb', null], 'written in capitals by its style')
  // (its words not in the text's order: only what is told apart opens)
  assert.deepEqual(opened('one https://bit.ly/3xYzAb https://bit.ly/3XyZaB', 'https://bit.ly/3XYZAB one'), [null, null])
  const alone = ['„https://example.com/a“', '«https://example.com/a»', '[https://example.com/a]', 'https://example.com/a…', 'https://example.com/a。', 'https://example.com/a,https://example.com/b']
  assert.deepEqual(alone.map(addressIn), [...Array(5).fill('https://example.com/a'), null])
})
test('half a word is told: only its top or its feet are seen above or under a card', async () => {
  const text = 'Meeting moved to Thursday', part = [plainNote('a', text, { width: 400, height: 60, fontSize: 20, textXAlign: 'left', textAlign: 'left' })], [{ lines: [[run]] }] = await wordsOf(part), feet = run.y + run.base
  const under = async (top, bottom) => { const { read: [page], warnings } = await made('half', { options: { name: 'H' }, nodes: [...part, plainNote('card', '', { xPos: -10, yPos: feet - top, width: 420, height: top - bottom, backgroundColor: '#ffd54f' })] }); return [page.runs.length > 0, warnings.some((one) => /part of the picture/.test(one))] }
  for (const top of [8, 10, 12]) assert.deepEqual(await under(top, -20), [false, true], `its feet covered, up to ${top} above them`)
  for (const bottom of [3, 5]) assert.deepEqual(await under(40, bottom), [false, true], `its top covered, down to ${bottom} above its feet`)
  assert.deepEqual(await under(40, -20), [false, false], 'all of it covered: nothing to tell')
  assert.deepEqual(await under(2, -20), [true, false], 'all but the feet of it seen: it is in the file')
})
test('a word that stands on the foot or the edge of its page begins on it, so a reader of the file finds it', async () => {
  const page = { options: { id: 'p', text: '', xPos: 0, yPos: 0, width: 400, height: 300, vectorPath: 'rectangle', shape: 'rectangle', backgroundColor: '#ffffff', borderWidth: 0, page: { unit: 'px', w: 400, h: 300 } } }
  for (const [yPos, more] of [[256, {}], [260, {}], [120, { xPos: -188, textXAlign: 'middle', rotate: { rotationAngle: -90 } }]]) {
    const { read: [{ runs, size }] } = await made('foot', { options: { name: 'F' }, nodes: [page, plainNote('t', 'SUMMER', { xPos: 10, yPos, width: 380, height: 60, fontSize: 48, pageId: 'p', textXAlign: 'left', textAlign: 'left', ...more })] })
    assert.ok(runs.length, `at ${yPos}`)
    for (const { at } of runs) assert.ok(at[4] >= 0.4 && at[4] <= size[0] - 0.4 && at[5] >= 0.4 && at[5] <= size[1] - 0.4, `${at.slice(4)} on ${size}`)
  }
  const { read: [low], warnings } = await made('foot-half', { options: { name: 'F' }, nodes: [page, plainNote('t', 'SUMMER', { xPos: 10, yPos: 276, width: 380, height: 60, fontSize: 48, pageId: 'p' })] })
  assert.deepEqual([low.runs.length, warnings.some((one) => /part of the picture/.test(one))], [0, true], 'the page ends in the upper half of the word: told')
})
test('a long low row of notes: every word is found, and one under a card is not', async () => {
  for (const [count, fontSize, width, height, gap] of [[22, 110, 770, 120, 110], [12, 100, 700, 110, 100], [27, 32, 208, 120, 20]]) {
    const row = Array.from({ length: count }, (_, i) => plainNote(`r${i}`, `Step${i} go`, { xPos: i * (width + gap), width, height, fontSize, textXAlign: 'left', textAlign: 'left' })), words = (read) => read.flatMap((page) => page.runs.map(({ text }) => text)).filter((text) => text.trim())
    assert.equal(words((await made(`row-${count}`, { options: { name: 'R' }, nodes: row })).read).length, 2 * count, `${count} notes`)
    const [{ lines: [[, , go]] }] = await wordsOf([row[0]])
    const { read } = await made(`row-${count}-card`, { options: { name: 'R' }, nodes: [...row, plainNote('card', '', { xPos: go.x - 1, width: go.width + 2, height, backgroundColor: '#ffd54f' })] })
    assert.deepEqual([words(read).length, words(read).filter((text) => text === 'go').length], [2 * count - 1, count - 1], `${count} notes, one word covered`)
  }
})
test('a letter goes with what covers it: the last of a word, a narrow one inside it, and all of which only the feet are seen', async () => {
  for (const [text, from, to, want] of [['code7391', 7, 8, ['code739']], ['Answer:B', 7, 8, ['Answer:']], ['Kennwill', 6, 7, ['Kennwi', 'l']], ['x=5', 2, 3, ['x=']]]) for (const fontSize of [14, 24, 48]) {
    const note = plainNote('a', text, { fontSize, textXAlign: 'left', textAlign: 'left' }), [{ lines: [[run]] }] = await wordsOf([note]), letters = run.letters()
    const card = plainNote('card', '', { xPos: run.x + letters[from].from * run.width, width: (letters[to - 1].to - letters[from].from) * run.width, backgroundColor: '#ffd54f' })
    const { read: [page] } = await made(`last-${fontSize}`, { options: { name: 'L' }, nodes: [note, card] })
    assert.deepEqual(page.runs.map(({ text: some }) => some), want, `${text} at ${fontSize}`)
    const feet = await made(`feet-${fontSize}`, { options: { name: 'L' }, nodes: [note, plainNote('card', '', { height: run.y + run.base - 0.22 * fontSize, backgroundColor: '#ffd54f' })] })
    assert.deepEqual(feet.read.flatMap((one) => one.runs), [], `the feet of ${text} at ${fontSize}`)
  }
})
test('marks, single letters and an emoji are words like others, in narrow letters and small on a wide slate', async () => {
  const say = ['one - two \u2022 four', 'a . b , c ! d', 'x_y _ z * w', 'l i ; Ship 🎉! now'], nodes = ['Roboto', 'Great Vibes', 'Oswald', 'Dancing Script'].flatMap((fontFamily, f) => say.map((text, i) => like(`m${f}-${i}`, { text, fontFamily, fontSize: 14, xPos: i * 340 + f * 0.3, yPos: f * 100 + i * 0.7, width: 330, height: 80, pageId: undefined, rotate: undefined, link: undefined })))
  for (const wide of [1400, 9000]) {
    const { read: [page] } = await made(`marks-${wide}`, { options: { name: 'M' }, nodes: [...nodes, like('far', { ...nodes[0].options, id: 'far', text: 'far', xPos: wide - 100 })] })
    assert.equal(page.runs.filter(({ text }) => text.trim() && text !== 'far').length, 4 * say.join(' ').split(' ').length, `${wide} wide: ${said(page)}`)
  }
})
test('headings that lean over one another are all in the file; words nobody could look for are named', async () => {
  const heading = (i, more) => like(`h${i}`, { text: `Heading${i} customer onboarding and support`, xPos: i * 30, yPos: 0, width: 300, height: 24, fontSize: 14, pageId: undefined, link: undefined, rotate: { rotationAngle: -45 }, ...more })
  const { read: [page], warnings } = await made('leaning', { options: { name: 'H' }, nodes: Array.from({ length: 12 }, (_, i) => heading(i)) })
  assert.equal(page.runs.filter(({ text }) => text.startsWith('Heading')).length, 12, said(page))
  assert.ok(!warnings.some((one) => /part of the picture/.test(one)))
  // (nine texts through one another: six are looked for in turns)
  const heap = await made('heap', { options: { name: 'H' }, nodes: Array.from({ length: 9 }, (_, i) => heading(i, { xPos: i * 3, yPos: i * 3, rotate: undefined, backgroundOpacity: 0 })) })
  assert.ok(heap.read[0].runs.length > 0)
  assert.ok(heap.warnings.includes('Some words or letters in this PDF could be partly covered, so they are only part of the picture: they cannot be selected, searched or read aloud.'), heap.warnings.join())
})
const inFile = async (nodes) => { const { read, warnings } = await made('signs', { options: { name: 'S' }, nodes: [plainNote('page', '', { width: 1000, height: 700, backgroundColor: '#ffffff' }), ...nodes] }); return [read.map(said).join('\n').trim(), warnings.some((one) => /part of the picture/.test(one)), read.flatMap(({ links }) => links.map(({ url }) => url))] }
/** Where the sixth letter of a line read from the right stands: the sixth stretch of columns with ink in them, counted from the right. */
async function vavOf(note) {
  const { pictureBounds } = await import('../web/app/server/common/slate-export-svg.mjs'), picture = await slatePicture(slateOf({ options: { name: 'S' }, nodes: [plainNote('page', '', { width: 1000, height: 300, backgroundColor: '#ffffff' }), note] }))
  const { data, info } = await sharp((await exportSlateFile(picture, { format: 'png', scale: 4 })).bytes).removeAlpha().raw().toBuffer({ resolveWithObject: true }), frame = pictureBounds(picture), scale = info.width / frame.width, runs = []
  for (let x = info.width - 1; x >= 0; x -= 1) {
    let dark = false
    for (let y = Math.ceil((60 - frame.y) * scale); y < (118 - frame.y) * scale; y += 1) if (data[(y * info.width + x) * info.channels] < 128) dark = true
    if (dark) { if (runs.at(-1)?.[0] === x + 1) runs.at(-1)[0] = x; else runs.push([x, x]) }
  }
  return { left: frame.x + runs[5][0] / scale, right: frame.x + (runs[5][1] + 1) / scale }
}
/** A card over all that is drawn otherwise in the one note than in the other. */
async function cardOver(note, other) {
  const { pictureBounds } = await import('../web/app/server/common/slate-export-svg.mjs'), ends = [plainNote('page', '', { width: 1000, height: 300, backgroundColor: '#ffffff' })]
  const dots = async (one) => { const picture = await slatePicture(slateOf({ options: { name: 'S' }, nodes: [...ends, one] })); return { ...await sharp((await exportSlateFile(picture, { format: 'png', scale: 4 })).bytes).removeAlpha().raw().toBuffer({ resolveWithObject: true }), frame: pictureBounds(picture) } }
  const [a, b] = [await dots(note), await dots(other)], { width, channels } = a.info, scale = width / a.frame.width // (a large picture is drawn smaller than asked)
  let [left, right, top, end] = [Infinity, 0, Infinity, 0]
  for (let i = 0; i < a.data.length; i += 1) if (a.data[i] !== b.data[i]) { const x = Math.floor(i / channels) % width, y = Math.floor(i / channels / width); left = Math.min(left, x); right = Math.max(right, x + 1); top = Math.min(top, y); end = Math.max(end, y + 1) }
  return plainNote('card', '', { xPos: a.frame.x + left / scale - 0.3, yPos: a.frame.y + top / scale - 0.3, width: (right - left) / scale + 0.6, height: (end - top) / scale + 0.6, backgroundColor: '#223344' })
}
test('one thin sign under a strip just as large as it is not in the file: a minus, a dash, a dot, a degree', async () => {
  // (from, to: where the sign's ink is, in sizes above the letters' feet)
  for (const [text, at, from, to, want] of [['-500', 0, 0.38, 0.22, '500'], ['500-', 3, 0.38, 0.22, '500'], ['5.', 1, 0.14, -0.04, '5'], ['20\u00b0', 2, 0.76, 0.42, '20'], ['a_', 1, 0.02, -0.13, 'a']]) for (const fontSize of [14, 24, 32, 48]) for (const fontFamily of ['Roboto', 'Inter']) {
    const note = plainNote('a', text, { xPos: 100, yPos: 100, width: 400, height: 100, fontSize, fontFamily, textXAlign: 'left', textAlign: 'left' }), [{ lines: [[run]] }] = await wordsOf([note]), { from: left, to: right } = run.letters()[at]
    const strip = plainNote('strip', '', { xPos: run.x + left * run.width, width: (right - left) * run.width, yPos: run.y + run.base - from * fontSize, height: (from - to) * fontSize }), name = `${text} in ${fontFamily} ${fontSize}`
    assert.equal((await inFile([note]))[0], text, name)
    const [there] = await inFile([note, strip])
    // (more than the sign may stay out, never less)
    assert.ok(!there.includes(text[at]) && want.includes(there), `${name}: "${there}"`)
    if (fontSize > 20) assert.equal(there, want, name)
  }
})
test('a dot under a card stays out where the letter before it leans over its place, or has thin strokes there', async () => {
  const leaning = [['T.', { fontSize: 30, fontStyle: 'italic', rotate: { rotationAngle: -30 } }], ['AVAT\u2026', { fontSize: 18, fontFamily: 'Great Vibes' }], ['m\u00b2', { fontSize: 10, fontWeight: '700', fontStyle: 'italic', fontFamily: 'Patrick Hand', rotate: { rotationAngle: 15 } }]]
  for (const [text, more] of leaning) for (const by of [0, 0.27, 0.61]) {
    const note = (say) => plainNote('a', say, { xPos: 100 + by, yPos: 100 + by, width: 400, height: 100, textXAlign: 'left', textAlign: 'left', ...more }), letters = [...text], sign = letters.pop(), [{ lines: [[run]] }] = await wordsOf([note(text)])
    const { from, to } = run.letters().at(-1), turn = (run.angle * Math.PI) / 180, [up, down] = sign === '\u00b2' ? [0.9, 0.36] : [0.22, -0.06]
    const [along, high, width, height] = [((from + to) / 2) * run.width, run.base - ((up + down) / 2) * run.size, (to - from) * run.width + 1, (up - down) * run.size]
    const strip = plainNote('strip', '', { xPos: run.x + along * Math.cos(turn) - high * Math.sin(turn) - width / 2, width, yPos: run.y + along * Math.sin(turn) + high * Math.cos(turn) - height / 2, height, rotate: more.rotate })
    assert.ok((await inFile([note(text)]))[0].includes(text), `${text}: all of it is seen`)
    const [there] = await inFile([note(text), strip])
    assert.ok(!there.includes(sign), `${text} at ${by}: "${there}"`)
  }
})
test('small words under large ones of their own note are not in the file, and lines set close are', async () => {
  const note = (text, more) => plainNote('a', text, { xPos: 100, yPos: 60, width: 800, height: 600, textXAlign: 'middle', textYAlign: 'top', foregroundColor: '#113355', ...more })
  for (const big of ['\u{1f7e6}', '\u2588']) for (const [small, large] of [[8, 300], [14, 160]]) {
    const [there] = await inFile([note(`SECRET\n${big}`, { fontSize: small, textLines: [{ fontSize: small, color: '#cc0000' }, { fontSize: large, color: '#113355' }] })])
    assert.ok(!there.includes('SECRET'), `${big} ${large} over ${small}: "${there}"`)
  }
  for (const lineHeight of [0.8, 1, 1.3]) assert.deepEqual(await inFile([note('Gypsy quiz\nJust play', { fontSize: 40, lineHeight })]), ['Gypsy quiz\nJust play', false, []], `lines ${lineHeight} apart`)
})
test('an emoji of another note over a word hides it, and a sign asked for as a letter has the color of its words', async () => {
  const word = plainNote('a', '4821', { xPos: 480, yPos: 330, width: 60, height: 30, fontSize: 14 }), over = (text, more) => plainNote('b', text, { xPos: 200, yPos: 100, width: 620, height: 490, fontSize: 300, backgroundColor: 'transparent', textXAlign: 'middle', ...more })
  assert.ok(!(await inFile([word, over('\u{1f7e6}')]))[0].includes('4821'))
  assert.ok((await inFile([over('\u{1f7e6}'), { options: { ...word.options, backgroundColor: 'transparent' } }]))[0].includes('4821'), 'it lies on the emoji')
  for (const text of ['\u2b50\ufe0e', '\u26a1\ufe0e', '\u{1f512}\ufe0e']) assert.deepEqual(await inFile([plainNote('a', text, { foregroundColor: '#ffffff', fontSize: 48 }), plainNote('b', 'Seen', { yPos: 200 })]), ['Seen', false, []], text)
})
test('signs that are not drawn are not in the file, nor in its links, but for those that join letters and make one emoji of several', async () => {
  const hidden = String.fromCodePoint(...Array.from('SECRET', (letter) => 0xe0000 + letter.charCodeAt(0))), joined = ['\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645', '\u{1f469}\u200d\u{1f469}\u200d\u{1f467}', '\u2764\ufe0f', '1\ufe0f\u20e3', '\u{1f3f4}\u{e0067}\u{e0062}\u{e0065}\u{e006e}\u{e0067}\u{e007f}']
  const words = async (text) => (await wordsPlaced([plainNote('a', text)])).map(({ text: one }) => one).join('')
  for (const text of [hidden, '\ufe00\ufe01\ufe02', '\u200b\u200d\u200c\u2060', '\u2066\u2069\u034f', '\u3164\uffa0\u115f', '\u2800\u2800']) assert.equal(await words(`Plan${text}`), 'Plan', [...text].map((one) => one.codePointAt(0).toString(16)).join(' '))
  for (const text of joined) assert.equal(await words(text), text)
  assert.equal(await words(`\u{1f3f4}${hidden}`), '\u{1f3f4}')
})
test('a note opens its address only where it shows that it does', async () => {
  const link = (show) => ({ link: { show, type: 'url', data: 'https://example.com/plan' } })
  assert.deepEqual((await inFile([plainNote('a', 'Seen', link(true))]))[2], ['https://example.com/plan'])
  for (const show of [false, undefined]) assert.deepEqual((await inFile([plainNote('a', 'Seen', link(show))]))[2], [], String(show))
})
test('words that fail never cost the file: at any moment it goes on with its pictures, and says what they lack', async () => {
  const slate = { options: { name: 'n' }, nodes: [plainNote('a', 'Plain words'), plainNote('b', 'Half hidden words', { yPos: 200 }), plainNote('c', '', { xPos: 60, yPos: 190, width: 60 })] }
  let calls = 0, drawn = 0, fails = Infinity
  const now = () => { calls += 1; if (calls === fails) throw new Error('no clock'); return Date.now() }
  const render = async (svg, how) => { const out = await renderSvgToPng(svg, how); if (!how?.raw) drawn = calls; return out }
  const file = async (at) => { calls = 0; fails = at; return makeSlateFile(slateOf(slate, 'NOW'), { format: 'pdf', render, now, deadline: Date.now() + 60_000 }) }
  await file(Infinity)
  const from = drawn + 2, to = calls - 1 // (the first after the picture asks whether its own time is up, the last how long all of it took)
  assert.ok(to - from > 5, `${from} to ${to}`)
  let without = 0
  for (let at = from; at <= to; at += 1) {
    const { bytes, warnings } = await file(at), [{ text }] = await readPdf(bytes)
    if (!text) { without += 1; assert.ok(warnings.includes(ALONE), `${at}: ${warnings}`) }
  }
  assert.ok(without > 0)
})
test('a note whose words cannot be read is missed on its own page, and only there', async (t) => {
  const font = noteFont({ family: 'Roboto' }), { long } = font, slate = { options: { name: 'n' }, nodes: [plainNote('a', 'Plain words'), plainNote('b', 'Peculiar words', { yPos: 1500 })] }
  t.after(() => { font.long = long })
  const render = async (svg, how) => { font.long = (word, ...rest) => { if (word === 'Peculiar') throw new Error('no'); return long(word, ...rest) }; return renderSvgToPng(svg, how) }
  const { read, warnings } = await made('unread', slate, { layout: 'tiled', render }), at = read.findIndex(({ text }) => /Plain/.test(text))
  assert.ok(read.length > 1 && at >= 0); assert.ok(read.every(({ text }) => !/Peculiar/.test(text)))
  const [line] = warnings.filter((one) => /selected, searched/.test(one))
  assert.ok(line, 'it says so'); assert.doesNotMatch(line, new RegExp(`page ${at + 1}\\b`))
})
test('of two notes with one id, neither one\'s words open the other\'s address', async () => {
  const [there, , links] = await inFile([plainNote('a', 'Seen'), plainNote('a', 'Other', { yPos: 200, link: { show: true, type: 'url', data: 'https://example.com/other' } })])
  assert.ok(there.includes('Seen'))
  assert.deepEqual(links, [])
})
// this thread's own work in ms: what a server's other requests wait for, and no time a busy machine gives to other programs
const ownWork = () => { const { user, system } = process.threadCpuUsage(); return (user + system) / 1000 }
test('which words lie over others is found in short steps, however many lie on one place', () => {
  const words = (id, x, y, count, angle = 0, size = 14) => {
    const turn = (angle * Math.PI) / 180, cos = Math.cos(turn), sin = Math.sin(turn), at = (u, v) => ({ x: x + u * cos - v * sin, y: y + u * sin + v * cos })
    return { id, lines: Array.from({ length: Math.ceil(count / 6) }, (_, line) => Array.from({ length: Math.min(6, count - line * 6) }, (__, i) => ({ text: 'word', ...at(i * size * 3.4, line * size * 1.4), width: size * (1 + ((i * 7 + count) % 3)), height: size * 1.25, size, base: size, angle }))) }
  }
  // the plain way, every word with every word of every other note: turned boxes lie over one another unless a side of one keeps them apart (one of them as large as its ink may be)
  const corners = ({ x, y, width, height, size, angle }, reach) => {
    const turn = (angle * Math.PI) / 180, cos = Math.cos(turn), sin = Math.sin(turn), more = reach * size
    return { cos, sin, at: [[-more, -more], [width + more, -more], [width + more, height + more], [-more, height + more]].map(([u, v]) => [x + u * cos - v * sin, y + u * sin + v * cos]) }
  }
  const meet = (a, b) => [[a.cos, a.sin], [-a.sin, a.cos], [b.cos, b.sin], [-b.sin, b.cos]].every(([x, y]) => { const [one, two] = [a, b].map(({ at }) => at.map(([px, py]) => px * x + py * y)); return Math.min(...one) < Math.max(...two) && Math.min(...two) < Math.max(...one) })
  const plainly = (notes) => {
    const all = notes.flatMap((note) => note.lines.flat().map((run) => ({ note, run, box: corners(run, 0), wide: corners(run, 0.3) }))), out = new Set()
    for (const one of all) for (const other of all) if (one.note !== other.note && (meet(one.box, other.wide) || meet(one.wide, other.box))) out.add(one.run)
    return out
  }
  let seed = 11, some = 0
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 300; i += 1) {
    const wide = 100 + random() * 1200, notes = Array.from({ length: 2 + Math.floor(random() * 9) }, (_, n) => words(n, random() * wide, random() * wide, 1 + Math.floor(random() * 14), random() < 0.5 ? 0 : random() * 360, random() < 0.7 ? 14 : 3 + random() * 90))
    const plain = plainly(notes), found = crowdedIn(notes)
    assert.ok(plain.size === found.size && [...plain].every((run) => found.has(run)), `slate ${i}: ${found.size} for ${plain.size}`)
    some += plain.size
  }
  assert.ok(some > 1000, `${some}`)
  // (one with every other: half a minute on one place)
  const heap = Array.from({ length: 1000 }, (_, i) => words(i, i % 7, i % 5, 12, i % 3 ? 0 : i)), long = [words('a', 0, 0, 9000), words('b', 3, 4, 9000)], far = [words('a', 1e20, 0, 3), words('b', 1e20, 0, 3)]
  for (const notes of [heap, long, far]) for (const work of [crowdedSteps, turnSteps]) {
    const start = ownWork(), steps = work(notes)
    let longest = 0, last = start, one
    do { one = steps.next(); const now = ownWork(); longest = Math.max(longest, now - last); last = now } while (!one.done)
    assert.ok(last - start < 2000 && longest < 50, `${work.name}: ${Math.round(last - start)} ms, ${Math.round(longest)} at a stretch`)
    if (work === crowdedSteps && notes !== far) assert.equal(one.value.size, notes.reduce((sum, { lines }) => sum + lines.flat().length, 0))
  }
  // (and so are the dots of a long note's words: a step looks at a few of them)
  const runs = long[0].lines.flat().map((run, i) => ({ ...run, x: (i % 60) * 50, y: Math.floor(i / 60) * 20 })), wide = 3000, tall = 3000
  const [ink, paper] = [0, 255].map((value) => ({ data: new Uint8Array(wide * tall * 3).fill(value), width: wide, height: tall })), view = { x: 0, y: 0, scale: 1 }
  for (const [work, kind] of [[barSteps([{ note: { id: 'n', lines: [runs] } }], ink, paper, view), 'seen'], [inkSteps(runs, { full: ink, without: paper, alone: ink }, view, { wide, tall }), 'pieces']]) {
    let steps = 0, one
    do { one = work.next(); steps += 1 } while (!one.done)
    assert.ok(steps > 10 && one.value.size === runs.length, `${kind}: ${steps} steps, ${one.value.size}`)
    assert.ok([...one.value.values()].every((said) => said === 'seen' || said.pieces?.length === 1), kind)
  }
})

test('a word is in the file by as much of its own ink as is seen: all of it, the letters on one side of what covers it, or nothing', () => {
  const run = { text: 'covered', x: 10, y: 10, width: 70, height: 12.5, size: 10, base: 10, angle: 0 }, wide = 90, tall = 30, view = { x: 0, y: 0, scale: 1 }
  const dots = (from, to, [top, foot] = [14, 20], [paper, ink] = [0, 255]) => { const data = new Uint8Array(wide * tall * 3).fill(paper); for (let y = top; y < foot; y += 1) data.fill(ink, (y * wide + from) * 3, (y * wide + to) * 3); return { data, width: wide, height: tall } }
  const look = (from, to) => { const { pieces, doubt } = inkIn([run], { full: dots(from, to), without: dots(0, 0), alone: dots(10, 80, [14, 20], [255, 0]) }, view, { wide, tall }).get(run); return [pieces, doubt].map((some) => some.map(({ text }) => text).join(' ')) }
  assert.deepEqual([look(10, 80), look(10, 50), look(50, 80), look(0, 0), look(0, 9), look(10, 44)], [['covered', ''], ['cove', ''], ['red', ''], ['', ''], ['', ''], ['cov', 'e']])
  // (its bar first: all of it seen, and no other words near, is enough; nothing of it is nothing; the rest is looked at by its ink)
  const said = (from, to, rows, crowded) => { const { turns: [turn] } = wordTurns([{ id: 'n', lines: [[run]] }]); return barsIn(turn, dots(from, to, rows), dots(0, 0), view, crowded).get(run) }
  assert.deepEqual([said(10, 80, [10, 23]), said(10, 80, [10, 23], new Set([run])), said(10, 80, [10, 20]), said(10, 70, [10, 23]), said(0, 0)], ['seen', 'ask', 'ask', 'ask', 'hidden'])
  // (a bar is as large as the word's line, in the color of its letters)
  assert.deepEqual(barsOf([run, { ...run, text: ' ' }, { ...run, fill: '#fff', x: 0, y: 0, angle: 90 }]).map(({ angle, fill, d }) => [angle, fill, d]), [[0, null, 'M10 10h70v12.5h-70z'], [90, '#fff', 'M0 0h70v12.5h-70z']])
})
test('a letter is judged by its own ink: what other letters, a snug card or its own color hides is not in the file', async () => {
  const page = async (name, nodes) => { const { read: [one], warnings } = await made(name, { options: { name: 'I' }, nodes }); return [said(one).trim(), warnings.some((some) => /part of the picture/.test(some)), one.links.map(({ url }) => url)] }
  const cardOver = ({ x, y, base, size, width }, from, to, top = 0.95, foot = -0.3) => plainNote('card', '', { xPos: x + from * width, width: (to - from) * width, yPos: y + base - top * size, height: (top - foot) * size, backgroundColor: '#ffd54f' })
  // the stem of a large letter, in the color of its own, over small print and over an address
  const stem = plainNote('stem', 'I', { fontFamily: 'Bebas Neue', fontSize: 600, width: 400, height: 700, backgroundColor: 'transparent', foregroundColor: '#1565c0' }), under = (text, fontSize) => plainNote('under', text, { fontSize, width: 400, height: 700, backgroundColor: 'transparent' })
  for (const [text, fontSize] of [['4821', 14], ['Lima', 14], ['ab@hid.com', 8]]) {
    assert.deepEqual(await page('stem', [under(text, fontSize), stem]), ['I', false, []], `${text} under a letter`)
    assert.ok((await page('stem-under', [stem, under(text, fontSize)]))[0].includes(text), `${text} on a letter`)
  }
  // a sign like these is a letter in the word's own color, not an emoji
  const plain = (id, text, more) => plainNote(id, text, { textXAlign: 'left', textAlign: 'left', ...more })
  for (const text of ['Lima\u2122', '42\u00a9', 'pass\u00aeword', 'Yes\u2714']) for (const foregroundColor of ['#ffeeaa', 'transparent']) assert.deepEqual(await page('own', [plain('a', text, { backgroundColor: '#ffeeaa', foregroundColor }), plain('b', 'Seen', { yPos: 200 })]), ['Seen', false, []], `${text} in ${foregroundColor}`)
  assert.deepEqual(await page('pink', [plain('a', 'Slatebox\u2122', { backgroundColor: '#e11d8f', foregroundColor: '#ffffff' })]), ['Slatebox\u2122', false, []])
  // letters set apart: a card over the ink of the last one, and nothing beside it
  for (const [text, letterSpacing] of [['CODE1', 0.14], ['CODE1', 0.3], ['ILIKI', 0.3], ['1984', 1]]) {
    const note = plain('a', text, { fontSize: 40, width: 500, letterSpacing }), [{ lines: [[run]] }] = await wordsOf([note]), last = run.letters().at(-1), ink = last.to - (letterSpacing * run.size) / run.width
    assert.deepEqual(await page('apart', [note, cardOver(run, last.from, ink)]), [text.slice(0, -1), false, []], `${text}, ${letterSpacing} apart`)
  }
  const again = (note, text) => plain('a', text, { ...note.options, text })
  // letters the font joins into one sign, which leaves out the gap between them: those after it stand where they are drawn
  const vibes = plain('a', 'oria7', { fontFamily: 'Great Vibes', fontSize: 20, width: 190, letterSpacing: 0.5 }), [{ lines: [[drawn]] }] = await wordsOf([vibes]), at = drawn.letters().map(({ text, from, to }) => [text, Math.round(drawn.x + from * drawn.width), Math.round(drawn.x + to * drawn.width)])
  assert.deepEqual(at.map(([text]) => text), ['or', 'i', 'a', '7'])
  for (const [i, [text]] of at.entries()) {
    const word = 'oria7', upTo = word.indexOf(text), ink = await between([again(vibes, word.slice(0, upTo) || ' ')], [again(vibes, word.slice(0, upTo + text.length))])
    assert.ok(ink[0] > at[i][1] - 3 && ink[1] < at[i][2] + 1, `${text} is drawn at ${ink}, said at ${at[i]}`)
  }
  // an accent written by itself has its own gap in the drawing: the word after it is where it is seen
  const accent = plain('a', 'cafe\u0301 menu', { fontSize: 30, width: 700, letterSpacing: 0.5 }), menu = (await wordsOf([accent]))[0].lines[0].at(-1), seen = await between([again(accent, 'cafe\u0301')], [accent])
  assert.ok(Math.abs(menu.x - seen[0]) < 4, `${menu.x} ${seen}`)
  // a sign that stands high: only it is covered
  const power = plain('a', 'm\u00b2 of 25\u00b0', { fontSize: 60, width: 500 }), [{ lines: [[square]] }] = await wordsOf([power]), two = square.letters().at(-1)
  assert.deepEqual(await page('high', [power, cardOver(square, two.from, two.to, 0.95, 0.25)]), ['m\nof 25\u00b0', false, []])
  // a line that is one piece, of which its last letter is covered: 2 in 100 of it
  const line = plain('a', '\u1019\u1004\u103a\u1039\u1002\u101c\u102c\u1015\u102b\u1000\u103c\u102d\u102f\u1006\u102d\u102f\u1015\u102b\u1010\u101a\u103a\u101e\u1030\u1004\u101a\u103a\u1001\u103b\u1004\u103a\u1038\u1019\u103b\u102c\u1038\u101c\u102c\u1015\u102b\u1015\u103c\u102e', { width: 1400, fontSize: 24 }), [{ lines: [[whole]] }] = await wordsOf([line])
  assert.deepEqual((await page('joined', [line]))[1], false, 'all of it seen')
  assert.deepEqual(await page('joined-last', [line, cardOver(whole, 0.98, 1.02, 1.2, -0.6)]), ['', true, []])
  // signs that are not drawn stay out of the words
  assert.equal((await page('soft', [plain('a', 'co\u00adoperative zero\u200bwidth', { width: 400 })]))[0], 'cooperative zerowidth')
})
test('pages are counted, not the runs of them', () => {
  assert.equal(pagesSaid([1, 3, 4, 6, 7, 8]), '1, 3, 4, 6 to 8')
  assert.equal(pagesSaid([1, 3, 5, 7, 9, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]), '1, 3, 5, 7, 9 and 10 more')
  assert.equal(pictureLine({}, 3), '')
  assert.equal(pictureLine({ without: [1], partly: [2, 3] }, 3), 'The words on page 1 are part of the picture: they cannot be selected, searched or read aloud. Some words or letters on pages 2, 3 could be partly covered, so they are only part of the picture: they cannot be selected, searched or read aloud.')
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
  const two = [0, 1].map((i) => ({ size: [300, 200], frame: { x: 1050, y: 580 + i * 360, width: 960, height: 600 }, place: { x: 0, y: 0, width: 300, height: 200 }, pixelScale: 1 }))
  const late = await exportSlateFile(picture, { format: 'pdf', sheets: two, now: () => clock, render: async (svg, options) => { if (options.raw) { drawn += 1; assert.ok(options.timeoutMs <= 10_000); clock += 6000 } return renderSvgToPng(svg, { ...options, timeoutMs: 20_000, waitMs: 20_000 }) } })
  assert.equal(late.pages, 2)
  assert.deepEqual([(await readPdf(late.bytes)).every((page) => page.text), late.warnings], [true, []], 'one drawing was enough for both')
  assert.ok(drawn <= 2 && clock <= 12_000, `${drawn} more drawings, ${clock} ms`)
  // no time left at all: the pages come, and the answer says what they lack
  let spent = 0
  const none = await exportSlateFile(picture, { format: 'pdf', sheets: two, now: () => spent, render: async (svg, options) => { const out = await renderSvgToPng(svg, { ...options, timeoutMs: 20_000, waitMs: 20_000 }); if (!options.raw) spent += 29_800; return out } })
  assert.deepEqual([(await readPdf(none.bytes)).map((page) => page.text), none.warnings], [['', ''], [ALONE, 'This PDF took 60 seconds to make: the slate is large, or the server was busy.']])
  const wide = { options: { name: 'W' }, nodes: [like('one', { text: 'Left', xPos: 0, yPos: 0 }), like('two', { text: 'Right', xPos: 9000, yPos: 4000 })] }
  const { read, warnings } = await made('tiles', wide, { layout: 'tiled' })
  assert.ok(warnings.includes(ALONE))
  assert.ok(read.length > MOST_TILES_WITH_WORDS)
  assert.ok(read.every((page) => page.text === ''))
})
test('a slate cut into sheets: a letter a cut goes through stands once, on the sheet that holds more of it, and no page is named', async () => {
  const like_ = (id, text, xPos, yPos, more) => like(id, { text, xPos, yPos, width: 460, height: 60, fontSize: 18, textAlign: 'left', textXAlign: 'left', rotate: undefined, rotationAngle: 0, link: undefined, ...more })
  const kinds = [['Shown words in long rows', 0], ['Straße Ægir gypsy quizzes', 15], ['春天花園計劃由我們全部同學', 0], ['新しい庭のけいかくは来週', 0], ['แผนงานสวนใหม่เริ่มสัปดาห์', 0], ['Donaudampfschifffahrts', 90], ['ಸರಿಯಾದ ಉತ್ತರ ಯಾವುದು', 0], ['שלום לכולם ביום שני', 0]]
  // (rows and columns that move on by a few units, so that the cuts go through letters at every place in them)
  const rows = kinds.flatMap(([text, rotationAngle], i) => [0, 1, 2, 3].map((n) => like_(`n${i}-${n}`, text, 330 + n * 683 + i * 13, 60 + i * 231 + n * 7, rotationAngle ? { rotate: { rotationAngle }, rotationAngle } : {})))
  const file = await made('sheets', { options: { name: 'S' }, nodes: rows }, { layout: 'tiled', paper: 'letter' }), letters = (words) => [...words.replace(/\s+/g, '')].sort().join('')
  assert.ok(file.pages > 6 && file.pages <= MOST_TILES_WITH_WORDS, `${file.pages} pages`)
  assert.deepEqual(file.warnings, [], 'nothing to tell: every word is in the file')
  assert.equal(letters(file.read.map((page) => page.runs.map(({ text }) => text).join('')).join('')), letters(rows.map(({ options }) => options.text).join('')), 'every letter once')
  // where it stands: over a cut goes half a letter at the most (36 points of margin on every side); a word that is one piece, half the word
  let over = 0
  for (const { size: [wide], runs } of file.read) for (const { text, at, tall, wide: long } of runs) {
    if (Math.abs(at[1]) > 1e-6) continue
    const most = /[\u0c80-\u0cff]/.test(text) ? long / 2 : 0.6 * tall, out = Math.max(36 - at[4], at[4] + long - (wide - 36))
    assert.ok(out <= most + 0.5, `"${text}" goes ${out} points over the cut`)
    if (out > 0.5) over += 1
  }
  assert.ok(over > 3, `${over} letters lie over a cut`)
})
test('cut into sheets, a covered letter is in none of them, only the sheet with half a letter is named, and an address opens from both sides of a cut', async () => {
  const one = (id, text, xPos, yPos, more) => like(id, { text, xPos, yPos, width: 420, height: 60, fontSize: 18, textAlign: 'left', textXAlign: 'left', rotate: undefined, rotationAngle: 0, link: undefined, ...more })
  // (sheets of 960 x 720 units, the first from 40 units before the slate's first note)
  const nodes = [one('low', 'Low', 40, 900), one('plan', 'Plan https://plan.example/budget end', 780, 40), one('answer', 'Shown Hiddenword', 1300, 200)], answer = (await wordsOf(nodes)).find(({ id }) => id === 'answer')
  const run = answer.lines.flat().at(-1), card = (x, width) => one('card', '', x, run.y, { width, height: run.height, backgroundColor: '#ffd54f', backgroundOpacity: 1 })
  const all = await made('sheets-covered', { options: { name: 'S' }, nodes: [...nodes, card(run.x - 1, run.width + 2)] }, { layout: 'tiled', paper: 'letter' })
  assert.deepEqual([all.pages, all.warnings], [4, []])
  assert.deepEqual(all.read.map((page) => said(page).split('\n').at(-1)), [all.read[0].runs.map(({ text }) => text).join(''), 'Shown', 'Low', ''])
  assert.deepEqual(all.read.map((page) => page.links.map(({ url }) => url)), [['https://plan.example/budget'], ['https://plan.example/budget'], [], []])
  // (the card's edge through the middle of the H)
  const half = await made('sheets-half', { options: { name: 'S' }, nodes: [...nodes, card(run.x + run.letters()[0].to * run.width * 0.45, run.width)] }, { layout: 'tiled', paper: 'letter' })
  assert.deepEqual(half.warnings, ['Some words or letters on page 2 could be partly covered, so they are only part of the picture: they cannot be selected, searched or read aloud.'])
  assert.ok(!half.read.some((page) => said(page).includes('H')))
})
test('words measured with the server\'s own fonts: others have their turn after each of them', async () => {
  const widths = textWidths(), type = styleOf({ family: 'Roboto', weight: 400, italic: false, around: () => '' }, 'สวน')
  for (let i = 0; i < 500; i += 1) widths.ask(type, `สวน${i}`)
  let turns = 0, before = 0
  await measure(widths, async () => { before ||= turns; throw new Error('not drawn here') }, async () => { turns += 1 })
  assert.equal(before, 500)
})
test('a PDF that took more than 20 seconds says so, with its words or without; one that took less says nothing', async () => {
  const { renderSvgToPng } = await import('../web/app/server/common/render-svg.mjs'), picture = await slatePicture(slateOf(PAGES.resume.slate))
  const after = async (seconds) => {
    let clock = 0, first = true
    const render = async (...asked) => { const out = await renderSvgToPng(...asked); if (first) { first = false; clock = seconds * 1000 } return out }
    return (await exportSlateFile(picture, { format: 'pdf', render, now: () => clock, deadline: 60_000 })).warnings.filter((one) => /took/.test(one))
  }
  assert.deepEqual(await after(19), [])
  assert.deepEqual(await after(24), ['This PDF took 24 seconds to make: the slate is large, or the server was busy.'])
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
test('a presentation\'s PDF has the words each step shows: none of a note the step hides, none of its caption, and turned with its camera', async () => {
  const box = (id, text, xPos, yPos, more) => ({ options: { id, text, xPos, yPos, width: 260, height: 90, vectorPath: 'rectangle', fontSize: 22, fontFamily: 'Inter', backgroundColor: '#ffffff', foregroundColor: '#111111', ...more }, relationships: { associations: id === 'plan' ? [{ id: 'l1', parentId: 'plan', childId: 'answer', label: 'leads to', lineLabel: 'leads to', labelText: 'leads to' }] : [] } })
  const slate = slateOf({ options: { name: 'Talk' }, nodes: [box('plan', 'Spring plan', 0, 0, { link: { show: true, type: 'url', data: 'https://plan.example' } }), box('answer', 'Forty two', 700, 0), box('far', 'Another room', 4000, 3000)] })
  const picture = await slatePicture(slate), step = (more) => ({ box: { x: -60, y: -60, width: 1080, height: 210 }, fill: 0.9, hide: [], kicker: 'Kicker here', caption: 'Said aloud', ...more })
  const steps = [step({ hide: ['answer'] }), step(), step({ camera: { fill: 0.9, roll: 12 } }), step({ box: { x: 3950, y: 2950, width: 400, height: 200 } })]
  const file = await exportDeckFile(picture, steps, { format: 'pdf', name: 'Talk', linkOf: (id) => (id === 'plan' ? 'https://plan.example' : null) }), read = await readPdf(file.bytes)
  if (SHOTS) writeFileSync(join(SHOTS, 'talk.pdf'), file.bytes)
  assert.deepEqual(read.map((page) => ['Spring plan', 'Forty two', 'leads to', 'Another room', 'Kicker', 'aloud'].filter((words) => said(page).includes(words))), [['Spring plan'], ['Spring plan', 'Forty two', 'leads to'], ['Spring plan', 'Forty two', 'leads to'], ['Another room']])
  // the same place, turned about the middle of the page (a PDF counts its angles the other way round)
  const [level, turned] = [read[1], read[2]].map((page) => page.runs.find((run) => run.text === 'Spring').at), angle = (Math.atan2(turned[1], turned[0]) * 180) / Math.PI
  assert.ok(Math.abs(angle + 12) < 0.1 && Math.abs(level[1]) < 1e-6, `${angle}`)
  const [w, h] = read[1].size, lean = (-12 * Math.PI) / 180, x = level[4] - w / 2, y = level[5] - h / 2, k = Math.hypot(turned[4] - w / 2, turned[5] - h / 2) / Math.hypot(x, y)
  assert.ok(Math.hypot(w / 2 + (x * Math.cos(lean) - y * Math.sin(lean)) * k - turned[4], h / 2 + (x * Math.sin(lean) + y * Math.cos(lean)) * k - turned[5]) < 1, 'where the picture has it')
})
test('a step that shows a wide slate, level and rolled: the small words that are seen are in the file, the covered ones are not', async () => {
  const picture = await slatePicture(slateOf({ options: { name: 'Wide' }, nodes: await covered('the second line') }))
  const steps = [0, 12, -75].map((roll) => ({ box: { x: -3500, y: -2200, width: 8000, height: 5000 }, fill: 0.9, hide: [], camera: { fill: 0.9, roll } }))
  const file = await exportDeckFile(picture, steps, { format: 'pdf', name: 'Wide' })
  for (const [i, page] of (await readPdf(file.bytes)).entries()) assert.deepEqual(told([page]), [2 * COUNT, []], `step ${i + 1}`)
  assert.ok(!file.warnings.some((one) => /part of the picture/.test(one)), file.warnings.join())
})
test('a step that shows a line partly under a card, level and rolled: the letters that are seen are in the file, in one piece', async () => {
  const { nodes, seen } = await coveredParts(LINES.Chinese), want = seen.flat().sort()
  const steps = [0, 12, -75].map((roll) => ({ box: { x: -200, y: -700, width: 2000, height: 1500 }, fill: 0.9, hide: [], camera: { fill: 0.9, roll } }))
  const file = await exportDeckFile(await slatePicture(slateOf({ options: { name: 'Parts' }, nodes })), steps, { format: 'pdf', name: 'Parts' })
  for (const [i, { runs }] of (await readPdf(file.bytes)).entries()) assert.deepEqual(runs.map(({ text }) => text).filter((text) => text.trim()).sort(), want, `step ${i + 1}`)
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
test('a booklet of thirty full pages, more words in all than one page may have, has them on every page', async () => {
  const { options: page } = PAGES.resume.slate.nodes.find(({ options }) => options.page), word = (n) => ((n * 7919) % 1e6).toString(36).padStart(4, 'a')
  const nodes = Array.from({ length: 30 }, (_, k) => [{ options: { ...page, id: `p${k}`, xPos: k * 1000 } }, ...Array.from({ length: 8 }, (_, b) => like(`t${k}-${b}`, { pageId: `p${k}`, groupId: undefined, xPos: k * 1000 + 60, yPos: page.yPos + 40 + b * 120, width: 690, height: 110, fontSize: 12, rotate: undefined, rotationAngle: 0, text: Array.from({ length: 50 }, (_, w) => word(k * 400 + b * 50 + w)).join(' ') }))]).flat()
  const { read, warnings } = await made('booklet', { options: { name: 'B' }, nodes })
  assert.ok(read.reduce((sum, { runs }) => sum + runs.length, 0) > MOST_WORDS)
  for (const [k, one] of read.entries()) assert.ok(said(one).includes(word(k * 400)) && said(one).includes(word(k * 400 + 399)), `page ${k + 1}`)
  assert.ok(!warnings.some((line) => line.includes('part of the picture')), warnings.join())
})
test('the line about pages without words names them: from which to which, never one by one, and nothing when there are none', () => {
  const from = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i), end = ' part of the picture: they cannot be selected, searched or read aloud.'
  assert.equal(pictureLine({ without: from(26, 48) }, 48), `The words on pages 26 to 48 are${end}`)
  assert.equal(pictureLine({ without: [2, 3, 7, ...from(9, 12)] }, 48), `The words on pages 2, 3, 7, 9 to 12 are${end}`)
  assert.equal(pictureLine({ without: [1, 3, 5, 7, 9, 11, 13] }, 48), `The words on pages 1, 3, 5, 7, 9 and 2 more are${end}`)
  assert.equal(pictureLine({ without: from(1, 48) }, 48), `The words in this PDF are${end}`)
  assert.equal(pictureLine({ without: [] }, 48), '')
  assert.equal(pictureLine({ without: [2], partly: [3, 4] }, 48), `The words on page 2 are${end} Some words or letters on pages 3, 4 could be partly covered, so they are only${end}`)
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
test('a poster is larger than one picture may be: it comes a little less sharp, alone or beside another', async () => {
  const paper = PAGES.resume.slate.nodes.find(({ options }) => options.page).options
  for (const [w, h] of [[18, 24], [24, 36]]) for (const count of [1, 2]) {
    const nodes = Array.from({ length: count }, (_, i) => [{ options: { ...structuredClone(paper), id: `p${i}`, page: { unit: 'in', w, h }, xPos: i * 4000, yPos: 0, width: w * 96, height: h * 96 } }, like(`t${i}`, { text: `Poster ${i}`, fontSize: 40, xPos: i * 4000 + 200, yPos: 200, width: 900, height: 120, pageId: `p${i}`, rotate: undefined, link: undefined })]).flat()
    const { read, pages, width, height } = await made(`poster-${w}x${h}-${count}`, { options: { name: 'P' }, nodes })
    assert.deepEqual([pages, width, height], [count, w * 72, h * 72])
    read.forEach((page, i) => assert.equal(said(page), `Poster ${i}`))
  }
})
test('a page that says no size, or none that is one, is as large as it stands on the slate, and its PDF is made', async () => {
  const paper = PAGES.resume.slate.nodes.find(({ options }) => options.page).options
  const sizes = [{}, { width: 600, height: 400 }, { unit: 'px', w: 0, h: 400 }, { unit: 'cm', w: 6, h: 4 }, { unit: 'px', w: '600', h: NaN }]
  for (const [i, page] of sizes.entries()) {
    const nodes = [{ options: { ...structuredClone(paper), id: 'pg', page, xPos: 0, yPos: 0, width: 600, height: 400 } }, like('t', { text: 'Bring a coat', fontSize: 20, xPos: 40, yPos: 40, width: 300, height: 60, pageId: 'pg' })]
    const { read, pages, width, height, warnings } = await made(`no-size-${i}`, { options: { name: 'P' }, nodes })
    assert.deepEqual([pages, width, height, said(read[0])], [1, 450, 300, 'Bring a coat'], JSON.stringify(page))
    assert.equal(warnings[0], 'This PDF is the design\'s page at its true size: 600 x 400 px.')
  }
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
test('exports.slate: an SVG of a very large slate is asked for with all its notes', async () => {
  const slate = slateOf({ options: { name: 'Large' }, nodes: Array.from({ length: 1600 }, (_, i) => loose(`n${i}`, `Idea ${i}`, (i % 40) * 260, Math.floor(i / 40) * 160)) }), sent = []
  const files = { room: async () => {}, put: async ({ bytes }) => { sent.push(bytes); return { ticket: 't', expiresAt: 1 } } }
  const registry = createRegistry({ scopes: ['slates:read'], actions: [{ ...exportSlate, load: async () => slate }], deps: { exportFiles: files, appOrigin: () => 'https://slates.test' } })
  const { body } = await registry.run({ kind: 'person', userId: 'u1', scopes: ['slates:read'] }, 'exports.slate', { shareId: 'W1', format: 'svg' })
  assert.equal(new Set(Buffer.from(sent[0]).toString().match(/data-note="n\d+"/g)).size, 1600)
  assert.deepEqual(body.warnings, [])
})
