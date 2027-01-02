// The helper the page tests take their data from (scripts/lib/as-given.mjs): it gives what the server gives, no more.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'
import { courseAsGiven, talkAsGiven, withFields } from './lib/as-given.mjs'

test('a list of fields reads as the database reads it: its id and those, in every row of a list', () => {
  const doc = { _id: 'a', name: 'x', options: { style: { color: 'red', image: 'pic' }, secret: 1 }, nodes: [{ options: { id: '1', text: 'One', note: 'n' }, extra: 1 }, { options: { id: '2' } }], boards: { b1: { model: { kind: 'k' } } } }
  assert.deepEqual(withFields(doc, { 'options.style.color': 1, 'nodes.options.id': 1, 'nodes.options.text': 1, boards: 1, gone: 1 }), {
    _id: 'a', options: { style: { color: 'red' } }, nodes: [{ options: { id: '1', text: 'One' } }, { options: { id: '2' } }], boards: { b1: { model: { kind: 'k' } } },
  })
  assert.equal(doc.nodes[0].extra, 1, 'the document itself is not touched')
})

test('a course as given: every board and stop is there, without what only its maker has', () => {
  for (const entry of LIBRARY_COURSES) {
    const made = compiledCourse(entry), given = courseAsGiven(entry)
    assert.deepEqual(given.tour.steps.map((step) => step.id), made.tour.steps.map((step) => step.id), entry.slug)
    for (const [i, slate] of given.slates.entries()) {
      assert.deepEqual(slate.boards.map((board) => board.id).sort(), made.slates[i].boards.map((board) => board.id).sort(), entry.slug)
      assert.equal(slate.json.nodes.length, made.slates[i].nodes.length, entry.slug)
      const notes = new Set(slate.json.nodes.map((node) => node.options.id))
      for (const board of slate.boards) {
        assert.equal('footprint' in board, false, `${entry.slug} ${board.id}: footprint`)
        // (its question and its frame are named since 2027-01-01, as notes that are on the slate anyway: the player frames the stop by them)
        for (const key of ['plate', 'prompt']) if (board[key]) assert.ok(notes.has(board[key]), `${entry.slug} ${board.id}: ${key} names no note of the slate`)
      }
    }
    // (another stop's own card may say the same words: a lesson teaches what is asked after it)
    for (const [id, { reveal }] of Object.entries(made.releases)) {
      if (!reveal) continue
      const stop = id.replace(/__board$/, ''), cards = given.slates.flatMap((slate) => [slate.json, slate.shell.json]).flatMap((json) => json.nodes).filter((node) => node.options.id.startsWith(`${stop}__`))
      const text = JSON.stringify([given.tour, given.script, given.slates.map((slate) => [slate.boards, slate.shell.boards]), cards])
      assert.equal(text.includes(JSON.stringify(reveal).slice(1, -1)), false, `${entry.slug} ${id}: words given only after an answer`)
    }
  }
})

test('a talk as given: a person\'s picture, a comment and every other key stay behind, the steps are the checked ones', () => {
  const note = (id, more = {}) => ({ options: { id, text: id, xPos: 0, yPos: 0, width: 200, height: 100, vectorPath: 'rectangle', ...more }, relationships: { associations: [] } })
  const slate = { options: { name: 'Plan', containerStyle: { backgroundColor: '#ffffff' }, isPrivate: true }, nodes: [note('a', { image: 'https://example.com/me.png', comments: [{ text: 'between us' }] }), note('b')] }
  const deck = { version: 5, steps: [{ box: { x: 0, y: 0, width: 200, height: 100 }, lit: ['a'], mine: 'x' }] }
  const given = talkAsGiven({ slate, deck })
  assert.deepEqual(given.slateJSON.nodes.map((one) => one.options.id), ['a', 'b'])
  assert.doesNotMatch(JSON.stringify(given), /me\.png|between us|isPrivate|"mine"/)
  assert.deepEqual(given.deck.steps.map((step) => [step.box, step.lit]), [[{ x: 0, y: 0, width: 200, height: 100 }, ['a']]])
})
