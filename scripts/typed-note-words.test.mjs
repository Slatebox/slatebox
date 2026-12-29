// Words typed in a note whose field was still open as the page went away (a closed tab, a crash, an empty battery) come back
// to the person who typed them, once, and never over anybody's newer words (imports/api/common/typed-words.mjs).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { KEPT_MS, TYPED_PREFIX, typedWords, whatNow } from '../web/app/imports/api/common/typed-words.mjs'

const browser = ({ full = false } = {}) => {
  const kept = new Map()
  let writes = 0
  return {
    get length() { return kept.size }, key: (i) => [...kept.keys()][i] ?? null,
    getItem: (key) => kept.get(key) ?? null, removeItem: (key) => { kept.delete(key) },
    setItem: (key, value) => { writes += 1; if (full) throw new DOMException('full', 'QuotaExceededError'); kept.set(key, String(value)) },
    keys: () => [...kept.keys()], writes: () => writes,
  }
}
const at = (storage, { userId = 'mara', slateId = 's1', page = 'p1', now = 1000, cleared = () => false } = {}) =>
  typedWords({ storage, userId, slateId, page, now: () => now, cleared })
const typing = { noteId: 'a', text: 'First send five', opened: 'Alpha', saved: true, note: null }

test('words typed in an open field are there for the next page of the same person and slate', () => {
  const storage = browser()
  at(storage).keep(typing)
  const [found] = at(storage, { page: 'p2', now: 5000 }).waiting()
  assert.deepEqual([found.noteId, found.text, found.opened], ['a', 'First send five', 'Alpha'])
})

test('nothing is written while the words have not changed, nor for a field that says what it said when it opened', () => {
  const storage = browser(), mine = at(storage)
  mine.keep({ ...typing, text: 'Alpha' })
  assert.equal(storage.writes(), 0)
  mine.keep(typing); mine.keep(typing); mine.keep({ ...typing })
  assert.equal(storage.writes(), 1)
  mine.keep({ ...typing, text: 'Alpha' }) // typed back to what it was: nothing is owed any more
  assert.deepEqual(storage.keys(), [])
})

test('another person at this computer, another slate and a visitor without an account never get them', () => {
  const storage = browser()
  at(storage).keep(typing)
  for (const who of [{ userId: 'dev' }, { slateId: 's2' }, { userId: null }, { userId: 'mar' }, { userId: 'mara:s1' }]) assert.deepEqual(at(storage, { page: 'p2', ...who }).waiting(), [], JSON.stringify(who))
})

test('once they are cleared at a sign-out, a page that is still open does not write them again', () => {
  const storage = browser()
  let out = false
  const mine = at(storage, { cleared: () => out })
  mine.keep(typing)
  for (const key of storage.keys()) storage.removeItem(key)
  out = true
  mine.keep({ ...typing, text: 'First send five to ourselves' })
  assert.deepEqual(storage.keys(), [])
})

test('after seven days they are gone, from the browser too', () => {
  const storage = browser()
  at(storage, { now: 0 }).keep(typing)
  assert.equal(at(storage, { page: 'p2', now: KEPT_MS - 1 }).waiting().length, 1)
  assert.equal(at(storage, { page: 'p2', now: KEPT_MS }).waiting().length, 0)
  assert.deepEqual(storage.keys(), [])
  assert.equal(KEPT_MS, 7 * 24 * 60 * 60 * 1000)
})

test('two tabs of one slate keep their own; dropping one leaves the other', () => {
  const storage = browser(), one = at(storage, { page: 'p1' }), two = at(storage, { page: 'p2' })
  one.keep(typing); two.keep({ ...typing, noteId: 'b', text: 'Bravo, sharper', opened: 'Bravo' })
  one.drop('a')
  assert.deepEqual(at(storage, { page: 'p3' }).waiting().map((d) => d.noteId), ['b'])
})

test('of one note typed in by two pages, the later words are offered', () => {
  const storage = browser()
  at(storage, { page: 'p1', now: 10 }).keep(typing)
  at(storage, { page: 'p2', now: 20 }).keep({ ...typing, text: 'Later' })
  assert.deepEqual(at(storage, { page: 'p3', now: 30 }).waiting().map((d) => d.text), ['Later'])
})

test('a browser that is full, blocked or holds something else never stops the typing', () => {
  const full = at(browser({ full: true }))
  assert.doesNotThrow(() => full.keep(typing))
  const none = typedWords({ storage: null, userId: 'mara', slateId: 's1', page: 'p1' })
  assert.doesNotThrow(() => { none.keep(typing); none.drop('a') })
  assert.deepEqual(none.waiting(), [])
  const odd = browser()
  odd.setItem(`${TYPED_PREFIX}mara:s1:p0:a`, '{"text":'); odd.setItem(`${TYPED_PREFIX}mara:s1:p0:b`, '7'); odd.setItem(`${TYPED_PREFIX}mara:s1:p0:c`, '{"noteId":"c","text":{}}')
  assert.deepEqual(at(odd).waiting(), [])
})

test('the note still says what it said: the words go back. Somebody changed it: the person chooses. They arrived after all: nothing', () => {
  assert.equal(whatNow(typing, { text: 'Alpha' }), 'back')
  assert.equal(whatNow(typing, { text: 'Alpha, by Dev' }), 'choose')
  assert.equal(whatNow(typing, { text: 'First send five' }), 'none')
  assert.equal(whatNow({ ...typing, opened: '' }, { text: undefined }), 'back')
})

test('a note the slate never got comes back in its place, once; a note somebody deleted does not', () => {
  const fresh = { ...typing, opened: '', saved: false, note: { id: 'a', xPos: 10, yPos: 20, width: 130, height: 80 } }
  assert.equal(whatNow(fresh, null), 'make')
  assert.equal(whatNow(fresh, { text: '' }), 'back') // its save did arrive: the same note, not a second one
  assert.equal(whatNow({ ...fresh, saved: true }, null), 'gone')
  assert.equal(whatNow({ ...fresh, note: null }, null), 'gone')
})

test('a slate that may not be edited any more: nothing is written, the words are only told to who typed them', () => {
  for (const note of [{ text: 'Alpha' }, { text: 'Changed' }, null]) assert.equal(whatNow(typing, note, { mayEdit: false }), 'gone')
  assert.equal(whatNow(typing, { text: 'First send five' }, { mayEdit: false }), 'none')
})

test('given back or let go, they are not offered a second time, whichever page kept them', () => {
  const storage = browser()
  at(storage, { page: 'p1' }).keep(typing); at(storage, { page: 'p2' }).keep({ ...typing, text: 'Later' })
  const next = at(storage, { page: 'p3' })
  next.settle('a')
  assert.deepEqual(next.waiting(), [])
  assert.deepEqual(storage.keys(), [])
})
