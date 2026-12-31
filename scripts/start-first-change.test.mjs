// Growth tick 61: something on the slate within the first exchange of the start conversation. On PROD (14 days to
// 2026-12-05) every real start conversation stopped at the agent's first question or at a plan nobody built, so the
// canvas held only the person's own words. A question now waits a few seconds for an answer and then the agent goes
// ahead with what they said; a plan builds itself after a short countdown; typing, a tap, Not yet or Change something
// stops either one. The build says how long the first change took (growth side step first-change).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import 'slateboxjs/workshops/behaviour'
import { AUTO_GO, START_TALK_AUTO, START_TALK_WORDS, checkStartHistory, startHistoryFor, talkAutoStep } from '../web/app/imports/api/common/start-interview.mjs'
import {
  FIRST_CHANGE_BUCKETS, SIDE_STEPS, START_STEPS, START_STEP_LABELS, STEPS, firstChangeKind, readFirstChangeKind,
} from '../web/app/imports/api/common/growth.mjs'
import { createGrowthFunnel } from '../web/app/server/growth/funnel-core.mjs'
import { createTalkBuild } from '../web/app/server/start/talk-build.mjs'

const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

const PLAN = {
  title: 'Hiring pipeline', blurb: 'Candidates from sourcing to offer.', icon: 'plan', summary: 'They want to track hiring.',
  boards: [{ kind: 'slate', name: 'Hiring flow', brief: 'Draw the hiring flow from sourcing to offer, with who owns each step.', why: 'You asked to track hiring.' }],
}
const you = (id, content = 'track our hiring pipeline', extra = {}) => ({ id, role: 'user', content, ...extra })
const ask = (id) => ({ id, role: 'assistant', content: 'Who is it for?', suggestions: ['My team', 'Just me'] })
const planned = (id) => ({ id, role: 'assistant', content: START_TALK_WORDS.planLead, plan: PLAN })
const status = (id) => ({ id, role: 'status', content: 'Read example.com: 2 pages (Home, About).' })

test('a question nobody answers: the plan is asked for after a short wait, once per talk', () => {
  assert.deepEqual(START_TALK_AUTO, { askSeconds: 20, buildSeconds: 4 })
  // their words, a site status line, then the agent's question: the wait starts on the question
  const turns = [you('u1'), status('s1'), ask('a1')]
  assert.deepEqual(talkAutoStep({ turns }), { kind: 'plan', turnId: 'a1', seconds: 20 })
  // nothing while a turn is under way, after an error or a refusal, or while they type
  for (const busy of [{ waiting: 'ask' }, { waiting: 'plan' }, { error: { code: 'unavailable' } }, { refusal: { error: 'guest' } }, { typing: true }]) {
    assert.equal(talkAutoStep({ turns, ...busy }), null, JSON.stringify(busy))
  }
  // Not yet, Change something or typing held this question: it waits for them
  assert.equal(talkAutoStep({ turns, held: 'a1' }), null)
  // they answered: no wait until the agent speaks again
  assert.equal(talkAutoStep({ turns: [...turns, you('u2', 'My team')] }), null)
  // a talk that already went ahead once never goes ahead again on its own
  const went = [you('u1'), ask('a1'), you('u2', AUTO_GO, { auto: true }), ask('a2')]
  assert.equal(talkAutoStep({ turns: went }), null)
  assert.equal(talkAutoStep({ turns: [] }), null)
})

test('a plan nobody builds: Build it after a countdown, at once when the plan came from a wait that ran out', () => {
  const pressed = [you('u1'), ask('a1'), you('u2', 'My team'), planned('p1')]
  assert.deepEqual(talkAutoStep({ turns: pressed }), { kind: 'build', turnId: 'p1', seconds: 4 })
  assert.equal(talkAutoStep({ turns: pressed, held: 'p1' }), null, 'Not yet or Change something')
  assert.equal(talkAutoStep({ turns: pressed, built: true }), null, 'built once')
  assert.equal(talkAutoStep({ turns: pressed, waiting: 'build' }), null)
  assert.equal(talkAutoStep({ turns: pressed, error: { code: 'guest' } }), null, 'a refused build is never retried on its own')
  // the wait ran out on the question: the person already saw one countdown, so the plan builds at once
  const went = [you('u1'), ask('a1'), you('u2', AUTO_GO, { auto: true }), planned('p1'), status('s2')]
  assert.deepEqual(talkAutoStep({ turns: went }), { kind: 'build', turnId: 'p1', seconds: 0 })
})

test('the answer sent for them is a real turn in the history, plain lowercase words, and said on the page as Slatebox’s', () => {
  const turns = [you('u1'), ask('a1'), you('u2', AUTO_GO, { auto: true }), planned('p1')]
  const history = startHistoryFor(turns.map(({ role, content }) => ({ role, content })))
  assert.deepEqual(checkStartHistory(history).map((turn) => turn.role), ['user', 'assistant', 'user', 'assistant'])
  assert.equal(AUTO_GO, 'Go ahead with what I said so far.')
  assert.doesNotMatch(AUTO_GO, /[A-Z]{3,}/, 'no all-caps tokens in words the model reads')
  for (const key of ['autoAsk', 'autoBuild']) assert.match(START_TALK_WORDS[key], /\{n\}s/, key)
  assert.match(START_TALK_WORDS.autoWent, /^I went with \{what\}\. Change it any time\.$/)
  assert.equal(START_TALK_WORDS.autoHold, 'Not yet')
})

test('first-change: where from, pressed or on its own, and how long, in buckets; once per account', async () => {
  assert.ok(START_STEPS.includes('first-change') && SIDE_STEPS.includes('first-change') && !STEPS.includes('first-change'))
  assert.equal(START_STEP_LABELS['first-change'], 'Got the first change on their slate')
  assert.deepEqual(FIRST_CHANGE_BUCKETS.map(([name]) => name), ['lt15s', 'lt30s', 'lt60s', 'lt2m', 'lt5m', '5m-plus'])
  assert.equal(firstChangeKind('talk', 'auto', 9_000), 'talk.auto.lt15s')
  assert.equal(firstChangeKind('talk', 'press', 15_000), 'talk.press.lt30s')
  assert.equal(firstChangeKind('talk', 'press', 59_999), 'talk.press.lt60s')
  assert.equal(firstChangeKind('talk', 'auto', 200_000), 'talk.auto.lt5m')
  assert.equal(firstChangeKind('talk', 'auto', 3_600_000), 'talk.auto.5m-plus')
  for (const [surface, how, ms] of [['tile', 'auto', 1], ['talk', 'later', 1], ['talk', 'auto', -1], ['talk', 'auto', NaN], ['talk', 'auto', undefined]]) {
    assert.equal(firstChangeKind(surface, how, ms), null, `${surface} ${how} ${ms}`)
  }
  assert.equal(readFirstChangeKind('talk.auto.lt30s'), 'talk.auto.lt30s')
  for (const bad of ['talk.auto', 'talk.auto.lt30s.x', 'talk.auto.30s', 'TALK.auto.lt30s', null, 3]) assert.equal(readFirstChangeKind(bad), null, String(bad))

  const rows = []
  const people = new Map([['u1', { _id: 'u1', source: 'direct', campaign: null, steps: {} }]])
  const funnel = createGrowthFunnel({
    on: () => true,
    events: { insertOne: async (row) => { rows.push(row) }, createIndex: async () => {} },
    days: { updateOne: async () => {}, createIndex: async () => {} },
    people: {
      findOne: async ({ _id }) => people.get(_id) || null,
      updateOne: async ({ _id, ...rest }, update) => {
        const p = people.get(_id); if (!p) return { modifiedCount: 0 }
        const field = Object.keys(update.$set || {})[0]
        for (const [k, v] of Object.entries(rest)) { if (k.startsWith('steps.') && v?.$exists === false && p.steps[k.slice(6)] !== undefined) return { modifiedCount: 0 } }
        if (field?.startsWith('steps.')) p.steps[field.slice(6)] = update.$set[field]
        return { modifiedCount: 1 }
      },
    },
    io: { account: async () => null, state: async () => null },
    log: { warn() {} },
  })
  assert.equal(await funnel.step({ userId: 'u1', step: 'first-change', kind: 'talk.auto.lt30s' }), true)
  assert.equal(await funnel.step({ userId: 'u1', step: 'first-change', kind: 'talk.press.lt15s' }), false, 'the first one only')
  const kept = rows.filter((row) => row.step === 'first-change')
  assert.deepEqual(kept.map((row) => row.kind), ['talk.auto.lt30s'])
})

function buildWorld({ openedAt, clock }) {
  const events = []
  const talk = { brief: 'track our hiring pipeline', state: 'talk', v: 1, plan: PLAN, summary: PLAN.summary, ...(openedAt !== undefined && { openedAt }) }
  const build = createTalkBuild({
    loadUser: async (userId) => ({ _id: userId, isAnonymous: true }),
    talkOf: async (user, shareId) => (shareId === 'talk1' ? talk : null),
    allowed: async () => {},
    lock: async () => async () => {},
    run: (user, fn) => fn(),
    draft: async () => { throw new Error('a drawing alone drafts nothing') },
    library: { saveMade: async () => ({ itemId: 'i1' }) },
    addBoard: async () => ({ boardId: 'b1' }),
    setTalk: async (shareId, patch) => { Object.assign(talk, patch) },
    facts: async () => '',
    event: (user, step, kind = null) => events.push(kind ? `${step}:${kind}` : step),
    now: () => clock,
  })
  return { events, talk, build: (input) => build.build({ userId: 'gus' }, input) }
}

test('the build says how long the first change took, and whether it was pressed or went on its own', async () => {
  const opened = new Date('2026-12-05T10:00:00Z')
  const pressed = buildWorld({ openedAt: opened, clock: opened.getTime() + 41_000 })
  await pressed.build({ shareId: 'talk1' })
  assert.deepEqual(pressed.events, ['start-built', 'first-change:talk.press.lt60s'])
  const auto = buildWorld({ openedAt: opened, clock: opened.getTime() + 27_000 })
  await auto.build({ shareId: 'talk1', auto: true })
  assert.deepEqual(auto.events, ['start-built', 'first-change:talk.auto.lt30s'])
  // a build already done adds nothing and says nothing again
  await auto.build({ shareId: 'talk1', auto: true })
  assert.deepEqual(auto.events, ['start-built', 'first-change:talk.auto.lt30s'])
  // no time the slate opened: the build is counted, the time is not
  const unknown = buildWorld({ clock: Date.now() })
  await unknown.build({ shareId: 'talk1' })
  assert.deepEqual(unknown.events, ['start-built'])
  // only a real true says it went on its own
  const truthy = buildWorld({ openedAt: opened.getTime(), clock: opened.getTime() + 5_000 })
  await truthy.build({ shareId: 'talk1', auto: 'yes' })
  assert.deepEqual(truthy.events, ['start-built', 'first-change:talk.press.lt15s'])
})

test('wiring: the server passes auto and the slate’s creation time; the page counts down, holds on typing, says Not yet', () => {
  const meteor = app('server/start/meteor.js')
  assert.match(meteor, /talkBuild\.build\(principal, \{ shareId: input\?\.shareId, auto: input\?\.auto === true, ask: input\?\.ask \}\)/)
  assert.match(meteor, /\{ \.\.\.talk, openedAt: access\.slateBase\?\.created \?\? null \}/)
  assert.match(meteor, /const event = \(user, step, kind = null\) => growthStep\(user\._id, step, kind\)/)
  const hook = app('imports/ui/components/start/useStartTalk.js')
  // the countdown itself is shared with the start page's talk (useTalkAuto.js, LAUNCH-NICE 2026-12-05)
  assert.match(app('imports/ui/components/start/useTalkAuto.js'), /talkAutoStep\(\{ turns, waiting, error, refusal, built, held, typing, touched \}\)/)
  assert.match(hook, /useTalkAuto\(\{ turns, waiting, error, refusal, built, typing, go:/)
  assert.match(hook, /send\(AUTO_GO, \{ planNow: true, auto: true \}\)/)
  assert.match(hook, /build\(\{ auto: true \}\)/)
  assert.match(hook, /Meteor\.callAsync\(M\.talk\.build, \{ shareId, ask: Random\.id\(\), \.\.\.\(auto === true && \{ auto: true \}\) \}\)\n\s*setBuilt\(true\)/)
  const panel = app('imports/ui/components/start/StartTalkPanel.jsx')
  // the brief goes ahead by itself only when this page may run it at once (from-our-pages.test.mjs)
  assert.match(panel, /useStartTalk\(\{ shareId, brief: autoRun \? brief : '', onBuilt, typing: Boolean\(text\.trim\(\)\) \}\)/)
  assert.match(panel, /const type = \(value\) => \{ if \(String\(value\)\.trim\(\)\) hold\(\); setText\(value\) \}/)
  assert.match(panel, /onChange=\{type\}/)
  assert.match(panel, /onChange=\{\(\) => \{ hold\(\); setText\(CHANGE\)/)
  assert.match(panel, /\{auto && index === lastAsk && <AutoLine auto=\{auto\} onHold=\{hold\} \/>\}/)
  // the line under the question is shared with the start page's talk (TalkAutoLine.jsx)
  assert.match(panel, /import AutoLine from '\.\/TalkAutoLine'/)
  const line = app('imports/ui/components/start/TalkAutoLine.jsx')
  assert.match(line, /data-start-talk-auto=\{auto\.kind\}/)
  assert.match(line, /data-start-talk-hold=""/)
  // the answer sent for them shows as Slatebox's line, never in their bubble
  assert.match(panel, /if \(turn\.role === 'user' && turn\.auto\) return <Box[^\n]*data-start-talk-went=""[^\n]*\{wentWith\(turns, index\)\}/)
})
