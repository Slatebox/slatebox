// The unseen words of a PDF give a name back exactly as it was typed, in every script, to copy, search and hear:
//   - every letter is there by itself, in the order the page holds it, for a certificate, a sign-off paper and an export alike
//   - words read from the right lie as such a page holds them; Latin words and numbers among them stay as they are
//   - read back by poppler (pdftotext), where this machine has it. Apple's reader was asked by hand (2026-12-27): every
//     name of NAMES the same as here; 2026-12-28 every line of LINES, but for the bracket in "Course: דנה (כהן)"
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { asLaid, toldInBoth, wordWriter } from '../web/app/imports/api/common/pdf-words.mjs'
import { readPdf } from './pdf-words-read.mjs'

const lib = createRequire(new URL('../web/app/package.json', import.meta.url))('pdf-lib')
export const NAMES = ['Maya Okafor', 'Zoë Łukasz-Nguyễn', 'Александр Пушкин', 'Ελένη Παππά', '山田 花子', '王小明', '山田 はなこ', '김하늘', 'فاطمة الزهراء', 'דנה כהן', 'प्रिया शर्मा', 'क्षितिज त्रिपाठी',
  'สมชาย ใจดี', 'নীলাঞ্জনা', 'தமிழ்ச்செல்வி', '👩‍🔬 Ana 🎓', '𠮷野家', 'דנה Cohen Levi', 'דנה כהן Levi 7', 'Bob Lee דנה', 'Ann (דנה) Lee', 'דנה (כהן) Lee', 'فاطمة Ann Smith (Oslo)', 'Dr. فاطمة Smith', 'דנה Cohen 2026', 'أحمد 12/03']
// With vowel marks, and emoji of several signs.
const MARKED = ['مُحَمَّد', 'بِسْمِ اللَّهِ', 'مرحبًا بِكُم فِي الدَّرْس', 'שָׁלוֹם יְלָדִים', 'בְּרֵאשִׁית בָּרָא', 'ދިވެހި', 'ܫܠܳܡܳܐ', 'Dr. שָׁלוֹם Lee', 'بِسْمِ 12/03', 'שלום 👩‍🔬 👍🏽 ילד'].map((name) => name.normalize('NFC'))

// Signs, brackets, quotes, numbers and Latin names among words read from the right, and the other way round.
const LATIN = Array.from('abcdef', (one) => `A page with many Latin words, as a certificate is one (${one})`)
const HEBREW = Array.from('אבגדהו', (one) => `זה עמוד עם הרבה מילים בעברית כמו לוח של כיתה (${one})`)
const LINES = ['שלום לכולם, ברוכים הבאים.', 'מה שלומך?', 'مرحبا بكم، كيف حالكم؟', 'הנה הרשימה: לחם, חלב, ביצים.', '(הערה) חשובה!', 'قال: "نعم"', '(דנה כהן)', 'דנה (כהן)', '"שלום" אמר', 'دانا؛ أحمد', 'בית-ספר', 'דנה כהן, מנהלת', 'שיעור 12, יום חמישי', 'טלפון 054-123-4567', 'עמודים 5-7, 12-14',
  'פגישה ב-10:30, חדר 4', 'السعر (25) دولار', 'סה"כ 100%', 'גרסה 2.5: חדש!', 'عدد ١٢، نعم', 'דנה, Maya וגם יוסי', 'הקורס של Maya Lee, שיעור ראשון', 'אנחנו ב-Slatebox!', 'مع Bob Lee، اليوم', 'קורס (React) למתחילים', 'مُحَمَّد، بِسْمِ!', 'כל הכבוד 👍🏽',
  'Meeting with דנה כהן, today', 'Course: דנה (כהן)', 'Dr. דנה, Lee', '"דנה" Lee', 'Lee (דנה)'].map((line) => line.normalize('NFC'))

test('words read from the right lie as a page holds them, and signs, numbers and other words where a reader sees them', () => {
  const laid = { Ana: 'Ana', דנה: 'הנד', 'Dr. דנה Lee': 'Dr. הנד Lee', 'דנה 12/03': '12/03 הנד', 'דנה Lee כהן': 'ןהכ Lee הנד', 'דנה Cohen Levi': 'Cohen Levi הנד', 'דנה Cohen 2026': 'Cohen 2026 הנד',
    'שלום, דנה.': '.הנד ,םולש', 'של Maya Lee, דנה': 'הנד ,Maya Lee לש', 'שיעור 12, יום': 'םוי ,12 רועיש', 'סה"כ 100%': '100% כ"הס', 'עדכון 5-7': '5-7 ןוכדע', 'טלפון 054-123-4567.': '.054-123-4567 ןופלט', 'Hi דנה, you': 'Hi הנד, you', 'Lee (דנה)': 'Lee (הנד)\u200e' }
  for (const [text, line] of Object.entries(laid)) assert.equal(asLaid(text), line, text)
  assert.deepEqual(['לכולם,', 'Lee,'].map((word) => asLaid(word, true)), [',םלוכל', ',Lee'], 'a word of a line read from the right')
  assert.equal(asLaid('דנה,', false), 'הנד,\u200e', 'and of one read from the left')
  assert.deepEqual(['Ana 7', 'דנה כהן', 'Dr. דנה Lee', 'Lee דנה', 'דנה 12/03', 'שלום, דנה'].map((text) => toldInBoth(text)), [null, null, 'Dr. הנד\u200e Lee', 'Lee הנד', 'הנד\u200e 12/03', 'םולש\u200e, הנד'])
})
test('a vowel mark and the signs of one emoji are laid sign by sign, as readers turn them back', () => {
  assert.deepEqual(['بِسْمِ', 'שָׁל', 'ד 👍🏽 ד'].map((text) => Array.from(asLaid(text))), [['ِ', 'م', 'ْ', 'س', 'ِ', 'ب'], Array.from('שָׁל').reverse(), ['ד', ' ', '🏽', '👍', ' ', 'ד']])
  // (a stretch that lies with a mark first says before it, to poppler, that it is read from the right)
  assert.deepEqual(['بِسْمِ', 'بِسْم', 'بِ 7'].map((text) => toldInBoth(text)), ['\u200f' + Array.from('بِسْمِ').reverse().join(''), null, '\u200f' + 'ِب' + '\u200e 7'])
})

test('a line that comes word by word, as an export hands it over, is read back as it was written', async (t) => {
  if (spawnSync('pdftotext', ['-v']).error) return t.skip('no pdftotext on this machine')
  // (the runs as they lie, from the left; the picture draws a line from the left, also one of such words)
  const lines = { 'שלום לכולם, ברוכים.': ['ברוכים.', ' ', 'לכולם,', ' ', 'שלום'], 'שיעור 12, יום 👍🏽': ['👍🏽', ' ', 'יום', ' ', '12,', ' ', 'שיעור'], 'Meeting with דנה כהן, today': ['Meeting', ' ', 'with', ' ', 'כהן,', ' ', 'דנה', ' ', 'today'], 'דנה, Maya וגם יוסי': ['דנה,', ' ', 'Maya', ' ', 'יוסי', ' ', 'וגם'], 'Hello דנה, welcome!': ['Hello', ' ', 'דנה,', ' ', 'welcome!'] }
  for (const beside of [LATIN, HEBREW]) {
    const pdf = await lib.PDFDocument.create(), page = pdf.addPage([612, 1000]), words = wordWriter(lib, pdf), runs = []
    for (const [i, line] of [...Object.values(lines), ...beside.map((one) => (beside === HEBREW ? one.split(/( )/).reverse() : one.split(/( )/)))].entries()) {
      let x = 54
      for (const text of line) { const width = Array.from(text).length * 7; runs.push({ text, x, y: 40 + i * 34, width, height: 18, size: 14 }); x += width }
    }
    words.page(page, 1000, { words: runs }); words.end()
    const file = await pdf.save(), read = spawnSync('pdftotext', ['-layout', '-', '-'], { input: file }).stdout.toString().replace(/[\u200e\u200f\u202a-\u202e]/g, '').split('\n').map((line) => line.trim()).filter(Boolean)
    assert.deepEqual(read, [...Object.keys(lines), ...beside])
    // Apple's reader goes by the letters as they lie: the signs of a word are on the side its line has them.
    const held = (await readPdf(file))[0].runs, said = (n) => held.filter(({ line }) => line === held[0].line + n).map(({ text }) => text).join('')
    assert.deepEqual([0, 1, 2, 4].map(said), ['.םיכורב ,םלוכל םולש', '🏽👍 םוי ,12 רועיש', 'Meeting with ןהכ הנד, today', 'Hello הנד, welcome!'])
  }
})

test('much text with marks, signs and numbers among words read from the right is laid at once', () => {
  const began = performance.now()
  for (const part of ['\u0301', ' (', '7', '\u07a6', ' x', ')', '(x)', '%', '.']) for (const text of ['ד' + part.repeat(50_000), ('ד' + part).repeat(20_000), 'שָׁ'.repeat(5000) + part, `${'שָׁלוֹם '.repeat(2000)}${part}, Lee`]) { asLaid(text); asLaid(text, false); toldInBoth(text); toldInBoth(text, true) }
  assert.ok(performance.now() - began < 4000, `${Math.round(performance.now() - began)} ms`)
})

test('a name read back from a PDF is the name that was typed', async (t) => {
  if (spawnSync('pdftotext', ['-v']).error) return t.skip('no pdftotext on this machine')
  // (on a page of mostly Latin words, as a certificate is, and on one of mostly their own)
  for (const names of [NAMES, [...MARKED, ...LATIN], MARKED, ...[0, 8, 16, 24].flatMap((from) => [[...LINES.slice(from, from + 8), ...LATIN], [...LINES.slice(from, from + 8), ...HEBREW]])]) {
    const pdf = await lib.PDFDocument.create(), page = pdf.addPage([612, 1000]), words = wordWriter(lib, pdf)
    words.page(page, 1000, { words: names.map((text, i) => ({ text, x: 54, y: 40 + i * 34, width: [...text].length * 8, height: 18, size: 14 })) })
    words.end()
    const read = spawnSync('pdftotext', ['-layout', '-', '-'], { input: await pdf.save() }).stdout.toString().replace(/[\u200e\u200f\u202a-\u202e]/g, '')
    assert.deepEqual(read.split('\n').map((line) => line.trim()).filter(Boolean), names)
  }
})
