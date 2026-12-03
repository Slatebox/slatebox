// Free Slatebox Pro for teachers and staff over the API, exec and MCP: education.get (GET
// /api/v1/education), education.verify and education.request, the account's educator object, and the
// public instance description's education.verify flag. The link's token never leaves the server; the
// person confirms on the page. A self-hosted server answers 404 not_on_this_server.
// Run: node --test scripts/education-api.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { buildClientManifest } from '../web/app/server/actions/client-render.mjs'
import { buildOpenApi } from '../web/app/server/actions/openapi.mjs'
import { ACTION_AUDIT } from '../web/app/server/audit/action-specs.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const agent = (scopes = ['profile:write']) => ({ kind: 'agent', userId: 'ana', tokenId: 't-ana', tokenName: 'Agent', scopes })
const person = { kind: 'person', userId: 'ana' }
const body = (result) => { const { mode: _mode, ...rest } = result.body ?? result; return rest }
const meteorError = (error, reason, details) => Object.assign(new Error(reason), { errorType: 'Meteor.Error', error, reason, ...(details && { details }) })

function world({ here = true, fail = null } = {}) {
  const calls = []
  const education = {
    here: () => here,
    async status(userId) {
      calls.push(['status', userId])
      return { status: 'verified', active: true, track: 'k12', domain: 'dadeschools.net', source: 'email-link', verifiedOn: '2026-12-03T00:00:00.000Z', renewsBy: '2027-12-03T00:00:00.000Z', inGrace: false, inReview: false, on: true, allowance: 'pro', here: true }
    },
    async start(userId, input) {
      calls.push(['start', userId, input])
      if (fail) throw fail
      return { sent: true, message: 'Check your school inbox for a link from Slatebox. It works once, for 24 hours.', token: 'never-leaks' }
    },
    async request(userId, input) {
      calls.push(['request', userId, input])
      if (fail) throw fail
      return { review: true, message: 'Thanks. A person at Slatebox will check this.' }
    },
  }
  return { calls, registry: createAppRegistry({ deps: { education, loadUser: async (id) => ({ _id: id }) }, now: () => 1 }) }
}

test('education.get: the person\'s status, never the address or its hash; the same for an agent and the page', async () => {
  const { registry } = world()
  const out = body(await registry.run(agent([]), 'education.get', {}))
  assert.deepEqual(out, { status: 'verified', active: true, track: 'k12', domain: 'dadeschools.net', source: 'email-link', verifiedOn: '2026-12-03T00:00:00.000Z', renewsBy: '2027-12-03T00:00:00.000Z', inGrace: false, inReview: false, on: true, allowance: 'pro' })
  assert.deepEqual(body(await registry.run(person, 'education.get', {})), out)
  assert.doesNotMatch(JSON.stringify(out), /emailHash|@/)
})

test('a self-hosted server (or one without the service) answers 404 not_on_this_server', async () => {
  for (const registry of [world({ here: false }).registry, createAppRegistry({ deps: {} })]) {
    for (const [id, input] of [['education.get', {}], ['education.verify', { email: 'ms.lee@dadeschools.net', attest: true }], ['education.request', { email: 'a@b.org', schoolName: 'B', website: 'b.org', attest: true }]]) {
      await assert.rejects(registry.run(agent(), id, input), (error) => error.status === 404 && error.code === 'not_on_this_server', id)
    }
  }
})

test('education.verify sends the link and never returns it; the person\'s confirmation is required', async () => {
  const { registry, calls } = world()
  const out = body(await registry.run(agent(), 'education.verify', { email: 'ms.lee@dadeschools.net', attest: true }))
  assert.deepEqual(out, { sent: true, message: 'Check your school inbox for a link from Slatebox. It works once, for 24 hours.' })
  assert.doesNotMatch(JSON.stringify(out), /never-leaks|token/)
  assert.deepEqual(calls.at(-1), ['start', 'ana', { email: 'ms.lee@dadeschools.net', attest: true }])
  await assert.rejects(registry.run(agent(), 'education.verify', { email: 'ms.lee@dadeschools.net', attest: false }), (error) => error.status === 400)
  await assert.rejects(registry.run(agent(), 'education.verify', { email: 'ms.lee@dadeschools.net' }), (error) => error.status === 400)
  // a token without profile:write may read, not send
  await assert.rejects(registry.run(agent(['slates:read']), 'education.verify', { email: 'ms.lee@dadeschools.net', attest: true }), (error) => error.status === 403)
})

test('the verification\'s refusals are the caller\'s answer, with their own codes and words', async () => {
  const cases = [
    ['student', 422, 'student'], ['public-mail', 422, 'public_mail'], ['taken', 409, 'taken'], ['busy', 429, 'busy'], ['already', 409, 'already'],
  ]
  for (const [code, status, wire] of cases) {
    const { registry } = world({ fail: meteorError(code, `words for ${code}`) })
    await assert.rejects(registry.run(agent(), 'education.verify', { email: 'x@dadeschools.net', attest: true }), (error) => error.status === status && error.code === wire && error.message === `words for ${code}`, code)
  }
  const { registry } = world({ fail: meteorError('unrecognized', 'Slatebox does not recognize this school yet.', { canRequest: true }) })
  await assert.rejects(registry.run(agent(), 'education.verify', { email: 'x@stmarys-academy.org', attest: true }), (error) => error.status === 422 && error.code === 'unrecognized' && error.details?.canRequest === true)
})

test('education.request: a school Slatebox does not know goes to a person at Slatebox', async () => {
  const { registry, calls } = world()
  const out = body(await registry.run(agent(), 'education.request', { email: 'ms.lee@stmarys-academy.org', schoolName: 'St Mary\'s Academy', website: 'stmarys-academy.org', country: 'US', track: 'k12', role: 'teacher', attest: true }))
  assert.equal(out.review, true)
  assert.equal(calls.at(-1)[0], 'request')
  assert.equal(calls.at(-1)[2].attest, true)
  await assert.rejects(registry.run(agent(), 'education.request', { email: 'a@b.org', schoolName: 'B', website: 'b.org', role: 'hacker', attest: true }), (error) => error.status === 400)
})

test('parity: every surface has them, the writes say what the log keeps, and the generated clients are current', () => {
  const registry = createAppRegistry()
  const manifest = buildClientManifest(registry)
  const openapi = buildOpenApi(registry)
  for (const [id, tool, path, method] of [['education.get', 'get_education', '/education', 'get'], ['education.verify', 'verify_education', '/education/verify', 'post'], ['education.request', 'request_education_review', '/education/requests', 'post']]) {
    const action = registry.get(id)
    assert.equal(action.tool.name, tool)
    assert.deepEqual(action.principals, ['person', 'agent'])
    assert.ok(openapi.paths[path]?.[method], `${id} on ${method.toUpperCase()} ${path}`)
    assert.ok(JSON.stringify(manifest).includes(id), `${id} in the exec client`)
    if (action.kind === 'write') assert.ok(action.audit || ACTION_AUDIT[id], `${id} says what the log keeps`)
  }
  for (const file of ['web/app/server/actions/generated/contract.json', 'packages/slatebox-mcp/generated/client.json', 'packages/slatebox-mcp/generated/slatebox.d.ts']) {
    const text = read(file)
    for (const id of ['education.get', 'education.verify', 'education.request']) assert.ok(text.includes(id) || text.includes(id.replace('.', '_')) || text.includes('Education'), `${file}: ${id}`)
  }
})

test('account.get keeps the old education word for MCP 0.8.1 and adds the educator object', () => {
  const account = createAppRegistry().get('account.get')
  assert.deepEqual(account.output.properties.education.enum, ['none', 'requested', 'certified', null])
  assert.equal(account.output.properties.educator.type, 'object')
  const contract = JSON.parse(read('web/app/server/actions/generated/contract.json'))
  const pinned = contract.actions.find((action) => action.id === 'account.get')
  assert.ok(pinned.output.properties.educator, 'the pinned contract has it')
})

test('the public instance description says whether this server verifies teachers and staff now', () => {
  const describe = read('web/app/server/instance/describe.mjs')
  assert.match(describe, /education: \{ verify: !selfHosted\(settings\) && \(await educationVerify\(\)\.catch\(\(\) => false\)\) === true \}/)
  assert.match(read('web/app/server/instance/meteor.js'), /return educationHere\(\) && \(await meterSettings\(\)\)\.education\?\.on !== false/)
  assert.match(read('web/app/server/actions/mount.js'), /deps\.education = educationService/)
})
