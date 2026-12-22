import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { hostnameCommand, offerHostname, publicAddress, shareableName } from '../src/hostname.mjs'
import { LEGACY_SETTINGS } from '../src/ai/settings-adapter.mjs'
import { cli, FakeDocker, sandbox } from './fakes.mjs'
import { writeRecord } from '../src/record.mjs'

const record = { name: 'boards', target: 'ssh', address: { url: 'https://Boards.slatebox.com:443/p?q=1#secret' } }
const resolve = async () => [{ address: '1.1.1.1' }]
function setup() {
  const calls = []
  const ctx = {
    home: sandbox(), interactive: true, telemetry: { on: true }, flags: {},
    prompt: { confirm: async (text, opts) => {
      assert.match(text, /boards\.slatebox\.com/)
      assert.equal(opts.default, false)
      return true
    } },
    out: { say() {}, event() {} },
    fetch: async (url, init) => { calls.push({ url, ...init }); return { status: 204 } },
  }
  return { ctx, calls }
}

test('hostname reports are private, explicit, one time, and have an independent local deletion key', async () => {
  const { ctx, calls } = setup()
  assert.equal(await offerHostname(ctx, record, resolve), true)
  assert.equal(await offerHostname(ctx, record, resolve), false)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, 'https://app.slatebox.com/api/install-hostname')
  assert.equal(calls[0].redirect, 'error')
  assert.deepEqual(JSON.parse(calls[0].body), { hostname: 'boards.slatebox.com' })
  const path = join(ctx.home, 'hostname-reports', 'boards.json')
  assert.equal(statSync(path).mode & 0o777, 0o600)
  const key = JSON.parse(readFileSync(path)).key
  assert.match(key, /^[a-f0-9]{64}$/)
  assert.equal(calls[0].headers.authorization, 'Bearer ' + key)
  const result = await cli(['hostname', '--off', '--name', 'boards'], { home: ctx.home, fetch: ctx.fetch })
  assert.equal(result.code, 0)
  assert.equal(calls[1].method, 'DELETE')
  assert.equal(calls[1].headers.authorization, calls[0].headers.authorization)
  assert.equal(calls[1].body, undefined)
  assert.equal((result.stdout + result.stderr).includes(key), false)
  assert.throws(() => statSync(path), { code: 'ENOENT' })
})

test('automated runs, local and managed names and disabled reporting skip even the question', async () => {
  const { ctx, calls } = setup()
  ctx.prompt.confirm = () => assert.fail('prompt')
  for (const overrides of [{ interactive: false }, { agentMode: true }, { yes: true }, { json: true }, { flags: { 'dry-run': true } }, { env: { CI: '1' } }, { telemetry: { on: false } }, { cliFlags: { noRegister: true } }]) {
    assert.equal(await offerHostname({ ...ctx, ...overrides }, record), false)
  }
  for (const url of ['https://localhost', 'https://10.0.0.1', 'https://[::1]', 'https://me.slatebox.team', 'https://boards.lan', 'http://boards.slatebox.com', 'https://name:pass@boards.slatebox.com']) {
    assert.equal(await offerHostname(ctx, { ...record, address: { url } }), false)
  }
  for (const name of ['example.org', 'host.internal', '3.local', '::1', '127.1', 'router.home.arpa', 'x.invalid', 'a.com/a', 'b.com:12', 'x.y@z.com']) assert.equal(shareableName(name), false, name)
  assert.equal(calls.length, 0)
})

test('no network request after decline, failed lookup or mixed public and private answers', async () => {
  const { ctx, calls } = setup()
  for (const address of ['127.0.0.1', '169.254.2.3', '192.168.0.1', '172.31.2.3', '100.65.9.1', '::ffff:10.1.1.1', 'fe80::1', 'fd00::10', '2001:db8::1']) {
    assert.equal(publicAddress(address), false, address)
    assert.equal(await offerHostname(ctx, record, async () => [{ address: '1.1.1.1' }, { address }]), false)
  }
  assert.equal(publicAddress('2606:4700:4700::1111'), true)
  assert.equal(await offerHostname(ctx, record, async () => { throw Error() }), false)
  writeRecord(ctx.home, record)
  const result = await cli(['hostname', '--name', 'boards'], { tty: true, home: ctx.home, fetch: ctx.fetch, input: '\n', io: { fromNpm: true } })
  assert.match(result.stderr, /boards\.slatebox\.com.*\[y\/N\]/)
  assert.equal(calls.length, 0)
})

test('uncertain delivery preserves the ability to remove, even if telemetry is later off', async () => {
  const { ctx, calls } = setup()
  const offline = { ...ctx, fetch: async () => { throw Error() } }
  assert.equal(await offerHostname(offline, record, resolve), false)
  ctx.flags.off = true
  await assert.rejects(hostnameCommand(offline, record.name), /Removal could not be confirmed/)
  ctx.telemetry.on = false
  await hostnameCommand(ctx, record.name)
  assert.equal(calls[0].method, 'DELETE')
})

test('an interactive install offers a public name separately after skipping registration and Enter declines', async () => {
  const docker = new FakeDocker({ settings: [...LEGACY_SETTINGS, 'SLATEBOX_TELEMETRY', 'SLATEBOX_INSTALL_METHOD', 'SLATEBOX_MOBILE', 'SLATEBOX_SIGNUP'], setUp: true })
  docker.addImage('slatebox-test:1')
  const calls = []
  const fetch = async url => {
    calls.push(String(url))
    return { ok: true, status: 200, json: async () => ({ ok: true }), text: async () => '{}' }
  }
  const result = await cli(['install', '--plain', '--image', 'slatebox-test:1', '--ai', 'none', '--domain', 'boards.slatebox.com', '--backups', 'off'], {
    run: docker.run, home: sandbox(), tty: true, input: '\n'.repeat(7) + 'y\n\n\n\n', fetch, io: { portFree: async () => true, fromNpm: true },
  })
  assert.equal(result.code, 0, result.stderr)
  assert.match(result.stderr, /Email for the registration.*Share only boards\.slatebox\.com.*\[y\/N\]/s)
  assert.equal(calls.some(url => url.includes('install-hostname')), false)
})
