// The finished templates of some families, played: every case of theirs drawn by the server's painter and looked over, and a hundred answers
// of any length in all of them. Each family stands in one file of scripts/design-ready-pages*.test.mjs, so that they run beside each other.
import './studio-on.mjs'
import '../../web/app/imports/api/common/design/fonts/offer-here.mjs'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import test, { before } from 'node:test'
import { loadContent } from 'slateboxjs/design'
import { pictureOf, pixelsOf } from '../../web/app/server/design/picture.mjs'
import { TEMPLATES } from '../../web/app/server/design/ready/index.mjs'
import { FAMILIES } from '../../web/app/server/design/ready/lib/families.mjs'
import { fill } from '../../web/app/server/design/ready/lib/fill.mjs'
import { checkOf, opsOf } from '../../web/app/server/design/ready/lib/check.mjs'
import { kindById } from '../../web/app/server/design/ready/kinds.mjs'
import { inUse } from '../../web/app/server/design/ready/in-use.mjs'
import { complete } from '../../web/app/server/design/ready/complete.mjs'
import { readAnswer } from '../../web/app/server/design/ready/guard.mjs'

export const CASES = new URL('./design-ready/', import.meta.url).pathname
const OUT = process.env.DESIGN_OUT
if (OUT) mkdirSync(OUT, { recursive: true })
before(() => loadContent())
export const loaded = await Promise.all(TEMPLATES.map(async (facts) => ({ facts, template: (await facts.load()).default })))

// ---- words of any length ----------------------------------------------------------------------------------------------------------

const WORDS = 'winter hill sled mitten together bring your warm coat and come along everybody is welcome to help us set out chairs a kettle an oven neighbors gardeners Rechtsschutzversicherung acompañamiento schlittenrennen quiet light song river orchard under over beside once more the old new long short'.split(' ')
function dice(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296 } }
function said(next, most) { const want = Math.max(4, Math.round(most * (0.25 + next() * 0.75))); let text = ''; while (text.length < want) { const word = WORDS[Math.floor(next() * WORDS.length)]; if (text.length + word.length + 1 > most) break; text = text ? `${text} ${word}` : word } text ||= 'sled'; return text[0].toUpperCase() + text.slice(1) }
function anyOf(parts, next, chance = 0.75) {
  return Object.fromEntries(Object.entries(parts).map(([key, spec]) => [key, Array.isArray(spec) ? (spec[1] === 'must' || next() < chance ? said(next, spec[0]) : '') : spec.most ? Array.from({ length: Math.floor(next() * (spec.most + 1)) }, () => anyOf(spec.of, next, chance)) : anyOf(spec.of, next, chance)]))
}

/** The plays of these families. */
export function playFamilies(...families) {
  for (const { facts, template } of loaded.filter(({ facts: { family } }) => families.includes(family))) test(`${facts.id}: its cases stand without a fault, on the canvas as on paper`, async (t) => {
    assert.ok(existsSync(`${CASES}${facts.id}.cases.mjs`), 'has cases')
    const { CASES: all } = await import(`${CASES}${facts.id}.cases.mjs`), faults = []
    for (const [name, one] of Object.entries(all)) {
      const made = fill(template, one.content, one)
      for (const [i, sheet] of made.pages.entries()) {
        const notes = opsOf(sheet.notes, made.page, { name: facts.name }), draw = await pictureOf(notes, made.page), file = `${facts.id.replace('/', '-')}-${name}${i ? `-${i + 1}` : ''}`
        assert.equal(new Set(notes.map(({ ids }) => ids[0])).size, notes.length, `${file}: every part has an id of its own`)
        const bare = await pixelsOf(await draw({ width: 612, hide: sheet.notes.filter((note) => note.words).map(({ id }) => id) }))
        if (OUT) writeFileSync(`${OUT}/${file}.png`, await draw({ width: 900 }))
        for (const fault of [...(sheet.over ? ['too much for it'] : []), ...checkOf(sheet, made.c, made.page, bare, { form: one.form })]) faults.push(`${file}: ${fault}`)
      }
    }
    if (faults.length) t.diagnostic(faults.join('\n'))
    assert.deepEqual(faults, [])
  })
  for (const [family, { parts, kinds }] of Object.entries(FAMILIES).filter(([family]) => families.includes(family))) test(`${family}: a hundred answers of any length all find a page, and none breaks one`, { todo: kinds.some(inUse) ? false : 'not switched on: it must hold before it is' }, (t) => {
    const mine = loaded.filter(({ facts }) => facts.family === family && !(facts.needs ?? []).includes('photo')), bad = Object.fromEntries(mine.map(({ facts }) => [facts.id, 0])), lost = [], why = {}
    if (!mine.length) return t.skip('no template yet')
    for (let n = 1; n <= 100; n += 1) {
      const next = dice(n * 7919), kind = kindById(kinds[n % kinds.length]), { content } = readAnswer({ words: anyOf(parts, next), thing: '' }, family)
      const design = { words: `${kind.name} about the winter hill`, turns: [`${kind.name} about the winter hill`], dates: [], colors: [], avoid: [], quoted: [], page: { width: 816, height: 1056 } }
      let found = 0
      for (const { facts, template } of mine) {
        let least = null
        for (const lean of family === 'event' || family === 'invite' ? [0, 1, 2, 3, 4, 5] : [0, 1, 2, 3]) {
          const whole = complete(content, { design, kind, family, lang: 'en', now: new Date('2026-12-26T12:00:00Z'), lean, spots: facts.spots })
          const made = fill(template, whole, { size: facts.sizes[n % facts.sizes.length] }), faults = made.pages.flatMap((sheet) => [...(sheet.over ? ['too much for it'] : []), ...checkOf(sheet, made.c, made.page, null, { form: whole.form })])
          if (!least || faults.length < least.length) least = faults
          if (!faults.length) break
        }
        if (least.length) { bad[facts.id] += 1; (why[facts.id] ??= new Set()).add(least[0].replace(/\d+(\.\d+)?/g, 'n')) } else found += 1
      }
      if (!found) lost.push(n)
    }
    t.diagnostic(`left to another template: ${JSON.stringify(bad)}`)
    t.diagnostic(`why: ${JSON.stringify(Object.fromEntries(Object.entries(why).map(([id, set]) => [id, [...set].slice(0, 6)])))}`)
    assert.deepEqual(lost, [], 'answers no template takes')
  })
}
