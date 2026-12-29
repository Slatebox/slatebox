// The page's side of the words kept while a note's field is open (imports/api/client/typedWords.js): when it looks, when it
// writes and when it lets go, with a stand-in for the browser and the slate.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { saveBaseOf } from '../web/app/imports/api/common/slate-save-patch.mjs'

const read = (path) => readFileSync(new URL(`../web/app/imports/${path}`, import.meta.url), 'utf8')
const source = read('api/client/typedWords.js')
  .replace(/^import .*$/gm, '').replace(/^export (const|function|async function)/gm, '$1')
const make = (world) => new Function('window', 'document', 'CSS', 'KeyboardEvent', 'BroadcastChannel', 'setTimeout', 'clearTimeout', 'typedWords', 'whatNow', 'TYPED_PREFIX', 'signingOut', 'leftHere',
  `${source}\nreturn { followTyping, onceSaved, giveBack, takeBack, whatWaits, writeInto, fieldOpen }`)(world.window, world.document, { escape: String }, class { constructor(type, options) { Object.assign(this, { type }, options) } }, undefined,
  world.setTimeout, world.clearTimeout, () => null, world.whatNow, 'slatebox:typed:', () => false, () => false)

// (what a page remembers of its last save, made by the save's own code: a stand-in of another shape once hid a fault here)
const base = (text) => saveBaseOf({ options: {}, nodes: text === null ? [] : [{ options: { id: 'a', text } }] })

const target = () => {
  const on = new Map()
  return { addEventListener: (type, run) => on.set(type, run), removeEventListener: (type) => on.delete(type), say: (type, event = {}) => on.get(type)?.(event), on }
}
function world() {
  const timers = new Map()
  let next = 1
  const window = target(), document = { ...target(), visibilityState: 'visible', activeElement: null, body: {} }
  const element = { ...target(), isConnected: true, querySelector: () => null }
  const run = () => { const all = [...timers.values()]; timers.clear(); for (const go of all) go() }
  const node = { id: 'a', options: { text: 'Alpha', x: 1, y: 2, width: 3, height: 4, picture: 'p'.repeat(5000) }, editor: { draft: () => (field.open ? { text: field.text, since: { text: node.options.text } } : null) } }
  const field = { open: true, text: 'Alpha', get isConnected() { return this.open }, closest(what) { return what === '.sb-inline-editor' ? field : { getAttribute: () => 'a' } } }
  const calls = []
  const words = { keep: (one) => calls.push(['keep', one.text, one]), drop: (id) => calls.push(['drop', id]) }
  const slate = { v2: { element, getNode: () => node }, saveBase: base('Alpha') }
  return { timers, run, window, document, element, node, field, calls, words, slate, setTimeout: (go) => { timers.set(next, go); return next++ }, clearTimeout: (id) => timers.delete(id) }
}

test('a page nobody types in has nothing running; ten keys in a second are one look', () => {
  const w = world(), page = make(w)
  page.followTyping({ slate: w.slate, words: w.words })
  assert.equal(w.timers.size, 0)
  for (let i = 0; i < 10; i += 1) { w.field.text += 'x'; w.element.say('input', { target: w.field }) }
  assert.equal(w.timers.size, 1)
  assert.deepEqual(w.calls, [])
  w.run()
  assert.deepEqual(w.calls.map(([what, text]) => [what, text]), [['keep', 'Alphaxxxxxxxxxx']])
  assert.equal(w.timers.size, 0, 'and none again before the next key')
})

test('a card on a board, a learner\'s own answer among them: nothing of it is kept here', () => {
  const w = world(), page = make(w)
  w.slate.v2.governanceOf = (node) => (node === w.node ? { policy: {} } : null)
  page.followTyping({ slate: w.slate, words: w.words })
  w.field.text = 'My own answer'; w.element.say('input', { target: w.field }); w.run()
  w.window.say('pagehide')
  assert.deepEqual([w.calls, w.timers.size], [[], 0])
})

test('the page goes away with the field open: the last words are kept at once', () => {
  for (const [on, type] of [['window', 'pagehide'], ['document', 'visibilitychange']]) {
    const w = world(), page = make(w)
    page.followTyping({ slate: w.slate, words: w.words })
    w.field.text = 'last words'; w.element.say('input', { target: w.field })
    w.document.visibilityState = 'hidden'
    w[on].say(type)
    assert.equal(w.calls.at(-1)[1], 'last words', type)
  }
})

test('the field closes: its copy goes once the note is saved with those words, not before', () => {
  const w = world(), page = make(w)
  page.followTyping({ slate: w.slate, words: w.words })
  w.field.text = 'typed'; w.element.say('input', { target: w.field }); w.run()
  w.field.open = false; w.node.options.text = 'typed'; w.element.say('focusout', { target: w.field }); w.run(); w.run()
  assert.ok(w.calls.every(([what, text]) => what === 'keep' && text === 'typed'), 'the words are on this page only')
  w.slate.saveBase = base('typed'); w.run()
  assert.deepEqual(w.calls.at(-1), ['drop', 'a'])
  assert.equal(w.timers.size, 0, 'nothing runs on')
})

test('letters typed in the last second before the field closes are in the copy too', () => {
  const w = world(), page = make(w)
  page.followTyping({ slate: w.slate, words: w.words })
  w.field.text = 'typ'; w.element.say('input', { target: w.field }); w.run()
  w.field.text = 'typed'; w.element.say('input', { target: w.field })
  w.field.open = false; w.node.options.text = 'typed'; w.element.say('focusout', { target: w.field }); w.run()
  assert.deepEqual(w.calls.map(([what, text]) => [what, text]).filter(([, text], at, all) => text !== all[at - 1]?.[1]), [['keep', 'typ'], ['keep', 'typed']])
})

test('what the page itself did to the note after closing it ends the copy too: Undo, other words, the note deleted', () => {
  for (const after of ['Alpha', null]) {
    const w = world(), page = make(w)
    page.followTyping({ slate: w.slate, words: w.words })
    w.field.text = 'typed'; w.element.say('input', { target: w.field }); w.run()
    w.field.open = false; w.node.options.text = 'typed'; w.element.say('focusout', { target: w.field }); w.run()
    if (after === null) w.slate.v2.getNode = () => null; else w.node.options.text = after
    w.run()
    assert.deepEqual(w.calls.at(-1), ['drop', 'a'])
    assert.equal(w.timers.size, 0)
  }
})

test('the same note opened again before its save: the copy is the new field\'s, and the first save does not take it', () => {
  const w = world(), page = make(w)
  page.followTyping({ slate: w.slate, words: w.words })
  w.field.text = 'typed'; w.element.say('input', { target: w.field }); w.run()
  w.field.open = false; w.node.options.text = 'typed'; w.element.say('focusout', { target: w.field }); w.run()
  w.field.open = true; w.field.text = 'typed more'; w.element.say('input', { target: w.field })
  w.slate.saveBase = base('typed'); w.run()
  assert.ok(w.calls.every(([what]) => what === 'keep'))
  assert.equal(w.calls.at(-1)[1], 'typed more')
})

test('the field closes without its words: its copy goes at once. The canvas goes with the field open (Back): the copy stays', () => {
  const w = world(), page = make(w)
  page.followTyping({ slate: w.slate, words: w.words })
  w.field.text = 'typed'; w.element.say('input', { target: w.field }); w.run()
  w.field.open = false; w.element.say('focusout', { target: w.field }); w.run()
  assert.deepEqual(w.calls.at(-1), ['drop', 'a'])

  const back = world(), stop = make(back).followTyping({ slate: back.slate, words: back.words })
  back.field.text = 'typed'; back.element.say('input', { target: back.field }); back.run()
  back.field.open = false; back.element.isConnected = false; stop()
  assert.deepEqual(back.calls.map(([what]) => what), ['keep'])
})

test('a note the server never had is kept with its place, without its pictures; one it has is not', () => {
  const w = world(), page = make(w)
  page.followTyping({ slate: w.slate, words: w.words })
  w.field.text = 'one'; w.element.say('input', { target: w.field }); w.run()
  assert.deepEqual([w.calls[0][2].saved, w.calls[0][2].note], [true, null])
  w.slate.saveBase = base(null)
  w.field.text = 'two'; w.element.say('input', { target: w.field }); w.run()
  assert.equal(w.calls[1][2].saved, false)
  assert.deepEqual(w.calls[1][2].note, { id: 'a', text: 'Alpha', x: 1, y: 2, width: 3, height: 4 })
})

test('taken back only while the note still says those words', () => {
  const w = world(), page = make(w)
  w.node.options.text = 'By Dev'
  assert.equal(page.takeBack(w.slate, { noteId: 'a', now: 'back', text: 'mine', opened: 'Alpha' }), false)
  assert.equal(w.node.options.text, 'By Dev')
})

test('the card: one at the bottom at a time, and its words', () => {
  const card = read('ui/components/presence/TypedWords.jsx')
  assert.match(card, /useBottomTurn\('typed', Boolean\(line\)\)/)
  for (const said of ['The words you were typing are back.', 'Undo', 'Use mine', 'Keep theirs']) assert.ok(card.includes(said), said)
})
