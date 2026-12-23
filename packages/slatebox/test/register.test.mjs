// Registration: opt-in only, consent from the command line only, the exact fields sent, the local
// file and the server's record, removal, and the update an upgrade sends.
import assert from 'node:assert/strict'
import { rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { PassThrough } from 'node:stream'
import { test } from 'node:test'
import { main, parseFlags } from '../src/cli.mjs'
import { writeRecord } from '../src/record.mjs'
import {
  REGISTRATIONS_PATH, SERVER_ROW, WHAT_IS_SENT, readRegistration, refreshAfterUpgrade, registrationChoice, registrationFields, registrationStep, sizeBucket,
} from '../src/register.mjs'
import { AGENT_PROMPT } from '../src/agent-prompt.mjs'
import { LEGACY_SETTINGS } from '../src/ai/settings-adapter.mjs'
import { FakeDocker, cli, sandbox } from './fakes.mjs'
import { tempDir } from './temp-dir.mjs'

const TOKEN = 'R'.repeat(43)

function cloud({ status = 201, removed = false } = {}) {
  const calls = []
  const fetch = async (url, init) => {
    calls.push({ url, method: init.method, headers: init.headers, body: init.body ? JSON.parse(init.body) : undefined })
    if (init.method === 'POST') return { status, text: async () => JSON.stringify(status === 201 ? { installId: calls.at(-1).body.installId, registered: true, removeToken: TOKEN, removeUrl: `https://app.slatebox.com/installs/remove/${calls.at(-1).body.installId}?t=${TOKEN}` } : { error: { code: 'x', message: 'Refused.' } }) }
    if (init.method === 'PUT') return removed ? { status: 404, text: async () => '{}' } : { status: 200, text: async () => '{"registered":true}' }
    if (init.method === 'DELETE') return { status: 204, text: async () => '' }
    return { status: 500, text: async () => '' }
  }
  return { calls, fetch }
}

// The server's systemSettings row, as the in-container script would keep it.
function server() {
  let row = null
  const scripts = []
  const exec = async (_ctx, _record, script) => {
    scripts.push(script)
    const op = JSON.parse(/const op = (.*)\n/.exec(script)[1])
    if (op.read) return { code: 0, stdout: `${JSON.stringify(row ? { state: row.state, installId: row.installId || null, removeToken: row.removeToken || null, cloud: row.cloud || null, removedAtCloud: row.removedAtCloud === true } : null)}\n`, stderr: '' }
    if (op.set) row = { _id: SERVER_ROW, ...op.set }
    if (op.removed) row = { _id: SERVER_ROW, state: 'removed', removedAtCloud: true }
    return { code: 0, stdout: '{"ok":true}\n', stderr: '' }
  }
  return { exec, scripts, get row() { return row }, set row(value) { row = value } }
}

function setup({ target = 'local', size = { memory: '2Gi', cpu: '2', storage: '20Gi' } } = {}) {
  const home = tempDir('sbx-register-')
  const record = { name: 'slatebox', target, size, address: { url: 'http://localhost:7070' }, state: 'installed' }
  writeRecord(home, record)
  return { home, record }
}

async function run(argv, { home, fetch, exec, env = {}, tty = false }) {
  const stdout = new PassThrough()
  const stderr = new PassThrough()
  let out = ''
  let err = ''
  stdout.on('data', (c) => { out += c })
  stderr.on('data', (c) => { err += c })
  const stdin = new PassThrough()
  if (tty) { stdin.isTTY = true; stderr.isTTY = true }
  const code = await main([...argv, '--home', home], { env: { HOME: home, ...env }, stdin, stdout, stderr, fetch, registrationExec: exec, platform: 'linux', portFree: async () => true, arch: 'x64' })
  return { code, out, err }
}

test('consent comes from the command line only: --register, never the environment, an answers file, --yes or an agent', () => {
  const base = { cliFlags: {}, argv: [], interactive: true, yes: false, json: false, agentMode: false }
  assert.deepEqual(registrationChoice(base), { mode: 'ask' })
  assert.equal(registrationChoice({ ...base, yes: true }).mode, 'skip')
  assert.equal(registrationChoice({ ...base, json: true }).mode, 'skip')
  assert.equal(registrationChoice({ ...base, agentMode: true }).mode, 'skip')
  assert.equal(registrationChoice({ ...base, interactive: false }).mode, 'skip')
  assert.deepEqual(registrationChoice({ ...base, interactive: false, cliFlags: { register: 'Ops@Example.com', 'register-company': ' Acme ' } }), { mode: 'register', email: 'ops@example.com', company: 'Acme' })
  // The flags as the command line's own parser reads them.
  const typed = (argv) => ({ ...base, cliFlags: parseFlags(argv).values, argv })
  assert.deepEqual(registrationChoice(typed(['install', '--no-register'])), { mode: 'skip', why: 'no-register' })
  assert.throws(() => registrationChoice(typed(['install', '--no-register', '--register', 'a@b.co'])), /cannot go with/)
  assert.throws(() => registrationChoice(typed(['install', '--register', 'a@b.co', '--no-register'])), /cannot go with/)
  assert.throws(() => registrationChoice(typed(['install', '--no-register', '--register-company', 'Acme'])), /cannot go with/)
  assert.equal(parseFlags(['install', '--', '--no-register']).values.noRegister, undefined, 'after a lone -- it is not a flag')
  assert.throws(() => registrationChoice({ ...base, cliFlags: { 'register-company': 'Acme' } }), /goes with --register/)
  assert.throws(() => registrationChoice({ ...base, cliFlags: { register: 'nope' } }), /--register: Enter an email/)
})

test('the fields sent: exactly these, and nothing about the server, its address or its slates', () => {
  const fields = registrationFields({ version: '0.4.0', platform: 'darwin', arch: 'arm64' }, { email: 'a@b.co', company: 'Acme', target: 'ssh', size: { memory: '4Gi', cpu: '4', storage: '50Gi' }, installId: 'id' })
  assert.deepEqual(fields, { installId: 'id', email: 'a@b.co', company: 'Acme', version: '0.4.0', method: 'ssh', os: 'darwin', arch: 'arm64', teamSize: 'large' })
  assert.equal(registrationFields({ version: '0.4.0' }, { email: 'a@b.co', target: 'local', size: 'small', installId: 'id' }).company, undefined)
  assert.equal(sizeBucket({ memory: '3Gi', cpu: '2' }), 'custom')
  assert.equal(sizeBucket('team'), 'team')
  assert.match(WHAT_IS_SENT, /random install id/)
})

test('slatebox register <email>: one POST to Slatebox Cloud, the token kept 0600 here and on the server', async () => {
  const { home } = setup()
  const c = cloud()
  const s = server()
  const result = await run(['register', 'Ops@Example.com', '--register-company', 'Acme'], { home, fetch: c.fetch, exec: s.exec })
  assert.equal(result.code, 0, result.err)
  assert.equal(c.calls.length, 1)
  assert.equal(c.calls[0].url, `https://app.slatebox.com${REGISTRATIONS_PATH}`)
  assert.equal(c.calls[0].method, 'POST')
  assert.deepEqual(Object.keys(c.calls[0].body).sort(), ['arch', 'company', 'email', 'installId', 'method', 'os', 'teamSize', 'version'])
  assert.equal(c.calls[0].body.email, 'ops@example.com')
  assert.equal(c.calls[0].body.teamSize, 'team')
  assert.equal(c.calls[0].body.os, 'linux')
  assert.match(c.calls[0].body.installId, /^[0-9a-f-]{36}$/)
  assert.equal(c.calls[0].headers.authorization, undefined)
  const saved = readRegistration(home, 'slatebox')
  assert.equal(saved.removeToken, TOKEN)
  assert.equal(statSync(join(home, 'installs', 'slatebox', 'registration.json')).mode & 0o777, 0o600)
  assert.equal(s.row.state, 'registered')
  assert.equal(s.row.email, 'ops@example.com')
  assert.equal(s.row.removeToken, TOKEN)
  assert.ok(!s.scripts[0].includes('process.argv'), 'the values travel in the script on standard input, not in arguments')
  assert.match(result.out, /Registered ops@example\.com/)

  const again = await run(['register', 'other@example.com'], { home, fetch: c.fetch, exec: s.exec })
  assert.equal(again.code, 4)
  assert.match(again.err, /Already registered/)
})

test('SLATEBOX_INSTALL_REGISTER in the environment registers nothing', async () => {
  const { home } = setup()
  const c = cloud()
  const s = server()
  const result = await run(['register'], { home, fetch: c.fetch, exec: s.exec, env: { SLATEBOX_INSTALL_REGISTER: 'ops@example.com' } })
  assert.equal(result.code, 0)
  assert.equal(c.calls.length, 0)
  assert.match(result.out, /Not registered/)
})

test('slatebox register --off: DELETE with the token, the file gone, the server row marked removed', async () => {
  const { home } = setup()
  const c = cloud()
  const s = server()
  await run(['register', 'ops@example.com'], { home, fetch: c.fetch, exec: s.exec })
  const off = await run(['register', '--off'], { home, fetch: c.fetch, exec: s.exec })
  assert.equal(off.code, 0, off.err)
  const del = c.calls.at(-1)
  assert.equal(del.method, 'DELETE')
  assert.equal(del.headers.authorization, `Bearer ${TOKEN}`)
  assert.match(del.url, new RegExp(`${REGISTRATIONS_PATH}/[0-9a-f-]{36}$`))
  assert.equal(readRegistration(home, 'slatebox'), null)
  assert.equal(s.row.state, 'removed')
  const twice = await run(['register', '--off'], { home, fetch: c.fetch, exec: s.exec })
  assert.equal(twice.code, 0)
  assert.match(twice.out, /not registered/)
})

test('after an upgrade: the new version once; removed in Admin › Registration means removed, not sent', async () => {
  const { home, record } = setup()
  const c = cloud()
  const s = server()
  await run(['register', 'ops@example.com'], { home, fetch: c.fetch, exec: s.exec })
  const ctx = { home, version: '0.5.0', fetch: c.fetch, registrationExec: s.exec, platform: 'linux', arch: 'x64', flags: {}, env: {} }
  assert.deepEqual(await refreshAfterUpgrade(ctx, record), { sent: true })
  const put = c.calls.at(-1)
  assert.equal(put.method, 'PUT')
  assert.equal(put.body.version, '0.5.0')
  assert.equal(put.body.email, undefined, 'an update sends no email')
  assert.equal(put.headers.authorization, `Bearer ${TOKEN}`)
  // the admin pressed Remove and the browser could not reach Slatebox Cloud
  s.row = { _id: SERVER_ROW, state: 'removed', installId: s.row.installId, removedAtCloud: false }
  assert.deepEqual(await refreshAfterUpgrade(ctx, record), { removed: true })
  assert.equal(c.calls.at(-1).method, 'DELETE')
  assert.equal(readRegistration(home, 'slatebox'), null)
  const count = c.calls.length
  assert.deepEqual(await refreshAfterUpgrade(ctx, record), { skipped: 'not registered' })
  assert.equal(c.calls.length, count, 'nothing is sent once removed')
})

test('removed at Slatebox Cloud (the email link): the upgrade forgets it and sends nothing again', async () => {
  const { home, record } = setup()
  const s = server()
  await run(['register', 'ops@example.com'], { home, fetch: cloud().fetch, exec: s.exec })
  const gone = cloud({ removed: true })
  const ctx = { home, version: '0.5.0', fetch: gone.fetch, registrationExec: s.exec, flags: {}, env: {} }
  assert.deepEqual(await refreshAfterUpgrade(ctx, record), { removed: true })
  assert.equal(readRegistration(home, 'slatebox'), null)
  assert.equal(s.row.state, 'removed')
})

test('the step at the end of an install: skipped with --yes, an agent or nobody to ask; asked at a terminal; never fails the install', async () => {
  const { home, record } = setup()
  const c = cloud({ status: 503 })
  const s = server()
  const said = []
  const out = { say: (t) => said.push(t), event: () => {}, step: () => {} }
  const base = { home, version: '0.4.0', fetch: c.fetch, registrationExec: s.exec, out, flags: {}, env: {}, cliFlags: {}, argv: [] }
  const done = { name: 'slatebox', target: 'local' }
  assert.deepEqual(await registrationStep({ ...base, interactive: true, yes: true }, done, record), { skipped: 'nobody-asked' })
  assert.deepEqual(await registrationStep({ ...base, interactive: true, agentMode: true }, done, record), { skipped: 'nobody-asked' })
  assert.deepEqual(await registrationStep({ ...base }, { ...done, target: 'export' }, record), { skipped: 'nothing installed' })
  assert.equal(c.calls.length, 0)
  // a person presses Enter: nothing sent
  const enter = { text: async () => '' }
  assert.deepEqual(await registrationStep({ ...base, interactive: true, prompt: enter }, done, record), { skipped: 'declined' })
  assert.equal(c.calls.length, 0)
  assert.ok(said.some((t) => /Enter skips|optional/i.test(t)) || said.some((t) => /Not registered/.test(t)))
  // a person types an email, and Slatebox Cloud is down: a warning, the install still done
  const typed = { text: async (q) => (/Email/.test(q) ? 'ops@example.com' : '') }
  const result = await registrationStep({ ...base, interactive: true, prompt: typed }, done, record)
  assert.equal(result.ok, false)
  assert.equal(c.calls.length, 1)
  assert.ok(said.some((t) => /Not registered: Refused\./.test(t)))
  assert.equal(readRegistration(home, 'slatebox'), null)
})

test('the agent brief says to ask the person, and never to register from a file or the environment', () => {
  assert.match(AGENT_PROMPT, /Only if they\s+say yes, add `--register <their email>`/)
  assert.match(AGENT_PROMPT, /--no-register/)
  assert.match(AGENT_PROMPT, /never register\s+with an address they did not give you/)
})

test('help lists the register command and its flags', async () => {
  const { home } = setup()
  const help = await run(['help'], { home })
  assert.match(help.out, /slatebox register \[<email>/)
  assert.match(help.out, /--register <email>/)
  assert.match(help.out, /--no-register/)
})

test('--no-register on the real command line: the plan runs, nothing is asked or sent; with --register it is a usage error', async () => {
  // Docker is a stand-in, so the plan never depends on this computer.
  const docker = new FakeDocker({ settings: LEGACY_SETTINGS })
  docker.addImage('slatebox-test:0.2.0')
  const home = sandbox()
  const sent = []
  const fetch = async (url, init) => { sent.push({ url, init }); return { ok: true, status: 200, json: async () => ({}), text: async () => '{}' } }
  const args = ['--image', 'slatebox-test:0.2.0', '--ai', 'none', '--backups', 'off', '--port', '17481', '--json']
  const plan = await cli(['install', '--no-register', '--dry-run', ...args], { run: docker.run, home, fetch })
  assert.equal(plan.code, 0, plan.stderr + plan.stdout.slice(0, 400))
  assert.doesNotMatch(plan.stderr + plan.stdout, /Unknown option/)
  assert.ok(plan.events.some((e) => e.event === 'plan'))
  assert.equal(sent.filter((c) => String(c.url).includes(REGISTRATIONS_PATH)).length, 0, 'nothing sent')
  const both = await cli(['install', '--no-register', '--register', 'a@b.co', '--dry-run', ...args], { run: docker.run, home, fetch })
  assert.equal(both.code, 2)
  assert.match(both.stderr + both.stdout, /--no-register cannot go with --register/)
  assert.equal(sent.filter((c) => String(c.url).includes(REGISTRATIONS_PATH)).length, 0)
})

test('a removal waiting on the server is finished at the next upgrade even when this computer has no registration file', async () => {
  const { home, record } = setup()
  const c = cloud()
  const s = server()
  await run(['register', 'ops@example.com'], { home, fetch: c.fetch, exec: s.exec })
  const installId = s.row.installId
  // Admin › Registration pressed Remove, Slatebox Cloud was not reachable, and this computer's file is gone.
  s.row = { _id: SERVER_ROW, state: 'removed', installId, cloud: s.row.cloud, removeToken: TOKEN, removedAtCloud: false }
  rmSync(join(home, 'installs', 'slatebox', 'registration.json'), { force: true })
  assert.equal(readRegistration(home, 'slatebox'), null)
  const before = c.calls.length
  const ctx = { home, version: '0.5.0', fetch: c.fetch, registrationExec: s.exec, platform: 'linux', arch: 'x64', flags: {}, env: {} }
  assert.deepEqual(await refreshAfterUpgrade(ctx, record), { removed: true })
  const sent = c.calls.slice(before)
  assert.equal(sent.length, 1)
  assert.equal(sent[0].method, 'DELETE')
  assert.match(sent[0].url, new RegExp(`${REGISTRATIONS_PATH}/${installId}$`))
  assert.equal(sent[0].headers.authorization, `Bearer ${TOKEN}`)
  assert.equal(s.row.removedAtCloud, true)
  // Done: the next upgrade sends nothing.
  assert.deepEqual(await refreshAfterUpgrade(ctx, record), { skipped: 'not registered' })
  assert.equal(c.calls.length, before + 1)
})

test('an upgrade always sends the company, empty when there is none, so a cleared company is cleared at Slatebox', async () => {
  const { home, record } = setup()
  const c = cloud()
  const s = server()
  await run(['register', 'ops@example.com'], { home, fetch: c.fetch, exec: s.exec })
  const ctx = { home, version: '0.5.0', fetch: c.fetch, registrationExec: s.exec, platform: 'linux', arch: 'x64', flags: {}, env: {} }
  await refreshAfterUpgrade(ctx, record)
  assert.equal(c.calls.at(-1).method, 'PUT')
  assert.equal(c.calls.at(-1).body.company, '')
})
