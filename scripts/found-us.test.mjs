// "How did you hear about Slatebox?" (growth tick 44): one optional question, asked once right after an account is made,
// one tap, skippable, never blocking. imports/api/common/found-us.mjs, server/growth/found-us-core.mjs,
// imports/ui/components/FoundUsCard.jsx.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  FOUND_US_AGENTS, FOUND_US_ANSWER_MS, FOUND_US_CHOICES, FOUND_US_COPY, FOUND_US_DETAIL_MS, FOUND_US_LABELS, FOUND_US_OTHER_MAX, FOUND_US_STEPS,
  FOUND_US_ABOVE_COOKIE, cleanFoundUsOther, foundUsCardDue, foundUsStepKind, readFoundUsAnswer,
} from '../web/app/imports/api/common/found-us.mjs'
import { SIDE_STEPS } from '../web/app/imports/api/common/growth.mjs'
import { FoundUsProblem, createFoundUs } from '../web/app/server/growth/found-us-core.mjs'
import { createGrowthFunnel, growthSummary } from '../web/app/server/growth/funnel-core.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const T0 = Date.parse('2026-12-04T12:00:00Z')

// --- a small stand-in for the users collection: the operators the core uses ----------------------------------
const get = (doc, path) => path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), doc)
function set(doc, path, value) {
  const keys = path.split('.')
  let at = doc
  for (const k of keys.slice(0, -1)) at = at[k] ??= {}
  at[keys.at(-1)] = value
}
const same = (a, b) => (a instanceof Date && b instanceof Date ? a.getTime() === b.getTime() : JSON.stringify(a) === JSON.stringify(b))
function matches(doc, filter) {
  return Object.entries(filter).every(([path, want]) => {
    const have = get(doc, path)
    if (want && typeof want === 'object' && !(want instanceof Date)) {
      if ('$exists' in want) return (have !== undefined) === want.$exists
      if ('$ne' in want) return have !== want.$ne
      if ('$in' in want) return want.$in.includes(have)
      if ('$gte' in want) return have instanceof Date && have.getTime() >= want.$gte.getTime()
    }
    return have === want
  })
}
function users(docs) {
  const rows = new Map(docs.map((d) => [d._id, structuredClone(d)]))
  return {
    rows,
    async findOne(filter) { return [...rows.values()].find((d) => matches(d, filter)) ?? null },
    async updateOne(filter, update) {
      const doc = [...rows.values()].find((d) => matches(d, filter))
      if (!doc) return { matchedCount: 0, modifiedCount: 0 }
      let changed = false
      for (const [k, v] of Object.entries(update.$set || {})) { if (!same(get(doc, k), v)) changed = true; set(doc, k, structuredClone(v)) }
      return { matchedCount: 1, modifiedCount: changed ? 1 : 0 }
    },
  }
}
function setup({ on = true, docs = [{ _id: 'm', isAnonymous: false }] } = {}) {
  const clock = { at: T0 }
  const store = users(docs)
  const recorded = []
  const core = createFoundUs({ users: store, on: () => on, record: (userId, step, kind) => recorded.push([userId, step, kind]), now: () => clock.at })
  return { core, store, recorded, clock, doc: (id = 'm') => store.rows.get(id) }
}

// --- the answer: allowed values only, the short line capped and cleaned --------------------------------------
test('the choices, the agents and the copy are the ones asked for', () => {
  // Hacker News and Product Hunt have their own choices for launch week (arrival-small-fixes.test.mjs)
  assert.deepEqual(FOUND_US_CHOICES, ['agent', 'search', 'github', 'hn', 'producthunt', 'friend', 'shared', 'social', 'youtube', 'school', 'other'])
  assert.deepEqual(FOUND_US_AGENTS, ['chatgpt', 'claude', 'gemini', 'perplexity', 'copilot'])
  assert.equal(FOUND_US_COPY.title, 'How did you hear about Slatebox?')
  assert.equal(FOUND_US_LABELS.agent, 'An agent')
  for (const words of [...Object.values(FOUND_US_LABELS), ...Object.values(FOUND_US_COPY)]) assert.doesNotMatch(words, /\bAI\b/, words)
})

test('an answer is one of the choices; which agent only with "An agent"; the line only with "Other"', () => {
  for (const choice of FOUND_US_CHOICES) assert.deepEqual(readFoundUsAnswer({ choice }), { answer: { choice } })
  assert.deepEqual(readFoundUsAnswer({ choice: 'agent', agent: 'claude' }), { answer: { choice: 'agent', agent: 'claude' } })
  for (const bad of [null, 'agent', [], {}, { choice: 'AGENT' }, { choice: 'twitter' }, { choice: 'agent', agent: 'grok' }, { choice: 'agent', agent: 'Claude' },
    { choice: 'search', agent: 'claude' }, { choice: 'search', other: 'bing' }, { choice: 'other', other: 7 }, { choice: 'other', tracking: 'x' },
    { choice: 'agent', $set: { isAdmin: true } }]) {
    assert.ok(readFoundUsAnswer(bad).problem, JSON.stringify(bad))
  }
})

test('the short line is cleaned and capped: no markup, no control characters, at most 80 characters', () => {
  assert.equal(FOUND_US_OTHER_MAX, 80)
  assert.equal(cleanFoundUsOther('  a  podcast\n\tabout\u0000 tools '), 'a podcast about tools')
  assert.equal(cleanFoundUsOther('<script>alert(1)</script>'), 'scriptalert(1)/script')
  assert.equal(cleanFoundUsOther('`rm -rf`\u202e'), 'rm -rf')
  assert.equal(cleanFoundUsOther('   '), null)
  assert.equal(cleanFoundUsOther(undefined), null)
  const long = 'x'.repeat(150)
  assert.equal(readFoundUsAnswer({ choice: 'other', other: long }).answer.other.length, 80)
  assert.match(readFoundUsAnswer({ choice: 'other', other: 'x'.repeat(161) }).problem, /under 80/)
  // an empty line is no line
  assert.deepEqual(readFoundUsAnswer({ choice: 'other', other: '  ' }), { answer: { choice: 'other' } })
})

// --- the server: asked once, one answer, never blocks ------------------------------------------------------
test('a new account is marked to be asked once: Cloud only, never a guest, a student or an account asked before', async () => {
  const { core, doc } = setup({ docs: [{ _id: 'm', isAnonymous: false }, { _id: 'g', isAnonymous: true }, { _id: 's', isAnonymous: false, classroom: { student: true } }, { _id: 'old', isAnonymous: false, foundUsAsk: 'skipped' }] })
  assert.equal(await core.ask('m'), true)
  assert.equal(doc('m').foundUsAsk, 'due')
  assert.equal(await core.ask('m'), false)
  assert.equal(await core.ask('g'), false)
  assert.equal(await core.ask('s'), false)
  assert.equal(await core.ask('old'), false)
  assert.equal(doc('old').foundUsAsk, 'skipped')
  assert.equal(await core.ask(''), false)
  const off = setup({ on: false })
  assert.equal(await off.core.ask('m'), false)
  assert.equal(off.doc().foundUsAsk, undefined)
})

test('the card shows once: only the first "shown" from a due account is true (a second tab, a reload: false)', async () => {
  const { core, doc } = setup()
  assert.equal(await core.shown('m'), false, 'not asked yet')
  await core.ask('m')
  assert.equal(await core.shown('m'), true)
  assert.equal(doc().foundUsAsk, 'shown')
  assert.equal(await core.shown('m'), false)
  assert.equal(await core.ask('m'), false, 'never back to due')
})

test('skip puts it away for good: no answer after it, never asked again', async () => {
  const { core, doc, recorded } = setup()
  await core.ask('m')
  await core.shown('m')
  assert.equal(await core.skip('m'), true)
  assert.equal(doc().foundUsAsk, 'skipped')
  await assert.rejects(core.answer('m', { choice: 'search' }), FoundUsProblem)
  assert.equal(await core.shown('m'), false)
  assert.equal(await core.ask('m'), false)
  assert.equal(doc().foundUs, undefined)
  assert.deepEqual(recorded, [])
  // a second tab's card closed before it showed: from due as well
  const other = setup()
  await other.core.ask('m')
  assert.equal(await other.core.skip('m'), true)
  assert.equal(other.doc().foundUsAsk, 'skipped')
})

test('one tap saves the answer and counts the choice; which agent is a second, optional tap', async () => {
  const { core, doc, recorded, clock } = setup()
  await core.ask('m')
  await assert.rejects(core.answer('m', { choice: 'agent' }), /answered or put away/, 'not before it showed')
  await core.shown('m')
  clock.at += 5_000
  assert.deepEqual(await core.answer('m', { choice: 'agent' }), { saved: true, first: true })
  assert.equal(doc().foundUsAsk, 'answered')
  assert.equal(doc().foundUs.choice, 'agent')
  assert.equal(doc().foundUs.at.getTime(), T0 + 5_000)
  clock.at += 10_000
  assert.deepEqual(await core.answer('m', { choice: 'agent', agent: 'perplexity' }), { saved: true, first: false })
  assert.equal(doc().foundUs.agent, 'perplexity')
  assert.deepEqual(recorded, [['m', 'found-us', 'agent'], ['m', 'found-us-agent', 'perplexity']])
  // a different answer, or a plain repeat, is not taken
  await assert.rejects(core.answer('m', { choice: 'search' }), FoundUsProblem)
  await assert.rejects(core.answer('m', { choice: 'agent' }), FoundUsProblem)
  assert.equal(doc().foundUs.choice, 'agent')
})

test('the short line for "Other" is kept on the account only, never in the counts', async () => {
  const { core, doc, recorded } = setup()
  await core.ask('m')
  await core.shown('m')
  await core.answer('m', { choice: 'other' })
  await core.answer('m', { choice: 'other', other: ' a <b>newsletter</b> ' })
  assert.equal(doc().foundUs.other, 'a bnewsletter/b')
  assert.deepEqual(recorded, [['m', 'found-us', 'other']])
})

test('late answers are refused: after a day from showing, or a detail after 30 minutes', async () => {
  const late = setup()
  await late.core.ask('m')
  await late.core.shown('m')
  late.clock.at += FOUND_US_ANSWER_MS + 1
  await assert.rejects(late.core.answer('m', { choice: 'github' }), FoundUsProblem)
  const detail = setup()
  await detail.core.ask('m')
  await detail.core.shown('m')
  await detail.core.answer('m', { choice: 'agent' })
  detail.clock.at += FOUND_US_DETAIL_MS + 1
  await assert.rejects(detail.core.answer('m', { choice: 'agent', agent: 'claude' }), FoundUsProblem)
  assert.equal(detail.doc().foundUs.agent, undefined)
})

test('a bad answer is refused before anything is written', async () => {
  const { core, doc, recorded } = setup()
  await core.ask('m')
  await core.shown('m')
  await assert.rejects(core.answer('m', { choice: 'tiktok' }), (e) => e instanceof FoundUsProblem && /Choose one of/.test(e.message))
  await assert.rejects(core.answer('m', { choice: 'search', other: 'x' }), FoundUsProblem)
  await assert.rejects(core.answer('', { choice: 'search' }), FoundUsProblem)
  assert.equal(doc().foundUsAsk, 'shown')
  assert.deepEqual(recorded, [])
  // and the question is still there to answer
  assert.deepEqual(await core.answer('m', { choice: 'youtube' }), { saved: true, first: true })
})

// --- the funnel and the Growth page ------------------------------------------------------------------------
test('found-us and found-us-agent are side steps, once per account, with known kinds only, by the first source', async () => {
  for (const step of FOUND_US_STEPS) assert.ok(SIDE_STEPS.includes(step), step)
  assert.equal(foundUsStepKind('found-us', 'school'), 'school')
  assert.equal(foundUsStepKind('found-us', 'claude'), null)
  assert.equal(foundUsStepKind('found-us-agent', 'claude'), 'claude')
  assert.equal(foundUsStepKind('found-us-agent', 'a podcast'), null)
  const coll = () => { const rows = new Map(); let n = 0; return {
    rows,
    async insertOne(doc) { rows.set(`r${++n}`, { ...doc, _id: `r${n}` }) },
    async findOne(f) { return [...rows.values()].find((d) => Object.entries(f).every(([k, v]) => (v && typeof v === 'object' && '$exists' in v ? (get(d, k) !== undefined) === v.$exists : get(d, k) === v))) ?? null },
    async updateOne(f, u, o = {}) {
      let d = await this.findOne(f)
      if (!d) { if (!o.upsert) return { modifiedCount: 0 }; d = { _id: f._id }; Object.assign(d, u.$setOnInsert || {}); rows.set(d._id, d) }
      for (const [k, v] of Object.entries(u.$set || {})) set(d, k, v)
      for (const [k, v] of Object.entries(u.$inc || {})) set(d, k, (get(d, k) || 0) + v)
      return { modifiedCount: 1 }
    },
  } }
  const days = coll()
  const people = coll()
  const funnel = createGrowthFunnel({ events: coll(), days, people, io: { account: async () => null, state: async () => null }, on: () => true, now: () => T0 })
  people.rows.set('a', { _id: 'a', source: 'direct' })
  people.rows.set('b', { _id: 'b', source: 'chatgpt.com' })
  people.rows.set('c', { _id: 'c', source: 'direct' })
  assert.equal(await funnel.step({ userId: 'a', step: 'found-us', kind: 'agent' }), true)
  assert.equal(await funnel.step({ userId: 'a', step: 'found-us', kind: 'agent' }), false, 'once')
  assert.equal(await funnel.step({ userId: 'a', step: 'found-us-agent', kind: 'claude' }), true)
  assert.equal(await funnel.step({ userId: 'b', step: 'found-us', kind: 'agent' }), true)
  assert.equal(await funnel.step({ userId: 'c', step: 'found-us', kind: 'friend' }), true)
  const rows = [...days.rows.values()]
  assert.ok(rows.every((r) => !('userId' in r)), 'no account ids in the counts')
  const s = growthSummary(rows, { now: T0, weeks: 2 })
  assert.equal(s.totals.foundUs.choices.agent, 2)
  assert.equal(s.totals.foundUs.choices.friend, 1)
  assert.equal(s.totals.foundUs.agents.claude, 1)
  assert.deepEqual(s.foundUsBySource.map((r) => [r.source, r.choices.agent, r.choices.friend]), [['direct', 1, 1], ['chatgpt.com', 1, 0]])
  // the funnel's own steps are untouched by the answers
  assert.equal(s.totals.steps.signup, 0)
  assert.deepEqual(s.foundUsChoices, FOUND_US_CHOICES)
})

test('the Growth page shows the answers by choice, by agent and by first source', () => {
  const page = read('web/app/imports/ui/pages/admin/Growth.jsx')
  assert.match(page, /<FoundUs totals=\{data\.totals\} rows=\{data\.foundUsBySource\} \/>/)
  assert.match(page, /data-growth-found-us-sources=""/)
})

// --- the card: shows once, skippable, never blocking -------------------------------------------------------
test('the card is due only for a new member on Cloud, after the account dialog, never with Do Not Track', () => {
  const base = { member: true, ask: 'due', cloud: true }
  assert.equal(foundUsCardDue(base), true)
  assert.equal(foundUsCardDue({ ...base, member: false }), false)
  assert.equal(foundUsCardDue({ ...base, student: true }), false)
  assert.equal(foundUsCardDue({ ...base, cloud: false }), false)
  assert.equal(foundUsCardDue({ ...base, privacy: true }), false)
  assert.equal(foundUsCardDue({ ...base, dialogOpen: true }), false)
  for (const ask of [null, undefined, 'shown', 'answered', 'skipped']) assert.equal(foundUsCardDue({ ...base, ask }), false, String(ask))
})

test('the card shows only when its own "shown" call wins, saves on the first tap, and Skip or × put it away', () => {
  const card = read('web/app/imports/ui/components/FoundUsCard.jsx')
  // shown once: asked once per page, and only the call that moved the account from 'due' shows the card
  assert.match(card, /asked\.current = true\n\s*\/\/[^\n]*\n\s*call\(\{ step: 'shown' \}\)\.then\(\(mine\) => \{ if \(mine === true\) setPhase\('ask'\) \}, \(\) => \{\}\)/)
  // skippable: Skip and × both skip while the choices show
  assert.match(card, /if \(phase === 'ask'\) call\(\{ step: 'skip' \}\)\.catch\(\(\) => \{\}\)/)
  assert.match(card, /data-found-us-skip="" [^>]*onClick=\{close\}/)
  assert.match(card, /aria-label="Close" onClick=\{close\}/)
  // one tap: the choice is saved as it is tapped
  assert.match(card, /const pick = \(value\) => \{\n\s*setChoice\(value\)\n\s*call\(\{ step: 'answer', choice: value \}\)\.catch\(\(\) => \{\}\)/)
  // never blocking: no modal, no awaited call in the way, every error swallowed
  assert.doesNotMatch(card, /<Dialog|<Modal|Backdrop/)
  assert.equal((card.match(/call\(/g) || []).length, (card.match(/\.catch\(\(\) => \{\}\)|, \(\) => \{\}\)/g) || []).length)
  // the short line is capped in the field too
  assert.match(card, /maxLength: FOUND_US_OTHER_MAX/)
  // phone: along the bottom, full width
  assert.match(card, /position: 'fixed', left: 12, right: 12/)
  assert.match(read('web/app/imports/ui/components/MainPaper.jsx'), /<FoundUsCard \/>/)
})

test('the server asks on every sign-up path, publishes only the ask, and refuses bad answers with invalid-input', () => {
  const glue = read('web/app/server/growth/meteor.js')
  assert.match(glue, /if \(step === 'signup'\) foundUs\.ask\(userId\)\.catch\(\(\) => \{\}\)/)
  assert.match(glue, /Meteor\.publish\(null, function foundUsAsk\(\) \{\n\s*if \(!this\.userId \|\| !on\(\)\) return this\.ready\(\)\n\s*return Meteor\.users\.find\(\{ _id: this\.userId \}, \{ fields: \{ foundUsAsk: 1 \} \}\)/)
  assert.match(glue, /if \(error instanceof FoundUsProblem\) throw new Meteor\.Error\('invalid-input', error\.message\)/)
  assert.match(glue, /name: CONSTANTS\.methods\.growth\.foundUs, connectionId: \(\) => true \}, 10, 60000/)
  // every way an account is made already counts signup there (growth-funnel.test.mjs), so each is asked
  assert.match(read('web/app/server/methods/users.js'), /if \(user\.isAnonymous\) growthStep\(user\._id, 'signup'\)/)
  assert.match(read('web/app/server/passkeys/meteor.js'), /if \(updated === 1\) growthStep\(id, 'signup'\)/)
  assert.match(read('web/app/server/methods/pro.js'), /growthStep\(userId, 'signup'\)/)
  assert.match(read('web/app/server/social-signin/meteor.js'), /growthStep\(user\._id, 'signup'\)/)
})

test('the card is the post-sign-up screen: it never waits for the cookie notice, and on a phone sits above it', () => {
  // launch day 2026-12-09: 3 of 4 new accounts never saw the question because it waited for the notice; 0 answers ever
  const base = { member: true, ask: 'due', cloud: true }
  assert.equal(foundUsCardDue(base), true)
  // an unanswered notice no longer holds it back (whatever a caller passes)
  assert.equal(foundUsCardDue({ ...base, consentPending: true }), true)
  const shared = read('web/app/imports/api/common/found-us.mjs')
  assert.doesNotMatch(shared, /consentPending|COOKIE_NOTICE_SELECTOR/)
  const card = read('web/app/imports/ui/components/FoundUsCard.jsx')
  assert.doesNotMatch(card, /consentPending|setInterval|cookie notice is answered first/i)
  assert.match(card, /const due = !asked\.current && foundUsCardDue\(\{\n\s*member: user\?\.member, student: user\?\.student, ask: user\?\.ask, cloud: [^,]+, privacy: privacySignal\(\), dialogOpen,\n\s*\}\)/)
  // it still waits for the account dialog to close, a moment, then only its own 'shown' call shows it
  assert.match(card, /if \(asked\.current\) return\n\s*asked\.current = true/)
  // "Your account is ready." over the question, while the choices show
  assert.equal(FOUND_US_COPY.welcome, 'Your account is ready.')
  assert.match(card, /\{phase === 'ask' && <Typography [^>]*data-found-us-welcome=""[^>]*>\{FOUND_US_COPY\.welcome\}<\/Typography>\}/)
  // phone: just above the notice while it is there (main.css --sb-cookie-room), at the foot once it is answered
  assert.equal(FOUND_US_ABOVE_COOKIE, 'calc(12px + env(safe-area-inset-bottom, 0px) + var(--sb-cookie-room, 0px))')
  assert.match(card, /position: 'fixed', left: 12, right: 12, bottom: FOUND_US_ABOVE_COOKIE, zIndex: 1250/)
  assert.match(read('web/app/imports/ui/common/main.css'), /@media\(max-width:599\.95px\)\{body:has\(\.sb-cookie\)\{--sb-cookie-strip:48px;--sb-cookie-room:56px\}\}/)
  // the notice keeps its own place and marker, under the card
  assert.match(read('web/app/imports/ui/components/CookieNotice.jsx'), /data-cookie-notice=""/)
})
