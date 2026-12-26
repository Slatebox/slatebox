// Kubernetes and SSH orchestration against stand-ins for kubectl and ssh.
// (Real-cluster and real-sshd runs are in test/integration.)
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { parse } from '../src/yaml.mjs'
import { cli, FakeCloud, sandbox } from './fakes.mjs'
import { quantityMi } from '../src/targets/k8s-memory.mjs'

const IMAGE = 'registry.example.com/slatebox/slatebox@sha256:' + 'b'.repeat(64)
const BROKEN = 'registry.example.com/slatebox/slatebox@sha256:' + 'c'.repeat(64)

class FakeKube {
  constructor({ context = 'kind-sbx', denied = [], namespaceExists = false, breakWhen = () => false, localImages = {}, nodeArch = 'amd64' } = {}) {
    this.context = context
    this.denied = new Set(denied)
    this.namespaceExists = namespaceExists
    this.calls = []
    this.applied = null
    this.applies = []
    this.secret = null
    this.secretError = null
    this.image = null
    this.ready = false
    this.breakWhen = breakWhen
    this.localImages = localImages
    this.nodeArch = nodeArch
    // The namespace's ResourceQuota and LimitRange objects; null: not allowed to read them.
    this.rules = []
  }

  statefulSet() {
    return this.applied.split('---\n').map(text => parse(text)).find(doc => doc.kind === 'StatefulSet')
  }

  run = async (cmd, args, options = {}) => {
    this.calls.push({ cmd, args, input: options.input })
    const ok = (stdout = '') => ({ code: 0, stdout, stderr: '' })
    const fail = (stderr = 'failed', code = 1) => ({ code, stdout: '', stderr })
    if (cmd === 'docker') {
      const local = args[0] === 'image' && args[1] === 'inspect' && this.localImages[args.at(-1)]
      return local ? ok(JSON.stringify({ Id: `sha256:${'d'.repeat(64)}`, RepoDigests: [], ...local })) : fail('No such image')
    }
    if (cmd !== 'kubectl') return fail(`${cmd} missing`, 127)
    if (args[0] === 'config' && args[1] === 'current-context') return ok(`${this.context}\n`)
    const rest = args[0] === '--context' ? args.slice(2) : args
    const [verb, kind, name] = rest
    if (verb === 'version') return ok('{}')
    if (verb === 'auth') return this.denied.has(`${rest[2]} ${rest[3]}`) ? { code: 1, stdout: 'no\n', stderr: '' } : ok('yes\n')
    if (verb === 'get' && kind === 'nodes') return ok(this.nodeArch)
    if (verb === 'get' && kind === 'namespace') return this.namespaceExists || this.applied ? ok(`namespace/${name}`) : fail('NotFound')
    if (verb === 'get' && kind === 'storageclass') return ok(JSON.stringify({ items: [{ metadata: { name: 'standard', annotations: { 'storageclass.kubernetes.io/is-default-class': 'true' } } }] }))
    if (verb === 'get' && kind === 'secret' && this.secretError) return fail(this.secretError)
    if (verb === 'get' && kind === 'secret') return this.secret ? ok(JSON.stringify({ data: Object.fromEntries(Object.entries(this.secret).map(([k, v]) => [k, Buffer.from(v).toString('base64')])) })) : fail(`Error from server (NotFound): secrets "${name}" not found`)
    if (verb === 'get' && kind === 'resourcequota,limitrange') return this.rules ? ok(JSON.stringify({ kind: 'List', items: this.rules })) : fail('Error from server (Forbidden): resourcequotas is forbidden')
    if (verb === 'get' && kind === 'statefulset' && args.at(-1) === 'json') return this.image ? ok(JSON.stringify(this.statefulSet())) : fail('NotFound')
    if (verb === 'get' && kind === 'pod' && args.at(-1) === 'json') return this.image ? ok(JSON.stringify({ status: { phase: 'Running' }, spec: this.statefulSet().spec.template.spec })) : fail('NotFound')
    if (verb === 'get' && kind === 'statefulset') return this.image ? ok(this.image) : fail('NotFound')
    if (verb === 'get' && kind === 'pod') return ok(this.ready ? 'true' : '')
    if (verb === 'diff') return options.input === this.applied ? ok() : { code: 1, stdout: 'diff', stderr: '' }
    if (verb === 'apply') {
      this.applied = options.input
      this.applies.push(options.input)
      const docs = options.input.split('---\n').map(text => parse(text))
      const secret = docs.find(doc => doc.kind === 'Secret')
      if (secret) this.secret = secret.stringData
      this.image = docs.find(doc => doc.kind === 'StatefulSet').spec.template.spec.containers[0].image
      this.ready = this.image !== BROKEN && !this.breakWhen(options.input)
      return ok()
    }
    if (verb === 'rollout') return this.ready ? ok() : fail('timed out waiting for the condition')
    if (verb === 'delete') return ok()
    if (verb === 'exec') {
      if (args.includes('backup')) { writeFileSync(options.outputFile, 'BACKUP'); return ok() }
      return this.ready ? ok() : fail('not ready')
    }
    return fail(`fake kubectl does not know ${rest.join(' ')}`)
  }
}

const K8S = ['install', 'k8s', '--image', IMAGE, '--ai', 'none', '--admin-email', 'ops@example.com', '--namespace', 'boards', '--json']

test('a production-looking current context is refused unless named', async () => {
  const kube = new FakeKube({ context: 'prod-eu' })
  const result = await cli([...K8S, '--yes'], { run: kube.run, home: sandbox() })
  assert.equal(result.code, 4)
  assert.match(result.events.at(-1).message, /--k8s-context prod-eu/)
  assert.equal(kube.calls.filter(call => call.args.includes('apply')).length, 0)
  const named = await cli([...K8S, '--k8s-context', 'prod-eu'], { run: kube.run, home: sandbox() })
  assert.equal(named.code, 3, 'named: it gets as far as asking for a yes')
})

test('missing permissions are exit 4 with the list of what is denied', async () => {
  const kube = new FakeKube({ denied: ['create secrets', 'create statefulsets.apps'] })
  const result = await cli([...K8S, '--yes'], { run: kube.run, home: sandbox() })
  assert.equal(result.code, 4)
  assert.deepEqual(result.events.at(-1).denied, ['create secrets in boards', 'create statefulsets.apps in boards'])
})

test('kubernetes install: the plan names the context; the Secret goes on standard input only; a re-run changes nothing', async () => {
  const kube = new FakeKube()
  const home = sandbox()
  const planned = await cli(K8S, { run: kube.run, home })
  assert.equal(planned.code, 3, 'needs a yes')
  const plan = planned.events.find(event => event.event === 'plan')
  assert.match(plan.where, /kube context "kind-sbx", namespace boards/)
  assert.ok(plan.objects.includes('Secret/slatebox-env'))
  assert.ok(plan.objects.includes('StatefulSet/slatebox'))

  const result = await cli([...K8S, '--yes'], { run: kube.run, home })
  assert.equal(result.code, 0, result.stderr)
  const key = kube.secret.SLATEBOX_KEY_ENCRYPTION_KEY
  assert.equal(Buffer.from(key, 'base64').length, 32)
  for (const call of kube.calls) assert.ok(!call.args.join(' ').includes(key), 'never in arguments')
  assert.ok(!result.stdout.includes(key) && !result.stderr.includes(key))
  const apply = kube.calls.find(call => call.args.includes('apply'))
  assert.deepEqual(apply.args.slice(0, 2), ['--context', 'kind-sbx'])
  assert.ok(apply.args.includes('--server-side') && apply.args.includes('--field-manager=slatebox-installer'))
  assert.equal(result.events.at(-1).secretsFile, 'Secret boards/slatebox-env in context kind-sbx')

  const again = await cli([...K8S], { run: kube.run, home })
  assert.equal(again.code, 0, again.stderr)
  assert.equal(again.events.at(-1).nothingToChange, true)
  assert.equal(kube.secret.SLATEBOX_KEY_ENCRYPTION_KEY, key, 'the key is kept')
})

const memoryOf = kube => { const { requests, limits } = kube.statefulSet().spec.template.spec.containers[0].resources; return [requests.memory, limits.memory] }
const memoryWarnings = result => result.events.find(event => event.event === 'plan').warnings.filter(text => /this namespace/i.test(text))
// An install as the installer before this one left it: asks for 1Gi, limited to 1Gi.
async function oldInstall() {
  const kube = new FakeKube()
  const home = sandbox()
  assert.equal((await cli([...K8S, '--yes'], { run: kube.run, home })).code, 0)
  assert.deepEqual(memoryOf(kube), ['1Gi', '2Gi'])
  kube.applied = kube.applied.replace(/(limits:\s+memory: )2Gi/, '$11Gi')
  assert.deepEqual(memoryOf(kube), ['1Gi', '1Gi'])
  return { kube, home, again: () => cli([...K8S, '--yes'], { run: kube.run, home }) }
}
const quota = (hard, used, extra = {}) => ({ kind: 'ResourceQuota', spec: { hard: { 'limits.memory': hard }, ...extra }, status: { hard: { 'limits.memory': hard }, used: { 'limits.memory': used } } })
const range = (type, rule) => ({ kind: 'LimitRange', spec: { limits: [{ type, ...rule }] } })
const UNREAD = /^The installer can't read this namespace's memory rules, so Slatebox keeps its limit of 1 GB\. It needs 2 GB: run \S.* install k8s --answers <file> with "size: \{ memory: 2Gi \}" in the file .*, or let this account list resourcequotas and limitranges and run this again\.$/
const SMALL_NAMESPACE = 'This namespace allows 1 GB for Slatebox. It needs 2 GB: raise its memory quota.'

test('kubernetes: an install made when small was limited to 1 GB may use 2 GB after its next run, and still asks its node for 1', async () => {
  const { kube, again } = await oldInstall()
  const result = await again()
  assert.equal(result.code, 0, result.stderr)
  assert.equal(result.events.find(event => event.event === 'plan').action, 'change')
  assert.deepEqual(memoryOf(kube), ['1Gi', '2Gi'])
})

// The pod that runs (Slatebox 1Gi and the backups' 1Gi) goes before the new one comes: its 2Gi of a quota are free again.
for (const [name, rules, limit, said] of [
  ['a quota with room', [quota('3Gi', '2Gi')], '2Gi', []],
  ['a quota without room', [quota('2Gi', '2Gi')], '1Gi', [SMALL_NAMESPACE]],
  ['a quota others have used up', [quota('8Gi', '7680Mi')], '1Gi', ['This namespace allows 1.5 GB for Slatebox. It needs 2 GB: raise its memory quota.']],
  ['a quota in plain bytes', [quota('2147483648', '2147483648')], '1Gi', [SMALL_NAMESPACE]],
  ['a quota for pods that end, or without requests', [quota('1Gi', '0', { scopes: ['Terminating'] }), quota('1Gi', '0', { scopes: ['BestEffort'] })], '2Gi', []],
  ['a LimitRange with a maximum', [range('Container', { max: { memory: '1Gi' } })], '1Gi', ['This namespace allows 1 GB for Slatebox. It needs 2 GB: raise its memory limit (LimitRange).']],
  ['a LimitRange with room', [range('Container', { max: { memory: '4Gi' }, maxLimitRequestRatio: { memory: '16' } }), range('Pod', { max: { memory: '3Gi' } })], '2Gi', []],
  ['a LimitRange for the whole pod', [range('Pod', { max: { memory: '2Gi' } })], '1Gi', ['This namespace allows 1 GB for Slatebox. It needs 2 GB: raise its memory limit (LimitRange).']],
  ['a ratio of limit to request', [range('Container', { maxLimitRequestRatio: { memory: '1' } })], '1Gi', ['This namespace allows 1 GB for Slatebox. It needs 2 GB: raise its memory limit (LimitRange).']],
  ['rules nobody may read', null, '1Gi', UNREAD],
  ['a number nobody can read', [quota('plenty', '0')], '1Gi', UNREAD],
]) {
  test(`kubernetes, an install that runs with 1 GB: ${name}`, async () => {
    const { kube, again } = await oldInstall()
    kube.rules = rules
    const result = await again()
    assert.equal(result.code, 0, result.stderr)
    assert.deepEqual(memoryOf(kube), ['1Gi', limit])
    if (said !== UNREAD) return assert.deepEqual(memoryWarnings(result), said)
    assert.equal(memoryWarnings(result).length, 1)
    assert.match(memoryWarnings(result)[0], UNREAD)
  })
}

test('kubernetes, rules nobody may read: the answers file the sentence names gives 2 GB and leaves the volume as it is', async () => {
  const { kube, home } = await oldInstall()
  kube.rules = null
  const volumes = () => kube.statefulSet().spec.volumeClaimTemplates
  const before = volumes()
  const file = join(sandbox(), 'size.yaml')
  writeFileSync(file, 'size: { memory: 2Gi }\n')
  const result = await cli(['install', 'k8s', '--answers', file, '--yes', '--json'], { run: kube.run, home })
  assert.equal(result.code, 0, result.stderr)
  assert.deepEqual(memoryOf(kube), ['2Gi', '2Gi'])
  assert.deepEqual(volumes(), before, 'a StatefulSet does not let its volume change')
  assert.deepEqual(memoryWarnings(result), [])
  const again = await cli(['install', 'k8s', '--yes', '--json'], { run: kube.run, home })
  assert.equal(again.events.at(-1).nothingToChange, true, 'it is kept without the file')
})

test('kubernetes, a new install: without room it keeps to 1 GB and says so; rules nobody may read change nothing', async () => {
  for (const [rules, limit, said] of [[[quota('2Gi', '0')], '1Gi', [SMALL_NAMESPACE]], [[quota('3Gi', '0')], '2Gi', []], [null, '2Gi', []]]) {
    const kube = new FakeKube()
    kube.rules = rules
    const result = await cli([...K8S, '--yes'], { run: kube.run, home: sandbox() })
    assert.equal(result.code, 0, result.stderr)
    assert.deepEqual(memoryOf(kube), ['1Gi', limit])
    assert.deepEqual(memoryWarnings(result), said)
  }
})

test('kubernetes: an install that has the 2 GB keeps them when the rules cannot be read any more; a size of your own is never looked at', async () => {
  const kube = new FakeKube()
  const home = sandbox()
  assert.equal((await cli([...K8S, '--yes'], { run: kube.run, home })).code, 0)
  kube.rules = null
  const again = await cli([...K8S, '--yes'], { run: kube.run, home })
  assert.equal(again.events.at(-1).nothingToChange, true)
  assert.deepEqual(memoryOf(kube), ['1Gi', '2Gi'])
  kube.rules = [quota('1Gi', '0')]
  const team = await cli([...K8S, '--size', 'team', '--yes'], { run: kube.run, home })
  assert.equal(team.code, 0, team.stderr)
  assert.deepEqual(memoryOf(kube), ['2Gi', '2Gi'])
  assert.deepEqual(memoryWarnings(team), [])
})

test('kubernetes: a change that fails puts back the limit that ran before, not the new one', async () => {
  const { kube, home } = await oldInstall()
  const result = await cli(['upgrade', '--to', BROKEN, '--yes', '--json'], { run: kube.run, home })
  assert.equal(result.code, 5, result.stderr)
  assert.deepEqual(kube.applies.slice(1).map(text => /limits:\s+memory: (\S+)/.exec(text)[1]), ['2Gi', '1Gi'])
})

test('quantities as Kubernetes writes them', () => {
  assert.deepEqual(['2Gi', '1536Mi', '2147483648', '2097152Ki', '2e9', '2G', '1024000m', '', 'x', '-1Gi', undefined].map(quantityMi).map(n => n === null ? null : Math.round(n * 100) / 100),
    [2048, 1536, 2048, 2048, 1907.35, 1907.35, 0, null, null, null, null])
})

test('kubernetes upgrade that never gets ready: backup, previous objects, the stuck pod replaced, restore, exit 5', async () => {
  const kube = new FakeKube()
  const home = sandbox()
  assert.equal((await cli([...K8S, '--yes'], { run: kube.run, home })).code, 0)
  const result = await cli(['upgrade', '--to', BROKEN, '--yes', '--json'], { run: kube.run, home })
  assert.equal(result.code, 5, result.stderr)
  assert.equal(kube.image, IMAGE)
  const verbs = kube.calls.map(call => call.args.slice(2).join(' '))
  const backup = verbs.findIndex(verb => verb.includes('slatebox backup'))
  const deletePod = verbs.findIndex(verb => verb.startsWith('delete pod slatebox-0'))
  const restore = verbs.findIndex(verb => verb.includes('slatebox restore'))
  assert.ok(backup >= 0 && deletePod > backup && restore > deletePod, verbs.join('\n'))
})

test('ssh: without Docker on the server and without consent, exit 4 and nothing is changed', async () => {
  const calls = []
  const run = async (cmd, args, options = {}) => {
    calls.push({ cmd, args, input: options.input })
    if (cmd !== 'ssh') return { code: 127, stdout: '', stderr: 'missing' }
    if (args.at(-1) === 'sh -s') return { code: 0, stdout: 'uid=0\narch=x86_64\nos=ubuntu 24.04\ndocker_path=\nsystemd=yes\ndisk_kb=99999999\nlistening=22\n', stderr: '' }
    return { code: 0, stdout: '', stderr: '' }
  }
  const home = sandbox()
  const result = await cli(['install', 'ssh', 'root@203.0.113.5', '--admin-email', 'ops@example.com', '--ai', 'none', '--yes', '--json'], { run, home })
  assert.equal(result.code, 4)
  assert.equal(result.events.at(-1).needs, 'install-docker')
  // A short home (Linux's /tmp) multiplexes the connection, and closing it (ssh -O exit) runs
  // nothing on the server; a long one (macOS's /var/folders) does not multiplex.
  const remote = calls.filter(call => !call.args.includes('-O'))
  assert.equal(remote.length, 1, 'only the read-only preflight ran')
  assert.ok(remote[0].args.includes('BatchMode=yes'))
  if (remote[0].args.some(arg => arg.startsWith('ControlPath='))) assert.deepEqual(calls.at(-1).args.slice(0, 2), ['-O', 'exit'], 'the shared connection was closed')
  else assert.equal(calls.length, 1)

  const planned = await cli(['plan', 'ssh', 'root@203.0.113.5', '--admin-email', 'ops@example.com', '--ai', 'none', '--install-docker', '--json'], { run, home })
  assert.equal(planned.code, 0, planned.stderr)
  assert.match(planned.events.find(event => event.event === 'plan').commands.join('\n'), /get\.docker\.com/)
  assert.match(planned.events.find(event => event.event === 'plan').warnings.join('\n'), /get\.docker\.com as root on root@203\.0\.113\.5.*not pinned/)
})

test('ssh: snap Docker and a host without root or sudo are refused before anything changes', async () => {
  const home = sandbox()
  const facts = text => async (cmd, args) => (args.at(-1) === 'sh -s' ? { code: 0, stdout: text, stderr: '' } : { code: 0, stdout: '', stderr: '' })
  const snap = await cli(['install', 'ssh', 'root@h', '--admin-email', 'o@example.com', '--ai', 'none', '--yes', '--json'], { run: facts('uid=0\narch=x86_64\ndocker_path=/snap/bin/docker\ndocker_server=27\ncompose=2\n'), home })
  assert.equal(snap.code, 4)
  assert.match(snap.events.at(-1).message, /snap/)
  const noSudo = await cli(['install', 'ssh', 'deploy@h', '--admin-email', 'o@example.com', '--ai', 'none', '--yes', '--json'], { run: facts('uid=1000\nsudo=no\narch=x86_64\n'), home })
  assert.equal(noSudo.code, 4)
  assert.match(noSudo.events.at(-1).message, /sudo/)
})

// ------------------------------------------------------------------ review findings (2026-11-21)

const docsOf = input => input.split('---\n').map(text => parse(text))

test('review 1: the Secret cannot be read (not "not found"): exit 4, no new key, nothing applied', async () => {
  const kube = new FakeKube()
  const home = sandbox()
  assert.equal((await cli([...K8S, '--yes'], { run: kube.run, home })).code, 0)
  const key = kube.secret.SLATEBOX_KEY_ENCRYPTION_KEY
  const applies = kube.applies.length
  kube.secretError = 'Error from server (Forbidden): secrets "slatebox-env" is forbidden: User "dev" cannot get resource "secrets"'
  const result = await cli([...K8S, '--size', 'team', '--yes'], { run: kube.run, home })
  assert.equal(result.code, 4, result.stderr)
  assert.match(result.events.at(-1).message, /forbidden/)
  assert.equal(kube.applies.length, applies)
  assert.equal(kube.secret.SLATEBOX_KEY_ENCRYPTION_KEY, key)
})

test('review 1: preflight checks that the Secret can be read', async () => {
  const kube = new FakeKube({ denied: ['get secrets'] })
  const result = await cli([...K8S, '--yes'], { run: kube.run, home: sandbox() })
  assert.equal(result.code, 4)
  assert.ok(result.events.at(-1).denied.includes('get secrets in boards'))
})

test('review 1: the Secret is gone but the StatefulSet is there: refused until --new-encryption-key', async () => {
  const kube = new FakeKube()
  const home = sandbox()
  assert.equal((await cli([...K8S, '--yes'], { run: kube.run, home })).code, 0)
  const key = kube.secret.SLATEBOX_KEY_ENCRYPTION_KEY
  kube.secret = null
  const refused = await cli([...K8S, '--yes'], { run: kube.run, home })
  assert.equal(refused.code, 4, refused.stderr)
  assert.match(refused.events.at(-1).message, /--new-encryption-key/)
  const forced = await cli([...K8S, '--yes', '--new-encryption-key'], { run: kube.run, home })
  assert.equal(forced.code, 0, forced.stderr)
  assert.notEqual(kube.secret.SLATEBOX_KEY_ENCRYPTION_KEY, key)
})

test('review 7: a settings change that never gets ready puts the previous ConfigMap and Secret back (exit 5)', async () => {
  const kube = new FakeKube({ breakWhen: input => input.includes('SLATEBOX_AI') })
  const home = sandbox()
  assert.equal((await cli([...K8S, '--yes'], { run: kube.run, home })).code, 0)
  const before = docsOf(kube.applied)
  const result = await cli(['ai', 'add', 'kind=deepinfra,key=env:DI_KEY', '--yes', '--json'], { run: kube.run, home, env: { DI_KEY: 'di-0123456789abcdef' } })
  assert.equal(result.code, 5, result.stderr)
  const after = docsOf(kube.applies.at(-1))
  const pick = (docs, kind) => docs.find(doc => doc.kind === kind)
  assert.deepEqual(pick(after, 'Secret').stringData, pick(before, 'Secret').stringData, 'the previous Secret is back')
  assert.deepEqual(pick(after, 'ConfigMap').data, pick(before, 'ConfigMap').data, 'the previous settings are back')
  assert.deepEqual(pick(after, 'StatefulSet').spec, pick(before, 'StatefulSet').spec)
  assert.equal(kube.ready, true)
})

test('review 8: upgrading Kubernetes to a tag that cannot be resolved to a digest here is refused (exit 4), not "nothing"', async () => {
  const kube = new FakeKube()
  const home = sandbox()
  assert.equal((await cli([...K8S, '--yes'], { run: kube.run, home })).code, 0)
  const result = await cli(['upgrade', '--to', 'registry.example.com/slatebox/slatebox:2', '--yes', '--json'], { run: kube.run, home })
  assert.equal(result.code, 4, result.stderr)
  assert.match(result.events.at(-1).message, /@sha256:/)
})

test('review 13: an image built for another architecture than the nodes is refused before anything is applied', async () => {
  const ref = 'registry.example.com/slatebox/slatebox:arm'
  const kube = new FakeKube({ localImages: { [ref]: { Architecture: 'arm64' } }, nodeArch: 'amd64 amd64' })
  const result = await cli(['install', 'k8s', '--image', ref, '--ai', 'none', '--admin-email', 'ops@example.com', '--namespace', 'boards', '--json', '--yes'], { run: kube.run, home: sandbox() })
  assert.equal(result.code, 4, result.stderr)
  assert.match(result.events.at(-1).message, /arm64/)
  assert.equal(kube.applies.length, 0)
})

// The published-installer end-to-end run: with the image not on this computer, a plan assumed the
// oldest image's settings and refused a team address. This release's own image is known.
test('Kubernetes with this release\'s image and a team address: planned with the image\'s own settings, not refused', async () => {
  const kube = new FakeKube()
  const cloud = new FakeCloud()
  const result = await cli(['plan', 'k8s', '--team-address', 'acme', '--ai', 'none', '--admin-email', 'ops@example.com', '--json'], { run: kube.run, home: sandbox(), fetch: cloud.fetch, env: { SLATEBOX_CLOUD_URL: cloud.base } })
  assert.equal(result.code, 0, result.stderr)
  assert.doesNotMatch(result.stderr, /does not support a team address/)
  const plan = result.events.find(event => event.event === 'plan')
  assert.doesNotMatch(plan.warnings.join('\n'), /could not be read from it/, 'nothing is assumed for the pinned image')
})

// The wizard on Kubernetes with a team address to claim: two reviews (the claim, then the plan).
// "Change a section…" is offered at the first only: by the second the address is claimed, and
// choosing it used to throw past the wizard (exit 1, "✗ Change address").
test('wizard, Kubernetes with a team address: the second review has no "Change a section…", and cancels cleanly', async () => {
  const { richCli, KEY } = await import('./rich-fakes.mjs')
  const kube = new FakeKube()
  const cloud = new FakeCloud()
  const home = sandbox()
  const reviews = []
  const result = await richCli(['install', 'k8s', '--team-address', 'acme', '--ai', 'none', '--admin-email', 'ops@example.com', '--namespace', 'boards', '--no-sso', '--backups', 'off', '--size', 'small', '--mail-url-from', 'env:SMTP_URL', '--mobile', 'on', '--signup', 'invite'], {
    run: kube.run, fetch: cloud.fetch, home, env: { SLATEBOX_CLOUD_URL: cloud.base, SMTP_URL: 'smtp://u:p@h:587', DISPLAY: ':0' },
    io: { sleep: async () => {}, deviceLabel: 'test-box', openBrowser: () => {} },
    script: [
      [/◆ {2}.*Sign in and claim.*Cancel/, () => { reviews.push('claim'); return ['1', KEY.enter] }],
      ['Open it in your browser', 'n'],
      [/◆ {2}.*Install.*Cancel/, () => { reviews.push('plan'); return 'q' }],
    ],
  })
  assert.deepEqual(reviews, ['claim', 'plan'])
  assert.equal(result.code, 7, result.text.slice(-2000))
  assert.doesNotMatch(result.text, /✗ Change/)
  const second = result.text.slice(result.text.lastIndexOf('Plan: install'))
  assert.doesNotMatch(second, /Change a section/, 'not offered once the address is claimed')
  assert.match(result.text.slice(0, result.text.indexOf('Sign in and claim') + 200), /Change a section…/, 'offered at the claim review')
  assert.match(result.text, /■ Stopped\.|■ Canceled\./)
  assert.equal(kube.applies.length, 0, 'nothing applied')
})
