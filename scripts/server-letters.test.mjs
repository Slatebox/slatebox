// Letters past Slatebox's own fonts in the pictures and PDFs the server makes: Chinese, Arabic, emoji and the rest
// (server/common/letters.mjs, server-letters.mjs, set-text.mjs, render-svg.mjs), and the fonts both server images
// carry for them (web/app/scripts/letters). Whether a built image draws every script is checked in the image itself
// (check.mjs, run by both Dockerfiles): the fonts are not in the repository.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { breaksOf, familiesOf, hanLanguage, inColor, isFromRight, languageOf, lettersOf, mayRunWide, widthOfLetters } from '../web/app/server/common/letters.mjs'
import { renderInChild, renderSvgToPng } from '../web/app/server/common/render-svg.mjs'
import { fontEnv, holderOf, rangesOf, rangeSteps, serverLetters } from '../web/app/server/common/server-letters.mjs'
import { exportDeckFile, exportSlateFile, shownLetters } from '../web/app/server/common/slate-export.mjs'
import { signedOffPicture, slateSvg as signedOffSvg, wrapText } from '../web/app/server/attestations/render.mjs'
import { labelLacks, lettersNote, noteSvg, slateSvg } from '../web/app/server/common/slate-export-svg.mjs'
import { wrapWords } from '../web/app/server/common/note-words.mjs'
import { noteFont } from '../web/app/server/common/note-fonts.mjs'
import { linesToSet, MOST_WORK, textWork, visualPieces } from '../web/app/server/common/set-text.mjs'
import { courseOgSvg, loadFaces, measure, textPath, wrapTitle } from '../web/app/server/learn/course-og.mjs'
import { fitLines } from '../web/app/server/learn/certificate-type.mjs'
import { EMOJI, isBox, SAMPLES, undrawn } from '../web/app/scripts/letters/check.mjs'

const root = new URL('../', import.meta.url)
const read = (path) => readFileSync(new URL(path, root), 'utf8')
const sharp = createRequire(new URL('web/app/package.json', root))('sharp')

test('which letters are drawn in color, as a browser decides', () => {
  for (const letter of ['🚀', '✅', '❤️', '⚠️', '👩‍💻', '👍🏽', '1️⃣', '🇯🇵']) assert.ok(inColor(letter), letter)
  for (const letter of ['✓', '★', '❤', '⚠', '1', 'a', '計', '⌚\ufe0e', '→']) assert.ok(!inColor(letter), letter)
})

test('the language of Chinese characters, from what is written', () => {
  assert.deepEqual(['日本の', '한국 漢字', '團隊會議', '团队会议', '中文', 'Plan'].map(hanLanguage), ['ja', 'ko', 'zh-Hant', 'zh-Hans', null, null])
  assert.equal(languageOf('東京', 'ja'), 'ja')
  assert.equal(languageOf('中文'), 'zh-Hans')
  assert.equal(languageOf('Tokyo', 'ja'), null)
  // whatever is written around it is only ever read as a language: never handed back as it is
  assert.equal(languageOf('王', '王 "><b>'), 'zh-Hans')
  assert.equal(languageOf('東京', '東京 はなこ'), 'ja')
  assert.equal(languageOf('中', () => 'xx" y="1'), 'zh-Hans')
  assert.equal(familiesOf(`Lora, "Noto Serif", serif`), "'Lora', 'Noto Serif', serif, sans-serif")
})

test('lines of a language written without spaces break between letters, a closing sign kept', () => {
  assert.deepEqual(breaksOf('roadmap'), ['roadmap'])
  assert.deepEqual(breaksOf('（草稿）完成。'), ['（草', '稿）', '完', '成。'])
  assert.deepEqual(breaksOf('计划2026年'), ['计', '划', '2026', '年'])
  // a badge's name (certificate-look.mjs): evenly, no part left out
  const badge = (name) => fitLines('title', name, { width: 200, sizes: [24], most: 3 }).lines
  assert.deepEqual(badge('下一季度的产品路线图与发布计划'), ['下一季度的产品路', '线图与发布计划'])
  assert.deepEqual(badge('Reading a company\'s numbers'), ['Reading a', 'company\'s numbers'])
})

test('the letters a server holds, from fontconfig\'s own list', async () => {
  const list = 'Noto Sans\t20-7e a0-17f\nNoto Sans Thai\te01-e3a e3f-e5b\nLastResort\t0-10ffff\n.LastResort\t0-10ffff\nNoto Color Emoji\t23 1f680 200d fe0f\nodd line\n\n'
  assert.deepEqual(rangesOf(list), [[0x20, 0x7e], [0xa0, 0x17f], [0x200d, 0x200d], [0xe01, 0xe3a], [0xe3f, 0xe5b], [0xfe0f, 0xfe0f], [0x1f680, 0x1f680]].sort((a, b) => a[0] - b[0]))
  // (a machine with hundreds of fonts: other requests have their turn between two of them)
  assert.ok([...rangeSteps(list)].length >= list.trim().split('\n').filter((line) => !/last ?resort/i.test(line)).length)
  const holds = holderOf(rangesOf(list))
  assert.deepEqual(['a', 'ก', '🚀', '🚀\ufe0f', '計', 'น้ำ', '👩‍🚀'].map(holds), [true, true, true, true, false, true, false])
  assert.equal(holderOf([])('a'), false)
  // the renderer and the question look in the same places, and nothing else of the app's settings goes along
  assert.deepEqual(fontEnv({ FONTCONFIG_FILE: '/f.conf', MONGO_URL: 'mongodb://x', FONTCONFIG_PATH: '' }), { FONTCONFIG_FILE: '/f.conf' })
  // no fontconfig: none are held, and it is asked again next time
  assert.equal((await serverLetters({ command: 'no-such-fc-list' }))('a'), false)
})

test('a line\'s pieces stand in the order a browser shows them', () => {
  const said = (line) => visualPieces(line).map((piece) => piece.emoji ?? piece.text?.replaceAll('\u200f', '') ?? ' '.repeat(piece.space))
  assert.deepEqual(said('Launch 🚀 party'), ['Launch', ' ', '🚀', ' ', 'party'])
  // right to left: the words before the emoji stand to its right
  assert.deepEqual(said('שלום 🎉 לכולם'), ['לכולם', ' ', '🎉', ' ', 'שלום'])
  assert.deepEqual(said('שלום Acme 🎉'), ['שלום', ' ', 'Acme', ' ', '🎉'])
  assert.deepEqual(said('مرحبا 12:30 🎉 يوم'), ['يوم', ' ', '🎉', ' ', '12:30', ' ', 'مرحبا'])
  // no letter is lost, whatever the mix
  for (const line of ['a 🚀🚀 b', '✅ 計画 שלום (2) 🎉!', '🇯🇵', 'مساءً ✅ 5']) assert.deepEqual([...said(line).join('')].sort(), [...line].sort(), line)
})

test('a line written from the right begins there: other words, numbers and its end stand where such a reader finds them', () => {
  const seen = (line) => visualPieces(line, { fromRight: true }).map((piece) => piece.emoji ?? (piece.space ? ' '.repeat(piece.space) : piece.text.replaceAll('\u200f', ''))).join('|')
  assert.equal(seen('דנה כהן'), 'דנה כהן')
  assert.equal(seen('דנה Cohen 2026'), 'Cohen 2026| |דנה')
  assert.equal(seen('דנה עד 12/03.'), '.|12/03| |דנה עד')
  assert.equal(seen('דנה 🎓 כהן…'), '…כהן| |🎓| |דנה'.replace('…כהן', 'כהן…'))
  const line = linesToSet('<svg><text x="9" y="5" font-size="10" text-anchor="end" direction="rtl" data-room="90">דנה Ana</text></svg>').parts[1]
  assert.deepEqual([line.anchor, line.style.direction, line.pieces.map((piece) => piece.text ?? piece.space)], ['start', undefined, ['Ana', 1, 'דנה']])
  assert.deepEqual(['דנה Ana', '12 דנה', 'Ana דנה', '…', ''].map(isFromRight), [true, true, false, false, false])
})

test('brackets, quotes and a % keep to their words on a line of both ways, as a browser and the system set them', () => {
  const laid = (line, fromRight) => visualPieces(line, { fromRight }).map((piece) => piece.space ? ' '.repeat(piece.space) : /[\u0590-\u05ff\u200f]/.test(piece.text) ? `<${piece.text.replaceAll('\u200f', '')}>` : piece.text).join('')
  // (between < and >: a run its own font sets from the right, its brackets turned round)
  const right = { 'דנה (GDPR) 2026': '2026 <)>GDPR<דנה (>', 'דנה (AI Act) 2026': '2026 <)>AI Act<דנה (>', 'דנה GDPR (EU) 2016/679': 'GDPR (EU) 2016/679 <דנה>', 'דנה A (B)': 'A (B) <דנה>', 'דנה "GDPR" 2026': '2026 <">GDPR<דנה ">', '(C) (Ana 7) [2026]': '<]>2026<) [>Ana 7<) (>C<(>', 'דנה 100%': '100% <דנה>' }
  for (const [line, seen] of Object.entries(right)) assert.equal(laid(line, true), seen, line)
  const left = { 'Ana (דנה) 2026': 'Ana (<דנה>) 2026', 'Ana דנה (כהן) 2026': 'Ana 2026 <דנה (כהן)>', 'Ana (100% דנה) [7]': 'Ana (100% <דנה>) [7]' }
  for (const [line, seen] of Object.entries(left)) assert.equal(laid(line, false), seen, line)
  // many brackets take no longer than as many letters
  const began = performance.now()
  for (const many of ['('.repeat(40_000) + 'א' + ')'.repeat(40_000), '(א)'.repeat(25_000)]) visualPieces(many, { fromRight: true })
  assert.ok(performance.now() - began < 4000, `${performance.now() - began} ms`)
})

test('only text whose every setting is known is taken apart; the rest stays as it was', () => {
  const svg = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40">${inner}</svg>`
  assert.equal(linesToSet(svg('<text x="1" y="2" font-size="9">Plain ✓</text>')), null)
  const { parts } = linesToSet(svg('<rect/><text x="1" y="2" font-size="9" text-anchor="end" fill="#123456">Go 🚀 &amp; on</text><path/>'))
  assert.equal(parts.length, 3)
  assert.match(parts[0], /<rect\/>$/)
  assert.match(parts[2], /^<path\/>/)
  assert.deepEqual([parts[1].x, parts[1].anchor, parts[1].size, parts[1].style], [1, 'end', 9, { fill: '#123456' }])
  assert.deepEqual(parts[1].pieces.at(-1), { text: '& on' })
  for (const odd of [
    '<text x="1" y="2" font-size="9" transform="rotate(9)">🚀</text>', '<text x="1" y="2" font-size="9" class="a">🚀</text>',
    '<text x="1 5" y="2" font-size="9">🚀</text>', '<text x="1" y="2">🚀</text>', '<text x="1" y="2" font-size="9">&own; 🚀</text>',
    '<text x="1" y="2" font-size="9"><textPath href="#p">🚀</textPath></text>', '<text x="1" y="2" font-size="9">a <tspan x="1" y="2">🚀</tspan></text>',
  ]) assert.equal(linesToSet(svg(odd)), null, odd)
  // lines that say where they start
  assert.equal(linesToSet(svg('<text x="1" y="2" font-size="9"><tspan x="1" y="2">a 🚀</tspan><tspan x="1" y="20">b</tspan></text>')).parts.length, 4)
  // every one of them, however many: none is left to be drawn as a dark blot
  const many = linesToSet(svg('<text x="1" y="2" font-size="9">🚀 go</text>'.repeat(5000)))
  assert.equal(many.parts.filter((part) => typeof part !== 'string').length, 5000)
  assert.deepEqual([many.emoji, many.different], [5000, 2])
  // a long file made to be slow to read is read quickly
  const start = performance.now()
  for (const slow of [`<text ${'a="'.repeat(60000)}🚀`, `<text x="1">🚀${'<tspan>'.repeat(60000)}`, '<text>🚀'.repeat(60000)]) linesToSet(svg(slow))
  assert.ok(performance.now() - start < 3000)
})

// The ink of a row of points: { left, right }, and how many of its points have color in them.
async function inkOf(svg) {
  const { data, info } = await sharp((await renderSvgToPng(svg)).png).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  let [left, right, colored] = [info.width, -1, 0]
  for (let i = 0; i < data.length; i += 3) {
    const [low, high] = [Math.min(data[i], data[i + 1], data[i + 2]), Math.max(data[i], data[i + 1], data[i + 2])]
    if (low < 200) [left, right] = [Math.min(left, (i / 3) % info.width), Math.max(right, (i / 3) % info.width)]
    if (high - low > 60) colored += 1
  }
  return { left, right, colored, width: info.width, height: info.height }
}
const page = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="60"><rect width="400" height="60" fill="#fff"/>${inner}</svg>`

test('a line keeps to the room it has, on the side it is aligned to', async () => {
  const line = (o) => page(`<text x="${o.x}" y="40" font-size="30" text-anchor="${o.anchor}" font-family="sans-serif"${o.room ? ` data-room="${o.room}"` : ''}>Wide words here</text>`)
  const free = await inkOf(line({ x: 200, anchor: 'middle' }))
  assert.ok(free.right - free.left > 150)
  for (const [x, anchor] of [[200, 'middle'], [390, 'end'], [10, 'start']]) {
    const ink = await inkOf(line({ x, anchor, room: 120 }))
    assert.ok(ink.right - ink.left <= 121 && ink.right - ink.left > 105, JSON.stringify(ink))
    const at = { middle: (ink.left + ink.right) / 2, end: ink.right, start: ink.left }[anchor]
    assert.ok(Math.abs(at - x) < 5, `${anchor} ${at}`)
  }
  // a line with room enough is drawn as wide as it is
  const enough = await inkOf(line({ x: 200, anchor: 'middle', room: 380 }))
  assert.ok(Math.abs((enough.right - enough.left) - (free.right - free.left)) <= 3)
})

test('an emoji in a picture is drawn in color, in its place among the words', async (t) => {
  if (!(await serverLetters())('🚀')) return t.skip('this computer\'s fontconfig lists no emoji font')
  const line = (text) => page(`<text x="200" y="40" font-size="30" text-anchor="middle" fill="#000" font-family="sans-serif">${text}</text>`)
  assert.equal((await inkOf(line('Launch party'))).colored, 0)
  const ink = await inkOf(line('Launch 🚀 party'))
  assert.ok(ink.colored > 100, JSON.stringify(ink))
  assert.deepEqual([ink.width, ink.height], [400, 60])
  assert.ok(Math.abs((ink.left + ink.right) / 2 - 200) < 4, 'still in the middle')
})

test('a picture with too many words is refused at once, as a turn is everybody\'s', async () => {
  const size = { width: 6000, height: 4000 }
  const one = { width: 10, height: 10 }
  const work = (words, points = one, ...more) => textWork(`<svg><style>.a{fill:red}</style><path d="M1 1L9 9"/><text x="1">${words}</text></svg>`, points, ...more)
  assert.equal(work('Four', size) / work('Four'), 7.5 / 2.5, 'every letter again for each of the six squares')
  assert.ok(work('計画会議') === 3 * work('Four') && work('회의입니') < work('計画会議') && work('회의입니') > work('Four'), 'a Chinese character has the most strokes')
  assert.equal(work('Four €', size, null, { latin: 0 }), 0)
  assert.equal(work('𠀀'), 3 * work('計'), 'one letter of two halves, a rare one: it is looked for in more fonts')
  assert.ok(work('', one, { emoji: 3, different: 2 }) > work('計'.repeat(10)))
  assert.ok(textWork('<'.repeat(1e6), size) >= 0 && textWork('<style'.repeat(1e5), size) >= 0)
  const drawing = (inner, width = 100) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="40">${inner}</svg>`
  const text = (words) => `<text x="1" y="20" font-size="9">${words}</text>`
  const refused = { code: 'too-large', words: true }
  const start = performance.now()
  await assert.rejects(renderSvgToPng(drawing(text('計'.repeat(90_000))), { mostWork: MOST_WORK }), refused)
  await assert.rejects(renderSvgToPng(drawing(text('計'.repeat(25_000)), 18_000), { mostWork: MOST_WORK }), refused)
  await assert.rejects(renderSvgToPng(drawing(text('🚀🚀🚀🚀🚀').repeat(5000), 9000), { mostWork: MOST_WORK }), refused)
  await assert.rejects(renderSvgToPng(drawing(text(`🚀 ${'a '.repeat(700)}`).repeat(50)), { mostWork: MOST_WORK }), refused, 'more lines than are taken apart')
  assert.ok(performance.now() - start < 3000)
})

test('an export refused for its words says what helps, and is not told to try again', async () => {
  const picture = lacking(notesOf(...Array.from({ length: 400 }, () => '計画会議'.repeat(70))))
  for (const node of picture.nodes) node.h = 400
  await assert.rejects(exportSlateFile(picture, { format: 'png', scale: 4 }), (error) => error.status === 413 && error.code === 'too_large' && /too much Chinese, Japanese.* Try a smaller scale, a PDF or an SVG, or download it/.test(error.message))
  await assert.rejects(exportDeckFile(picture, [{ box: { x: 0, y: 0, width: 300, height: 36_000 } }], {}), (error) => error.status === 413 && /Show fewer notes in each step/.test(error.message))
  assert.match(Buffer.from((await exportSlateFile(picture, { format: 'svg' })).bytes).toString(), />計画会議/)
  // many pages that each could be drawn, but not all in the minute an export has: refused before the first
  const some = { ...picture, nodes: picture.nodes.slice(0, 60) }
  const step = { box: { x: 0, y: 0, width: 300, height: 5500 }, fill: 1 }
  let asked = 0, looks = 0 // (looks: at a page, for its words in the PDF)
  const render = async (svg, { raw }) => { if (raw) looks += 1; else asked += 1; return { png: Buffer.alloc(9), width: 1, height: 1 } }
  await assert.rejects(exportDeckFile(some, Array.from({ length: 60 }, () => step), { render }), { status: 413, code: 'too_large' })
  assert.equal(asked + looks, 0)
  const latin = { ...some, nodes: some.nodes.map((node) => ({ ...node, text: SENTENCE })) }
  await assert.rejects(exportDeckFile(latin, Array.from({ length: 60 }, () => step), { render }), { code: 'export_failed' })
  assert.equal(asked, 60, 'plain words never count')
  // drawing that ran out of time is worth another try, unless its words are why
  const slow = (o) => renderSvgToPng(`<svg xmlns="http://www.w3.org/2000/svg" width="1900" height="1900">${'<text x="1" y="900" font-size="90">計画会議</text>'.repeat(5000)}</svg>`, { timeoutMs: 50, ...o })
  await assert.rejects(slow(), { code: 'timeout' })
  await assert.rejects(slow({ mostWork: 2.4e6 }), { code: 'too-large', words: true })
  await assert.rejects(slow({ mostWork: 1e9 }), { code: 'timeout' })
})

// A slate as it is stored, of notes of so many letters.
const storedSlate = (count, words, columns = 30) => ({ options: { name: 'Plan', containerStyle: { backgroundColor: '#ffffff' } }, nodes: Array.from({ length: count }, (_, i) => ({ options: { id: `n${i}`, xPos: (i % columns) * 260, yPos: Math.floor(i / columns) * 200, width: 240, height: 180, fontSize: 12, text: `${i} ${words}` }, relationships: { associations: [] } })) })
const SENTENCE = 'the invoice service keeps every payment record for seven years and only the finance team may open it before the yearly audit '

test('a signed-off slate and a preview with very much plain text are drawn, however many letters that is', async () => {
  const draw = (svg) => renderSvgToPng(svg, { density: 72, timeoutMs: 60_000, maxInputBytes: 24 * 1024 * 1024, limitInputPixels: 20e6 })
  const slate = storedSlate(600, SENTENCE.slice(0, 118))
  const { svg, width, height } = signedOffSvg(slate, { footer: 'Signed off' })
  assert.ok(svg.replace(/<[^>]*>/g, '').length > 70_000)
  const drawn = await signedOffPicture(slate, 'Signed off', (one) => { assert.equal(one, svg, 'at its full size'); return draw(one) })
  assert.deepEqual([drawn.width, drawn.height], [width, height])
  // as methods/images.js svgToPng draws a slate's preview and a presentation's board
  const preview = await renderSvgToPng(svg, { resize: { width: 600, height: 400, fit: 'inside' }, timeoutMs: 60_000, maxInputBytes: 25 * 1024 * 1024 })
  assert.equal((await sharp(preview.png).metadata()).width, 600)
  // with emoji past those that are taken apart, too
  assert.ok((await draw(`<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300">${`<text x="1" y="20" font-size="9">🚀 ${SENTENCE}</text>`.repeat(600)}</svg>`)).png.length > 100)
})

test('a signed-off slate with very much Chinese is drawn smaller, never refused', async () => {
  const sizes = []
  const draw = async (svg) => { sizes.push(Number(svg.match(/ width="(\d+)"/)[1])); return {} }
  await signedOffPicture(storedSlate(600, '計画会議'.repeat(5)), '', draw)
  await signedOffPicture(storedSlate(600, '計画会議'.repeat(20)), '', draw)
  await signedOffPicture(storedSlate(600, '計画会議'.repeat(40)), '', draw)
  assert.ok(sizes[0] === 4000 && sizes[1] > 3500 && sizes[1] < 4000 && sizes[2] === 2000, sizes.join())
})

test('in a signed-off picture Chinese and Japanese lines stay inside their note; Latin ones break as they always did', () => {
  for (const text of ['会議は東京で行います。詳細は後日お知らせします、よろしくお願いいたします。', '请在周五之前提交季度报告，包括：预算、进度和风险评估。', '한국어로 쓴 아주 긴 문장은 메모 안에 머물러야 합니다', '计划2026年Q3 rollout的时间表']) {
    const lines = wrapText(text, 200, 18)
    assert.ok(lines.length > 1 && lines.every((line) => widthOfLetters(line) * 18 <= 188), JSON.stringify(lines))
    assert.equal(lines.join('').replaceAll(' ', ''), text.replaceAll(' ', ''))
    assert.ok(!lines.some((line) => /^[，、。：]/.test(line)), JSON.stringify(lines))
  }
  assert.deepEqual(wrapText('The invoice service keeps records\nsupercalifragilisticexpialidocious', 120, 18), ['The invoice', 'service', 'keeps', 'records', 'supercalifr', 'agilisticex', 'pialidocious'])
})

test('a drawing that takes more memory than it may have ends itself: a scrambled picture is never sent', async (t) => {
  if (process.platform !== 'linux') return t.skip('only Linux keeps a limit on a process\'s memory')
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="6000" height="5000"><rect width="6000" height="5000" fill="#fff"/><path d="M9 9L5000 4000" stroke="#000" stroke-width="9"/></svg>'
  const MB = 1024 * 1024
  const drawn = await renderInChild(svg, { density: 72, compressionLevel: 6, limitInputPixels: 40e6 }, 20_000, 490 * MB)
  assert.equal(drawn.width, 6000)
  await assert.rejects(renderInChild(svg, { density: 72, compressionLevel: 6, limitInputPixels: 40e6 }, 20_000, 60 * MB), (error) => error.code === 'too-large' && error.spent === true)
})

// A slate's picture, as the export takes it.
const notesOf = (...texts) => ({ name: 'Plan', nodes: texts.map((text, i) => ({ id: `n${i}`, x: 0, y: i * 90, w: 260, h: 80, text, fontSize: 20, shape: 'rectangle', alignX: ['left', 'middle', 'right'][i % 3] })), lines: [] })
const holding = (holds, o = {}) => ({ letters: async () => holds, ...o })
// (what slatePicture says of its letters)
const lacking = (picture) => ({ ...picture, lacking: { notes: picture.nodes.map((node) => noteSvg(node, picture).lacks).filter((all) => all.size), labels: picture.lines.map((line) => labelLacks(line.label)).filter((all) => all.length) } })

test('an export draws a note\'s letters as text where no bundled face holds them, by the side the note is aligned to', () => {
  const picture = notesOf('Launch 🚀 party', '日本語', 'שלום לכולם היום בערב בבית', 'Łódź i Привіт')
  picture.lines = [{ id: 'l', from: 'n0', to: 'n1', label: '次へ' }]
  const texts = [...slateSvg(picture).matchAll(/<text ([^>]*)>([^<]*)</g)].map((m) => [m[2], m[1]])
  assert.deepEqual(texts.map(([text]) => text), ['次へ', '🚀', '日本語', 'שלום לכולם היום בערב בבית'], 'Polish and Cyrillic are outlines, and so are the words beside an emoji')
  const launch = noteFont().width('Launch ') * 20 // (a note without a font of its own)
  assert.match(texts[1][1], /^x="[\d.]+" y="[\d.]+" text-anchor="middle" font-family/)
  assert.ok(Math.abs(Number(texts[1][1].match(/x="([\d.]+)"/)[1]) - (5 + launch + 12)) < 0.02, 'the emoji has its place in the line')
  assert.match(texts[2][1], /^x="130" y="[\d.]+" text-anchor="middle" .*xml:lang="ja"/)
  assert.match(texts[3][1], /^x="255" y="[\d.]+" text-anchor="end" .*data-room="250"/, 'it may run wide: it is kept to its note')
  // the language of the rest of the slate decides how a Chinese character alone is drawn
  const languages = (...all) => all.map((_, i) => slateSvg(notesOf(...all)).split('data-note=')[i + 1].match(/xml:lang="([^"]*)"/)?.[1] ?? null)
  assert.deepEqual(languages('直す', '東京', 'Tokyo'), ['ja', 'ja', null])
  assert.deepEqual(languages('團隊會議', '直'), ['zh-Hant', 'zh-Hant'])
  assert.deepEqual(languages('直', '안녕하세요'), ['ko', null])
})

test('a word too long for its line is cut between letters: no emoji is halved, lost or left out', () => {
  for (const text of ['😀😃😄😁😆😅😂🤣😊😇🙂🙃😉', '👩‍💻'.repeat(9), '🇯🇵🇵🇱🇺🇦🇬🇷🇨🇳🇰🇷', '日本語のテキスト、東京で会議をする', 'नमस्तेदुनियानमस्ते', 'e\u0301'.repeat(40)]) for (const width of [10, 50, 90, 131, 143]) {
    const lines = wrapWords(text, width, (part) => widthOfLetters(part) * 20)
    assert.equal(lines.join(''), text, `${text} at ${width}`)
    assert.deepEqual(lines.flatMap(lettersOf), lettersOf(text), `${text} at ${width}`)
  }
})

test('no line of a sign-off in Chinese or Japanese begins with a comma, a colon or a closing bracket', () => {
  const wrap = (text, width) => wrapText(text, width + 12, 20)
  assert.deepEqual(wrap('请关灯，门窗也要关好。', 60), ['请关', '灯，门', '窗也要', '关好。'])
  assert.deepEqual(wrap('目標：東京（本社）会議', 60), ['目標：', '東京', '（本', '社）会', '議'])
  assert.deepEqual(wrap('计划2026年', 80), ['计划', '2026年'])
  assert.deepEqual(wrap('发布 rollout 计划', 100), ['发布', 'rollout', '计划'])
  // when there is no such place in a line, anywhere
  assert.deepEqual(wrap('好，，，，', 40), ['好，', '，，', '，'])
  const long = '会議、'.repeat(8000)
  const start = performance.now()
  assert.ok(wrap(long, 130).join('') === long)
  assert.ok(performance.now() - start < 3000)
})

test('the lines of one note are drawn in one weight, whichever font draws them', () => {
  const weights = (family, bold) => { const picture = notesOf('計画'); Object.assign(picture.nodes[0], { fontFamily: family, bold }); return slateSvg(picture).match(/<text[^>]* font-weight="([^"]*)"/)?.[1] ?? '400' }
  assert.deepEqual([['Roboto', false], ['Roboto', true], ['Inter', false], ['Abril Fatface', true], ['Caveat', false]].map((one) => weights(...one)), ['400', '700', '400', '700', '400'])
})

test('an export says which letters it lacks: in a PNG or PDF those the server lacks too, in an SVG all it leaves as text', async () => {
  const picture = lacking(notesOf('Launch 🚀 party', '세계', 'Привіт', 'Plain'))
  assert.equal(await lettersNote(lacking(notesOf('Plain', 'Łódź, Привіт')), holding(() => { throw new Error('not asked') })), null)
  assert.equal(await lettersNote(picture, holding(() => true)), null)
  assert.equal(await lettersNote(picture, holding((letter) => letter !== '🚀')), '1 note has letters or emoji that the fonts for exports do not hold (🚀). They can look different or show as empty boxes. Download from the slate in Slatebox to keep them.')
  assert.match(await lettersNote(picture, holding(() => true, { svg: true })), /^2 notes have letters or emoji .*\(🚀 세 계\)\. An SVG keeps them as text, drawn by the fonts of the device that opens it\.$/)
  assert.match(await lettersNote(lacking({ ...notesOf('a', 'b'), lines: [{ id: 'l', from: 'n0', to: 'n1', label: '次へ' }] }), holding(() => false)), /^1 line label has letters/)
  assert.match((await exportSlateFile(picture, { format: 'svg' })).warnings.join(' '), /^2 notes have/)
})

test('a presentation names only letters its pages show: none of a note hidden in every step, of a line to it, or of one out of sight', async () => {
  const none = holding(() => false), picture = lacking({ ...notesOf('計画', '秘密', 'Plain', '遠足'), lines: [{ id: 'l', from: 'n0', to: 'n1', label: '次へ' }] })
  const near = { frame: { x: 0, y: 0, width: 300, height: 265 } }, said = (hides, pages = hides.map(() => near)) => lettersNote(shownLetters(picture, pages, hides.map((ids) => new Set(ids))), none)
  assert.match(await said([['n1'], ['n1', 'n2']]), /^1 note has letters or emoji .*\(計 画\)/)
  assert.match(await said([['n1'], []]), /^2 notes and 1 line label have .*\(計 画 秘 密 次 へ\)/, 'shown in one step is shown')
  assert.equal(await said([['n0', 'n1']]), null)
  assert.match(await said([['n0', 'n1']], [{ frame: { x: 0, y: 0, width: 300, height: 400 } }]), /^1 note has .*\(遠 足\)/)
  // the file itself says it so
  const made = await exportDeckFile(picture, [{ box: near.frame, hide: ['n1'] }], { format: 'pdf' })
  assert.ok(made.warnings.every((one) => !/[秘密次へ]/.test(one)), made.warnings.join(' | '))
})

test('a server with no such fonts still exports, and says what the file lacks', () => {
  const dir = mkdtempSync(join(tmpdir(), 'letters-'))
  try {
    writeFileSync(join(dir, 'fonts.conf'), `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${dir}</dir><cachedir>${dir}/cache</cachedir></fontconfig>`)
    const module = new URL('web/app/server/common/slate-export.mjs', root)
    const slate = { ...storedSlate(3, ''), nodes: storedSlate(3, '').nodes.map((node, i) => ({ ...node, options: { ...node.options, text: ['Launch 🚀 party', '日本語', 'Łódź'][i] } })) }
    const code = `import { exportSlateFile } from ${JSON.stringify(module)}; import { slatePicture } from ${JSON.stringify(new URL('web/app/server/common/slate-picture.mjs', root))}; const { bytes, warnings } = await exportSlateFile(await slatePicture(${JSON.stringify(slate)}), { format: 'png', scale: 1 }); process.stdout.write(JSON.stringify([bytes.length, warnings]))`
    const made = spawnSync(process.execPath, ['--import', new URL('scripts/one-engine.mjs', root).href, '--input-type=module', '-e', code], { cwd: fileURLToPath(root), encoding: 'utf8', env: { PATH: process.env.PATH, FONTCONFIG_FILE: join(dir, 'fonts.conf'), PANGOCAIRO_BACKEND: 'fontconfig' } })
    const [size, warnings] = JSON.parse(made.stdout || assert.fail(made.stderr))
    assert.ok(size > 1000)
    assert.deepEqual(warnings, ['2 notes have letters or emoji that the fonts for exports do not hold (🚀 日 本 語). They can look different or show as empty boxes. Download from the slate in Slatebox to keep them.'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('share pictures of courses leave letters their faces lack to the server\'s fonts', () => {
  const faces = loadFaces()
  const line = (text) => textPath(faces.display, { text, x: 0, y: 50, size: 40, fill: '#fff' })
  assert.match(line('Plain title'), /^<path d="M[^<]*"\/>$/)
  assert.match(line('Plan 计划 now'), /^<path [^>]*\/><text x="[\d.]+" y="50" text-anchor="middle" [^>]*xml:lang="zh-Hans"[^>]*>计划 ?<\/text>$/)
  // at a line's end it starts at the words before it
  assert.match(line('by 王'), /^<path [^>]*\/><text x="[\d.]+" y="50" font-family/)
  // right to left, whole
  assert.match(line('Plan خطة'), /^<text x="0" [^>]*>Plan خطة<\/text>$/)
  assert.ok(measure(faces.display, '计划', 40) > 75)
  const { lines } = wrapTitle(faces.display, '下一季度的产品路线图与发布计划草稿和更多的内容', { width: 400, size: 60, minSize: 40, maxLines: 3 })
  assert.ok(lines.length > 1 && lines.every((text) => measure(faces.display, text, 40) <= 400), JSON.stringify(lines))
  assert.match(courseOgSvg({ title: '産品', topicTitle: 'T', minutes: 1, questions: 1, author: '王' }, { faces }), />王<\/text>/)
})

test('how wide letters are taken to be, and which may be drawn wider', () => {
  assert.equal(widthOfLetters('产品'), 2)
  assert.deepEqual(['🚀', '🇯🇵', '1️⃣', '❤️'].map(widthOfLetters), [1.2, 1.2, 1.2, 1.2])
  assert.ok(Math.abs(widthOfLetters('产 品') - 2.28) < 1e-9)
  assert.deepEqual(['مرحبا', 'שלום', '안녕', '产品', 'の', '🚀', 'Plan'].map(mayRunWide), [true, true, true, false, false, false, false])
})

const letters = 'web/app/scripts/letters'
test('both server images carry the same fonts, their license, their rules, and stop when a script is not drawn', () => {
  for (const [path, from, check] of [['web/Dockerfile', './app/', '$SCRIPTS_FOLDER/check-letters.mjs'], ['self-host/Dockerfile', 'app/', '/opt/slatebox/libexec/check-letters.mjs']]) {
    const file = read(path)
    const at = (text) => {
      assert.equal(file.split(text).length, 2, `${path}: once: ${text}`)
      return file.indexOf(text)
    }
    const order = [
      at(' AS letters\n'), at(`COPY ${from}scripts/letters /letters\nRUN sh /letters/collect.sh /out\n`),
      at('COPY --from=letters /out/ /usr/share/fonts/letters/\n'), at(`COPY ${from}scripts/letters/66-slatebox-letters.conf /etc/fonts/conf.d/66-slatebox-letters.conf\n`),
      at(`COPY ${from}scripts/letters/check.mjs ${check}\n`), at("find /usr/share/fonts -type d -exec touch -d '2026-01-01 00:00:00' {} +"), at('fc-cache -f'), at(`node ${check}\n`),
    ]
    assert.deepEqual(order, [...order].sort((a, b) => a - b), path)
    // after the last fonts, and as root: the list is written where the renderer reads it
    assert.ok(file.indexOf('/usr/share/fonts/', order.at(-1)) < 0, path)
    const user = file.lastIndexOf('\nUSER ', order.at(-1))
    assert.ok(user < file.lastIndexOf('\nFROM ', order.at(-1)), `${path}: the check runs as root`)
  }
  assert.match(read('web/Dockerfile'), /FROM node:[\d.]+-alpine AS letters/)
  assert.match(read('self-host/Dockerfile'), /FROM --platform=\$BUILDPLATFORM alpine:3\.24 AS letters/)
})

test('fonts that are not the ones that were read stop the build', () => {
  // collect.sh itself, over made-up packages: `apk` does nothing and the files stand in a folder of ours
  const dir = mkdtempSync(join(tmpdir(), 'letters-'))
  try {
    const noto = join(dir, 'noto'), bin = join(dir, 'bin'), here = join(dir, 'letters')
    for (const made of [noto, bin, here]) mkdirSync(made)
    const collect = read(`${letters}/collect.sh`)
    assert.ok(collect.includes('\nfrom=/usr/share/fonts/noto\n'))
    writeFileSync(join(here, 'collect.sh'), collect.replace('\nfrom=/usr/share/fonts/noto\n', `\nfrom='${noto}'\n`))
    copyFileSync(fileURLToPath(new URL(`${letters}/OFL.txt`, root)), join(here, 'OFL.txt'))
    writeFileSync(join(bin, 'apk'), '#!/bin/sh\n')
    chmodSync(join(bin, 'apk'), 0o755)
    const names = read(`${letters}/files.sha256`).trim().split('\n').map((line) => line.split('  ')[1])
    for (const name of names) writeFileSync(join(noto, name), `the font ${name}`)
    const sums = names.map((name) => `${createHash('sha256').update(`the font ${name}`).digest('hex')}  ${name}\n`)
    const run = (out, list = sums) => {
      writeFileSync(join(here, 'files.sha256'), list.join(''))
      const done = spawnSync('sh', [join(here, 'collect.sh'), join(dir, out)], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } })
      return { stopped: done.status !== 0, said: done.stderr, whole: existsSync(join(dir, out, 'OFL.txt')) }
    }
    const right = run('right')
    assert.deepEqual([right.stopped, right.whole], [false, true], right.said)
    // a file with no sum of its own
    const more = run('more', sums.slice(1))
    assert.deepEqual([more.stopped, more.whole], [true, false])
    writeFileSync(join(noto, names[3]), 'another font')
    const changed = run('changed')
    assert.deepEqual([changed.stopped, changed.whole], [true, false])
    assert.match(changed.said, /These are not the font files that were read/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the fonts, their rules, their license and the check name the same scripts', () => {
  const collect = read(`${letters}/collect.sh`)
  const scripts = collect.match(/^scripts='([^']+)'$/m)[1].split(' ')
  assert.equal(scripts.length, 18)
  const conf = read(`${letters}/66-slatebox-letters.conf`)
  const license = read(`${letters}/OFL.txt`)
  for (const script of scripts) {
    assert.ok(conf.includes(`<string>Noto Sans ${script}</string>`), `rules: ${script}`)
    assert.ok(license.includes(script), `license: ${script}`)
    assert.ok(SAMPLES[script], `check: ${script}`)
  }
  // the fonts change only when a commit says so: every package has its version
  const packages = [...collect.matchAll(/font-noto(?:-[a-z]+)*(?:-\$\([^)]*\)\)?)?(\S*)/g)].filter(([all]) => !all.includes('/'))
  assert.equal(packages.length, 6)
  for (const [all, version] of packages) assert.match(version, /^=(\$noto|[\d_.a-z]+-r\d+)"?;?$/, all)
  assert.match(collect, /^noto=[\d.]+-r\d+$/m)
  // and every file is the one that was read, by its sha256, checked before anything goes on to the image
  const files = read(`${letters}/files.sha256`).trim().split('\n').map((line) => line.match(/^[0-9a-f]{64} {2}(\S+)$/)?.[1])
  const wanted = [...['NotoSans', ...scripts.map((script) => `NotoSans${script}`), 'NotoSansSymbols'].flatMap((name) => [`${name}-Regular.ttf`, `${name}-Bold.ttf`]), 'NotoSansCJK-Regular.ttc', 'NotoSansCJK-Bold.ttc', 'NotoColorEmoji.ttf', 'NotoSansSymbols2-Regular.ttf', 'NotoSansMath-Regular.ttf']
  assert.deepEqual([...files].sort(), wanted.sort())
  assert.ok(collect.indexOf('sha256sum -c') > collect.lastIndexOf('cp "$from'))
  assert.match(license, /SIL OPEN FONT LICENSE Version 1\.1/)
  const words = (text) => text.replace(/\s+/g, ' ').trim()
  assert.ok(words(license).endsWith(words(read('self-host/licenses/third-party/fonts-OFL-1.1.txt'))))
  assert.ok(existsSync(fileURLToPath(new URL(`${letters}/check.mjs`, root))))
})

test('the check tells an empty box from a letter', async () => {
  const drawn = async (inner) => {
    const { data, info } = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192"><rect width="192" height="192" fill="#fff"/>${inner}</svg>`)).removeAlpha().raw().toBuffer({ resolveWithObject: true })
    return isBox({ data, ...info })
  }
  assert.equal(await drawn(''), true, 'nothing at all')
  assert.equal(await drawn('<rect x="64.5" y="70.3" width="40" height="60" fill="none" stroke="#000" stroke-width="3"/><path d="M80 90h10v20h-10z"/>'), true)
  assert.equal(await drawn('<path d="M64 128L90 70L116 128" fill="none" stroke="#000" stroke-width="6"/>'), false)
  assert.equal(await drawn('<path d="M64 70h50M89 70v58" stroke="#000" stroke-width="6"/>'), false)
  assert.equal(typeof undrawn, 'function')
  assert.ok(EMOJI.every(inColor) && Object.values(SAMPLES).every((text) => !lettersOf(text).some(inColor)))
})
