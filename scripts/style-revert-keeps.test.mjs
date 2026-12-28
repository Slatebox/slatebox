// "Revert to original" takes away what the styles brought and nothing else (2026-12-23): what anyone changed on the slate
// after it first wore a style stays. A deleted note used to come back, and a note moved, resized, turned or recolored
// since went back to how it was. The real functions: worn from Slate settings, by Present and by an agent, one style or
// two, saved and loaded in between, and on slates that wore their style before the styles' own values were written down.
// Run: node --import ./scripts/one-engine.mjs --test scripts/style-revert-keeps.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { notePos, readSlate, validatePlan } from 'slateboxjs/operations'
import { readFileSync } from 'node:fs'
import { REVERT_TAKES_MORE, hasStyleOriginal, isStyleArt, looksOf, revertTakesMore, revertToOriginal, setSlateBackground, takeOffStyle, wearStyle, wordsOf, wornStyle } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { STYLE_IDS } from '../web/app/imports/ui/components/presentations/presentationStyles.mjs'
import { colorMarks, hashOf } from '../web/app/imports/ui/components/presentations/styleRecord.mjs'
import { withoutStyleOriginal } from '../web/app/server/slate-read.mjs'
import { copyDocument } from '../web/app/server/actions/slate-copy.mjs'
import { undoRecord } from '../web/app/server/actions/slate-undo-record.mjs'
import { canonicalSlate } from '../web/app/server/attestations/canonical.mjs'
import { showcaseContent } from '../web/app/server/library/showcase.mjs'
import { showcasePresentations } from '../web/app/server/library/showcase/presentations.mjs'
import { slateOfLayout, whatIsSlatebox } from './presentation-fixtures.mjs'

const clone = (value) => JSON.parse(JSON.stringify(value))
const same = (a, b, ...message) => assert.deepEqual(clone(a), clone(b), ...message)
const one = (doc, id) => doc.nodes.find((node) => node.options.id === id)
const centre = (o) => { const at = notePos(o, 0); return [at.x + o.width / 2, at.y + o.height / 2].map((v) => Math.round(v * 10) / 10) }
const NAMES = ['gone', 'moved', 'sized', 'turned', 'red', 'ink', 'edge', 'shaped', 'said', 'still']
/** A slate of a person's own: a root, ten notes, a line to each, and one between two of them. */
function slateOf() {
  const note = (id, k) => ({ options: { id, text: `Note ${id}`, xPos: (k % 4) * 320, yPos: Math.floor(k / 4) * 220, width: 200, height: 90, backgroundColor: '#ffffff', fontColor: '#111111', foregroundColor: '#111111', borderColor: '#999999', borderWidth: 1, fontSize: 16, fontFamily: 'Roboto', vectorPath: 'rectangle' }, relationships: { associations: [] } })
  const nodes = [note('root', 0), ...NAMES.map((id, k) => note(id, k + 1))]
  nodes[0].relationships.associations = NAMES.map((id) => ({ id: `root-${id}`, parentId: 'root', childId: id, lineColor: '#333333', lineWidth: 2 }))
  one({ nodes }, 'said').relationships.associations.push({ id: 'said-still', parentId: 'said', childId: 'still', lineColor: '#333333', lineWidth: 2 })
  return { options: { id: 's', name: 'Plan', containerStyle: { backgroundColor: '#ffffff' }, defaultLineColor: '#333333' }, nodes }
}
/** What people do after the style is on: each thing once, on a note of its own. The engine's own way of writing it. */
function edit(doc) {
  const o = (id) => one(doc, id).options
  doc.nodes = doc.nodes.filter((node) => node.options.id !== 'gone')
  for (const node of doc.nodes) node.relationships.associations = (node.relationships.associations || []).filter((a) => a.childId !== 'gone')
  const put = (id, x, y) => Object.assign(o(id), { xPos: x, yPos: y, x, y })
  put('moved', 4000, 3000)
  Object.assign(o('sized'), { width: 520, height: 310 })
  o('turned').rotate = { rotationAngle: 30 }
  o('red').backgroundColor = '#c1121f'
  Object.assign(o('ink'), { fontColor: '#0b6e4f', foregroundColor: '#0b6e4f' })
  o('edge').borderColor = '#00aa55'
  Object.assign(o('shaped'), { shape: 'ellipse', shapeHint: 'ellipse', vectorPath: 'ellipse' })
  for (const key of ['fillRule', 'textBox', 'shapeRef']) delete o('shaped')[key]
  o('said').text = 'Said by somebody else since'
  // a teammate's note, with a line to it, and one line of the original recolored and one taken away
  doc.nodes.push({ options: { id: 'new', text: 'Made since', xPos: 0, yPos: 2000, width: 210, height: 95, backgroundColor: '#ffe8a3', fontColor: '#222222', foregroundColor: '#222222' }, relationships: { associations: [] } })
  one(doc, 'root').relationships.associations.push({ id: 'root-new', parentId: 'root', childId: 'new', lineColor: '#7a00ff', lineWidth: 5 })
  one(doc, 'root').relationships.associations.find((a) => a.id === 'root-red').lineColor = '#c1121f'
  one(doc, 'said').relationships.associations = []
  return doc
}
/** The slate as its people left it, without the style: checked thing by thing. `old`: worn before the styles' values were written down. */
function theirs(back, plain, label, { old = false } = {}) {
  const now = (id) => { const node = one(back, id); assert.ok(node, `${label}: ${id} is there`); return node.options }
  const was = (id) => one(plain, id).options
  assert.equal(one(back, 'gone'), undefined, `${label}: a deleted note stays deleted`)
  assert.ok(!back.nodes.some((node) => node.relationships.associations.some((a) => a.childId === 'gone')), `${label}: no line to it`)
  const but = (id, ...keys) => { for (const key of Object.keys(was(id)).filter((k) => !keys.includes(k))) same(now(id)[key], was(id)[key], `${label}: ${id} has its own ${key} again`) }
  const BOX = ['xPos', 'yPos', 'width', 'height']
  same([now('moved').width, now('moved').height], [200, 90], `${label}: moved has its own size`)
  same(centre(now('moved')), theirs.moved, `${label}: moved stays where it was put`)
  but('moved', 'xPos', 'yPos')
  same([now('sized').width, now('sized').height], [520, 310], `${label}: sized keeps the size it was given`)
  but('sized', ...BOX)
  assert.equal(now('turned').rotate?.rotationAngle, 30, `${label}: turned stays turned`)
  but('turned')
  assert.equal(now('red').backgroundColor, '#c1121f', `${label}: a new color stays`)
  but('red', 'backgroundColor', 'fontColor', 'foregroundColor')
  assert.equal(now('ink').fontColor, '#0b6e4f', `${label}: a new text color stays`)
  but('ink', 'fontColor', 'foregroundColor')
  assert.equal(now('edge').borderColor, '#00aa55', `${label}: a new border color stays`)
  but('edge', 'borderColor')
  if (!old) {
    assert.equal(now('shaped').shape, 'ellipse', `${label}: a new shape stays`)
    but('shaped', 'vectorPath')
  }
  assert.equal(now('said').text, 'Said by somebody else since', `${label}: new words stay`)
  but('said', 'text')
  same(now('still'), was('still'), `${label}: a note nobody touched is exactly as it was`)
  assert.equal(now('new').text, 'Made since')
  assert.equal(now('new').backgroundColor, '#ffe8a3', `${label}: a note made since keeps its own look`)
  const lines = one(back, 'root').relationships.associations
  same(lines.find((a) => a.id === 'root-new'), { id: 'root-new', parentId: 'root', childId: 'new', lineColor: '#7a00ff', lineWidth: 5 }, `${label}: a new line stays`)
  if (!old) same(lines.find((a) => a.id === 'root-red'), { id: 'root-red', parentId: 'root', childId: 'red', lineColor: '#c1121f', lineWidth: 2 }, `${label}: a line's new color stays, its own width is back`)
  same(lines.find((a) => a.id === 'root-still'), one(plain, 'root').relationships.associations.find((a) => a.id === 'root-still'), `${label}: a line nobody touched is as it was`)
  same(one(back, 'said').relationships.associations, [], `${label}: a line taken away stays away`)
  // nothing of the style is left
  assert.equal(back.nodes.filter(isStyleArt).length, 0, `${label}: no style art`)
  assert.equal(back.nodes.length, plain.nodes.length, `${label}: one note less, one more, nothing else`)
  assert.equal(wornStyle(back), null)
  assert.equal(hasStyleOriginal(back), false)
  for (const node of back.nodes) for (const key of ['styleBase', 'styleWas', 'styleRole', 'styleSeal', 'styleMade']) assert.equal(node.options[key], undefined, `${label}: ${node.options.id} keeps no ${key}`)
  same(back.options, plain.options, `${label}: the slate's own background and line color`)
}
/** The slate as it was stored before the styles' own values were written down. */
const unwritten = (doc) => { const out = clone(doc); for (const key of ['wrote', 'took', 'by', 'told']) delete out.options.styleOriginal[key]; return out }
const doors = { settings: { ambient: true }, present: {} }

for (const [door, opts] of Object.entries(doors)) {
  test(`worn from ${door}, then changed: every change stays, only the style goes (all styles)`, () => {
    const plain = slateOf()
    for (const id of STYLE_IDS) {
      const worn = edit(clone(wearStyle(plain, { id }, opts).slate))
      theirs.moved = centre(one(worn, 'moved').options)
      theirs(revertToOriginal(worn).slate, plain, `${id}`)
      theirs(revertToOriginal(takeOffStyle(worn)).slate, plain, `${id}, removed first`)
    }
  })
  test(`changed between two styles (${door}): what was changed is under the second style and comes out again (all pairs)`, () => {
    const plain = slateOf()
    for (const first of STYLE_IDS) for (const second of STYLE_IDS) {
      if (first === second) continue
      const changed = edit(clone(wearStyle(plain, { id: first }, opts).slate))
      const moved = centre(one(changed, 'moved').options)
      const worn = clone(wearStyle(changed, { id: second }, opts).slate)
      theirs.moved = moved
      theirs(revertToOriginal(worn).slate, plain, `${first} then ${second}`)
    }
  })
}

test('a suggestion kept, or a picture changed, on a slate changed by hand since: it goes on wearing its style as it is, and Revert still tells whose each value is', () => {
  for (const id of ['calm', 'neon', 'journey']) {
    const plain = slateOf()
    let doc = edit(clone(wearStyle(clone(plain), { id }).slate))
    theirs.moved = centre(one(doc, 'moved').options)
    const style = clone(doc.options.style)
    for (let k = 0; k < 2; k += 1) doc = clone(wearStyle(doc, { id }, { keepHand: true }).slate)
    same(doc.options.style, style, `${id}: the style on the slate is the same one`)
    theirs(revertToOriginal(doc).slate, plain, `${id}, kept twice`)
  }
})

test('a slate that wore its style before the values were written down: deleted, moved, resized, turned, recolored and new words all stay', () => {
  const plain = slateOf()
  for (const id of STYLE_IDS) {
    const worn = edit(unwritten(wearStyle(plain, { id }, { ambient: true }).slate))
    theirs.moved = centre(one(worn, 'moved').options)
    theirs(revertToOriginal(worn).slate, plain, `${id}, old`, { old: true })
    // and one that wears another style first, now that they are written
    const next = STYLE_IDS[(STYLE_IDS.indexOf(id) + 3) % STYLE_IDS.length]
    theirs(revertToOriginal(clone(wearStyle(worn, { id: next }, { ambient: true }).slate)).slate, plain, `${id}, old, then ${next}`, { old: true })
    // nothing changed: exactly the slate it was
    same(revertToOriginal(unwritten(wearStyle(plain, { id }).slate)).slate, plain, `${id}, old, unchanged`)
  }
})

test('a page from before, still open, wears another style and writes nothing down: the style still goes, and what was moved, deleted and recolored stays', () => {
  const plain = slateOf()
  for (const id of STYLE_IDS) {
    const next = STYLE_IDS[(STYLE_IDS.indexOf(id) + 5) % STYLE_IDS.length]
    const first = edit(clone(wearStyle(plain, { id }, { ambient: true }).slate))
    const kept = clone(first.options.styleOriginal)
    const worn = clone(wearStyle(first, { id: next }, { ambient: true }).slate)
    worn.options.styleOriginal = kept
    const back = revertToOriginal(worn).slate
    same(one(back, 'still').options, one(plain, 'still').options, `${id} then ${next}`)
    assert.equal(one(back, 'gone'), undefined)
    same(centre(one(back, 'moved').options), centre(one(first, 'moved').options))
    assert.equal(back.nodes.filter(isStyleArt).length, 0)
  }
})

test('the later value wins: a person over the style, and the same value set by both is the style\'s', () => {
  const plain = slateOf()
  const worn = clone(wearStyle(plain, { id: 'neon' }, { ambient: true }).slate)
  one(worn, 'red').options.backgroundColor = '#c1121f'
  one(worn, 'red').options.backgroundColor = '#2b9348'
  const again = clone(wearStyle(worn, { id: 'calm' }, { ambient: true }).slate)
  assert.equal(one(revertToOriginal(again).slate, 'red').options.backgroundColor, '#2b9348', 'set twice, then restyled: the last one a person set')
  one(again, 'red').options.backgroundColor = '#ffb703'
  assert.equal(one(revertToOriginal(again).slate, 'red').options.backgroundColor, '#ffb703', 'set again after the second style: that one')
})

test('words can still be read: a note whose new color would swallow its own text takes the ink that reads', () => {
  const plain = slateOf()
  const worn = clone(wearStyle(plain, { id: 'neon' }, { ambient: true }).slate)
  one(worn, 'red').options.backgroundColor = '#101820'
  const note = one(revertToOriginal(worn).slate, 'red').options
  assert.equal(note.backgroundColor, '#101820')
  assert.notEqual(note.fontColor, '#111111', 'dark on dark is not left there')
})

test('a note the engine grew to fit its words is not a resize; one somebody made much taller is', () => {
  const plain = slateOf()
  const worn = clone(wearStyle(plain, { id: 'editorial' }, { ambient: true }).slate)
  one(worn, 'still').options.height += 3
  one(worn, 'sized').options.height += 400
  const tall = one(worn, 'sized').options.height
  const back = revertToOriginal(worn).slate
  same([one(back, 'still').options.width, one(back, 'still').options.height, one(back, 'still').options.yPos], [200, 90, one(plain, 'still').options.yPos])
  assert.equal(one(back, 'sized').options.height, tall)
})

test('the style\'s own art goes; art somebody changed or drew a line to stays as a plain note; a background set by hand goes with the style', () => {
  const plain = slateOf()
  const worn = clone(wearStyle(plain, { id: 'voyage' }).slate)
  const [mine, linked] = worn.nodes.filter((node) => isStyleArt(node) && !wordsOf(node.options.text))
  Object.assign(mine.options, { xPos: mine.options.xPos + 300 })
  one(worn, 'root').relationships.associations.push({ id: 'root-art', parentId: 'root', childId: linked.options.id })
  const back = revertToOriginal(setSlateBackground(worn, '#123456')).slate
  same(back.nodes.map((node) => node.options.id).sort(), [...plain.nodes.map((node) => node.options.id), mine.options.id, linked.options.id].sort())
  same(back.options, plain.options)
  for (const node of plain.nodes.slice(1)) same(one(back, node.options.id).options, node.options)
})

// Seen in the real engine (2026-12-23): it writes a ribbon's outline back from 0,0 with curves, and gives a picture with no
// fill a grey one. Both read as somebody's change, so Revert, Remove style and the next style left them on the slate.
test('art the engine wrote back its own way is still the style\'s: Revert, Remove style and the next style take it away', () => {
  const plain = slateOfLayout(whatIsSlatebox(), 'What is Slatebox')
  let ribbons = 0
  let pictures = 0
  for (const id of STYLE_IDS) {
    const worn = clone(wearStyle(plain, { id }).slate)
    for (const { options } of worn.nodes.filter(isStyleArt)) {
      if (/^M[\d.]+,[\d.]+ h0\.01/.test(options.vectorPath || '')) { ribbons += 1; options.vectorPath = 'M0,0C0,0,0.00999999999999801,0,0.00999999999999801,0M260,280C260,280,260.01,280,260.01,280' }
      if (options.image && options.backgroundColor === undefined) { pictures += 1; options.backgroundColor = '#f0f0f0' }
    }
    same(revertToOriginal(worn).slate, plain, id)
    assert.deepEqual(takeOffStyle(worn).nodes.map((node) => node.options.id).sort(), plain.nodes.map((node) => node.options.id).sort(), `${id}: removed`)
  }
  assert.ok(ribbons >= 5 && pictures >= 1, `${ribbons} ribbons, ${pictures} pictures`)
})

test('stacking somebody changed since stays', () => {
  const plain = slateOf()
  const worn = clone(wearStyle(plain, { id: 'calm' }).slate)
  const at = worn.nodes.findIndex((node) => node.options.id === 'moved')
  worn.nodes.push(...worn.nodes.splice(at, 1))
  const order = revertToOriginal(worn).slate.nodes.map((node) => node.options.id)
  same(order, [...plain.nodes.map((node) => node.options.id).filter((id) => id !== 'moved'), 'moved'])
})

test('a library copy (its art is part of the original): unchanged it is exactly the copy; a deleted quote and a moved title stay so', () => {
  for (const entry of showcasePresentations) {
    const copy = clone(showcaseContent(entry, false).slate) // (told flat: the one that wears a style)
    const next = STYLE_IDS.find((id) => id !== entry.look.style)
    const worn = clone(wearStyle(copy, { id: next }, { ambient: true }).slate)
    same(revertToOriginal(worn).slate, copy, `${entry.slug}: unchanged`)
    same(revertToOriginal(unwritten(worn)).slate, copy, `${entry.slug}: unchanged, old`)
    const own = worn.nodes.filter((node) => !isStyleArt(node))
    const [gone, moved] = own.slice(-2)
    worn.nodes = worn.nodes.filter((node) => node !== gone)
    const art = worn.nodes.find((node) => isStyleArt(node) && wordsOf(node.options.text) && copy.nodes.some((n) => n.options.id === node.options.id))
    if (art) worn.nodes = worn.nodes.filter((node) => node !== art)
    moved.options.xPos += 777
    const back = revertToOriginal(worn).slate
    assert.equal(one(back, gone.options.id), undefined, `${entry.slug}: the deleted note stays deleted`)
    if (art) assert.equal(one(back, art.options.id), undefined, `${entry.slug}: the deleted title or quote stays deleted`)
    assert.equal(centre(one(back, moved.options.id).options)[0], Math.round((centre(one(copy, moved.options.id).options)[0] + 777) * 10) / 10, `${entry.slug}: the moved note stays where it was put`)
  }
})

test('a style writes no new field on a note: the first style\'s notes are what they were, and the record is with the original', () => {
  const plain = slateOf()
  const worn = wearStyle(plain, { id: 'neon' }).slate
  for (const node of worn.nodes.filter((n) => !isStyleArt(n))) for (const key of ['styleWas', 'wrote', 'took']) assert.equal(node.options[key], undefined)
  assert.ok(worn.options.styleOriginal.wrote)
  same(worn.options.styleOriginal.nodes, plain.nodes)
  assert.equal(JSON.stringify(plain).includes('styleOriginal'), false, 'the slate given is never changed')
  assert.ok(JSON.stringify(worn.options.styleOriginal.wrote).length < JSON.stringify(plain.nodes).length * 2, 'and it is small')
})

test('where outlines, fonts and line colors changed since can\'t be told, one line says they go back too, before the press; elsewhere nothing is said', () => {
  const plain = slateOf()
  const worn = wearStyle(plain, { id: 'neon' }).slate
  assert.equal(revertTakesMore(plain), false, 'no style worn')
  assert.equal(revertTakesMore(worn), false, 'written down from the start')
  assert.equal(revertTakesMore(wearStyle(worn, { id: 'calm' }).slate), false)
  const old = unwritten(worn)
  assert.equal(revertTakesMore(old), true, 'worn before')
  assert.equal(revertTakesMore(wearStyle(old, { id: 'calm' }).slate), true, 'worn before, another style since')
  assert.equal(REVERT_TAKES_MORE, 'On this slate, shapes, text styles, borders and lines changed since go back too.')
  const ui = (path) => readFileSync(new URL(`../web/app/imports/ui/components/${path}`, import.meta.url), 'utf8')
  assert.match(ui('slate/SlateStyle.jsx'), /revertTakesMore\(doc\) \? ' ' \+ REVERT_TAKES_MORE : ''/)
  assert.match(ui('PresentSlate.jsx'), /revertNote=\{revertNote\}/)
  assert.match(ui('presentations/StyleSheet.jsx'), /data-style-revert-note/)
})

const since = (id) => ({ options: { id, text: 'Made since', xPos: 0, yPos: 2000, width: 210, height: 95, backgroundColor: '#ffe8a3', fontColor: '#222222', foregroundColor: '#222222' }, relationships: { associations: [] } })
const ambient = (doc, id) => clone(wearStyle(doc, { id }, { ambient: true }).slate)
/** What a page from before this release writes: the style's entry afresh, and nothing with the original. */
const byOldPage = (before, after) => {
  const { mark: _, ...style } = after.options.style ?? {}
  return { ...after, options: { ...after.options, ...(after.options.style && { style }), styleOriginal: clone(before.options.styleOriginal) } }
}

test('a copy of a note made since gets that note\'s own look back, also when another style is put on in between', () => {
  for (const id of STYLE_IDS) {
    const first = ambient(slateOf(), id)
    first.nodes.push(since('new'))
    const worn = ambient(first, id)
    const copy = clone(one(worn, 'new'))
    Object.assign(copy.options, { id: 'copy', yPos: copy.options.yPos + 300 })
    worn.nodes.push(copy)
    const next = STYLE_IDS[(STYLE_IDS.indexOf(id) + 3) % STYLE_IDS.length]
    for (const [label, doc] of [['at once', worn], ['after another style', ambient(worn, next)]]) {
      const back = one(revertToOriginal(doc).slate, 'copy').options
      for (const key of ['backgroundColor', 'fontColor', 'foregroundColor', 'width', 'height', 'fontFamily', 'vectorPath', 'styleWas']) assert.deepEqual(back[key], since('x').options[key], `${id}, ${label}: ${key}`)
      assert.deepEqual(centre(back), centre(copy.options), `${id}, ${label}: where it was put`)
    }
  }
})

test('a page from before writes over the style and ends on the same one: that is seen, and nothing of the style stays', () => {
  const plain = slateOf()
  for (const id of STYLE_IDS) {
    const worn = ambient(plain, id), other = STYLE_IDS[(STYLE_IDS.indexOf(id) + 1) % STYLE_IDS.length]
    assert.equal(revertTakesMore(worn), false)
    for (const bg of ['#101010', '#fafafa']) {
      const old = byOldPage(worn, clone(setSlateBackground(worn, bg)))
      assert.equal(revertTakesMore(old), true, `${id}: seen`)
      same(revertToOriginal(old).slate, plain, `${id}: a background ${bg}`)
    }
    const more = clone(worn)
    more.nodes.push(since('new'))
    const want = clone(plain)
    want.nodes.push(since('new'))
    same(revertToOriginal(byOldPage(worn, ambient(more, id))).slate, want, `${id}: put on again with a new note`)
    same(revertToOriginal(byOldPage(worn, ambient(ambient(more, other), id))).slate, want, `${id}: another, then the first again`)
    // two people at once: one's style with the other's record
    const [mine, theirs] = [ambient(more, id), ambient(more, id)]
    assert.equal(revertTakesMore({ ...mine, options: { ...mine.options, styleOriginal: theirs.options.styleOriginal } }), true, `${id}: another's record`)
  }
})

test('the colors a style writes are known without wearing it, so a slate with no record of 2,500 notes goes back in moments', () => {
  const poll = ['q', 'r', 'h', 'l1', 'b1', 'c1'].map((part, k) => { const node = since(`ra0000001-${part}`); node.options.xPos = 5000 + k * 300; return node })
  const plain = slateOf()
  plain.nodes.push(...poll)
  for (const id of STYLE_IDS) for (const overrides of [undefined, { palette: ['#123456', '#abcdef', '#fedcba'], bg: '#0a0a0a' }]) {
    const marks = colorMarks(looksOf({ id, overrides })), worn = clone(wearStyle(plain, { id, overrides }, { ambient: true }).slate)
    for (const { options } of worn.nodes.filter((node) => !isStyleArt(node))) {
      assert.ok(options.backgroundColor === since('x').options.backgroundColor || marks.backgroundColor.has(hashOf(JSON.stringify(options.backgroundColor.trim().toLowerCase()))), `${id}: ${options.id} ${options.backgroundColor}`)
      assert.ok(marks.ink.has(hashOf(JSON.stringify(options.fontColor.trim().toLowerCase()))) || options.fontColor === '#222222', `${id}: ${options.id} ink ${options.fontColor}`)
    }
  }
  const many = { options: { id: 'b' }, nodes: Array.from({ length: 2500 }, (_, k) => { const node = since(`n${k}`); Object.assign(node.options, { xPos: (k % 50) * 260, yPos: Math.floor(k / 50) * 140 }); return node }) }
  const old = unwritten(ambient(many, 'neon'))
  one(old, 'n7').options.backgroundColor = '#c1121f'
  const from = performance.now()
  const back = revertToOriginal(old).slate
  const took = performance.now() - from
  assert.equal(one(back, 'n7').options.backgroundColor, '#c1121f')
  assert.equal(one(back, 'n8').options.backgroundColor, '#ffe8a3')
  assert.ok(took < 2500, `${Math.round(took)} ms (it was 5 s)`)
})

test('a note may have any word for its id', () => {
  for (const id of ['constructor', 'toString', 'hasOwnProperty']) {
    const plain = JSON.parse(JSON.stringify(slateOf()).replaceAll('"still"', `"${id}"`))
    same(revertToOriginal(ambient(ambient(plain, 'neon'), 'calm')).slate, plain, id)
  }
})

test('the mark a write leaves on the style is for the record alone: a copy, a sign-off and an undo step go without it', () => {
  const [one, two] = ['a', 'b'].map(() => ({ _id: 's', shareId: 'x', ...ambient(slateOf(), 'neon') }))
  assert.match(one.options.style.mark, /^[a-z0-9]{4,8}$/)
  assert.notEqual(one.options.style.mark, two.options.style.mark)
  assert.equal(canonicalSlate(one).hash, canonicalSlate(two).hash, 'the same look, the same sign-off')
  assert.equal(copyDocument(one, { id: 'c', shareId: 'y', user: {}, now: new Date() }).options.style.mark, undefined)
  assert.equal(undoRecord(one, two, ['style']), null, 'the same style again changed nothing')
  assert.equal(undoRecord({ ...slateOf() }, one, ['style']).settings.style.after.mark, undefined)
  assert.deepEqual(wornStyle(one), wornStyle(two))
  // an agent sends the style back as it read it
  const read = readSlate(withoutStyleOriginal(one)).style
  assert.equal(read.id, 'neon')
  assert.deepEqual(validatePlan({ message: 'Done.', operations: [{ kind: 'update_slate', changes: { style: read } }] }).errors, [])
})
