// What a server counts for itself (own-counts.mjs): videos, copies opened of shared presentations, Keep, Discard and refusals in Ask
// Slatebox, and pages that broke; and every new account and guest by device. The words a count may hold, who is counted, once, with
// the source, what stays on a self-hosted server, and that no text, name or id gets into a row.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import * as counts from '../web/app/imports/api/common/own-counts.mjs'
import { NEW_PEOPLE_STEPS, newPeopleKind } from '../web/app/imports/api/common/new-people.mjs'
import { createOwnCounting } from '../web/app/server/growth/own-counting.mjs'
import { ownReadout } from '../web/app/server/growth/own-readout.mjs'
import { PRIVACY_SENTENCES, SAID_BY_DAY, SAID_OF_ACCOUNT, SAID_OF_NEW_PEOPLE } from './own-counts-privacy.mjs'
import { createGrowthFunnel, firstTouchOf } from '../web/app/server/growth/funnel-core.mjs'

const now = Date.parse('2026-12-30T12:00:00Z')
const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const { ownKind, lengthClass, sizeClass, videoReason, refusedReason, ownCounted } = counts

test('lengths and sizes are rough classes, and a reason is one word of ours, never what an error said', () => {
  assert.deepEqual([0, 14.9, 15, 59, 60, 119, 120, 300].map(lengthClass), ['lt15s', 'lt15s', 'lt30s', 'lt60s', 'lt2m', 'lt2m', '2mplus', '2mplus'])
  assert.deepEqual([1, 9.9e6, 10e6, 48e6, 99e6, 2e8].map(sizeClass), ['lt10mb', 'lt10mb', 'lt25mb', 'lt50mb', 'lt100mb', '100mbplus'])
  for (const odd of [NaN, -1, undefined, '12', Infinity * 0]) assert.equal(lengthClass(odd), null)
  const named = (name, message) => Object.assign(new Error(message), { name })
  assert.deepEqual([new Error('pictures'), new Error('aac'), new Error('no_solid'), new Error('too_large'), named('Stopped', 'stopped'), named('RangeError', 'Array buffer allocation failed'), named('EncodingError', 'x'), new Error('Ana\'s launch plan'), null].map(videoReason),
    ['pictures', 'sound', 'solid', 'size', 'stopped', 'memory', 'encoder', 'other', 'other'])
  const code = (error, more) => ({ error, reason: 'Words for Ana', ...more })
  assert.deepEqual([code('balance'), code('ai-today'), code('guest'), code('guest', { details: { pay: true } }), code('busy'), code('reply-unavailable'), code('stale'), code('opens-new'), code('something-new'), new TypeError('x'), null].map(refusedReason),
    ['limit', 'limit', 'signin', 'signin', 'busy', 'noanswer', 'changed', 'full', 'other', 'page', 'other'])
})

test('a kind is made of known words only', () => {
  assert.equal(ownKind('video-started', 'wide-lt30s'), 'wide-lt30s')
  assert.equal(ownKind('video-finished', 'tall-lt60s-lt50mb'), 'tall-lt60s-lt50mb')
  assert.equal(ownKind('agent-kept', 'anything a caller sends'), 'preview')
  for (const [step, kind] of [['video-started', 'wide-lt30s-lt10mb'], ['video-finished', 'wide-lt30s'], ['video-finished', 'wide-lt30s-lt10mb-ana'], ['video-failed', 'Ana'], ['video-failed', 'constructor'], ['agent-refused', '__proto__'],
    ['agent-refused', 'balance'], ['page-broke', 'more'], ['deck-copy', 'x'], ['deck-copy', null], ['signup', 'library']]) assert.equal(ownKind(step, kind), null, `${step} ${kind}`)
  assert.deepEqual(['phone', 'desktop', undefined, 'toString'].map(newPeopleKind), ['phone', 'desktop', 'unknown', 'unknown'])
})

test('one switch: Cloud follows the funnel, a self-hosted server counts unless it is turned off, anything else is off', () => {
  assert.equal(ownCounted({ public: { env: 'prod', payments: { cloud: true } } }), true)
  assert.equal(ownCounted({ public: { env: 'prod', payments: { cloud: true } }, growth: { enabled: false } }), false)
  assert.equal(ownCounted({ public: { env: 'selfhost' } }), true)
  assert.equal(ownCounted({ public: { env: 'selfhost' }, growth: { enabled: false } }), false)
  assert.equal(ownCounted({ public: { env: 'selfhost', growth: { on: false, own: false } } }), false, 'a browser reads the server\'s answer')
  assert.equal(ownCounted({ public: { env: 'prod' } }), false)
  assert.equal(ownCounted(undefined), false)
})

/** The real counter over arrays for collections. */
function world({ on = true, people = {}, copies = {}, events = true } = {}) {
  const rows = new Map(), raw = [], ever = []
  const funnel = createGrowthFunnel({
    events: { insertOne: async (row) => { if (events) raw.push(row) } },
    days: { updateOne: async ({ _id }, { $setOnInsert: set }) => { const row = rows.get(_id) || { ...set, n: 0 }; row.n += 1; rows.set(_id, row) } },
    people: {}, io: {}, on: () => on, now: () => now,
  })
  const own = createOwnCounting({ on: () => on, person: async (id) => people[id] ?? null, copyOf: async (shareId, userId) => (copies[shareId]?.of === userId ? copies[shareId] : null), count: funnel.anonymousStep, ever: async (row) => { ever.push(row) }, now: () => now })
  return { own, rows: () => [...rows.values()], raw, ever }
}
const said = (rows) => rows.map(({ step, kind, source, n }) => [step, kind, source, n])

test('a video and a Keep are counted for a known account only; every one counts, and the account\'s row hears "ever" of the chat alone', async () => {
  const w = world({ people: { ana: { source: 'hn' }, probe: { probe: true } } })
  const page = (userId, input, headers) => w.own.page({ userId, input, headers })
  assert.equal(await page('ana', { step: 'started', kind: 'wide-lt30s' }), true)
  assert.equal(await page('ana', { step: 'finished', kind: 'wide-lt30s-lt25mb' }), true)
  assert.equal(await page('ana', { step: 'finished', kind: 'wide-lt30s-lt25mb' }), true)
  assert.equal(await page('ana', { step: 'kept' }), true)
  assert.equal(await page('ana', { step: 'refused', kind: 'busy' }), true)
  for (const [who, input] of [[null, { step: 'kept' }], ['student', { step: 'kept' }], ['ana', { step: 'refused', kind: 'Ana said no' }], ['ana', { step: 'constructor' }], ['ana', null], ['ana', 'kept']]) assert.equal(await page(who, input), false)
  assert.equal(await page('ana', { step: 'kept' }, { dnt: '1' }), false, 'Do Not Track')
  assert.equal(await page('ana', { step: 'kept' }, { 'user-agent': 'Googlebot/2.1' }), false)
  assert.deepEqual(said(w.rows()), [['video-started', 'wide-lt30s', 'direct', 1], ['video-finished', 'wide-lt30s-lt25mb', 'direct', 2], ['agent-kept', 'preview', 'direct', 1], ['agent-refused', 'busy', 'direct', 1]])
  assert.deepEqual(w.ever, [{ userId: 'ana', step: 'agent-kept', kind: 'preview' }, { userId: 'ana', step: 'agent-refused', kind: 'busy' }])
  await page('probe', { step: 'kept' })
  assert.equal(w.rows().find((row) => row.step === 'agent-kept').n, 1, 'our own probe is in no count')
  assert.equal(w.ever.length, 2)
  assert.doesNotMatch(JSON.stringify([w.rows(), w.raw]), /ana/i, 'no account in any row')
})

test('a copy is counted once, fresh, the person\'s own and with its presentation, under the source that first brought them', async () => {
  const w = world({ people: { ana: { source: 'reddit', campaign: 'launch' }, bo: { source: null } }, copies: { a: { id: '1', of: 'ana', created: new Date(now - 5000) }, old: { id: '2', of: 'ana', created: new Date(now - 11 * 60_000) }, b: { id: '3', of: 'bo', created: now }, odd: { id: '4', of: 'bo' } } })
  const copied = (userId, shareId, more) => w.own.page({ userId, input: { step: 'copied', shareId, kind: 'library', source: 'made-up', ...more } })
  assert.equal(await copied('ana', 'a'), true)
  assert.equal(await copied('ana', 'a'), false, 'once')
  assert.equal(await copied('ana', 'old'), false, 'a slate made long ago')
  assert.equal(await copied('ana', 'b'), false, 'somebody else\'s')
  assert.equal(await copied('bo', 'odd'), false, 'no date')
  assert.equal(await copied('ana', { $ne: null }), false)
  // a guest made a moment ago: their own record is not there yet, so the browser says it, cleaned as ever
  assert.equal(await copied('bo', 'b', { source: 'x'.repeat(300), kind: 'link' }), true)
  assert.deepEqual(said(w.rows()), [['deck-copy', 'library', 'reddit', 1], ['deck-copy', 'link', 'x'.repeat(40), 1]])
  assert.equal(w.ever.length, 0)
})

test('a broken page counts without an account too; a server that does not count writes nothing', async () => {
  const w = world({ people: { ana: {} } })
  assert.equal(await w.own.broke({ how: 'page' }), true)
  assert.equal(await w.own.broke({ userId: 'ana', how: 'page' }), true)
  assert.equal(await w.own.broke({ userId: 'student', how: 'page' }), false)
  assert.equal(await w.own.broke({ how: 'Ana' }), false)
  assert.deepEqual(said(w.rows()), [['page-broke', 'page', 'direct', 2]])
  assert.deepEqual(w.ever, [{ userId: 'ana', step: 'page-broke', kind: 'page' }])
  const off = world({ on: false, people: { ana: {} } })
  assert.equal(await off.own.page({ userId: 'ana', input: { step: 'kept' } }), false)
  assert.equal(await off.own.broke({ how: 'page' }), false)
  assert.equal(off.rows().length, 0)
})

test('the overview: 7 and 30 days, stopped apart from failed, the most first; people only where the funnel runs', () => {
  const row = (day, step, kind, n, source = 'direct') => ({ day, step, kind, n, source })
  const out = ownReadout([
    row('2026-12-30', 'video-started', 'wide-lt30s', 5), row('2026-12-30', 'video-finished', 'wide-lt30s-lt25mb', 2), row('2026-12-10', 'video-finished', 'tall-lt60s-lt50mb', 1),
    row('2026-12-30', 'video-failed', 'stopped', 1), row('2026-12-30', 'video-failed', 'memory', 1), row('2026-11-01', 'video-failed', 'memory', 9), row('2027-01-05', 'video-failed', 'memory', 9),
    row('2026-12-30', 'deck-copy', 'library', 1, 'hn'), row('2026-12-29', 'deck-copy', 'link', 3, 'reddit'), row('2026-12-30', 'agent-kept', 'preview', 4), row('2026-12-30', 'agent-refused', 'busy', 2),
    row('2026-12-30', 'page-broke', 'part', 1), row('2026-12-30', 'new-guest', 'phone', 2, 'hn'), row('2026-12-30', 'new-account', null, 1), row('2026-12-30', 'signup', null, 7), { day: '2026-12-30', step: 'agent-kept', n: 'x' }, null,
  ], { now, people: true })
  const { videos, copies, chat, broke, people } = out.month
  assert.deepEqual([videos.started, videos.finished, videos.failed, videos.stopped, out.week.videos.finished], [5, 3, 1, 1, 2])
  assert.deepEqual(videos.reasons, [{ reason: 'memory', n: 1 }])
  assert.equal(videos.lengths.lt60s, 1)
  assert.deepEqual([copies.n, copies.sources], [4, [{ source: 'reddit', n: 3 }, { source: 'hn', n: 1 }]])
  assert.deepEqual([chat.kept, chat.discarded, chat.refused, broke.n], [4, 0, 2, 1])
  assert.deepEqual(people, { accounts: { n: 1, devices: [{ device: 'unknown', n: 1 }], sources: [{ source: 'direct', n: 1 }] }, guests: { n: 2, devices: [{ device: 'phone', n: 2 }], sources: [{ source: 'hn', n: 2 }] } })
  assert.equal('people' in ownReadout([], { now }).month, false)
})

/** The funnel with a store of people that takes the few operators it uses. */
function funnelWorld(accounts) {
  const rows = [], kept = new Map(), touches = {}
  const get = (row, path) => path.split('.').reduce((at, key) => at?.[key], row)
  const set = (row, path, value) => { const keys = path.split('.'), last = keys.pop(); keys.reduce((at, key) => (at[key] ??= {}), row)[last] = value }
  const people = {
    findOne: async ({ _id }) => (kept.has(_id) ? structuredClone(kept.get(_id)) : null),
    async updateOne({ _id, ...where }, { $set = {}, $setOnInsert }, { upsert } = {}) {
      const row = kept.get(_id)
      if (!row) { if (!upsert) return { matchedCount: 0, modifiedCount: 0 }; kept.set(_id, { _id, ...structuredClone($setOnInsert) }); return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 } }
      for (const [path, rule] of Object.entries(where)) if (rule?.$exists === false && get(row, path) !== undefined) return { matchedCount: 0, modifiedCount: 0 }
      for (const [path, value] of Object.entries($set)) set(row, path, value)
      return { matchedCount: 1, modifiedCount: 1 }
    },
  }
  const funnel = createGrowthFunnel({
    events: { insertOne: async () => {} }, days: { updateOne: async (_id, { $setOnInsert }) => { rows.push($setOnInsert) } }, people, on: () => true, now: () => now,
    io: { account: async (id) => accounts[id] ?? null, state: async () => null, keepFirstTouch: async (id, touch) => { touches[id] ??= touch } },
  })
  return { funnel, kept, touches, fresh: () => rows.filter((row) => row.step.startsWith('new-')).map(({ step, kind, source }) => [step, kind, source]) }
}
const visit = (more) => ({ source: 'hn', first: false, since: '2026-12-30', ...more })

test('every new guest and account has a source and a device, also from a browser that was here before the device was kept', async () => {
  const created = new Date(now - 60_000)
  const w = funnelWorld({ guest: { createdAt: created, isAnonymous: true }, old: { createdAt: new Date(now - 40 * 86_400_000), isAnonymous: true }, agent: { createdAt: created }, first: { createdAt: created, isAnonymous: true } })
  await w.funnel.visit({ userId: 'guest', input: visit({ device: 'phone' }) })
  await w.funnel.visit({ userId: 'guest', input: visit({ device: 'desktop' }) })
  assert.deepEqual(w.fresh(), [['new-guest', 'phone', 'hn']], 'once, by the device it was first seen on')
  assert.equal(w.touches.guest.device, 'phone')
  await w.funnel.step({ userId: 'guest', step: 'signup' })
  assert.deepEqual(w.fresh().at(-1), ['new-account', 'phone', 'hn'])
  // the first visit's own device goes before the one it is now
  await w.funnel.visit({ userId: 'first', input: visit({ device: 'desktop', touch: { device: 'tablet' } }) })
  assert.deepEqual(w.fresh().at(-1), ['new-guest', 'tablet', 'hn'])
  const before = w.fresh().length
  await w.funnel.visit({ userId: 'old', input: visit({ device: 'phone' }) })
  assert.equal(w.fresh().length, before, 'an account from before is not new')
  assert.equal(w.kept.get('old').device, undefined, 'and no device is made up for it')
  // made to connect an agent: no browser yet, said as unknown; its row learns the device at its first visit
  await w.funnel.agentDoor({ userId: 'agent', client: 'claude' })
  await w.funnel.visit({ userId: 'agent', input: visit({ device: 'desktop' }) })
  assert.equal(w.kept.get('agent').device, 'desktop')
  assert.equal(firstTouchOf({ source: 'agent', device: 'desktop' }, '2026-12-30').device, 'desktop')
  await w.funnel.visit({ userId: 'guest', input: visit({ device: 'Ana\'s phone' }) })
  assert.equal(w.kept.get('guest').device, 'phone')
})

test('"ever" is a yes on the account\'s own row: no day and no number', async () => {
  const w = funnelWorld({ ana: { createdAt: new Date(now), isAnonymous: true } })
  assert.equal(await w.funnel.ever({ userId: 'ana', step: 'agent-kept', kind: 'preview' }), false, 'nobody the funnel does not know')
  await w.funnel.visit({ userId: 'ana', input: visit({}) })
  for (let k = 0; k < 3; k += 1) await w.funnel.ever({ userId: 'ana', step: 'agent-kept', kind: 'preview' })
  await w.funnel.ever({ userId: 'ana', step: 'agent-refused', kind: 'busy' })
  assert.equal(await w.funnel.ever({ userId: 'ana', step: 'video-finished', kind: 'wide-lt30s-lt10mb' }), false)
  assert.deepEqual(w.kept.get('ana').ever, { 'agent-kept': { preview: true }, 'agent-refused': { busy: true } })
})

test('the pages report where it happens, and a self-hosted server keeps totals and nothing else', () => {
  const native = read('imports/ui/components/NativeCanvasConversation.jsx'), board = read('imports/ui/components/workshop/WorkshopConversation.jsx')
  assert.equal(native.split("countPreview('kept')").length, 2)
  assert.equal(native.split("countPreview('discarded')").length, 2)
  assert.equal(board.split("countPreview('kept')").length, 4, 'a card to a note, the board, a drawing beside it')
  assert.equal(board.split("countPreview('discarded')").length, 3)
  for (const page of [native, board, read('imports/ui/components/start/useStartTalk.js')]) assert.match(page, /countRefused\(/)
  const video = read('imports/ui/components/presentations/video/open.jsx')
  for (const step of ['started', 'finished', 'failed']) assert.ok(video.includes(`countVideo('${step}'`))
  const sent = read('imports/api/client/ownCounts.js')
  assert.match(sent, /privacySignal\(\)/)
  assert.doesNotMatch(sent, /\.(?:message|title|reason|name|details)\b/, 'no words of an error, a slate or a person are sent')
  const server = read('server/growth/meteor.js')
  assert.match(server, /const ownDays = createGrowthFunnel\(\{ events: \{ insertOne: async \(\) => \{\} \}, days/)
  assert.match(read('server/metrics/connection.js'), /if \(report\?\.broke\) growthBroke\(\{ userId: this\.userId, broke: report\.broke, headers:/)
  assert.match(server, /ownCounts\.broke\(\{ userId, how: cleanBreak\(broke\)\?\.how, headers \}\)/)
})

test('nothing is counted that the privacy page does not say: every count has its words in the sentences the site must carry', () => {
  const [byDay, ofAccount] = PRIVACY_SENTENCES
  assert.deepEqual(Object.keys(SAID_BY_DAY).sort(), [...counts.OWN_STEPS].sort(), 'a new count: say it in own-counts-privacy.mjs and on the privacy page')
  assert.deepEqual(Object.keys(SAID_OF_ACCOUNT).sort(), [...counts.EVER_STEPS].sort(), 'a new thing kept with an account: the same')
  assert.deepEqual(Object.keys(SAID_OF_NEW_PEOPLE).sort(), [...NEW_PEOPLE_STEPS].sort(), 'a new count of new people: the same')
  for (const words of Object.values(SAID_OF_NEW_PEOPLE)) assert.ok(PRIVACY_SENTENCES.at(-1).includes(words), words)
  for (const words of Object.values(SAID_BY_DAY)) assert.ok(byDay.includes(words), words)
  for (const words of Object.values(SAID_OF_ACCOUNT)) assert.ok(ofAccount.includes(words), words)
  // and what a count is split by: a video by its shape, length, size and reason, the others by a word
  assert.ok(ownKind('video-finished', 'wide-lt15s-lt10mb') && !ownKind('video-finished', 'wide-lt15s-lt10mb-more'))
  // no count under a name of its own beside the list
  assert.doesNotMatch(read('server/growth/own-counting.mjs'), /step: '(?!started|finished|failed|copied|kept|discarded|refused)/)
})
