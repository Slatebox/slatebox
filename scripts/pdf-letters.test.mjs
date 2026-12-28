// The unseen words of a PDF give a name back exactly as it was typed, in every script, to copy, search and hear:
//   - every letter is there by itself, in the order the page holds it, for a certificate, a sign-off paper and an export alike
//   - words read from the right lie as such a page holds them; Latin words and numbers among them stay as they are
//   - read back by poppler (pdftotext), where this machine has it. Apple's reader was asked by hand (2026-12-27): every
//     name of NAMES the same as here, but for the order in "Bob Lee דנה" and a bracket at the end of "فاطمة Ann Smith (Oslo)"
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { asLaid, fromTheRight, toldInBoth, wordWriter } from '../web/app/imports/api/common/pdf-words.mjs'

const lib = createRequire(new URL('../web/app/package.json', import.meta.url))('pdf-lib')
export const NAMES = ['Maya Okafor', 'Zoë Łukasz-Nguyễn', 'Александр Пушкин', 'Ελένη Παππά', '山田 花子', '王小明', '山田 はなこ', '김하늘', 'فاطمة الزهراء', 'דנה כהן', 'प्रिया शर्मा', 'क्षितिज त्रिपाठी',
  'สมชาย ใจดี', 'নীলাঞ্জনা', 'தமிழ்ச்செல்வி', '👩‍🔬 Ana 🎓', '𠮷野家', 'דנה Cohen Levi', 'דנה כהן Levi 7', 'Bob Lee דנה', 'Ann (דנה) Lee', 'דנה (כהן) Lee', 'فاطمة Ann Smith (Oslo)', 'Dr. فاطمة Smith', 'דנה Cohen 2026', 'أحمد 12/03']

test('words read from the right lie as a page holds them, those around them as they are', () => {
  assert.deepEqual(['Ana', 'דנה', 'Dr. דנה Lee', 'דנה 12/03', 'דנה Lee כהן'].map(asLaid), ['Ana', 'הנד', 'Dr. הנד Lee', '12/03 הנד', 'הנד Lee ןהכ'])
  assert.deepEqual(['Ana', 'דנה כהן', 'Dr. דנה Lee', 'דנה Cohen Levi', 'דנה Cohen 2026'].map(fromTheRight), [null, null, null, 'Cohen Levi הנד', '2026 Cohen הנד'])
  assert.deepEqual(['Ana 7', 'דנה כהן', 'Dr. דנה Lee', 'Lee דנה', 'דנה 12/03'].map(toldInBoth), [null, null, 'Dr. הנד\u200e Lee', 'Lee הנד', 'הנד\u200e 12/03'])
})

test('much text with marks, signs and numbers among words read from the right is laid at once', () => {
  const began = performance.now()
  for (const part of ['\u0301', ' (', '7', '\u07a6', ' x']) for (const text of ['ד' + part.repeat(50_000), ('ד' + part).repeat(20_000)]) { asLaid(text); fromTheRight(text); toldInBoth(text) }
  assert.ok(performance.now() - began < 4000, `${Math.round(performance.now() - began)} ms`)
})

test('a name read back from a PDF is the name that was typed', async (t) => {
  if (spawnSync('pdftotext', ['-v']).error) return t.skip('no pdftotext on this machine')
  const pdf = await lib.PDFDocument.create(), page = pdf.addPage([612, 1000]), words = wordWriter(lib, pdf)
  words.page(page, 1000, { words: NAMES.map((text, i) => ({ text, x: 54, y: 40 + i * 34, width: [...text].length * 8, height: 18, size: 14 })) })
  words.end()
  const read = spawnSync('pdftotext', ['-layout', '-', '-'], { input: await pdf.save() }).stdout.toString().replace(/[\u200e\u200f\u202a-\u202e]/g, '')
  assert.deepEqual(read.split('\n').map((line) => line.trim()).filter(Boolean), NAMES)
})
