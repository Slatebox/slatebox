// The signed papers (a slate's sign-off, a training report, an exercise's) show every script (server/common/paper-letters.mjs):
// what somebody reads, copies and searches is what the sealed record holds, and a letter no font has is named, never a "?".
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PDFDict, PDFDocument, PDFName, StandardFonts, rgb } from 'pdf-lib'
import { attestationPdf, slateSvg } from '../web/app/server/attestations/render.mjs'
import { needsLetters, paperLetters, within } from '../web/app/server/common/paper-letters.mjs'
import { linesToSet } from '../web/app/server/common/set-text.mjs'
import { EXERCISE_CONTROLS, pdfName, recordPdf, seal, trainingRecord } from '../enterprise/server/learn/evidence.mjs'
import { drawnWords } from './certificate-pdf-read.mjs'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
const HASH = 'a'.repeat(64)
const NAMES = ['Łukasz Żółć', 'Nguyễn Thị Ánh', 'Олександра Шевченко', 'Ελένη Παππά', '王小明', '山田 はなこ', '김하늘', 'สมชาย ใจดี', 'प्रिया शर्मा', 'فاطمة الزهراء', 'דנה כהן', 'Արամ Խաչատրյան', 'ნინო ბერიძე', 'አበበ በቀለ', 'Zoë 🎓 Çelik']
const signOff = (more) => ({ name: 'Payments', reviewer: { name: 'Ana Lima' }, reviewedAt: '2026-11-30T10:00:00.000Z', note: 'Checked.', revision: 3, seq: 1, contentHash: 'f'.repeat(64), verifyUrl: 'https://app.example/verify/x', ...more })
const training = (names, title = 'Security awareness') => trainingRecord({
  team: { id: 't1', name: 'Acme' }, drive: { _id: 'p1', course: { title, version: 1 } }, period: { from: '2026-01-01', to: '2026-12-31' }, rows: [],
  members: names.map((name, i) => ({ userId: `u${i}`, name })), signedBy: { userId: 'u0', name: names[0] }, madeBy: { kind: 'person' }, at: Date.parse('2026-12-06T00:00:00Z'),
})
const exercise = (text) => ({
  kind: 'exercise', team: { id: 't1', name: text }, exercise: { title: text, scenario: text, mode: 'live' }, startedAt: null, durationMinutes: null, facilitator: { userId: 'u1', name: text },
  participants: [], injects: [{ n: 1, text, decisions: [{ text, dots: 1 }] }], findings: [text], actionItems: [{ text, owner: text, dueAt: null }], summary: text,
  suggestedControls: EXERCISE_CONTROLS, signedBy: { userId: 'u1', name: text }, madeBy: { kind: 'person' }, signedAt: '2026-12-06T00:00:00.000Z',
})
const bare = (text) => text.replace(/\s+/g, '')
const JPG = Uint8Array.from(Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wAALCAABAAEBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAAA//EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8AN//Z', 'base64'))
const PAPER = { width: 500, size: 11, y: 700, x: 54, color: rgb(0, 0, 0) }
/** What one paper's letters come to with a stand-in for the server's drawing: the markup it is given, and what it says of missing letters. */
async function pictures(texts, { ours, letters } = {}) {
  const pdf = await PDFDocument.create(), page = pdf.addPage([612, 792]), font = await pdf.embedFont(StandardFonts.Helvetica), given = []
  const paper = await paperLetters(pdf, texts, { draw: async (svg) => { given.push(svg); return JPG }, letters: letters ?? (async () => () => true) })
  const lines = texts.flatMap((text) => paper.lines(text, { font, size: PAPER.size, width: PAPER.width, ours }))
  lines.forEach((line, i) => paper.put(page, line, { ...PAPER, font, y: PAPER.y - i * 20 }))
  await paper.end()
  const held = page.node.normalizedEntries().Contents, at = held.asArray().map((ref) => pdf.context.lookup(ref)).filter((one) => one.getContentsString).map((one) => one.getContentsString()).join('\n')
  return { svg: given.join('\n'), said: paper.smallPrint(), lines, unseen: [...at.matchAll(/([\d.-]+) ([\d.-]+) Tm\n/g)].map(([, x, y]) => [Number(x), Number(y)]) }
}

test('a name in any script is on both signed papers as the record holds it, to read, to copy and to search', async () => {
  const report = await drawnWords(await recordPdf(training(NAMES), HASH))
  for (const name of NAMES) {
    // (words written from the right lie in the file as they are drawn: scripts/pdf-letters.test.mjs asks for their order)
    const ways = [bare(name), bare([...name].reverse().join(''))]
    const paper = await drawnWords(await attestationPdf(signOff({ name, reviewer: { name }, note: `${name} ${name}` }), { png, width: 1, height: 1 }))
    for (const [where, words] of Object.entries({ 'sign-off': paper, 'training report': report })) {
      assert.ok(ways.some((way) => words.normalize('NFC').includes(way.normalize('NFC'))) || /[\u0590-\u08ff🎓]/u.test(name), `${where}: ${name}: ${words.slice(-300)}`)
      assert.ok(!words.includes('?'), `${where}: ${name}`)
    }
  }
})

test('making the paper changes nothing of the sealed record', async () => {
  const record = training(NAMES)
  const before = seal(record)
  // the sum this record had before a paper could show these names
  assert.equal(before.contentHash, '516871cdb5858ec0610fbb6a715b2e92119bc741bbc629813de33cecf06aab29')
  await recordPdf(record, before.contentHash)
  assert.deepEqual(seal(record), before)
})

test('a paper with only Western European letters is made as ever: the standard fonts, no picture, no other font', async () => {
  const fontsOf = async (bytes) => {
    const page = (await PDFDocument.load(bytes)).getPages()[0], held = page.node.Resources()
    return { fonts: [...new Set(held.lookup(PDFName.of('Font'), PDFDict).values().map((ref) => page.doc.context.lookup(ref).get(PDFName.of('BaseFont')).asString()))].sort(), pictures: held.lookup(PDFName.of('XObject'))?.keys().length ?? 0 }
  }
  const standard = ['/Courier', '/Helvetica', '/Helvetica-Bold']
  const western = 'José Muñoz – “Groß” • ½ …'
  assert.equal(needsLetters(western), false)
  assert.deepEqual(await fontsOf(await attestationPdf(signOff({ name: western, reviewer: { name: western }, note: western }), { png, width: 1, height: 1 })), { fonts: standard, pictures: 0 })
  assert.deepEqual(await fontsOf(await recordPdf(training([western]), HASH)), { fonts: standard, pictures: 0 })
})

test('a letter no font has is an empty box, and the small print names it: never a "?"', async () => {
  const { said, svg } = await pictures(['Ana \u{13000} Lima \ue000'], { letters: async () => (ch) => ch !== '\u{13000}' && ch !== '\ue000' })
  assert.match(said, /empty box, this server has no font for it: U\+E000, U\+13000\. The record itself holds it\./)
  assert.ok(svg.includes('\u{13000}'))
  assert.equal((await pictures(['王小明'])).said, '')
  // the account beside such a name, as beside one that is cut
  assert.equal(pdfName('\ue000', 'u2', () => false), '\ue000 (account u2)')
  assert.equal(pdfName('王小明', 'u2', () => true), '王小明')
  assert.equal(pdfName('王'.repeat(501), 'u2', () => true), `${'王'.repeat(500)} (account u2)`)
})

test('a sign no picture can hold stands as U+FFFD on a signed paper, named in its small print, and never stops it', async () => {
  for (const sign of ['\uffff', '\ufffe', '\ud800']) {
    const code = `U+${sign.charCodeAt(0).toString(16).toUpperCase()}`
    for (const name of [`An${sign}a`, `王${sign}明`, sign]) {
      const { said, lines } = await pictures([name])
      assert.match(said, new RegExp(`U\\+FFFD, the replacement sign, stands above for a sign that cannot be shown on paper: ${code.replace('+', '\\+')}\\. The record itself holds it\\.`))
      assert.equal(lines.map((line) => line.text).join(''), name.replace(sign, '\ufffd'))
      const paper = await drawnWords(await attestationPdf(signOff({ name, reviewer: { name }, note: `${name}\n${name}` }), { png, width: 1, height: 1 }))
      assert.ok(paper.includes(bare(`on paper: ${code}.`)), paper.slice(-300))
      const record = training([name, 'Ana Lima'])
      const before = seal(record)
      const report = await drawnWords(await recordPdf(record, before.contentHash))
      // (half a letter is U+FFFD in the training record itself)
      assert.ok(report.includes(sign === '\ud800' ? '\ufffd' : bare(`on paper: ${code}.`)), `${JSON.stringify(name)}: ${report.slice(-900)}`)
      assert.deepEqual(seal(record), before)
      // beside such a name, the account it is
      const paperOf = await paperLetters(await PDFDocument.create(), [name], { letters: async () => () => true })
      assert.equal(pdfName(name, 'u2', paperOf.draws), `${name.toWellFormed()} (account u2)`)
    }
  }
  assert.equal((await pictures(['王小明'])).said, '')
})

test('no name or text becomes markup of the picture its letters are drawn in, in any script', async () => {
  for (const name of NAMES) for (const nasty of [`${name}"><a href="//t.co">`, `${name}</text><script>1</script>`, `${name}'/><image href='//t.co'/>`, `"><a/href=//t.co>${name}`, `${name}&lt;a&gt;`]) {
    const { svg } = await pictures([nasty, `王 ${nasty}`, `דנה ${nasty}`])
    assert.deepEqual([...new Set([...svg.matchAll(/<\/?([a-zA-Z]+)/g)].map(([, tag]) => tag))].sort(), ['svg', 'text'], nasty)
    assert.ok(![...svg.matchAll(/ ([a-zA-Z:-]+)="/g)].some(([, key]) => /^(href|on)/.test(key)), nasty)
  }
})

test('a text written from the right goes that way on each of its lines; a line of the paper\'s own that begins with such a name does not', async () => {
  const long = `דנה ${'כהן Finance '.repeat(20)}`
  const { svg, lines } = await pictures([long])
  assert.ok(lines.length > 2)
  const ways = (all) => [...all.matchAll(/<text[^>]*>/g)].map(([tag]) => /direction="rtl"/.test(tag))
  assert.ok(ways(svg).length > 1 && ways(svg).every(Boolean), svg)
  const own = (await pictures([`${within('דנה כהן')}: 2026-11-30, score 90%`], { ours: true })).svg
  assert.deepEqual(ways(own), [false])
  const order = linesToSet(own).parts.find((part) => part.pieces).pieces.map((piece) => piece.text ?? '').join('')
  assert.ok(order.indexOf('דנה') < order.indexOf('2026') && order.indexOf('2026') < order.indexOf('90%'), order)
})

test('the picture of a signed-off slate holds no sign a picture may not have', () => {
  const svg = slateSvg({ name: 'Payments', nodes: [{ options: { id: 'a', xPos: 0, yPos: 0, width: 200, height: 80, text: 'Pay\uffff now \ud83d' } }] }, { footer: 'Signed off by Ana\ufffe' }).svg
  assert.ok(svg.includes('Signed off by Ana') && svg.includes('Pay'), svg.slice(0, 300))
  assert.doesNotMatch(svg, /[\uffff\ufffe]|[\ud800-\udbff](?![\udc00-\udfff])/)
})

test('in a sign-off the paper\'s own words after an Arabic or Hebrew statement and before a source\'s address keep their order', async () => {
  for (const name of ['דנה כהן', 'فاطمة الزهراء']) {
    const given = []
    await attestationPdf(signOff({ statement: name, sources: [{ label: name, url: 'https://a.example/x' }], seq: 1, ownChange: 'unconfirmed', changedBy: [{ name }, { name: 'Ben' }, { name, agent: true }, { name }] }), { png, width: 1, height: 1, draw: async (svg) => { given.push(svg); return JPG } })
    const lines = linesToSet(given.join('')).parts.filter((part) => part.pieces).map((part) => part.pieces.map((piece) => piece.text ?? '').join(' '))
    assert.equal(lines.length, 3)
    const [statement, savers, source] = lines, first = name.split(' ')[0]
    // as the line stands on paper, from left to right
    assert.ok(statement.indexOf(first) >= 0 && statement.indexOf(first) < statement.indexOf('This is their own statement.'), statement)
    assert.ok(savers.indexOf(first) >= 0 && savers.indexOf(first) < savers.indexOf('Ben') && savers.indexOf('Ben') < savers.lastIndexOf(first) && savers.lastIndexOf(first) < savers.indexOf('Others may have made changes too.'), savers)
    assert.ok(source.indexOf(first) >= 0 && source.indexOf(first) < source.indexOf('https://a.example/x'), source)
  }
})

test('two lines of a paper never touch, and none is wider than its place', async () => {
  for (const text of ['ตรวจสอบขั้นตอนการชำระเงินแล้ว ทุกขั้นตอนถูกต้อง ปี่ น้ำ ญู ', 'راجعت مسار الدفع وكل الخطوات صحيحة ', 'हमने भुगतान प्रक्रिया की जाँच की ', 'ĐÃ KIỂM TRA QUY TRÌNH THANH TOÁN Ậ Ẫ ', '我已检查付款流程，所有步骤都正确。']) {
    const { lines } = await pictures([text.repeat(8)])
    assert.ok(lines.length > 1)
    for (const line of lines) assert.ok(line.made.width * PAPER.size <= PAPER.width + 0.01, `${line.text}: ${line.made.width * PAPER.size}`)
    assert.ok(lines.every((line) => line.above >= 0 && line.below >= 0))
  }
  assert.ok((await pictures(['สมชาย ปี่ ญู'])).lines[0].above > 0, 'Thai marks stand higher than a letter is large')
})

test('the unseen words lie on the letters they stand for, so what somebody marks is what they copy', async () => {
  const { unseen } = await pictures(['王小明', 'สมชาย ใจดี', 'דנה כהן'])
  assert.equal(unseen.length, 3)
  for (const [i, [x, y]] of unseen.entries()) assert.ok(Math.abs(x - PAPER.x) < 1 && Math.abs(y - (PAPER.y - i * 20)) < 2, `line ${i}: ${x}, ${y}`)
})

test('an exercise\'s report has every one of its texts in their own letters', async () => {
  const words = await drawnWords(await recordPdf(exercise('付款流程'), HASH))
  assert.equal(words.split('付款流程').length - 1, 11, 'team, title, scenario, facilitator, inject, decision, finding, action, its owner, summary, who signed')
})
