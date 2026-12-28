import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { STARTER_BOARDS, isBlankSlate, listIsBare, starterPath } from '../web/app/imports/ui/common/starterBoards.mjs'
import { readCopyRequest } from '../web/app/imports/ui/components/library/gallery/galleryCopy.mjs'
import { catalogEntry } from '../web/app/imports/api/common/library.mjs'

// My slates of a new account, and a blank slate's card (design walk 2026-12-21).
const app = (path) => new URL(`../web/app/${path}`, import.meta.url)
const ui = (path) => readFileSync(app(`imports/ui/${path}`), 'utf8')

test('each starter is a real library board under its own name, with its picture, opened as a copy', () => {
  assert.ok(STARTER_BOARDS.length >= 3)
  for (const board of STARTER_BOARDS) {
    assert.equal(catalogEntry(board.id)?.name, board.name)
    assert.ok(existsSync(app(`public/library/${board.id}-still.svg`)), board.id)
    assert.equal(readCopyRequest(new URL(starterPath(board), 'http://x').search).copy, true)
  }
})

test('the list tools wait for the first slates, and never leave while a search or a filter is on', () => {
  const none = { type: 'mine', signedIn: true, answer: { ok: true, total: 0 } }
  assert.equal(listIsBare(none), true)
  for (const more of [{ answer: null }, { answer: { ok: false } }, { answer: { ok: true, total: 1 } }, { filtered: true }, { courseSlates: 2 }, { type: 'team' }, { type: 'project' }]) {
    assert.equal(listIsBare({ ...none, ...more }), false, JSON.stringify(more))
  }
  const list = ui('components/DisplaySlates.jsx')
  // words, tags, or an answer to them say nothing of the whole list: the search field is not taken away while somebody types
  assert.match(list, /listIsBare\(\{ type, signedIn: Boolean\(Meteor\.userId\(\)\), answer, filtered: filtered \|\| answer\?\.filtered === true, courseSlates: courseCount \}\)/)
  assert.match(list, /showFilter=\{!answer \|\| filtered \|\| answer\.filtered === true \|\| total > 0 \|\| courseCount > 0\}/)
  assert.match(list, /bare \? \(\s*<StarterBoards/)
})

test('a slate with nothing on it has a drawn picture; one note or board and it is its own picture', () => {
  assert.equal(isBlankSlate({ nodes: [] }), true)
  assert.equal(isBlankSlate({ nodes: [], boards: {} }), true)
  assert.equal(isBlankSlate({ nodes: [{}] }), false)
  assert.equal(isBlankSlate({ nodes: [], creative: { model: { kind: 'workshop' } } }), false)
  assert.equal(isBlankSlate({ nodes: [], boards: { b1: { model: {} } } }), false)
  assert.match(ui('components/DisplaySlates.jsx'), /isBlankSlate\(slate\) \? <BlankPicture \/> : <ListPicture slate=\{slate\}/)
})
