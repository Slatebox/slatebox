// growth.prompt (web/app/server/actions/growth-prompt.mjs): the page's own report of a next-step offer shown or chosen,
// in the one action contract as a Meteor method (DDP). A person and a guest (agent-limit only) may report; a visitor and
// an agent's token may not (an agent can't see its person's click: what it gets is the next step itself, on the refusal,
// and the server counts that by door). A team's Business moment needs a team, a paid plan's moment a saved account. It
// declares idempotency, changes no slate and keeps no activity log entry.
// Restated (paid funnel review, 2026-11-30): it was also POST /api/v1/growth/prompts and MCP report_next_step for agents;
// the review found an agent cannot honestly report a click, so the tool is gone and an agent's link click is reported by
// the page that opens it (via agent).
// Run: node --test scripts/growth-prompt-action.test.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { buildClientManifest } from '../web/app/server/actions/client-render.mjs'
import { boundActions } from '../web/app/server/actions/exec-binding.mjs'
import { promotionalWords } from '../web/app/server/actions/agent-surface.mjs'
import { CONVERTED_ONLY, GUEST_REQUIRED, NOT_SAVED_YET, SAVED_ALREADY, TEAM_REQUIRED } from '../web/app/server/actions/growth-prompt.mjs'

const person = { kind: 'person', userId: 'ada', tokenId: null, tokenName: null, scopes: [] }
const guest = { kind: 'guest', userId: 'gus', tokenId: null, tokenName: null, scopes: [] }
const agent = { kind: 'agent', userId: 'ada', tokenId: 't1', tokenName: 'cli', scopes: ['slates:read'] }
const loner = { kind: 'person', userId: 'lou', tokenId: null, tokenName: null, scopes: [] }
const users = { ada: { _id: 'ada', orgId: 'team1' }, gus: { _id: 'gus', isAnonymous: true }, lou: { _id: 'lou' } }

function world({ on = true } = {}) {
  const calls = []
  const deps = {
    loadUser: async (id) => users[id] ?? null,
    growthPrompts: { on: () => on, record: async (call) => { calls.push(call); return true } },
  }
  return { registry: createAppRegistry({ deps }), calls }
}
const refused = async (promise, status, code, message = null) => {
  await assert.rejects(promise, (error) => {
    assert.equal(error.status, status)
    assert.equal(error.code, code)
    if (message) assert.equal(error.message, message)
    return true
  })
}

test('growth.prompt: the page\'s own write (DDP), idempotency declared; no route, tool or exec method for a token', () => {
  const { registry } = world()
  const action = registry.get('growth.prompt')
  assert.equal(action.kind, 'write')
  assert.deepEqual(action.principals, ['person', 'guest'])
  assert.equal(action.idempotency, 'optional')
  assert.equal(action.changesNoSlate, true)
  assert.equal(action.destructive, false)
  assert.equal(action.confirm, false)
  assert.equal(action.scope, null)
  assert.equal(action.mounts.ddp, true)
  assert.equal(action.mounts.http ?? null, null)
  assert.equal(action.tool, null)
  const bound = boundActions(registry)
  assert.equal(bound.find((a) => a.id === 'growth.prompt'), undefined, 'not an exec client method')
  // every bound write still declares idempotency (the rule the server checks at start)
  for (const a of bound.filter((x) => x.kind === 'write')) assert.ok(['optional', 'required'].includes(a.idempotency), a.id)
  assert.ok(!JSON.stringify(buildClientManifest(registry)).includes('growth.prompt'))
  assert.deepEqual(promotionalWords(action.description), [])
  // the generated agent contract (node scripts/generate-action-contract.mjs) lists what a token may call: never this,
  // as with the page's other own actions (ai.keys.*, suggestions.list)
  for (const file of ['../web/app/server/actions/generated/contract.json', '../packages/slatebox-mcp/generated/client.json', '../web/app/server/actions/generated/exec-tool.json', '../web/app/server/actions/generated/openapi.json']) {
    const text = readFileSync(new URL(file, import.meta.url), 'utf8')
    assert.ok(!text.includes('growth.prompt') && !text.includes('report_next_step') && !text.includes('/growth/prompts'), file)
  }
})

test('a person and a guest report, by door; the recorder gets who, the moment, the stage, the offer and the door', async () => {
  const { registry, calls } = world()
  assert.deepEqual((await registry.run(person, 'growth.prompt', { moment: 'agent-limit', stage: 'shown' })).body, { on: true, counted: true, mode: 'save' })
  await registry.run(guest, 'growth.prompt', { moment: 'agent-limit', stage: 'clicked', offer: 'sign-up' })
  // the person opened a link their agent handed on (?offer=agent-limit.pro): the page reports it, via agent
  await registry.run(person, 'growth.prompt', { moment: 'agent-limit', stage: 'clicked', offer: 'pro', via: 'agent' })
  await registry.run(person, 'growth.prompt', { moment: 'business-sso', stage: 'clicked', offer: 'business' })
  await registry.run(person, 'growth.prompt', { moment: 'business-live', stage: 'clicked', offer: 'pro' })
  assert.deepEqual(calls, [
    { userId: 'ada', moment: 'agent-limit', stage: 'shown', offer: null, via: 'app' },
    { userId: 'gus', moment: 'agent-limit', stage: 'clicked', offer: 'sign-up', via: 'app' },
    { userId: 'ada', moment: 'agent-limit', stage: 'clicked', offer: 'pro', via: 'agent' },
    { userId: 'ada', moment: 'business-sso', stage: 'clicked', offer: 'business', via: 'app' },
    { userId: 'ada', moment: 'business-live', stage: 'clicked', offer: 'pro', via: 'app' },
  ])
})

test('permission denied: nobody signed in, a guest on a paid plan\'s moment, a person with no team on a team\'s moment', async () => {
  const { registry, calls } = world()
  await refused(registry.run(null, 'growth.prompt', { moment: 'agent-limit', stage: 'shown' }), 401, 'unauthorized')
  // a token never reports: it can't see what its person chose
  await assert.rejects(registry.run(agent, 'growth.prompt', { moment: 'agent-limit', stage: 'clicked', offer: 'pro' }), (e) => e.status === 403)
  await refused(registry.run({ kind: 'visitor', userId: null, tokenId: null, tokenName: null, scopes: [] }, 'growth.prompt', { moment: 'agent-limit', stage: 'shown' }), 403, 'forbidden')
  for (const moment of ['business-sso', 'business-scim', 'business-log', 'business-live']) {
    await refused(registry.run(guest, 'growth.prompt', { moment, stage: 'shown' }), 403, 'forbidden', GUEST_REQUIRED)
  }
  for (const moment of ['business-sso', 'business-scim', 'business-log']) {
    await refused(registry.run(loner, 'growth.prompt', { moment, stage: 'shown' }), 403, 'forbidden', TEAM_REQUIRED)
  }
  // Live is a person's (Pro) as much as a team's: no team needed
  await registry.run(loner, 'growth.prompt', { moment: 'business-live', stage: 'shown' })
  // the exec gate's precheck refuses the same, before anything is held
  await refused(Promise.resolve().then(() => registry.admits(guest, 'growth.prompt', { moment: 'business-log', stage: 'shown' })), 403, 'forbidden')
  assert.deepEqual(calls.map((c) => c.userId), ['lou'], 'nothing refused was recorded')
})

test('input: an offer the moment does not make, a click with no offer, a shown with one, a stage nobody reports', async () => {
  const { registry, calls } = world()
  await refused(registry.run(person, 'growth.prompt', { moment: 'business-sso', stage: 'clicked', offer: 'pro' }), 400, 'invalid_input')
  await refused(registry.run(person, 'growth.prompt', { moment: 'agent-limit', stage: 'clicked' }), 400, 'invalid_input')
  await refused(registry.run(person, 'growth.prompt', { moment: 'agent-limit', stage: 'shown', offer: 'pro' }), 400, 'invalid_input')
  // an agent's link is only ever opened (clicked), and only ever the free agent requests' next step
  await refused(registry.run(person, 'growth.prompt', { moment: 'agent-limit', stage: 'shown', via: 'agent' }), 400, 'invalid_input')
  await refused(registry.run(person, 'growth.prompt', { moment: 'business-sso', stage: 'clicked', offer: 'business', via: 'agent' }), 400, 'invalid_input')
  await assert.rejects(registry.run(person, 'growth.prompt', { moment: 'agent-limit', stage: 'clicked', offer: 'pro', via: 'mcp' }), (e) => e.status === 400)
  await assert.rejects(registry.run(person, 'growth.prompt', { moment: 'agent-limit', stage: 'converted' }), (e) => e.status === 400)
  await assert.rejects(registry.run(person, 'growth.prompt', { moment: 'upsell', stage: 'shown' }), (e) => e.status === 400)
  await assert.rejects(registry.run(person, 'growth.prompt', { moment: 'agent-limit', stage: 'shown', userId: 'eve' }), (e) => e.status === 400, 'no one reports for someone else')
  assert.equal(calls.length, 0)
})

test('off Slatebox Cloud (a self-hosted server): nothing is counted, and it says so', async () => {
  const { registry, calls } = world({ on: false })
  assert.equal(TEAM_REQUIRED, 'Single sign-on, SCIM and the activity log are for teams. Join or make a team first.')
  assert.deepEqual((await registry.run(person, 'growth.prompt', { moment: 'agent-limit', stage: 'shown' })).body, { on: false, counted: false, mode: 'save' })
  assert.equal(calls.length, 0)
})

test('save-after-keep (growth tick 24): a guest\'s moment only; a member, saved already, is refused and nothing is recorded', async () => {
  const { registry, calls } = world()
  await registry.run(guest, 'growth.prompt', { moment: 'save-after-keep', stage: 'shown' })
  await registry.run(guest, 'growth.prompt', { moment: 'save-after-keep', stage: 'clicked', offer: 'sign-up' })
  await refused(registry.run(guest, 'growth.prompt', { moment: 'save-after-keep', stage: 'clicked', offer: 'pro' }), 400, 'invalid_input')
  for (const who of [person, loner]) await refused(registry.run(who, 'growth.prompt', { moment: 'save-after-keep', stage: 'shown' }), 403, 'forbidden', SAVED_ALREADY)
  assert.deepEqual(calls, [
    { userId: 'gus', moment: 'save-after-keep', stage: 'shown', offer: null, via: 'app' },
    { userId: 'gus', moment: 'save-after-keep', stage: 'clicked', offer: 'sign-up', via: 'app' },
  ])
})

test('save-after-edit and save-nudge (growth tick 41): guests\' moments only; their one offer is sign-up; a member is refused', async () => {
  const { registry, calls } = world()
  for (const moment of ['save-after-edit', 'save-nudge']) {
    await registry.run(guest, 'growth.prompt', { moment, stage: 'shown' })
    await registry.run(guest, 'growth.prompt', { moment, stage: 'clicked', offer: 'sign-up' })
    await refused(registry.run(guest, 'growth.prompt', { moment, stage: 'clicked', offer: 'pro' }), 400, 'invalid_input')
    await refused(registry.run(guest, 'growth.prompt', { moment, stage: 'clicked', offer: 'sign-up', via: 'agent' }), 400, 'invalid_input')
    for (const who of [person, loner]) await refused(registry.run(who, 'growth.prompt', { moment, stage: 'shown' }), 403, 'forbidden', SAVED_ALREADY)
    await refused(registry.run(null, 'growth.prompt', { moment, stage: 'shown' }), 401, 'unauthorized')
  }
  assert.deepEqual(calls, [
    { userId: 'gus', moment: 'save-after-edit', stage: 'shown', offer: null, via: 'app' },
    { userId: 'gus', moment: 'save-after-edit', stage: 'clicked', offer: 'sign-up', via: 'app' },
    { userId: 'gus', moment: 'save-nudge', stage: 'shown', offer: null, via: 'app' },
    { userId: 'gus', moment: 'save-nudge', stage: 'clicked', offer: 'sign-up', via: 'app' },
  ])
})

test('menu-pro (growth tick 21): a guest and a member report the account menu\'s Get Slatebox Pro row; its one offer is pro', async () => {
  const { registry, calls } = world()
  await registry.run(guest, 'growth.prompt', { moment: 'menu-pro', stage: 'shown' })
  await registry.run(loner, 'growth.prompt', { moment: 'menu-pro', stage: 'shown' })
  await registry.run(person, 'growth.prompt', { moment: 'menu-pro', stage: 'clicked', offer: 'pro' })
  for (const offer of ['business', 'sign-up', 'topup']) {
    await refused(registry.run(person, 'growth.prompt', { moment: 'menu-pro', stage: 'clicked', offer }), 400, 'invalid_input')
  }
  await refused(registry.run(guest, 'growth.prompt', { moment: 'menu-pro', stage: 'clicked', offer: 'pro', via: 'agent' }), 400, 'invalid_input')
  await refused(registry.run(null, 'growth.prompt', { moment: 'menu-pro', stage: 'shown' }), 401, 'unauthorized')
  assert.deepEqual(calls, [
    { userId: 'gus', moment: 'menu-pro', stage: 'shown', offer: null, via: 'app' },
    { userId: 'lou', moment: 'menu-pro', stage: 'shown', offer: null, via: 'app' },
    { userId: 'ada', moment: 'menu-pro', stage: 'clicked', offer: 'pro', via: 'app' },
  ])
})

test('live-try-end (growth tick 45): a saved account reports the ended bar\'s offer after its free listening try; a guest may not', async () => {
  const { registry, calls } = world()
  await registry.run(loner, 'growth.prompt', { moment: 'live-try-end', stage: 'shown' })
  await registry.run(loner, 'growth.prompt', { moment: 'live-try-end', stage: 'clicked', offer: 'pro' })
  await registry.run(person, 'growth.prompt', { moment: 'live-try-end', stage: 'clicked', offer: 'business' })
  for (const offer of ['sign-up', 'verify', 'topup', 'own-key']) {
    await refused(registry.run(person, 'growth.prompt', { moment: 'live-try-end', stage: 'clicked', offer }), 400, 'invalid_input')
  }
  await refused(registry.run(guest, 'growth.prompt', { moment: 'live-try-end', stage: 'shown' }), 403, 'forbidden', GUEST_REQUIRED)
  await refused(registry.run(person, 'growth.prompt', { moment: 'live-try-end', stage: 'clicked', offer: 'pro', via: 'agent' }), 400, 'invalid_input')
  await refused(registry.run(null, 'growth.prompt', { moment: 'live-try-end', stage: 'shown' }), 401, 'unauthorized')
  assert.deepEqual(calls, [
    { userId: 'lou', moment: 'live-try-end', stage: 'shown', offer: null, via: 'app' },
    { userId: 'lou', moment: 'live-try-end', stage: 'clicked', offer: 'pro', via: 'app' },
    { userId: 'ada', moment: 'live-try-end', stage: 'clicked', offer: 'business', via: 'app' },
  ])
})

// growth t69 (2026-12-09): the save nudge's card saves in one step (Continue with Google, Save with a passkey). A guest
// reports it shown and the offer clicked; the saved account (Google's may be another than the guest's) reports it ended.
test('one-click save: a guest clicks google or passkey; the saved account reports converted; nothing else may', async () => {
  const { registry, calls } = world()
  for (const moment of ['save-after-edit', 'save-after-share']) {
    await registry.run(guest, 'growth.prompt', { moment, stage: 'shown' })
    for (const offer of ['google', 'passkey', 'sign-up']) await registry.run(guest, 'growth.prompt', { moment, stage: 'clicked', offer })
  }
  await registry.run(loner, 'growth.prompt', { moment: 'save-after-edit', stage: 'converted', offer: 'google' })
  await registry.run(person, 'growth.prompt', { moment: 'save-nudge', stage: 'converted', offer: 'passkey' })
  // still a guest: the save has not ended
  await refused(registry.run(guest, 'growth.prompt', { moment: 'save-after-edit', stage: 'converted', offer: 'google' }), 403, 'forbidden', NOT_SAVED_YET)
  // only google or passkey on a save moment, by the page's own door
  await refused(registry.run(loner, 'growth.prompt', { moment: 'save-after-edit', stage: 'converted', offer: 'sign-up' }), 400, 'invalid_input', CONVERTED_ONLY)
  await refused(registry.run(loner, 'growth.prompt', { moment: 'agent-limit', stage: 'converted', offer: 'google' }), 400, 'invalid_input', CONVERTED_ONLY)
  await refused(registry.run(loner, 'growth.prompt', { moment: 'save-nudge', stage: 'converted', offer: 'google', via: 'agent' }), 400, 'invalid_input', CONVERTED_ONLY)
  await refused(registry.run(null, 'growth.prompt', { moment: 'save-nudge', stage: 'converted', offer: 'google' }), 401, 'unauthorized')
  // a member still may not report the guest's shown or clicked
  await refused(registry.run(loner, 'growth.prompt', { moment: 'save-after-share', stage: 'shown' }), 403, 'forbidden', SAVED_ALREADY)
  assert.deepEqual(calls.filter((c) => c.stage === 'converted'), [
    { userId: 'lou', moment: 'save-after-edit', stage: 'converted', offer: 'google', via: 'app' },
    { userId: 'ada', moment: 'save-nudge', stage: 'converted', offer: 'passkey', via: 'app' },
  ])
  assert.equal(calls.filter((c) => c.stage === 'clicked').length, 6)
})
