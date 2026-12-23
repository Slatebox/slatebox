// The three-container kit (COMPOSE-KIT.md) and SLATEBOX_KEY_ENCRYPTION_KEY: ./run init makes one, a second init leaves it as
// it is, compose.yaml hands it to the app, and an app without one starts and says so in one line. The kit's own scripts run
// here, with a stand-in for the docker command that starts init.mjs as the image would.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { chmodSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { loadMasterKey, masterKeyNotice } from '../../web/app/server/metering/vault.mjs'

const KIT = fileURLToPath(new URL('..', import.meta.url))
const NAME = 'SLATEBOX_KEY_ENCRYPTION_KEY'
const keyIn = (text) => [...text.matchAll(/^SLATEBOX_KEY_ENCRYPTION_KEY='(.*)'$/gm)].map((match) => match[1])

// `docker run ... -e NAME ... --entrypoint sh IMAGE -ec SCRIPT`: the script, with only the variables named by -e, as in a container.
// `docker compose ...`: written down with the variables it was given.
const DOCKER = `#!${process.execPath}
const { spawnSync } = require('node:child_process')
const args = process.argv.slice(2)
if (args[0] === 'compose') {
  if (args[1] !== 'version') require('node:fs').writeFileSync(process.env.STAND_IN + '/compose.json', JSON.stringify([args, process.env]))
  process.exit(0)
}
const env = { PATH: process.env.PATH }
args.forEach((arg, at) => {
  if (arg !== '-e') return
  const [name, ...value] = args[at + 1].split('=')
  if (value.length) env[name] = value.join('=')
  else if (process.env[name] !== undefined) env[name] = process.env[name]
})
const script = args.at(-1).replaceAll('/tmp/instance', process.env.STAND_IN + '/instance-' + process.pid)
process.exit(spawnSync('sh', ['-ec', script], { env, stdio: 'inherit' }).status ?? 1)
`

function kit(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'slatebox-kit-')))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  writeFileSync(join(dir, 'docker'), DOCKER)
  chmodSync(join(dir, 'docker'), 0o755)
  const { [NAME]: _own, ...rest } = process.env
  const file = join(dir, 'state', 'instance.env')
  const run = (args, env = {}) => spawnSync('sh', [join(KIT, 'run'), ...args], {
    encoding: 'utf8',
    env: { ...rest, PATH: `${dir}:${process.env.PATH}`, STAND_IN: dir, SLATEBOX_STATE: join(dir, 'state'), APP_IMAGE: 'app:test', COLLAB_IMAGE: 'collab:test', ...env },
  })
  return { dir, file, run, saved: () => readFileSync(file, 'utf8'), init: (env) => run(['init'], env) }
}

test('init makes a key the app can use, never prints it, and a second init finds the same one', (t) => {
  const { init, saved } = kit(t)
  const first = init()
  assert.equal(first.status, 0, first.stderr)
  const before = saved()
  const [key, ...more] = keyIn(before)
  assert.deepEqual(more, [])
  assert.ok(loadMasterKey({ [NAME]: key }), 'the app reads it as a key')
  assert.ok(!`${first.stdout}${first.stderr}`.includes(key), 'not printed')
  const second = init()
  assert.notEqual(second.status, 0)
  assert.match(second.stderr, /Existing settings were preserved/)
  assert.equal(saved(), before, 'nothing in the file changed')
  // ... nor with another key in the environment
  init({ [NAME]: randomBytes(32).toString('base64') })
  assert.equal(saved(), before)
})

test('two servers never get the same key, and a key that is given is kept', (t) => {
  const [one, two, three] = [kit(t), kit(t), kit(t)]
  one.init()
  two.init()
  assert.notEqual(keyIn(one.saved())[0], keyIn(two.saved())[0])
  const given = randomBytes(32).toString('base64')
  assert.equal(three.init({ [NAME]: given }).status, 0)
  assert.deepEqual(keyIn(three.saved()), [given])
})

test('a given value that is no key stops init, unprinted, and leaves nothing behind', (t) => {
  const { init, saved } = kit(t)
  const wrong = init({ [NAME]: 'surely-not-a-key' })
  assert.notEqual(wrong.status, 0)
  assert.match(wrong.stderr, /must be 32 random bytes in base64/)
  assert.ok(!wrong.stderr.includes('surely-not-a-key'))
  assert.throws(saved, { code: 'ENOENT' })
})

test('the line for an existing server adds one key, and leaves a key that is there alone', (t) => {
  const { dir, file, init } = kit(t)
  init()
  const line = /^grep .*SLATEBOX_KEY_ENCRYPTION_KEY.*$/m.exec(readFileSync(join(KIT, 'COMPOSE-KIT.md'), 'utf8'))[0].replaceAll('.state/', `${join(dir, 'state')}/`)
  const run = () => assert.equal(spawnSync('sh', ['-c', line], { encoding: 'utf8' }).status, 0)
  const made = readFileSync(file, 'utf8')
  const [key] = keyIn(made)
  const without = made.replace(/^SLATEBOX_KEY_ENCRYPTION_KEY=.*\n/m, '')
  assert.ok(!without.includes(NAME))
  // however an operator wrote it
  for (const kept of [made, `${without}${NAME}=${key}\n`, `${without}${NAME}="${key}"\n`, `${without}export ${NAME}='${key}'\n`, `${without}${NAME}=${key}`]) {
    writeFileSync(file, kept)
    run()
    assert.equal(readFileSync(file, 'utf8'), kept, 'a key that is there stays the only one')
  }
  for (const old of [without, `${without}${NAME}=''\n`, `${without}${NAME}=\n`, `${without}# ${NAME}='${key}'\n`, without.trimEnd()]) {
    writeFileSync(file, old)
    run()
    const added = readFileSync(file, 'utf8')
    assert.ok(added.startsWith(`${old}\n`), 'only added to, on a line of its own')
    assert.ok(loadMasterKey({ [NAME]: keyIn(added).at(-1) }))
    run()
    assert.equal(readFileSync(file, 'utf8'), added, 'the same line twice adds one key')
  }
})

test('the server\'s key comes from its file, whatever the shell has', (t) => {
  const { dir, init, run } = kit(t)
  assert.equal(init().status, 0)
  for (const other of [randomBytes(32).toString('base64'), '']) {
    const up = run(['up', '-d'], { [NAME]: other })
    assert.equal(up.status, 0, up.stderr)
    const [args, env] = JSON.parse(readFileSync(join(dir, 'compose.json'), 'utf8'))
    assert.deepEqual(args.slice(0, 3), ['compose', '--env-file', join(dir, 'state', 'instance.env')])
    assert.deepEqual(args.slice(-2), ['up', '-d'])
    assert.ok(!(NAME in env), 'Compose would take the one of the shell')
  }
})

test('compose hands the key to the app, and does not ask for one', () => {
  const compose = readFileSync(join(KIT, 'compose.yaml'), 'utf8')
  const app = compose.slice(compose.indexOf('\n  app:\n'))
  assert.match(app, /^ {6}SLATEBOX_KEY_ENCRYPTION_KEY: \$\{SLATEBOX_KEY_ENCRYPTION_KEY:-\}$/m)
  assert.equal(compose.match(/^ *SLATEBOX_KEY_ENCRYPTION_KEY:/gm).length, 1, 'the app alone gets it')
})

test('a server without a key says once what does not work; one with a key says nothing', () => {
  assert.equal(masterKeyNotice({ [NAME]: randomBytes(32).toString('base64') }), null)
  for (const [value, why] of [[undefined, 'is not set'], ['', 'is not set'], ['surely-not-a-key', 'is not 32 bytes in base64']]) {
    const line = masterKeyNotice({ [NAME]: value })
    assert.ok(line.startsWith(`${NAME} ${why}:`))
    assert.ok(!line.includes('\n') && !line.includes('surely-not-a-key'))
  }
  assert.match(readFileSync(new URL('../../web/app/server/main.js', import.meta.url), 'utf8'), /^import '\.\/metering\/key-notice'$/m)
})
