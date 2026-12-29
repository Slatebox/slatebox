// What an Undo changes of a note stays as somebody else has it where they changed it since: on the server, on every page of the
// room, and after an undo that waited (own-words.mjs tookBack, withUndone; undone-notes.mjs besidesNewer; replaced-values.mjs whereStands).
// Whole rounds with three people: undone-rounds.test.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { besidesUndone, followEdits, undoStood, withUndone, wordsLeft } from '../web/app/imports/api/common/own-words.mjs'
import { asSaid, besidesNewer, didLess, saidValues, stepsOf, stillUndone, withThese } from '../web/app/imports/api/common/undone-notes.mjs'
import { propertiesOf, saveBaseOf, savePatch, validSavePatch } from '../web/app/imports/api/common/slate-save-patch.mjs'
import { whereStands, wordsUnder } from '../web/app/server/replaced-values.mjs'

const X = 'options.xPos', Y = 'options.yPos', TEXT = 'options.text'
const note = (id, more = {}) => ({ options: { id, text: 'one', xPos: 100, yPos: 50, ...more }, relationships: { associations: [] } })
const slate = (more, options = {}) => ({ options: { id: 's', ...options }, nodes: [note('a', more), note('b')] })
const look = (one) => ({ notes: new Map(one.nodes.map((each) => [each.options.id, propertiesOf(each)])), order: one.nodes.map((each) => each.options.id), options: propertiesOf(one.options) })
const n = String

/** A page: `saves(more)` sends what it shows then (answered if `answer`), `undoes(from, to)` steps back, `hears(from, to)` draws a teammate's. */
function page(first = {}) {
  const edits = followEdits()
  const one = { edits, base: saveBaseOf(slate(first)), known: 3 }
  one.saves = (more, { answer = true } = {}) => { edits.sent(savePatch(one.base, slate(more)), one.base); if (answer) { one.base = saveBaseOf(slate(more)); one.at = Date.now(); one.known += 1 } }
  one.undoes = (from, to) => edits.tookBack(stepsOf({ changed: [{ id: 'a', keys: Object.keys(to) }] }, slate(from), slate({ ...from, ...to })), one.base, one.known)
  one.hears = (from, to, made = Date.now()) => edits.drewTheirs({ base: one.base, at: one.at, answered: one.at, made, by: 9, since: one.known, before: look(slate(from)), after: look(slate(to)) })
  one.patch = (more) => withUndone(savePatch(one.base, slate(more)), edits.state)
  return one
}
const asks = (patch) => (patch?.where ?? []).map(({ path, was, own, since }) => [path, was, own, since])

test('an undo says the values it took back that had left the page, and since when', () => {
  const he = page()
  he.saves({ xPos: 200 })
  he.undoes({ xPos: 200 }, { xPos: 100 })
  const patch = he.patch({ xPos: 100 })
  assert.deepEqual(asks(patch), [[X, ['200'], true, 4], [Y, ['50'], true, 4]])
  assert.ok(validSavePatch(patch))
})

test('it never asks about what he did not take back: a change nobody has seen in the store is saved like any other', () => {
  const he = page()
  he.undoes({ xPos: 250 }, { xPos: 200 }) // two moves, neither saved
  assert.deepEqual(asks(he.patch({ xPos: 200 })), [])
  const other = page()
  other.saves({ xPos: 200 }, { answer: false })
  other.undoes({ xPos: 250 }, { xPos: 200 }) // the first is on its way
  assert.deepEqual(asks(other.patch({ xPos: 200 })), [])
})

test('several undos before a save: what they took back adds up, the oldest go past five', () => {
  const he = page()
  for (const xPos of [200, 210, 220, 230, 240, 250, 260]) he.saves({ xPos })
  he.undoes({ xPos: 260 }, { xPos: 250 })
  he.undoes({ xPos: 250 }, { xPos: 240 })
  assert.deepEqual(asks(he.patch({ xPos: 240 }))[0], [X, ['250', '260'], true, 10])
  he.undoes({ xPos: 240 }, { xPos: 100 })
  assert.deepEqual(asks(he.patch({ xPos: 100 }))[0][1], ['220', '230', '240', '250', '260'], 'the newest are the likeliest to be stored')
})

test('a second undo takes back what the first one put there: the room had it, and a teammate\'s save may have said it', () => {
  const he = page()
  he.saves({ xPos: 200 }, false)
  he.saves({ xPos: 250 }, false)
  he.undoes({ xPos: 250 }, { xPos: 200 })
  he.undoes({ xPos: 200 }, { xPos: 100 })
  assert.deepEqual(asks(he.patch({ xPos: 100 }))[0][1].toSorted(), ['200', '250'])
})

test('a note he deleted and brought back says nothing of what he had undone in it before', () => {
  const he = page()
  he.saves({ xPos: 200 }, false)
  he.undoes({ xPos: 200 }, { xPos: 100 })
  he.edits.mine({ type: 'onNodeDeleted', data: { id: 'a' } })
  assert.equal(he.patch({ xPos: 100, yPos: 51 })?.where, undefined)
})

test('a version drawn over what he had undone ends that: the same value later is no undo of before', () => {
  const he = page()
  he.saves({ xPos: 200 }, false)
  he.undoes({ xPos: 200 }, { xPos: 100 })
  he.edits.drewVersion(() => look(slate({ xPos: 100 })))
  assert.equal(asks(he.patch({ xPos: 100, yPos: 51 })).length > 0, true, 'it left his value as he had it')
  he.edits.drewVersion(() => look(slate({ xPos: 700 })))
  assert.equal(he.patch({ xPos: 100, yPos: 51 })?.where, undefined)
})

test('taking back his own Restore: the version\'s values are what he takes back, though no save of his said them', () => {
  const he = page()
  he.saves({ xPos: 200 })
  he.saves({ xPos: 210 })
  he.base = saveBaseOf(slate({ xPos: 700 })) // the version
  he.undoes({ xPos: 700 }, { xPos: 200 })
  assert.deepEqual(asks(he.patch({ xPos: 200 }))[0][1], ['210', '700'])
})

test('what he changes again after the undo is his own, without a question', () => {
  const he = page()
  he.saves({ xPos: 200 })
  he.undoes({ xPos: 200 }, { xPos: 100 })
  assert.deepEqual(asks(he.patch({ xPos: 700 })), [])
})

test('an answered save ends it; one that waits takes it along', () => {
  const he = page()
  he.saves({ xPos: 200 })
  he.undoes({ xPos: 200 }, { xPos: 100 })
  const kept = he.edits.stateFor ? he.edits.stateFor(he.base) : he.edits.state
  assert.equal(asks(withUndone(savePatch(he.base, slate({ xPos: 100 })), kept))[0][0], X)
  he.edits.drewTheirs({ base: saveBaseOf(slate({ xPos: 100 })), at: Date.now() + 1, answered: Date.now() + 1, made: Date.now(), before: look(slate({})), after: look(slate({})) })
  assert.equal(he.edits.state.undone.size, 0)
})

// ---- the server
const touches = (...all) => ({ revision: all.at(-1).revision, recentTouches: [3, 4, 5].filter((at) => all.every(({ revision }) => at < revision)).map((revision) => ({ revision, savesBy: 'ben', properties: [] })).concat(all) })
const touch = (revision, savesBy, ...paths) => ({ revision, savesBy, properties: paths.map((path) => ['a', path]) })
const ends = (patch, stored, seen = {}) => { const { stood, without } = whereStands(patch, { ...slate(stored), ...seen }, 'ben'); return { goes: (without(patch).changed ?? []).flatMap(({ paths }) => paths), stood: stood.map(({ path, value }) => [path, value]) } }
const undid = (more = {}) => { const he = page(); he.saves({ xPos: 200 }); he.undoes({ xPos: 200 }, { xPos: 100, ...more }); return he.patch({ xPos: 100, ...more }) }

test('the server takes it where the slate holds what he took back', () => {
  assert.deepEqual(ends(undid(), { xPos: 200 }, touches(touch(4, 'ben', X))), { goes: [X, Y], stood: [] })
})
test('and leaves what somebody else, or an agent, has saved since, even the value from before his step', () => {
  assert.deepEqual(ends(undid(), { xPos: 300 }, touches(touch(5, 'ana', X))), { goes: [], stood: [[X, '300'], [Y, '50']] })
  assert.deepEqual(ends(undid(), { xPos: 300 }, touches(touch(5, undefined, X))).goes, [])
  const he = page(); he.saves({ xPos: 200 }); he.saves({ xPos: 250 }); he.undoes({ xPos: 250 }, { xPos: 200 }) // she set 100 on purpose
  assert.deepEqual(ends(he.patch({ xPos: 200 }), { xPos: 100 }, touches(touch(6, 'ana', X))).goes, [])
})
test('another value alone is nobody\'s doing: the server writes some its own way', () => {
  assert.deepEqual(ends(undid(), { xPos: 300 }, touches(touch(5, 'ana', TEXT))).goes, [X, Y])
  assert.deepEqual(ends(undid(), { xPos: 300 }, { revision: 90, recentTouches: [touch(80, 'ana', TEXT)] }).goes, [], 'where its list of saves does not reach back, the value alone says')
})
test('a place stays or goes as one', () => {
  assert.deepEqual(ends(undid(), { xPos: 200, yPos: 700 }, touches(touch(5, 'ana', X, Y))), { goes: [], stood: [[X, '200'], [Y, '700']] })
})

test('what stood is told apart from words of his own, which are offered', () => {
  const he = page()
  he.saves({ xPos: 200, text: 'mine' })
  he.undoes({ xPos: 200, text: 'mine' }, { xPos: 100, text: 'one' })
  const patch = he.patch({ xPos: 100, text: 'one' })
  const stood = [{ id: 'a', path: X, value: '300' }, { id: 'a', path: Y, value: '50' }, { id: 'a', path: TEXT, value: '"hers"' }]
  assert.deepEqual(undoStood(patch, stood).map(({ path, value, over }) => [path, value, over]), [[X, '300', '100'], [Y, '50', '50'], [TEXT, '"hers"', '"one"']])
  assert.deepEqual(wordsLeft(besidesUndone(patch), stood), [])
})

// ---- the room
const HE = 1, SHE = 2, OTHER = 3
const drawn = (now, by, was = ['200', '100']) => besidesNewer(slate({ xPos: 100 }), slate(now), [{ id: 'a', path: X, was }], (_, path) => by[path], HE)
test('a page draws a teammate\'s undo where he was the last to change it, or where nobody is known and it shows what he took back', () => {
  assert.equal(drawn({ xPos: 200 }, { [X]: HE }).slate.nodes[0].options.xPos, 100)
  assert.equal(drawn({ xPos: 200 }, {}).kept.length, 0)
  assert.equal(drawn({ xPos: 444 }, { [X]: HE }).kept.length, 0, 'a value of his own from before that he does not name: his undo came after it')
  assert.equal(drawn({ xPos: 300 }, { [X]: SHE }).slate.nodes[0].options.xPos, 300)
  assert.equal(drawn({ xPos: 200 }, { [X]: OTHER }).slate.nodes[0].options.xPos, 200, 'the same value, put there by somebody else')
  assert.equal(drawn({ xPos: 300 }, {}).slate.nodes[0].options.xPos, 300)
})
test('half a place alone never moves a note', () => {
  const undone = [{ id: 'a', path: X, was: ['200'] }, { id: 'a', path: Y, was: ['60'] }]
  const { kept, slate: next } = besidesNewer(slate({ xPos: 100, yPos: 50 }), slate({ xPos: 200, yPos: 900 }), undone, (_, path) => (path === Y ? SHE : HE), HE)
  assert.deepEqual(kept.map(({ path }) => path).sort(), [X, Y])
  assert.deepEqual([next.nodes[0].options.xPos, next.nodes[0].options.yPos], [200, 900])
})
test('what stays was not changed by him, and a setting goes the same way', () => {
  const did = { changed: [{ id: 'a', keys: ['xPos', 'text'] }, { id: 'b', keys: ['xPos'] }], options: ['name'] }
  assert.deepEqual(didLess(did, [{ id: 'a', path: X }, { id: 'b', path: X }, { id: null, path: 'name' }]), { changed: [{ id: 'a', keys: ['text'] }], options: [] })
  const { slate: next } = besidesNewer(slate({}, { name: 'Old' }), slate({}, { name: 'Hers' }), [{ id: null, path: 'name', was: ['"His"'] }], () => SHE, HE)
  assert.equal(next.options.name, 'Hers')
})
test('after a refusal a page lays what stands only where it still shows the undone value, a place as one', () => {
  const values = [{ id: 'a', path: X, value: '300', over: '100' }, { id: 'a', path: Y, value: '50', over: '50' }]
  assert.equal(stillUndone(slate({ xPos: 100 }), values).length, 2)
  assert.equal(stillUndone(slate({ xPos: 350 }), values).length, 0)
  assert.equal(withThese(slate({ xPos: 100 }), values).nodes[0].options.xPos, 300)
})

test('a teammate\'s change drawn over the undo, made before it: said once; one made after it, by who had seen it, is theirs', () => {
  const he = page()
  he.saves({ xPos: 200 })
  he.undoes({ xPos: 200 }, { xPos: 100 })
  const over = (made) => he.edits.undoneOver({ made, before: look(slate({ xPos: 100 })), after: look(slate({ xPos: 300 })) })
  assert.deepEqual(over(Date.now() + 5000), [])
  assert.deepEqual(over(Date.now() - 5000), [{ id: 'a', path: X }])
  assert.deepEqual(over(Date.now() - 5000), [])
})

test('words of his that a teammate wrote over before the server had them are handed back to him', () => {
  const he = page()
  he.edits.mine?.({ type: 'onNodeTextChanged', data: { id: 'a', text: 'his' } })
  he.edits.state.own.set('a', 'his')
  assert.deepEqual(he.hears({ text: 'his' }, { text: 'hers' }).map(({ options }) => options.text), ['his'])
  assert.deepEqual(he.hears({ text: 'his' }, { text: 'his and hers' }), [])
  he.base = saveBaseOf(slate({ text: 'his' }))
  assert.deepEqual(he.hears({ text: 'his' }, { text: 'hers' }), [], 'the server had them: she wrote after')
})

test('the server names the words of others a save goes over: those saved last by somebody else, after what the page knew', () => {
  const touch = (revision, by, path = TEXT, id = 'a') => ({ revision, savesBy: by, properties: [[id, path]] })
  const held = (touches, more = { text: 'hers' }) => ({ ...slate(more), revision: 9, recentTouches: touches })
  const over = (current, to, since = 5) => wordsUnder(savePatch(saveBaseOf(slate()), to), current, 'he', since).map(({ options }) => [options.id, options.text])
  const his = slate({ text: 'his' }), gone = { ...slate(), nodes: [note('b')] }
  const hers = held([touch(6, 'she')])
  assert.deepEqual([over(hers, his), over(hers, gone)], [[['a', 'hers']], [['a', 'hers']]])
  assert.deepEqual(over(hers, slate({ xPos: 300 })), [], 'a move goes over no words')
  assert.deepEqual(over(hers, slate({ text: 'his and hers' })), [], 'they are in his')
  assert.deepEqual(over(hers, his, 6), [], 'his page knew them')
  assert.deepEqual(over(held([touch(6, 'she'), touch(7, 'he')]), his), [], 'the last to write it was himself')
  assert.deepEqual(over(held([touch(6, 'he'), touch(7, 'she', X)]), his), [], 'she moved it, he had written it')
  assert.deepEqual(over(held([touch(6, 'she')], { text: ' ' }), his), [], 'no words')
  assert.deepEqual(over(held([touch(6, 'she', '*')]), his), [['a', 'hers']], 'a note she added')
})

test('what a page knew of the words it goes over: what was saved, or what it drew of others since', () => {
  const he = page()
  const knew = () => he.edits.knew('a', he.base)
  assert.deepEqual(knew(), ['"one"'])
  he.hears({}, { text: 'hers' })
  assert.deepEqual(knew(), ['"hers"'])
  he.hears({ text: 'hers' }, { text: 'newer' })
  assert.deepEqual(knew(), ['"newer"'], 'only the last')
  assert.deepEqual(he.edits.knew('none', he.base), ['null'])
})

test('what a change says its things are now: words, places, sizes and what a whole slate names; and whether the page shows that still', () => {
  assert.deepEqual(saidValues({ type: 'onNodeTextChanged', data: { id: 'a', text: 'hi' } }), [['a', 'options.text', '"hi"']])
  assert.deepEqual(saidValues({ type: 'onNodesMove', data: { nodes: [{ id: 'a', x: 5, y: 6 }, { id: 'b' }] } }), [['a', X, '5'], ['a', Y, '6']])
  assert.deepEqual(saidValues({ type: 'onNodeResized', data: { id: 'a', width: 90, height: 40 } }).map(([, path, value]) => [path, value]), [['options.width', '90'], ['options.height', '40']])
  const whole = JSON.stringify(slate({ xPos: 7, text: 'not named' }, { name: 'New' }))
  assert.deepEqual(saidValues({ type: 'onSlateReplaced', data: { snapshot: whole, did: { changed: [{ id: 'a', keys: ['xPos'] }], options: ['name'] } } }), [['a', X, '7'], [null, 'name', '"New"']])
  assert.deepEqual(saidValues({ type: 'onSlateReplaced', data: { snapshot: whole } }), [], 'a whole slate that names nothing')
  assert.deepEqual([asSaid('7', '7.4'), asSaid('7', '8'), asSaid('"a"', '"a"'), asSaid('"a"', '"b"'), asSaid('null', '0')], [true, false, true, false, false])
})
