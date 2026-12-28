// What a style writes on a slate that Slatebox presents by itself: the slate's own words, each said once beside the note that
// holds them, and never a count or a sentence made up to fill a place ("1 ideas · 18 notes", "this slate: 1 world on one map").
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { layoutOfNodes } from '../web/app/imports/api/common/slate-layout-core.mjs'
import { STYLES } from '../web/app/imports/ui/components/presentations/presentationStyles.mjs'
import { composeDeck, localDirection } from '../web/app/imports/ui/components/presentations/presentationCompose.mjs'

const note = (id, text, xPos, yPos, kids = []) => ({ options: { id, text, xPos, yPos, width: 190, height: 90 }, relationships: { associations: kids.map((childId) => ({ childId, parentId: id })) } })
const letter = (k) => String.fromCharCode(65 + k)
const ideas = (n) => [
  note('root', 'The shop', 600, 0, Array.from({ length: n }, (_none, k) => `g${k}`)),
  ...Array.from({ length: n }, (_none, k) => [
    note(`g${k}`, `Topic ${letter(k)}`, k * 500, 300, [`g${k}a`, `g${k}b`]),
    note(`g${k}a`, `First thing of ${letter(k)}`, k * 500 - 100, 560), note(`g${k}b`, `Second thing of ${letter(k)}`, k * 500 + 120, 560),
  ]).flat(),
]
// (a class question asked twice, with its two results in one box: the slate the lines were seen on)
const asked = JSON.parse(readFileSync(new URL('./fixtures/asked-twice-slate.json', import.meta.url), 'utf8')).nodes
const plain = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()
const inEveryStyle = (nodes, name, look) => {
  const { layout } = layoutOfNodes(nodes)
  for (const id of Object.keys(STYLES)) for (const bake of [false, true]) {
    const deck = composeDeck(layout, localDirection(layout, { name, style: id }), { style: { id }, bake })
    look({ deck, written: deck.stageNotes.map((one) => ({ role: one.role ?? one.kind ?? one.key, text: plain(one.text ?? one.options?.text) })).filter((one) => one.text), where: `${id}${bake ? ', worn' : ''}` })
  }
}

for (const count of [0, 1, 2, 12]) {
  test(`a style on a slate with ${count} ideas writes only words that stand on it`, () => {
    const nodes = ideas(count), own = ` ${plain(nodes.map((one) => one.options.text).join(' · '))} `
    inEveryStyle(nodes, 'The shop', ({ deck, written, where }) => {
      for (const { role, text } of written) {
        if (role === 'cta' || role === 'sticker') continue
        for (const part of text.split(' · ')) assert.ok(own.includes(part), `${where}: "${text}" (${role}) stands on no note`)
      }
      for (const step of deck.steps) assert.equal(plain(`${step.kicker ?? ''}${step.narrative ?? ''}`), '', `${where}: a ${step.layout} step says a line nobody wrote`)
    })
  })
}

for (const [slate, nodes, name] of [['a class question', asked, 'Adding fractions'], ...[0, 1, 2, 12].map((n) => [`a slate with ${n} ideas`, ideas(n), 'The shop'])]) {
  test(`a style never sets the same words twice beside their note: ${slate}`, () => inEveryStyle(nodes, name, ({ written, where }) => {
    const seen = new Set()
    for (const { role, text } of written) {
      assert.ok(!seen.has(text), `${where}: "${text}" again (${role}) in ${written.map((one) => `${one.role}: ${one.text}`).join(' | ')}`)
      seen.add(text)
    }
  }))
}

test('the question is still said large once beside its box, and two questions that differ in a sign are both said', () => {
  inEveryStyle(asked, 'Adding fractions', ({ written, where }) => assert.equal(written.filter((one) => one.text === 'What is ½ + ⅓?').length, 1, where))
  const { layout } = layoutOfNodes([note('a', '2 + 3 = ?', 0, 0), note('b', '2 - 3 = ?', 2400, 0)])
  const steps = ['a', 'b'].map((id) => ({ layout: 'group', nodeIds: [id], headline: id === 'a' ? '2 + 3 = ?' : '2 - 3 = ?' }))
  const deck = composeDeck(layout, { ...localDirection(layout, { name: 'Sums' }), steps }, {})
  assert.deepEqual(deck.stageNotes.map((one) => plain(one.text ?? one.options?.text)).filter((text) => /[23] [+-] 3/.test(text)), ['2 + 3 = ?', '2 - 3 = ?'])
})
