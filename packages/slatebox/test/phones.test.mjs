// Phones for your own server (S5): the phone app and sign-up answers, what they render, the wizard's
// questions, the outside check with its mapped problems, and `slatebox phones`.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LEGACY_SETTINGS } from '../src/ai/settings-adapter.mjs'
import { collect, phonesAndSignup, phonesPossible, resolveAnswers } from '../src/answers.mjs'
import { interview } from '../src/interview.mjs'
import { pairingUrl, phoneLines, phonesCommand, probeAddress } from '../src/phones.mjs'
import { CLOUDFLARE_DISCLOSURE, reachLines, settingsFor } from '../src/render/settings.mjs'

const NEW = { settings: [...LEGACY_SETTINGS, 'SLATEBOX_TUNNEL_TOKEN', 'SLATEBOX_MOBILE', 'SLATEBOX_SIGNUP', 'SLATEBOX_SSO_ADMIN_PUBLIC'], commands: [] }
const OLD = { settings: [...LEGACY_SETTINGS, 'SLATEBOX_TUNNEL_TOKEN'], commands: [] }

function resolved(flags, ctx = { freePort: 7070 }) {
  return resolveAnswers(collect({ flags: { ai: 'none', ...flags } }), ctx)
}
function answers(flags) {
  const { answers, errors, missing } = resolved(flags)
  assert.deepEqual(errors, [])
  assert.deepEqual(missing, [])
  return answers
}

test('a team address: phones on, sign-up by invitation and the Keycloak console closed, unless asked otherwise', () => {
  const a = answers({ 'team-address': 'acme', sso: true })
  assert.equal(a.mobile, null, 'unanswered stays unanswered in the record')
  assert.deepEqual(phonesAndSignup(a), { mobile: 'on', signup: 'invite', internet: true, possible: true })
  assert.equal(a.sso.adminConsole, 'closed')
  const { env, warnings } = settingsFor(a, NEW)
  assert.equal(env.SLATEBOX_MOBILE, 'on')
  assert.equal(env.SLATEBOX_SIGNUP, 'invite')
  assert.equal(env.SLATEBOX_SSO_ADMIN, 'closed')
  assert.equal(env.SLATEBOX_SSO_ADMIN_PUBLIC, undefined)
  assert.deepEqual(warnings, [])
  const off = settingsFor(answers({ 'team-address': 'acme', mobile: 'off', signup: 'open' }), NEW).env
  assert.equal(off.SLATEBOX_MOBILE, 'off')
  assert.equal(off.SLATEBOX_SIGNUP, 'open')
})

test('opening Keycloak\'s console on an internet address takes --sso-admin open --sso-admin-public, with a warning', () => {
  const open = answers({ 'team-address': 'acme', sso: true, 'sso-admin': 'open' })
  const kept = settingsFor(open, NEW)
  assert.equal(kept.env.SLATEBOX_SSO_ADMIN, undefined, 'open alone on a team address stays closed')
  assert.ok(kept.notes.some(note => /stays closed on https:\/\/acme\.slatebox\.team/.test(note)))
  const opened = settingsFor(answers({ 'team-address': 'acme', sso: true, 'sso-admin': 'open', 'sso-admin-public': true }), NEW)
  assert.equal(opened.env.SLATEBOX_SSO_ADMIN, 'open')
  assert.equal(opened.env.SLATEBOX_SSO_ADMIN_PUBLIC, 'yes')
  assert.ok(opened.warnings.some(warning => /open on the internet/.test(warning)))
  assert.deepEqual(resolved({ local: true, sso: true, 'sso-admin': 'open', 'sso-admin-public': true }).errors.map(error => error.field), ['sso.adminPublic'])
  // Elsewhere the console keeps its default (open) and its question.
  assert.equal(answers({ local: true, sso: true }).sso.adminConsole, 'open')
})

test('phones need https and a public name: refused for localhost, an IP or plain http, possible for a domain', () => {
  for (const flags of [{ local: true }, { url: 'http://boards.example.com:7070', port: '7070' }]) {
    const { errors } = resolved({ ...flags, mobile: 'on' })
    assert.deepEqual(errors.map(error => error.field), ['mobile'], JSON.stringify(flags))
    assert.match(errors[0].message, /https address with a public name/)
  }
  assert.equal(phonesPossible({ address: { url: 'https://10.0.0.5' } }), false)
  assert.equal(phonesPossible({ address: { url: 'https://boards.localhost' } }), false)
  const domain = answers({ target: 'ssh', host: 'root@203.0.113.5', domain: 'boards.example.com', 'admin-email': 'o@example.com' })
  // Unanswered on a domain: the image's default, phones off until an admin turns them on; sign-up open.
  assert.deepEqual(phonesAndSignup(domain), { mobile: 'admin', signup: 'open', internet: false, possible: true })
  const { env } = settingsFor(domain, NEW)
  assert.equal(env.SLATEBOX_MOBILE, undefined)
  assert.equal(env.SLATEBOX_SIGNUP, undefined)
  assert.equal(settingsFor(answers({ target: 'ssh', host: 'root@203.0.113.5', domain: 'boards.example.com', 'admin-email': 'o@example.com', mobile: 'on', signup: 'invite' }), NEW).env.SLATEBOX_MOBILE, 'on')
  assert.deepEqual(resolved({ local: true, mobile: 'maybe', signup: 'all' }).errors.map(error => error.field), ['mobile', 'signup'])
})

test('an image from before phones: both settings are left out with a warning that says what it means, never refused', () => {
  for (const flags of [{ 'team-address': 'acme' }, { 'team-address': 'acme', mobile: 'on', signup: 'invite' }]) {
    const { env, warnings } = settingsFor(answers(flags), OLD)
    assert.equal(env.SLATEBOX_MOBILE, undefined)
    assert.equal(env.SLATEBOX_SIGNUP, undefined)
    assert.ok(warnings.some(warning => /predates the phone app setting, so it is left out: the phone app cannot sign in to it yet\. slatebox upgrade/.test(warning)))
    assert.ok(warnings.some(warning => /predates invite-only sign-up, so it is left out: anyone who can reach it can create an account until then/.test(warning)))
  }
  // Before the image is read: written, and checked once it is here.
  const deferred = settingsFor(answers({ 'team-address': 'acme' }), OLD, { deferred: true })
  assert.equal(deferred.env.SLATEBOX_MOBILE, 'on')
  assert.ok(deferred.unchecked.includes('the phone app setting'))
})

test('the review says who can reach it, with the approved Cloudflare disclosure', () => {
  assert.equal(CLOUDFLARE_DISCLOSURE, 'HTTPS ends at Cloudflare; your slates, files and database stay on your server.')
  assert.deepEqual(reachLines(answers({ 'team-address': 'acme' })), [
    `Reachable from: the internet at https://acme.slatebox.team through Cloudflare. ${CLOUDFLARE_DISCLOSURE}`,
    'Phone app: on.',
    'Sign-up: invite only.',
  ])
  const { notes } = settingsFor(answers({ 'team-address': 'acme' }), NEW)
  assert.ok(notes.includes(reachLines(answers({ 'team-address': 'acme' })).join(' ')))
  // Nothing about phones for an address they cannot use.
  assert.ok(!settingsFor(answers({ local: true }), NEW).notes.some(note => /Phone app/.test(note)))
})

function scriptedPrompt(script) {
  const asked = []
  const next = (kind, question, options) => { asked.push({ kind, question, options }); return script.shift() }
  return { asked, text: async (q, o) => next('text', q, o), choose: async (q, o, x) => next('choose', q, { choices: o, ...x }), confirm: async (q, o) => next('confirm', q, o) }
}

test('the wizard asks about the phone app and sign-up for a team address, defaults on and invite, and closes the console without asking', async () => {
  const prompt = scriptedPrompt([true, false, true, 'invite', 'off', 'small', ''])
  const ctx = { prompt, stderr: { write: () => {} }, freePort: 7070, fetch: async () => ({ ok: false }) }
  const result = await interview(ctx, { target: 'local', address: { team: 'acme' }, adminEmail: 'o@example.com', ai: { mode: 'none' } })
  const questions = prompt.asked.map(item => item.question)
  assert.ok(!questions.some(question => /admin console/.test(question)), 'no console question on an internet address')
  assert.equal(result.sso.adminConsole, 'closed')
  const phone = prompt.asked.find(item => /phone app/.test(item.question))
  assert.equal(phone.options.default, true)
  const signup = prompt.asked.find(item => item.question === 'Who can create an account?')
  assert.equal(signup.options.default, 'invite')
  assert.match(signup.options.choices[0].label, /Invited people only \(recommended\)/)
  assert.equal(result.mobile, 'on')
  assert.equal(result.signup, 'invite')
})

test('the wizard asks nothing about phones for this computer only', async () => {
  const prompt = scriptedPrompt([false, 'off', 'small', ''])
  const ctx = { prompt, stderr: { write: () => {} }, freePort: 7070, fetch: async () => ({ ok: false }) }
  const result = await interview(ctx, { target: 'local', address: { port: 7070 }, adminEmail: 'o@example.com', ai: { mode: 'none' } })
  assert.ok(!prompt.asked.some(item => /phone|create an account/.test(item.question)))
  assert.equal(result.mobile, undefined)
})

const reply = (status, body, headers = {}) => ({
  status, ok: status >= 200 && status < 300,
  headers: { get: name => headers[name.toLowerCase()] ?? null },
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
})

test('the outside check names the likely cause of each failure', async () => {
  const at = response => ({ fetch: async () => (response instanceof Error ? Promise.reject(response) : response) })
  const url = 'https://acme.slatebox.team'
  assert.deepEqual(await probeAddress(at(reply(200, { issuer: url }, { 'content-type': 'application/json' })), url), { ok: true })
  const cases = [
    [reply(530, 'error code: 1033'), /tunnel is not connected/],
    [reply(200, 'Error 1033 ... error code: 1033', { 'content-type': 'text/plain' }), /tunnel is not connected/],
    [reply(421, 'wrong address'), /421.*host header must be acme\.slatebox\.team/],
    [reply(502, 'bad gateway'), /service must be http:\/\/localhost:7070/],
    [reply(302, '', { location: 'https://acme.cloudflareaccess.com/cdn-cgi/access/login' }), /Cloudflare Access is in front/],
    [reply(200, '<!doctype html><title>Sign in</title>', { 'content-type': 'text/html' }), /web page instead/],
    [reply(200, { issuer: 'https://other.example.com' }, { 'content-type': 'application/json' }), /answers as https:\/\/other\.example\.com.*SLATEBOX_URL/],
    [Object.assign(new Error('fetch failed'), { cause: { code: 'ENOTFOUND' } }), /does not answer from here \(ENOTFOUND\)/],
  ]
  for (const [response, problem] of cases) {
    const result = await probeAddress(at(response), url)
    assert.equal(result.ok, false)
    assert.match(result.problem, problem)
  }
})

function fakeCtx(extra = {}) {
  const said = []
  const steps = []
  const events = []
  return {
    said, steps, events, tty: true, json: false, agentMode: false, env: { LANG: 'en_US.UTF-8' }, platform: 'linux',
    out: { say: line => said.push(line), step: (id, status, text) => steps.push({ id, status, text }), event: event => events.push(event) },
    fetch: async () => reply(200, { issuer: 'https://acme.slatebox.team' }, { 'content-type': 'application/json' }),
    ...extra,
  }
}

test('after an install on a team address: the outside check, then the pairing page and its QR code', async () => {
  const ctx = fakeCtx()
  const lines = await phoneLines(ctx, answers({ 'team-address': 'acme' }))
  assert.deepEqual(ctx.steps, [{ id: 'phones', status: 'ok', text: 'https://acme.slatebox.team answers as this Slatebox from outside' }])
  assert.equal(pairingUrl('https://acme.slatebox.team'), 'https://acme.slatebox.team/mobile')
  assert.ok(lines.includes('Phone app: on. Scan this on a phone, or open https://acme.slatebox.team/mobile'))
  assert.ok(lines.length > 10, 'a QR code is drawn at a terminal')
  assert.equal(lines.at(-1), 'Sign-up: invite only (admins invite from the Team page).')
  // --json or an agent: no QR, and a failed check is a warning, never a failure.
  const quiet = fakeCtx({ json: true, fetch: async () => reply(530, 'error code: 1033') })
  const plain = await phoneLines(quiet, answers({ 'team-address': 'acme' }))
  assert.equal(quiet.steps[0].status, 'warn')
  assert.equal(plain.length, 3)
  assert.deepEqual(await phoneLines(fakeCtx(), answers({ local: true })), [])
  // An image from before phones: no pairing page to point at.
  const old = await phoneLines(fakeCtx({ imageCaps: OLD }), answers({ 'team-address': 'acme' }))
  assert.deepEqual(old, ['', 'Phone app: this image predates it. slatebox upgrade gets one that has it.'])
})

test('slatebox phones: status, qr, and on/off through the change path', async () => {
  const record = { ...answers({ 'team-address': 'acme' }), state: 'installed' }
  const ctx = fakeCtx()
  assert.equal(await phonesCommand(ctx, record, 'status', { reapply: () => assert.fail('status changes nothing') }), 0)
  assert.deepEqual(ctx.events[0], { event: 'done', name: 'slatebox', address: 'https://acme.slatebox.team', mobile: 'on', signup: 'invite', pairing: 'https://acme.slatebox.team/mobile' })
  const qr = fakeCtx()
  await phonesCommand(qr, record, 'qr', { reapply: () => assert.fail() })
  assert.equal(qr.said[0], 'Scan this on a phone, or open https://acme.slatebox.team/mobile')
  const applied = []
  const off = fakeCtx()
  await phonesCommand(off, record, 'off', { reapply: async (_ctx, changed) => { applied.push(changed.mobile); return { address: changed.address.url, name: changed.name } } })
  assert.deepEqual(applied, ['off'])
  assert.match(off.said[0], /signed-in phones stop working at their next request/)
  const local = { ...answers({ local: true }), state: 'installed' }
  await assert.rejects(phonesCommand(fakeCtx(), local, 'on', { reapply: () => assert.fail() }), /phones need https and a public name/)
  await assert.rejects(phonesCommand(fakeCtx(), record, 'maybe', { reapply: () => assert.fail() }), /Usage: slatebox phones/)
})
