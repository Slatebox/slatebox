// Why an install stopped: one code from a fixed list, a next step and a docs link for each, and a
// failure ping that carries the code, the Docker version and a free-disk range and nothing else
// (fix/install-failure-reason-1217: an install in Brazil stopped at 'image' and the ping said only that).
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { EXIT, InstallError } from '../src/errors.mjs'
import { DISK_BUCKETS, NEXT_STEPS, REASONS, TROUBLESHOOTING, diskBucket, dockerVersionBucket, explains, failureReason, helpLink, nextLines, reasonOf } from '../src/failure.mjs'
import { layerProgress, pullTimeoutMs, pullWithProgress } from '../src/image.mjs'
import { pingBody } from '../src/telemetry.mjs'
import { tempDir } from './temp-dir.mjs'

const precondition = (message, details = {}) => new InstallError(EXIT.PRECONDITION, message, details)

test('the fixed list, each with a plain next step and its own troubleshooting anchor', () => {
  assert.deepEqual(REASONS, ['docker_missing', 'docker_not_running', 'docker_permission', 'pull_timeout', 'pull_denied', 'disk_full', 'arch_unsupported', 'cpu_unsupported', 'network', 'port_in_use', 'image_invalid', 'unknown'])
  for (const reason of REASONS) {
    assert.ok(NEXT_STEPS[reason].length > 20 && NEXT_STEPS[reason].length < 220, reason)
    assert.doesNotMatch(NEXT_STEPS[reason], /\bAI\b/, reason)
    assert.equal(helpLink(reason), `${TROUBLESHOOTING}#${reason}`)
    assert.deepEqual(nextLines(reason), [`  Next: ${NEXT_STEPS[reason]}`, `  Help: ${TROUBLESHOOTING}#${reason}`])
  }
  assert.equal(helpLink('made_up'), `${TROUBLESHOOTING}#unknown`)
})

test('what Docker says maps to a code', () => {
  const cases = {
    'write /var/lib/docker/tmp/GetImageBlob123: no space left on device': 'disk_full',
    'failed to register layer: Error processing tar file(exit status 1): write /usr/lib/x: no space left on device': 'disk_full',
    'Get "https://ghcr.io/v2/": dial tcp: lookup ghcr.io on 127.0.0.53:53: no such host': 'network',
    'Get "https://ghcr.io/v2/": net/http: TLS handshake timeout': 'network',
    'unexpected EOF': 'network',
    'read tcp 10.0.0.2:51234->140.82.113.33:443: read: connection reset by peer': 'network',
    'Error response from daemon: pull access denied for ghcr.io/slatebox/nope, repository does not exist or may require \'docker login\'': 'pull_denied',
    'Error response from daemon: Head "https://ghcr.io/v2/slatebox/slatebox/manifests/9.9.9": denied: denied': 'pull_denied',
    'Error response from daemon: toomanyrequests: retry later': 'pull_denied',
    'Error response from daemon: manifest unknown': 'pull_denied',
    // ghcr's bare refusal, and a missing tag with the containerd image store (Docker 29's default).
    'Error response from daemon: Head "https://ghcr.io/v2/slatebox/slatebox/manifests/9.9.9": denied': 'pull_denied',
    'Error response from daemon: failed to resolve reference "ghcr.io/slatebox/slatebox:9.9.9": ghcr.io/slatebox/slatebox:9.9.9: not found': 'pull_denied',
    'failed to resolve reference "ghcr.io/slatebox/slatebox:2.59.0": failed to do request: Head "https://ghcr.io/v2/": dial tcp: lookup ghcr.io: no such host': 'network',
    'Error response from daemon: received unexpected HTTP status: 503 Service Unavailable': 'network',
    'mkdir /var/lib/docker/tmp: permission denied': 'unknown',
    'no matching manifest for linux/386 in the manifest list entries': 'arch_unsupported',
    'exec /usr/bin/mongod: exec format error': 'arch_unsupported',
    'Illegal instruction (core dumped)': 'cpu_unsupported',
    'Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?': 'docker_not_running',
    'permission denied while trying to connect to the Docker daemon socket at unix:///var/run/docker.sock': 'docker_permission',
    'Bind for 0.0.0.0:7070 failed: port is already allocated': 'port_in_use',
    'filesystem layer verification failed for digest sha256:abc': 'image_invalid',
    'something nobody has seen': 'unknown',
    '': 'unknown',
  }
  for (const [text, reason] of Object.entries(cases)) assert.equal(reasonOf(text), reason, text)
})

test('an error maps to a code: the one its thrower set, what it found, then what it said', () => {
  assert.equal(failureReason(precondition('x', { reason: 'pull_timeout' })), 'pull_timeout')
  assert.equal(failureReason(precondition('Docker is not installed on this computer', { docker: 'missing' })), 'docker_missing')
  assert.equal(failureReason(precondition('Docker is not running on this computer (Cannot connect to the Docker daemon)', { docker: 'stopped' })), 'docker_not_running')
  assert.equal(failureReason(precondition('Docker is not running on this computer (permission denied while trying to connect to the Docker daemon socket)', { docker: 'stopped' })), 'docker_permission')
  assert.equal(failureReason(precondition('runs 386 containers', { arch: '386' })), 'arch_unsupported')
  assert.equal(failureReason(precondition('has 2.0 GB free', { diskGb: 2 })), 'disk_full')
  assert.equal(failureReason(precondition('Docker\'s storage has 1 GB free', { dockerDiskGb: 1 })), 'disk_full')
  assert.equal(failureReason(precondition('Port 7070 on this computer is taken.', { field: 'address.port' })), 'port_in_use')
  assert.equal(failureReason(precondition('Docker is not installed on root@box. Nothing was changed.', { needs: 'install-docker' })), 'docker_missing')
  assert.equal(failureReason(precondition('This processor cannot run MongoDB 8.0, which Slatebox includes')), 'cpu_unsupported')
  assert.equal(failureReason(precondition('slatebox:1 does not look like a Slatebox image')), 'image_invalid')
  assert.equal(failureReason(new Error('boom')), 'unknown')
  assert.equal(failureReason(precondition('x', { reason: 'not_a_code' })), 'unknown')
  // Usage errors, questions and a cancel are not failures to explain.
  assert.equal(explains(new InstallError(EXIT.USAGE, 'bad flag')), false)
  assert.equal(explains(new InstallError(EXIT.NEEDS_INPUT, 'needs a yes')), false)
  assert.equal(explains(new InstallError(EXIT.CANCELLED, 'Cancelled')), false)
  assert.equal(explains(precondition('x')), true)
  assert.equal(explains(new Error('x')), true)
  // Only an install or upgrade: status, logs, backup... say what to do in their own message.
  assert.equal(explains(precondition('x'), 'install'), true)
  assert.equal(explains(precondition('x'), 'upgrade'), true)
  for (const command of ['status', 'logs', 'backup', 'setup-link', 'restore']) assert.equal(explains(precondition('There is no install named "x"'), command), false, command)
})

test('the Docker version is major.minor and the disk a range; anything else is left out', () => {
  assert.equal(dockerVersionBucket('29.4.0'), '29.4')
  assert.equal(dockerVersionBucket('27.3.1-rd'), '27.3')
  assert.equal(dockerVersionBucket('v5.2.0'), '5.2')
  for (const value of [undefined, null, '', 'unknown', 'Docker version 29', 'box.example.com', '/usr/bin/docker']) assert.equal(dockerVersionBucket(value), null, String(value))
  assert.deepEqual([0, 4.9, 5, 19.99, 20, 99, 100, 4000].map(diskBucket), ['0-5', '0-5', '5-20', '5-20', '20-100', '20-100', '100+', '100+'])
  for (const value of [null, undefined, '', -1, NaN, 'lots']) assert.equal(diskBucket(value), null, String(value))
  assert.deepEqual(DISK_BUCKETS, ['0-5', '5-20', '20-100', '100+'])
})

test('the failure ping: the code, docker major.minor and the disk range, and no path, host, user or message', () => {
  const installId = '0b6c3a5e-3f0e-4d7a-9c39-1f2b3c4d5e6f'
  const base = { event: 'install_completed', version: '2.59.0', installerVersion: '0.8.4', installId, platform: 'linux', arch: 'x64', outcome: 'fail', step: 'image' }
  const body = pingBody({ ...base, reason: 'pull_timeout', docker: '29.4.0', disk: 12.5 })
  assert.deepEqual(body, { event: 'install_completed', version: '2.59.0', installerVersion: '0.8.4', method: 'npx', os: 'linux', arch: 'x64', installId, outcome: 'fail', step: 'image', reason: 'pull_timeout', docker: '29.4', disk: '5-20' })
  // Whatever a caller hands in, only the fixed shapes go out.
  const hostile = pingBody({ ...base, reason: '/home/ana/.slatebox: no space left', docker: 'ana@box.example.com', disk: '/dev/sda1', message: 'secret', hostname: 'box', path: '/home/ana' })
  assert.deepEqual(Object.keys(hostile), ['event', 'version', 'installerVersion', 'method', 'os', 'arch', 'installId', 'outcome', 'step', 'reason'])
  assert.equal(hostile.reason, 'unknown')
  assert.doesNotMatch(JSON.stringify(hostile), /ana|box|home|dev|secret/)
  // Only a fail says why.
  const ok = pingBody({ ...base, outcome: 'ok', reason: 'network', docker: '29.4.0', disk: 50 })
  assert.deepEqual(Object.keys(ok), ['event', 'version', 'installerVersion', 'method', 'os', 'arch', 'installId', 'outcome'])
  const started = pingBody({ event: 'install_started', version: '2.59.0', installerVersion: '0.8.4', installId, platform: 'linux', arch: 'x64', reason: 'network', docker: '29.4.0', disk: 50 })
  assert.deepEqual(Object.keys(started), ['event', 'version', 'installerVersion', 'method', 'os', 'arch', 'installId'])
  // A fail with nothing known says only its step, as before.
  assert.deepEqual(Object.keys(pingBody(base)), ['event', 'version', 'installerVersion', 'method', 'os', 'arch', 'installId', 'outcome', 'step'])
})

test('the pull: layer progress, a retry with a pause for a dropped link, none for a refusal or a full disk, a timeout setting', async () => {
  const layers = layerProgress()
  layers.feed('2.59.0: Pulling from slatebox/slatebox\naaaaaaaaaaaa: Pulling fs layer\nbbbbbbbbbbbb: Already exists\ncccc')
  layers.feed('cccccccc: Downloading\naaaaaaaaaaaa: Pull complete\n')
  assert.deepEqual([layers.done, layers.total], [2, 3])

  const steps = []
  const step = (id, status, detail) => steps.push([id, status, detail])
  const slept = []
  const script = (results) => {
    const calls = []
    const docker = async (args, options) => {
      calls.push({ args, options })
      const next = results.shift()
      options.onStdout?.('aaaaaaaaaaaa: Pulling fs layer\nbbbbbbbbbbbb: Pulling fs layer\naaaaaaaaaaaa: Pull complete\n')
      return next
    }
    return { docker, calls }
  }
  const options = { sleep: async ms => { slept.push(ms) }, pauses: [10, 30], every: 1_000_000 }
  // A dropped link, twice, then done: two pauses (10, 30), the person told each time.
  let run = script([{ code: 1, stdout: '', stderr: 'unexpected EOF' }, { code: 1, stdout: '', stderr: 'read: connection reset by peer' }, { code: 0, stdout: '', stderr: '' }])
  assert.equal((await pullWithProgress(run.docker, 'ghcr.io/slatebox/slatebox:2.59.0', step, options)).code, 0)
  assert.equal(run.calls.length, 3)
  assert.deepEqual(slept, [10, 30])
  assert.equal(steps.filter(([, status]) => status === 'warn').length, 2)
  assert.match(steps.find(([, status]) => status === 'warn')[2], /Trying again in 1s \(try 2 of 3\); the layers already downloaded are kept/)
  // A refusal and a full disk are not tried again.
  for (const stderr of ['pull access denied for ghcr.io/x/y', 'write /var/lib/docker/x: no space left on device', 'failed to copy: read tcp: connection reset by peer: write /var/lib/docker/x: no space left on device']) {
    run = script([{ code: 1, stdout: '', stderr }])
    assert.equal((await pullWithProgress(run.docker, 'ghcr.io/x/y:1', step, options)).code, 1)
    assert.equal(run.calls.length, 1, stderr)
  }
  // A try that runs out of time stops there, marked.
  run = script([{ code: 124, stdout: '', stderr: 'timed out' }])
  const timedOut = await pullWithProgress(run.docker, 'ghcr.io/x/y:1', step, { ...options, timeout: 1234 })
  assert.equal(timedOut.timedOut, true)
  assert.equal(run.calls[0].options.timeout, 1234)
  // At most three tries.
  run = script([{ code: 1, stdout: '', stderr: 'unexpected EOF' }, { code: 1, stdout: '', stderr: 'unexpected EOF' }, { code: 1, stdout: '', stderr: 'unexpected EOF' }, { code: 0 }])
  assert.equal((await pullWithProgress(run.docker, 'ghcr.io/x/y:1', step, options)).code, 1)
  assert.equal(run.calls.length, 3)
  assert.equal(pullTimeoutMs({}), 60 * 60_000)
  assert.equal(pullTimeoutMs({ SLATEBOX_PULL_TIMEOUT_MINUTES: '120' }), 120 * 60_000)
  for (const value of ['0', '-5', 'lots', '100000']) assert.equal(pullTimeoutMs({ SLATEBOX_PULL_TIMEOUT_MINUTES: value }), 60 * 60_000, value)
})

test('the runner hands docker pull\'s lines over as they come (for the progress line) and still returns all of them', async () => {
  const { makeRunner } = await import('../src/runner.mjs')
  const run = makeRunner({ debug: () => {} })
  const seen = []
  // the second line is printed only once the first has been handed over, however busy the computer is
  const got = join(tempDir('sbx-lines-'), 'first')
  const result = await run('sh', ['-c', 'printf "aaaaaaaaaaaa: Pulling fs layer\\n"; until [ -e "$0" ]; do sleep 0.02; done; printf "aaaaaaaaaaaa: Pull complete\\n"', got],
    { timeout: 30_000, onStdout: text => { seen.push(text); writeFileSync(got, '') } })
  assert.equal(result.code, 0)
  assert.equal(seen.join(''), 'aaaaaaaaaaaa: Pulling fs layer\naaaaaaaaaaaa: Pull complete\n')
  assert.ok(seen.length >= 2, 'in pieces, as they came')
  assert.equal(result.stdout, seen.join(''))
  // A callback that throws never breaks the run.
  assert.equal((await run('sh', ['-c', 'echo hi'], { onStdout: () => { throw new Error('x') } })).stdout, 'hi\n')
})

test('a command that is not an install or upgrade prints no Next/Help lines', async () => {
  const { cli, sandbox } = await import('./fakes.mjs')
  for (const command of ['status', 'logs', 'backup']) {
    const result = await cli([command], { home: sandbox(), env: { SLATEBOX_TELEMETRY: '0' } })
    assert.equal(result.code, EXIT.PRECONDITION, result.stderr)
    assert.match(result.stderr, /no install named/)
    assert.doesNotMatch(result.stderr, /Next:|Help:/, command)
  }
})
