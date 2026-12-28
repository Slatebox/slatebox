// The words and links laid over a page's picture in a PDF (api/common/pdf-words.mjs) and the order they are read in
// (api/common/design/reading-order.mjs), without a browser: design-pdf-words.spec.mjs has the drawn pages.
import assert from 'node:assert/strict'
import test from 'node:test'
import { pdfOfPages, picturesToPdf } from '../web/app/imports/api/common/export-pdf.mjs'
import { inReadingOrder, readingSteps } from '../web/app/imports/api/common/design/reading-order.mjs'
import { shapelessFont } from '../web/app/imports/api/common/pdf-words.mjs'
import { readPdf } from './pdf-words-read.mjs'

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64')
const run = (text, x = 10, y = 20, more = {}) => ({ text, x, y, width: 40, height: 10, angle: 0, ...more })
const page = (words, links = []) => ({ size: [200, 100], png, words, links })

test('a page without words is the file it always was, and one with words has them, unseen, at their place', async () => {
  const bare = await picturesToPdf([{ size: [200, 100], png }], { title: 'T' }), empty = await picturesToPdf([page([])], { title: 'T' })
  assert.deepEqual(empty, bare)
  assert.ok(!Buffer.from(bare).includes('CIDFontType2'))
  const [read] = await readPdf(await picturesToPdf([page([run('Dinner'), run(' ', 50), run('café', 60)])], { title: 'T' }))
  assert.equal(read.text, 'Dinner café')
  assert.ok(read.runs.every((one) => one.mode === 3), 'nothing is drawn')
  assert.deepEqual(read.runs[0].at, [1, 0, 0, 1, 10, 72], 'from the bottom left, its letters 0.8 down its height')
  assert.deepEqual(read.runs.map((one) => Math.round(one.wide * 100) / 100), [40, 40, 40], 'each as wide as it is drawn')
})
test('the runs of a line are written as one line, and a new line says where it stands', async () => {
  const file = await picturesToPdf([page([run('One', 10), run(' ', 50, 20, { width: 3 }), run('two', 53), run('three', 10, 40)])]), [read] = await readPdf(file)
  assert.deepEqual(read.runs.map((one) => [one.text, Math.round(one.at[4]), Math.round(one.at[5])]), [['One', 10, 72], [' ', 50, 72], ['two', 53, 72], ['three', 10, 52]])
  assert.equal(read.placed, 2)
  // a gap a reader takes for a space: more than 0.15 of the size the letters say they have
  assert.ok(3 / read.runs[1].tall > 0.15)
})
test('any alphabet, a letter of two halves, and words read from the right as they lie on the page', async () => {
  const [read] = await readPdf(await picturesToPdf([page([run('春節'), run('🎉'), run('שלום'), run('12'), run('ב12.5')])]))
  assert.deepEqual(read.runs.map((one) => one.text), ['春節', '🎉', 'םולש', '12', '12.5ב'])
})
test('words that cannot be written leave a file of the pictures alone, and that is told', async () => {
  const odd = { get text() { throw new Error('no') }, x: 1, y: 1, width: 9, height: 9 }
  assert.deepEqual(await pdfOfPages([page([run('One')]), page([odd])], { title: 'T' }), { bytes: await picturesToPdf([page([]), page([])], { title: 'T' }), bare: true })
  assert.deepEqual(await pdfOfPages([page([run('One')])], { title: 'T' }), { bytes: await picturesToPdf([page([run('One')])], { title: 'T' }), bare: false })
  await assert.rejects(pdfOfPages([{ ...page([]), png: Buffer.from('no picture') }]), 'a picture that cannot be read is no file')
})
test('a turned run turns about its own corner', async () => {
  const [{ runs: [one] }] = await readPdf(await picturesToPdf([page([run('Up', 50, 50, { angle: 90 })])]))
  assert.deepEqual(one.at.map((n) => Math.round(n)), [0, -1, 1, 0, 42, 50])
})
test('links open what they say, and only the web, a mail or a phone; odd numbers are left out', async () => {
  const at = { x: 10, y: 20, width: 30, height: 10 }
  const [read] = await readPdf(await picturesToPdf([page([run('x', NaN), run('', 1), run('ok')], [{ url: 'https://example.com/a (b)?q=é', ...at }, { url: 'javascript:alert(1)', ...at }, { url: 'mailto:a@example.com', ...at }, { url: 'https://example.com/a%2Fb?to=100%25&caf%E9', ...at }])]))
  assert.equal(read.text, 'ok')
  assert.deepEqual(read.links.map((one) => one.url), ['https://example.com/a%20%28b%29?q=%C3%A9', 'mailto:a@example.com', 'https://example.com/a%2Fb?to=100%25&caf%E9'], 'what is escaped already stays')
  assert.deepEqual(read.links[0].rect, [10, 70, 40, 80])
})
test('several pages share one small font, and the words cost little', async () => {
  const said = Array.from({ length: 300 }, (_, i) => run(`word${i}`, 10 + (i % 20) * 9, 5 + Math.floor(i / 20) * 6))
  const bare = await picturesToPdf([{ size: [200, 100], png }, { size: [200, 100], png }]), full = await picturesToPdf([page(said), page(said)])
  assert.equal(Buffer.from(full).toString('latin1').match(/FontFile2/g)?.length ?? 0, 0, 'the font is inside packed objects')
  assert.ok(full.length - bare.length < 16000, `${full.length - bare.length} bytes for 600 words`)
  assert.ok(shapelessFont().length < 400)
})

const block = (id, x, y, width, height, more) => ({ id, x, y, width, height, line: 12, ...more })
const order = (blocks) => inReadingOrder(blocks).map((one) => one.id).join(' ')
test('top to bottom; a heading, then each column to its end; a list of two halves across', () => {
  assert.equal(order([block('b', 0, 50, 100, 12), block('a', 0, 10, 100, 12)]), 'a b')
  const left = [block('l1', 0, 40, 80, 12), block('l2', 0, 73, 80, 12), block('l3', 0, 131, 80, 40)], right = [block('r1', 120, 47, 200, 30), block('r2', 120, 95, 200, 60), block('r3', 120, 171, 200, 12)]
  assert.equal(order([...right, ...left, block('top', 0, 0, 320, 20), block('foot', 0, 220, 320, 12)]), 'top l1 l2 l3 r1 r2 r3 foot')
  const menu = ['soup', 'bread', 'pie'].flatMap((dish, i) => [block(`${dish}$`, 260, i * 40, 40, 12), block(dish, 0, i * 40, 150, 24)])
  assert.equal(order(menu), 'soup soup$ bread bread$ pie pie$')
  assert.equal(order([block('two', 0, 0, 50, 12, { right: true }), block('one', 100, 0, 50, 12, { right: true })]), 'one two', 'from the right where the words are')
})
test('a resume whose headings and years stand at the left of their text is read across; one with a side column, column by column', () => {
  const at = (id, x, y, width, line, height = line) => block(id, x, y, width, height, { line })
  const ledger = [at('Profile', 64, 249, 61, 18), at('about', 234, 246, 500, 21, 64), at('Work', 64, 368, 91, 18), at('2019', 64, 406, 61, 19), at('Charge', 234, 404, 90, 23), at('Mercy', 234, 425, 150, 21), at('nights', 247, 448, 250, 21),
    at('trains', 247, 467, 280, 21), at('2015', 64, 529, 68, 19), at('Staff', 234, 527, 75, 23), at('Ashby', 234, 549, 130, 21), at('children', 247, 571, 200, 21), at('School', 64, 672, 86, 18), at('2014', 64, 710, 26, 19), at('Bachelor', 234, 709, 140, 23), at('Hollis', 234, 730, 95, 21)]
  assert.equal(order(ledger.toReversed()), 'Profile about Work 2019 Charge Mercy nights trains 2015 Staff Ashby children School 2014 Bachelor Hollis')
  const side = [at('Contact', 40, 60, 70, 18), at('phone', 40, 90, 70, 18), at('mail', 40, 112, 120, 18), at('Skills', 40, 170, 50, 18), at('care', 40, 200, 80, 18), at('triage', 40, 222, 50, 18), at('drips', 40, 244, 70, 18)]
  const main = [at('Ana', 300, 52, 220, 60), at('nurse', 300, 121, 140, 24), at('about', 300, 176, 440, 20, 62), at('Work', 300, 270, 80, 18), at('Charge', 300, 301, 100, 22)]
  assert.equal(order([...main, ...side]), 'Contact phone mail Skills care triage drips Ana nurse about Work Charge')
})
test('blocks that lie over one another, and many of them, end in one order', () => {
  assert.equal(order([block('b', 5, 5, 50, 50), block('a', 0, 0, 60, 60)]), 'a b')
  const many = Array.from({ length: 400 }, (_, i) => block(i, (i * 37) % 900, (i * 91) % 1200, 60, 14)), started = performance.now()
  assert.equal(new Set(inReadingOrder(many).map((one) => one.id)).size, 400)
  assert.ok(performance.now() - started < 2000, 'a full page is put in order at once')
})
test('two columns under a long plain list are read one after the other, however long the list is', () => {
  const box = (id, x, y, width) => ({ id, x, y, width, height: 18, line: 18 })
  for (const rows of [150, 200, 1480]) {
    const under = [...Array.from({ length: 8 }, (_, i) => box(`L${i}`, 0, rows * 30 + i * 40, 250)), ...Array.from({ length: 6 }, (_, i) => box(`R${i}`, 320, rows * 30 + 13 + i * 52, 250))]
    const order = inReadingOrder([...Array.from({ length: rows }, (_, i) => box(`r${i}`, 0, i * 30, 600)), ...under]).map(({ id }) => id)
    assert.deepEqual(order.slice(rows), under.map(({ id }) => id), `after ${rows} rows`)
  }
})
test('a list of 1,500 notes in three columns is put in order in few steps, each a short one', () => {
  const list = Array.from({ length: 1500 }, (_, i) => ({ id: i, x: (i % 3) * 220, y: Math.floor(i / 3) * 120, width: 180, height: 80, line: 18 }))
  let steps = 0, out
  for (const work = readingSteps(list, { room: 20 }); ;) { const { done, value } = work.next(); if (done) { out = value; break } steps += 1; assert.ok(steps < 5000, 'one step for every run of rows was 125,000 of them: 17 seconds') }
  assert.ok(steps > 100)
  assert.deepEqual(out.map(({ id }) => id), list.map(({ id }) => id), 'read across, row after row')
})
