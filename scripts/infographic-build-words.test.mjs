// What Ask Slatebox says around an infographic it draws (PROD un-hide walk 2026-12-07, "Make an infographic about the
// water cycle"): the kept reply was "Drew ." (an infographic's notes are not listed as labels), and the preview said
// "This gives more people access." on the person's own private new slate (infographics.create reads public sources,
// openWorld, which the exec gate counts as widening access; it shares nothing).
import assert from 'node:assert/strict'
import test from 'node:test'
import { keptReply } from '../web/app/imports/api/common/chat-words.mjs'
import { previewWarnings } from '../web/app/server/exec/conversation.mjs'
import createAction from '../web/app/server/actions/infographics/create.mjs'
import updateAction from '../web/app/server/actions/infographics/update.mjs'
import heroAction from '../web/app/server/actions/infographics/hero.mjs'

const picker = (title) => ({ planId: 'p1', shareId: 'board', content: { v: 1, title, keyMessage: 'k', facts: [], sections: [] }, looks: [{}, {}], picked: 'v1' })

test('an infographic kept from the conversation is named by its title, never "Drew ."', () => {
  const draft = { id: 'd1', mode: 'draw', format: 'drawing', provider: 'ai', labels: [], links: 0, picker: picker('The water cycle') }
  assert.equal(keptReply(draft), 'Drew an infographic: The water cycle.')
  assert.equal(keptReply({ ...draft, picker: picker('The water cycle.  ') }), 'Drew an infographic: The water cycle.')
  assert.equal(keptReply({ ...draft, picker: picker('') }), 'Drew the infographic on the slate.')
})

test('a drawing with nothing to list says how many notes it drew, never an empty title', () => {
  const draft = { id: 'd2', mode: 'draw', format: 'drawing', labels: [], links: 0 }
  assert.equal(keptReply({ ...draft, canvas: { nodes: [{}, {}, {}] } }), 'Drew 3 notes.')
  assert.equal(keptReply({ ...draft, canvas: { nodes: [{}] }, links: 1 }), 'Drew 1 note, with 1 connection.')
  assert.equal(keptReply(draft), 'Drew it on the slate.')
  for (const reply of [keptReply(draft), keptReply({ ...draft, canvas: { nodes: [] } })]) assert.doesNotMatch(reply, /^Drew \.|Drew\s*\.$/)
  // a drawing with labels reads as before
  assert.equal(keptReply({ ...draft, labels: ['Plan', 'Build'], links: 1 }), 'Drew Plan → Build, with 1 connection.')
})

test('an infographic drawn on this slate never says it gives more people access; sharing still does', () => {
  // the gate holds them for widens_access because they read the open web (exec/gate.mjs assess)
  for (const action of [createAction, updateAction, heroAction]) assert.equal(action.openWorld, true, action.id)
  const reasons = [{ rule: 'widens_access', shareId: 'board' }, { rule: 'removes', count: 2 }]
  for (const method of ['infographics.create', 'infographics.update', 'infographics.hero'])
    assert.deepEqual(previewWarnings({ method, input: { shareId: 'board' } }, reasons, 'board'), [{ rule: 'removes', count: 2 }], method)
  // another slate, or a write that shares, still warns
  assert.deepEqual(previewWarnings({ method: 'infographics.create', input: { shareId: 'other' } }, reasons, 'board'), [{ rule: 'widens_access' }, { rule: 'removes', count: 2 }])
  assert.deepEqual(previewWarnings({ method: 'slates.share', input: { shareId: 'board' } }, reasons, 'board'), [{ rule: 'widens_access' }, { rule: 'removes', count: 2 }])
  assert.deepEqual(previewWarnings({ method: 'slates.applyOperations', input: { shareId: 'board' } }, [{ rule: 'widens_audience' }], 'board'), [{ rule: 'widens_audience' }])
})
