// A meter refusal reaches a token's call as the person's answer (agent parity 2, 2026-11-30): found on the proof on
// test.slatebox.com, where an agent's recipes.draft for an account without Pro answered 500 internal_error while the
// person sees "comes with Slatebox Pro ... or a balance". The meter throws refusalError (a Meteor.Error with
// details.pay); every action now answers it as 402 with its code and pay action. Any other error is still a 500 that
// says nothing of the server.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ActionError, toActionError } from '../web/app/server/actions/errors.mjs'
import { createRegistry, defineAction } from '../web/app/server/actions/registry.mjs'
import express from 'express'
import { mountHttp } from '../web/app/server/actions/http.mjs'
import { auditContext, viaOf, withAuditContext } from '../web/app/server/audit/recorder.mjs'
import { nextStepText, typedToolText } from '../web/app/server/actions/agent-surface.mjs'
import { ddpMethodsFor } from '../web/app/server/actions/ddp.mjs'
import { usedUpDetails } from '../web/app/server/metering/refusal-pay.mjs'

// a Meteor.Error as Meteor makes one (errorType, error, reason, details), without loading Meteor
const meteorError = (code, reason, details) => Object.assign(new Error(`${reason} [${code}]`), { errorType: 'Meteor.Error', error: code, reason, details })
const PAY = { action: 'pro', url: '/profile?tab=credits&pay=pro' }

test('a meter refusal is 402 with its code and pay action; anything else stays an undescribed 500', () => {
  const refused = toActionError(meteorError('pro', "Slatebox's agent on its own models comes with Slatebox Pro.", { pay: PAY }))
  assert.ok(refused instanceof ActionError)
  assert.deepEqual([refused.status, refused.code, refused.message, refused.details], [402, 'pro', "Slatebox's agent on its own models comes with Slatebox Pro.", { pay: PAY }])
  assert.equal(toActionError(meteorError('agent-allowance', 'Used up.', { pay: null })).code, 'agent_allowance')
  // a Meteor.Error that is not the meter's (no pay) says nothing more than before
  const other = toActionError(meteorError('unavailable', 'Internal detail', {}))
  assert.deepEqual([other.status, other.code], [500, 'internal_error'])
  assert.deepEqual([toActionError(new Error('boom')).status, toActionError(new Error('boom')).code], [500, 'internal_error'])
})

test('through the registry, a token sees the refusal its person sees; without the scope it is refused first', async () => {
  let asked = 0
  const action = defineAction({
    id: 'probe.draft', title: 'Draft', description: 'A metered read.', toolset: 'probe', kind: 'read', scope: 'slates:write',
    principals: ['person', 'agent'], mounts: { ddp: true, http: { method: 'GET', path: '/probe' } },
    input: { type: 'object', properties: {}, additionalProperties: false }, output: { type: 'object', properties: { ok: { type: 'boolean' } } },
    async handler() { asked += 1; throw meteorError('pro', 'Comes with Slatebox Pro.', { pay: PAY }) },
  })
  const registry = createRegistry({ actions: [action], scopes: ['slates:write', 'slates:read'], logFailure: () => {} })
  const agent = { kind: 'agent', userId: 'ana', tokenId: 't1', scopes: ['slates:write'] }
  await assert.rejects(registry.run(agent, 'probe.draft', {}), (error) => error.status === 402 && error.code === 'pro' && error.details.pay.action === 'pro')
  await assert.rejects(registry.run({ ...agent, scopes: ['slates:read'] }, 'probe.draft', {}), { status: 403, code: 'insufficient_scope' })
  assert.equal(asked, 1, 'the refused token never reached the handler')
})

// ---- past a used-up free allowance: the next step reaches the agent (paid funnel review, 2026-11-30) ----
// The meter's refusal carries allowance, limit and the next step as links (refusal-pay.mjs usedUpDetails); every
// action's 402 passes them on, over the API (REST), exec and MCP (a typed tool's text names them), so an agent hands
// its person the same way on the chat offers. The server counts the moment shown by door: the page, or an agent.

const SOLD = { proAvailable: true, topUpsAvailable: true, ownKeysAvailable: true, proState: null }
const USED_UP = usedUpDetails({ pay: { action: 'pro', also: 'topup' }, flags: SOLD, limit: 'agent', origin: 'https://app.example' })
const USED_UP_WORDS = "You've used today's 15 free agent requests. They come back tomorrow, or keep going now with Slatebox Pro or a balance."

test('a used-up refusal is 402 with its pay action, which allowance ran out and the next step as links', () => {
  const refused = toActionError(meteorError('pro', USED_UP_WORDS, USED_UP))
  assert.equal(refused.status, 402)
  assert.deepEqual(refused.details, { pay: USED_UP.pay, allowance: 'used-up', limit: 'agent', next: USED_UP.next })
  assert.deepEqual(refused.details.next.map((l) => l.offer), ['pro', 'topup', 'own-key'])
  assert.match(refused.details.next[0].url, /^https:\/\/app\.example\/profile\?tab=credits&pay=pro&offer=agent-limit\.pro$/)
  // a plain Pro refusal stays as it was: pay only
  assert.deepEqual(toActionError(meteorError('pro', 'Comes with Slatebox Pro.', { pay: PAY })).details, { pay: PAY })
  // a precheck's refusal thrown as { status, code, details } (For you, the start page) keeps its details whole
  const personal = usedUpDetails({ pay: { action: 'pro' }, flags: SOLD, limit: 'personal', origin: 'https://app.example' })
  const thrown = toActionError(Object.assign(new Error('Used up.'), { status: 402, code: 'pro', details: personal }))
  assert.deepEqual([thrown.status, thrown.details.limit, thrown.details.next.length], [402, 'personal', 3])
})

test('over REST a token gets the 402 with details.next, and the refusal knows it came through an agent\'s door', async () => {
  const seen = []
  const action = defineAction({
    id: 'probe.ask', title: 'Ask', description: 'A metered write.', toolset: 'probe', kind: 'read', scope: 'slates:write',
    principals: ['person', 'agent'], mounts: { ddp: true, http: { method: 'GET', path: '/probe-ask' } },
    input: { type: 'object', properties: {}, additionalProperties: false }, output: { type: 'object', properties: { ok: { type: 'boolean' } } },
    async handler() {
      // what metering/meteor.js refusedVia reads to count the moment shown by door
      const context = auditContext()
      seen.push(viaOf(context?.principal, context) === 'app' ? 'app' : 'agent')
      throw meteorError('pro', USED_UP_WORDS, USED_UP)
    },
  })
  const registry = createRegistry({ actions: [action], scopes: ['slates:write', 'slates:read'], logFailure: () => {} })
  const app = express()
  mountHttp(app, registry, { express, authenticate: async (req) => (req.get('authorization') === 'Bearer t' ? { kind: 'agent', userId: 'ana', tokenId: 't1', scopes: ['slates:write'] } : null) })
  const server = app.listen(0)
  try {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/v1/probe-ask`, { headers: { authorization: 'Bearer t' } })
    assert.equal(response.status, 402)
    const body = await response.json()
    assert.equal(body.error.code, 'pro')
    assert.equal(body.error.message, USED_UP_WORDS)
    assert.deepEqual(body.error.details, { pay: USED_UP.pay, allowance: 'used-up', limit: 'agent', next: USED_UP.next })
  } finally {
    await new Promise((resolve) => server.close(resolve))
  }
  // the page's own call (DDP) is the app's door
  const methods = ddpMethodsFor(registry, registry.list(), { makeError: (code, message, details) => Object.assign(new Error(message), { error: code, details }), loadUser: async () => ({ _id: 'ana' }), scopes: ['slates:write', 'slates:read'] })
  await assert.rejects(methods['probe.ask'].call({ userId: 'ana', connection: null }, {}), (e) => e.error === 'pro' && e.details.details.next.length === 3)
  assert.deepEqual(seen, ['agent', 'app'])
  // and an MCP client's call is an agent's (endpoint.mjs marks via mcp)
  await withAuditContext({ via: 'mcp' }, async () => assert.equal(viaOf({ kind: 'agent', via: 'mcp' }, auditContext()), 'mcp'))
})

test('over MCP a typed tool\'s refusal names the next step in its text, as links to pass on', () => {
  const output = { status: 'failed', error: { code: 'pro', status: 402, message: USED_UP_WORDS, details: { pay: USED_UP.pay, allowance: 'used-up', limit: 'agent', next: USED_UP.next } } }
  const text = typedToolText({ name: 'generate_shapes' }, output)
  assert.match(text, /^generate_shapes: pro: You've used today's 15 free agent requests\./)
  assert.match(text, /\nnext step for the person \(pass these on\): Get Slatebox Pro credits: https:\/\/app\.example\/profile\?tab=credits&pay=pro&offer=agent-limit\.pro \| Add a balance: /)
  // nothing more for any other refusal; a link that is not a web address is never named
  assert.equal(typedToolText({ name: 'x' }, { status: 'failed', error: { code: 'pro', message: 'm', details: { pay: PAY } } }), 'x: pro: m')
  assert.equal(nextStepText({ next: [{ label: 'Bad', url: 'javascript:alert(1)' }] }), null)
})
