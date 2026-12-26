// The image build, read and played without Docker: what it takes from the internet is checked and tried again, its
// license texts are in the repository, and the library snapshot is made where the engine is, never taken over unseen
// (every image until 2.76.1 carried the committed one; 2.76.1's build ended on one 503 for a license text).
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { WAITS, fetchChecked } from '../build/fetch.mjs'

const at = path => new URL(`../${path}`, import.meta.url)
const read = path => readFileSync(at(path), 'utf8')
const sha256 = body => createHash('sha256').update(body).digest('hex')
const dockerfile = read('Dockerfile')
const steps = dockerfile.replace(/^#.*\n/gm, '').replace(/\\\n\s*/g, ' ').split('\n')

test('every file the build fetches itself goes through fetch.mjs, with its sha256', () => {
  const fetched = steps.filter(line => /https?:\/\//.test(line))
  assert.equal(fetched.length, 4, 'cloudflared and the Docker CLI, for two architectures')
  for (const line of fetched) assert.match(line, /^RUN node \/build\/fetch\.mjs "https:\/\/[^"]+" +[0-9a-f]{64} \/\S+$/)
  assert.deepEqual(steps.filter(line => /\b(curl|wget)\b/.test(line)), [])
  for (const line of steps.filter(line => /apt-get/.test(line))) assert.equal(line.match(/apt-get /g).length, line.match(/apt-get -o Acquire::Retries=5 /g)?.length, line)
})

test('fetch.mjs: tried again when the host fails, never when the answer is no or the file is another one', async () => {
  const body = Buffer.from('a program'), sum = sha256(body)
  const play = async (answers, wanted = sum) => {
    const waited = []
    let asked = 0
    const get = async () => { const next = answers[Math.min(asked, answers.length - 1)]; asked += 1; if (next instanceof Error) throw next; return next }
    const done = await fetchChecked('https://example.test/x', wanted, { get, wait: async s => { waited.push(s) }, log: () => {} }).then(got => got.toString(), error => error.message)
    return { done, asked, waited }
  }
  const ok = () => new Response(body), no = status => new Response('', { status })
  assert.deepEqual(await play([ok()]), { done: 'a program', asked: 1, waited: [] })
  assert.deepEqual(await play([no(503), new TypeError('fetch failed'), ok()]), { done: 'a program', asked: 3, waited: [2, 10] })
  const down = await play([no(503)])
  assert.deepEqual([down.asked, down.waited], [WAITS.length + 1, WAITS])
  assert.match(down.done, /could not be fetched in 5 tries \(answered 503\)/)
  const gone = await play([no(404)])
  assert.deepEqual([gone.asked, /answered 404/.test(gone.done)], [1, true])
  const other = await play([ok()], 'f'.repeat(64))
  assert.deepEqual([other.asked, /has the sha256/.test(other.done)], [1, true])
  await assert.rejects(fetchChecked('https://example.test/x', ''), /needs its sha256/)
})

test('the license texts of the pinned programs are kept here, of the very versions the Dockerfile names', () => {
  const list = read('build/licenses.sha256')
  const sums = [...list.matchAll(/^([0-9a-f]{64}) {2}(\S+)$/gm)]
  assert.equal(sums.length, 4)
  for (const [, sum, name] of sums) assert.equal(sha256(readFileSync(at(`licenses/third-party/${name}`))), sum, name)
  const arg = name => new RegExp(`^ARG ${name}=(\\S+)$`, 'm').exec(dockerfile)[1]
  for (const [name, version, address] of [['cloudflared', arg('CLOUDFLARED_VERSION'), 'cloudflared/%/'], ['docker-cli', arg('DOCKER_CLI_VERSION'), 'cli/v%/'], ['mongodb', arg('MONGO_VERSION'), 'mongo/r%/']]) {
    const line = list.split('\n').find(row => row.startsWith(`#   ${name} `))
    assert.ok(line.startsWith(`#   ${name} ${version} `) && line.includes(address.replace('%', version)), `${name} ${version}: bring the new version's license text (build/licenses.sha256)`)
  }
  assert.match(dockerfile, /cd \/licenses\/third-party && sha256sum -c \/build\/licenses\.sha256/)
  assert.match(dockerfile, /COPY --from=licenses \/licenses\/ \/opt\/slatebox\/licenses\//)
})

test('the library snapshot is made from the app and the engine of this image, and a release has no other', () => {
  const stage = dockerfile.slice(dockerfile.indexOf('FROM app-source AS library-snapshot'), dockerfile.indexOf('FROM app-source AS meteor-build'))
  assert.match(stage, /--out \/out --last \/library\/last .*\$\{RELEASE_VERSION:\+--release\}/)
  assert.doesNotMatch(stage, /COPY library\/last\/ \/out/, 'a script that did nothing leaves no snapshot, and the image stops there')
  assert.doesNotMatch(stage, /\|\||; *true/, 'a failure ends the build')
  assert.match(dockerfile.slice(dockerfile.indexOf('AS app-source'), dockerfile.indexOf('AS library-snapshot')), /COPY --from=engine \/out\/[^]*npm ci/, 'the packages, with the engine built for this image')
  assert.ok(dockerfile.indexOf('COPY --from=library-snapshot /out/ /opt/slatebox/library-snapshot/') > dockerfile.indexOf('COPY self-host/rootfs/ /'))
  assert.match(stage, /RUN node \/library\/scripts\/library-ready-build\.mjs --out \/ready\n/)
  assert.match(dockerfile, /COPY --from=library-snapshot \/ready\/ \/opt\/slatebox\/library-ready\//)
  // the committed one leaves rootfs/, so without the stage above the image has none
  const staging = read('stage-image.sh')
  assert.match(staging, /mv "\$stage\/self-host\/rootfs\/opt\/slatebox\/library-snapshot" "\$stage\/library\/last"/)
  assert.doesNotMatch(staging, /could not be refreshed/)
  // every script the snapshot's script needs is staged with it
  const staged = /archive "\$app_sha" (scripts\/[^|]+?) \|/.exec(staging)[1].split(' ')
  const needed = new Set(['scripts/library-snapshot-build.mjs', 'scripts/library-ready-build.mjs'])
  for (const file of needed) for (const [, name] of read(`../${file}`).matchAll(/(?:from|import)\s*\(?\s*['"]\.\/([\w.-]+)['"]/g)) needed.add(`scripts/${name}`)
  assert.deepEqual(staged.sort(), [...needed].sort())
  assert.ok(existsSync(at('rootfs/opt/slatebox/library-snapshot/index.json')) && readdirSync(at('rootfs/opt/slatebox/library-snapshot/packages')).length > 0)
})

test('a release whose library snapshot is older than its own build day is refused before it is published', () => {
  const workflow = readFileSync(new URL('../../.github/workflows/selfhost-image.yml', import.meta.url), 'utf8')
  const smoke = workflow.slice(workflow.indexOf('- name: Smoke test'), workflow.indexOf('- name:', workflow.indexOf('- name: Smoke test') + 10))
  assert.match(smoke, /set -euo pipefail/)
  assert.match(smoke, /library-snapshot\/index\.json \| jq -e --arg day "\$\(date -u -d '12 hours ago' \+%FT%TZ\)" '\.builtAt > \$day'/)
  // the check of its items, run here on the committed snapshot
  const [, check] = /docker exec smoke node -e '([^']*library-snapshot[^']*)'/.exec(smoke)
  const dir = mkdtempSync(join(tmpdir(), 'snapshot-smoke-'))
  try {
    cpSync(at('rootfs/opt/slatebox/library-snapshot'), dir, { recursive: true })
    const run = () => spawnSync(process.execPath, ['-e', check.replace('/opt/slatebox/library-snapshot/', `${dir}/`)], { encoding: 'utf8' })
    assert.equal(run().status, 0, run().stderr)
    const [{ id }] = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8')).items
    writeFileSync(join(dir, 'packages', `${id}.slatebox.json`), '')
    assert.deepEqual([run().status, run().stdout.includes(id)], [1, true])
    writeFileSync(join(dir, 'index.json'), '{"items":[]}')
    assert.equal(run().status, 1)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  assert.ok(workflow.indexOf('- name: Smoke test') < workflow.indexOf('imagetools create'), 'before the image gets a tag')
})

test('no test of the first installation depends on another one\'s having finished: each asks for what it needs', () => {
  // On 2026-12-26 one check ended the first test before the installation was set up, and three good tests after it went red too.
  const [head, ...tests] = read('tests/lifecycle.test.mjs').split(/^test\(/m)
  assert.match(head, /async function installed\(\)/)
  const sharing = tests.filter(text => /\bbox\./.test(text))
  assert.ok(sharing.length >= 6)
  assert.match(sharing[0], /^'first start:/, 'the one that sees it before it is set up')
  for (const text of sharing.slice(1)) assert.match(text, /^.*async \(\) => \{\n  await installed\(\)\n/, text.split('\n')[0])
  for (const text of tests) assert.doesNotMatch(text, /\bfirstSecrets\b|\(slate\b|\bslate = /, text.split('\n')[0])
})
