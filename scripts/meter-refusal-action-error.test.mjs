// A meter refusal reaches a token's call as the person's answer (agent parity 2, 2026-11-30): found on the proof on
// test.slatebox.com, where an agent's recipes.draft for an account without Pro answered 500 internal_error while the
// person sees "comes with Slatebox Pro ... or a balance". The meter throws refusalError (a Meteor.Error with
// details.pay); every action now answers it as 402 with its code and pay action. Any other error is still a 500 that
// says nothing of the server.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { ActionError, toActionError } from '../web/app/server/actions/errors.mjs'
import { createRegistry, defineAction } from '../web/app/server/actions/registry.mjs'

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
