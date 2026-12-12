// The TEST probe allowance (web/app/server/metering/probe.mjs, 2026-12-11): with
// settings.metering.testProbeAllowance true on TEST (public.env 'test', Slatebox Cloud), an account whose primary
// email is at probe.invalid asks the agent as a member who confirmed their email (the free agent allowance's member
// count, outside agents included), so the TEST walks can prove agent features end to end. It refuses on PROD and on
// self-host even when the flag is set there, and nobody else's account changes.
// Run: node --test scripts/meter-probe-allowance.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { NOW } from './fixtures/meter-world.mjs'
import { DEFAULT_METERING, route } from '../web/app/server/metering/policy.mjs'
import { AGENT_FEATURES, DEFAULT_AGENT_ALLOWANCE, PROBE_FEATURES, agentAllowanceCheck } from '../web/app/server/metering/agent-allowance.mjs'
import { PROBE_DOMAIN, isProbe, probeAllowanceOn, probeAllowanceState } from '../web/app/server/metering/probe.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const settingsFor = ({ env = 'test', edition = 'cloud', flag = true } = {}) => ({ public: { env, edition }, metering: { testProbeAllowance: flag } })
const TEST_URL = 'https://test.slatebox.com'
const user = (over = {}) => ({ _id: 'u1', emails: [{ address: `walk-${'a1b2c3'}@probe.invalid`, verified: false }], ...over })
const cloud = (over = {}) => ({ ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' }, ownKeys: true, ...over })
// as meteor.js personOf builds a person: a probe counts as confirmed; anyone else as their address says
const personFor = (u, on) => {
  const probe = isProbe(u, on)
  return { id: u._id, anonymous: Boolean(u.isAnonymous), emailVerified: probe || Boolean(u.emails?.[0]?.verified), ...(probe && { probe: true }), included: false, pro: false, proPastDue: false }
}
const decide = (person, feature = 'generation') => route({ kind: 'ai', feature, person, keys: {}, usage: {}, wallets: {}, global: {}, settings: cloud(), now: NOW, estimateMicros: 30_000 })

test('on only on TEST: the flag exactly true, public.env "test", the Cloud edition, not the PROD address', () => {
  assert.deepEqual(probeAllowanceState(settingsFor(), TEST_URL), { on: true })
  assert.equal(probeAllowanceOn(settingsFor(), 'http://localhost:3000'), true)
  // off by default: no flag, false, null
  for (const flag of [null, false]) assert.deepEqual(probeAllowanceState(settingsFor({ flag }), TEST_URL), { on: false })
  assert.deepEqual(probeAllowanceState({ public: { env: 'test', edition: 'cloud' } }, TEST_URL), { on: false })
  // only true turns it on: a string or a number is refused
  for (const flag of ['true', 1, {}]) assert.deepEqual(probeAllowanceState(settingsFor({ flag }), TEST_URL), { on: false, refused: 'not-true' })
})

test('refuses on PROD even when the flag is set there', () => {
  assert.deepEqual(probeAllowanceState(settingsFor({ env: 'prod' }), 'https://app.slatebox.com'), { on: false, refused: 'prod' })
  assert.deepEqual(probeAllowanceState(settingsFor({ env: 'prod' }), TEST_URL), { on: false, refused: 'prod' })
  // a PROD pod with a wrong public.env still refuses by its own address
  assert.deepEqual(probeAllowanceState(settingsFor({ env: 'test' }), 'https://app.slatebox.com/'), { on: false, refused: 'prod' })
  assert.deepEqual(probeAllowanceState(settingsFor({ env: 'test' }), 'https://APP.slatebox.com:443/x'), { on: false, refused: 'prod' })
  // and a PROD probe account is never a probe, so it keeps the unconfirmed tier
  const on = probeAllowanceOn(settingsFor({ env: 'prod' }), 'https://app.slatebox.com')
  const person = personFor(user(), on)
  assert.equal(person.probe, undefined)
  assert.equal(person.emailVerified, false)
  const decision = decide(person, 'connectors')
  assert.equal(decision.ok, false, 'an unconfirmed account on PROD cannot ask an outside agent free')
})

test('refuses on self-host and in dev even when the flag is set', () => {
  assert.deepEqual(probeAllowanceState(settingsFor({ env: 'selfhost' }), 'https://slatebox.example.com'), { on: false, refused: 'selfhost' })
  assert.deepEqual(probeAllowanceState(settingsFor({ edition: 'self-host' }), TEST_URL), { on: false, refused: 'selfhost' })
  assert.deepEqual(probeAllowanceState({ public: { env: 'test' }, metering: { testProbeAllowance: true } }, TEST_URL), { on: false, refused: 'selfhost' }, 'a missing edition is self-host')
  assert.deepEqual(probeAllowanceState(settingsFor({ env: 'dev' }), 'http://localhost:3000'), { on: false, refused: 'not-test' })
  assert.deepEqual(probeAllowanceState({ public: { edition: 'cloud' }, metering: { testProbeAllowance: true } }, TEST_URL), { on: false, refused: 'not-test' })
})

test('who is a probe: the primary email exactly at probe.invalid, while the allowance is on', () => {
  assert.equal(PROBE_DOMAIN, 'probe.invalid')
  assert.equal(isProbe(user(), true), true)
  assert.equal(isProbe(user({ emails: [{ address: 'Walk-1@PROBE.invalid', verified: false }] }), true), true, 'case does not matter')
  assert.equal(isProbe(user(), false), false, 'nobody while it is off')
  assert.equal(isProbe(user(), 'true'), false)
  for (const address of ['walk@sub.probe.invalid', 'walk@probe.invalid.evil.io', 'walk@probe.invalid@x.io', 'walk@evilprobe.invalid', 'walk@probe.invalid.', 'probe.invalid', '@probe.invalid', 'walk@prоbe.invalid']) {
    assert.equal(isProbe(user({ emails: [{ address, verified: false }] }), true), false, address)
  }
  // primary only, and never a guest, a disabled account or a student
  assert.equal(isProbe(user({ emails: [{ address: 'tim@example.com', verified: false }, { address: 'w@probe.invalid', verified: false }] }), true), false)
  assert.equal(isProbe(user({ isAnonymous: true }), true), false)
  assert.equal(isProbe(user({ isDisabled: true }), true), false)
  assert.equal(isProbe(user({ classroom: { student: true } }), true), false)
  assert.equal(isProbe(null, true), false)
})

test('a TEST probe asks the agent as a confirmed member, outside agents included, within the member allowance', () => {
  const person = personFor(user(), probeAllowanceOn(settingsFor(), TEST_URL))
  assert.equal(person.probe, true)
  assert.equal(person.emailVerified, true)
  for (const feature of ['generation', 'welcome', 'connectors']) {
    const decision = decide(person, feature)
    assert.equal(decision.ok, true, feature)
    assert.equal(decision.route, 'allowance', feature)
    assert.equal(decision.allowance.agent, true, feature)
    assert.equal(decision.allowance.tier, 'member', feature)
    assert.equal(decision.allowance.perDay, DEFAULT_AGENT_ALLOWANCE.memberPerDay, `${feature}: a small allowance, the member's`)
  }
  // still bounded: the day's uses, the person's spend, a pause
  const check = (usage, extra = {}) => agentAllowanceCheck({ kind: 'ai', feature: 'connectors', person, usage, settings: cloud(), ...extra })
  assert.equal(check({ agentToday: { uses: DEFAULT_AGENT_ALLOWANCE.memberPerDay } }).usedUp, true)
  assert.equal(check({ agentToday: { spentMicros: DEFAULT_AGENT_ALLOWANCE.personMicrosPerDay } }).reason, 'person')
  assert.equal(check({}, { taken: 'cloud' }).reason, 'cloud')
  // pictures and voice stay outside it, as for everyone
  assert.equal(agentAllowanceCheck({ kind: 'imageGeneration', feature: 'connectors', person, usage: {}, settings: cloud() }), null)
})

test('nobody else changes: outside agents stay off the free allowance for every other account', () => {
  assert.deepEqual(PROBE_FEATURES.filter((f) => !AGENT_FEATURES.includes(f)), ['connectors'])
  assert.equal(AGENT_FEATURES.includes('connectors'), false)
  const other = personFor(user({ emails: [{ address: 'someone@example.com', verified: true }] }), true)
  assert.equal(other.probe, undefined)
  assert.equal(decide(other, 'generation').route, 'allowance')
  assert.equal(decide(other, 'connectors').ok, false, 'a confirmed member without Pro does not get outside agents free')
  // a person object that says probe without the server's check is not how the meter builds one: only personOf sets it
  const unconfirmed = personFor(user(), false)
  assert.equal(unconfirmed.emailVerified, false)
  assert.equal(decide(unconfirmed, 'generation').allowance.tier, 'unconfirmed')
})

test('the meter reads it on the server, from the deploy settings and ROOT_URL, per user document', () => {
  const meteor = read('web/app/server/metering/meteor.js')
  assert.match(meteor, /const PROBES = probeAllowanceState\(Meteor\.settings, process\.env\.ROOT_URL\)/)
  assert.match(meteor, /const probe = isProbe\(user, PROBES\.on\)/)
  assert.match(meteor, /emailVerified: probe \|\| Boolean\(user\.emails\?\.\[0\]\?\.verified\)/)
  // never from a browser: nothing under public, and no stored (admin) value turns it on
  const probe = read('web/app/server/metering/probe.mjs')
  assert.doesNotMatch(probe, /SystemSettings|Meteor\.call|public\.testProbe/)
  const example = JSON.parse(read('web/app/settings.example.json'))
  assert.equal(example.metering.testProbeAllowance, false, 'off in the example settings')
  assert.equal(example.public.testProbeAllowance, undefined)
})
