// How far a letter's ink may reach past its word's box (page-words.mjs reachOf): asked of every letter of every font the app serves, as a letter that
// reaches further than we think would be taken away with the one that covers it, and seem to be seen.
// Run: node --test scripts/words-reach.test.mjs
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { reachOf } from '../web/app/imports/api/common/design/page-words.mjs'

const fontkit = createRequire(new URL('../web/app/package.json', import.meta.url))('fontkit'), root = fileURLToPath(new URL('../web/app/public/fonts/', import.meta.url))
const files = readdirSync(root, { recursive: true }).filter((name) => /\.(woff2?|ttf)$/.test(name))

test('no letter of a font we have reaches further past its box than is allowed for', () => {
  const past = []
  let looked = 0
  for (const name of files) {
    const font = fontkit.create(readFileSync(root + name)), em = font.unitsPerEm, family = name.split('/').at(-2).replaceAll('-', ' ')
    for (const code of font.characterSet) {
      const text = String.fromCodePoint(code)
      if (code < 33 || /[\p{M}\p{Cf}]/u.test(text)) continue
      const glyph = font.glyphForCodePoint(code), { minX, maxX, minY, maxY } = glyph.bbox
      if (!Number.isFinite(minX) || !(maxX > minX)) continue
      looked += 1
      const far = Math.max(maxY / em - 1, -minY / em - 0.25, -minX / em, (maxX - glyph.advanceWidth) / em)
      if (far > reachOf({ text, family })) past.push(`${name} ${text} ${far.toFixed(2)}`)
    }
  }
  assert.ok(looked > 20_000, `${looked} letters`)
  assert.deepEqual(past, [])
})
test('signs heaped on one letter reach further the more they are, and a word whose place nobody knows may be anywhere near', () => {
  const heaped = (count) => reachOf({ text: `a${'\u0301'.repeat(count)}` })
  assert.ok(heaped(8) > heaped(3) && heaped(3) > heaped(1) && heaped(1) > reachOf({ text: 'a' }))
  assert.ok(reachOf({ text: 'a', lost: true }) > 3)
})
