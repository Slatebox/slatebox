// The studio look comes with the rulebook (slateboxjs/workshops/behaviour). A page that shows a marked board fetches it
// first, and one that has not is never left with a board it cannot draw. This file must not load the rulebook at the top.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { rulebookLoaded, studioBoard, validateWorkshop } from 'slateboxjs/workshops/model'
import { catalogPreset } from 'slateboxjs/catalog'
import { boardNeedsRules } from '../web/app/imports/api/common/workshop-phone-view.mjs'
import { askedBoards, withQuestions } from '../web/app/imports/api/common/learn/asked-boards.mjs'
import { buildQuizBoard } from '../web/app/imports/api/common/learn/quiz.mjs'

const path = () => validateWorkshop(catalogPreset('decision-path'))

test('a board in the studio look asks for the rulebook, the same board made before does not', () => {
  assert.equal(boardNeedsRules(path()), false)
  assert.equal(boardNeedsRules(studioBoard(path())), true)
  assert.equal(boardNeedsRules(null), false)
})

test('the canvas and the new slate both ask that one question', () => {
  const read = (file) => readFileSync(new URL('../web/app/imports/' + file, import.meta.url), 'utf8')
  assert.match(read('ui/components/workshop/useWorkshopOnCanvas.js'), /const hasRules = boardNeedsRules\(workshop\)/)
  assert.match(read('api/client/createSlate.js'), /boardNeedsRules\(workshop\)/)
  assert.match(read('ui/components/presentations/questionStage.js'), /await loadBoardKit\(dressed\.workshop\)/)
})

test('a presented question is drawn plain where the rulebook is not there yet, and in the look where it is', async () => {
  const { workshop } = buildQuizBoard({ title: 'Kitchen safety', mode: 'graded', questions: [
    { type: 'single', prompt: 'What puts out burning oil?', choices: ['Water', 'A fire blanket', 'Flour'], answer: 'A fire blanket' },
  ] })
  const asked = (board) => withQuestions([], [{ id: 'main', workshop: board, origin: { x: 0, y: 0 } }])
  const marked = studioBoard(workshop)
  assert.equal(askedBoards(marked).length, 1)
  assert.equal(rulebookLoaded(), false)
  const plain = asked(workshop)
  assert.deepEqual(asked(marked), plain)
  await import('slateboxjs/workshops/behaviour')
  assert.deepEqual(asked(workshop), plain)
  assert.notDeepEqual(asked(marked), plain)
  assert.deepEqual(asked(marked).map((node) => node.options.id), plain.map((node) => node.options.id))
})
