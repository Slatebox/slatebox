// The agent is told to ask for a figure it was not given, or leave it out, and a plan promises only what a board holds (TEST
// walk 2026-12-21: three cards said 47%, 32% and 21%, and a retro was promised voting).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { promptText } from '../web/app/server/ai-control/prompts/index.mjs'

test('the instructions ask for figures instead of making them up, and a plan promises only what a board holds', () => {
  const never = /never make up a figure/i
  assert.match(promptText('exec.chat.system', { rules: '', shareId: 'demo', hasDeclarations: false, declarations: '', infographics: false }), never)
  assert.match(promptText('workshop.lane.system', { editFormats: 'x' }), never)
  assert.match(promptText('workshop.draft.component'), never)
  for (const body of [promptText('tool.propose_plan', { icons: 'a', maxBoards: 3, kinds: 'component' }), promptText('tool.talk_plan', { icons: 'a', maxBoards: 3, kinds: 'component', infographics: false })]) {
    assert.match(body, /Promise only what a board holds .* Never say it comes with voting.*asked for a vote or a timer, say they can start one on the slate/)
  }
})
