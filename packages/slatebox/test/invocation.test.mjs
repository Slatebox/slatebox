// The commands the installer tells a person to run next are said the way they ran it. After
// `npx slatebox install` there is no `slatebox` on the PATH, so a bare `slatebox setup-link` is
// "command not found" (the Show HN readiness check, B1): under npx every hint says
// `npx slatebox ...`; a global install keeps the bare `slatebox ...`.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { LEGACY_SETTINGS } from '../src/ai/settings-adapter.mjs'
import { AGENT_PROMPT } from '../src/agent-prompt.mjs'
import { detectRunAs } from '../src/invocation.mjs'
import { cli, FakeCloud, FakeDocker, sandbox } from './fakes.mjs'

const IMAGE = 'slatebox-test:0.2.0'
const BASE = ['--image', IMAGE, '--ai', 'none', '--backups', 'off', '--port', '17481']
const NPX = { npm_command: 'exec' }

function setup() {
  const docker = new FakeDocker({ settings: [...LEGACY_SETTINGS, 'SLATEBOX_TUNNEL_TOKEN'], commands: ['tunnel', 'setup-link'] })
  docker.addImage(IMAGE)
  const cloud = new FakeCloud()
  const home = sandbox()
  const run = (argv, env = {}) => cli(argv, {
    run: docker.run, home, fetch: cloud.fetch, env: { SLATEBOX_CLOUD_URL: cloud.base, ...env },
    io: { sleep: async () => {}, deviceLabel: 'test-box', openBrowser: () => { throw new Error('no browser in tests') }, teamHealthDelay: 1, teamHealthAttempts: 3 },
  })
  return { run }
}

test('detectRunAs: npx (npm_command=exec, or the package in npm\'s _npx cache) vs a global install', () => {
  assert.equal(detectRunAs({ npm_command: 'exec' }, []), 'npx slatebox')
  assert.equal(detectRunAs({}, ['/home/a/.npm/_npx/0a1b2c/node_modules/slatebox/src/invocation.mjs']), 'npx slatebox')
  assert.equal(detectRunAs({}, ['C:\\Users\\a\\AppData\\Local\\npm-cache\\_npx\\0a1b\\node_modules\\slatebox\\src\\invocation.mjs']), 'npx slatebox')
  // npm create slatebox: npm_command is init, but the package still runs from the _npx cache.
  assert.equal(detectRunAs({ npm_command: 'init' }, ['/home/a/.npm/_npx/9f/node_modules/slatebox/src/invocation.mjs']), 'npx slatebox')
  assert.equal(detectRunAs({}, ['/usr/local/lib/node_modules/slatebox/src/invocation.mjs', '/usr/local/bin/slatebox']), 'slatebox')
  assert.equal(detectRunAs({ npm_command: 'run-script' }, ['/srv/app/node_modules/slatebox/src/invocation.mjs']), 'slatebox')
  assert.equal(detectRunAs(undefined, []), 'slatebox')
})

test('after npx slatebox install, the closing lines say npx slatebox setup-link and npx slatebox status; a global run stays bare', async () => {
  const { run } = setup()
  const viaNpx = await run(['install', '--team-address', 'acme', ...BASE, '--yes'], NPX)
  assert.equal(viaNpx.code, 0, viaNpx.stderr)
  assert.match(viaNpx.stdout, /Get the one-time setup link at a terminal:\n {2}npx slatebox setup-link\n/)
  assert.match(viaNpx.stdout, /Next: {2}npx slatebox status {3}npx slatebox logs {3}npx slatebox upgrade {3}npx slatebox uninstall/)
  assert.doesNotMatch(viaNpx.stdout.replaceAll('npx slatebox', ''), /(^|[\s`(])slatebox (setup-link|status|logs|upgrade|uninstall)\b/m)

  const status = await run(['status'], NPX)
  assert.equal(status.code, 0, status.stderr)
  assert.match(status.stdout, /waiting for the first admin: npx slatebox setup-link prints a one-time link/)

  // The next run, not through npx, is said bare again (nothing carries over between runs).
  const global = await run(['status'])
  assert.match(global.stdout, /waiting for the first admin: slatebox setup-link prints/)
  assert.doesNotMatch(global.stdout, /npx slatebox/)
})

test('a plan under npx ends with npx slatebox install; --json events carry the same words', async () => {
  const { run } = setup()
  const plan = await run(['install', '--local', ...BASE, '--dry-run'], NPX)
  assert.equal(plan.code, 0, plan.stderr)
  assert.match(plan.stdout, /To apply: npx slatebox install \.\.\./)

  const json = await run(['restore', '--json'], NPX)
  const error = json.events.find(event => event.event === 'error')
  assert.ok(error, json.stdout)
  assert.match(error.message, /npx slatebox (install|restore)\b/)
})

test('the agent brief never tells an agent to run a bare slatebox command', () => {
  assert.doesNotMatch(AGENT_PROMPT, /`slatebox (setup-link|status|upgrade|ai|backup|register|install|plan)\b/)
  assert.match(AGENT_PROMPT, /`npx slatebox setup-link`/)
})
