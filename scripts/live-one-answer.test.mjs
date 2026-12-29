// Slatebox Live for somebody with a Business seat in two teams: what the page says (live.status, live.usage) and what Start
// does (live.open) are one answer, in every mix of hours used up and left. One function asks (allowance.mjs admitSeat).
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/live-one-answer.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { liveConfig } from '../enterprise/live/config.mjs'
import { usageKeys } from '../enterprise/server/live/allowance.mjs'
import { createLiveOpen } from '../enterprise/server/live/open.mjs'
import { createLiveStatus } from '../enterprise/server/live/status.mjs'
import { createLiveUsageIo } from '../enterprise/server/live/store.mjs'
import { createListenTickets, memoryTicketStore } from '../enterprise/server/live/tickets.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'

const NOW = Date.parse('2026-12-28T12:00:00Z')
const SLATE = { _id: 'sheet', shareId: 'sharesheet', orgId: 'A' }
const ana = { _id: 'ana', orgId: 'B', emails: [{ address: 'ana@x.example', verified: true }] }
const org = (id) => ({ _id: id, business: { status: 'active', until: NOW + 864e5, members: 2 } })
const as = { kind: 'person', userId: 'ana', tokenId: null, tokenName: null, scopes: [] }

// used: the teams whose hours are gone; seats: the teams in the order they are asked (metering/meteor.js seatPools)
async function world({ seats, used, cap }) {
  const io = createLiveUsageIo(createMemoryCollection('liveUsage'))
  const config = liveConfig(cap === undefined ? {} : { live: { allowances: { businessMinutesPerSeatPerMonth: cap } } })
  for (const team of used) await io.add(usageKeys.org(team, NOW), { milli: 1e12 }, NOW)
  const person = async () => ({ user: ana, org: org(seats[0]), members: 2, pools: seats.map((id) => ({ id, members: 2 })) })
  const common = { config: () => config, cloud: true, settings: { public: { edition: 'cloud' } }, io, person, now: () => NOW }
  const status = createLiveStatus({ ...common, findSlate: async () => SLATE })
  const live = createLiveOpen({
    ...common, findSlate: async () => SLATE, canEdit: async () => true, openSessions: async () => 0,
    tickets: createListenTickets({ store: memoryTicketStore(), now: () => NOW }),
    resolveListen: async () => ({ ref: 'service:deepgram', provider: 'deepgram', rules: { level: 'server' }, connection: { protocol: 'deepgram-listen', baseUrl: 'wss://api.deepgram.com/v1/listen', apiKey: 'k', model: 'nova-3' } }),
  })
  const start = await live.open(as, { shareId: 'sharesheet', source: 'device', toldAt: new Date(NOW - 60_000).toISOString() }).then(() => 'starts', (error) => error.code)
  return { said: await status.status(as, { shareId: 'sharesheet' }), usage: await status.usage(as), start }
}

test('the first team\'s hours are used up, the second\'s are whole: the page offers Start, with the second\'s hours', async () => {
  const { said, usage, start } = await world({ seats: ['A', 'B'], used: ['A'] })
  assert.equal(start, 'starts')
  assert.deepEqual([said.available, said.code, said.minutesLeft > 0], [true, undefined, true])
  assert.equal(usage.minutesLeft, said.minutesLeft)
})

test('the page and Start never say two things', async () => {
  let asked = 0
  for (const seats of [['A'], ['A', 'B'], ['B', 'A'], ['A', 'B', 'C']]) for (const used of [[], ['A'], ['B'], ['A', 'B'], ['A', 'B', 'C']]) for (const cap of [undefined, 0]) {
    const { said, usage, start } = await world({ seats, used, cap })
    const what = JSON.stringify({ seats, used, cap, start, said })
    assert.equal(said.available, start === 'starts', what)
    if (!said.available) assert.equal(said.code, start, what)
    assert.equal(said.available, cap !== 0 && seats.some((team) => !used.includes(team)), what)
    assert.equal(usage.minutesLeft, said.minutesLeft, what)
    asked += 1
  }
  assert.equal(asked, 40)
})

test('nobody asks a seat\'s hours another way', () => {
  for (const file of ['open', 'status']) {
    const source = readFileSync(new URL(`../enterprise/server/live/${file}.mjs`, import.meta.url), 'utf8')
    assert.match(source, /await admitSeat\(io, \{/)
    assert.doesNotMatch(source, /admitSession|allowanceFor/)
  }
})
