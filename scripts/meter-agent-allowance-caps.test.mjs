// The free agent allowance as people see it, after the browser proof on test (2026-11-30) found three
// faults in the guests' first minutes, the conversion funnel:
// 1. the low count ("You have 1 free agent request left today") and the used-up words landed below the
//    board cards in Ask Slatebox, out of sight: the notice is pinned above the message box and a refusal
//    is scrolled into view;
// 2. meter.agentAllowance counted only the person's own uses: after an address used its 20 guest
//    requests, a new guest was told "5 left" and then refused (the defaults then; 40 and 10 since 2026-12-01). The count is now the smallest every bound
//    leaves (the person's, the address's, the guests' part of Cloud's day, Cloud's day), and an address
//    bound says it is the network's;
// 3. openai.welcome answered a refusal like a reply (it posted the words in the chat and returned
//    { abort }), so a caller that is not the app could not tell: it now throws the refusal, a
//    Meteor.Error with the meter's code, its words and the pay action, and the app shows it as before.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DEFAULT_METERING } from '../web/app/server/metering/policy.mjs'
import {
  AGENT_FIELD, DEFAULT_AGENT_ALLOWANCE, agentAllowanceSummary, agentLeft, agentLeftWords, agentPausedWords, agentUsedUpWords,
  countAgentUse, holdAgentAllowance,
} from '../web/app/server/metering/agent-allowance.mjs'
import { guardsPass } from '../web/app/server/metering/holds.mjs'
import { NOW } from './fixtures/meter-world.mjs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const cloud = (over = {}) => ({ ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' }, ownKeys: true, ...over })
const guest = { id: 'g', anonymous: true, emailVerified: false, included: false, pro: false }
const unconfirmed = { id: 'u', anonymous: false, emailVerified: false, included: false, pro: false }
const member = { id: 'm', anonymous: false, emailVerified: true, included: false, pro: false }
const NEED = 30_000
const summary = (person, over = {}) => agentAllowanceSummary({ person, settings: cloud(), needMicros: NEED, cloudDay: { micros: 0, guestMicros: 0 }, ...over })
const NETWORK_USED_UP = 'Free agent requests from this network are used up for today. They come back tomorrow.'

test('a new guest on an address whose 40 guest requests are used up is told so, not "10 left"', () => {
  const s = summary(guest, { place: { uses: DEFAULT_AGENT_ALLOWANCE.guestPerAddressPerDay, micros: 0 } })
  assert.equal(s.left, 0)
  assert.equal(s.reason, 'address')
  assert.equal(s.paused, true)
  assert.equal(s.words, NETWORK_USED_UP)
  assert.doesNotMatch(s.words, /\d+ free agent requests? left/)
  // an unconfirmed member shares the guests' count there
  assert.equal(summary(unconfirmed, { place: { uses: 40, micros: 0 } }).reason, 'address')
  // a confirmed member has their own count per address (75)
  assert.equal(summary(member, { place: { uses: 40, micros: 0 } }).left, 15)
  assert.equal(summary(member, { place: { uses: 75, micros: 0 } }).reason, 'address')
})

test('the count is the smallest every bound leaves, and an address bound says it is the network\'s', () => {
  // the address has 1 left, the guest 10: 1, on this network
  const one = summary(guest, { place: { uses: 39, micros: 0 } })
  assert.deepEqual([one.left, one.low, one.network], [1, true, true])
  assert.equal(one.words, 'You have 1 free agent request left today on this network.')
  // the guest's own count is the smaller one: their own words, no network
  const own = summary(guest, { usage: { agentToday: { uses: 8 } }, place: { uses: 10, micros: 0 } })
  assert.deepEqual([own.left, own.network, own.words], [2, undefined, 'You have 2 free agent requests left today.'])
  // the address's spend for guests ($2 a day) counts too, in requests at a draft's cost
  const spent = summary(guest, { place: { uses: 2, micros: DEFAULT_AGENT_ALLOWANCE.guestMicrosPerAddressPerDay - 2 * NEED } })
  assert.deepEqual([spent.left, spent.network], [2, true])
  assert.equal(summary(guest, { place: { uses: 2, micros: DEFAULT_AGENT_ALLOWANCE.guestMicrosPerAddressPerDay } }).reason, 'address')
  // the guests' part of Cloud's day, then Cloud's day
  const pool = summary(guest, { cloudDay: { micros: 0, guestMicros: DEFAULT_AGENT_ALLOWANCE.guestCloudMicrosPerDay - 3 * NEED } })
  assert.equal(pool.left, 3)
  assert.equal(summary(guest, { cloudDay: { micros: 0, guestMicros: DEFAULT_AGENT_ALLOWANCE.guestCloudMicrosPerDay } }).words, agentPausedWords('guest-cloud', 'guest'))
  assert.equal(summary(member, { cloudDay: { micros: 0, guestMicros: DEFAULT_AGENT_ALLOWANCE.guestCloudMicrosPerDay } }).left, 15, 'members are not in the guests\' part')
  assert.equal(summary(member, { cloudDay: { micros: DEFAULT_AGENT_ALLOWANCE.cloudMicrosPerDay - NEED, guestMicros: 0 } }).left, 1)
  const closed = summary(member, { cloudDay: { micros: DEFAULT_AGENT_ALLOWANCE.cloudMicrosPerDay, guestMicros: 0 } })
  assert.deepEqual([closed.left, closed.reason, closed.words], [0, 'cloud', agentPausedWords('cloud')])
  // a guest whose address is not known gets none (meter-core.mjs): said, not counted
  assert.equal(summary(guest, { noAddress: true }).reason, 'no-address')
  assert.equal(summary(member, { noAddress: true }).left, 15)
  // the person's own uses come first, as the refusal says them
  assert.equal(summary(guest, { usage: { agentToday: { uses: 10 } }, place: { uses: 40, micros: 0 } }).words, agentUsedUpWords('guest', 10, cloud()))
  // nothing known about the address or Cloud's day: the person's own count, as before
  // a guest is also told what saving brings a day (savedPerDay: the save nudge after a Keep, growth tick 24)
  assert.deepEqual(agentAllowanceSummary({ person: guest, settings: cloud() }), { tier: 'guest', perDay: 10, savedPerDay: 13, left: 10, low: false, words: 'You have 10 free agent requests left today.' })
  assert.deepEqual(agentLeft({ person: 4, address: 2 }), { left: 2, network: true })
  assert.deepEqual(agentLeft({ person: 2, address: 4 }), { left: 2, network: false })
  assert.deepEqual(agentLeft({ person: 2 }), { left: 2, network: false })
  // copy: agent, not AI; US spelling
  for (const words of [NETWORK_USED_UP, agentLeftWords(1, { network: true }), agentLeftWords(0, { network: true })]) {
    assert.doesNotMatch(words, /\bAI\b|colour|organis|licence/)
    assert.match(words, /agent/)
  }
})

test('the count a request leaves (the chat\'s low notice) is the address\'s when that is smaller', async () => {
  const rows = new Map()
  const io = {
    async get(_, key) { return rows.get(key) ? { ...rows.get(key) } : null },
    async incIf(_, key, inc, guards) { const row = rows.get(key) || {}; if (!guardsPass(row, guards)) return false; for (const [k, v] of Object.entries(inc)) row[k] = (row[k] || 0) + v; rows.set(key, row); return true },
    async add(_, key, fields) { const row = rows.get(key) || {}; for (const [k, v] of Object.entries(fields)) row[k] = (row[k] || 0) + v; rows.set(key, row) },
  }
  const address = 'address:agent-guest:198.51.100.7:d'
  rows.set(address, { [AGENT_FIELD]: 18 })
  const take = (who, counts = true) => holdAgentAllowance(io, {
    tier: 'guest', perDay: 5, perAddress: 20, counts, keys: { day: `user:${who}:d`, global: 'g', globalDay: 'gd', address }, ceilingMicros: 1000, estimateMicros: 100,
    globalCap: 1e12, personMicrosPerDay: 1e9, cloudMicrosPerDay: 1e12, now: NOW,
  })
  const first = await take('a')
  assert.deepEqual([first.ok, first.left, first.network], [true, 1, true])
  // a message routed first takes its use later (countAgentUse): the same count
  const routed = await take('b', false)
  assert.deepEqual(await countAgentUse(io, routed, NOW), { ok: true, left: 0, network: true })
  // the person's own count is the smaller: no network flag
  rows.set('address:agent-guest:192.0.2.9:d', {})
  const solo = await holdAgentAllowance(io, {
    tier: 'guest', perDay: 5, perAddress: 20, keys: { day: 'user:c:d', global: 'g', globalDay: 'gd', address: 'address:agent-guest:192.0.2.9:d' }, ceilingMicros: 1000, estimateMicros: 100,
    globalCap: 1e12, personMicrosPerDay: 1e9, cloudMicrosPerDay: 1e12, now: NOW,
  })
  assert.deepEqual([solo.left, solo.network], [4, undefined])
  // the slate's chat notice says the network's words then (openai.js agentLeftNotice)
  const openai = read('web/app/server/methods/openai.js')
  assert.match(openai, /agentLeftWords\(left, \{ network: action\.agentAllowance\.network === true \}\)/)
  const core = read('web/app/server/metering/meter-core.mjs')
  assert.match(core, /action\.agentAllowance = \{ tier, perDay, left: hold\.left, \.\.\.\(hold\.network && \{ network: true \}\) \}/)
  assert.match(core, /left: counted\.left, \.\.\.\(counted\.network && \{ network: true \}\) \}/)
})

test('meter.agentAllowance and Profile → Credits read the address, Cloud\'s day and the caller\'s address as the meter does', () => {
  const meter = read('web/app/server/metering/meteor.js')
  // Restated (agent parity 2, 2026-11-30): the method reads it through agentAllowanceFor, which GET /api/v1/me's
  // ai.agentAllowance reads too, so an agent sees the count its person sees.
  const method = meter.slice(meter.indexOf("async 'meter.agentAllowance'"), meter.indexOf("async 'meter.agentAllowanceAdmin'"))
  assert.match(method, /return agentAllowanceFor\(await Meteor\.userAsync\(\)\)/)
  const shared = meter.slice(meter.indexOf('export async function agentAllowanceFor('), meter.indexOf('export function proSummaryFor('))
  assert.match(shared, /return agentAllowanceToday\(\{ person: personOf\(user, settings, now\), usage, global, settings, now \}\)/)
  assert.match(meter, /agentAllowance: await agentAllowanceToday\(\{ person: personOf\(user, settings, now, pool\), usage, global, settings, now \}\)/)
  const today = meter.slice(meter.indexOf('async function agentAllowanceToday('), meter.indexOf('// Today\'s free agent allowance on Cloud'))
  // the same address and key the meter takes a request under (meter-core.mjs)
  assert.match(today, /const address = callerAddress\(\)/)
  assert.match(today, /agentAddressKey\(agentTier\(person\), address \? await placeOf\(addressBucket\(address\), now\) : null, day\)/)
  assert.match(today, /MeterTotals\.findOneAsync\(\{ _id: `global:\$\{day\}` \}/)
  assert.match(today, /noAddress: !placeKey, needMicros: ESTIMATES\.generation/)
})

test('openai.welcome throws a refusal (code, words, pay action) after the chat shows it; the app catches it', () => {
  const openai = read('web/app/server/methods/openai.js')
  assert.match(openai, /function metered\(\{ refusalAsError = false, \.\.\.options \}, handler\)/)
  // the chat row is posted first, then the refusal is thrown (the error itself: error = code, reason = words, details.pay)
  const tail = openai.slice(openai.indexOf('const post = await mayPostRefusal'), openai.indexOf('// A request the free agent allowance paid for'))
  assert.ok(tail.indexOf('await Messages.insertAsync') < tail.indexOf('if (refusalAsError) throw error'))
  assert.ok(tail.indexOf('if (refusalAsError) throw error') < tail.indexOf('return answer'))
  assert.match(openai, /method\[CONSTANTS\.methods\.openai\.welcome\] = metered\(\{ feature: 'welcome', refusalAsError: true, untilShown: true \}/)
  // the other conversation methods keep their answer
  assert.match(openai, /method\[CONSTANTS\.methods\.openai\.routeSlateMessage\] = metered\(\{ feature: 'welcome', countsAsDraft: false, allOrNothing: true \}/)
  assert.match(openai, /method\[CONSTANTS\.methods\.openai\.chat\] = metered\(\{ feature: 'generation', untilShown: true \}/)
  // the app: the welcome turn's refusal is said with its way on, and the request stops waiting
  const runner = read('web/app/imports/ui/components/ai/SlateAIRunner.jsx')
  const caught = runner.slice(runner.indexOf('} catch (refused) {'), runner.indexOf('} catch (refused) {') + 900)
  assert.match(caught, /saidNothing\(words, refused\?\.reason \|\|/)
  assert.match(caught, /refusal: refused\?\.details\?\.pay \? \{ code: refused\.error, pay: refused\.details\.pay \}/)
  const saying = runner.slice(runner.indexOf('const saidNothing ='), runner.indexOf('const handleWelcome ='))
  assert.match(saying, /setOutstandingAIRequests\(false\)/)
  assert.match(saying, /state: 'nothing', words, text, retry, \.\.\.\(refusal && \{ refusal \}\)/)
})

test('Ask Slatebox and the board conversations keep the allowance notice in sight', () => {
  const panel = read('web/app/imports/ui/components/ConversationPanel.jsx')
  // pinned in the composer, above the message box, outside the scrolling conversation
  assert.match(panel, /export function ConversationComposer\(\{[^}]*notice = null/)
  // Restated (chat that flows, 2026-12-26): under the box instead of over it, as nothing stands between the talk and the box.
  assert.ok(panel.indexOf('data-composer-notice') > panel.indexOf('<InputBase inputRef={inputRef}') && panel.indexOf('<InputBase inputRef={inputRef}') > -1)
  for (const [file, refused] of [['web/app/imports/ui/components/NativeCanvasConversation.jsx', 'refusal'], ['web/app/imports/ui/components/workshop/WorkshopConversation.jsx', 'payRefusal']]) {
    const ui = read(file)
    assert.match(ui, new RegExp(`notice=\\{[\\s\\S]{0,400}?agentLeft && !${refused} \\? <Typography[^>]*data-agent-left=""`), file)
    assert.equal(ui.match(/data-agent-left=""/g).length, 1, `${file}: only the pinned notice`)
  }
  // a refusal is brought into sight, even under the empty slate's board cards (read from the top)
  const ask = read('web/app/imports/ui/components/NativeCanvasConversation.jsx')
  assert.match(ask, /useEffect\(\(\) => \{ if\(refusal && !busy\) refusalRef\.current\?\.scrollIntoView\?\.\(\{block:'nearest'\}\) \}, \[refusal, busy\]\)/)
  assert.match(ask, /<Box component="li" ref=\{refusalRef\} aria-label="Refused request"/)
})
