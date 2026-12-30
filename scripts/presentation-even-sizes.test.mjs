// The Journey style's cards side by side. Each card's words were fitted alone, and its flag left them 43% of its height: on
// the first-month example the tickets went from 19.6 to 28.2 and a flag's words were 11 (owner's lead, 2026-12-30).
import test from 'node:test'
import assert from 'node:assert/strict'
import { wearStyle, fitSlateWords } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { evenSizes, letterWidth } from '../web/app/imports/ui/components/presentations/presentationCompose.mjs'
import { showcasePresentations } from '../web/app/server/library/showcase/presentations.mjs'

const worn = (slug, style) => {
  const entry = showcasePresentations.find((each) => each.slug === slug)
  return wearStyle(structuredClone(entry.slate), style || entry.look?.style || entry.style, { direction: entry.look?.direction, name: entry.title }).slate
}
const cards = (slate, kind) => slate.nodes.map((node) => node.options).filter((o) => !o.styleRole && o.shapeRef?.name === kind)
const sizes = (slate, kind) => [...new Set(cards(slate, kind).map((o) => o.fontSize))]

for (const slug of ['first-month', 'trail-crew']) {
  test(`${slug}: all flags say their words at one size, all tickets at one, and no flag is smaller than a ticket`, () => {
    const slate = worn(slug), flags = sizes(slate, 'branch'), tickets = sizes(slate, 'leaf')
    assert.equal(cards(slate, 'branch').length, 4)
    assert.equal(cards(slate, 'leaf').length, 8)
    assert.deepEqual([flags.length, tickets.length], [1, 1], `${flags} / ${tickets}`)
    assert.ok(flags[0] >= tickets[0], `${flags[0]} beside ${tickets[0]}`)
    assert.ok(flags[0] >= 20, `a flag's words at ${flags[0]}`)
  })
  test(`${slug}: measured in wider faces, they get smaller together`, () => {
    const slate = fitSlateWords(worn(slug), (text, size) => String(text).length * size * 0.62)
    assert.deepEqual([sizes(slate, 'branch').length, sizes(slate, 'leaf').length], [1, 1])
    assert.ok(sizes(slate, 'branch')[0] >= sizes(slate, 'leaf')[0])
  })
}
// Measured on a canvas in Chrome at 100 px, 2026-12-29.
const MEASURED = {
  'PT Sans': { 'reviewed by Dev': 699, 'Your first fix,': 534, 'customer calls': 615, '30-day check-in': 677, 'announcement': 635, 'First customer call': 788, 'ship something small': 914, 'Switchback Hill': 662, 'What could break': 744, 'WWW MMM': 512, 'Leave-no-trace': 635 },
  'Abril Fatface': { 'reviewed by Dev': 746, 'Your first fix,': 599, 'customer calls': 663, '30-day check-in': 736, 'announcement': 695, 'First customer call': 858, 'ship something small': 966, 'Switchback Hill': 730, 'What could break': 822, 'WWW MMM': 575, 'Leave-no-trace': 691 },
}
test('the estimate of a card\'s words is never narrower than the real face, and at most a quarter wider', () => {
  for (const [face, texts] of Object.entries(MEASURED)) for (const [text, px] of Object.entries(texts)) {
    const said = letterWidth(text, 100, face)
    assert.ok(said >= px && said <= px * 1.25, `${face} "${text}": ${Math.round(said)}, really ${px}`)
  }
})
test('signs that fill a square are counted as one, in every face', () => {
  for (const face of ['PT Sans', 'Abril Fatface']) {
    assert.ok(letterWidth('はじめの三十日間の道のり', 100, face) >= 12 * 100, face)
    assert.ok(letterWidth('첫 달', 100, face) >= 2 * 100, face)
    assert.ok(letterWidth('🎉🚀', 100, face) >= 2 * 125, face)
  }
})
test('cards with no words have no say in the size of the others', () => {
  const entry = showcasePresentations.find((each) => each.slug === 'first-month'), plain = structuredClone(entry.slate)
  for (const node of plain.nodes) if (['week1', 'week3'].includes(node.options.id)) node.options.text = ''
  const { slate } = wearStyle(plain, 'journey', { name: entry.title }), flags = cards(slate, 'branch').filter((o) => o.text), tickets = sizes(slate, 'leaf')
  assert.equal(flags.length, 2)
  assert.ok(flags.every((o) => o.fontSize >= tickets[0]), `${flags.map((o) => o.fontSize)} beside ${tickets}`)
})
test('a size somebody chose is left alone when the words are measured', () => {
  const slate = worn('first-month'), [own] = cards(slate, 'leaf')
  own.fontSize = 12
  fitSlateWords(slate, (text, size) => String(text).length * size * 0.5)
  assert.equal(own.fontSize, 12)
  assert.ok(cards(slate, 'leaf').slice(1).every((o) => o.fontSize > 12))
})
test('a card with far more words does not pull the others down, and nothing ever grows', () => {
  const list = [28, 26, 24, 9].map((fontSize) => ({ fontSize }))
  evenSizes([], list)
  assert.deepEqual(list.map((one) => one.fontSize), [24, 24, 24, 9])
  evenSizes([], [])
})
