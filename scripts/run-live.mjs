// Runs live tests against a finished build of the app, with a database made for the run and removed after it.
//
//   npm run test:server-access:live -- <the folder of the built app: the one holding main.js>
//
// With SLATEBOX_APP_URL (a local app that is already running) and no folder, the tests use that app; any address but this
// machine's own is refused. With neither, nothing can be proved: this says NOT RUN and fails. So does a named file that ran no
// test or skipped all of them; where only some were skipped, they are named (live-counts.mjs).
import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { appUrl, onThisMachine } from './ddp-client.mjs'
import { nothingTested } from './live-counts.mjs'
import { openReplicaSet } from './mongo-replset.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const given = process.argv.slice(2)
const tests = given.filter((arg) => arg.endsWith('.test.mjs'))
const folder = given.find((arg) => !tests.includes(arg))

const ended = (child) => new Promise((done) => { child.once('error', () => done(1)); child.once('exit', (code) => done(code ?? 1)) })
async function runTests(env) {
  const dir = mkdtempSync(join(tmpdir(), 'slatebox-live-counts-')), counted = join(dir, 'tests')
  try {
    const code = await ended(spawn(process.execPath,
      ['--import', './scripts/one-engine.mjs', '--import', './scripts/enterprise-resolve.mjs', '--test', '--test-concurrency=1',
        '--test-reporter=spec', '--test-reporter-destination=stdout', '--test-reporter=./scripts/live-counts.mjs', `--test-reporter-destination=${counted}`, ...tests],
      { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } }))
    const { problems, notes } = nothingTested(tests.map((file) => resolve(root, file)), existsSync(counted) ? readFileSync(counted, 'utf8') : '')
    for (const line of [...notes, ...problems]) console.error(line)
    return code || (problems.length ? 1 : 0)
  } finally { rmSync(dir, { recursive: true, force: true }) }
}

const freePort = () => new Promise((ok, fail) => {
  const server = createServer().once('error', fail)
  server.listen(0, '127.0.0.1', () => { const { port } = server.address(); server.close(() => ok(port)) })
})

// The example settings without their notes (keys that begin with //).
const plain = (value) => (Array.isArray(value) ? value.map(plain) : value && typeof value === 'object'
  ? Object.fromEntries(Object.entries(value).filter(([key]) => !key.startsWith('//')).map(([key, inner]) => [key, plain(inner)])) : value)

async function withApp(main) {
  const keys = { publicKey: randomBytes(16).toString('hex'), secretKey: randomBytes(32).toString('hex') }
  // a passkey belongs to a name, never to a bare IP address: SLATEBOX_LIVE_HOST=localhost for the tests that use one
  const host = process.env.SLATEBOX_LIVE_HOST === 'localhost' ? 'localhost' : '127.0.0.1'
  const port = await freePort(), url = `http://${host}:${port}`, dir = mkdtempSync(join(tmpdir(), 'slatebox-live-'))
  const settings = plain(JSON.parse(readFileSync(join(root, 'web/app/settings.example.json'), 'utf8')))
  // The older live-room credential is on, so its test runs too. No relay runs here: the tests only read what is handed out.
  Object.assign(settings, { slateboxAPI: keys, relay: { ...settings.relay, legacy: true }, public: { ...settings.public, baseUrl: url, wsUrl: 'ws://127.0.0.1:1' } })
  // marked as a self-hosted server's start marks it (self-host/rootfs/opt/slatebox/lib/configure.mjs): SLATEBOX_LIVE_SELF_HOST=1
  if (process.env.SLATEBOX_LIVE_SELF_HOST === '1') settings.public.env = 'selfhost'
  // "Single sign-on only", with a provider the tests play at SLATEBOX_LIVE_ISSUER (SLATEBOX_LIVE_SSO_ONLY=1)
  const issuer = process.env.SLATEBOX_LIVE_SSO_ONLY === '1' ? `http://127.0.0.1:${await freePort()}` : null
  if (issuer) {
    settings.sso = { enabled: true, only: true, issuer, clientId: 'slatebox', clientSecret: randomBytes(16).toString('hex'), stateKey: randomBytes(32).toString('base64url'),
      authorizationEndpoint: `${issuer}/authorize`, tokenEndpoint: `${issuer}/token`, jwksUri: `${issuer}/jwks`, redirectUri: `${url}/sso/callback` }
    settings.public.sso = { enabled: true, only: true } // what browsers see, as a self-hosted server's start writes both
  }
  writeFileSync(join(dir, 'keys.json'), JSON.stringify(keys), { mode: 0o600 })
  const database = await openReplicaSet('SLATEBOX_LIVE_MONGO_PORT')
  const mongoUrl = `mongodb://${database.client.options.hosts[0]}/slatebox_live_${randomBytes(4).toString('hex')}?replicaSet=rs0`
  let app, log = ''
  try {
    app = spawn(process.execPath, [main], { cwd: resolve(main, '..'), stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PORT: String(port), BIND_IP: '127.0.0.1', ROOT_URL: url,
      MONGO_URL: mongoUrl, METEOR_SETTINGS: JSON.stringify(settings) } })
    for (const stream of [app.stdout, app.stderr]) stream.on('data', (part) => { log = (log + part).slice(-8000) })
    let gone = false
    ended(app).then(() => { gone = true })
    const until = Date.now() + 180000
    while (!(await fetch(url + '/livez').then((answer) => answer.ok, () => false))) {
      if (gone || Date.now() > until) throw new Error(`NOT RUN: the app ${gone ? 'stopped' : 'did not answer'}.\n${log}`)
      await new Promise((next) => setTimeout(next, 500))
    }
    const code = await runTests({ SLATEBOX_APP_URL: url, SLATEBOX_LIVE_MONGO_URL: mongoUrl, ...(issuer && { SLATEBOX_LIVE_ISSUER: issuer }), SLATEBOX_HOOK_KEYS: join(dir, 'keys.json') })
    if (code) console.error(`== the app's last lines\n${log}`)
    return code
  } finally {
    if (app && app.exitCode === null && app.signalCode === null) { const stopped = ended(app); app.kill(); await Promise.race([stopped, new Promise((late) => setTimeout(late, 15000).unref())]); app.kill('SIGKILL') }
    await database.close()
    rmSync(dir, { recursive: true, force: true })
  }
}

const main = folder && resolve(folder, 'main.js')
if (!tests.length) throw new Error('Name a test file.')
if (main && !existsSync(main)) throw new Error(`NOT RUN: there is no built app in ${folder} (no main.js).`)
if (!main && appUrl()) onThisMachine(appUrl())
if (!main && !appUrl()) {
  console.error('NOT RUN: needs a running app. Give the folder of a built app: npm run test:server-access:live -- <folder>')
  process.exitCode = 1
} else process.exitCode = main ? await withApp(main) : await runTests({})
