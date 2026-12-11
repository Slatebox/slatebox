// The anonymous install count: the exact fields sent, every way to turn it off (--no-telemetry,
// SLATEBOX_TELEMETRY=0, DO_NOT_TRACK=1, the answers file, a development copy), the plan's one line,
// the container told when it is off, and that a slow, broken or refusing Slatebox Cloud never
// changes how an install or an upgrade ends.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { LEGACY_SETTINGS } from '../src/ai/settings-adapter.mjs'
import { parseEnvFile } from '../src/secrets.mjs'
import { parse } from '../src/yaml.mjs'
import { parseFlags } from '../src/cli.mjs'
import { collect, resolveAnswers } from '../src/answers.mjs'
import { settingsFor } from '../src/render/settings.mjs'
import { PINNED_TAG, DEFAULT_IMAGE } from '../src/image.mjs'
import {
  PING_PATH, TELEMETRY_FILE, TELEMETRY_LINE, TELEMETRY_OFF_LINE, envSaysOff, fromNpm, pingBody, planLine, slateboxVersionOf, stepName, telemetryChoice,
} from '../src/telemetry.mjs'
import { cli, FakeDocker, sandbox } from './fakes.mjs'

const IMAGE = 'slatebox-test:1'
const BASE = ['--image', IMAGE, '--ai', 'none', '--port', '17531', '--backups', 'off']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
// An image that takes the install count's settings.
const NEW_SETTINGS = [...LEGACY_SETTINGS, 'SLATEBOX_TELEMETRY', 'SLATEBOX_INSTALL_METHOD']

function setup(options = {}) {
  const docker = new FakeDocker({ settings: NEW_SETTINGS, ...options })
  docker.addImage(IMAGE)
  return { docker, home: sandbox() }
}

/** Slatebox Cloud's ping route, and every other call answered as the fakes do. */
function cloud({ answer = async () => ({ ok: true, status: 204, text: async () => '' }) } = {}) {
  const pings = []
  const fetch = async (url, init = {}) => {
    if (String(url).endsWith(PING_PATH)) {
      pings.push({ url: String(url), init, body: JSON.parse(init.body) })
      return answer(url, init)
    }
    return { ok: true, status: 200, json: async () => ({ ok: true }), text: async () => '{}' }
  }
  return { pings, fetch }
}

// As npx runs it (from a node_modules folder).
const NPM = { fromNpm: true, telemetryFlush: 2000 }

test('the choice: on from npm; off with --no-telemetry, SLATEBOX_TELEMETRY=0, DO_NOT_TRACK=1, an answers file, or a development copy', () => {
  const flags = (argv) => parseFlags(argv).values
  const base = { env: {}, cliFlags: {}, fromNpm: true }
  assert.deepEqual(telemetryChoice(base), { on: true, why: null, shown: true })
  assert.deepEqual(telemetryChoice({ ...base, cliFlags: flags(['install', '--no-telemetry']) }), { on: false, why: 'flag', shown: true })
  for (const value of ['0', 'off', 'false', 'no', 'OFF']) assert.equal(telemetryChoice({ ...base, env: { SLATEBOX_TELEMETRY: value } }).why, 'env', value)
  for (const value of ['1', 'true', 'yes']) assert.equal(telemetryChoice({ ...base, env: { DO_NOT_TRACK: value } }).on, false, value)
  for (const value of ['', '0', 'false']) assert.equal(telemetryChoice({ ...base, env: { DO_NOT_TRACK: value } }).on, true, `DO_NOT_TRACK=${value} is not a no`)
  assert.equal(telemetryChoice(base, { telemetry: 'off' }).why, 'answers')
  // --telemetry on the command line turns an install's recorded "off" back on, but never past the environment.
  assert.equal(telemetryChoice({ ...base, cliFlags: flags(['install', '--telemetry']) }, { telemetry: 'off' }).on, true)
  assert.equal(telemetryChoice({ ...base, env: { DO_NOT_TRACK: '1' }, cliFlags: flags(['install', '--telemetry']) }).on, false)
  // A git checkout (this test run) sends nothing and says nothing, unless SLATEBOX_TELEMETRY=1 asks.
  assert.deepEqual(telemetryChoice({ ...base, fromNpm: false }), { on: false, why: 'development', shown: false })
  assert.equal(telemetryChoice({ ...base, fromNpm: false, env: { SLATEBOX_TELEMETRY: '1' } }).on, true)
  assert.equal(fromNpm('/home/a/.npm/_npx/abc/node_modules/slatebox/src/telemetry.mjs'), true)
  assert.equal(fromNpm('/home/a/src/slatebox/packages/slatebox/src/telemetry.mjs'), false)
  assert.equal(fromNpm(), false, 'this copy is a checkout')
  assert.equal(envSaysOff({}), false)
  assert.equal(planLine({ on: true, shown: true }), TELEMETRY_LINE)
  assert.equal(planLine({ on: false, shown: true }), TELEMETRY_OFF_LINE)
  assert.equal(planLine({ on: false, shown: false }), null)
  assert.equal(TELEMETRY_LINE, 'Sends an anonymous install count (version, OS, a random id). Turn off: --no-telemetry.')
})

test('the payload: exactly these fields, a failure names only its step', () => {
  const installId = '0b6c3a5e-3f0e-4d7a-9c39-1f2b3c4d5e6f'
  const started = pingBody({ event: 'install_started', version: '2.17.12', installerVersion: '0.5.7', installId, platform: 'darwin', arch: 'arm64' })
  assert.deepEqual(started, { event: 'install_started', version: '2.17.12', installerVersion: '0.5.7', method: 'npx', os: 'darwin', arch: 'arm64', installId })
  const failed = pingBody({ event: 'install_completed', version: '2.17.12', installerVersion: '0.5.7', installId, platform: 'linux', arch: 'x64', outcome: 'fail', step: 'Health Check!' })
  assert.deepEqual(Object.keys(failed), ['event', 'version', 'installerVersion', 'method', 'os', 'arch', 'installId', 'outcome', 'step'])
  assert.equal(failed.step, 'health-check')
  const ok = pingBody({ event: 'upgrade_completed', version: 'not a version!', installerVersion: '0.5.7', installId, outcome: 'ok', step: 'ignored' })
  assert.equal(ok.outcome, 'ok')
  assert.equal(ok.step, undefined, 'a step only with a failure')
  assert.equal(ok.version, 'custom')
  assert.equal(stepName(''), 'unknown')
  assert.equal(stepName('42-pull'), 'pull')
  assert.equal(slateboxVersionOf(DEFAULT_IMAGE), PINNED_TAG)
  assert.equal(slateboxVersionOf('ghcr.io/slatebox/slatebox:2.18.0'), '2.18.0')
  assert.equal(slateboxVersionOf('ghcr.io/slatebox/slatebox:v2.18.1'), '2.18.1')
  assert.equal(slateboxVersionOf('slatebox:local'), 'custom')
  assert.equal(slateboxVersionOf('registry.example.com:5000/me/slatebox@sha256:' + 'a'.repeat(64)), 'custom')
})

test('an install from npm: the plan says it, then install_previewed, install_started and install_completed with one random id, and nothing else', async () => {
  const { docker, home } = setup()
  const { pings, fetch } = cloud()
  const result = await cli(['install', ...BASE, '--yes'], { run: docker.run, home, fetch, io: NPM })
  assert.equal(result.code, 0, result.stderr)
  assert.match(result.stdout, /Privacy:\s+Sends an anonymous install count \(version, OS, a random id\)\. Turn off: --no-telemetry\./)
  assert.deepEqual(pings.map(p => p.body.event), ['install_previewed', 'install_started', 'install_completed'])
  const [previewed, started, completed] = pings.map(p => p.body)
  assert.match(started.installId, UUID)
  assert.equal(previewed.installId, started.installId, 'the plan shown and the install started name the same install')
  assert.equal(completed.installId, started.installId)
  assert.equal(completed.outcome, 'ok')
  assert.equal(previewed.outcome, undefined)
  for (const body of [previewed, started, completed]) {
    assert.equal(body.method, 'npx')
    assert.equal(body.installerVersion, JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version)
    for (const key of Object.keys(body)) assert.ok(['event', 'version', 'installerVersion', 'method', 'os', 'arch', 'installId', 'outcome', 'step'].includes(key), key)
    assert.ok(!JSON.stringify(body).includes(home), 'no path, host or name')
  }
  assert.equal(pings[0].url, `https://app.slatebox.com${PING_PATH}`)
  assert.equal(pings[0].init.method, 'POST')
  assert.equal(pings[0].init.headers['content-type'], 'application/json')
  assert.ok(pings[0].init.signal, 'a short timeout')
  // The id is kept for this install (mode 0600), and the container is told how it was installed.
  const kept = JSON.parse(readFileSync(join(home, 'installs', 'slatebox', TELEMETRY_FILE), 'utf8'))
  assert.equal(kept.installId, started.installId)
  const env = parseEnvFile(readFileSync(join(home, 'installs', 'slatebox', 'slatebox.env'), 'utf8'))
  assert.equal(env.SLATEBOX_INSTALL_METHOD, 'npx')
  assert.equal(env.SLATEBOX_TELEMETRY, undefined, 'on is the image default')
  assert.equal(parse(readFileSync(join(home, 'installs', 'slatebox', 'install.yaml'), 'utf8')).telemetry, undefined)
  // The same answers again: nothing to change, nothing sent.
  const again = await cli(['install', '--image', IMAGE, '--yes'], { run: docker.run, home, fetch, io: NPM })
  assert.equal(again.code, 0, again.stderr)
  assert.equal(pings.length, 3)
})

test('--no-telemetry: nothing is sent, the plan says it is off, and the record and the container keep it off', async () => {
  const { docker, home } = setup()
  const { pings, fetch } = cloud()
  const result = await cli(['install', ...BASE, '--yes', '--no-telemetry'], { run: docker.run, home, fetch, io: NPM })
  assert.equal(result.code, 0, result.stderr)
  assert.deepEqual(pings, [])
  assert.match(result.stdout, /Privacy:\s+Off: this install sends no install count\./)
  assert.ok(!existsSync(join(home, 'installs', 'slatebox', TELEMETRY_FILE)), 'no id is made')
  const env = parseEnvFile(readFileSync(join(home, 'installs', 'slatebox', 'slatebox.env'), 'utf8'))
  assert.equal(env.SLATEBOX_TELEMETRY, 'off', 'the server sends no weekly ping either')
  assert.equal(parse(readFileSync(join(home, 'installs', 'slatebox', 'install.yaml'), 'utf8')).telemetry, 'off')
  // An upgrade of that install sends nothing either: the record remembers.
  docker.addImage('slatebox-test:2')
  const up = await cli(['upgrade', '--to', 'slatebox-test:2', '--yes'], { run: docker.run, home, fetch, io: NPM })
  assert.equal(up.code, 0, up.stderr)
  assert.deepEqual(pings, [])
})

test('SLATEBOX_TELEMETRY=0 and DO_NOT_TRACK=1 send nothing and turn the server\'s ping off; an older image is not given the settings', async () => {
  for (const env of [{ SLATEBOX_TELEMETRY: '0' }, { DO_NOT_TRACK: '1' }]) {
    const { docker, home } = setup()
    const { pings, fetch } = cloud()
    const result = await cli(['install', ...BASE, '--yes'], { run: docker.run, home, fetch, env, io: NPM })
    assert.equal(result.code, 0, result.stderr)
    assert.deepEqual(pings, [], JSON.stringify(env))
    assert.equal(parseEnvFile(readFileSync(join(home, 'installs', 'slatebox', 'slatebox.env'), 'utf8')).SLATEBOX_TELEMETRY, 'off')
  }
  // An image from before the install count refuses settings it does not know: they are left out.
  const { docker, home } = setup({ settings: LEGACY_SETTINGS })
  const result = await cli(['install', ...BASE, '--yes', '--no-telemetry'], { run: docker.run, home, fetch: cloud().fetch, io: NPM })
  assert.equal(result.code, 0, result.stderr)
  const env = parseEnvFile(readFileSync(join(home, 'installs', 'slatebox', 'slatebox.env'), 'utf8'))
  assert.equal(env.SLATEBOX_TELEMETRY, undefined)
  assert.equal(env.SLATEBOX_INSTALL_METHOD, undefined)
})

test('an answers file may turn it off; the settings and the record follow the answers', () => {
  const resolved = resolveAnswers(collect({ file: { telemetry: 'off' } }), { freePort: 7070 })
  assert.equal(resolved.answers.telemetry, 'off')
  assert.equal(resolveAnswers(collect({ file: { telemetry: 'on' } }), { freePort: 7070 }).answers.telemetry, undefined, 'on is not recorded')
  assert.equal(resolveAnswers(collect({ file: { telemetry: 'maybe' } }), { freePort: 7070 }).errors[0].field, 'telemetry')
  // The environment wins over a file that says on.
  assert.equal(resolveAnswers(collect({ file: { telemetry: 'on' }, env: { DO_NOT_TRACK: '1' } }), { freePort: 7070 }).answers.telemetry, 'off')
  const caps = { settings: NEW_SETTINGS }
  assert.equal(settingsFor(resolved.answers, caps).env.SLATEBOX_TELEMETRY, 'off')
  const compose = resolveAnswers(collect({ flags: { target: 'export', format: 'compose', out: '/tmp/x' } }), { freePort: 7070 }).answers
  assert.equal(settingsFor(compose, caps).env.SLATEBOX_INSTALL_METHOD, 'compose')
})

test('a development copy (a checkout, these tests) sends nothing and the plan says nothing about it', async () => {
  const { docker, home } = setup()
  const { pings, fetch } = cloud()
  const result = await cli(['install', ...BASE, '--yes'], { run: docker.run, home, fetch })
  assert.equal(result.code, 0, result.stderr)
  assert.deepEqual(pings, [])
  assert.doesNotMatch(result.stdout, /Privacy:/)
  assert.ok(!existsSync(join(home, 'installs', 'slatebox', TELEMETRY_FILE)))
  // The server it installed sends no weekly ping either: recorded off, and the container told.
  const env = parseEnvFile(readFileSync(join(home, 'installs', 'slatebox', 'slatebox.env'), 'utf8'))
  assert.equal(env.SLATEBOX_TELEMETRY, 'off')
  assert.equal(parse(readFileSync(join(home, 'installs', 'slatebox', 'install.yaml'), 'utf8')).telemetry, 'off')
})

test('an export says the line too: the installer sends nothing, but the server its files start sends the weekly ping', async () => {
  const { docker, home } = setup()
  const { pings, fetch } = cloud()
  const out = join(home, 'export-out')
  const result = await cli(['install', 'export', '--format', 'compose', '--out', out, '--image', IMAGE, '--ai', 'none', '--backups', 'off', '--yes'], { run: docker.run, home, fetch, io: NPM })
  assert.equal(result.code, 0, result.stderr)
  assert.match(result.stdout, /Privacy:\s+Sends an anonymous install count/)
  assert.deepEqual(pings, [], 'an export sends nothing itself')
  const off = await cli(['install', 'export', '--format', 'compose', '--out', join(home, 'export-off'), '--image', IMAGE, '--ai', 'none', '--backups', 'off', '--yes', '--no-telemetry'], { run: docker.run, home, fetch, io: NPM })
  assert.equal(off.code, 0, off.stderr)
  assert.match(off.stdout, /Privacy:\s+Off: this install sends no install count\./)
  assert.deepEqual(pings, [])
  assert.equal(parseEnvFile(readFileSync(join(home, 'export-out', 'slatebox.env'), 'utf8')).SLATEBOX_INSTALL_METHOD, 'compose')
  assert.equal(parseEnvFile(readFileSync(join(home, 'export-out', 'slatebox.env'), 'utf8')).SLATEBOX_TELEMETRY, undefined)
  assert.equal(parseEnvFile(readFileSync(join(home, 'export-off', 'slatebox.env'), 'utf8')).SLATEBOX_TELEMETRY, 'off', 'the exported server is told')
})

test('a plan shown and not approved: install_previewed only, and nothing is written', async () => {
  const { docker, home } = setup()
  const { pings, fetch } = cloud()
  // no --yes and no terminal: the run stops at the plan (it needs a person's yes), as someone who looked and quit
  const result = await cli(['install', ...BASE, '--json'], { run: docker.run, home, fetch, io: NPM })
  assert.notEqual(result.code, 0)
  assert.deepEqual(pings.map(p => p.body.event), ['install_previewed'])
  assert.match(pings[0].body.installId, UUID)
  for (const key of Object.keys(pings[0].body)) assert.ok(['event', 'version', 'installerVersion', 'method', 'os', 'arch', 'installId'].includes(key), key)
  assert.equal(existsSync(join(home, 'installs', 'slatebox', TELEMETRY_FILE)), false, 'the id is kept only once a plan is approved')
})

test('a plan only (--dry-run) shows the line and sends nothing', async () => {
  const { docker, home } = setup()
  const { pings, fetch } = cloud()
  const result = await cli(['install', ...BASE, '--dry-run'], { run: docker.run, home, fetch, io: NPM })
  assert.equal(result.code, 0, result.stderr)
  assert.match(result.stdout, /Privacy:\s+Sends an anonymous install count/)
  assert.deepEqual(pings, [])
})

test('Slatebox Cloud that refuses, throws or never answers never changes the install: same exit code, done in time', async () => {
  const answers = {
    refuses: async () => ({ ok: false, status: 500, text: async () => '' }),
    throws: async () => { throw Object.assign(new Error('getaddrinfo ENOTFOUND'), { code: 'ENOTFOUND' }) },
    hangs: () => new Promise(() => {}),
  }
  for (const [name, answer] of Object.entries(answers)) {
    const { docker, home } = setup()
    const { pings, fetch } = cloud({ answer })
    const started = Date.now()
    const result = await cli(['install', ...BASE, '--yes', '--json'], { run: docker.run, home, fetch, io: { fromNpm: true, telemetryFlush: 300 } })
    assert.equal(result.code, 0, `${name}: ${result.stderr}`)
    assert.equal(result.events.at(-1).event, 'done', name)
    assert.equal(pings.length, 3, name)
    assert.ok(Date.now() - started < 10_000, `${name} took ${Date.now() - started} ms`)
    assert.ok(!result.events.some(event => event.event === 'error'), name)
  }
})

test('an install that fails says which step, and keeps its own exit code', async () => {
  const docker = new FakeDocker({ settings: NEW_SETTINGS, broken: [IMAGE] })
  docker.addImage(IMAGE)
  const home = sandbox()
  const { pings, fetch } = cloud()
  const result = await cli([...BASE, '--port', '17556', '--yes', '--json', '--health-timeout', '5'], { run: docker.run, home, fetch, io: NPM })
  assert.equal(result.code, 5, result.stderr)
  assert.deepEqual(pings.map(p => p.body.event), ['install_previewed', 'install_started', 'install_completed'])
  const failed = pings[2].body
  assert.equal(failed.outcome, 'fail')
  assert.match(failed.step, /^[a-z][a-z0-9-]{0,39}$/)
  const steps = result.events.filter(event => event.event === 'step')
  assert.ok(steps.some(step => step.id === failed.step), `the failing step ${failed.step} is one the run named`)
})

test('upgrade: upgrade_completed ok with the install\'s id; a failed upgrade says fail; nothing to change sends nothing', async () => {
  const { docker, home } = setup({ broken: ['slatebox-test:broken'] })
  const { pings, fetch } = cloud()
  assert.equal((await cli(['install', ...BASE, '--yes'], { run: docker.run, home, fetch, io: NPM })).code, 0)
  const id = pings[0].body.installId
  docker.addImage('slatebox-test:2')
  const up = await cli(['upgrade', '--to', 'slatebox-test:2', '--yes'], { run: docker.run, home, fetch, io: NPM })
  assert.equal(up.code, 0, up.stderr)
  assert.deepEqual(pings.slice(3).map(p => [p.body.event, p.body.outcome, p.body.installId]), [['upgrade_completed', 'ok', id]])
  const same = await cli(['upgrade', '--to', 'slatebox-test:2', '--yes'], { run: docker.run, home, fetch, io: NPM })
  assert.equal(same.code, 0, same.stderr)
  assert.equal(pings.length, 4, 'nothing to change: nothing sent')
  docker.addImage('slatebox-test:broken')
  const bad = await cli(['upgrade', '--to', 'slatebox-test:broken', '--yes', '--json'], { run: docker.run, home, fetch, io: NPM })
  assert.equal(bad.code, 5, bad.stderr)
  const last = pings.at(-1).body
  assert.deepEqual([last.event, last.outcome, last.installId], ['upgrade_completed', 'fail', id])
  assert.match(last.step, /^[a-z][a-z0-9-]{0,39}$/)
})

test('the help, the agent prompt and the README say what is sent and how to turn it off', async () => {
  const { HELP } = await import('../src/cli.mjs')
  const { AGENT_PROMPT } = await import('../src/agent-prompt.mjs')
  assert.ok(HELP.includes(TELEMETRY_LINE))
  assert.match(HELP, /DO_NOT_TRACK=1/)
  assert.match(AGENT_PROMPT, /--no-telemetry/)
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8')
  assert.ok(readme.includes(TELEMETRY_LINE.replace(/\.$/, '')))
  assert.match(readme, /DO_NOT_TRACK=1/)
})
