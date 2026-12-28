// The voting bar on the canvas (web/app/imports/ui/components/voting): what it shows from the viewer's
// vote view and the selected note, asked of the same rules the server uses; that it calls only the
// actions every agent calls; and where it lives (the canvas's own area; the slate menu opens its setup
// for people who may edit).
// Run: node --test scripts/voting-ui.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readdirSync, readFileSync } from 'node:fs'
import { barModel, setupInput, timerLine, voteDelight, voteSelection } from '../web/app/imports/ui/components/voting/voting-bar-model.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { presentTarget } from '../web/app/imports/ui/components/presentations/presentTarget.mjs'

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
  const fresh = barModel(openView(), { selectedIds: ['b'], selectedLabel: 'Hire a designer' }).note
  assert.deepEqual([fresh.mine, fresh.add.disabled, fresh.remove, fresh.text], [0, false, false, 'No dot of yours here'])
  // The note row names the note, so a screen reader says which note the dot goes on.
  assert.equal(fresh.label, 'Hire a designer')
  assert.equal(barModel(openView(), { selectedIds: ['b'] }).note.label, 'A note with no words')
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
  assert.equal(model.moreResults, 2, 'Show all, for the rest')
  assert.equal(model.note, null, 'no voting once revealed')
  const all = barModel(openView({ canRun: true, round: { ...openView().round, status: 'revealed', results } }), { allResults: true })
  assert.deepEqual([all.results.length, all.moreResults], [7, 0])
  // by a project's link alone someone may run the vote, not ask the Slatebox agent
  assert.deepEqual([all.canAsk, barModel(openView({ canRun: true, canAsk: false })).canAsk, barModel(openView({ canRun: false })).canAsk], [true, false, false])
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

test('feedback is fun: a dot put on a note ripples it through the delight kit, the reveal bursts; nothing else celebrates', () => {
  assert.deepEqual(voteDelight('votes.cast', { noteId: 'n1' }), { event: 'cast', at: { nodeId: 'n1' } })
  assert.deepEqual(voteDelight('votes.reveal', {}), { event: 'reveal', at: { reason: 'revealed' } })
  assert.equal(voteDelight('votes.cast', { noteId: 'n1', remove: true }), null, 'taking a dot back')
  for (const method of ['votes.start', 'votes.clear', 'votes.summarize', 'timer.set']) assert.equal(voteDelight(method, {}), null, method)
  const bar = read('components/voting/VotingBar.jsx')
  // only once the call went through (after the await, before the catch), and through the lazy kit
  const onCall = bar.slice(bar.indexOf('const onCall'), bar.indexOf('setError(e.reason'))
  assert.ok(onCall.indexOf('await Meteor.callAsync') < onCall.indexOf('voteDelight(method, input)'))
  assert.match(onCall, /if \(joy\) cheer\('vote', joy\.event, joy\.at\)/)
  assert.match(bar, /import \{ cheer \} from '\.\.\/\.\.\/delight\/cheer'/)
  assert.doesNotMatch(read('delight/cheer.js'), /^\s*import\s/m, 'the kit loads only when a dot lands')
})

test('the bar sits in the canvas\'s own area with the selection; the slate menu opens its setup for people who may edit', () => {
  const canvas = read('pages/Canvas.jsx')
  assert.match(canvas, /<VotingBar shareId=\{slate\.current\.shareId \?\? id\} \{\.\.\.voteSelection\(selectionFrame, boards, slate\.current\)\} \/>/)
  const toolbar = read('components/CanvasToolbar.jsx')
  assert.match(toolbar, /manage && !overlayKind && \{ key: 'vote', label: 'Vote and timer'[^\n]*run: \(\) => openVoting\(true\)/)
  // Drawn by the canvas page: never a dialog over the canvas, never a note written into the slate.
  const bar = read('components/voting/VotingBar.jsx')
  assert.doesNotMatch(bar, /<Dialog|<Drawer|position: 'fixed'|slateEngine|applyOperations/)
})

test('"Vote and timer" is in the slate menu on workshop slates (retros, pros and cons, must/should/could) for people who may edit', () => {
  // The menu's manage is the page's canManageSlate (Main.jsx), set when a workshop board loads for anyone
  // who may edit, with no workshop exception; a workshop slate is presented on the canvas, not as an overlay.
  const main = read('Main.jsx')
  assert.match(main, /<CanvasToolbar [^>]*\n?\s*manage=\{getCanManageSlate\}/)
  assert.match(main, /const getCanManageSlate = useAtomValue\(canManageSlate\)/)
  const canvas = read('pages/Canvas.jsx')
  assert.match(canvas, /if \(!boardLoaded\) return\n\s*setCanManageSlate\(Boolean\(Meteor\.userId\(\) && !viewOnly && !accessLevel\.current\.isCommentOnly\)\)/)
  assert.doesNotMatch(canvas, /setCanManageSlate\([^)]*workshop/)
  assert.equal(presentTarget({ creativeKind: 'workshop' }), 'presenter', 'so !overlayKind holds on a workshop slate')
  assert.equal(presentTarget({ creativeKind: 'workshop', options: {} }) === 'overlay', false)
})

test('a card selected on a board is what a dot goes on, named as the server names it, with its words', () => {
  const boards = [
    { boardId: 'main', model: { cards: [{ id: 'k1', label: 'Too many meetings' }] }, selection: null },
    { boardId: 'b2', model: { cards: [{ id: 'k9', label: 'Ship search' }] }, selection: { kind: 'card', id: 'k9' } },
  ]
  assert.deepEqual(voteSelection(null, boards), { selectedIds: ['b2:card-k9'], selectedLabel: 'Ship search' })
  // The canvas's own selection of a card's note.
  assert.deepEqual(voteSelection({ kind: 'node', ids: ['card-k1'] }, boards), { selectedIds: ['card-k1'], selectedLabel: 'Too many meetings' })
  // A plain note: its words from the engine.
  const slate = { v2: { getNode: (id) => (id === 'n1' ? { options: { text: '<b>Hire</b> a designer' } } : null) } }
  assert.deepEqual(voteSelection({ kind: 'node', ids: ['n1'] }, [], slate), { selectedIds: ['n1'], selectedLabel: '<b>Hire</b> a designer' })
  assert.deepEqual(voteSelection({ kind: 'nodes', ids: ['n1', 'n2'] }, [], slate), { selectedIds: ['n1', 'n2'], selectedLabel: '' })
  assert.deepEqual(voteSelection({ kind: 'lane', ids: ['x'] }, []), { selectedIds: [], selectedLabel: '' })
})

test('removing everyone\'s dots asks first: "Clear vote", and a new vote over the one on the slate', () => {
  const view = read('components/voting/VotingBarView.jsx')
  assert.doesNotMatch(view, /End vote/)
  assert.match(view, /onClick=\{\(\) => setClearing\(true\)\}[^\n]*data-vote-clear="">Clear vote</)
  assert.match(view, /text="This removes everyone's dots\." yes="Clear vote"[^\n]*\n\s*onYes=\{\(\) => \{ setClearing\(false\); onCall\('votes\.clear'\) \}\}/)
  // Starting over: the confirm sends replace: true; without a vote on the slate, a plain start.
  assert.match(view, /onYes=\{\(\) => \{ setAsking\(false\); onCall\('votes\.start', \{ \.\.\.setupInput\(\{ budget, perNote, minutes \}\), replace: true \}\) \}\}/)
  assert.match(view, /replacing \? setAsking\(true\) : onCall\('votes\.start', setupInput\(\{ budget, perNote, minutes \}\)\)/)
  assert.match(view, /replacing=\{Boolean\(round\)\}/)
  // One summary per vote: the button goes once it was asked for.
  assert.match(view, /results\.length > 0 && model\.canAsk && !model\.summaryTaskId/)
})

test('no two app files differ only in case: an import without its extension must name one file on every disk', () => {
  // Train 31 (2026-11-30): VotingBar.jsx beside votingBar.mjs made the built client resolve './voting/VotingBar'
  // to the wrong file, and every page went blank. An import names a file by its path without the extension,
  // so two files whose such paths match but for case break the bundle on a case-insensitive disk.
  const root = new URL('../web/app/', import.meta.url)
  const seen = new Map()
  const clashes = []
  const walk = (dir) => {
    for (const entry of readdirSync(new URL(dir, root), { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue
      const rel = dir + entry.name
      if (entry.isDirectory()) { walk(rel + '/'); continue }
      const stem = rel.replace(/\.[^/]*$/, '')
      const other = seen.get(stem.toLowerCase())
      if (other !== undefined && other !== stem) clashes.push([other, stem])
      else seen.set(stem.toLowerCase(), stem)
    }
  }
  for (const dir of ['imports/', 'server/', 'client/']) walk(dir)
  assert.deepEqual(clashes, [])
})
