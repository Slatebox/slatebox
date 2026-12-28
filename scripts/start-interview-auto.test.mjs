// LAUNCH-NICE (2026-12-05), after growth tick 61. The start page's "Talk it through" (StartInterview.jsx, the tile
// interview) sat at its first question for ever with no plan: t61 had given only the start conversation on a slate its
// countdowns. Now both talks share one countdown (useTalkAuto.js, TalkAutoLine.jsx, talkAutoStep): a question nobody
// answers asks for the plan after 20 s, a plan nobody builds is built after 4 s, the same stop rules, and the same
// first-change step (kind interview.<auto|press>.<bucket>). And Save your work (/signup?to=start) for a guest with no tile
// goes back to their last slate or the start page, never to a new blank slate.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import 'slateboxjs/workshops/behaviour'
import { AUTO_GO, START_OPENING, START_TALK_AUTO, talkAutoStep, wentWith } from '../web/app/imports/api/common/start-interview.mjs'
import { firstChangeKind, readFirstChangeKind } from '../web/app/imports/api/common/growth.mjs'
import { createPersonalTiles } from '../web/app/server/start/tiles-core.mjs'
import { parseComponentDraft } from '../web/app/server/methods/workshop-component-draft.mjs'
import {
  START_SAVE_KEY, creationRoute, forgetStartSave, hasStartSave, markStartSave, startSaveReturn,
} from '../web/app/imports/api/common/first-slate-route.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'

const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

// the start page's talk as StartInterview keeps it: its own opening question (local), then the person's answers,
// the agent's questions and a plan's turn ({ plan: true })
const opening = { id: 'o', role: 'assistant', content: START_OPENING, local: true }
const you = (id, content = 'Run our team week: standups, priorities and blockers', extra = {}) => ({ id, role: 'user', content, ...extra })
const ask = (id) => ({ id, role: 'assistant', content: 'How many people are on the team?' })
const planned = (id) => ({ id, role: 'assistant', content: 'Team week\n…', plan: true })

test('the start page’s talk: its own opening question never counts down; the agent’s first question does, then the plan', () => {
  // nothing of theirs yet: the page's opening question waits for their first answer
  assert.equal(talkAutoStep({ turns: [opening] }), null)
  // "Run our team week…", then the agent's first question: the 20 s wait, the same as on a slate
  const asked = [opening, you('u1'), ask('a1')]
  assert.deepEqual(talkAutoStep({ turns: asked }), { kind: 'plan', turnId: 'a1', seconds: START_TALK_AUTO.askSeconds })
  // the same stop rules: typing, a turn under way, an error, a refusal, Not yet
  for (const busy of [{ typing: true }, { waiting: 'ask' }, { waiting: 'plan' }, { error: { code: 'tiles-full' } }, { refusal: { error: 'guest' } }, { held: 'a1' }]) {
    assert.equal(talkAutoStep({ turns: asked, ...busy }), null, JSON.stringify(busy))
  }
  // a plan nobody builds: 4 s; at once when it came from a wait that ran out; never once Build it was asked for
  const pressed = [opening, you('u1'), ask('a1'), you('u2', 'Six'), planned('p1')]
  assert.deepEqual(talkAutoStep({ turns: pressed }), { kind: 'build', turnId: 'p1', seconds: START_TALK_AUTO.buildSeconds })
  assert.equal(talkAutoStep({ turns: pressed, built: true }), null)
  const went = [opening, you('u1'), ask('a1'), you('u2', AUTO_GO, { auto: true }), planned('p1')]
  assert.deepEqual(talkAutoStep({ turns: went }), { kind: 'build', turnId: 'p1', seconds: 0 })
  // reached for once: no question counts again in this talk, and a plan still builds itself
  assert.equal(talkAutoStep({ turns: asked, touched: true }), null)
  assert.equal(talkAutoStep({ turns: [...asked, you('u2', 'Six'), ask('a2')], touched: true }), null)
  assert.equal(talkAutoStep({ turns: pressed, touched: true }).kind, 'build')
  // what it went with: their words until the plan has a name
  assert.equal(wentWith([ask('a1'), you('u2', AUTO_GO, { auto: true })], 1), 'I went with what you said. Change it any time.')
  assert.equal(wentWith([ask('a1'), you('u2', AUTO_GO, { auto: true }), { ...planned('p1'), plan: { title: 'Team week' } }], 1), 'I went with Team week. Change it any time.')
  assert.equal(wentWith([ask('a1'), you('u2', AUTO_GO, { auto: true }), { ...planned('p1'), title: 'Team week' }], 1), 'I went with Team week. Change it any time.')
  // once per talk: after a wait ran out, a later question waits for them
  assert.equal(talkAutoStep({ turns: [opening, you('u1'), ask('a1'), you('u2', AUTO_GO, { auto: true }), ask('a2')] }), null)
})

test('first-change from the start page’s talk: interview.<auto|press>.<bucket>, kept by the funnel', () => {
  assert.equal(firstChangeKind('interview', 'auto', 21_000), 'interview.auto.lt30s')
  assert.equal(firstChangeKind('interview', 'press', 9_000), 'interview.press.lt15s')
  assert.equal(readFirstChangeKind('interview.auto.lt30s'), 'interview.auto.lt30s')
  assert.equal(readFirstChangeKind('interview.later.lt30s'), null)
  // the slate's own talk keeps its kinds
  assert.equal(firstChangeKind('talk', 'auto', 21_000), 'talk.auto.lt30s')
})

const PLAN = {
  title: 'Team week', blurb: 'Standups, priorities and blockers for the week.', icon: 'week',
  summary: 'They run a six person team week: Monday priorities, daily standups and blockers.',
  boards: [{ kind: 'component', name: 'Team week board', brief: 'A team week board: lanes for Monday priorities, this week, blocked and done, one card per priority.', why: 'You run the week from Monday priorities.' }],
}
const board = () => parseComponentDraft({
  version: 1, title: 'Team week',
  lanes: [{ id: 'todo', label: 'Monday priorities' }, { id: 'doing', label: 'This week' }, { id: 'blocked', label: 'Blocked' }, { id: 'done', label: 'Done' }],
  cards: ['Hiring loop', 'Launch notes', 'Budget review', 'Customer calls', 'Retro prep', 'Release train'].map((label, i) => ({ id: `c${i}`, label, laneId: 'todo' })),
  rules: [{ kind: 'one-step' }],
})

function tilesWorld() {
  const docs = []
  const match = (doc, query) => Object.entries(query).every(([key, value]) => (value === null ? doc[key] == null : doc[key] === value))
  const rows = {
    findOne: async (query) => docs.find((doc) => match(doc, query)) || null,
    find: (query) => ({ toArray: async () => docs.filter((doc) => match(doc, query)) }),
    countDocuments: async (query) => docs.filter((doc) => match(doc, query)).length,
    insertOne: async (doc) => { docs.push(structuredClone(doc)) },
    updateOne: async (query, update) => {
      const doc = docs.find((row) => match(row, query))
      if (!doc) return { matchedCount: 0 }
      Object.assign(doc, update.$set || {})
      return { matchedCount: 1 }
    },
    deleteOne: async () => {},
  }
  const events = []
  let n = 0
  const tiles = createPersonalTiles({
    tiles: rows,
    loadUser: async (userId) => ({ _id: userId, isAnonymous: true }),
    profile: { getSettings: async () => ({}), forPrompt: async () => '' },
    newId: () => `Tile${String(++n).padStart(4, '0')}`,
    allowed: async () => {},
    lock: async () => async () => {},
    run: (user, fn) => fn(),
    draft: async () => board(),
    library: { saveMade: async () => ({ itemId: `item${++n}` }) },
    open: async () => ({ shareId: `slate${++n}` }),
    marker: async () => {},
    event: (user, step, kind = null) => events.push(kind ? `${step}:${kind}` : step),
  })
  return { tiles, events, principal: { userId: 'gus' } }
}

test('the tile build from the talk says how long the first change took, pressed or on its own; a build from Yours says nothing', async () => {
  const auto = tilesWorld()
  const tile = await auto.tiles.saveFromTalk(auto.principal, { plan: PLAN, summary: PLAN.summary, turns: [] })
  await auto.tiles.build(auto.principal, { tileId: tile.id, auto: true, talkMs: 21_000 })
  assert.deepEqual(auto.events, ['first-change:interview.auto.lt30s'])
  // Make another (the kept boards, no model): no second first change
  await auto.tiles.build(auto.principal, { tileId: tile.id, auto: true, talkMs: 90_000 })
  assert.deepEqual(auto.events, ['first-change:interview.auto.lt30s'])

  const pressed = tilesWorld()
  const second = await pressed.tiles.saveFromTalk(pressed.principal, { plan: PLAN, summary: PLAN.summary, turns: [] })
  await pressed.tiles.build(pressed.principal, { tileId: second.id, talkMs: 47_000 })
  assert.deepEqual(pressed.events, ['first-change:interview.press.lt60s'])

  // a tile built from Yours on the start page, not from the talk: no time, nothing said
  const yours = tilesWorld()
  const third = await yours.tiles.saveFromTalk(yours.principal, { plan: PLAN, summary: PLAN.summary, turns: [] })
  await yours.tiles.build(yours.principal, { tileId: third.id })
  assert.deepEqual(yours.events, [])
})

test('start.tiles.build takes the talk’s auto and talkMs (bounded); rebuild does not', () => {
  const registry = createAppRegistry()
  const input = registry.get('start.tiles.build').input
  assert.deepEqual(input.properties.auto, { type: 'boolean', description: input.properties.auto.description })
  assert.deepEqual([input.properties.talkMs.type, input.properties.talkMs.minimum, input.properties.talkMs.maximum], ['integer', 0, 86_400_000])
  assert.deepEqual(input.required, ['tileId'])
  assert.equal(input.additionalProperties, false)
  assert.deepEqual(Object.keys(registry.get('start.tiles.rebuild').input.properties), ['tileId'])
})

test('wiring: one countdown for both talks, not a copy; the start page’s talk counts down, holds on typing and says Not yet', () => {
  const shared = app('imports/ui/components/start/useTalkAuto.js')
  assert.match(shared, /talkAutoStep\(\{ turns, waiting, error, refusal, built, held, typing, touched \}\)/)
  assert.match(shared, /setInterval\(/)
  const line = app('imports/ui/components/start/TalkAutoLine.jsx')
  assert.match(line, /data-start-talk-auto=\{auto\.kind\}/)
  assert.match(line, /data-start-talk-hold=""/)
  // both talks use it; neither keeps a countdown of its own
  for (const file of ['useStartTalk.js', 'StartInterview.jsx', 'StartTalkPanel.jsx']) {
    const source = app(`imports/ui/components/start/${file}`)
    assert.doesNotMatch(source, /setInterval\(|talkAutoStep\(|data-start-talk-auto=/, file)
  }
  assert.match(app('imports/ui/components/start/useStartTalk.js'), /useTalkAuto\(\{ turns, waiting, error, refusal, built, typing, go:/)
  assert.match(app('imports/ui/components/start/StartTalkPanel.jsx'), /import AutoLine from '\.\/TalkAutoLine'/)

  const talk = app('imports/ui/components/start/StartInterview.jsx')
  assert.match(talk, /import useTalkAuto from '\.\/useTalkAuto'/)
  assert.match(talk, /import AutoLine from '\.\/TalkAutoLine'/)
  assert.match(talk, /useTalkAuto\(\{ turns, waiting, error, refusal, built: buildAsked \|\| Boolean\(building\), typing: Boolean\(message\.trim\(\)\), go:/)
  assert.match(talk, /send\(AUTO_GO, true, \{ auto: true \}\)/)
  assert.match(talk, /build\(made\.tile, \{ auto: true \}\)/)
  assert.match(talk, /const type = \(value\) => \{ if \(String\(value\)\.trim\(\)\) hold\(\); setMessage\(value\) \}/)
  assert.match(talk, /onChange=\{type\}/)
  assert.match(talk, /<AutoLine auto=\{auto\} onHold=\{hold\} \/>/)
  // the answer sent for them shows as Slatebox's line, never in their bubble
  assert.match(talk, /if \(turn\.role === 'user' && turn\.auto\) return <Box[^\n]*data-start-talk-went=""[^\n]*\{wentWith\(turns, index\)\}/)
  // it no longer says nothing is built until they press
  assert.doesNotMatch(talk, /Nothing is built until you choose Build it/)
  // Build it, pressed or on its own, sends how long after their first answer and whether it went on its own
  assert.match(talk, /onBuild\(tile, \{ auto: auto === true, \.\.\.\(talkMs !== null && \{ talkMs \}\) \}\)/)
  const page = app('imports/ui/pages/FirstSlate.jsx')
  assert.match(page, /onBuild=\{\(tile, fromTalk\) => buildTile\(tile, \{ talk: fromTalk \}\)\}/)
  assert.match(page, /\{ tileId: tile\.id, \.\.\.\(!fresh && fromTalk && \{ auto: fromTalk\.auto === true, talkMs: fromTalk\.talkMs \}\) \}/)
  const meteor = app('server/start/meteor.js')
  assert.match(meteor, /event: \(\{ _id: userId \}, step, kind = null\) => growthStep\(userId, step, kind\),/)
})

function memory() {
  const kept = new Map()
  return { getItem: (key) => (kept.has(key) ? kept.get(key) : null), setItem: (key, value) => kept.set(key, String(value)), removeItem: (key) => kept.delete(key), kept }
}

test('Save your work from the start page with no tile: back to their last slate, or the start page, never a new blank slate', () => {
  // what used to happen: a member (or a guest who answered before) with no tile opens a blank slate on /new
  assert.equal(creationRoute({ member: true, tiles: 0 }), 'blank')
  // back from Save your work: 'saved' (StartSaveReturn), member or not yet (the save can reach /new first)
  assert.equal(creationRoute({ member: true, tiles: 0, startSave: true }), 'saved')
  assert.equal(creationRoute({ member: false, tiles: 0, profileStart: { job: 'ship', v: 1 }, startSave: true }), 'saved')
  // one who keeps tiles: the start page, where they are
  assert.equal(creationRoute({ member: true, tiles: 2, startSave: true }), 'first')
  // an address that asks for something still gets it
  assert.equal(creationRoute({ member: true, search: '?empty=1', startSave: true }), 'blank')
  assert.equal(creationRoute({ member: true, search: '?again=1', startSave: true }), 'first')
  // where it goes: their last slate, else the start page (which stays the start page on a reload)
  assert.equal(startSaveReturn({ lastShareId: 'abc123XYZ0' }), '/canvas/abc123XYZ0')
  assert.equal(startSaveReturn({ lastShareId: null }), '/new?again=1')
  assert.equal(startSaveReturn({ lastShareId: '../x' }), '/new?again=1')
  assert.equal(creationRoute({ member: true, search: '?again=1' }), 'first')

  // remembered in this tab for thirty minutes, read once
  const tab = memory()
  const t0 = Date.parse('2026-12-05T20:00:00Z')
  assert.equal(hasStartSave(tab, t0), false)
  markStartSave(tab, t0)
  assert.equal(tab.kept.get(START_SAVE_KEY), String(t0))
  assert.equal(hasStartSave(tab, t0 + 29 * 60 * 1000), true)
  assert.equal(hasStartSave(tab, t0 + 31 * 60 * 1000), false)
  forgetStartSave(tab)
  assert.equal(hasStartSave(tab, t0 + 1000), false)
  assert.equal(hasStartSave({ getItem: () => { throw new Error('blocked') } }, t0), false)

  // wiring: SignUp remembers ?to=start; /new reads it and opens StartSaveReturn, which forgets it and goes on
  assert.match(app('imports/ui/pages/SignUp.jsx'), /if \(query\.get\('to'\) === 'start'\) \{ try \{ markStartSave\(window\.sessionStorage\) \}/)
  const main = app('client/main.jsx')
  assert.match(main, /startSave: savingFromStart\(\)/)
  assert.match(main, /route === 'first' \|\| route === 'blank' \|\| route === 'saved'/)
  assert.match(main, /if \(route === 'saved'\) return <StartSaveReturn \/>/)
  const back = app('imports/ui/pages/StartSaveReturn.jsx')
  assert.match(back, /forgetStartSave\(window\.sessionStorage\)/)
  assert.match(back, /Meteor\.callAsync\(CONSTANTS\.methods\.slates\.open, \{ skip: 0, limit: 1, type: 'mine' \}\)/)
  assert.match(back, /navigate\(startSaveReturn\(\{ lastShareId \}\), \{ replace: true \}\)/)
})
