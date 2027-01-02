// What a person asks for is said in the talk and never put on the slate (owner, 2026-12-26: "should never put this on
// the slate - it's just in the convo now"). Every way in that starts with their words makes an empty slate named after
// them, with the words in options.creationBrief, where Ask Slatebox reads them.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import 'slateboxjs/workshops/behaviour'
import { firstSlateContent, firstWorkshop } from '../web/app/server/first-slate-board.mjs'
import { firstSlatePlan, firstTextPlan } from '../web/app/imports/api/common/first-slate.mjs'
import { nativeSlateStarters } from '../web/app/imports/api/common/creativeSlates.mjs'
import { componentPlacing } from '../web/app/imports/api/common/component-add.mjs'
import { firstNoteWords } from '../web/app/imports/api/common/first-note-words.mjs'
import { START_TALK_WORDS } from '../web/app/imports/api/common/start-interview.mjs'
import { promptText } from '../web/app/server/ai-control/prompts/index.mjs'

const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const ASKS = ['a newsletter for my church', 'Explain how k12.io works, read their site', 'A mind map for our team offsite: goals, agenda, budget, travel and activities', 'help me']

test('words typed with the talk switched off: an empty slate named after them, the words kept as its brief', () => {
  for (const words of ASKS) {
    const plan = firstTextPlan(words), made = firstSlateContent(plan)
    if (plan.board) { assert.ok(!made.nodes.some((note) => note.options.text.includes(words)), words); continue } // a job's board: its own note, never their words
    assert.deepEqual(made.nodes, [], words)
    assert.equal(made.creative, undefined, words)
    assert.equal(made.options.creationBrief, words)
    assert.ok(made.options.name && made.options.name !== 'Untitled slate', words)
  }
})

test('words talked through: the server makes the slate with no note', () => {
  const open = app('server/methods/first-slate.js').split('firstSlate.open]')[1].split('firstSlate.shareSeen]')[0]
  assert.match(open, /nodes: \[\], nativeCanvasDrawing: true/)
  assert.match(open, /creationBrief: brief, startTalk: \{ brief, state: 'talk'/)
  for (const file of ['server/methods/first-slate.js', 'server/first-slate-board.mjs', 'imports/api/common/first-slate.mjs']) assert.doesNotMatch(app(file), /briefNote|BRIEF_NOTE_ID/, file)
})

test('a #brief link of one question or request draws nothing; its steps, a list and a named drawing still do', async () => {
  const link = (brief, more = '') => nativeSlateStarters.get('diagram').readFragment(`#brief=${encodeURIComponent(brief)}${more}`)
  for (const words of [...ASKS, 'What can still ship on Friday?', `Draw ${'a long request with no steps '.repeat(30)}`.trim()]) {
    const made = await link(words)
    assert.deepEqual(made.nodes, [], words)
    assert.equal(made.options.creationBrief, words)
    assert.ok(made.options.name)
  }
  assert.equal((await link('Intake -> Review -> Send')).nodes.length, 3)
  assert.equal((await link('Book the venue\nInvite speakers')).nodes.length, 2)
  assert.ok((await link('What should support tell someone starting a new call?', '&source=call-status')).nodes.length > 1)
})

test('the first thing drawn on that empty slate goes where it goes on any empty slate', () => {
  const plan = firstSlatePlan({ job: 'week', with: 'team' })
  const made = componentPlacing({ options: { creationBrief: 'Our weekly standup' }, nodes: [] }, firstWorkshop(plan))
  assert.deepEqual(made.origin, componentPlacing({ options: {}, nodes: [] }, firstWorkshop(plan)).origin)
})

test('a kind that draws round a first note has the agent’s title in it, not the request', () => {
  assert.equal(firstNoteWords({ asked: 'a newsletter for my church', title: 'Church newsletter', about: 'a newsletter for my church' }), 'Church newsletter')
})

test('the agent is told the slate is empty, and a refusal says the words are saved in the talk', () => {
  const system = promptText('start.talk.system', { maxBoards: 3, planBy: 3, icons: 'plan', hasSite: false, hasSiteNote: false, hasGuesses: false })
  assert.match(system, /their words are the first message here, and the slate is empty\./)
  assert.doesNotMatch(system, /first note on the slate/)
  assert.equal(START_TALK_WORDS.outOfTurns, 'You’ve used today’s free agent turns. Your words are saved here.')
})

test('a slate a talk began is not asked "What should we make?" over it, and opens like any empty one', () => {
  const canvas = app('imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /<SlateWelcome slate=\{slate\.current\} canvasId=\{containerId\} asked=\{Boolean\(nativeBoard\?\.options\?\.creationBrief \|\| nativeBoard\?\.options\?\.startTalk\)\}/)
  assert.doesNotMatch(app('imports/api/client/createSlate.js'), /creationBrief/)
})
