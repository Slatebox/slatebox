// Audit nits (2026-12-06), present-courses-ux: a presentation's spoken step words end with one full stop; Next on a
// deck's last step stays there; the Classes card says a class's period once and the chat line above it never counts;
// a change typed on a board that the agent answered in words only is asked once more (t60's reorg sandbox); a course
// section the agent left untitled is named from its content, not "Part 2"; the freeform starter board spreads its cards
// (a retro's answers in their lanes).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import 'slateboxjs/workshops/behaviour'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import '../web/app/imports/api/common/library.mjs'
import { componentStarter, componentQuality } from '../web/app/imports/api/common/builder-freeform.mjs'
import { asksForChange, changeRetryRequest, wordsOnlyChange } from '../web/app/imports/api/common/agent-starters.mjs'
import { sectionTitleFrom } from '../web/app/imports/api/common/learn/section-title.mjs'
import * as builder from '../web/app/server/learn/public-builder.mjs'
import { viewAfter } from '../web/app/imports/ui/components/presentations/presentationSteps.mjs'

const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const NOW = new Date('2026-12-06T12:00:00Z')

test('a presentation step is said with one full stop at its end, never "doses.."', () => {
  const src = app('imports/ui/components/presentations/livePresenter.mjs')
  const speak = src.slice(src.indexOf('function speak(index)'), src.indexOf('function showCredit'))
  assert.match(speak, /replace\(\/\[\.;:,\]\+\$\/, ''\)/, 'each note\'s own end punctuation is taken off')
  assert.match(speak, /On screen: \$\{told\.join\('; '\)\}\./)
  // the same sum, run here: a note ending in a full stop is said once
  const said = ['MMR vaccine is normally given as two doses.', 'Two shots;']
  const told = said.map((words) => words.replace(/\s+/g, ' ').trim().replace(/[.;:,]+$/, '')).filter(Boolean)
  assert.equal(`On screen: ${told.join('; ')}.`, 'On screen: MMR vaccine is normally given as two doses; Two shots.')
})

test('Next on a deck\'s last step stays there: no wrap-around to the start (Restart is its own button)', () => {
  const src = app('imports/ui/components/presentations/BasePresent.jsx')
  const nav = src.slice(src.indexOf('const handleNavigate = (direction) =>'), src.indexOf('const goToView = (targetView) =>'))
  assert.doesNotMatch(nav, /handleRestart\(\)/, 'stepping never restarts the deck')
  // the step it moves to is presentationSteps.mjs viewAfter's: none past the last step (Next there does nothing)
  assert.match(nav, /const targetView = viewAfter\(curPresentation\.currentView, direction, curPresentation\.viewpoints, \{ live: isLive, same: sameStep \}\)\n\s+if \(targetView === null\) return/)
  const deck = [{ nodeIds: ['a'] }, { nodeIds: ['b'] }, { nodeIds: ['c'] }]
  assert.equal(viewAfter(2, 'next', deck), null, 'no wrap-around from the last step')
  assert.equal(viewAfter(2, 'next', deck, { live: true }), null)
  // the explicit Restart control is still there on the last step
  assert.match(src, /aria-label="Restart"\s*\n\s*onClick=\{handleRestart\}/)
})

test('a change typed on a board, answered by its agent in words only, is asked once more; a question keeps its words', () => {
  const RS = 'Make this an example for a team of twelve: add two made-up people, each under the manager they report to'
  for (const said of [RS, 'add two people under Maya', 'Can you move Omar under Jo?', 'please put the new hires under their managers', 'Sandbox a reorg: move design under product']) assert.ok(asksForChange(said), said)
  for (const said of ['What would change if Jo left?', 'how should we split the team', 'Should Omar report to Jo?', 'why is Maya at the top', 'Is this board full?']) assert.equal(asksForChange(said), false, said)
  const words = { reply: 'Adding these two brings the 10 named people to twelve, each under a manager and within the limits.' }
  const model = { title: 'Org chart', lanes: [{ id: 'org', label: 'Org' }], cards: [] }
  assert.equal(wordsOnlyChange(RS, words, { agent: true, model }), true)
  assert.equal(wordsOnlyChange(RS, words, { agent: false, model }), false, 'the board\'s own sentences are never asked again')
  assert.equal(wordsOnlyChange(RS, { reply: 'Proposed.', workshop: { ...model, cards: [{ id: 'a', label: 'Nina', laneId: 'org' }] } }, { agent: true, model }), false, 'a draft is shown')
  assert.equal(wordsOnlyChange(RS, { reply: 'Same.', workshop: model }, { agent: true, model }), true, 'a draft that changes nothing is asked again')
  assert.equal(wordsOnlyChange(RS, { reply: 'This needs another board.', catalog: ['x'] }, { agent: true, model }), false)
  assert.equal(wordsOnlyChange('What would change if Jo left?', words, { agent: true, model }), false)
  const again = changeRetryRequest(RS + '.')
  assert.ok(again.startsWith(RS + '. Draft this as a change to the board now'), again)
  assert.doesNotMatch(again, /\b[A-Z]{2,}(?:\s+[A-Z]{2,})+\b/, 'no all-caps placeholder runs in the agent\'s turn')
  const chat = app('imports/ui/components/workshop/WorkshopConversation.jsx')
  assert.match(chat, /wordsOnlyChange\(message, proposal, \{ agent: askedAgent\.current, model: target\.model \}\)/)
  assert.match(chat, /propose\(changeRetryRequest\(message\), target\)/)
})

test('a course section the agent left untitled is named from its content, never "Part 2"', () => {
  assert.equal(sectionTitleFrom([{ kind: 'chapter', title: 'chapter', headline: 'How transformers read a sentence' }], 2), 'How transformers read a sentence')
  assert.equal(sectionTitleFrom([{ kind: 'check', title: 'Which layer attends?' }, { kind: 'read', title: 'Part 3: Attention, step by step.' }], 3), 'Attention, step by step')
  assert.equal(sectionTitleFrom([{ kind: 'check', title: 'Question 1' }], 4), 'Part 4', 'nothing to name it by')
  const long = sectionTitleFrom([{ kind: 'chapter', headline: 'A very long headline that keeps going well past the limit of the title field here' }], 1, { max: 40 })
  assert.ok(long.length <= 40 && !/\s$/.test(long) && 'A very long headline that keeps going well past'.startsWith(long), long)
  const NOWS = '2026-12-06T12:00:00.000Z'
  const sources = { artifacts: [{ id: 'a1', type: 'page', title: 'T', org: 'O', date: '2000', url: 'https://a.example.org/1', check: 'a phrase', verifiedAt: NOWS }], quotes: [], videos: [] }
  const made = builder.partsFromDraft({
    title: 'T', overview: { steps: [{ kind: 'chapter', headline: 'Hello' }] },
    sections: [{ steps: [{ kind: 'chapter', headline: 'Signals before the outage' }, { kind: 'exhibit', artifactIds: ['a1'], whatChanged: 'w', whyItMattered: 'y', when: '2000' }] },
      { title: '  ', steps: [{ kind: 'chapter', headline: 'What the team changed after' }] }],
    finale: { headline: 'F' },
  }, { sources })
  const sections = made.parts.filter((p) => p.kind === 'section')
  assert.deepEqual(sections.map((p) => p.title), ['Signals before the outage', 'What the team changed after'])
  assert.deepEqual(sections.map((p) => p.era.title), ['Signals before the outage', 'What the team changed after'], 'its door and kickers wear it too')
})

test('the freeform starter board spreads its cards: a retro\'s answers in their lanes, other boards with work under way', () => {
  const retro = validateWorkshop(componentStarter('a sprint retro for the platform team', { now: NOW }))
  const inLane = (board, label) => board.cards.filter((card) => card.laneId === board.lanes.find((lane) => lane.label === label).id).map((card) => card.label)
  assert.deepEqual(retro.lanes.map((lane) => lane.label), ['Went well', 'To improve', 'Action items'])
  // (a team's own results are marked as examples, 2027-01-02)
  assert.deepEqual(inLane(retro, 'Went well'), ['Example: Fast code reviews', 'Example: Great pairing', 'Example: Smooth release'])
  assert.deepEqual(inLane(retro, 'To improve'), ['Example: Flaky tests', 'Example: Unclear priorities', 'Example: Too many meetings'])
  assert.deepEqual(inLane(retro, 'Action items'), ['Example: Fix the flaky tests first'])
  assert.deepEqual(componentQuality(retro, { message: 'a sprint retro for the platform team' }), [])
  for (const said of ['a board to triage bugs for the mobile team', 'a seating chart for the wedding', 'flashcards for Spanish vocabulary', 'a board for our weekly chores', 'a reading list for the book club']) {
    const board = validateWorkshop(componentStarter(said, { now: NOW }))
    const first = board.cards.filter((card) => card.laneId === board.lanes[0].id).length
    assert.ok(first < board.cards.length, `${said}: not every card waits in the first lane`)
    assert.ok(first * 2 >= board.cards.length, `${said}: most still wait there`)
    // every limit still holds what starts in its lane
    for (const rule of board.behaviour.rules.filter((r) => r.kind === 'capacity')) {
      assert.ok(board.cards.filter((card) => card.laneId === rule.where).length <= rule.max, `${said}: ${rule.where}`)
    }
  }
})
