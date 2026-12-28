// Files attached to a message (server/chat-files): what a file is, told by what it holds, and the words and tables read out of
// it, from files made as Excel, Word, PowerPoint and a scanner write them (fixtures/chat-files/files.mjs).
// Run: node --import ./scripts/one-engine.mjs --test scripts/chat-files.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CHAT_FILE_ACCEPT, CHAT_FILE_LIMITS, cannotTake, chatFileIds, fileQuestion, likelyKind, mayBeTaken, shownName, tooMany } from '../web/app/imports/api/common/chat-files.mjs'
import { IMPORT_ACCEPT, IMPORT_PHOTO_EXTENSIONS } from '../web/app/imports/api/common/diagram-formats.mjs'
import { kindOfFile, needsNoAgent } from '../web/app/server/chat-files/kinds.mjs'
import { cutText, evenly, readFileWords, tableText } from '../web/app/server/chat-files/words.mjs'
import { XLSX_LIMITS, formatKind, shownNumber } from '../web/app/server/chat-files/xlsx.mjs'
import { readApart } from '../web/app/server/common/page-pool.mjs'
import { bomb, budget, docx, january, lockedOffice, numbersSheet, oldOffice, p, pdf, talk, xlsx, zipOf } from './fixtures/chat-files/files.mjs'

const text = (words) => Buffer.from(words, 'utf8')
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from([0, 0, 0, 0]), Buffer.from('IEND'), Buffer.alloc(4)])
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20)])
const refusal = (bytes, name) => {
  try { kindOfFile(bytes, name) } catch (error) { return { code: error.code, status: error.status, message: error.message } }
  return assert.fail(`${name} was taken`)
}
const kind = (bytes, name) => kindOfFile(bytes, name).kind

test('a file is what it holds, whatever it is called', () => {
  const taken = [
    [budget(), 'January events.docx', 'table'], [january(), 'numbers.xlsx', 'document'], [talk(), 'talk.pdf', 'slides'],
    [pdf(), 'scan.docx', 'document'], [PNG, 'notes.txt', 'picture'], [JPEG, 'photo.png', 'picture'],
    [text('<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h1"/></svg>'), 'logo.txt', 'drawing'],
    [text('Item,Cost\nFlour,3\nSugar,2\n'), 'costs', 'table'], [text('Item;Cost\nFlour;3,50\n'), 'costs.csv', 'table'], [text('just one column\nof words\n'), 'list.csv', 'table'],
    [text('Meeting notes, Monday\n\nWe talked about the fair, the hall, and the soup.'), 'minutes', 'document'],
    [text('# Plan\n\nThe steps:\n\n```mermaid\nflowchart LR\nA-->B\n```\n'), 'plan.md', 'document'],
    [text('flowchart LR\nA-->B\n'), 'plan.txt', 'diagram'], [text('digraph g { a -> b }'), 'x', 'diagram'],
    [text('{"type":"excalidraw","elements":[]}'), 'drawing.json', 'diagram'],
  ]
  for (const [bytes, name, is] of taken) assert.equal(kind(bytes, name), is, name)
  assert.deepEqual([kindOfFile(PNG, 'a').type, kindOfFile(january(), 'a').ext, kindOfFile(pdf({ pages: 3 }), 'a').pages], ['image/png', 'docx', 3])
})

test('what cannot be read is said in one line, with what to do', () => {
  assert.deepEqual(refusal(pdf({ locked: true }), 'contract.pdf'), { code: 'file-locked', status: 422, message: '"contract.pdf" is locked with a password. Save a copy without one, then attach that.' })
  assert.equal(refusal(lockedOffice(), 'pay.xlsx').code, 'file-locked')
  assert.deepEqual(refusal(oldOffice(), 'old.xls'), { code: 'file-kind', status: 415, message: 'Slatebox can\'t read "old.xls". Save it as Excel (.xlsx) or CSV, then attach that.' })
  assert.deepEqual(refusal(Buffer.alloc(0), 'notes.docx'), { code: 'file-broken', status: 422, message: '"notes.docx" can\'t be opened. It may be damaged.' })
  assert.equal(refusal(text(' \n '), 'notes.txt').code, 'file-broken')
  assert.equal(refusal(january().subarray(0, 700), 'notes.docx').code, 'file-broken')
  assert.equal(refusal(zipOf({ 'Index/Document.iwa': 'x' }), 'minutes.pages').message, 'Slatebox can\'t read "minutes.pages". Save it as PDF or Word, then attach that.')
  assert.equal(refusal(zipOf({ 'Index/Document.iwa': 'x' }), 'costs.numbers').message, 'Slatebox can\'t read "costs.numbers". Save it as Excel (.xlsx) or CSV, then attach that.')
  assert.equal(refusal(zipOf({ mimetype: 'application/vnd.oasis.opendocument.spreadsheet', 'content.xml': '<x/>' }), 'costs').message, 'Slatebox can\'t read "costs". Save it as Excel (.xlsx) or CSV, then attach that.')
  assert.equal(refusal(zipOf({ 'notes.docx': january() }), 'backup.zip').message, 'Slatebox can\'t read "backup.zip".', 'no file inside a file')
  assert.equal(refusal(Buffer.from('\0\0\0\x18ftypheic\0\0\0\0mif1', 'latin1'), 'photo.heic').message, 'Slatebox can\'t read "photo.heic". Save it as PNG or JPG, then attach that.')
  assert.equal(refusal(Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0, 0, 1, 2]), 'program').message, 'Slatebox can\'t read "program".')
  assert.match(refusal(pdf({ pages: 212 }), 'year.pdf').message, /^"year.pdf" has 212 pages\. Slatebox reads up to 100 at a time: save the pages that matter/)
  assert.equal(cannotTake('big.pdf', 'file-size'), '"big.pdf" is too large to read (one file may have 20 MB). Save it with fewer pages or smaller pictures, then attach that.')
  assert.equal(cannotTake('January events.docx', 'file-gone'), 'I no longer have January events.docx. Attach it again.')
  assert.equal(cannotTake('photo.heic', 'not-sent'), '"photo.heic" didn\'t upload.')
})

test('an Excel file reads as a person sees it', () => {
  const { table, left } = readFileWords({ bytes: budget(), ext: 'xlsx' })
  assert.deepEqual(table.sheets, [
    { name: 'Budget', title: 'Bake sale 2027', columns: ['Area', 'Item', 'Day', 'Share', 'Cost'], more: 0, rows: [
      ['Kitchen', 'Flour & sugar', '2027-01-15', '12.5%', '€30.3'],
      ['Kitchen', 'Plates | cups', '2027-01-16 10:30', '50%', '€12'],
      ['Total', '', '', '', '€42.3'], // what the file stores: nothing is worked out, and no address in it is asked
    ] },
    { name: 'Helpers & hours', columns: ['Name', 'Hours', 'Paid'], rows: [['Mia', '25:30', 'TRUE']], more: 0 },
  ])
  assert.deepEqual(left, ['a hidden sheet'])
  assert.doesNotMatch(JSON.stringify(table), /secret|never this|WEBSERVICE/)
  const words = tableText(table)
  assert.match(words.text, /^Sheet "Budget": 3 rows under these columns \(above them: Bake sale 2027\)\nArea \| Item \| Day \| Share \| Cost\nKitchen \| Flour & sugar \| 2027-01-15 \| 12\.5% \| €30\.3\nKitchen \| Plates \/ cups/)
})

test('numbers keep the format their cell has', () => {
  const shown = (value, code, more) => shownNumber(value, formatKind(code), more)
  assert.deepEqual([shown('0.30000000000000004', ''), shown('1234567', '#,##0'), shown('0.075', '0%'), shown('-5', '"$"#,##0.00'), shown('5', '#,##0 "USD"')], ['0.3', '1234567', '8%', '-$5', 'USD 5'])
  assert.deepEqual([shown('1', 'yyyy-mm-dd'), shown('61', 'm/d/yy'), shown('0', 'd/m/yy', { from1904: true }), shown('0.5', 'h:mm AM/PM'), shown('45292', 'mmm-yy')], ['1900-01-01', '1900-03-01', '1904-01-01', '12:00', '2024-01-01'])
  assert.deepEqual([formatKind('[Red]0.0;[Blue]-0.0').kind, formatKind('0.00E+00').kind, formatKind('General').kind, formatKind('"day "0').kind], ['plain', 'plain', 'plain', 'plain'])
  assert.equal(shown('1e300', 'yyyy'), '1e+300')
})

test('a Word file keeps its headings, lists and tables', () => {
  const { text: words, left } = readFileWords({ bytes: january(), ext: 'docx' })
  assert.equal(words, ['# January events', 'Come <early> & bring a friend.', '- Soup', '', 'Day | Event | Place', 'January 9 | Parents evening | Hall', 'January 16, all day | | Gym'.replace('| |', '|  |'), '', 'Price: 5 dollars', 'In a box', 'After it', '', 'Notes:', 'Doors open at 6.'].join('\n'))
  assert.deepEqual(left, ['a picture in it'])
})

test('slides come in the order they are shown, with their notes', () => {
  const { text: words, left } = readFileWords({ bytes: talk(), ext: 'pptx' })
  assert.equal(words, 'Slide 1\nThe chess club\nSince 1998\nSpeaker notes: Thank the sponsors\n\nSlide 2\nNumbers\n\nYear | Members\n2026 | 412')
  assert.deepEqual(left, ['a hidden slide'])
})

test('a CSV in any of its shapes is a table', () => {
  const read = (bytes) => readFileWords({ bytes, ext: 'csv' }).table.sheets[0]
  assert.deepEqual(read(text('\ufeffItem,Note\r\n"Flour, white","he said ""two"""\r\n')), { name: '', columns: ['Item', 'Note'], rows: [['Flour, white', 'he said "two"']], more: 0 })
  assert.deepEqual(read(Buffer.from('Gr\xf6\xdfe;Preis\n5;3,50\n', 'latin1')).columns, ['Größe', 'Preis'])
  assert.deepEqual(read(Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from('Name\tDay\nMia\tMonday\n', 'utf16le')])).rows, [['Mia', 'Monday']])
  assert.equal(read(text('=cmd|calc,2\n=1+1,3\n')).rows[0][0], '=1+1', 'a formula is a word')
  const long = read(text(`a,b\n${'1,2\n'.repeat(5000)}`))
  assert.deepEqual([long.rows.length, long.more], [2000, 3000])
})

test('a file made to break a reader is refused, soon, and by its size where it is only large', () => {
  const started = Date.now()
  assert.equal(refusal(bomb({ honest: true }), 'a.docx').code, 'file-broken')
  assert.equal(readFileWords({ bytes: bomb(), ext: 'docx' }).refused, 'file-broken')
  // far more than a file may unpack to, at a rate a real one has
  const noise = Array.from({ length: 400_000 }, (_, i) => p(`word ${i * 7919 % 100_003}`)).join('')
  assert.equal(readFileWords({ bytes: docx(noise), ext: 'docx' }).refused, 'file-size')
  assert.equal(readFileWords({ bytes: docx('<w:p><w:r><w:t>cut'), ext: 'docx' }).empty, true)
  assert.equal(readFileWords({ bytes: zipOf({ 'word/document.xml': '<!DOCTYPE x [<!ENTITY a "aaaa">]><w:document>&a;</w:document>' }), ext: 'docx' }).refused, 'file-broken')
  // nested 100,000 deep: nothing here goes down with it
  const deep = Array.from({ length: 30_000 }, (_, i) => `<w:tbl a="${i * 7919 % 100_003}"><w:tr><w:tc>`).join('')
  assert.equal(readFileWords({ bytes: docx(`${deep}${p('deep')}${'</w:tc></w:tr></w:tbl>'.repeat(30_000)}`), ext: 'docx' }).text, 'deep')
  const wide = readFileWords({ bytes: xlsx([{ name: 'Wide', xml: numbersSheet(3, 500) }]), ext: 'xlsx' })
  assert.deepEqual([wide.table.sheets[0].columns.length, wide.left], [100, ['the columns of Wide after the first 100']])
  const many = readFileWords({ bytes: xlsx([{ name: 'One', xml: numbersSheet(25_000, 10) }, { name: 'Two', xml: numbersSheet(3, 3) }]), ext: 'xlsx' })
  assert.equal(many.table.sheets.length, 1)
  assert.equal(many.table.sheets[0].rows.length, 2000)
  assert.deepEqual(many.left, ['the rows of One after row 20,000', 'the sheet Two'])
  // one text of 2,000 letters in 190,000 cells is 380 MB as the cells hold it
  const same = `<sheetData>${Array.from({ length: 1900 }, (_, r) => `<row r="${r + 1}">${'<c t="s"><v>0</v></c>'.repeat(100)}</row>`).join('')}</sheetData>`
  const echoed = readFileWords({ bytes: xlsx([{ name: 'Echo', xml: same }], { shared: [`<si><t>${'x'.repeat(2000)}</t></si>`] }), ext: 'xlsx' })
  assert.ok(echoed.refused === 'file-broken' || JSON.stringify(echoed).length < 5_000_000)
  const sheets = readFileWords({ bytes: xlsx(Array.from({ length: 25 }, (_, i) => ({ name: `S${i}`, xml: numbersSheet(2, 2) }))), ext: 'xlsx' })
  assert.deepEqual([sheets.table.sheets.length, sheets.left], [20, ['the sheets after the first 20 of 25']])
  assert.ok(Date.now() - started < 30_000)
})

test('reading takes the time its length says', () => {
  const time = (n) => { const bytes = docx(`${p('a "quoted" word')}`.repeat(n)); const at = performance.now(); readFileWords({ bytes, ext: 'docx' }); return performance.now() - at }
  time(2000)
  const [small, large] = [Math.min(time(5000), time(5000), time(5000)), Math.min(time(40_000), time(40_000))]
  assert.ok(large < small * 40 + 100, `${small} ms, then ${large} ms for eight times as much`)
})

test('spaces and line ends are put right', () => {
  const time = (text) => { const at = performance.now(); assert.equal(readFileWords({ bytes: Buffer.from(text), ext: 'txt' }).refused, undefined); return performance.now() - at }
  time('warm')
  for (const gap of [' '.repeat(400_000), '\t '.repeat(200_000), ' \n'.repeat(200_000)]) assert.ok(time(`Soup${gap}bread${gap}`) < 500)
  assert.equal(readFileWords({ bytes: Buffer.from('Soup  \t\r\n  bread \nTea   '), ext: 'txt' }).text, 'Soup\n  bread\nTea')
})

test('merged cells in many sheets', () => {
  const long = 'w'.repeat(2000)
  const cell = (ref, text) => `<c r="${ref}" t="inlineStr"><is><t>${text}</t></is></c>`
  const sheet = `<sheetData>${Array.from({ length: 200 }, (_, i) => `<row r="${i + 1}">${cell(`A${i + 1}`, 'x')}${i ? '' : cell('B1', long)}</row>`).join('')}</sheetData><mergeCells count="1"><mergeCell ref="B1:CV200"/></mergeCells>`
  const { table } = readFileWords({ bytes: xlsx(Array.from({ length: 20 }, (_, i) => ({ name: `S${i}`, xml: sheet }))), ext: 'xlsx' })
  const held = table.sheets.reduce((sum, { columns, rows }) => sum + [columns, ...rows].flat().reduce((all, text) => all + text.length, 0), 0)
  assert.ok(held <= XLSX_LIMITS.chars, `${held} characters`)
  assert.equal(table.sheets.length, 20, 'and none is pushed out by the words another repeats')
})

test('hidden rows and columns are left out like a hidden sheet, and said', () => {
  const row = (r, cells, attrs = '') => `<row r="${r}"${attrs}>${cells.map((text, i) => `<c r="${'ABCD'[i]}${r}" t="inlineStr"><is><t>${text}</t></is></c>`).join('')}</row>`
  const read = (cols, ...rows) => readFileWords({ bytes: xlsx([{ name: 'Staff', xml: `${cols}<sheetData>${rows.join('')}</sheetData>` }]), ext: 'xlsx' })
  const some = read('<cols><col min="1" max="1" width="9"/><col min="3" max="3" width="9" hidden="1"/></cols>', row(1, ['Name', 'Role', 'Pay', 'Day']), row(2, ['Mia', 'Cook', '900', 'Monday']), row(3, ['Leo', 'Host', '800', 'Friday'], ' hidden="1"'))
  assert.deepEqual(some.table.sheets[0].columns, ['Name', 'Role', 'Day'])
  assert.deepEqual(some.table.sheets[0].rows, [['Mia', 'Cook', 'Monday']])
  assert.deepEqual(some.left, ['a hidden row of Staff', 'a hidden column of Staff'])
  // a row of no height and a column of no width are as hidden; an empty hidden one is not worth a word
  const thin = read('<cols><col min="4" max="16384" width="0" customWidth="1"/></cols>', row(1, ['Name', 'Role', 'Pay', 'Day']), row(2, ['Leo', 'Host', '800', 'Friday'], ' ht="0" customHeight="1"'), row(3, ['Mia', 'Cook', '900', 'Monday']), '<row r="4" hidden="1"/>')
  assert.deepEqual([thin.table.sheets[0].columns, thin.table.sheets[0].rows, thin.left], [['Name', 'Role', 'Pay'], [['Mia', 'Cook', '900']], ['a hidden row of Staff', 'a hidden column of Staff']])
})

test('a diagram is read for its words apart from the app\'s own thread too', async () => {
  const mermaid = await readApart('attachment', { bytes: Buffer.from('flowchart LR\nA[Start]-->B[End]\n'), ext: 'mmd', format: 'mermaid', name: 'a.mmd' })
  assert.deepEqual(mermaid, { text: 'flowchart LR\nA[Start]-->B[End]', left: [] })
  const scene = JSON.stringify({ type: 'excalidraw', elements: [{ id: 'a', type: 'rectangle', x: 0, y: 0, width: 100, height: 50 }, { id: 't', type: 'text', x: 0, y: 0, width: 50, height: 20, text: 'Intake', containerId: 'a' }] })
  assert.match((await readApart('attachment', { bytes: Buffer.from(scene), ext: 'excalidraw', format: 'excalidraw', name: 'a' })).text, /- Intake/)
  assert.deepEqual(await readApart('attachment', { bytes: Buffer.from('{"type":"excalidraw","elements":7'), ext: 'excalidraw', format: 'excalidraw', name: 'a' }), { refused: 'file-broken' })
})

test('files are read apart from the app\'s own thread, and one that breaks says so there too', async () => {
  const read = await readApart('attachment', { bytes: budget(), ext: 'xlsx' })
  assert.equal(read.table.sheets[0].rows[0][2], '2027-01-15')
  assert.deepEqual(await readApart('attachment', { bytes: Buffer.from('PK no zip at all, though it says so'), ext: 'docx' }), { refused: 'file-broken' })
})

test('what goes to the agent is cut evenly, at whole rows and words, and said', () => {
  assert.deepEqual(evenly([10, 500, 500], 610), [10, 300, 300])
  assert.deepEqual(evenly([100, 100], 1000), [100, 100])
  const cut = cutText('one two three '.repeat(100), 200)
  assert.ok(cut.text.length <= 200 && /(?:one|two|three)$/.test(cut.text))
  assert.deepEqual(cut.left, ['everything after the first 14% of it'])
  const table = { sheets: [{ name: 'Big', columns: ['a', 'b'], rows: Array.from({ length: 500 }, (_, i) => [String(i), 'x']), more: 20 }] }
  const { text: words, left } = tableText(table, 1000)
  assert.ok(words.length <= 1000 && words.startsWith('Sheet "Big": 520 rows'))
  assert.match(left[0], /^the rows after the first \d+ of Big$/)
  assert.equal(Number(/first (\d+)/.exec(left[0])[1]), words.split('\n').length - 2)
  const two = tableText({ sheets: [{ name: 'Small', columns: ['a'], rows: [['1']] }, table.sheets[0]] }, 1000)
  assert.ok(two.text.startsWith('Sheet "Small": 1 row under these columns\na\n1\n\nSheet "Big"'), 'what a small sheet leaves goes to the large one')
})

test('a file with no words: Slatebox asks, with answers that fit it', () => {
  assert.deepEqual(fileQuestion([{ name: 'January events.docx', kind: 'document' }]), { ask: 'What should I do with January events.docx?', answers: ['Put its main points on the slate', 'Turn it into a flow', 'Make a presentation of it'].map((words) => ({ label: words, message: words })) })
  assert.equal(fileQuestion([{ name: 'a', kind: 'picture' }, { name: 'b', kind: 'table' }, { name: 'c', kind: 'svg' }]).ask, 'What should I do with these 3 files?')
  assert.equal(fileQuestion([]), null)
  for (const is of ['table', 'slides', 'picture', 'drawing', 'diagram']) assert.ok(fileQuestion([{ name: 'x', kind: is }]).answers.length >= 2, is)
  assert.doesNotMatch(JSON.stringify(fileQuestion([{ name: 'x', kind: 'slides' }])), /\btalk\b|\bAI\b/)
  const labels = (files, more) => fileQuestion(files, more).answers.map(({ label }) => label)
  assert.deepEqual([labels([{ name: 'a.xlsx' }]).at(-1), labels([{ name: 'a.xlsx' }], { charts: true }).at(-1)], ['Make a plan from it', 'Show it as a chart'])
  assert.deepEqual(labels([{ name: 'a.docx' }, { name: 'b.pdf' }]), ['Put their main points on the slate', 'Turn them into a flow', 'Make a presentation of them'])
  assert.deepEqual(labels([{ name: 'a.docx' }, { name: 'b.png' }]), ['Use them together', 'Put them on the slate'])
  assert.deepEqual(['a.HEIC', 'b.drawio.png', 'c.csv', 'd.pptx', 'e.svg', 'f.md', 'g', 'h.vsdx'].map(likelyKind), ['picture', 'diagram', 'table', 'slides', 'drawing', 'document', 'document', 'diagram'])
  assert.deepEqual(['a.pages', 'b.zip', 'c.XLSX', 'noending', 'd.vsd'].map(mayBeTaken), [false, false, true, true, false])
})

test('the paperclip offers everything that is read, and a message names its files in one way', () => {
  for (const ending of ['.png', '.jpg', '.gif', '.webp', '.heic', '.svg', '.pdf', '.docx', '.xlsx', '.csv', '.pptx', '.txt', '.md', '.drawio', '.vsdx', '.excalidraw', '.mmd']) assert.ok(CHAT_FILE_ACCEPT.includes(ending), ending)
  assert.ok([...IMPORT_ACCEPT, ...IMPORT_PHOTO_EXTENSIONS].every((ending) => CHAT_FILE_ACCEPT.includes(ending) || ['.vsd', '.vdx'].includes(ending)))
  const id = `att_${'a'.repeat(24)}`
  assert.deepEqual([chatFileIds(undefined), chatFileIds([id, id])], [[], [id]])
  for (const wrong of ['x', [1], ['att_short'], Array(CHAT_FILE_LIMITS.files + 1).fill(id), [{ $ne: null }], { length: 1 }]) assert.equal(chatFileIds(wrong), null)
  assert.equal(tooMany(3), 'Up to 10 files go with one message. The last 3 were left out.')
  assert.equal(shownName('C:\\Users\\mia\\January\n events\u202e.docx'), 'January events .docx')
  const long = shownName(`${'x'.repeat(300)}.docx`)
  assert.ok(long.length <= 120 && long.endsWith('….docx'))
  assert.deepEqual(['a.png', 'b.drawio', 'c.docx', 'd.csv', 'e.pdf', 'f.md', 'g'].map((name) => needsNoAgent(name)), [true, true, false, false, false, false, false])
})
