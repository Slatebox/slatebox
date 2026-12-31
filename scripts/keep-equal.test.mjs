// A slate's page drew 800 to 1,000 components again each time a value it listens to was set to what it was already (2026-12-31).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { drawsTheirs, keepEqual, slateShown } from '../web/app/imports/api/common/keep-equal.mjs'
import { gathered } from '../web/app/imports/api/common/gathered.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const { atom, createStore } = createRequire(new URL('../web/app/package.json', import.meta.url))('jotai/vanilla')

test('a shared value set to what it is already tells nobody; set to anything else, it does', () => {
  const store = createStore(), privacy = atom({ isPrivate: true, isPublic: false, isUnlisted: false }), kept = atom(new Set())
  let told = 0
  store.sub(privacy, () => { told += 1 }); store.sub(kept, () => { told += 1 })
  store.set(privacy, keepEqual({ isPublic: false, isPrivate: true, isUnlisted: false }))
  store.set(kept, keepEqual(new Set()))
  assert.equal(told, 0)
  store.set(privacy, keepEqual({ isPublic: true, isPrivate: false, isUnlisted: false }))
  assert.deepEqual([told, store.get(privacy).isPublic], [1, true])
  store.set(kept, keepEqual(new Set(['a', 'b'])))
  store.set(kept, keepEqual(new Set(['b', 'a'])))
  assert.deepEqual([told, [...store.get(kept)]], [2, ['a', 'b']])
  store.set(kept, keepEqual(new Set(['a'])))
  assert.deepEqual([told, [...store.get(kept)]], [3, ['a']])
})

test('what differs a little is not the same', () => {
  const pairs = [[{}, { isPublic: false }], [{ a: [1, 2] }, { a: [2, 1] }], [new Map([['a', 1]]), new Map([['a', 2]])], [null, {}], [undefined, null], [{ a: { b: 1 } }, { a: { b: 2 } }]]
  for (const [was, now] of pairs) assert.equal(keepEqual(now)(was), now)
  const deep = { a: { x: 1, y: [{ p: 1, q: 2 }] } }
  assert.equal(keepEqual({ a: { y: [{ q: 2, p: 1 }], x: 1 } })(deep), deep)
})

/** A canvas page's part of it: its slate's text, and what it drew. */
function page(text = 'six notes') {
  const shown = slateShown(), drawn = [], due = [], now = { text }
  const drawSlate = () => { shown.text = now.text; drawn.push('slate') }
  const soon = gathered(drawsTheirs({ shown, read: () => now.text, drawSlate, drawBar: () => drawn.push('bar') }), { later: (go) => due.push(go) })
  drawSlate(); drawn.length = 0 // (as it opened)
  return { drawn, hears: (panels, after) => { if (after !== undefined) now.text = after; soon(panels) }, waits: () => { while (due.length) due.shift()() } }
}

test('a room that says once more what the slate has already draws nothing', () => {
  const one = page()
  for (let k = 0; k < 6; k += 1) one.hears(true)
  one.waits()
  assert.deepEqual(one.drawn, [])
})

test("a teammate's note that is new here is drawn, the bar with it, and once", () => {
  const one = page()
  one.hears(true); one.hears(true, 'seven notes'); one.waits()
  assert.deepEqual(one.drawn, ['slate', 'bar'])
  one.hears(true); one.waits()
  assert.deepEqual(one.drawn, ['slate', 'bar'], 'said once more: nothing')
})

test("a teammate's words or color reach the open bar, also where a later change brings the slate back to what it was", () => {
  const one = page()
  one.hears(false, 'six notes, one red'); one.waits()
  assert.deepEqual(one.drawn, ['bar'])
  one.hears(true, 'six notes'); one.waits() // (the color taken back, with a note that came and went)
  assert.deepEqual(one.drawn, ['bar', 'slate', 'bar'])
})

test('a slate that is not there yet, or is gone, is asked nothing', () => {
  const drawn = [], shown = slateShown()
  drawsTheirs({ shown, read: () => null, drawSlate: () => drawn.push('slate'), drawBar: () => drawn.push('bar') })(true)
  assert.deepEqual(drawn, ['bar'])
})

test('the page asks this wherever the value may be what it is already', () => {
  const canvas = read('web/app/imports/ui/pages/Canvas.jsx')
  assert.equal(canvas.match(/setSlatePrivacy\(/g).length, canvas.match(/setSlatePrivacy\(keepEqual\(/g).length)
  assert.match(canvas, /const text = slate\.current\.exportJSON\(\)\n\s*onPage\.current\.text = text\n/, 'each draw of the slate says as what')
  const follows = read('web/app/imports/ui/components/slate/SlateSharing.jsx').match(/useEffect\(\(\) => \{\n\s*if \(visibility\) (.*)\n\s*\}, \[slateId, visibility\]\)/)
  assert.match(follows[1], /^setSlatePrivacy\(keepEqual\(/)
  const recipes = read('enterprise/client/recipes/CanvasRecipes.jsx')
  assert.equal(recipes.match(/\bsetIds\((?!keepEqual\()/g), null)
})
