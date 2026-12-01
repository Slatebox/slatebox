// The voting bar on the canvas (web/app/imports/ui/components/voting): what it shows from the viewer's
// vote view and the selected note, asked of the same rules the server uses; that it calls only the
// actions every agent calls; and where it lives (the canvas's own area; the slate menu opens its setup
// for people who may edit).
// Run: node --test scripts/voting-ui.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { barModel, setupInput, timerLine } from '../web/app/imports/ui/components/voting/votingBar.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'

const read = (path) => readFileSync(new URL('../web/app/imports/ui/' + path, import.meta.url), 'utf8')

const openView = (extra = {}) => ({
  canVote: true,
  canRun: false,
  timer: null,
  round: { id: 'r', status: 'open', budget: 3, perNote: 1, rules: ['Each person has 3 dots, at most 1 on one note.', 'Results stay hidden until the reveal.'], left: 2, mine: [{ noteId: 'a', dots: 1 }], voters: 4, dots: 9 },
  ...extra,
})

test('nothing shows while there is no vote and no timer; the setup shows only to someone who may run it', () => {
  assert.equal(barModel(null).show, false)
  assert.equal(barModel({ canRun: false, canVote: true, round: null, timer: null }, { setup: true }).show, false)
  const setup = barModel({ canRun: true, canVote: true, round: null, timer: null }, { setup: true })
  assert.deepEqual([setup.show, setup.setup], [true, true])
})

test('an open vote: your dots left and the turnout, never the tallies; a dot on the selected note as the rules allow', () => {
  const none = barModel(openView())
  assert.equal(none.round.mine, '2 of 3 dots left')
  assert.equal(none.round.turnout, '4 people voted')
  assert.deepEqual(none.results, [])
  assert.equal(none.note.hint, 'Select a note to put a dot on it.')
  assert.equal(barModel(openView(), { selectedIds: ['a', 'b'] }).note.hint, 'Select one note to vote on it.')
  const full = barModel(openView(), { selectedIds: ['a'] }).note
  assert.deepEqual([full.mine, full.add.disabled, full.remove], [1, true, true])
  assert.equal(full.add.why, 'You already have a dot on that note.', 'the rule\'s own sentence')
  const fresh = barModel(openView(), { selectedIds: ['b'] }).note
  assert.deepEqual([fresh.mine, fresh.add.disabled, fresh.remove, fresh.text], [0, false, false, 'No dot of yours here'])
  const spent = barModel(openView({ round: { ...openView().round, left: 0, mine: [{ noteId: 'a', dots: 1 }, { noteId: 'c', dots: 2 }], perNote: 2 } }), { selectedIds: ['b'] }).note
  assert.match(spent.add.why, /used all 3 dots/)
  // A reader sees the vote, and no controls to vote.
  const reader = barModel(openView({ canVote: false }), { selectedIds: ['b'] })
  assert.deepEqual([reader.round.mine, reader.note], [null, null])
})

test('after the reveal: the top results, the dots per note and its words', () => {
  const results = Array.from({ length: 7 }, (_, i) => ({ noteId: 'n' + i, dots: 7 - i, text: 'Note ' + i }))
  const model = barModel(openView({ canRun: true, round: { ...openView().round, status: 'revealed', results } }), { selectedIds: ['n1'] })
  assert.equal(model.round.title, 'Vote results')
  assert.equal(model.results.length, 5)
  assert.equal(model.note, null, 'no voting once revealed')
})

test('the timer counts down on the server\'s time, then says time is up', () => {
  const timer = { state: 'running', seconds: 300, left: 300, endsAt: new Date(300_000).toISOString() }
  assert.deepEqual(timerLine(timer, 60_000), { state: 'running', left: 240, text: '4:00' })
  assert.deepEqual(timerLine(timer, 400_000), { state: 'done', left: 0, text: 'Time is up' })
  assert.equal(timerLine({ state: 'paused', seconds: 300, left: 65, endsAt: null }, 0).text, '1:05 paused')
  assert.equal(barModel({ canRun: false, timer, round: null }, { now: 0 }).show, true, 'a timer alone shows the bar')
  assert.deepEqual(setupInput({ budget: 2, perNote: 5, minutes: 5 }), { budget: 2, perNote: 2, seconds: 300 })
  assert.deepEqual(setupInput({ budget: 3, perNote: 1, minutes: 0 }), { budget: 3, perNote: 1 })
})

test('the bar calls only the actions an agent calls, through Meteor methods, and says "agent", never "AI"', () => {
  const view = read('components/voting/VotingBarView.jsx')
  const bar = read('components/voting/VotingBar.jsx')
  const registry = createAppRegistry()
  const called = new Set([...(view + bar).matchAll(/'((?:votes|timer)\.[a-z]+)'/g)].map((m) => m[1]))
  assert.deepEqual([...called].sort(), ['timer.set', 'votes.cast', 'votes.clear', 'votes.reveal', 'votes.start', 'votes.summarize'])
  for (const id of [...called, 'votes.get']) assert.equal(registry.get(id).mounts.ddp, true, id)
  assert.match(bar, /Meteor\.callAsync\(method, \{ shareId, \.\.\.input \}\)/)
  assert.match(bar, /Meteor\.subscribe\('votes\.forSlate', shareId\)/)
  for (const source of [view, bar]) assert.doesNotMatch(source.replace(/\/\/.*$/gm, ''), /\bAI\b/)
  assert.match(bar, /Slatebox agent/)
})

test('the bar sits in the canvas\'s own area with the selection; the slate menu opens its setup for people who may edit', () => {
  const canvas = read('pages/Canvas.jsx')
  assert.match(canvas, /<VotingBar shareId=\{slate\.current\.shareId \?\? id\}\s+selectedIds=\{\['node', 'nodes'\]\.includes\(selectionFrame\?\.kind\) \? selectionFrame\.ids \|\| \[\] : \[\]\} \/>/)
  const toolbar = read('components/CanvasToolbar.jsx')
  assert.match(toolbar, /manage && !overlayKind && \{ key: 'vote', label: 'Vote and timer'[^\n]*run: \(\) => openVoting\(true\)/)
  // Drawn by the canvas page: never a dialog over the canvas, never a note written into the slate.
  const bar = read('components/voting/VotingBar.jsx')
  assert.doesNotMatch(bar, /<Dialog|<Drawer|position: 'fixed'|slateEngine|applyOperations/)
})
