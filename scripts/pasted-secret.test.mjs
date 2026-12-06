// The server refuses a pasted "secret" that is really a sign-in a browser filled in (2026-12-06: on PROD
// Chrome put the owner's Slatebox password into Hetzner's "Read-only API token" box and the owner's email
// into Repositories). Refused before anything is sent to the provider to be checked: a password sent to
// a cloud's API has already leaked.
// Run with: node --import ./scripts/enterprise-resolve.mjs --test scripts/pasted-secret.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { emailsOfUser, pastedSecretProblem, SECRET_FORMATS } from '../web/app/imports/api/common/pasted-secret.mjs'
import { INFRA_PROVIDERS } from '../enterprise/common/recipes/infra-providers.mjs'
import { createRecipeService } from '../enterprise/server/recipes/service.mjs'
import { PERSON, reply, rig } from './evidence-rig.mjs'

const HETZNER = 'Ab3dEf6hIj9kLm2nOp5qRs8tUv1wXy4zAb3dEf6hIj9kLm2nOp5qRs8tUv1wXy4z'
const SCW = { accessKey: 'SCWABCDEFGHIJKLMNOPQ', secretKey: '11111111-2222-3333-4444-555555555555', projectId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee' }

test('the person\'s own email is refused as a token, whatever its case or spacing', () => {
  const said = pastedSecretProblem('  Owner@Example.com ', { label: 'Read-only API token', emails: ['owner@example.com'] })
  assert.match(said, /^That is your Slatebox email address, not a read-only API token\./)
  assert.match(said, /browser may have filled it in/)
})

test('anything shaped like an email address is refused, even someone else\'s', () => {
  assert.match(pastedSecretProblem('someone@else.org', { label: 'API key' }), /^That looks like an email address, not an API key\./)
})

test('a known provider format: a password-shaped value is refused, a real-shaped token passes', () => {
  assert.match(pastedSecretProblem('Hunter2-Hunter2!', { label: 'Read-only API token', format: 'hetzner.token' }), /64 letters and digits/)
  assert.equal(pastedSecretProblem(HETZNER, { label: 'Read-only API token', format: 'hetzner.token' }), null)
  assert.match(pastedSecretProblem('correct horse battery staple', { format: 'linode.token' }), /letters and digits only/)
  assert.equal(pastedSecretProblem('a'.repeat(64), { format: 'linode.token' }), null)
  assert.match(pastedSecretProblem('MySl4tebox!pass', { format: 'scaleway.secretKey' }), /1a2b3c4d/)
  assert.equal(pastedSecretProblem(SCW.secretKey, { format: 'scaleway.secretKey' }), null)
  assert.equal(pastedSecretProblem(SCW.accessKey, { format: 'scaleway.accessKey' }), null)
  assert.match(pastedSecretProblem('12345', { format: 'aws.accountId' }), /12 digits/)
  assert.equal(pastedSecretProblem('123456789012', { format: 'aws.accountId' }), null)
})

test('no format known: anything that is not an email goes on to the provider\'s own check', () => {
  assert.equal(pastedSecretProblem('sk_live_SECRET', { label: 'API key', emails: ['owner@example.com'] }), null)
  assert.equal(pastedSecretProblem('', { label: 'API key' }), null, 'empty is the form\'s "enter it" error, not this one')
})

test('every cloud key field with a known format is listed; formats match the provider registry\'s own examples', () => {
  for (const p of INFRA_PROVIDERS.filter((x) => x.via === 'key')) {
    for (const f of p.fields) assert.ok(SECRET_FORMATS[`${p.id}.${f.key}`], `${p.id}.${f.key}`)
  }
  for (const [k, v] of Object.entries(SCW)) assert.equal(pastedSecretProblem(v, { format: `scaleway.${k}` }), null, k)
})

test('emailsOfUser: every address a person signs in with', () => {
  assert.deepEqual(emailsOfUser({ emails: [{ address: 'a@x.com' }, { address: 'b@x.com' }], services: { google: { email: 'c@x.com' }, password: { bcrypt: 'x' } } }), ['a@x.com', 'b@x.com', 'c@x.com'])
  assert.deepEqual(emailsOfUser(null), [])
})

function cloudService() {
  const sent = []
  const service = createRecipeService({
    store: {}, queue: {}, runner: {},
    emailsOf: async (userId) => (userId === 'u1' ? ['owner@example.com'] : []),
    clouds: { connectKey: async (userId, provider, given) => { sent.push({ provider, given }); return { connected: true } } },
  })
  return { service, sent }
}

test('recipes.clouds.connect: the owner\'s password in Hetzner\'s token box is refused and never sent to Hetzner', async () => {
  const { service, sent } = cloudService()
  await assert.rejects(service.cloudsConnect(PERSON, { provider: 'hetzner', token: 'MyS1atebox-Passw0rd!' }), { code: 'invalid_key', message: /does not look like a read-only API token/ })
  await assert.rejects(service.cloudsConnect(PERSON, { provider: 'hetzner', token: 'owner@example.com' }), { code: 'invalid_key', message: /your Slatebox email address/ })
  await assert.rejects(service.cloudsConnect(PERSON, { provider: 'linode', token: 'owner@example.com' }), { code: 'invalid_key' })
  await assert.rejects(service.cloudsConnect(PERSON, { provider: 'scaleway', ...SCW, secretKey: 'MyS1atebox-Passw0rd!' }), { code: 'invalid_key', message: /Scaleway secret key/ })
  await assert.rejects(service.cloudsConnect(PERSON, { provider: 'aws', step: 'finish', accountId: 'owner@example.com' }), { code: 'invalid_key' })
  assert.deepEqual(sent, [], 'nothing reached the cloud')
  assert.deepEqual(await service.cloudsConnect(PERSON, { provider: 'hetzner', token: HETZNER }), { connected: true })
  assert.deepEqual(await service.cloudsConnect(PERSON, { provider: 'scaleway', ...SCW }), { connected: true })
  assert.deepEqual(await service.cloudsConnect(PERSON, { provider: 'aws', step: 'start' }), { connected: true }, 'AWS start takes no field')
  assert.equal(sent.length, 3)
})

const tool = Object.freeze({
  id: 'faketool', name: 'Fake Tool', auth: 'apiKey',
  fields: [{ id: 'apiKey', label: 'API key', secret: true }],
  accept: ['application/pdf'], maxBytes: 1024,
  target: { label: 'Control', parse: (raw) => `${raw}` },
  hosts: () => ['api.fake.test'],
  headers: (ctx) => ({ authorization: `Bearer ${ctx.secrets.apiKey}` }),
  async verify(ctx) { const { json } = await ctx.call('GET', 'https://api.fake.test/me'); return { account: json.name } },
  async upload() { return { ref: 'e1' } },
})

test('compliance tools: a sign-in email in the key box is refused before the tool is called', async () => {
  const r = rig([tool], async () => reply(200, { name: 'Acme' }), { emailsOf: async () => ['owner@example.com'] })
  await assert.rejects(r.service.connect(PERSON, { destination: 'faketool', fields: { apiKey: 'Owner@example.com' } }), { code: 'invalid_key', message: /your Slatebox email address, not an API key/ })
  await assert.rejects(r.service.connect(PERSON, { destination: 'faketool', fields: { apiKey: 'other@person.net' } }), { code: 'invalid_key', message: /looks like an email address/ })
  assert.equal(r.calls.length, 0, 'the tool never saw it')
  assert.equal(r.sealed.size, 0, 'nothing sealed')
  const out = await r.service.connect(PERSON, { destination: 'faketool', fields: { apiKey: 'sk_live_SECRET' } })
  assert.equal(out.connected, true)
})

test('own model keys (keys.save) are checked the same way before the key is tried with the provider', () => {
  const src = readFileSync(new URL('../web/app/server/metering/meteor.js', import.meta.url), 'utf8')
  const save = src.slice(src.indexOf("async 'keys.save'"), src.indexOf("async 'keys.remove'"))
  const guard = save.indexOf('pastedSecretProblem(secret, { label: \'key\', emails: emailsOfUser(user) })')
  assert.ok(guard > 0, 'keys.save checks the pasted key')
  assert.ok(guard < save.indexOf('validateKey('), 'before the key is sent to the provider')
})
