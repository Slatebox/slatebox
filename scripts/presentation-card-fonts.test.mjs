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
const { ogCardText, ogCardMeasure } = await import(join(root, 'web/app/server/methods/presentationCard.mjs'))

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

test('the measure grows with the text and the size', () => {
  const short = ogCardMeasure({ text: 'Plan', size: 48, family: 'Anton', weight: 'bold' })
  assert.ok(ogCardMeasure({ text: 'Plan ahead', size: 48, family: 'Anton', weight: 'bold' }) > short)
  assert.equal(ogCardMeasure({ text: 'Plan', size: 96, family: 'Anton', weight: 'bold' }).toFixed(3), (short * 2).toFixed(3))
})
