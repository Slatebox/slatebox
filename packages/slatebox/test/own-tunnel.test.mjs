// Your own Cloudflare Tunnel (S6, and the API way of S9 against a stand-in for Cloudflare's API:
// nothing here reaches Cloudflare). Host names, connector tokens, the answers and what they render,
// the wizard, moving an existing install, and slatebox tunnel.
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { LEGACY_SETTINGS } from '../src/ai/settings-adapter.mjs'
import { collect, phonesAndSignup, resolveAnswers } from '../src/answers.mjs'
import { interview } from '../src/interview.mjs'
import { settingsFor } from '../src/render/settings.mjs'
import { secretValues } from '../src/secret-values.mjs'
import { Redactor } from '../src/secrets.mjs'
import { CLOUDFLARE_API, ensureTunnel, pasteSteps, tunnelHostProblem, tunnelName, tunnelTokenInfo, zoneCandidates } from '../src/targets/cloudflare.mjs'
import { addressChange, tunnelCommand } from '../src/tunnel.mjs'

const CAPS = { settings: [...LEGACY_SETTINGS, 'SLATEBOX_TUNNEL_TOKEN', 'SLATEBOX_MOBILE', 'SLATEBOX_SIGNUP', 'SLATEBOX_SSO_ADMIN_PUBLIC'], commands: [] }
const token = (t = '6ff42ae2-765d-4adf-8112-31c55c1551ef') => Buffer.from(JSON.stringify({ a: 'f0e1d2c3b4a5968778695a4b3c2d1e0f', t, s: 'c2VjcmV0LXRoYXQtaXMtbG9uZy1lbm91Z2gtdG8tbG9vay1yZWFs' })).toString('base64')

function resolved(flags) {
  return resolveAnswers(collect({ flags: { ai: 'none', ...flags } }), { freePort: 7070 })
}
function answers(flags) {
  const { answers, errors, missing } = resolved(flags)
  assert.deepEqual(errors, [])
  assert.deepEqual(missing, [])
  return answers
}

test('host names: public, dotted, no port, path, wildcard, IP or private name', () => {
  assert.equal(tunnelHostProblem('boards.example.com'), null)
  assert.equal(tunnelHostProblem('a.b.example.co.uk'), null)
  for (const [value, pattern] of [
    ['', /a host name/], ['https://boards.example.com', /host name alone/], ['boards.example.com:8443', /host name alone/],
    ['boards.example.com/x', /host name alone/], ['*.example.com', /not a wildcard/], ['203.0.113.5', /not an IP/],
    ['localhost', /with a dot/], ['boards.local', /public host name/], ['Boards.Example.com', /lowercase/],
    ['acme.slatebox.team', /team addresses/], ['random-words.trycloudflare.com', /quick tunnels/],
  ]) assert.match(tunnelHostProblem(value), pattern, value)
  assert.deepEqual(zoneCandidates('a.b.example.com'), ['a.b.example.com', 'b.example.com', 'example.com'])
  assert.equal(tunnelName('boards.example.com'), 'slatebox-boards-example-com')
})

test('connector tokens: base64 of {a, t, s}; only the tunnel id comes out', () => {
  assert.deepEqual(tunnelTokenInfo(token()), { tunnelId: '6ff42ae2-765d-4adf-8112-31c55c1551ef', accountId: 'f0e1d2c3b4a5968778695a4b3c2d1e0f' })
  for (const bad of ['', 'not a token', Buffer.from('{"a":"x"}').toString('base64'), 'another-vendor-key-not-a-tunnel']) assert.equal(tunnelTokenInfo(bad), null)
  assert.ok(pasteSteps('boards.example.com').some(line => line.includes('Service http://localhost:7070')))
  assert.ok(pasteSteps('boards.example.com').some(line => line.includes('HTTP Host Header: boards.example.com')))
})

test('--cloudflare-tunnel: https://<host>, 127.0.0.1 only, HTTPS off, the token from its reference, phones on and sign-up by invitation', () => {
  const a = answers({ 'cloudflare-tunnel': 'boards.example.com', 'cloudflare-tunnel-token-file': '/etc/slatebox/tunnel.token' })
  assert.equal(a.address.url, 'https://boards.example.com')
  assert.equal(a.address.listen, '127.0.0.1')
  assert.deepEqual(a.address.tunnel, { host: 'boards.example.com', token: 'file:/etc/slatebox/tunnel.token', api: null })
  assert.deepEqual(phonesAndSignup(a), { mobile: 'on', signup: 'invite', internet: true, possible: true })
  const { env, secrets, notes } = settingsFor(a, CAPS)
  assert.equal(env.SLATEBOX_URL, 'https://boards.example.com')
  assert.equal(env.SLATEBOX_HTTPS, 'off')
  assert.equal(env.SLATEBOX_MOBILE, 'on')
  assert.equal(env.SLATEBOX_SIGNUP, 'invite')
  assert.equal(secrets.SLATEBOX_TUNNEL_TOKEN, 'file:/etc/slatebox/tunnel.token')
  assert.ok(notes.some(note => /HTTPS ends at Cloudflare; your slates, files and database stay on your server\./.test(note)))
  assert.equal(answers({ 'cloudflare-tunnel': 'boards.example.com', 'cloudflare-tunnel-token-env': 'CF_TUNNEL' }).address.tunnel.token, 'env:CF_TUNNEL')
  // Neither given: typed hidden at a terminal.
  assert.equal(answers({ 'cloudflare-tunnel': 'boards.example.com' }).address.tunnel.token, 'prompt')
  // The API way: the API token by reference, the connector token fetched for the run.
  const api = answers({ 'cloudflare-tunnel': 'boards.example.com', 'cloudflare-api-token-env': 'CF_API' })
  assert.deepEqual(api.address.tunnel, { host: 'boards.example.com', token: null, api: 'env:CF_API' })
  assert.equal(settingsFor(api, CAPS).secrets.SLATEBOX_TUNNEL_TOKEN, 'tunnel')
  assert.ok(settingsFor(api, CAPS).notes.some(note => /API token once \(it is not saved\).*slatebox-boards-example-com/.test(note)))
})

test('own tunnel answers that are refused', () => {
  const fields = flags => resolved(flags).errors.map(error => error.field)
  assert.deepEqual(fields({ 'cloudflare-tunnel': 'localhost' }), ['address.tunnel.host'])
  assert.deepEqual(fields({ 'cloudflare-tunnel': 'boards.example.com', listen: '0.0.0.0' }), ['address.listen'])
  assert.deepEqual(fields({ target: 'export', format: 'compose', 'cloudflare-tunnel': 'boards.example.com', 'cloudflare-api-token-env': 'CF_API' }), ['address.tunnel.api'])
  assert.deepEqual(fields({ target: 'k8s', 'admin-email': 'o@example.com', route: 'ingress', 'cloudflare-tunnel': 'boards.example.com', 'cloudflare-tunnel-token-env': 'T' }), ['address.tunnel'])
  const literal = resolveAnswers({ address: { tunnel: { host: 'boards.example.com', token: token(), api: null } }, ai: { mode: 'none' } }, { freePort: 7070 })
  assert.deepEqual(literal.errors.map(error => error.field), ['address.tunnel.token'])
  assert.ok(!JSON.stringify(literal.errors).includes(token()), 'the token is never repeated')
  // One address at a time: a later --team-address or --local drops the tunnel.
  const record = answers({ 'cloudflare-tunnel': 'boards.example.com', 'cloudflare-tunnel-token-env': 'T' })
  assert.equal(resolveAnswers(collect({ record, flags: { local: true } }), { freePort: 7070 }).answers.address.tunnel, undefined)
})

test('a pasted connector token is checked before anything is written, and only its tunnel id is shown', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'sbx-tunnel-'))
  const good = join(dir, 'good'), bad = join(dir, 'bad')
  writeFileSync(good, `${token()}\n`)
  writeFileSync(bad, 'eyJ-not-really-a-token-0123456789\n')
  const steps = []
  const ctx = () => ({ env: {}, redactor: new Redactor(), out: { step: (...args) => steps.push(args) } })
  const one = ctx()
  const { values } = await secretValues(one, { SLATEBOX_TUNNEL_TOKEN: `file:${good}` })
  assert.equal(values.SLATEBOX_TUNNEL_TOKEN, token())
  assert.deepEqual(steps, [['tunnel', 'ok', 'Cloudflare Tunnel 6ff42ae2-765d-4adf-8112-31c55c1551ef']])
  assert.equal(one.redactor.redact(`x ${token()} y`), 'x *** y')
  await assert.rejects(secretValues(ctx(), { SLATEBOX_TUNNEL_TOKEN: `file:${bad}` }), error => {
    assert.match(error.message, /not a Cloudflare Tunnel token \(33 characters, not shown\)/)
    assert.ok(!error.message.includes('eyJ-not'))
    return true
  })
  // A new token for this run wins over the stored one (slatebox tunnel token).
  const fresh = token('11111111-2222-3333-4444-555555555555')
  const rotated = await secretValues({ ...ctx(), tunnelToken: fresh }, { SLATEBOX_TUNNEL_TOKEN: 'stored' }, { SLATEBOX_TUNNEL_TOKEN: token() })
  assert.equal(rotated.values.SLATEBOX_TUNNEL_TOKEN, fresh)
  const kept = await secretValues(ctx(), { SLATEBOX_TUNNEL_TOKEN: 'stored' }, { SLATEBOX_TUNNEL_TOKEN: token() })
  assert.equal(kept.values.SLATEBOX_TUNNEL_TOKEN, token())
})

// ------------------------------------------------------------------ the API way, against a stand-in

const ZONE = { id: 'a1b2c3d4e5f60718293a4b5c6d7e8f90', name: 'example.com', account: { id: 'f0e1d2c3b4a5968778695a4b3c2d1e0f' } }
const TUNNEL_ID = '6ff42ae2-765d-4adf-8112-31c55c1551ef'

function fakeCloudflare({ tunnels = [], records = [], zones = [ZONE], refuse = null } = {}) {
  const calls = []
  const ok = result => ({ ok: true, status: 200, json: async () => ({ success: true, errors: [], result }) })
  const fetch = async (url, options = {}) => {
    assert.ok(url.startsWith(CLOUDFLARE_API), url)
    const path = url.slice(CLOUDFLARE_API.length)
    const method = options.method || 'GET'
    const body = options.body ? JSON.parse(options.body) : undefined
    calls.push({ method, path, body, auth: options.headers?.authorization })
    if (refuse && refuse(method, path)) return { ok: false, status: 403, json: async () => ({ success: false, errors: [{ code: 10000, message: 'Authentication error' }] }) }
    const u = new URL(url)
    if (method === 'GET' && u.pathname.endsWith('/zones')) return ok(zones.filter(zone => zone.name === u.searchParams.get('name')))
    if (method === 'GET' && u.pathname.endsWith('/cfd_tunnel')) return ok(tunnels.filter(t => t.name === u.searchParams.get('name')))
    if (method === 'POST' && u.pathname.endsWith('/cfd_tunnel')) { const made = { id: TUNNEL_ID, name: body.name }; tunnels.push(made); return ok(made) }
    if (method === 'PUT' && u.pathname.endsWith('/configurations')) return ok({})
    if (method === 'GET' && u.pathname.endsWith('/dns_records')) return ok(records.filter(r => r.name === u.searchParams.get('name')))
    if (method === 'POST' && u.pathname.endsWith('/dns_records')) { records.push({ ...body }); return ok(body) }
    if (method === 'GET' && u.pathname.endsWith('/token')) return ok(token())
    return { ok: false, status: 404, json: async () => ({ success: false, errors: [{ code: 7003, message: 'not found' }] }) }
  }
  return { fetch, calls, tunnels, records }
}

test('the API way: finds the zone, makes a remotely managed tunnel, routes the host to localhost:7070, adds a proxied CNAME, fetches the token', async () => {
  const cf = fakeCloudflare()
  const made = await ensureTunnel({ fetch: cf.fetch, apiToken: 'cf-api-token-under-test', host: 'boards.example.com' })
  assert.deepEqual({ ...made, token: tunnelTokenInfo(made.token)?.tunnelId }, { token: TUNNEL_ID, tunnelId: TUNNEL_ID, created: true, dns: 'created' })
  const writes = cf.calls.filter(call => call.method !== 'GET')
  assert.deepEqual(writes.map(call => `${call.method} ${call.path.split('?')[0]}`), [
    `POST /accounts/${ZONE.account.id}/cfd_tunnel`,
    `PUT /accounts/${ZONE.account.id}/cfd_tunnel/${TUNNEL_ID}/configurations`,
    `POST /zones/${ZONE.id}/dns_records`,
  ])
  assert.deepEqual(writes[0].body, { name: 'slatebox-boards-example-com', config_src: 'cloudflare' })
  assert.deepEqual(writes[1].body.config.ingress, [{ hostname: 'boards.example.com', service: 'http://localhost:7070', originRequest: { httpHostHeader: 'boards.example.com' } }, { service: 'http_status:404' }])
  assert.deepEqual({ ...writes[2].body, comment: undefined }, { type: 'CNAME', name: 'boards.example.com', content: `${TUNNEL_ID}.cfargotunnel.com`, proxied: true, comment: undefined })
  assert.ok(cf.calls.every(call => call.auth === 'Bearer cf-api-token-under-test'))
  // The zone was looked up from the host name down: boards.example.com, then example.com.
  assert.deepEqual(cf.calls.filter(call => call.path.startsWith('/zones?')).map(call => new URLSearchParams(call.path.split('?')[1]).get('name')), ['boards.example.com', 'example.com'])
})

test('the API way is idempotent by name: a second run reuses the tunnel and the record, and makes nothing', async () => {
  const cf = fakeCloudflare()
  await ensureTunnel({ fetch: cf.fetch, apiToken: 't', host: 'boards.example.com' })
  cf.calls.length = 0
  const again = await ensureTunnel({ fetch: cf.fetch, apiToken: 't', host: 'boards.example.com' })
  assert.equal(again.created, false)
  assert.equal(again.dns, 'kept')
  assert.deepEqual(cf.calls.filter(call => call.method === 'POST'), [])
})

test('the API way never replaces a DNS record, and says what Cloudflare refused', async () => {
  const taken = fakeCloudflare({ records: [{ type: 'A', name: 'boards.example.com', content: '203.0.113.9', proxied: false }] })
  await assert.rejects(ensureTunnel({ fetch: taken.fetch, apiToken: 't', host: 'boards.example.com' }), /already has a A record in example\.com \(to 203\.0\.113\.9\).*does not replace DNS records.*Nothing in Cloudflare was deleted or replaced/)
  assert.ok(!taken.calls.some(call => call.path.includes('/dns_records') && call.method !== 'GET'))
  assert.ok(!taken.calls.some(call => call.method === 'DELETE'))
  const refused = fakeCloudflare({ refuse: (method, path) => method === 'POST' && path.includes('/cfd_tunnel') })
  await assert.rejects(ensureTunnel({ fetch: refused.fetch, apiToken: 't', host: 'boards.example.com' }), /refused the API token.*Cloudflare Tunnel › Edit and Zone › DNS › Edit/)
  const nowhere = fakeCloudflare({ zones: [] })
  await assert.rejects(ensureTunnel({ fetch: nowhere.fetch, apiToken: 't', host: 'boards.example.com' }), /No active zone for boards\.example\.com/)
  await assert.rejects(ensureTunnel({ fetch: nowhere.fetch, apiToken: 't', host: 'boards.local' }), /public host name/)
})

// ------------------------------------------------------------------ the wizard

function scriptedPrompt(script) {
  const asked = []
  const next = (kind, question, options) => { asked.push({ kind, question, options }); return script.shift() }
  return { asked, text: async (q, o = {}) => { const v = next('text', q, o); if (v === '' && o.optional) return v; const problem = o.validate?.(v); if (problem) throw new Error(`${q}: ${problem}`); return v }, choose: async (q, c, o) => next('choose', q, { choices: c, ...o }), confirm: async (q, o) => next('confirm', q, o) }
}

test('the wizard: the address choices in order, then the host name and how the tunnel is given', async () => {
  const written = []
  const prompt = scriptedPrompt(['tunnel', 'boards.example.com', 'file', '/etc/slatebox/tunnel.token', false, true, 'invite', 'off', 'small', ''])
  const ctx = { prompt, stderr: { write: text => written.push(text) }, freePort: 7070, fetch: async () => ({ ok: false }) }
  const result = await interview(ctx, { target: 'local', adminEmail: 'o@example.com', ai: { mode: 'none' } })
  const where = prompt.asked.find(item => item.question === 'Where should your team open Slatebox?')
  assert.deepEqual(where.options.choices.map(choice => choice.value), ['team', 'tunnel', 'domain', 'local'])
  assert.equal(where.options.choices[1].label, 'My own Cloudflare Tunnel (your account and domain; no open ports)')
  assert.match(where.options.choices[3].label, /no phones; choosing an address now avoids re-signing people in later/)
  const how = prompt.asked.find(item => item.question === 'How will you give the tunnel?')
  assert.deepEqual(how.options.choices.map(choice => choice.value), ['prompt', 'file', 'env', 'api'])
  assert.match(how.options.choices[3].label, /scoped Cloudflare API token \(used once, not saved\)/)
  assert.deepEqual(result.address.tunnel, { host: 'boards.example.com', token: 'file:/etc/slatebox/tunnel.token', api: null })
  assert.ok(written.join('').includes('Service http://localhost:7070'))
  assert.ok(prompt.asked.some(item => /phone app/.test(item.question)), 'phones are asked for the tunnel address')
})

// ------------------------------------------------------------------ moving, and slatebox tunnel

test('moving an installed install to another address lists what stops working', () => {
  const record = { ...answers({ local: true }), state: 'installed' }
  const next = answers({ 'cloudflare-tunnel': 'boards.example.com', 'cloudflare-tunnel-token-env': 'T' })
  const change = addressChange(record, next)
  assert.equal(change.from, 'http://localhost:7070')
  assert.equal(change.to, 'https://boards.example.com')
  for (const what of ['passkeys', 'share, canvas and present links', 'MCP connections', 'single sign-on redirects', 'phones']) assert.ok(change.warning.includes(what), what)
  assert.equal(addressChange(record, record), null)
  // Another port on this computer, or a team address renamed: not a move of host name here.
  assert.equal(addressChange(record, answers({ local: true, port: '7071' })), null)
  assert.equal(addressChange({ ...answers({ 'team-address': 'acme' }), state: 'installed' }, answers({ 'team-address': 'acme2' })), null)
  assert.equal(addressChange({ ...record, state: 'uninstalled' }, next), null)
  assert.equal(addressChange(null, next), null)
})

function fakeCtx(extra = {}) {
  const said = [], events = []
  return { said, events, json: false, interactive: false, env: {}, redactor: new Redactor(), stderr: { write: () => {} }, out: { say: line => said.push(line), event: event => events.push(event), step: () => {} }, ...extra }
}

test('slatebox tunnel: status from inside and outside, a new token checked and stored, off back to this computer', async () => {
  const record = { ...answers({ 'cloudflare-tunnel': 'boards.example.com', 'cloudflare-tunnel-token-env': 'T' }), state: 'installed' }
  const json = body => ({ ok: true, status: 200, headers: { get: () => 'application/json' }, text: async () => JSON.stringify(body) })
  const status = fakeCtx({ fetch: async () => json({ issuer: 'https://boards.example.com' }) })
  const code = await tunnelCommand(status, record, 'status', {}, { reapply: () => assert.fail(), status: async () => ({ health: 'healthy', tunnel: { ready: true, connections: 4 } }), localAddress: () => assert.fail() })
  assert.equal(code, 0)
  assert.deepEqual(status.said, ['Tunnel      connected (4 connections)', 'Address     https://boards.example.com: answers as this Slatebox from outside'])

  const dir = mkdtempSync(join(tmpdir(), 'sbx-rotate-'))
  const fresh = token('11111111-2222-3333-4444-555555555555')
  writeFileSync(join(dir, 'new'), fresh)
  const applied = []
  const rotate = fakeCtx()
  await tunnelCommand(rotate, record, 'token', { 'cloudflare-tunnel-token-file': join(dir, 'new') }, { reapply: async (ctx, changed) => { applied.push({ token: ctx.tunnelToken, tunnel: changed.address.tunnel }); return { address: changed.address.url } }, status: null, localAddress: null })
  assert.deepEqual(applied, [{ token: fresh, tunnel: { host: 'boards.example.com', token: 'stored', api: null } }])
  assert.deepEqual(rotate.said, ['https://boards.example.com now uses Cloudflare Tunnel 11111111-2222-3333-4444-555555555555.'])
  await assert.rejects(tunnelCommand(fakeCtx(), record, 'token', {}, { reapply: () => assert.fail() }), /--cloudflare-tunnel-token-file/)

  const off = fakeCtx()
  await tunnelCommand(off, record, 'off', {}, { reapply: async (_ctx, changed) => ({ address: `http://localhost:${changed.address.port}` }), localAddress: r => ({ url: undefined, port: r.address.port, listen: '127.0.0.1', team: null }) })
  assert.match(off.said[0], /now answers only at http:\/\/localhost:7070\. The tunnel and its DNS record are still in your Cloudflare account/)
  await assert.rejects(tunnelCommand(fakeCtx(), { ...answers({ local: true }), state: 'installed' }, 'off', {}, {}), /has no Cloudflare Tunnel of its own/)
})
