// The ideas bar on the canvas (web/app/imports/ui/components/ideas): what it shows from the viewer's
// own view of the private round, that it calls only the actions every agent calls, and where it lives
// (the canvas's own area, with the voting bar; the slate menu opens its setup for people who may edit).
// Run: node --test scripts/private-ideas-ui.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readdirSync, readFileSync } from 'node:fs'
import { ideasModel, ideaText, startInput } from '../web/app/imports/ui/components/ideas/ideas-bar-model.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'

const read = (path) => readFileSync(new URL('../web/app/imports/ui/' + path, import.meta.url), 'utf8')
const open = (extra = {}) => ({
  canWrite: true,
  canRun: false,
  round: { id: 'r', status: 'open', prompt: 'What went well?', anonymous: true, rules: ['Only you see your ideas until the reveal (up to 20 each).'], mine: [{ id: 'i1', text: 'Mine' }], left: 19, ideas: 7, people: 3, noteIds: [], clusterTaskId: null },
  ...extra,
})

test('nothing shows without a round; the setup only to someone who may run it', () => {
  assert.equal(ideasModel(null).show, false)
  assert.equal(ideasModel({ canRun: false, round: null }, { setup: true }).show, false)
  assert.deepEqual([ideasModel({ canRun: true, round: null }, { setup: true }).show, ideasModel({ canRun: true, round: null }, { setup: true }).setup], [true, true])
})

test('an open round: your own ideas, the turnout, and the controls your role has', () => {
  const m = ideasModel(open())
  assert.deepEqual([m.round.title, m.round.prompt, m.round.turnout], ['Private ideas', 'What went well?', '7 ideas from 3 people so far.'])
  assert.deepEqual(m.round.mine, [{ id: 'i1', text: 'Mine' }])
  assert.deepEqual([m.round.canAdd, m.round.canReveal, m.round.canCluster], [true, false, false])
  const reader = ideasModel(open({ canWrite: false }))
  assert.deepEqual([reader.round.mine, reader.round.canAdd], [[], false])
  assert.equal(ideasModel(open({ round: { ...open().round, left: 0 } })).round.canAdd, false)
  assert.equal(ideasModel(open({ canRun: true })).round.canReveal, true)
  const shown = ideasModel(open({ canRun: true, round: { ...open().round, status: 'revealed', mine: [], left: 0 } }))
  assert.deepEqual([shown.round.title, shown.round.canReveal, shown.round.canCluster, shown.round.turnout], ['Ideas revealed', false, true, '7 ideas from 3 people, on the slate as notes.'])
  assert.equal(ideasModel(open({ canRun: true, round: { ...open().round, status: 'revealed', clusterTaskId: 't' } })).round.canCluster, false)
  assert.equal(ideasModel(open({ canRun: true, canAsk: false, round: { ...open().round, status: 'revealed', mine: [], left: 0 } })).round.canCluster, false, "by a project's link alone")
  assert.equal(ideaText('  <b>hi</b>  there '), 'hi there')
  assert.deepEqual(startInput({ prompt: '  ', anonymous: true }), { anonymous: true })
  assert.deepEqual(startInput({ prompt: 'Why?', anonymous: false }), { prompt: 'Why?', anonymous: false })
})

test('the bar calls only the actions an agent calls, through Meteor methods, and says "agent", never "AI"', () => {
  const view = read('components/ideas/IdeasBarView.jsx')
  const bar = read('components/ideas/IdeasBar.jsx')
  const registry = createAppRegistry()
  const called = new Set([...(view + bar).matchAll(/'(ideas\.[a-z]+)'/g)].map((m) => m[1]))
  assert.deepEqual([...called].sort(), ['ideas.add', 'ideas.clear', 'ideas.cluster', 'ideas.reveal', 'ideas.start'])
  for (const id of [...called, 'ideas.get']) assert.equal(registry.get(id).mounts.ddp, true, id)
  assert.match(bar, /Meteor\.callAsync\(method, \{ shareId, \.\.\.input \}\)/)
  assert.match(bar, /Meteor\.subscribe\('ideas\.forSlate', shareId\)/)
  for (const source of [view, bar]) assert.doesNotMatch(source.replace(/\/\/.*$/gm, ''), /\bAI\b/)
  assert.match(bar, /Slatebox agent/)
  // Never written into the slate by the bar: the reveal is the server's one save.
  assert.doesNotMatch(bar + view, /<Dialog|position: 'fixed'|slateEngine|applyOperations/)
  // Dropping everyone's private ideas asks first.
  assert.match(view, /This removes everyone's private ideas\./)
  assert.match(view, /replace: true/)
  // Over a revealed round nothing is lost (its notes stay): a new round starts without asking.
  assert.match(view, /replacing=\{Boolean\(round && round\.status !== 'revealed'\)\} over=\{round\?\.status === 'revealed'\}/)
})

test('the bar sits with the voting bar at the top of the canvas; the slate menu opens it for people who may edit', () => {
  const canvas = read('pages/Canvas.jsx')
  // At the top of the canvas: 12 px down, or just under a course's exercise strip it would cover (8c190e5d3,
  // held in learn-team-exercise.test.mjs).
  assert.match(canvas, /const facilitationTop = useBarsClearOfLearnStrips\(facilitationBars, 12\)/)
  // (the box is its own component since 2026-12-15, so its ref renders it alone: FacilitationBars in Canvas.jsx)
  assert.match(canvas, /data-facilitation-bars=""[^\n]*position: 'absolute', top: facilitationTop,[^\n]*\n\s*\{children\}/)
  assert.match(canvas, /<FacilitationBars>\n\s*<VotingBar [^\n]*\/>\n\s*<IdeasBar shareId=\{slate\.current\.shareId \?\? id\} \/>\n\s*<\/FacilitationBars>/)
  const toolbar = read('components/CanvasToolbar.jsx')
  assert.match(toolbar, /manage && !overlayKind && \{ key: 'ideas', label: 'Private ideas'[^\n]*run: \(\) => openIdeas\(true\)/)
})

test('no two files of the bar share a name but for case or extension (the Meteor bundle would load the wrong one)', () => {
  const names = readdirSync(new URL('../web/app/imports/ui/components/ideas/', import.meta.url)).map((name) => name.toLowerCase().replace(/\.[^.]+$/, ''))
  assert.equal(new Set(names).size, names.length, names.join(', '))
})
