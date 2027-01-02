// The infographic picker's words and choices (A5, docs/infographics-contract.md §7): the fact-sheet
// card, three variants A, B and C, "more like B, but warmer", and the page frames.
// Run: node --test scripts/infographic-picker.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { factRows, factSheetWords, frameChoices, letterOf, moreLike, variantsShown, variantTitle } from '../web/app/imports/ui/components/infographics/picker-model.mjs'
import { FRAME_IDS } from '../web/app/imports/api/common/infographics/contract.mjs'
import { sampleSlate } from './fixtures-infographic-export.mjs'
import { React, renderToStaticMarkup } from './jsx-render.mjs'

const variants = [
  { styleId: 'editorial', layout: 'stack', operations: [] },
  { styleId: 'bold-navy', layout: 'bands', operations: [] },
  { styleId: 'friendly', layout: 'grid', operations: [] },
  { styleId: 'civic-serif', layout: 'road', operations: [] },
]

test('three variants at most, lettered A, B, C, named by style and layout', () => {
  assert.equal(variantsShown(variants).length, 3)
  assert.deepEqual([0, 1, 2].map(letterOf), ['A', 'B', 'C'])
  assert.equal(variantTitle(variants[1], 1), 'B · Bold navy, in bands')
  assert.deepEqual(variantsShown(null), [])
})

test('"more like B, but warmer" keeps the person\'s words and names the variant to start from', () => {
  assert.deepEqual(moreLike(variants, 1, '  warmer  '), { basedOn: { index: 1, letter: 'B', styleId: 'bold-navy', layout: 'bands' }, request: 'More like B, but warmer' })
  assert.equal(moreLike(variants, 1, 'but with bigger numbers').request, 'More like B, but with bigger numbers')
  assert.equal(moreLike(variants, 1, '   '), null)
  assert.equal(moreLike(variants, 5, 'warmer'), null)
  assert.equal(moreLike(variants, 0, 'x'.repeat(500)).request.length, 'More like A, but '.length + 200)
})

test('every frame preset is offered, the default first, with its shape', () => {
  const frames = frameChoices()
  assert.equal(frames[0].id, 'portrait')
  assert.deepEqual(frames.map((f) => f.id).sort(), [...FRAME_IDS].sort())
  assert.equal(frames.find((f) => f.id === 'wide').ratio, 1920 / 1080)
})

test('the fact-sheet card: every number as printed with its source; a number with no source is flagged, and marked on the page, until Use it', () => {
  const content = sampleSlate().options.infographic.content
  const rows = factRows(content)
  assert.deepEqual(rows.map((r) => r.display), ['62%', '9', '4', '6 h'])
  assert.equal(rows[0].source, 'Example survey 2026')
  assert.equal(rows[0].href, 'https://example.org/survey-2026')
  assert.equal(rows[1].href, null, 'a document is not a link')
  assert.equal(rows[3].flagged, true)
  assert.deepEqual(factSheetWords(rows), { heading: 'Here\'s what I\'ll use', note: '1 number has no source yet and is marked on the page. Use it takes its mark off.' })
  content.facts[3].approved = true
  const after = factRows(content)
  assert.equal(after[3].approved, true)
  assert.equal(factSheetWords(after).note, 'Every number has a source or your yes.')
  // A javascript: "url" is never a link.
  assert.equal(factRows({ facts: [{ id: 'x', display: '1', text: 't', source: { kind: 'url', ref: 'javascript:alert(1)' }, status: 'sourced' }] })[0].href, null)
})

test('the picker and export copy: agent words, US spelling, no all-caps placeholders, no payment words', () => {
  const dir = new URL('../web/app/imports/ui/components/infographics/', import.meta.url)
  for (const file of ['VariantPicker.jsx', 'FactSheetCard.jsx', 'VariantPreview.jsx', 'InfographicExportCard.jsx', 'picker-model.mjs', 'infographic-export.mjs']) {
    const source = readFileSync(new URL(file, dir), 'utf8')
    const strings = [...source.matchAll(/'([^'\n]*)'|>([^<>{}\n]+)</g)].map((m) => (m[1] ?? m[2]).trim()).filter((s) => /[a-z]{3,}/i.test(s) && /\s/.test(s))
    for (const s of strings) {
      assert.doesNotMatch(s, /\bAI\b/, `${file}: "${s}" says AI (say agent)`)
      assert.doesNotMatch(s, /\b(colour|organis|favour|centre|licence)/i, `${file}: "${s}" is not US spelling`)
      assert.doesNotMatch(s, /\b(credit|top-up|top up|payment|upgrade)\b/i, `${file}: "${s}" has payment words`)
      assert.doesNotMatch(s, /\b[A-Z]{3,}(?:\s+[A-Z]{3,}){1,}\b/, `${file}: "${s}" has an all-caps placeholder`)
    }
  }
})

test('Compare looks shows the looks first, then the numbers and their sources; a number with no source is said above the looks', async () => {
  const { default: VariantPicker } = await import('../web/app/imports/ui/components/infographics/VariantPicker.jsx')
  const facts = [{ id: 'f1', display: '45 kg', text: 'picked a day', source: { kind: 'person', ref: 'your words' }, status: 'sourced' }]
  const html = (given) => renderToStaticMarkup(React.createElement(VariantPicker, { variants, content: { facts: given, sections: [] }, onPick() {} }))
  const at = (page, what) => { const i = page.indexOf(what); assert.ok(i >= 0, what); return i }
  const page = html(facts)
  assert.ok(at(page, 'data-use-look="C"') < at(page, 'data-fact="f1"'), 'every look comes before the facts')
  assert.doesNotMatch(page, /no source/)
  const flagged = html([...facts, { id: 'f2', display: '27', text: 'layers', source: { kind: 'none' }, status: 'unsourced' }])
  const why = at(flagged, 'Some numbers have no source yet, and each look marks them')
  assert.ok(why < at(flagged, 'data-use-look="A"'), 'it is said where the buttons are')
  assert.doesNotMatch(flagged, /<button[^>]*disabled[^>]*data-use-look/, 'every look can be used as it is')
  assert.ok(at(flagged, 'data-use-look="C"') < at(flagged, 'data-fact="f2"'))
})
