// The Journey style's cards side by side. Each card's words were fitted alone, and its flag left them 43% of its height: on
// the first-month example the tickets went from 19.6 to 28.2 and a flag's words were 11 (owner's lead, 2026-12-30).
import test from 'node:test'
import assert from 'node:assert/strict'
import { wearStyle, fitSlateWords } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { evenSizes, letterWidth, ticketGroups } from '../web/app/imports/ui/components/presentations/presentationCompose.mjs'
import { showcasePresentations } from '../web/app/server/library/showcase/presentations.mjs'

const worn = (slug, style) => {
  const entry = showcasePresentations.find((each) => each.slug === slug)
  return wearStyle(structuredClone(entry.slate), style || entry.look?.style || entry.style, { direction: entry.look?.direction, name: entry.title }).slate
}
const cards = (slate, kind) => slate.nodes.map((node) => node.options).filter((o) => !o.styleRole && o.shapeRef?.name === kind)
const places = (slate, kind) => cards(slate, kind).map((o) => ({ x: o.xPos, y: o.yPos, width: o.width, height: o.height, fontSize: o.fontSize }))
const columns = (slate) => ticketGroups(places(slate, 'branch'), places(slate, 'leaf')).map((group) => group.map((one) => one.fontSize))
const sizes = (slate, kind) => [...new Set(cards(slate, kind).map((o) => o.fontSize))]

for (const slug of ['first-month', 'trail-crew']) {
  test(`${slug}: all flags say their words at one size, each column of tickets at one, and no flag is smaller than a ticket`, () => {
    const slate = worn(slug), flags = sizes(slate, 'branch'), tickets = columns(slate)
    assert.equal(cards(slate, 'branch').length, 4)
    assert.deepEqual(tickets.map((column) => column.length), [4, 4])
    assert.deepEqual([flags.length, ...tickets.map((column) => new Set(column).size)], [1, 1, 1], `${flags} / ${tickets}`)
    assert.ok(tickets.flat().every((size) => size <= flags[0] && size >= 20), `${flags[0]} beside ${tickets}`)
    assert.ok(flags[0] >= 20, `a flag's words at ${flags[0]}`)
  })
  test(`${slug}: measured in wider faces, they get smaller together`, () => {
    const slate = fitSlateWords(worn(slug), (text, size) => String(text).length * size * 0.62)
    assert.deepEqual([sizes(slate, 'branch').length, ...columns(slate).map((column) => new Set(column).size)], [1, 1, 1])
    assert.ok(columns(slate).flat().every((size) => size <= sizes(slate, 'branch')[0]))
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
test('each column of tickets has its own size: the fullest ticket does not make the others small', () => {
  // The launch-day example in this style: every ticket was 21.1, the size of the one in three lines.
  const slate = worn('launch-war-room', 'journey'), got = columns(slate), flags = sizes(slate, 'branch')
  assert.deepEqual(got.map((column) => column.length), [4, 4, 3])
  for (const column of got) assert.equal(new Set(column).size, 1, String(column))
  assert.ok(got[0][0] >= 26, `the first column at ${got[0][0]}`)
  assert.ok(got.flat().every((size) => size >= 21.1 && size <= flags[0]), `${got} beside ${flags}`)
  const measured = columns(fitSlateWords(slate, (text, size) => String(text).length * size * 0.62))
  for (const column of measured) assert.equal(new Set(column).size, 1, 'measured: ' + column)
})
test('a slate that grows downward: the tickets side by side have one size', () => {
  const entry = showcasePresentations.find((each) => each.slug === 'launch-war-room'), turned = structuredClone(entry.slate)
  for (const { options: o } of turned.nodes) {
    const [x, y] = [o.xPos + o.width / 2, o.yPos + o.height / 2];
    [o.xPos, o.yPos] = [y * 2.4 - o.width / 2, x * 0.7 - o.height / 2]
  }
  const { slate } = wearStyle(turned, 'journey', { name: entry.title }), rows = new Map()
  for (const o of cards(slate, 'leaf')) rows.set(Math.round(o.yPos), [...(rows.get(Math.round(o.yPos)) || []), o.fontSize])
  assert.deepEqual([...rows.values()].map((row) => row.length), [4, 4, 3])
  for (const row of rows.values()) assert.equal(new Set(row).size, 1, String(row))
  assert.equal(sizes(slate, 'branch').length, 1)
})
test('which tickets are read side by side: where they stand from their flag tells', () => {
  const at = (x, y, width = 260) => ({ x, y, width, height: 100 }), four = [0, 1, 2, 3]
  const tickets = four.flatMap((flag) => four.map((n) => [flag, n]))
  const sideways = ticketGroups(four.map((n) => at(0, n * 150)), tickets.map(([flag, n]) => at(400 + n * 330, flag * 150)))
  assert.deepEqual(sideways.map((group) => new Set(group.map((one) => one.x)).size), [1, 1, 1, 1])
  const downward = ticketGroups(four.map((n) => at(n * 330, 0)), tickets.map(([flag, n]) => at(flag * 330, 200 + n * 150)))
  assert.deepEqual(downward.map((group) => new Set(group.map((one) => one.y)).size), [1, 1, 1, 1])
  const across = (groups, axis) => groups.map((group) => new Set(group.map((one) => one[axis])).size)
  // one flag; and one flag on each side of the middle, its tickets stacked outside it
  assert.deepEqual(across(ticketGroups([at(0, 0)], [at(400, 0), at(730, 0), at(1060, 0)]), 'x'), [1, 1, 1])
  assert.deepEqual(across(ticketGroups([at(0, 0)], [at(0, 200), at(0, 350)]), 'y'), [1, 1])
  assert.deepEqual(across(ticketGroups([at(0, 0), at(1200, 0)], [-400, 1600].flatMap((x) => [-225, -75, 75, 225].map((y) => at(x, y)))), 'x'), [1, 1])
  // each flag 60 lower than the last: no rows, so the columns
  assert.deepEqual(across(ticketGroups(four.map((n) => at(n * 330, n * 60)), four.flatMap((flag) => [0, 1, 2].map((n) => at(flag * 330, flag * 60 + 200 + n * 150)))), 'x'), [1, 1, 1, 1])
  // a narrow card belongs to a wide one's column, whichever comes first
  assert.equal(ticketGroups([], [at(0, 0, 40), at(-150, 150, 400), at(-150, 300, 400)]).length, 1)
  assert.deepEqual(ticketGroups([], []), [])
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
  evenSizes([], [list])
  assert.deepEqual(list.map((one) => one.fontSize), [24, 24, 24, 9])
  evenSizes([], [])
})
