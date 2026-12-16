import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { cli, sandbox } from './fakes.mjs'
import { installDesktop } from '../src/desktop.mjs'

const setup = (t, platform = 'darwin') => {
  const home = sandbox()
  t.after(() => rmSync(home, { recursive: true, force: true }))
  const events = []
  const ctx = {
    platform, env: { HOME: home, USERPROFILE: home }, arch: 'arm64', flags: {}, cliFlags: {},
    out: { say() {}, warn() {}, event: e => events.push(e) },
  }
  return { home, ctx, events }
}

test('dry-run reaches the desktop installer without side effects and rejects unrelated flags', async t => {
  const { home } = setup(t)
  const options = { platform: 'darwin', home, run: assert.fail, fetch: assert.fail }
  const result = await cli(['install-desktop', '--dry-run', '--json'], options)
  assert.equal(result.code, 0)
  assert.equal(result.events[0].app, join(home, 'Applications', 'Slatebox.app'))
  assert.match(result.events[0].sha256, /^[a-f0-9]{64}$/)
  for (const args of [['--delete-data'], ['--target', 'local'], ['wrong']]) {
    assert.equal((await cli(['install-desktop', ...args], options)).code, 2)
  }
  assert.deepEqual(readdirSync(home), [])
})

test('rejects bad downloads before extraction, with no partial app', async t => {
  const { home } = setup(t)
  let ran = false
  const result = await cli(['install-desktop'], { platform: 'darwin', home, fetch: async () => new Response('wrong zip'), run: () => { ran = true } })
  assert.equal(result.code, 4)
  assert.match(result.stderr, /SHA-256/)
  assert.equal(ran, false)
  assert.deepEqual(readdirSync(join(home, 'Applications')), [])
})

test('never removes an existing app, including a concurrent install', async t => {
  const { ctx, home } = setup(t)
  const dest = join(home, 'Applications', 'Slatebox.app')
  const build = async (_, work) => {
    writeFileSync(dest, 'keep me')
    return fixture(work, 'darwin')
  }
  await assert.rejects(installDesktop(ctx, ['install-desktop'], build), /Another install/)
  await assert.rejects(installDesktop(ctx, ['install-desktop'], assert.fail), /already at/)
  assert.equal(readFileSync(dest, 'utf8'), 'keep me')
})

function fixture(dir, platform) {
  const mac = platform === 'darwin'
  const root = join(dir, 'fake')
  const files = mac ? ['Contents/MacOS/Slatebox', 'Contents/Resources/app.asar'] : [platform === 'win32' ? 'Slatebox.exe' : 'Slatebox', 'resources/app.asar']
  for (const file of files) {
    mkdirSync(join(root, file, '..'), { recursive: true })
    writeFileSync(join(root, file), 'fake')
  }
  return root
}

for (const platform of ['darwin', 'linux', 'win32']) {
  test(platform + ': install once, retain the app on a second run', async t => {
    const { home, ctx, events } = setup(t, platform)
    const calls = []
    ctx.run = async (...args) => { calls.push(args); return { code: 0 } }
    const run = build => installDesktop(ctx, ['install-desktop'], build)
    await run(async (_, work) => fixture(work, platform))
    assert.ok(existsSync(events[0].launch))
    assert.equal(events[0].status, 'installed')
    await run(assert.fail)
    assert.equal(events[1].status, 'unchanged')
    if (platform === 'linux') {
      const file = join(home, '.local/share/applications/com.slatebox.desktop.desktop')
      assert.ok(readFileSync(file, 'utf8').includes(events[0].launch))
    }
    if (platform === 'win32') {
      assert.equal(calls.length, 1)
      assert.equal(calls[0][2].env.SB_EXE, events[0].launch)
    }
  })
}
