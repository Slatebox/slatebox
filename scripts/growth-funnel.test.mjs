// The growth funnel (owner request 2026-11-27: conversion tracking for the share mark, comparison
// pages, directories and launch posts): first-party, Slatebox Cloud only, never with Do Not Track or
// Global Privacy Control, counts by source, step and day, each step once per account.
import { adminSections } from '../web/app/imports/ui/pages/admin/admin-navigation.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  INVITE_SOURCES, SHARE_SOURCES, stepSource, COURSE_STEPS, COURSE_STEP_LABELS, PROJECT_COURSE_KIND, SIDE_STEPS, certificateCourseKind, courseStepKind,
  COURSE_STOP_STEPS, COURSE_STOP_LABELS, COURSE_STOP_MARKS, courseStopReport, readCourseStop,
  DIRECT, EXISTING, HUMAN_STEPS, automatedBrowser, automatedFromHeaders, crawlerUserAgent, probeBrowser, uncountedBrowser, GROWTH_STORAGE_KEY, OTHER, PROBE_PARAM, PROBE_UA_MARK, SHARED_LINK, STEPS, cleanLabel, funnelRows, growthOn, laterVisitInput, planVisit,
  privacySignal, privacySignalFromHeaders, probeFromHeaders, probeUserAgent, rate, readRemembered, referrerHost, remember, sourceFromLocation, weekOf,
} from '../web/app/imports/api/common/growth.mjs'
import { RAW_TTL_DAYS, createGrowthFunnel, ensureGrowthIndexes, growthSummary, readVisit } from '../web/app/server/growth/funnel-core.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const DAY = 86_400_000
const T0 = Date.parse('2026-11-27T12:00:00Z') // a Friday

// --- a small in-memory stand-in for the three raw collections -------------------------------
function get(doc, path) {
  return path.split('.').reduce((v, k) => (v == null ? undefined : v[k]), doc)
}
function set(doc, path, value) {
  const keys = path.split('.')
  let at = doc
  for (const k of keys.slice(0, -1)) at = at[k] ??= {}
  at[keys.at(-1)] = value
}
function matches(doc, filter) {
  return Object.entries(filter).every(([path, want]) => {
    const have = get(doc, path)
    if (want && typeof want === 'object' && '$exists' in want) return (have !== undefined) === want.$exists
    return have === want
  })
}
function collection() {
  const rows = new Map()
  let next = 0
  const indexes = []
  return {
    rows,
    indexes,
    async insertOne(doc) { const _id = doc._id ?? `r${++next}`; rows.set(_id, { ...structuredClone(doc), _id }); return { insertedId: _id } },
    async findOne(filter) { return [...rows.values()].find((d) => matches(d, filter)) ?? null },
    async updateOne(filter, update, options = {}) {
      let doc = [...rows.values()].find((d) => matches(d, filter))
      if (!doc) {
        if (!options.upsert) return { matchedCount: 0, modifiedCount: 0 }
        if (filter._id !== undefined && rows.has(filter._id)) { const e = new Error('dup'); e.code = 11000; throw e }
        doc = { _id: filter._id ?? `r${++next}` }
        for (const [k, v] of Object.entries(update.$setOnInsert || {})) set(doc, k, structuredClone(v))
        rows.set(doc._id, doc)
      }
      for (const [k, v] of Object.entries(update.$set || {})) set(doc, k, v)
      for (const [k, v] of Object.entries(update.$inc || {})) set(doc, k, (get(doc, k) || 0) + v)
      return { matchedCount: 1, modifiedCount: 1 }
    },
    async deleteOne(filter) { const d = [...rows.values()].find((x) => matches(x, filter)); if (d) rows.delete(d._id); return { deletedCount: d ? 1 : 0 } },
    async deleteMany(filter) { let n = 0; for (const d of [...rows.values()]) if (matches(d, filter)) { rows.delete(d._id); n += 1 } return { deletedCount: n } },
    async createIndex(spec, options) { indexes.push({ spec, options }) },
  }
}

function setup({ on = true, accounts = {}, states = {}, now = T0, labelsPerDay } = {}) {
  const clock = { at: now }
  const stores = { events: collection(), days: collection(), people: collection() }
  // users.firstTouch as the Meteor glue keeps it: set once, a probe mark added, removed on forget
  const touches = new Map()
  const io = {
    account: async (id) => accounts[id] ?? null,
    state: async (id) => states[id] ?? { slate: false, share: false, invite: false, paid: {} },
    keepFirstTouch: async (id, touch) => {
      if (!touches.has(id)) touches.set(id, structuredClone(touch))
      if (touch.probe) touches.get(id).probe = true
    },
    forgetFirstTouch: async (id) => { touches.delete(id) },
  }
  const funnel = createGrowthFunnel({ ...stores, io, on: () => on, now: () => clock.at, log: { warn() {} }, ...(labelsPerDay && { labelsPerDay }) })
  const count = (step, source, kind = null) => [...stores.days.rows.values()]
    .filter((r) => r.step === step && (source === undefined || r.source === source) && (r.kind ?? null) === kind)
    .reduce((n, r) => n + r.n, 0)
  return { funnel, stores, clock, accounts, states, count, touches }
}

// --- sources -----------------------------------------------------------------------------------
test('a link names its source by ref, else utm_source, with utm_campaign beside it', () => {
  assert.deepEqual(sourceFromLocation({ search: '?ref=made-with' }), { source: 'made-with', campaign: null, tagged: true })
  assert.deepEqual(sourceFromLocation({ search: '?utm_source=HN&utm_campaign=Show HN' }), { source: 'hn', campaign: 'show-hn', tagged: true })
  assert.equal(sourceFromLocation({ search: '?ref=compare-miro&utm_source=x' }).source, 'compare-miro')
  // a tag that does not clean still landed, as 'other'
  assert.deepEqual(sourceFromLocation({ search: '?ref=%F0%9F%98%80' }), { source: OTHER, campaign: null, tagged: true })
})

test('without a tag: the referring site, a shared link opened straight, or direct', () => {
  assert.deepEqual(sourceFromLocation({ referrer: 'https://news.ycombinator.com/item?id=1' }), { source: 'news.ycombinator.com', campaign: null, tagged: false })
  assert.equal(sourceFromLocation({ referrer: 'https://www.slatebox.com/compare/miro/' }).source, 'slatebox.com')
  // a click inside the app is not a source
  assert.equal(sourceFromLocation({ referrer: 'https://app.slatebox.com/new', path: '/new' }).source, DIRECT)
  assert.equal(sourceFromLocation({ path: '/present/abc123' }).source, SHARED_LINK)
  assert.equal(sourceFromLocation({ path: '/canvas/abc123' }).source, SHARED_LINK)
  assert.equal(sourceFromLocation({ path: '/' }).source, DIRECT)
  assert.equal(referrerHost('not a url'), null)
})

test('a label never keeps an address, a link or a key', () => {
  assert.equal(cleanLabel('tim@slatebox.com'), null)
  assert.equal(cleanLabel('tim%40slatebox.com'), null)
  assert.equal(cleanLabel('https://x.com/a'), null)
  assert.equal(cleanLabel('sk-abcdef123456'), null)
  assert.equal(cleanLabel('Product Hunt'), 'product-hunt')
  assert.equal(cleanLabel('x'.repeat(80)).length, 40)
  assert.equal(cleanLabel(''), null)
  assert.equal(cleanLabel(42), null)
  assert.equal(sourceFromLocation({ search: '?ref=tim@slatebox.com' }).source, OTHER)
})

test('Do Not Track and Global Privacy Control, from the browser or the headers', () => {
  assert.equal(privacySignal({ globalPrivacyControl: true }, {}), true)
  assert.equal(privacySignal({ doNotTrack: '1' }, {}), true)
  assert.equal(privacySignal({}, { doNotTrack: '1' }), true)
  assert.equal(privacySignal({ doNotTrack: 'unspecified' }, {}), false)
  assert.equal(privacySignal({}, {}), false)
  assert.equal(privacySignalFromHeaders({ dnt: '1' }), true)
  assert.equal(privacySignalFromHeaders({ 'sec-gpc': '1' }), true)
  assert.equal(privacySignalFromHeaders({ 'user-agent': 'x' }), false)
  assert.equal(privacySignalFromHeaders(null), false)
})

test('an automated browser is never counted', () => {
  assert.equal(automatedBrowser({ webdriver: true }), true)
  assert.equal(automatedBrowser({ webdriver: false }), false)
  assert.equal(automatedBrowser(undefined), false)
  assert.match(read('web/app/imports/ui/components/GrowthBeacon.jsx'), /\|\| silent\(\)\) return/)
})

test('an automated browser that is our own probe is still recorded (marked probe)', () => {
  const bot = { webdriver: true, userAgent: 'Mozilla/5.0 HeadlessChrome/131' }
  // a plain automated browser stays silent
  assert.equal(uncountedBrowser({ nav: bot, location: { search: '', path: '/' } }), true)
  // ?probe=1 on this load, remembered from an earlier load, or the probe user agent: it reports
  assert.equal(uncountedBrowser({ nav: bot, location: { search: '?probe=1', path: '/' } }), false)
  assert.equal(uncountedBrowser({ nav: bot, location: { search: '', path: '/learn' }, remembered: { s: 'direct', c: null, d: '2026-12-04', p: 1 } }), false)
  assert.equal(uncountedBrowser({ nav: { webdriver: true, userAgent: `Mozilla/5.0 ${PROBE_UA_MARK}` }, location: {} }), false)
  // a real browser is never silenced by this check
  assert.equal(uncountedBrowser({ nav: { webdriver: false, userAgent: 'Mozilla/5.0' }, location: {} }), false)
  assert.equal(probeBrowser({ location: { search: '?probe=0' }, nav: { userAgent: 'x' } }), false)
  assert.equal(probeBrowser({ location: { search: '?ref=hn&probe=1' }, nav: { userAgent: 'x' } }), true)
  // every one of the beacon's checks (page load, tab back, and the first input since growth tick 42) uses it, with the
  // load's own address and memory
  const beacon = read('web/app/imports/ui/components/GrowthBeacon.jsx')
  assert.match(beacon, /const silent = \(\) => uncountedBrowser\(\{ location: initial, remembered: readRemembered\(\) \}\)/)
  assert.equal(beacon.match(/silent\(\)/g).length, 3)
  assert.doesNotMatch(beacon, /automatedBrowser\(\)/)
})

test('Cloud only: off on a self-hosted server, without the Cloud license, or switched off', () => {
  const cloud = { public: { env: 'prod', payments: { cloud: true } } }
  assert.equal(growthOn(cloud), true)
  assert.equal(growthOn({ public: { env: 'selfhost', payments: { cloud: true } } }), false)
  assert.equal(growthOn({ public: { env: 'prod', payments: { cloud: false } } }), false)
  assert.equal(growthOn({ public: { env: 'prod' } }), false)
  assert.equal(growthOn({ ...cloud, growth: { enabled: false } }), false)
  // the browser reads the server's answer
  assert.equal(growthOn({ public: { env: 'prod', payments: { cloud: true }, growth: { on: false } } }), false)
  assert.equal(growthOn({ public: { env: 'prod', payments: { cloud: true }, growth: { on: true } } }), true)
  assert.equal(growthOn(undefined), false)
})

test('the browser keeps where it first came from; a later tagged link lands without moving it', () => {
  const store = new Map()
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }
  const first = planVisit({ location: { search: '?ref=made-with' }, remembered: readRemembered(storage), now: T0 })
  assert.deepEqual(first.send, { source: 'made-with', campaign: null, first: true, tagged: true, tagSource: 'made-with', tagCampaign: null })
  remember(first.keep, storage)
  assert.ok(store.has(GROWTH_STORAGE_KEY))
  const later = planVisit({ location: { search: '?utm_source=hn' }, remembered: readRemembered(storage), now: T0 + 3 * DAY })
  assert.deepEqual(later.send, { source: 'made-with', campaign: null, first: false, tagged: true, tagSource: 'hn', tagCampaign: null })
  assert.equal(later.keep.d, '2026-11-27')
  // a broken entry reads as none
  store.set(GROWTH_STORAGE_KEY, '{bad')
  assert.equal(readRemembered(storage), null)
  assert.equal(readRemembered({ getItem() { throw new Error('blocked') } }), null)
})

test('a visit report is cleaned before anything reads it', () => {
  assert.deepEqual(readVisit({ source: 'a@b.c', first: 'yes', tagged: true, tagSource: '' , since: 'x' }),
    { source: DIRECT, campaign: null, first: false, since: null, tagged: true, tagSource: 'other', tagCampaign: null })
  assert.deepEqual(readVisit(null).source, DIRECT)
})

// --- the recorder --------------------------------------------------------------------------------
test('off, or with Do Not Track in the headers, nothing is written', async () => {
  const off = setup({ on: false })
  assert.deepEqual(await off.funnel.visit({ input: { source: 'hn', first: true, tagged: true, tagSource: 'hn' } }), { counted: [] })
  assert.equal(await off.funnel.step({ userId: 'u1', step: 'slate' }), false)
  assert.equal(off.stores.events.rows.size + off.stores.days.rows.size + off.stores.people.rows.size, 0)
  const dnt = setup()
  assert.deepEqual(await dnt.funnel.visit({ userId: 'u1', input: { source: 'hn', first: true, tagged: true, tagSource: 'hn' }, headers: { dnt: '1' } }), { counted: [] })
  assert.equal(dnt.stores.events.rows.size + dnt.stores.days.rows.size + dnt.stores.people.rows.size, 0)
})

test('an anonymous first visit by a tagged link: a landing and a visit, and no account id in the counts', async () => {
  const { funnel, stores, count } = setup()
  const out = await funnel.visit({ input: { source: 'made-with', first: true, tagged: true, tagSource: 'made-with', since: '2026-11-27' } })
  assert.deepEqual(out.counted, ['landing', 'visit'])
  assert.equal(count('landing', 'made-with'), 1)
  assert.equal(count('visit', 'made-with'), 1)
  for (const row of stores.days.rows.values()) {
    assert.equal('userId' in row, false)
    assert.deepEqual(Object.keys(row).sort(), ['_id', 'at', 'campaign', 'day', 'kind', 'n', 'source', 'step', 'week'])
  }
  assert.equal(stores.people.rows.size, 0)
})

test('a guest who signs up, shares, comes back and pays: each step once, under the first source', async () => {
  const { funnel, stores, clock, accounts, states, count } = setup({
    accounts: { g1: { createdAt: new Date(T0), isAnonymous: true } },
  })
  await funnel.visit({ input: { source: 'compare-miro', first: true, tagged: true, tagSource: 'compare-miro', since: '2026-11-27' } })
  // the guest account starts during the same load
  states.g1 = { slate: true, share: false, invite: false, paid: {} }
  let out = await funnel.visit({ userId: 'g1', input: { source: 'compare-miro', first: false, since: '2026-11-27' } })
  assert.deepEqual(out.counted, ['slate'])
  assert.equal(stores.people.rows.get('g1').source, 'compare-miro')
  // the explicit hook for the same step counts nothing more
  assert.equal(await funnel.step({ userId: 'g1', step: 'slate' }), false)
  assert.equal(count('slate', 'compare-miro'), 1)
  // signs up and shares a link
  accounts.g1.isAnonymous = false
  assert.equal(await funnel.step({ userId: 'g1', step: 'share' }), true)
  funnel.recheck('g1')
  out = await funnel.visit({ userId: 'g1', input: { source: 'compare-miro', first: false, since: '2026-11-27' } })
  assert.deepEqual(out.counted, ['signup'])
  // the next day, back, with a team invitation and a Business seat and an own key
  clock.at = T0 + DAY
  states.g1 = { slate: true, share: true, invite: true, paid: { business: true, ownkey: true } }
  funnel.recheck('g1')
  out = await funnel.visit({ userId: 'g1', input: { source: 'compare-miro', first: true, since: '2026-11-27' } })
  assert.deepEqual(out.counted.sort(), ['invite', 'paid:business', 'paid:ownkey', 'return', 'visit'].sort())
  assert.equal(count('paid', 'compare-miro'), 1)
  assert.equal(count('paid', 'compare-miro', 'business'), 1)
  assert.equal(count('paid', 'compare-miro', 'ownkey'), 1)
  // nothing counts twice
  funnel.recheck('g1')
  out = await funnel.visit({ userId: 'g1', input: { source: 'compare-miro', first: true, since: '2026-11-27' } })
  assert.deepEqual(out.counted, [])
  // a top-up later: its own kind, not a second "paid"
  states.g1.paid.topup = true
  funnel.recheck('g1')
  out = await funnel.visit({ userId: 'g1', input: { source: 'compare-miro', since: '2026-11-27' } })
  assert.deepEqual(out.counted, ['paid:topup'])
  assert.equal(count('paid', 'compare-miro'), 1)
  // raw events carry the step and the source, nothing about the person (not even the account id)
  for (const row of stores.events.rows.values()) assert.deepEqual(Object.keys(row).sort(), ['_id', 'at', 'campaign', 'day', 'kind', 'source', 'step', 'week'])
})

test('a guest saving their work counts signup at once, on the server, once per account', async () => {
  const { funnel, accounts, count } = setup({ accounts: { g2: { createdAt: new Date(T0), isAnonymous: true } } })
  await funnel.visit({ userId: 'g2', input: { source: 'direct', first: true, since: '2026-11-27' } })
  assert.equal(count('signup'), 0)
  // users.identify / the passkey claim / a guest's paid checkout call growthStep(id, 'signup') as the account is saved
  accounts.g2.isAnonymous = false
  assert.equal(await funnel.step({ userId: 'g2', step: 'signup' }), true)
  assert.equal(count('signup', 'direct'), 1)
  // a second hook, or the next visit report, counts nothing more
  assert.equal(await funnel.step({ userId: 'g2', step: 'signup' }), false)
  funnel.recheck('g2')
  const out = await funnel.visit({ userId: 'g2', input: { source: 'direct', first: false, since: '2026-11-27' } })
  assert.ok(!out.counted.includes('signup'))
  assert.equal(count('signup'), 1)
})

test('made-up labels cannot fill the database: past the day\'s cap a new label counts as "other"', async () => {
  const { funnel, stores, clock, count } = setup({ labelsPerDay: 3 })
  for (let i = 0; i < 10; i += 1) await funnel.visit({ input: { source: `spam${i}`, first: true, tagged: true, tagSource: `spam${i}`, since: '2026-11-27' } })
  const sources = new Set([...stores.days.rows.values()].map((row) => row.source))
  assert.deepEqual([...sources].sort(), ['other', 'spam0', 'spam1', 'spam2'])
  assert.equal(count('landing', 'other'), 7)
  // a label already seen today still counts as itself
  await funnel.visit({ input: { source: 'spam1', first: true, tagged: true, tagSource: 'spam1', since: '2026-11-27' } })
  assert.equal(count('landing', 'spam1'), 2)
  // a new day, a new allowance
  clock.at += DAY
  await funnel.visit({ input: { source: 'hn', first: true, tagged: true, tagSource: 'hn', since: '2026-11-28' } })
  assert.equal(count('landing', 'hn'), 1)
})

test('an account from before counting began counts only what it pays, under "existing"', async () => {
  const { funnel, stores, states, count } = setup({
    accounts: { old: { createdAt: new Date(T0 - 400 * DAY), isAnonymous: false } },
    states: { old: { slate: true, share: true, invite: true, paid: { pro: true } } },
  })
  const out = await funnel.visit({ userId: 'old', input: { source: 'hn', first: true, tagged: true, tagSource: 'hn', since: '2026-11-27' } })
  assert.deepEqual(out.counted, ['landing', 'paid:pro'])
  assert.equal(stores.people.rows.get('old').source, EXISTING)
  assert.equal(count('signup'), 0)
  assert.equal(count('visit'), 0)
  assert.equal(count('paid', EXISTING, 'pro'), 1)
  assert.ok(states)
})

test('the server counts nothing for an account its browser never reported (opted out, or not Cloud)', async () => {
  const { funnel, stores } = setup({ accounts: { u: { createdAt: new Date(T0), isAnonymous: false } } })
  assert.equal(await funnel.step({ userId: 'u', step: 'share' }), false)
  assert.equal(await funnel.step({ userId: '', step: 'share' }), false)
  assert.equal(stores.days.rows.size, 0)
})

test('forget removes the account row and its raw events; the weekly counts stay', async () => {
  const { funnel, stores } = setup({ accounts: { u: { createdAt: new Date(T0), isAnonymous: false } } })
  await funnel.visit({ userId: 'u', input: { source: 'hn', first: true, tagged: true, tagSource: 'hn', since: '2026-11-27' } })
  assert.ok(stores.people.rows.has('u'))
  const daysBefore = stores.days.rows.size
  assert.equal(await funnel.forget('u'), true)
  assert.equal(stores.people.rows.has('u'), false)
  assert.equal([...stores.events.rows.values()].some((r) => r.userId === 'u'), false)
  assert.equal(stores.days.rows.size, daysBefore)
})

test('an account is read again at most every ten minutes per server, unless asked', async () => {
  let reads = 0
  const { funnel, clock, states } = setup({ accounts: { u: { createdAt: new Date(T0), isAnonymous: true } } })
  states.u = { slate: false, share: false, invite: false, paid: {} }
  const io = states
  const realState = io.u
  Object.defineProperty(io, 'u', { get() { reads += 1; return realState }, configurable: true })
  await funnel.visit({ userId: 'u', input: { source: 'hn', first: true, since: '2026-11-27' } })
  await funnel.visit({ userId: 'u', input: { source: 'hn', since: '2026-11-27' } })
  assert.equal(reads, 1)
  clock.at += 11 * 60_000
  await funnel.visit({ userId: 'u', input: { source: 'hn', since: '2026-11-27' } })
  assert.equal(reads, 2)
  funnel.recheck('u')
  await funnel.visit({ userId: 'u', input: { source: 'hn', since: '2026-11-27' } })
  assert.equal(reads, 3)
})

test('a failure to record never fails the request', async () => {
  const broken = { insertOne: async () => { throw new Error('down') }, updateOne: async () => { throw new Error('down') }, findOne: async () => { throw new Error('down') }, deleteOne: async () => { throw new Error('down') }, deleteMany: async () => { throw new Error('down') } }
  const funnel = createGrowthFunnel({ events: broken, days: broken, people: broken, io: { account: async () => null, state: async () => null }, on: () => true, log: { warn() {} } })
  assert.deepEqual(await funnel.visit({ input: { tagged: true, tagSource: 'x' } }), { counted: [] })
  assert.equal(await funnel.step({ userId: 'u', step: 'slate' }), false)
  assert.equal(await funnel.forget('u'), false)
})

test('indexes: raw events expire after 90 days, counts after about two years, account rows after 400 days', async () => {
  const stores = { events: collection(), days: collection(), people: collection() }
  await ensureGrowthIndexes(stores)
  assert.deepEqual(stores.events.indexes[0], { spec: { at: 1 }, options: { expireAfterSeconds: RAW_TTL_DAYS * 86400 } })
  assert.equal(RAW_TTL_DAYS, 90)
  assert.equal(stores.days.indexes[0].options.expireAfterSeconds, 800 * 86400)
  assert.equal(stores.people.indexes[0].options.expireAfterSeconds, 400 * 86400)
})

// --- the Growth page --------------------------------------------------------------------------
test('the summary: the funnel by source and by week, paid conversions and campaigns', () => {
  const row = (day, source, step, n, extra = {}) => ({ day, week: weekOf(day), source, step, n, campaign: null, kind: null, ...extra })
  const rows = [
    row('2026-11-27', 'made-with', 'landing', 40),
    row('2026-11-27', 'made-with', 'visit', 30),
    row('2026-11-27', 'made-with', 'signup', 6),
    row('2026-11-27', 'made-with', 'paid', 1),
    row('2026-11-27', 'made-with', 'paid', 1, { kind: 'business' }),
    row('2026-11-20', 'hn', 'landing', 100, { campaign: 'show-hn' }),
    row('2026-11-20', 'hn', 'signup', 9, { campaign: 'show-hn' }),
    row('2026-11-20', 'direct', 'visit', 5),
    row('2025-01-01', 'old', 'visit', 999), // before the window
    row('2026-11-27', 'x', 'nonsense', 3),
  ]
  const s = growthSummary(rows, { now: T0, weeks: 4 })
  assert.equal(s.since, '2026-11-02')
  assert.equal(s.byWeek.length, 4)
  assert.equal(s.byWeek.at(-1).week, '2026-11-23')
  assert.equal(s.byWeek.at(-1).steps.landing, 40)
  assert.equal(s.byWeek.at(-2).steps.landing, 100)
  assert.equal(s.totals.steps.visit, 35)
  assert.equal(s.totals.paid.business, 1)
  assert.equal(s.totals.steps.paid, 1)
  assert.deepEqual(s.bySource.map((r) => r.source), ['made-with', 'hn', 'direct'])
  assert.deepEqual(s.campaigns, [{ source: 'hn', campaign: 'show-hn', landing: 100, signup: 9, paid: 0 }])
  // many sources roll up after the top ones
  const many = Array.from({ length: 20 }, (_, i) => row('2026-11-27', `s${i}`, 'visit', i + 1))
  const rolled = growthSummary(many, { now: T0, weeks: 1, topSources: 5 })
  assert.equal(rolled.bySource.length, 6)
  assert.equal(rolled.bySource.at(-1).rolledUp, true)
  assert.equal(rolled.bySource.at(-1).steps.visit, (1 + 15) * 15 / 2)
})

test('funnel rows: each step as a share of the one above it', () => {
  const rows = funnelRows({ landing: 50, visit: 200, slate: 100, signup: 25, share: 5, return: 10, invite: 2, paid: 1 })
  assert.deepEqual(rows.map((r) => r.step), STEPS)
  assert.equal(rows[0].rate, null)
  assert.equal(rows[1].rate, null)
  assert.equal(rows.find((r) => r.step === 'slate').rate, 50)
  assert.equal(rows.find((r) => r.step === 'signup').rate, 25)
  assert.equal(rate(1, 0), null)
})

// --- wiring ------------------------------------------------------------------------------------
test('no cookie, no third-party script: the beacon calls only its own method, and only on Cloud', () => {
  const beacon = read('web/app/imports/ui/components/GrowthBeacon.jsx')
  const shared = read('web/app/imports/api/common/growth.mjs')
  const server = read('web/app/server/growth/meteor.js') + read('web/app/server/growth/funnel-core.mjs')
  for (const text of [beacon, shared, server]) {
    assert.doesNotMatch(text, /document\.cookie\s*=/)
    assert.doesNotMatch(text, /<script|createElement\(['"]script|https?:\/\/(?!app\.slatebox|test\.slatebox)/)
  }
  assert.match(beacon, /growthOn\(Meteor\.settings\)/)
  assert.match(beacon, /privacySignal\(\)/)
  assert.match(beacon, /CONSTANTS\.methods\.growth\.forget/)
  // the server tells browsers whether it runs, from the Cloud license
  assert.match(server, /const on = \(\) => cloudOn\(\) && growthOn\(Meteor\.settings\)/)
  assert.match(server, /Meteor\.settings\.public\.growth = \{ on: on\(\) \}/)
  // the admin read is for server administrators only
  assert.match(server, /isInstanceAdmin\(this\.userId\)/)
  assert.match(read('web/app/client/main.jsx'), /<GrowthBeacon \/>/)
  assert.match(read('web/app/server/main.js'), /import '\.\/growth\/meteor'/)
})

test('the steps are hooked where they happen, and removing an account removes its row', () => {
  assert.match(read('web/app/server/slate-save.js'), /growthStep\(actor\.userId, 'slate'\)/)
  const access = read('web/app/server/methods/slateAccess.js')
  // each with the control it came from (growth tick 28): a known source only (stepSource)
  assert.match(access, /if \(!initialize && type !== 'private'\) growthStep\(this\.userId, 'share', stepSource\('share', source\)\)/)
  // a teammate given access is a share; access taken away is not
  assert.match(access, /if \(permission !== 'NONE'\) growthStep\(ownerId, 'share', 'dialog-member'\)/)
  const users = read('web/app/server/methods/users.js')
  assert.match(users, /if \(!resend\) growthStep\(actor\._id, 'invite', stepSource\('invite', opts\.source\)\)/)
  // a guest becomes a member in three places, and each counts signup (funnel-core keeps it to once)
  assert.match(users, /if \(user\.isAnonymous\) growthStep\(user\._id, 'signup'\)/)
  assert.match(read('web/app/server/passkeys/meteor.js'), /if \(updated === 1\) growthStep\(id, 'signup'\)/)
  assert.match(read('web/app/server/methods/pro.js'), /if \(result\.modifiedCount !== 1\) return 'skipped'\n\s*\/\/[^\n]*\n\s*growthStep\(userId, 'signup'\)/)
  assert.match(users, /await forgetGrowthOf\(user\._id\)/)
})

test('the Growth admin page exists only where the funnel runs', () => {
  const routes = read('web/app/imports/ui/SBRoutes.jsx')
  assert.match(routes, /growthOn\(Meteor\.settings\) && <Route path="\/admin\/growth"/)
  const cloud = { public: { payments: { cloud: true } } }
  assert.ok(adminSections(cloud).some(s => s.to === '/admin/growth'))
  assert.ok(!adminSections({ ...cloud, growth: { enabled: false } }).some(s => s.to === '/admin/growth'))
})

// --- first touch on the account, and our own probes (growth tick 9, 2026-11-30) --------------------
test('a guest keeps its first touch on the account, and it carries over when it signs up', async () => {
  const { funnel, accounts, touches, clock } = setup({ accounts: { g: { createdAt: new Date(T0), isAnonymous: true } } })
  const store = new Map()
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }
  // a click on a tagged slatebox.com link lands on /new; the browser reports, then the guest starts
  const plan = planVisit({ location: { search: '?ref=slatebox.com&utm_campaign=site-home', path: '/new' }, remembered: readRemembered(storage), now: T0 })
  remember(plan.keep, storage)
  await funnel.visit({ input: { ...plan.send, since: plan.keep.d } })
  assert.equal(touches.size, 0, 'no account yet, nothing on any account')
  await funnel.visit({ userId: 'g', input: { source: plan.keep.s, campaign: plan.keep.c, first: false, tagged: false, since: plan.keep.d } })
  assert.deepEqual(touches.get('g'), { source: 'slatebox.com', campaign: 'site-home', day: '2026-11-27' })
  // the guest signs up (same account id) and later arrives by another tagged link: the first touch stays
  accounts.g.isAnonymous = false
  assert.equal(await funnel.step({ userId: 'g', step: 'signup' }), true)
  clock.at = T0 + 2 * DAY
  const later = planVisit({ location: { search: '?utm_source=hn' }, remembered: readRemembered(storage), now: clock.at })
  await funnel.visit({ userId: 'g', input: { ...later.send, since: later.keep.d } })
  assert.deepEqual(touches.get('g'), { source: 'slatebox.com', campaign: 'site-home', day: '2026-11-27' })
})

test('a new account in the same browser (a guest who signs in another way) gets the same first touch', async () => {
  const { funnel, touches } = setup({ accounts: { g: { createdAt: new Date(T0), isAnonymous: true }, m: { createdAt: new Date(T0 + 60_000), isAnonymous: false } } })
  await funnel.visit({ userId: 'g', input: { source: 'compare-miro', campaign: null, first: true, tagged: true, tagSource: 'compare-miro', since: '2026-11-27' } })
  await funnel.visit({ userId: 'm', input: { source: 'compare-miro', campaign: null, first: false, since: '2026-11-27' } })
  assert.equal(touches.get('g').source, 'compare-miro')
  assert.equal(touches.get('m').source, 'compare-miro')
})

test('an account counted before first touch existed gets it from its own row, never from the current report', async () => {
  const { funnel, stores, touches } = setup({ accounts: { u: { createdAt: new Date(T0), isAnonymous: true } } })
  await stores.people.insertOne({ _id: 'u', source: 'made-with', campaign: null, firstDay: '2026-11-26', at: new Date(T0), steps: {} })
  await funnel.visit({ userId: 'u', input: { source: 'direct', first: false, tagged: true, tagSource: 'hn', since: '2026-11-26' } })
  assert.deepEqual(touches.get('u'), { source: 'made-with', campaign: null, day: '2026-11-26' })
})

test('no first touch for an account from before the funnel, and forget removes it', async () => {
  const { funnel, touches } = setup({ accounts: { old: { createdAt: new Date(T0 - 400 * DAY), isAnonymous: false }, u: { createdAt: new Date(T0), isAnonymous: true } } })
  await funnel.visit({ userId: 'old', input: { source: 'hn', first: true, tagged: true, tagSource: 'hn', since: '2026-11-27' } })
  assert.equal(touches.has('old'), false)
  await funnel.visit({ userId: 'u', input: { source: 'hn', first: true, since: '2026-11-27' } })
  assert.equal(touches.has('u'), true)
  assert.equal(await funnel.forget('u'), true)
  assert.equal(touches.has('u'), false)
  // Do Not Track: nothing kept on the account either
  const dnt = setup({ accounts: { d: { createdAt: new Date(T0), isAnonymous: true } } })
  await dnt.funnel.visit({ userId: 'd', input: { source: 'hn', first: true, since: '2026-11-27' }, headers: { dnt: '1' } })
  assert.equal(dnt.touches.size, 0)
})

test('?probe=1 marks our own probe for good in this browser, and every report says so', () => {
  assert.equal(PROBE_PARAM, 'probe')
  assert.deepEqual(sourceFromLocation({ search: '?ref=slatebox.com&probe=1' }), { source: 'slatebox.com', campaign: null, tagged: true, probe: true })
  assert.deepEqual(sourceFromLocation({ search: '?probe=1' }), { source: DIRECT, campaign: null, tagged: false, probe: true })
  assert.equal('probe' in sourceFromLocation({ search: '?probe=0' }), false)
  const store = new Map()
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }
  const first = planVisit({ location: { search: '?ref=slatebox.com&probe=1' }, remembered: readRemembered(storage), now: T0 })
  assert.equal(first.send.probe, true)
  assert.equal(first.keep.p, 1)
  remember(first.keep, storage)
  // a later load without the parameter is still the probe
  const later = planVisit({ location: { search: '' }, remembered: readRemembered(storage), now: T0 + DAY })
  assert.equal(later.send.probe, true)
  assert.equal(later.send.source, 'slatebox.com')
  // a real visitor's reports never carry it
  assert.equal('probe' in planVisit({ location: { search: '?ref=hn' }, remembered: null, now: T0 }).send, false)
  // the beacon's later reports carry it too (laterVisitInput, every later report and the first input)
  assert.equal(laterVisitInput(later.keep).probe, true)
  assert.equal(laterVisitInput(later.keep, { human: true }).probe, true)
  assert.equal('probe' in laterVisitInput(planVisit({ location: { search: '?ref=hn' }, remembered: null, now: T0 }).keep), false)
  const beacon = read('web/app/imports/ui/components/GrowthBeacon.jsx')
  assert.match(beacon, /\? laterVisitInput\(plan\.keep\)/)
  assert.match(beacon, /laterVisitInput\(plan\.keep, \{ human: true \}\)/)
})

test('a probe user agent is our own traffic too', () => {
  assert.equal(PROBE_UA_MARK, 'slatebox-probe')
  assert.equal(probeUserAgent('Mozilla/5.0 (Macintosh) Chrome/131 slatebox-probe/1'), true)
  assert.equal(probeUserAgent('Mozilla/5.0 (Macintosh) Chrome/131'), false)
  assert.equal(probeFromHeaders({ 'user-agent': 'x Slatebox-Probe' }), true)
  assert.equal(probeFromHeaders({}), false)
  assert.equal(probeFromHeaders(null), false)
})

test('a probe is recorded end to end but marked, and never in the counts the Growth page reads', async () => {
  const { funnel, stores, touches, states, accounts } = setup({ accounts: { p: { createdAt: new Date(T0), isAnonymous: true }, q: { createdAt: new Date(T0), isAnonymous: true } } })
  let out = await funnel.visit({ input: { source: 'slatebox.com', campaign: 'site-home', first: true, tagged: true, tagSource: 'slatebox.com', tagCampaign: 'site-home', probe: true, since: '2026-11-27' } })
  assert.deepEqual(out.counted, ['landing', 'visit'])
  states.p = { slate: true, share: false, invite: false, paid: {} }
  out = await funnel.visit({ userId: 'p', input: { source: 'slatebox.com', campaign: 'site-home', first: false, probe: true, since: '2026-11-27' } })
  assert.deepEqual(out.counted, ['slate'])
  accounts.p.isAnonymous = false
  assert.equal(await funnel.step({ userId: 'p', step: 'signup' }), true)
  assert.equal(stores.days.rows.size, 0, 'nothing in the counts')
  assert.equal(stores.events.rows.size, 4)
  for (const row of stores.events.rows.values()) assert.equal(row.probe, true)
  assert.equal(stores.people.rows.get('p').probe, true)
  assert.deepEqual(touches.get('p'), { source: 'slatebox.com', campaign: 'site-home', day: '2026-11-27', probe: true })
  // by user agent, without the parameter
  await funnel.visit({ userId: 'q', input: { source: 'direct', first: true, since: '2026-11-27' }, headers: { 'user-agent': 'Chrome slatebox-probe' } })
  assert.equal(stores.people.rows.get('q').probe, true)
  assert.equal(touches.get('q').probe, true)
  assert.equal(stores.days.rows.size, 0)
})

test('a probe report is cleaned like any other: probe only when it is exactly true', () => {
  assert.equal(readVisit({ source: 'hn', probe: true }).probe, true)
  assert.equal('probe' in readVisit({ source: 'hn', probe: 'yes' }), false)
  assert.equal('probe' in readVisit({ source: 'hn' }), false)
})

test('the first touch is a top-level account field, set once, never published, removed on forget', () => {
  const server = read('web/app/server/growth/meteor.js')
  assert.match(server, /updateOne\(\{ _id: userId, firstTouch: \{ \$exists: false \} \}, \{ \$set: \{ firstTouch: touch \} \}\)/)
  // forget takes the first thing made with it (growth/signup-attribution-1217)
  assert.match(server, /\$unset: \{ firstTouch: '', firstMade: '' \}/)
  // signing up sets the profile, never the first touch or the first thing made
  assert.doesNotMatch(read('web/app/server/methods/users.js'), /firstTouch|firstMade/)
  assert.doesNotMatch(read('web/app/server/publications.js'), /firstTouch|firstMade/)
})

test('agent starters: "starter shown" and "starter used" count once per account, with their kind, beside the allowance and the funnel', async () => {
  const { funnel, stores, count } = setup({ accounts: { g: { createdAt: new Date(T0), isAnonymous: true }, p: { createdAt: new Date(T0), isAnonymous: true } } })
  // no people row yet (the beacon never reported): nothing
  assert.equal(await funnel.step({ userId: 'g', step: 'starter-shown', kind: 'library-board' }), false)
  await funnel.visit({ userId: 'g', input: { source: 'direct', first: true, since: '2026-11-27' } })
  assert.equal(await funnel.step({ userId: 'g', step: 'starter-shown', kind: 'library-board' }), true)
  assert.equal(await funnel.step({ userId: 'g', step: 'starter-shown', kind: 'filled' }), false)
  assert.equal(await funnel.step({ userId: 'g', step: 'starter-used', kind: 'risks' }), true)
  assert.equal(await funnel.step({ userId: 'g', step: 'starter-used', kind: 'summary' }), false)
  assert.equal(count('starter-shown', 'direct', 'library-board'), 1)
  assert.equal(count('starter-used', 'direct', 'risks'), 1)
  // a kind that does not clean is dropped, never stored as given
  await funnel.visit({ userId: 'p', input: { source: 'direct', first: true, since: '2026-11-27' } })
  assert.equal(await funnel.step({ userId: 'p', step: 'starter-shown', kind: 'me@example.com' }), true)
  assert.equal(count('starter-shown', 'direct', null), 1)
  // the funnel's own steps still carry no kind
  assert.equal(await funnel.step({ userId: 'p', step: 'share', kind: 'library-board' }), true)
  assert.equal(count('share', 'direct', null), 1)
  // what became of the agent's own example's preview (growth tick 25): once per account, with the example's kind
  assert.equal(await funnel.step({ userId: 'g', step: 'preview-kept', kind: 'auto-fill' }), true)
  assert.equal(await funnel.step({ userId: 'g', step: 'preview-kept', kind: 'auto-fill' }), false)
  assert.equal(await funnel.step({ userId: 'p', step: 'preview-abandoned', kind: 'auto-fill' }), true)
  // its showing (growth tick 55), once per account too
  assert.equal(await funnel.step({ userId: 'p', step: 'preview-shown', kind: 'auto-fill' }), true)
  assert.equal(await funnel.step({ userId: 'p', step: 'preview-shown', kind: 'auto-fill' }), false)
  assert.equal(count('preview-shown', 'direct', 'auto-fill'), 1)
  assert.equal(count('preview-kept', 'direct', 'auto-fill'), 1)
  assert.equal(count('preview-abandoned', 'direct', 'auto-fill'), 1)
  // the Growth page: totals and weeks beside the free agent allowance, never in the funnel's shares
  const s = growthSummary([...stores.days.rows.values()], { now: T0, weeks: 2 })
  // (activation P5, 2026-12-14: Make your own slate's three steps sit with them)
  assert.deepEqual(s.totals.starter, { 'starter-shown': 2, 'starter-used': 1, 'preview-shown': 1, 'preview-kept': 1, 'preview-discarded': 0, 'preview-abandoned': 1, 'example-failed': 0, 'own-slate-shown': 0, 'own-slate-used': 0, 'own-slate-dismissed': 0 })
  assert.equal(s.byWeek.at(-1).starter['starter-used'], 1)
  assert.deepEqual(s.starterSteps, ['starter-shown', 'starter-used', 'preview-shown', 'preview-kept', 'preview-discarded', 'preview-abandoned', 'example-failed', 'own-slate-shown', 'own-slate-used', 'own-slate-dismissed'])
  // apart from the free allowance's own counts and the funnel's
  assert.deepEqual(s.totals.agent, { agent: 0, 'agent-limit': 0 })
  assert.equal(s.totals.steps.share, 1)
  // the allowance's own steps never take a kind
  assert.equal(await funnel.step({ userId: 'g', step: 'agent', kind: 'library-board' }), true)
  assert.equal(count('agent', 'direct', null), 1)
})

test('a student account (Slatebox Classes) is never counted: no visit, no landing, no step, no people row', async () => {
  const { funnel, stores } = setup({ accounts: { s1: { createdAt: new Date(T0), isAnonymous: false, classroom: { student: true } } } })
  const out = await funnel.visit({ userId: 's1', input: { source: 'made-with', first: true, tagged: true, tagSource: 'made-with', since: '2026-11-27' } })
  assert.deepEqual(out.counted, [])
  assert.equal(await funnel.step({ userId: 's1', step: 'slate' }), false)
  assert.equal(stores.people.rows.size, 0)
  assert.equal(stores.days.rows.size, 0)
  assert.equal(stores.events.rows.size, 0)
})

test('a first share and a first invitation keep the control they came from, a known name only (growth tick 28)', async () => {
  const accounts = { a: { createdAt: new Date(T0), isAnonymous: true }, b: { createdAt: new Date(T0), isAnonymous: false }, c: { createdAt: new Date(T0), isAnonymous: false } }
  const { funnel, stores, count } = setup({ accounts })
  for (const id of ['a', 'b', 'c']) await funnel.visit({ userId: id, input: { source: 'direct', first: true, since: '2026-11-27' } })
  assert.equal(await funnel.step({ userId: 'a', step: 'share', kind: 'nudge-copy' }), true)
  // once per account: a second share, from anywhere, is not counted again
  assert.equal(await funnel.step({ userId: 'a', step: 'share', kind: 'dialog-link' }), false)
  assert.equal(await funnel.step({ userId: 'b', step: 'share', kind: 'dialog-quick' }), true)
  // an unknown name, or a share source on an invitation, is dropped: the step counts with no kind
  assert.equal(await funnel.step({ userId: 'c', step: 'share', kind: 'Nudge-Copy' }), true)
  assert.equal(await funnel.step({ userId: 'b', step: 'invite', kind: 'nudge-copy' }), true)
  assert.equal(await funnel.step({ userId: 'c', step: 'invite', kind: 'team-page' }), true)
  assert.equal(count('share', 'direct', 'nudge-copy'), 1)
  assert.equal(count('share', 'direct', 'dialog-quick'), 1)
  assert.equal(count('share', 'direct', 'dialog-link'), 0)
  assert.equal(count('share', 'direct', null), 1)
  assert.equal(count('invite', 'direct', null), 1)
  assert.equal(count('invite', 'direct', 'team-page'), 1)
  // the Growth page still counts every share and invitation in the funnel, whatever its kind
  const s = growthSummary([...stores.days.rows.values()], { now: T0, weeks: 2 })
  assert.equal(s.totals.steps.share, 3)
  assert.equal(s.totals.steps.invite, 2)
  assert.deepEqual([...SHARE_SOURCES], ['nudge-copy', 'nudge-send', 'dialog-quick', 'dialog-link', 'dialog-member', 'menu-copy', 'team-start'])
  assert.deepEqual([...INVITE_SOURCES], ['team-page', 'team-create'])
  for (const [step, value, want] of [['share', 'nudge-send', 'nudge-send'], ['share', 'team-page', null], ['invite', 'team-create', 'team-create'], ['slate', 'nudge-copy', null], ['share', null, null], ['share', { toString: () => 'nudge-copy' }, null]]) {
    assert.equal(stepSource(step, value), want, `${step} ${value}`)
  }
})

test('the pages name the control for each share and invitation', () => {
  const sharing = read('web/app/imports/ui/components/slate/SlateSharing.jsx')
  assert.match(sharing, /configureLink\('unlisted', 'EDIT', 'dialog-quick'\)/)
  assert.match(sharing, /slateAccess\.configureLink, \{ slateId, type, permission: nextPermission, source \}/)
  assert.match(sharing, /configure\(type, permission, 'dialog-link'\)/)
  assert.match(read('web/app/imports/ui/components/teams/InvitePeopleDialog.jsx'), /source: 'team-page'/)
  assert.match(read('web/app/imports/ui/components/teams/CreateOrganization.jsx'), /source: 'team-create'/)
  const nudge = read('web/app/imports/ui/components/TeammateNudge.jsx')
  assert.match(nudge, /source: send \? 'nudge-send' : 'nudge-copy'/)
})

// --- courses (growth course funnel, 2026-12-04) -----------------------------------------------------------------------
test('course steps: side steps with labels, the kind a library item id as it is, never a name or an address', () => {
  assert.deepEqual(COURSE_STEPS, ['course-start', 'course-finish', 'certificate-issued'])
  for (const step of COURSE_STEPS) {
    assert.ok(SIDE_STEPS.includes(step) && !STEPS.includes(step), step)
    assert.ok(COURSE_STEP_LABELS[step], step)
    assert.doesNotMatch(COURSE_STEP_LABELS[step], /\bAI\b/)
  }
  assert.equal(courseStepKind('course:ai-2010-2026'), null)
  assert.equal(courseStepKind('AbC123xyz'), 'AbC123xyz', 'an item id keeps its case')
  assert.equal(courseStepKind('ai-2010-2026'), 'ai-2010-2026')
  assert.equal(courseStepKind(PROJECT_COURSE_KIND), 'project')
  // a certificate's course: the built-in course's item, a public course's 'lib:<itemId>', else a project course
  assert.equal(certificateCourseKind({ _id: 'lib:abc', libraryCourse: { itemId: 'abc' } }), 'abc')
  assert.equal(certificateCourseKind({ _id: 'lib:Pub42', ownerId: 'ana' }), 'Pub42')
  assert.equal(certificateCourseKind({ _id: 'projSecret1', orgId: 't1' }), 'project', 'never a project id')
  for (const bad of [null, undefined, '', 'a.b', 'ana@example.com', 'https://x.test/c', 'x'.repeat(65), 42]) assert.equal(courseStepKind(bad), null, String(bad))
})

test('course steps: once per account per course, under the account\'s source, with the course as kind', async () => {
  const { funnel, stores, count } = setup({ accounts: { u1: { createdAt: new Date(T0), isAnonymous: false } } })
  await funnel.visit({ userId: 'u1', input: { source: 'show-hn', first: true, since: '2026-11-27' } })
  for (const step of COURSE_STEPS) {
    assert.equal(await funnel.step({ userId: 'u1', step, kind: 'ai-2010-2026' }), true, step)
    assert.equal(await funnel.step({ userId: 'u1', step, kind: 'ai-2010-2026' }), false, `${step} once`)
    assert.equal(count(step, 'show-hn', 'ai-2010-2026'), 1)
  }
  // another course is its own start
  assert.equal(await funnel.step({ userId: 'u1', step: 'course-start', kind: 'Xy7pQ' }), true)
  assert.equal(count('course-start', 'show-hn', 'Xy7pQ'), 1)
  // without a course, or with anything that is not an item id: not counted, and no mark taken
  assert.equal(await funnel.step({ userId: 'u1', step: 'course-start' }), false)
  assert.equal(await funnel.step({ userId: 'u1', step: 'course-start', kind: 'ana@example.com' }), false)
  const marks = Object.keys(stores.people.rows.get('u1').steps).filter((k) => k.startsWith('course-') || k.startsWith('certificate-'))
  assert.deepEqual(marks.sort(), ['certificate-issued:ai-2010-2026', 'course-finish:ai-2010-2026', 'course-start:Xy7pQ', 'course-start:ai-2010-2026'])
  for (const row of stores.events.rows.values()) assert.ok(!JSON.stringify(row).includes('u1'), 'no account id in a raw event')
})

test('course steps: a guest counts under the guest account and keeps it on signing up in place; never for an unreported account', async () => {
  const { funnel, accounts, count } = setup({ accounts: { g9: { createdAt: new Date(T0), isAnonymous: true } } })
  await funnel.visit({ userId: 'g9', input: { source: 'compare-miro', first: true, since: '2026-11-27' } })
  assert.equal(await funnel.step({ userId: 'g9', step: 'course-start', kind: 'c1' }), true)
  // signs up in place (users.identify: the same id): the same row, so the same course is not started twice
  accounts.g9.isAnonymous = false
  assert.equal(await funnel.step({ userId: 'g9', step: 'course-start', kind: 'c1' }), false)
  assert.equal(await funnel.step({ userId: 'g9', step: 'certificate-issued', kind: 'c1' }), true)
  assert.equal(count('course-start', 'compare-miro', 'c1'), 1)
  assert.equal(count('certificate-issued', 'compare-miro', 'c1'), 1)
  // an account its browser never reported (opted out, or not Cloud): nothing
  assert.equal(await funnel.step({ userId: 'nobody', step: 'course-start', kind: 'c1' }), false)
})

test('course steps: a failure to record never fails the learning path', async () => {
  const broken = { insertOne: async () => { throw new Error('down') }, updateOne: async () => { throw new Error('down') }, findOne: async () => { throw new Error('down') } }
  const funnel = createGrowthFunnel({ events: broken, days: broken, people: broken, io: { account: async () => null, state: async () => null }, on: () => true, log: { warn() {} } })
  for (const step of COURSE_STEPS) assert.equal(await funnel.step({ userId: 'u', step, kind: 'c1' }), false)
})

test('course steps are hooked where they happen: enroll, completion, the certificate issue path', () => {
  const enrollments = read('web/app/server/learn/enrollments.mjs')
  assert.match(enrollments, /await enrollments\.insertOne\(doc\)\n\s*\/\/[^\n]*\n\s*count\(learner, 'course-start', item\)/)
  assert.match(enrollments, /if \(finished\) count\(learner, 'course-finish', item\)/)
  const certificates = read('web/app/server/learn/certificates.mjs')
  assert.match(certificates, /onIssued\(\{ drive, userId: user\._id \}\)/)
  const learn = read('web/app/server/learn/meteor.js')
  assert.match(learn, /onIssued: \(\{ drive, userId \}\) => growthStep\(userId, 'certificate-issued', certificateCourseKind\(drive\)\)/)
  assert.match(learn, /funnel: \(accountId, step, itemId\) => growthStep\(accountId, step, itemId\)/)
})

// --- course stops (2026-12-11: 79% of course starts left by step 1; how far do the rest get?) ------------------------
test('course stops: a side step with a label, reported as <course>:<stops reached> on a mark, kept as stop-<n> alone', () => {
  assert.deepEqual(COURSE_STOP_STEPS, ['course-stop'])
  assert.ok(SIDE_STEPS.includes('course-stop') && !STEPS.includes('course-stop'))
  assert.ok(COURSE_STOP_LABELS['course-stop'])
  assert.doesNotMatch(COURSE_STOP_LABELS['course-stop'], /\bAI\b/)
  assert.deepEqual(COURSE_STOP_MARKS.slice(0, 10), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'every one of the first ten stops')
  assert.equal(courseStopReport('ai-2010-2026', 3), 'ai-2010-2026:3')
  assert.equal(courseStopReport('ai-2010-2026', 11), null, 'not a mark')
  assert.equal(courseStopReport('ana@example.com', 3), null)
  assert.equal(courseStopReport(PROJECT_COURSE_KIND, 3), null, 'a project course is a team\'s own: never')
  assert.deepEqual(readCourseStop('ai-2010-2026:3'), { course: 'ai-2010-2026', kind: 'stop-3', mark: 'ai-2010-2026~3' })
  for (const bad of [null, 3, '', 'ai-2010-2026', 'ai-2010-2026:11', 'ai-2010-2026:-1', 'ai-2010-2026:3.0', ':3', 'a.b:3', 'project:3', 'x:1e1']) assert.equal(readCourseStop(bad), null, String(bad))
})

test('course stops: once per account, course and mark, under the account\'s source, the kind never naming the course', async () => {
  const { funnel, stores, count } = setup({ accounts: { u1: { createdAt: new Date(T0), isAnonymous: true } } })
  await funnel.visit({ userId: 'u1', input: { source: 'show-hn', first: true, since: '2026-11-27' } })
  for (const n of [1, 2, 3]) {
    assert.equal(await funnel.step({ userId: 'u1', step: 'course-stop', kind: courseStopReport('ai-2010-2026', n) }), true, `stop ${n}`)
    assert.equal(await funnel.step({ userId: 'u1', step: 'course-stop', kind: courseStopReport('ai-2010-2026', n) }), false, `stop ${n} once`)
  }
  // another course counts its own stops: the drop is summed over courses
  assert.equal(await funnel.step({ userId: 'u1', step: 'course-stop', kind: courseStopReport('Xy7pQ', 1) }), true)
  assert.equal(count('course-stop', 'show-hn', 'stop-1'), 2)
  assert.equal(count('course-stop', 'show-hn', 'stop-3'), 1)
  // a kind that is no report: not counted, no mark taken
  assert.equal(await funnel.step({ userId: 'u1', step: 'course-stop', kind: 'stop-4' }), false)
  assert.equal(await funnel.step({ userId: 'u1', step: 'course-stop', kind: 'ai-2010-2026:11' }), false)
  const marks = Object.keys(stores.people.rows.get('u1').steps).filter((k) => k.startsWith('course-stop'))
  assert.deepEqual(marks.sort(), ['course-stop:Xy7pQ~1', 'course-stop:ai-2010-2026~1', 'course-stop:ai-2010-2026~2', 'course-stop:ai-2010-2026~3'])
  for (const row of stores.events.rows.values()) {
    assert.ok(!JSON.stringify(row).includes('u1'), 'no account id in a raw event')
    if (row.step === 'course-stop') assert.match(row.kind, /^stop-\d+$/, 'the kind is the mark alone')
  }
})

test('course catch-up: the report that makes a people row counts the course steps reached before it, once, never for an older account', async () => {
  const reached = { g1: [{ itemId: 'ai-2010-2026', stops: 3 }, { itemId: PROJECT_COURSE_KIND, stops: 5 }, { itemId: 'bad id!', stops: 2 }], old: [{ itemId: 'ai-2010-2026', stops: 4 }] }
  let reads = 0
  const t = setup({ accounts: { g1: { createdAt: new Date(T0), isAnonymous: true }, old: { createdAt: new Date(T0 - 400 * 864e5), isAnonymous: false }, boom: { createdAt: new Date(T0), isAnonymous: true } } })
  const funnel = createGrowthFunnel({ ...t.stores, on: () => true, now: () => t.clock.at, log: { warn() {} },
    io: { account: async (id) => t.accounts[id] ?? null, state: async () => ({ paid: {} }), courseReached: async (id) => { reads += 1; if (id === 'boom') throw new Error('down'); return reached[id] || [] } } })
  const out = await funnel.visit({ userId: 'g1', input: { source: 'show-hn', first: true, since: '2026-11-27' } })
  assert.deepEqual(out.counted.filter((c) => c.startsWith('course')), ['course-start', 'course-stop', 'course-stop', 'course-stop'])
  assert.equal(t.count('course-stop', 'show-hn', 'stop-3'), 1)
  assert.equal(t.count('course-start', 'show-hn', 'ai-2010-2026'), 1)
  assert.equal(t.count('course-stop', 'show-hn', 'stop-4'), 0, 'a project course and an unclean id are never counted')
  // read at most once per recheck per account
  await funnel.visit({ userId: 'g1', input: { source: 'show-hn', first: false, since: '2026-11-27' } })
  assert.equal(reads, 1)
  // later, further on: only the new marks
  reached.g1[0].stops = 5
  t.clock.at += 11 * 60_000
  const later = await funnel.visit({ userId: 'g1', input: { source: 'show-hn', first: false, since: '2026-11-27' } })
  assert.deepEqual(later.counted.filter((c) => c.startsWith('course')), ['course-stop', 'course-stop'])
  assert.equal(t.count('course-stop', 'show-hn', 'stop-1'), 1)
  assert.equal(t.count('course-start', 'show-hn', 'ai-2010-2026'), 1)
  // an account from before the funnel counts only what it pays: not read at all
  const before = reads
  await funnel.visit({ userId: 'old', input: { source: 'direct', first: true, since: '2026-11-27' } })
  assert.equal(reads, before)
  // a read that fails never loses the visit
  const failed = await funnel.visit({ userId: 'boom', input: { source: 'direct', first: true, since: '2026-11-27' } })
  assert.ok(failed.counted.includes('visit'))
})

test('course catch-up: a people row made over an hour ago is never caught up, so a deploy cannot date old stops this week', async () => {
  const reached = {}
  let reads = 0
  const t = setup({ accounts: { vet: { createdAt: new Date(T0 - 30 * 864e5), isAnonymous: false } } })
  const funnel = createGrowthFunnel({ ...t.stores, on: () => true, now: () => t.clock.at, log: { warn() {} },
    io: { account: async (id) => t.accounts[id] ?? null, state: async () => ({ paid: {} }), courseReached: async (id) => { reads += 1; return reached[id] || [] } } })
  // the row is made on a visit before the courses (or before this code shipped)
  await funnel.visit({ userId: 'vet', input: { source: 'github', first: true, since: '2026-10-20' } })
  const before = reads
  // weeks of stops it reached while the server counted them live (or before the catch-up existed), then a visit
  reached.vet = [{ itemId: 'ai-2010-2026', stops: 8 }]
  t.clock.at += 61 * 60_000
  const out = await funnel.visit({ userId: 'vet', input: { source: 'github', first: false, since: '2026-10-20' } })
  assert.deepEqual(out.counted.filter((c) => c.startsWith('course')), [])
  assert.equal(reads, before, 'not read at all')
  assert.equal(t.count('course-start', 'github', 'ai-2010-2026'), 0)
  assert.equal(t.count('course-stop', 'github', 'stop-1'), 0)
})

test('course stops are hooked where a learner opens a stop (learn.courseStep), never for an agent', () => {
  const enrollments = read('web/app/server/learn/enrollments.mjs')
  assert.match(enrollments, /if \(event === 'open' && principal\.kind !== 'agent'\) countStops\(learner, item, reached\.before, reached\.after\)/)
  assert.match(enrollments, /funnel\(learner\.userId \|\| learner\.guestId, 'course-stop', report\)/)
})

// --- growth tick 42: crawlers that run the page, and people's first input ----------------------------------------
const UA = {
  googlebot: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Googlebot/2.1; +http://www.google.com/bot.html) Chrome/131.0.0.0 Safari/537.36',
  bingbot: 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
  headless: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/143.0.7499.4 Safari/537.36',
  chrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  cubot: 'Mozilla/5.0 (Linux; Android 13; CUBOT P80) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',
  pinterestApp: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [Pinterest/iOS]',
  probe: 'Mozilla/5.0 HeadlessChrome/143 slatebox-probe/1',
}

test('a crawler, a link preview or a headless browser is automated; a person\'s browser, a phone that ends in "bot" and an in-app browser are not', () => {
  for (const key of ['googlebot', 'bingbot', 'headless']) {
    assert.equal(crawlerUserAgent(UA[key]), true, key)
    assert.equal(automatedBrowser({ userAgent: UA[key] }), true, key)
    assert.equal(automatedFromHeaders({ 'user-agent': UA[key] }), true, key)
  }
  for (const key of ['chrome', 'iphone', 'cubot', 'pinterestApp']) {
    assert.equal(crawlerUserAgent(UA[key]), false, key)
    assert.equal(automatedBrowser({ userAgent: UA[key], webdriver: false }), false, key)
    assert.equal(automatedFromHeaders({ 'user-agent': UA[key] }), false, key)
  }
  // our own probe stays a probe (counted apart, end to end), never dropped as a crawler
  assert.equal(automatedBrowser({ userAgent: UA.probe }), false)
  assert.equal(automatedFromHeaders({ 'user-agent': UA.probe }), false)
  assert.equal(automatedFromHeaders(null), false)
  assert.equal(automatedFromHeaders({}), false)
})

test('a crawler that runs the page is never a visit, a landing or a counted guest; the same report from a person is', async () => {
  const { funnel, stores } = setup({ accounts: { bot: { createdAt: new Date(T0), isAnonymous: true }, g: { createdAt: new Date(T0), isAnonymous: true } } })
  const input = { source: 'direct', first: true, tagged: true, tagSource: 'slatebox.com', since: '2026-11-27' }
  assert.deepEqual(await funnel.visit({ input, headers: { 'user-agent': UA.googlebot } }), { counted: [] })
  assert.deepEqual(await funnel.visit({ userId: 'bot', input, headers: { 'user-agent': UA.headless } }), { counted: [] })
  assert.equal(stores.events.rows.size + stores.days.rows.size + stores.people.rows.size, 0)
  // and with no people row, nothing the server sees later counts for it either
  assert.equal(await funnel.step({ userId: 'bot', step: 'slate' }), false)
  const out = await funnel.visit({ userId: 'g', input, headers: { 'user-agent': UA.chrome } })
  assert.deepEqual(out.counted, ['landing', 'visit'])
  // our own probe in a headless browser (?probe=1, no probe user agent) is still recorded end to end, kept apart
  const probe = setup({ accounts: { p: { createdAt: new Date(T0), isAnonymous: true } } })
  const marked = await probe.funnel.visit({ userId: 'p', input: { ...input, probe: true }, headers: { 'user-agent': UA.headless } })
  assert.deepEqual(marked.counted, ['landing', 'visit'])
  assert.equal(probe.stores.people.rows.get('p').probe, true)
  assert.equal(probe.stores.days.rows.size, 0)
})

test('first input: once per account, a side step under the account\'s source, only from a cleaned report that says exactly true', async () => {
  assert.deepEqual(HUMAN_STEPS, ['first-input'])
  assert.ok(SIDE_STEPS.includes('first-input'))
  assert.equal(readVisit({ source: 'hn', human: true }).human, true)
  assert.equal('human' in readVisit({ source: 'hn', human: 'yes' }), false)
  assert.equal('human' in readVisit({ source: 'hn' }), false)
  const { funnel, count } = setup({ accounts: { g: { createdAt: new Date(T0), isAnonymous: true } } })
  await funnel.visit({ userId: 'g', input: { source: 'chatgpt.com', first: true, since: '2026-11-27' } })
  let out = await funnel.visit({ userId: 'g', input: { source: 'chatgpt.com', first: false, since: '2026-11-27', human: true } })
  assert.ok(out.counted.includes('first-input'))
  out = await funnel.visit({ userId: 'g', input: { source: 'chatgpt.com', first: false, since: '2026-11-27', human: true } })
  assert.equal(out.counted.includes('first-input'), false)
  assert.equal(count('first-input', 'chatgpt.com'), 1)
  // no account, no row: an anonymous visitor's input is not counted
  out = await funnel.visit({ input: { source: 'hn', first: false, human: true } })
  assert.deepEqual(out.counted, [])
})

test('the page side: the beacon reports a person\'s first trusted input once, crawlers make no copy and run no example, and crawler guests are marked', () => {
  const beacon = read('web/app/imports/ui/components/GrowthBeacon.jsx')
  assert.match(beacon, /const INPUTS = \['pointerdown', 'keydown', 'touchstart', 'wheel'\]/)
  assert.match(beacon, /if \(!event\.isTrusted \|\| pressed \|\| !reported \|\| !Meteor\.userId\(\)\) return/)
  assert.match(beacon, /human: true/)
  // the same opt-outs as every other report
  assert.match(beacon, /if \(!growthOn\(Meteor\.settings\) \|\| silent\(\) \|\| privacySignal\(\) \|\| Meteor\.loggingIn\(\)\) return\n      pressed = true/)
  // slatebox.com's "Open a copy" link (?copy=1): a crawler reads the item and makes nothing
  assert.match(read('web/app/imports/ui/pages/LibraryItem.jsx'), /useEffect\(\(\) => \{\n(\s*\/\/.*\n)+\s*if \(automatedBrowser\(\)\) return\n\s*\/\/ A course is taken, never copied, from the link/)
  // the agent never runs its example by itself for a crawler
  assert.match(read('web/app/imports/ui/components/AgentStarters.jsx'), /automated: automatedBrowser\(\) \}/)
  // a guest made by a crawler is marked on the account (server only)
  assert.match(read('web/app/server/methods/users.js'), /if \(automatedFromHeaders\(this\.connection\?\.httpHeaders\)\) await Meteor\.users\.updateAsync\(\{ _id: userId \}, \{ \$set: \{ automated: true \} \}\)/)
})

// --- the agent door (agent-slates-opened 2026-12-13) ---------------------------------------------
// A people row was made only by a browser's visit report. The MCP OAuth consent page sends none, so the week's heaviest
// agent user (Le Chat: 11 slates, 145 hand edits) and a Cursor user, both accounts made on that page to connect, had no
// row and their signup, slate and activated steps were all dropped (step() returns early without a row).
test('an account made to connect an agent: its row is made with source agent, and its signup and slate are counted', async () => {
  const { funnel, stores, count, states } = setup({ accounts: { u1: { createdAt: new Date(T0 - 60_000), isAnonymous: false } } })
  // before: a server step for the account is dropped, as on PROD
  assert.equal(await funnel.step({ userId: 'u1', step: 'slate' }), false)
  const { counted } = await funnel.agentDoor({ userId: 'u1', client: 'Mistral MCP client' })
  assert.deepEqual(counted, ['signup'])
  const row = stores.people.rows.get('u1')
  assert.equal(row.source, 'agent')
  assert.equal(row.campaign, 'mistral-mcp-client')
  assert.equal(count('signup', 'agent'), 1)
  // its agent made a slate: catching up counts the slate (and activated once it grows), as a person's own save would
  states.u1 = { slate: true, share: false, invite: false, activated: false, paid: {} }
  assert.deepEqual(await funnel.catchUp('u1'), ['slate'])
  states.u1 = { ...states.u1, activated: true }
  assert.deepEqual(await funnel.catchUp('u1'), ['activated'])
  assert.equal(count('slate', 'agent'), 1)
  // a second connection counts nothing twice
  assert.deepEqual((await funnel.agentDoor({ userId: 'u1', client: 'Cursor' })).counted, [])
  assert.equal(stores.people.rows.get('u1').campaign, 'mistral-mcp-client')
})

test('the agent door keeps a source a visit already gave, never counts an old account, a guest or a student, and is off when the funnel is', async () => {
  const accounts = {
    seen: { createdAt: new Date(T0 - 60_000), isAnonymous: false },
    old: { createdAt: new Date(T0 - 400 * DAY), isAnonymous: false },
    student: { createdAt: new Date(T0 - 60_000), isAnonymous: false, classroom: { student: true } },
  }
  const { funnel, stores, count } = setup({ accounts })
  await funnel.visit({ userId: 'seen', input: { source: 'hn', first: true }, headers: {} })
  await funnel.agentDoor({ userId: 'seen', client: 'Claude' })
  assert.equal(stores.people.rows.get('seen').source, 'hn')
  assert.equal(count('signup', 'agent'), 0)
  await funnel.agentDoor({ userId: 'old', client: 'Claude' })
  assert.equal(stores.people.rows.get('old').source, EXISTING)
  assert.equal(count('signup'), 1, 'only the hn account signed up')
  assert.deepEqual((await funnel.agentDoor({ userId: 'student', client: 'Claude' })).counted, [])
  assert.equal(stores.people.rows.has('student'), false)
  assert.deepEqual((await funnel.agentDoor({ userId: 'nobody', client: 'Claude' })).counted, [])
  const off = setup({ on: false, accounts })
  assert.deepEqual((await off.funnel.agentDoor({ userId: 'seen', client: 'Claude' })).counted, [])
  assert.equal(off.stores.people.rows.size, 0)
  // a client name that is not a clean label is no campaign
  const bad = setup({ accounts: { u: { createdAt: new Date(T0 - 1000), isAnonymous: false } } })
  await bad.funnel.agentDoor({ userId: 'u', client: 'https://evil.example/x' })
  assert.equal(bad.stores.people.rows.get('u').campaign, null)
})

test('the Meteor glue: OAuth calls the agent door when a connection is made, and an agent-made slate catches its owner up', () => {
  const oauthMeteor = read('web/app/server/oauth/meteor.js')
  assert.match(oauthMeteor, /onConnect: growthAgentDoor/)
  const growthMeteor = read('web/app/server/growth/meteor.js')
  assert.match(growthMeteor, /growth\.agentDoor\(\{ userId, client \}\)/)
  assert.match(growthMeteor, /if \(ownerId\) growth\.catchUp\(ownerId\)/)
  assert.match(read('web/app/server/slate-save.js'), /growthAgentSlateMade\(\{[^}]*ownerId: actor\?\.userId/)
})

test('new Pro reports exclude keys, comp access, staff and accounts later identified as probes',async()=>{
  const {proSummary}=await import('../web/app/server/growth/pro-summary.mjs')
  const pro={status:'active',subscriptionId:'sub-example'}
  const collection=docs=>({find:()=>({toArray:async()=>docs})})
  const users=collection([{_id:'new',pro},{_id:'key'},{_id:'comp',pro:{...pro,source:'comp'}},
    {_id:'internal',pro,emails:[{address:'staff@slatebox.com'}]},{_id:'probe',pro},{_id:'trial',pro:{...pro,status:'trialing'}}])
  const people=collection([{_id:'new',source:'chatgpt.com'},{_id:'probe',source:'existing',probe:true}])
  assert.deepEqual(await proSummary({users,people,since:'2026-12-01',now:Date.now(),staff:()=>false}),[{source:'chatgpt.com',count:1}])
})

test('campaigns hold every link of the period, most opened first, and separate sources apart', async () => {
  const { default: campaignActivity } = await import('../web/app/server/growth/campaigns.mjs')
  const day = '2026-12-30', now = Date.parse(day + 'T20:00:00Z')
  const tagged = { day, source: 'facebook', campaign: 'fb-flyer-01', step: 'landing', n: 3 }
  const rows = [
    ...Array.from({ length: 12 }, (_, i) => ({ ...tagged, source: 'site', campaign: 'site-' + i, n: 100 + i })),
    { ...tagged, source: 'newsletter', n: 20 }, tagged,
    { ...tagged, step: 'visit', n: 2 }, { ...tagged, step: 'slate', n: 2 },
    { ...tagged, step: 'first-input', n: 2 }, { ...tagged, step: 'activated', n: 1 },
    { ...tagged, step: 'signup', n: 1 }, { ...tagged, step: 'share', n: 1 },
    { ...tagged, step: 'together', kind: 'guest', n: 2 }, { ...tagged, step: 'together', kind: 'member', n: 1 },
    { ...tagged, step: 'together', kind: 'invalid', n: 10 }, { ...tagged, step: 'return', n: 1 },
    { ...tagged, step: 'paid', kind: 'ownkey', n: 1 }, { ...tagged, step: 'paid', n: 1 },
    { ...tagged, campaign: 'fb-layers-01', step: 'activated', n: 1 },
    { ...tagged, campaign: null }, { ...tagged, source: 'bad@name.test' }, { ...tagged, campaign: 'bad@name.test' },
    { ...tagged, step: 'constructor' }, { ...tagged, step: '__proto__' }, { ...tagged, n: -9 },
    { ...tagged, day: '2026-12-29' }, { ...tagged, day: '2026-12-31' }, { ...tagged, probe: true },
  ]
  const actual = campaignActivity(rows, { since: day, now, subscriptions: [
    { source: 'newsletter', campaign: tagged.campaign, count: 1 },
    { source: 'facebook', campaign: 'fb-opening-01', count: 1 },
  ] })
  assert.equal(actual.all.total, 16)
  assert.equal(actual.all.rows.length, 16)
  assert.deepEqual(actual.all.rows.slice(0, 12).map(row => row.landing), Array.from({ length: 12 }, (_, i) => 111 - i))
  assert.ok(actual.all.rows.slice(0, 12).every(row => row.source === 'site'))
  assert.deepEqual(actual.facebook.rows, actual.all.rows.filter(row => row.source === 'facebook'), 'the same counts in both lists')
  assert.equal(actual.facebook.total, 3)
  assert.deepEqual(actual.facebook.rows[0], {
    source: 'facebook', campaign: 'fb-flyer-01', landing: 3, visit: 2, 'first-input': 2, slate: 2,
    activated: 1, signup: 1, share: 1, invite: 0, together: 3, return: 1, paid: 1, pro: 0, cohort: null,
  })
  assert.equal(actual.facebook.rows.find(row => row.campaign === 'fb-opening-01').pro, 1)
  assert.equal(campaignActivity([tagged], { since: day, now }).all.rows[0].pro, null, 'billing read unavailable')
  assert.equal(campaignActivity([], { since: day, now }).facebook.total, 0)
})

test('campaign signup outcomes compare the same accounts, including guest edits, without returning profile data', async () => {
  const { default: campaignActivity } = await import('../web/app/server/growth/campaigns.mjs')
  const since = '2026-12-23', day = '2026-12-30', now = Date.parse(day + 'T20:00:00Z')
  const tag = { source: 'facebook', campaign: 'fb-week-01' }
  const rows = [
    { ...tag, step: 'signup', day, n: 8 }, { ...tag, step: 'activated', day, n: 12 },
    { ...tag, source: 'newsletter', step: 'landing', day, n: 20 },
  ]
  const signups = [
    { ...tag, interests: { role: 'example' }, steps: { signup: since, activated: '2026-12-20', share: day } },
    { ...tag, steps: { signup: day, activated: day, share: '2026-12-31' } },
    { ...tag, steps: { signup: day, activated: 'bogus' } },
    { ...tag, steps: { signup: '2026-12-22', share: day } },
    { ...tag, steps: { signup: '2026-12-31', activated: day } },
    { ...tag, probe: true, steps: { signup: day } }, { ...tag, steps: { activated: day } },
    { ...tag, source: 'newsletter', steps: { signup: day, share: day } },
    { ...tag, campaign: 'unrelated', steps: { signup: day } },
  ]
  const activity = campaignActivity(rows, { since, now, signups })
  assert.equal(activity.all.total, 2)
  assert.equal(activity.facebook.rows[0].signup, 8, 'the historical total stays independent of the retained cohort')
  assert.deepEqual(activity.facebook.rows[0].cohort, { accounts: 3, edited: 2, shared: 1 })
  assert.deepEqual(activity.all.rows[0].cohort, { accounts: 1, edited: 0, shared: 1 })
  assert.doesNotMatch(JSON.stringify(activity), /interests|example|steps|unrelated/)
  assert.deepEqual(campaignActivity(rows, { since, now, signups: [] }).facebook.rows[0].cohort,
    { accounts: 0, edited: 0, shared: 0 })
  assert.equal(campaignActivity(rows, { since, now, signups: null }).facebook.rows[0].cohort, null)
})

test('new Pro by campaign is read with the source snapshot and never includes a key, trial or account detail', async () => {
  const { proBreakdown } = await import('../web/app/server/growth/pro-summary.mjs')
  const pro = { status: 'active', subscriptionId: 'sub-test' }
  const since = '2026-12-01', now = Date.parse('2026-12-30T20:00:00Z')
  let found = 0, peopleReads = 0
  const users = { find(query) {
    found += 1
    assert.deepEqual(query['pro.created'], { $gte: Date.parse(since + 'T00:00:00Z'), $lte: now })
    return { toArray: async () => [
      { _id: 'first', pro }, { _id: 'second', pro }, { _id: 'other', pro },
      { _id: 'key' }, { _id: 'trial', pro: { ...pro, status: 'trialing' } },
      { _id: 'comp', pro: { ...pro, source: 'comp' } }, { _id: 'probe', pro },
      { _id: 'staff', pro }, { _id: 'untracked', pro },
    ] }
  } }
  const people = { find(query, opts) {
    peopleReads += 1
    assert.deepEqual(opts.projection, { source: 1, campaign: 1, probe: 1 })
    assert.deepEqual(query._id.$in, ['first', 'second', 'other', 'probe', 'untracked'])
    return { toArray: async () => ['first', 'second', 'other', 'probe'].map(_id => ({
      _id, source: _id === 'other' ? 'email' : 'facebook', campaign: 'feb-launch', probe: _id === 'probe',
    })) }
  } }
  const result = await proBreakdown({ users, people, since, now, staff: user => user._id === 'staff' })
  assert.deepEqual([found, peopleReads], [1, 1])
  assert.deepEqual(result.bySource, [{ source: 'facebook', count: 2 }, { source: 'email', count: 1 }, { source: 'unattributed', count: 1 }])
  assert.deepEqual(result.byCampaign, [{ source: 'facebook', campaign: 'feb-launch', count: 2 }, { source: 'email', campaign: 'feb-launch', count: 1 }])
})
