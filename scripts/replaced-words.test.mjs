// Words of a person's that a teammate's save went over, as the Versions panel offers them (imports/api/common/replaced-words.mjs).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { REPLACED_WORDS, noteWith, shortWords } from '../web/app/imports/api/common/replaced-words.mjs'

const note = (id, text) => ({ options: { id, text, xPos: 40, yPos: 10, width: 100 }, relationships: { associations: [{ childId: 'z' }] } })

test('back into the note: just the words where it is on the slate, the whole note where it is gone, nothing where nobody knows it', () => {
  const version = { nodes: [note('a', 'as it was')] }
  assert.deepEqual(noteWith({ id: 'a', text: 'mine' }, true, null), { options: { id: 'a', text: 'mine' }, relationships: { associations: [] } })
  assert.deepEqual(noteWith({ id: 'a', text: 'mine' }, false, version), note('a', 'mine'))
  assert.equal(version.nodes[0].options.text, 'as it was')
  assert.equal(noteWith({ id: 'b', text: 'mine' }, false, version), null)
})

test('a long text is short in the list only', () => {
  assert.equal(shortWords('  two\n lines '), 'two lines')
  assert.equal(shortWords('x'.repeat(400)).length, 280)
})

test('the panel: the words come first, the whole slate only after a question that says others\' later work goes back and that it can be undone', () => {
  const read = (name) => readFileSync(new URL(`../web/app/imports/ui/components/slate/${name}.jsx`, import.meta.url), 'utf8')
  const list = read('ReplacedWords')
  assert.ok(list.indexOf('Put back in the note') < list.indexOf('Put the whole slate back'))
  assert.equal(list.match(/onWhole\(row\) \}\}/g).length, 1)
  assert.match(list, /asks === row\._id \? \([\s\S]*onWhole\(row\)[\s\S]*REPLACED_WORDS\.ask/)
  assert.match(REPLACED_WORDS.ask, /also what others did.*undo this/)
  // in the panel they stand before the versions to click
  const panel = read('SlateSnapshots')
  assert.ok(panel.indexOf('<ReplacedWords ') > 0 && panel.indexOf('<ReplacedWords ') < panel.indexOf('data-versions='))
})

test('"Put back in the note" closes the panel only when the page can do it, and says so when it can\'t', () => {
  const read = (name) => readFileSync(new URL(`../web/app/imports/${name}`, import.meta.url), 'utf8')
  const panel = read('ui/components/slate/SlateSnapshots.jsx')
  assert.match(panel, /if \(!putWordsBack\(\[note\][\s\S]{0,160}?cannot\)\) return REPLACED_WORDS\.notNow\n\s+closeSlateSnapshots\(\)/)
  assert.match(read('ui/pages/Canvas.jsx'), /putWordsBack=\{\(notes, done, cannot\) => putWordsBack\(id, notes, done, cannot\)\}/)
  assert.match(read('api/client/offlineCanvas.js'), /if \(!asTheyWere \|\| !mayWrite\?\.\(\)\) return false/)
})
