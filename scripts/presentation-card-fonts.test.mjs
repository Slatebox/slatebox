// web/app/server/methods/presentationCard.mjs draws share-card titles and slate PNG export labels
// (slate-export-svg.mjs) as paths with opentype.js in bundled @fontsource faces. opentype.js 2.0.1
// (Dependabot #110) threw "substitutionType : 62 ... is not yet supported" on the condensed black face
// (roboto-condensed 900, the Anton stand-in) for any text; 2.0.2 reads it. Every face the card maps to
// must draw a real <path> (never the <text> fallback) for plain, punctuated and accented lines.
import assert from 'node:assert/strict'
import test from 'node:test'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const { ogCardLacks, ogCardText, ogCardMeasure } = await import(join(root, 'web/app/server/methods/presentationCard.mjs'))

// Each style family the card maps (FACES), plus an unmapped one (the Roboto fallback), bold and regular.
const FAMILIES = ['Anton', 'Inter', 'Space Grotesk', 'IBM Plex Mono', 'Fraunces', 'Abril Fatface', 'Caveat', 'PT Sans', 'Roboto']
const LINES = ['How a breach happens', 'Q3 plan: 12 steps, fig. 2 (draft) & next', 'Café façade, naïve résumé']

for (const family of FAMILIES) {
  for (const weight of ['bold', 'normal']) {
    test(`${family} ${weight}: every line draws as a path`, () => {
      for (const text of LINES) {
        const out = ogCardText({ text, x: 10, y: 60, size: 48, family, weight, fill: '#000' })
        assert.match(out, /^<path d="M[^"]{200,}" fill="#000" opacity="1"\/>$/, `${family} ${weight}: ${text}`)
        assert.doesNotMatch(out, /NaN|undefined/)
        const width = ogCardMeasure({ text, size: 48, family, weight })
        assert.ok(width > text.length * 48 * 0.2 && width < text.length * 48, `${family} ${weight} width ${width}`)
      }
    })
  }
}

test('Polish, Greek, Cyrillic and Vietnamese letters are drawn from the same face, and measured as drawn', () => {
  for (const text of ['Łódź, Żółć', 'Привіт, Їжак', 'Tiếng Việt', 'cafe\u0301 Z\u0301']) for (const family of ['Anton', 'Roboto']) {
    const at = (x) => ogCardText({ text, x, y: 60, size: 48, family, weight: 'bold', fill: '#000' })
    assert.match(at(10), /^<path d="M[^"]{200,}" fill="#000" opacity="1"\/>$/, `${family}: ${text}`)
    assert.doesNotMatch(at(10), /NaN|undefined/)
    // the outline ends about where the measure says
    const xs = [...at(0).matchAll(/([ML])(-?[\d.]+)/g)].map((m) => Number(m[2]))
    const width = ogCardMeasure({ text, size: 48, family, weight: 'bold' })
    assert.ok(Math.abs(Math.max(...xs) - width) < 8, `${family}: ${text}: ${Math.max(...xs)} for ${width}`)
    assert.deepEqual(ogCardLacks(text, family, 'bold'), [])
  }
  assert.match(ogCardText({ text: 'Ελληνικά', x: 0, y: 60, size: 48, family: 'Roboto', fill: '#000' }), /^<path /)
  // a character composed of two is the same picture as the one letter
  assert.equal(ogCardText({ text: 'cafe\u0301', x: 0, y: 9, size: 9, family: 'Roboto', fill: '#000' }), ogCardText({ text: 'café', x: 0, y: 9, size: 9, family: 'Roboto', fill: '#000' }))
})

test('a line with letters no face of ours holds is text for the server\'s own fonts, never empty boxes', () => {
  const line = (text, o = {}) => ogCardText({ text, x: 10, y: 60, size: 48, family: 'Anton', weight: 'bold', fill: '#000', ...o })
  assert.equal(line('产品路线图'), '<text x="10" y="60" font-family="&#39;Roboto Condensed&#39;, sans-serif" font-weight="900" font-size="48" xml:lang="zh-Hans" fill="#000" opacity="1">产品路线图</text>')
  for (const text of ['خطة الإطلاق', 'Done ★']) assert.ok(line(text).endsWith(`>${text}</text>`), text)
  // an emoji alone is text, in its place among the words' outlines
  assert.match(line('Ship 🚀 it'), /^<path d="M[^<]*"\/><text x="[\d.]+" y="60" text-anchor="middle" [^<]*>🚀<\/text>$/)
  assert.match(line('🚀'), /^<text x="38.8" [^<]*>🚀<\/text>$/)
  assert.match(line('a\u0007<b> 计\ud83d'), />a&lt;b&gt; 计</, 'cleaned: a sign XML forbids would fail the whole picture')
  assert.match(ogCardText({ text: 'Two\nlines', x: 0, y: 9, size: 9, family: 'Roboto', fill: '#000' }), /^<path /, 'a line break in a label is a space')
  // set by the side it is aligned to
  assert.match(line('计', { align: 'middle', width: 40 }), /^<text x="30" y="60" text-anchor="middle" /)
  assert.match(line('计', { align: 'right', width: 40, room: 90 }), /^<text x="50" y="60" text-anchor="end" .* data-room="90">/)
  assert.match(line('東京', { around: 'ja' }), / xml:lang="ja" /)
  assert.deepEqual(ogCardLacks('Ship 🚀 ★ 🚀 計', 'Roboto'), ['🚀', '★', '計'])
  // Measured too: Chinese is about as wide as it is tall.
  const wide = ogCardMeasure({ text: '产品路线图', size: 48, family: 'Anton', weight: 'bold' })
  assert.ok(wide > 5 * 48 * 0.95 && wide < 5 * 48 * 1.05, `${wide}`)
})

test('a long line in any script is measured in step with its length', () => {
  const start = performance.now()
  for (const letters of ['Привіт', '日本語', 'مرحبا', 'Go🚀👩‍💻']) ogCardMeasure({ text: letters.repeat(6000), size: 20, family: 'Roboto' })
  assert.ok(performance.now() - start < 3000, `${performance.now() - start}`)
})

test('the measure grows with the text and the size', () => {
  const short = ogCardMeasure({ text: 'Plan', size: 48, family: 'Anton', weight: 'bold' })
  assert.ok(ogCardMeasure({ text: 'Plan ahead', size: 48, family: 'Anton', weight: 'bold' }) > short)
  assert.equal(ogCardMeasure({ text: 'Plan', size: 96, family: 'Anton', weight: 'bold' }).toFixed(3), (short * 2).toFixed(3))
})

test('a line measured letter by letter is as wide as the font library says; one of 30,000 letters takes no time', async () => {
  const { createRequire } = await import('node:module')
  const { readFileSync } = await import('node:fs')
  const opentype = createRequire(join(root, 'web/app/package.json'))('opentype.js')
  const file = readFileSync(join(root, 'web/app/node_modules/@fontsource/roboto/files/roboto-latin-900-normal.woff')) // (Inter's stand-in)
  const font = opentype.parse(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength))
  for (const text of [...LINES, 'AVAST To Wo. Ty', 'office fjord fluffy', 'a', ' ', '1,234.50 / 99%']) for (const size of [9, 13.5, 48])
    assert.equal(ogCardMeasure({ text, size, family: 'Inter', weight: 'bold' }), font.getAdvanceWidth(text, size), text)
  const started = performance.now()
  assert.ok(ogCardMeasure({ text: 'AVx/'.repeat(7500), size: 16, family: 'Inter' }) > 100000)
  assert.ok(performance.now() - started < 1000, `${Math.round(performance.now() - started)} ms`)
})
