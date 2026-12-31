// A wish for the look is done or named, whatever is asked for and however it is said, and what is theirs keeps every word: every kind we
// make, six looks, five languages. Generated, so that no kind can be forgotten (scripts/fixtures/wishes-grid.mjs).
import './fixtures/studio-on.mjs'
import '../web/app/imports/api/common/design/fonts/offer-here.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { designContext } from '../web/app/server/exec/design-draft.mjs'
import { designBrief, designOf } from '../web/app/imports/api/common/design/request.mjs'
import { groundAsked, undone, unwished } from '../web/app/server/design/ready/wishes.mjs'
import { LOOKS, ordersGrid, theirsGrid, wishesGrid } from './fixtures/wishes-grid.mjs'

const NOW = new Date('2026-12-26T12:00:00Z')
/** What becomes of the look: 'done', 'named', or null when nothing is said of it. */
function became(look, design) {
  const ground = groundAsked(design), { logo, left } = undone(design)
  if (look === 'dark') return ground && !ground.guess && (ground.hex === null || /^#1/.test(ground.hex)) ? 'done' : null
  if (look === 'blue') return ground && !ground.guess && ground.hex === '#2b62b8' ? 'done' : null
  return (look === 'logo' ? logo : left.length > 0) ? 'named' : null
}
for (const look of LOOKS) {
  test(`${look}: done or named for every kind, wherever it stands, and never printed`, () => {
    const all = wishesGrid({ every: true }).filter((one) => one.look === look), silent = [], printed = []
    assert.ok(all.length > 5000, `${all.length} requests`)
    for (const { lang, kind, place, words } of all) {
      const design = designContext(designOf('flyer'), designBrief([words], designOf('flyer')), null, NOW)
      if (!became(look, design)) silent.push(`${lang} ${place}: ${words}`)
      else if (/background|fondo|fundo|(?<!\p{L})fond(?!\p{L})|hintergrund|border|borde|borda|bordure|(?<!\p{L})rand(?!\p{L})|nuestro logo|nosso logo|our logo|notre logo|unserem logo|school colors|colores de|cores da|couleurs de|schulfarben/iu.test(unwished(design).words.replace(kind, ''))) printed.push(`${lang} ${place}: ${unwished(design).words}`)
    }
    assert.deepEqual([silent.length, silent.slice(0, 12)], [0, []])
    assert.deepEqual([printed.length, printed.slice(0, 12)], [0, []])
  })
}

const read = (words) => designContext(designOf('flyer'), designBrief([words], designOf('flyer')), null, NOW)
// (what is not sure is asked: a background is made and the reply says so, the rest is named and left as it is)
const ASKED = { border: /border|borde|borda|bordure|rand/i, logo: /logo/i, school: /colou?rs|colores|cores|couleurs|farben/i, watercolor: /watercolor|acuarela|aquarel/i }
const said = (look, design) => { const ground = groundAsked(design), { logo, left, unsure = [], took } = undone(design); return look === 'dark' || look === 'blue' ? Boolean(ground && (!ground.guess || took)) : (look === 'logo' && logo) || [...left, ...unsure].some((one) => ASKED[look].test(one)) }
for (const look of LOOKS) {
  test(`${look}: however people order it, it is done, named or asked`, () => {
    // (every English name of a kind too, in the ways of ordering that name something else first)
    const all = [...ordersGrid(), ...ordersGrid({ every: true, forms: ['please', 'other', 'letter'] })].filter((one) => one.look === look), silent = all.filter(({ words }) => !said(look, read(words))).map(({ lang, form, words }) => `${lang} ${form}: ${words}`)
    assert.ok(all.length > 7000, `${all.length} requests`)
    assert.deepEqual([silent.length, silent.slice(0, 12)], [0, []])
  })
}
test('a sentence of theirs with the same words in it stays whole, to the letter: typed, as a line, in a list, and pasted', () => {
  const all = theirsGrid(), cut = all.filter(({ words, sentence }) => !unwished(read(words)).words.includes(sentence)).map(({ lang, place, words }) => `${lang} ${place}: ${words} -> ${unwished(read(words)).words}`)
  assert.ok(all.length > 600, `${all.length} sentences`)
  assert.deepEqual([cut.length, cut.slice(0, 12)], [0, []])
})
