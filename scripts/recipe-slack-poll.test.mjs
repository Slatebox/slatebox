// The Slack recipes on the Slack app as it is registered today: user scopes only (search:read,
// channels:history, ...) and no message events. New messages then come by search
// (enterprise/recipes/_slack-ledger/channels.mjs): the decision log and the timeline look every 30
// minutes on weekdays, a look reads only what is new (reading back 15 minutes, so a message search
// had not indexed yet is not lost, and nothing is folded twice), recipes on the same channel share
// one look, a channel whose events do arrive is not searched, and the weekly digest on its own
// fills its ledger by search without ever spending the once-a-minute history gate.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-slack-poll.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import S1 from '../enterprise/recipes/slack-decision-log/index.mjs'
import S3 from '../enterprise/recipes/slack-timeline/index.mjs'
import S4 from '../enterprise/recipes/slack-digest/index.mjs'
import { CHANNEL_LIMITS } from '../enterprise/recipes/_slack-ledger/channels.mjs'
import { POLL_TRIGGER } from '../enterprise/recipes/_slack-ledger/config.mjs'
import { CHANNEL, foldModel, MESSAGES, searchMatches, tsAt } from '../enterprise/recipes/_slack-ledger/fixtures/checkout.mjs'
import { defaultTriggers } from '../enterprise/common/recipes/manifest.mjs'
import { nextAfter } from '../enterprise/common/recipes/cron.mjs'
import { fakeAi } from './fakes/recipe-lite-context.mjs'
import { slackWorld } from './fakes/slack-recipe-world.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'

const MIN = 60000
const NOW = Date.parse('2026-11-27T18:00:00Z') // the fake world's clock (a Friday)
const minutesNow = (NOW / 1000 - Date.UTC(2026, 10, 20, 15) / 1000) / 60 // the fixture's tsAt() for NOW

// Slack's search as the poll reads it: only what it has indexed, and after: (a day, exclusive).
function pollWorld() {
  const indexed = [...MESSAGES]
  const search = (query, page) => {
    if (page !== 1 || !query.includes(`in:#${CHANNEL.name}`)) return { matches: [], pages: 1 }
    const after = query.match(/after:(\d{4}-\d{2}-\d{2})/)?.[1]
    const floor = after ? Date.parse(after + 'T00:00:00Z') / 1000 + 86400 : 0
    return { matches: searchMatches(indexed.filter((m) => Number(m.ts) >= floor)), pages: 1 }
  }
  const w = slackWorld({ search })
  return { w, indexed }
}

const rowsOf = (w) => [...w.stores.ledger._rows.values()]
const mentions = (w) => Object.fromEntries(rowsOf(w).filter((r) => r.kind === 'concept').map((r) => [r.key, r.data.mentions]))
const poll = { kind: 'schedule' }

test('the decision log and the timeline look every 30 minutes on weekdays (07:00 to 19:30, the owner\'s time), and still take message events', () => {
  for (const recipe of [S1, S3]) {
    const triggers = defaultTriggers(recipe.manifest, 'America/Chicago')
    assert.deepEqual(triggers.find((t) => t.cron === POLL_TRIGGER.cron), { kind: 'schedule', cron: '0,30 7-19 * * 1-5', tz: 'America/Chicago' }, recipe.manifest.id)
    assert.ok(triggers.some((t) => t.kind === 'vendor' && t.event === 'slack.message'), recipe.manifest.id)
  }
  const saturday = Date.parse('2026-11-28T15:00:00Z')
  assert.equal(new Date(nextAfter(POLL_TRIGGER.cron, 'America/Chicago', saturday)).toISOString(), '2026-11-30T13:00:00.000Z', 'Monday 07:00 in Chicago')
  assert.equal(new Date(nextAfter(POLL_TRIGGER.cron, 'UTC', Date.parse('2026-11-30T19:31:00Z'))).toISOString(), '2026-12-01T07:00:00.000Z')
})

test('no message events: setup reads 14 days by search; a look 30 minutes later reads only the new reply, and folds nothing twice', async () => {
  const { w, indexed } = pollWorld()
  const s1 = w.addInstance('s1', 'slack-decision-log', { channels: [CHANNEL.id] })
  const ai = fakeAi(foldModel)
  const first = await w.run(S1, s1, { ai, trigger: poll })
  const cards = first.result.desired.slates[0].boards[0].cards
  assert.deepEqual(cards.map((c) => c.lane).sort(), ['decided', 'decided', 'decided', 'reversed'], 'the same log the Events API gives')
  assert.equal(w.fake.counts['search.messages'], 1)
  const before = mentions(w)

  // Raj reopens the Datadog thread; search has it.
  const datadog = cards.find((c) => /Datadog/.test(c.label))
  const thread = datadog.key.split(':').slice(2).join(':')
  indexed.push({ ts: tsAt(minutesNow + 10), threadTs: thread, user: 'U0RAJ', text: "Let's revisit this, the bill doubled" })
  w.clock.at += 30 * MIN
  const later = await w.run(S1, s1, { ai, trigger: poll })
  assert.equal(w.fake.counts['search.messages'], 2, 'one more search')
  assert.equal(later.result.desired.slates[0].boards[0].cards.find((c) => c.key === datadog.key).lane, 'revisited')
  assert.deepEqual(later.events.map((e) => e.event), ['decision.revisited'])
  assert.deepEqual(mentions(w), before, 'the 14 days already read were not counted again')
  assert.equal(w.fake.counts['conversations.history'] || 0, 0, 'never conversations.history')

  // Nothing new: the next look searches once and changes nothing.
  w.clock.at += 30 * MIN
  const quiet = await w.run(S1, s1, { ai, trigger: poll })
  assert.equal(w.fake.counts['search.messages'], 3)
  assert.deepEqual(quiet.result.desired.slates, later.result.desired.slates)
  assert.deepEqual(quiet.events, [])
  assert.equal(ai.calls.length, 2, 'no model call for a quiet look')
})

test('a message search had not indexed yet is still read on the next look, and a message is never folded twice', async () => {
  const { w, indexed } = pollWorld()
  const s1 = w.addInstance('s1', 'slack-decision-log', { channels: [CHANNEL.id] })
  await w.run(S1, s1, { trigger: poll })
  const late = { ts: tsAt(minutesNow - 4), user: 'U0LEE', text: 'Does anyone know who owns the refunds runbook?' }
  const early = { ts: tsAt(minutesNow - 2), user: 'U0SAM', text: 'Who can review the PSP failover plan?' }
  indexed.push(early) // the earlier-sent message is not searchable yet
  w.clock.at += 30 * MIN
  await w.run(S1, s1, { trigger: poll })
  const psp = `con:${CHANNEL.id}:psp`
  const afterOne = mentions(w)[psp]
  assert.ok(rowsOf(w).some((r) => r.key === `q:${CHANNEL.id}:${early.ts}`))
  assert.ok(!rowsOf(w).some((r) => r.key === `q:${CHANNEL.id}:${late.ts}`))
  assert.ok(Number(late.ts) < Number(rowsOf(w).find((r) => r.key === `q:${CHANNEL.id}:${early.ts}`).data.ts), 'older than what the last look folded')

  indexed.push(late)
  w.clock.at += 30 * MIN
  await w.run(S1, s1, { trigger: poll })
  assert.ok(rowsOf(w).some((r) => r.key === `q:${CHANNEL.id}:${late.ts}`), 'read inside the 15-minute overlap')
  assert.equal(mentions(w)[psp], afterOne, 'the message already folded is not counted again')
  const state = w.stores.folds._rows.get(`slackfold:${w.integration.slackTeamId}:${CHANNEL.id}`)
  assert.ok(state.recentTs.includes(early.ts) && state.recentTs.includes(late.ts))
  assert.ok(state.recentTs.length <= CHANNEL_LIMITS.recentTs)
})

test('recipes on the same channel share one look: the timeline 2 minutes after the decision log reads the ledger, not Slack', async () => {
  const { w } = pollWorld()
  const s1 = w.addInstance('s1', 'slack-decision-log', { channels: [CHANNEL.id] })
  const s3 = w.addInstance('s3', 'slack-timeline', { channels: [CHANNEL.id] })
  const ai = fakeAi(foldModel)
  await w.run(S1, s1, { ai, trigger: poll })
  w.clock.at += 2 * MIN
  const timeline = await w.run(S3, s3, { ai, trigger: poll })
  assert.equal(w.fake.counts['search.messages'], 1, 'one search for both')
  assert.equal(ai.calls.length, 1, 'one model call for both')
  assert.equal(timeline.result.summary, '4 tasks on the plan, 1 slipped, from 1 channel', 'the same plan the Events API gives')
  w.clock.at += CHANNEL_LIMITS.pollMs
  await w.run(S3, s3, { ai, trigger: poll })
  assert.equal(w.fake.counts['search.messages'], 2, 'ten minutes on, the timeline looks itself')
})

test('a channel whose message events arrive is not searched on a look; after 36 quiet hours it is', async () => {
  const { w } = pollWorld()
  const s1 = w.addInstance('s1', 'slack-decision-log', { channels: [CHANNEL.id] })
  await w.deliver(MESSAGES.slice(0, 5))
  await w.run(S1, s1, { trigger: poll })
  assert.equal(w.fake.counts['search.messages'], 1, 'the 14-day backfill on setup')
  for (let n = 0; n < 4; n++) {
    w.clock.at += 30 * MIN
    await w.run(S1, s1, { trigger: poll })
  }
  assert.equal(w.fake.counts['search.messages'], 1, 'events are on: the looks read the inbox only')
  w.clock.at += CHANNEL_LIMITS.staleMs
  await w.run(S1, s1, { trigger: poll })
  assert.equal(w.fake.counts['search.messages'], 2, 'quiet for 36 hours: searched in case events stopped')
})

test('the digest on its own: its channels read by search, never conversations.history or .replies, never the once-a-minute gate', async () => {
  const { w } = pollWorld()
  w.clock.at = Date.parse('2026-11-23T07:30:00Z')
  const s4 = w.addInstance('s4', 'slack-digest', { channels: [CHANNEL.id] })
  const run = await w.run(S4, s4, { ai: fakeAi(foldModel), trigger: poll })
  const texts = run.result.desired.slates[0].graph.nodes.map((n) => n.text)
  assert.equal(texts.filter((t) => t.startsWith('Decided:')).length, 3)
  assert.equal(texts.filter((t) => t.startsWith('Reversed:')).length, 1)
  assert.equal(w.fake.counts['search.messages'], 1)
  for (const method of ['conversations.history', 'conversations.replies']) assert.equal(w.fake.counts[method] || 0, 0, method)
  assert.equal(w.gates.rows.size, 0, 'the gate the Slack agent shares is untouched')
})

// Slack's search as it pages: count per page, sort_dir asc or desc, after: a whole day (exclusive).
function pagedWorld() {
  const indexed = [...MESSAGES]
  const search = (query, page, params = {}) => {
    if (!query.includes(`in:#${CHANNEL.name}`)) return { matches: [], pages: 1 }
    const after = query.match(/after:(\d{4}-\d{2}-\d{2})/)?.[1]
    const floor = after ? Date.parse(after + 'T00:00:00Z') / 1000 + 86400 : 0
    const all = indexed.filter((m) => Number(m.ts) >= floor).sort((a, b) => Number(a.ts) - Number(b.ts))
    if (params.sort_dir === 'desc') all.reverse()
    const count = Number(params.count) || 20
    return { matches: searchMatches(all.slice((page - 1) * count, page * count)), pages: Math.max(1, Math.ceil(all.length / count)) }
  }
  return { w: slackWorld({ search }), indexed }
}
// Short acknowledgments (noise to the fold: no model call), n of them from a second on, 2 s apart.
const chatter = (n, fromSec) => Array.from({ length: n }, (_, i) => ({ ts: `${fromSec + i * 2}.${String(i).padStart(6, '0')}`, user: 'U0RAJ', text: 'nice' }))

test('a busy channel: a look reads newest first and stops at the last message read, so the new ones are read however busy the day was, and a quiet look reads back only to the overlap', async () => {
  const { w, indexed } = pagedWorld()
  const s1 = w.addInstance('s1', 'slack-decision-log', { channels: [CHANNEL.id] })
  await w.run(S1, s1, { trigger: poll })
  const setup = w.fake.counts['search.messages']
  indexed.push(...chatter(450, NOW / 1000 + 60))
  w.clock.at += 30 * MIN
  await w.run(S1, s1, { trigger: poll })
  const state = () => w.stores.folds._rows.get(`slackfold:${w.integration.slackTeamId}:${CHANNEL.id}`)
  assert.equal(state().foldedTs, indexed.at(-1).ts, 'the 450 read')

  // 300 more and one real question: today now holds more than the 5 pages a search reads.
  indexed.push(...chatter(300, NOW / 1000 + 30 * 60 + 60))
  const question = { ts: `${NOW / 1000 + 50 * 60}.000900`, user: 'U0SAM', text: 'Who can review the PSP failover plan?' }
  indexed.push(question)
  w.clock.at += 30 * MIN
  const before = w.fake.counts['search.messages']
  await w.run(S1, s1, { trigger: poll })
  assert.ok(rowsOf(w).some((r) => r.key === `q:${CHANNEL.id}:${question.ts}`), 'the new question is read')
  assert.equal(state().foldedTs, question.ts)
  assert.ok(w.fake.counts['search.messages'] - before <= 5, 'within the 5 pages a search reads, newest first')

  w.clock.at += 30 * MIN
  const quiet = w.fake.counts['search.messages']
  await w.run(S1, s1, { trigger: poll })
  const overlap = indexed.filter((m) => Number(m.ts) >= Number(question.ts) - CHANNEL_LIMITS.overlapMs / 1000).length
  assert.equal(w.fake.counts['search.messages'] - quiet, Math.ceil(overlap / 100), 'nothing new: only the pages back to the 15-minute overlap')
  assert.ok(Math.ceil(overlap / 100) < 5, 'not the whole day')
  assert.equal(setup, 1, 'setup: one page')
})

test('the digest set the channel up first: the busy threads its search found are still read in full by the decision log', async () => {
  const { w } = pollWorld()
  const thread = MESSAGES.find((m) => MESSAGES.filter((r) => r.threadTs === m.ts).length >= 3)
  assert.ok(thread, 'the fixture has a busy thread')
  w.api.replies[thread.ts] = MESSAGES.filter((m) => m.ts === thread.ts || m.threadTs === thread.ts)
  w.clock.at = Date.parse('2026-11-23T07:30:00Z')
  const s4 = w.addInstance('s4', 'slack-digest', { channels: [CHANNEL.id] })
  await w.run(S4, s4, { ai: fakeAi(foldModel), trigger: poll })
  assert.equal(w.fake.counts['conversations.replies'] || 0, 0, 'the digest never spends the gated read')
  const state = w.stores.folds._rows.get(`slackfold:${w.integration.slackTeamId}:${CHANNEL.id}`)
  assert.ok(state.pendingThreads.includes(thread.ts), 'queued for a fold that may read it')

  const s1 = w.addInstance('s1', 'slack-decision-log', { channels: [CHANNEL.id] })
  w.clock.at += 2 * MIN
  await w.run(S1, s1, { ai: fakeAi(foldModel), trigger: poll })
  assert.ok((w.fake.counts['conversations.replies'] || 0) >= 1, 'the decision log reads it')
})

test('the time zone picked in the recipe\'s settings sets its schedules, whatever zone the browser sent, and moving it moves them', async () => {
  const sw = slackWorld({ owner: 'ana' })
  const w = createRecipeWorld({ recipes: [S1], realVendors: { slack: sw.vendor }, now: NOW })
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Checkout' })
  const ana = w.person('ana')
  const zones = async (instanceId) => (await w.store.instances.findOne({ _id: instanceId })).triggers.filter((t) => t.kind === 'schedule').map((t) => t.tz)
  const fromApi = (await w.service.create(ana, drive, { recipeId: 'slack-decision-log', config: { channels: [CHANNEL.id], tz: 'America/Chicago' } })).recipe
  assert.deepEqual(await zones(fromApi.instanceId), ['America/Chicago', 'America/Chicago'], 'no triggers given: the settings\' zone, not UTC')
  const browser = defaultTriggers(S1.manifest, 'Europe/Berlin')
  const fromUi = (await w.service.create(ana, drive, { recipeId: 'slack-decision-log', config: { channels: [CHANNEL.id], tz: 'America/Chicago' }, triggers: browser })).recipe
  assert.deepEqual(await zones(fromUi.instanceId), ['America/Chicago', 'America/Chicago'])
  await w.service.update(ana, fromUi.instanceId, { config: { channels: [CHANNEL.id], tz: 'Asia/Tokyo' } })
  assert.deepEqual(await zones(fromUi.instanceId), ['Asia/Tokyo', 'Asia/Tokyo'], 'a new zone in the settings moves the schedules')
  const plain = (await w.service.create(ana, drive, { recipeId: 'slack-decision-log', config: { channels: [CHANNEL.id] }, triggers: browser })).recipe
  assert.deepEqual(await zones(plain.instanceId), ['Europe/Berlin', 'Europe/Berlin'], 'no zone in the settings: the triggers\' own')
})
