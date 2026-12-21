// What a person is offered to keep when they may not edit a slate any more: their own unsaved words, never what
// others wrote (web/app/imports/api/common/own-words.mjs).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { copyOfWords, followEdits, notesNamed, notesWritten, ownOnly } from '../web/app/imports/api/common/own-words.mjs'
import { saveBaseOf } from '../web/app/imports/api/common/slate-save-patch.mjs'
import { waitingAsText } from '../web/app/imports/api/common/offline-slates.mjs'

const note = (id, text, more = {}) => ({ options: { id, text, xPos: 1, ...more }, relationships: { associations: [] } })
const base = { options: { id: 's', name: 'Plan' }, nodes: [note('a', 'A'), note('b', 'B'), note('c', 'C')] }
const page = (nodes, options = {}) => ({ slate: { options: { ...base.options, ...options }, nodes }, saveBase: saveBaseOf(base), at: 0 })
const words = (entry) => Object.fromEntries(entry.slate.nodes.map((one) => [one.options.id, one.options.text]))

test('others\' notes, rewordings, moves and deletions are left out; the person\'s own stay', () => {
  const edits = followEdits()
  edits.mine({ type: 'onNodeAdded', data: { nodes: [note('mine', 'x')] } })
  edits.mine([{ type: 'onNodeTextChanged', data: { id: 'a', text: 'A by me' } }])
  edits.theirs({ type: 'onNodeAdded', data: { id: 'theirs' } })
  edits.theirs({ type: 'onNodeTextChanged', data: { id: 'b', text: 'B, secret since' } })
  edits.theirs({ type: 'onNodeDeleted', data: { id: 'c' } })
  edits.theirs({ type: 'onSlateNameChanged', data: { name: 'Renamed since' } })
  const own = ownOnly(page([note('a', 'A by me'), note('b', 'B, secret since'), note('mine', 'My note'), note('theirs', 'Their note')], { name: 'Renamed since' }), edits.state)
  assert.deepEqual(words(own), { a: 'A by me', b: 'B', mine: 'My note', c: 'C' })
  assert.equal(own.slate.options.name, 'Plan')
  assert.deepEqual(notesWritten(own).map((one) => one.options.id).sort(), ['a', 'mine'])
  const text = waitingAsText([own])
  assert.match(text, /My note/)
  assert.doesNotMatch(text, /secret|Their note|Renamed/)
  assert.doesNotMatch(JSON.stringify(copyOfWords([own], { id: 'new', shareId: 'share' })), /secret|Their note|Renamed/)
})

test('a note someone wrote over afterwards: the person keeps what they typed', () => {
  const edits = followEdits()
  edits.mine({ type: 'onNodeTextChanged', data: { id: 'a', text: 'A by me' } })
  edits.theirs({ type: 'onNodeTextChanged', data: { id: 'a', text: 'A, secret since' } })
  const own = ownOnly(page([note('a', 'A, secret since'), note('b', 'B'), note('c', 'C')]), edits.state)
  assert.equal(words(own).a, 'A by me')
})

test('someone else replaced the whole slate (an undo): only notes this person touched count as theirs', () => {
  const edits = followEdits()
  edits.mine({ type: 'onNodeTextChanged', data: { id: 'a', text: 'A by me' } })
  edits.theirs({ type: 'onSlateReplaced', data: { snapshot: '{}' } })
  const own = ownOnly(page([note('a', 'A by me'), note('b', 'B, secret since'), note('c', 'C'), note('new', 'secret too')]), edits.state)
  assert.deepEqual(words(own), { a: 'A by me', b: 'B', c: 'C' })
})

test('the copy: a new private slate with the words, their places, and only the lines between them', () => {
  const edits = followEdits()
  const linked = { ...note('m1', 'One'), relationships: { associations: [{ parentId: 'm1', childId: 'm2' }, { parentId: 'm1', childId: 'b' }] } }
  edits.mine({ type: 'onNodeAdded', data: [{ id: 'm1' }, { id: 'm2' }] })
  const own = ownOnly(page([...base.nodes, linked, note('m2', 'Two'), note('m3', '  ')]), edits.state)
  const copy = copyOfWords([own], { id: 'new', shareId: 'share' })
  assert.deepEqual(copy.nodes.map((one) => one.options.id), ['m1', 'm2'])
  assert.deepEqual(copy.nodes[0].relationships.associations, [{ parentId: 'm1', childId: 'm2' }])
  assert.deepEqual(copy.options, { id: 'new', name: 'My changes to Plan', isPrivate: true, isPublic: false, isUnlisted: false })
  assert.equal(copy.shareId, 'share')
})

test('nothing of theirs: nothing to keep', () => {
  const edits = followEdits()
  edits.theirs({ type: 'onNodeTextChanged', data: { id: 'b', text: 'since' } })
  assert.deepEqual(notesWritten(ownOnly(page([note('a', 'A'), note('b', 'since'), note('c', 'C')]), edits.state)), [])
})

test('the notes a change names', () => {
  assert.deepEqual([...notesNamed({ nodeOptions: [{ id: 'a' }], nodeIds: ['b'], nodes: [{ options: { id: 'c' } }], nodeId: 'd', x: 1 })].sort(), ['a', 'b', 'c', 'd'])
})
