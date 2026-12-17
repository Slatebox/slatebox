// End to end through the CLI against the Docker stand-in: Docker missing, a slow pull (progress,
// a dropped link tried again, then one that runs out of time) and a refused pull. Each says what
// to do next and links its troubleshooting entry; each failure ping after an approved plan carries
// its reason code, the Docker version and a disk range, and nothing that names the person or machine.
import assert from 'node:assert/strict'
import { userInfo } from 'node:os'
import { test } from 'node:test'
import { LEGACY_SETTINGS } from '../src/ai/settings-adapter.mjs'
import { PING_PATH } from '../src/telemetry.mjs'
import { TROUBLESHOOTING } from '../src/failure.mjs'
import { cli, FakeDocker, sandbox } from './fakes.mjs'

const REF = 'ghcr.io/slatebox/slatebox:9.9.9'
const BASE = ['install', '--image', REF, '--ai', 'none', '--port', '17621', '--backups', 'off', '--yes', '--json']
const NEW_SETTINGS = [...LEGACY_SETTINGS, 'SLATEBOX_TELEMETRY', 'SLATEBOX_INSTALL_METHOD']
const ALLOWED = ['event', 'version', 'installerVersion', 'method', 'os', 'arch', 'installId', 'outcome', 'step', 'reason', 'docker', 'disk']
// 12 GB free where the install keeps its files.
const statfs = () => ({ bavail: 12 * 1024 ** 2, bsize: 1024 })

function cloud() {
  const pings = []
  const fetch = async (url, init = {}) => {
    if (String(url).endsWith(PING_PATH)) {
      pings.push(JSON.parse(init.body))
      return { ok: true, status: 204, text: async () => '' }
    }
    return { ok: true, status: 200, json: async () => ({ ok: true }), text: async () => '{}' }
  }
  return { pings, fetch }
}

/** A Docker stand-in whose pull is scripted: each entry is one try ({ ms, layers, code, stderr }). */
function slowDocker(tries) {
  const docker = new FakeDocker({ settings: NEW_SETTINGS })
  docker.registry.set(REF, 'v9.9.9')
  const pulls = []
  const run = async (cmd, args, options = {}) => {
    if (cmd === 'docker' && args[0] === 'pull') {
      const plan = tries.shift() || { code: 0 }
      pulls.push({ timeout: options.timeout })
      for (const id of plan.layers || []) {
        options.onStdout?.(`${id}: Pulling fs layer\n`)
        await new Promise(resolve => setTimeout(resolve, (plan.ms || 0) / Math.max(1, plan.layers.length)))
        if (plan.code === 0 || id !== plan.layers.at(-1)) options.onStdout?.(`${id}: Pull complete\n`)
      }
      if (plan.code !== 0) return { code: plan.code, stdout: '', stderr: plan.stderr }
    }
    return docker.run(cmd, args, options)
  }
  return { docker, run, pulls }
}

/** Nothing in a ping names this computer, its person, its paths or what Docker said. */
function assertAnonymous(ping, home, said = []) {
  for (const key of Object.keys(ping)) assert.ok(ALLOWED.includes(key), `field ${key}`)
  const text = JSON.stringify(ping)
  for (const secret of [home, userInfo().username, 'ghcr.io', 'localhost', '/', ...said]) assert.ok(!text.includes(secret), `the ping holds ${secret}`)
}

const io = { fromNpm: true, telemetryFlush: 2000, statfs, pullOptions: { every: 5, pauses: [5, 5], sleep: ms => new Promise(resolve => setTimeout(resolve, ms)) } }

test('Docker missing: exit 4, the next step and its link; nothing is sent before a plan was shown', async () => {
  const docker = new FakeDocker({ settings: NEW_SETTINGS })
  const run = async (cmd, args, options) => (cmd === 'docker' ? { code: 127, stdout: '', stderr: 'docker is not installed' } : docker.run(cmd, args, options))
  const { pings, fetch } = cloud()
  const home = sandbox()
  const result = await cli(BASE, { run, home, fetch, platform: 'linux', io })
  assert.equal(result.code, 4, result.stderr)
  const error = result.events.find(event => event.event === 'error')
  assert.equal(error.reason, 'docker_missing')
  assert.equal(error.help, `${TROUBLESHOOTING}#docker_missing`)
  assert.match(error.next, /^Install Docker and start it/)
  assert.match(result.stderr, /\n {2}Next: Install Docker and start it.*\n {2}Help: https:\/\/docs\.slatebox\.com\/installation\/install-with-docker\/#docker_missing\n$/)
  assert.deepEqual(pings, [], 'the Privacy line comes with the plan: nothing is sent before it')
  // Without --json the same two lines close the message.
  const plain = await cli(BASE.filter(arg => arg !== '--json'), { run, home: sandbox(), fetch, platform: 'linux', io })
  assert.match(plain.stderr, /✗ Docker is not installed on this computer[\s\S]*\n {2}Next: Install Docker[^\n]*\n {2}Help: \S+#docker_missing\n$/)
})

test('a slow pull: progress with layers, a dropped link tried again, then done', async () => {
  const { run, pulls } = slowDocker([
    { ms: 60, layers: ['aaaaaaaaaaaa', 'bbbbbbbbbbbb', 'cccccccccccc'], code: 1, stderr: 'Get "https://ghcr.io/v2/slatebox/slatebox/blobs/sha256:abc": unexpected EOF' },
    { ms: 60, layers: ['cccccccccccc'], code: 0 },
  ])
  const { pings, fetch } = cloud()
  const home = sandbox()
  const result = await cli(BASE, { run, home, fetch, platform: 'linux', io })
  assert.equal(result.code, 0, result.stderr)
  assert.equal(pulls.length, 2)
  const image = result.events.filter(event => event.event === 'step' && event.id === 'image')
  assert.ok(image.some(step => /^Still downloading the image \(\d+ of \d+ layers done, \d+s so far\)$/.test(step.detail)), JSON.stringify(image))
  assert.ok(image.some(step => step.status === 'warn' && /The download stopped \(.*unexpected EOF\)\. Trying again in 1s \(try 2 of 3\); the layers already downloaded are kept\./.test(step.detail)))
  assert.ok(image.some(step => step.status === 'ok'))
  assert.deepEqual(pings.map(ping => [ping.event, ping.outcome]), [['install_previewed', undefined], ['install_started', undefined], ['install_completed', 'ok']])
  assert.equal(pings[2].reason, undefined)
})

test('a pull that runs out of time: pull_timeout at the image step, with the Docker version and disk range', async () => {
  const { run, pulls } = slowDocker([{ ms: 30, layers: ['aaaaaaaaaaaa', 'bbbbbbbbbbbb'], code: 124, stderr: 'timed out' }])
  const { pings, fetch } = cloud()
  const home = sandbox()
  const result = await cli(BASE, { run, home, fetch, platform: 'linux', io, env: { SLATEBOX_PULL_TIMEOUT_MINUTES: '90' } })
  assert.equal(result.code, 4, result.stderr)
  assert.deepEqual(pulls, [{ timeout: 90 * 60_000 }], 'one try, with the timeout setting')
  const error = result.events.find(event => event.event === 'error')
  assert.equal(error.reason, 'pull_timeout')
  assert.match(error.message, /did not finish downloading in 90 minutes\. Nothing was changed\. Run the same command again: the layers already downloaded are kept\./)
  assert.match(result.stderr, /Help: \S+#pull_timeout\n$/)
  const failed = pings.at(-1)
  assert.deepEqual(failed, { ...failed, event: 'install_completed', outcome: 'fail', step: 'image', reason: 'pull_timeout', docker: '29.4', disk: '5-20' })
  assertAnonymous(failed, home, ['timed out'])
})

test('a refused pull: pull_denied, tried once, the next step and its link', async () => {
  const docker = new FakeDocker({ settings: NEW_SETTINGS })
  const { pings, fetch } = cloud()
  const home = sandbox()
  const result = await cli(BASE, { run: docker.run, home, fetch, platform: 'linux', io })
  assert.equal(result.code, 4, result.stderr)
  assert.equal(docker.calls.filter(call => call.args[0] === 'pull').length, 1, 'a refusal is not tried again')
  const error = result.events.find(event => event.event === 'error')
  assert.equal(error.reason, 'pull_denied')
  assert.match(result.stderr, /Next: The registry refused the image\.[^\n]*\n {2}Help: \S+#pull_denied\n$/)
  const failed = pings.at(-1)
  assert.deepEqual([failed.event, failed.outcome, failed.step, failed.reason, failed.docker, failed.disk], ['install_completed', 'fail', 'image', 'pull_denied', '29.4', '5-20'])
  assertAnonymous(failed, home, ['pull access denied', 'slatebox:9.9.9'])
})

test('a full disk while the image is stored: disk_full, not tried again', async () => {
  const { run, pulls } = slowDocker([{ ms: 10, layers: ['aaaaaaaaaaaa'], code: 1, stderr: 'failed to register layer: write /var/lib/docker/overlay2/x/diff/usr/lib/y: no space left on device' }])
  const { pings, fetch } = cloud()
  const result = await cli(BASE, { run, home: sandbox(), fetch, platform: 'linux', io })
  assert.equal(result.code, 4, result.stderr)
  assert.equal(pulls.length, 1)
  assert.equal(result.events.find(event => event.event === 'error').reason, 'disk_full')
  assert.equal(pings.at(-1).reason, 'disk_full')
  assert.match(result.stderr, /Next: Docker is out of disk space\./)
})

test('a Slatebox Cloud that refuses the why fields (400) still gets the plain fail', async () => {
  const docker = new FakeDocker({ settings: NEW_SETTINGS })
  const bodies = []
  const fetch = async (url, init = {}) => {
    if (String(url).endsWith(PING_PATH)) {
      const body = JSON.parse(init.body)
      bodies.push(body)
      return { ok: !('reason' in body), status: 'reason' in body ? 400 : 204, text: async () => '' }
    }
    return { ok: true, status: 200, json: async () => ({ ok: true }), text: async () => '{}' }
  }
  const result = await cli(BASE, { run: docker.run, home: sandbox(), fetch, platform: 'linux', io })
  assert.equal(result.code, 4, result.stderr)
  const fails = bodies.filter(body => body.outcome === 'fail')
  assert.equal(fails.length, 2)
  assert.equal(fails[0].reason, 'pull_denied')
  assert.deepEqual(fails[1], Object.fromEntries(Object.entries(fails[0]).filter(([key]) => !['reason', 'docker', 'disk'].includes(key))))
  // Any other answer is not sent twice.
  assert.equal(bodies.filter(body => body.event === 'install_started').length, 1)
})
