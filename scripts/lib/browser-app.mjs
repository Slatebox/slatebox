// A built app of its own for the browser tests: a throwaway MongoDB, the relay and the app on free ports of this computer,
// each kind of start (SETUPS) with the settings its tests ask for. Nothing here reaches Slatebox's servers, a payment
// service or a real model (scripts/lib/no-outside.cjs, scripts/browser-model.mjs).
import { spawn } from 'node:child_process'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { chmodSync, closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer as createWeb, request } from 'node:http'
import { connect, createServer } from 'node:net'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findMongod } from '../rooms-mongo.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const sleep = (ms) => new Promise((done) => setTimeout(done, ms))
const merge = (into, from) => {
  for (const [key, value] of Object.entries(from ?? {})) into[key] = value && typeof value === 'object' && !Array.isArray(value) ? merge(into[key] && typeof into[key] === 'object' ? into[key] : {}, value) : value
  return into
}
const withoutNotes = (value) => {
  if (value && typeof value === 'object') for (const key of Object.keys(value)) if (key.startsWith('//')) delete value[key]; else withoutNotes(value[key])
  return value
}
const madeUp = (kind) => [kind, 'test', 'stand', 'in'].join('_')
const model = (at, use) => ({ ai: { connections: { standin: { type: 'openai-compatible', baseUrl: `http://127.0.0.1:${at.model}/v1`, model: 'stand-in', apiKey: 'not-a-key' } }, use } })
const SELF_HOSTED = { env: 'selfhost', edition: 'selfhost', instanceName: 'Test' }
const ownServer = (at) => ({ public: { env: 'selfhost', edition: 'selfhost', instanceName: 'Roscoe' }, cloud: { origin: `http://127.0.0.1:${at.cloud}` } })
const agentsHere = { helpers: ['mcp'], settings: (at) => ({ connectors: { devOrigins: [`http://127.0.0.1:${at.mcp}`] } }), env: () => ({ NODE_ENV: 'development' }), spec: (at) => ({ SLATEBOX_MCP: `http://127.0.0.1:${at.mcp}` }) }
// This computer as Slatebox Cloud, with the meter on: --cloud-build names a build and the key it accepts.
const cloudHere = (at, given) => ({
  public: { edition: 'cloud', stripe: { inApp: true, publishableKey: madeUp('pk') } }, stripePrivateKey: madeUp('sk'),
  enterprise: { cloudLibrary: false, license: readFileSync(join(given['cloud-build'], 'license'), 'utf8').trim() },
  metering: { enabled: true, proRequiredFrom: 'now' }, ...model(at, { default: 'standin' }),
})
const NO_FREE_REQUESTS = { guestPerDay: 0, unconfirmedPerDay: 0, memberPerDay: 0 }

/**
 * The kinds of start. host: the address people use. settings, env, spec: (at) => settings merged over the example's, the
 * app's environment, the tests' environment; at holds the ports. helpers: processes beside the app; proxy: one in front of
 * it. after: documents set in the database once the app is up. build: the option that names another build than the one
 * tested. Every start is a server whose first setup is done.
 */
export const SETUPS = Object.freeze({
  // Everything a test asks for that changes nothing for the others: several teams, sign-in providers with made-up ids and
  // the test provider, repository maps, infographics, Join by phone, a key for stored secrets.
  usual: {},
  // Opened by a name, as passkeys want, and Google by a full page instead of a window.
  'sign-in': { host: 'localhost', env: () => ({ SLATEBOX_GOOGLE_LOGIN_STYLE: 'redirect' }) },
  relay: { relay: 'control', settings: (at) => ({ relay: { controlUrl: `http://127.0.0.1:${at.control}` } }), spec: (at) => ({ RELAY_CONTROL: `http://127.0.0.1:${at.control}` }) },
  // Connections to servers on this computer are for development only.
  'outside-agents': agentsHere,
  // The same, for a file that connects the address the one above puts in the library.
  'an-outside-agent': agentsHere,
  // Somebody's own server with no mail set up, and a model on this computer, which Slatebox Cloud refuses, for reviews.
  'own-server-plain': { helpers: ['model'], settings: (at) => ({ public: SELF_HOSTED, ...model(at, { library: 'standin' }) }) },
  // The icon search and the shape model are the test file's own server.
  shapes: {
    settings: (at) => ({
      public: SELF_HOSTED,
      nounProject: { key: 'test-key', secret: 'test-secret', apiOrigin: `http://127.0.0.1:${at.shapes}` },
      ai: { connections: { mock: { type: 'openai-compatible', baseUrl: `http://127.0.0.1:${at.shapes}/v1`, model: 'mock-shape', apiKey: 'test-key' } }, use: { shape: 'mock' } },
    }),
    spec: (at) => ({ SLATEBOX_SHAPE_MOCK_PORT: at.shapes }),
  },
  cloud: { settings: () => ({ public: { edition: 'cloud' } }) },
  // Slatebox Cloud's free agent requests, which a guest has too. They are counted per network address, so a proxy in front
  // of the app names one, as the real one does.
  'cloud-free': { build: 'cloud-build', helpers: ['model'], proxy: true, settings: cloudHere, env: () => ({ SLATEBOX_START_TEXT_TALK: '1', HTTP_FORWARDED_COUNT: '1' }) },
  // Slatebox Cloud with nothing free.
  'cloud-key': {
    build: 'cloud-build', helpers: ['model'], settings: (at, given) => merge(cloudHere(at, given), { metering: { agentAllowance: NO_FREE_REQUESTS } }),
    // the first start stores its own amounts, and stored ones win; the app reads them again within a few seconds
    after: [{ in: 'systemSettings', _id: 'metering', set: { 'free.proRequiredFrom': 'now', ...Object.fromEntries(Object.entries(NO_FREE_REQUESTS).map(([key, value]) => [`agentAllowance.${key}`, value])) } }], settle: 16000,
  },
  'own-server': { host: 'roscoe.test', helpers: ['cloud'], settings: ownServer, spec: (at) => ({ SLATEBOX_HOST: 'roscoe.test', SLATEBOX_CLOUD: `http://127.0.0.1:${at.cloud}`, SLATEBOX_PHASE: 'selfhost' }), promote: 'promote-own' },
  'own-server-as-cloud': { host: 'roscoe.test', helpers: ['cloud'], settings: (at) => merge(ownServer(at), { public: { env: 'dev', edition: 'cloud' } }), spec: (at) => ({ SLATEBOX_HOST: 'roscoe.test', SLATEBOX_CLOUD: `http://127.0.0.1:${at.cloud}`, SLATEBOX_PHASE: 'cloud' }), promote: 'promote-own' },
  // Cards that are offered on test.slatebox.com only: the app and the browser take that name for this computer.
  'test-address': { settings: () => ({ public: { baseUrl: 'https://test.slatebox.com' } }), browserHost: 'test.slatebox.com', origin: { 'places-discover': 'test.slatebox.com' } },
  'two-versions': { host: 'localhost', before: true, env: () => ({ AUTOUPDATE_VERSION: 'one-version' }), spec: (at) => ({ GUEST_ROLLOUT_NEW: `http://localhost:${at.app}`, GUEST_ROLLOUT_OLD: `http://localhost:${at.before}` }) },
})

/** The folder with main.js in it: the one named, or bundle/ inside it. */
export function builtApp(folder) {
  for (const dir of [resolve(folder), resolve(folder, 'bundle')]) if (existsSync(join(dir, 'main.js')) && existsSync(join(dir, 'programs/server'))) return dir
  throw new Error(`${folder} is not a built app (no main.js and programs/server in it)`)
}
/** The relay's checkout: RELAY_REPO, or y-websocket beside this one. */
export function relayDir(env = process.env) {
  const dir = resolve(env.RELAY_REPO || join(root, '../y-websocket'))
  if (!existsSync(join(dir, 'bin/server.js'))) throw new Error(`no relay in ${dir}: RELAY_REPO names its checkout`)
  return dir
}
function driverIn(build) {
  const npm = join(build, 'programs/server/npm/node_modules/meteor/npm-mongo/node_modules/mongodb')
  const own = join(build, 'programs/server/npm/node_modules/mongodb')
  const dir = [npm, own].find((path) => existsSync(join(path, 'package.json')))
  if (!dir) throw new Error(`no MongoDB driver in ${build}`)
  return dir
}

const isFree = (port, host) => new Promise((done) => { const server = createServer(); server.once('error', () => done(false)); server.listen(port, host, () => server.close(() => done(true))) })
const PORTS = ['app', 'relay', 'mongo', 'control', 'mcp', 'model', 'shapes', 'cloud', 'before', 'behind']
const taken = new Set()
/** Free ports in a row, also free of the other apps this run starts. */
async function freePorts() {
  for (let i = 0; i < 200; i += 1) {
    const base = 46000 + Math.floor(Math.random() * 300) * 10
    if (taken.has(base)) continue
    taken.add(base)
    const free = await Promise.all(PORTS.flatMap((_, n) => ['127.0.0.1', '::'].map((host) => isFree(base + n, host))))
    if (free.every(Boolean)) return Object.fromEntries(PORTS.map((name, n) => [name, base + n]))
  }
  throw new Error('no free ports between 46000 and 49000')
}
const answers = async (url, seconds, child) => {
  for (const end = Date.now() + seconds * 1000; Date.now() < end && child.exitCode === null;) {
    if (await fetch(url, { redirect: 'manual' }).then((one) => one.status < 500, () => false)) return true
    await sleep(500)
  }
  return false
}
const script = (path, text) => { writeFileSync(path, `#!/bin/sh\n${text}\n`); chmodSync(path, 0o755); return path }

/** What a proxy before the app does: a visitor's network address in X-Forwarded-For, on pages and sockets. */
function proxy(port, to) {
  const from = '203.0.113.7', server = createWeb((req, res) => {
    const up = request({ host: '127.0.0.1', port: to, method: req.method, path: req.url, headers: { ...req.headers, 'x-forwarded-for': from } }, (answer) => { res.writeHead(answer.statusCode, answer.rawHeaders); answer.pipe(res) })
    up.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end() })
    res.on('close', () => up.destroy())
    req.pipe(up)
  })
  server.on('upgrade', (req, socket, head) => {
    const up = connect(to, '127.0.0.1', () => {
      const lines = []
      for (let i = 0; i < req.rawHeaders.length; i += 2) if (req.rawHeaders[i].toLowerCase() !== 'x-forwarded-for') lines.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`)
      up.write(`${req.method} ${req.url} HTTP/1.1\r\n${lines.join('\r\n')}\r\nx-forwarded-for: ${from}\r\n\r\n`)
      if (head.length) up.write(head)
      up.pipe(socket)
      socket.pipe(up)
    })
    for (const [one, other] of [[up, socket], [socket, up]]) { one.on('error', () => other.destroy()); one.on('close', () => other.destroy()) }
  })
  return new Promise((done) => server.listen(port, '127.0.0.1', () => done(server)))
}

/** Starts one kind of app. → { env(name): the tests' environment, stop(), logs } */
export async function startApp({ build: tested, before, setup: name, work, given = {}, chromium }) {
  const setup = SETUPS[name], build = setup.build ? builtApp(given[setup.build]) : tested, at = await freePorts(), dir = join(work, `app-${name}`), children = []
  mkdirSync(join(dir, 'db'), { recursive: true })
  const logOf = (label) => join(dir, `${label}.log`)
  const run = (label, command, args, options = {}) => {
    const file = openSync(logOf(label), 'a')
    const child = spawn(command, args, { cwd: root, ...options, stdio: ['ignore', file, file] })
    closeSync(file)
    child.label = label
    child.on('error', () => {})
    children.push(child)
    return child
  }
  const lastLine = (label) => { const lines = readFileSync(logOf(label), 'utf8').trim().split('\n'); return (lines.findLast((line) => /error/i.test(line)) ?? lines.at(-1) ?? '').slice(0, 300) }
  const logs = () => readdirSync(dir).filter((file) => /\.(log|jsonl)$/.test(file) && file !== 'mongo.log').map((file) => join(dir, file))
  const gone = (child) => child.exitCode !== null || child.signalCode !== null
  let front
  const stop = async () => {
    front?.close()
    front?.closeAllConnections()
    for (const child of children.toReversed()) {
      if (gone(child)) continue
      child.kill('SIGTERM')
      for (let i = 0; i < 40 && !gone(child); i += 1) await sleep(250)
      if (!gone(child)) child.kill('SIGKILL')
    }
  }
  try {
    const mongod = run('mongo', findMongod(), ['--dbpath', join(dir, 'db'), '--port', at.mongo, '--bind_ip', '127.0.0.1', '--replSet', 'rs0', '--wiredTigerCacheSizeGB', '0.5', '--quiet'])
    const { MongoClient } = createRequire(import.meta.url)(driverIn(build))
    const mongo = `mongodb://127.0.0.1:${at.mongo}/meteor`
    let client
    for (let i = 0; !client; i += 1) {
      try { client = await MongoClient.connect(`${mongo}?directConnection=true`, { serverSelectionTimeoutMS: 1000 }) } catch (error) { if (i > 30 || gone(mongod)) throw error }
    }
    await client.db('admin').command({ replSetInitiate: { _id: 'rs0', members: [{ _id: 0, host: `127.0.0.1:${at.mongo}` }] } })
    while (!(await client.db('admin').command({ hello: 1 })).isWritablePrimary) await sleep(200)
    const store = async (docs = []) => { for (const doc of docs) await client.db().collection(doc.in).updateOne({ _id: doc._id }, { $set: doc.set }, { upsert: true }) }
    await store([{ in: 'systemSettings', _id: 'selfHostSetup', set: { completedAt: new Date() } }])

    const host = setup.host ?? '127.0.0.1', origin = `http://${host}:${at.app}`
    const publicKey = randomBytes(16).toString('hex'), secretKey = randomBytes(32).toString('hex')
    const settings = withoutNotes(JSON.parse(readFileSync(join(root, 'web/app/settings.example.json'), 'utf8')))
    merge(settings, { slateboxAPI: { publicKey, secretKey }, public: { baseUrl: origin, wsUrl: `ws://127.0.0.1:${at.relay}` }, repoMap: { on: true } })
    merge(settings, setup.settings?.(at, given))
    const { PORT, NODE_OPTIONS, MONGO_URL, ROOT_URL, METEOR_SETTINGS, ...clean } = process.env // eslint-disable-line no-unused-vars
    const relayEnv = { ...clean, HOST: '127.0.0.1', PORT: at.relay, API_KEYS: JSON.stringify([{ name: 'slatebox', publicKey, secretKey }]) }
    if (setup.relay === 'control') run('relay', process.execPath, ['scripts/relay-test-control.mjs'], { env: { ...relayEnv, RELAY_REPO: relayDir(), CONTROL_PORT: at.control } })
    else run('relay', process.execPath, ['bin/server.js'], { cwd: relayDir(), env: relayEnv })
    const modelLog = join(dir, 'model.jsonl')
    for (const helper of setup.helpers ?? []) {
      if (helper === 'model') run('model', process.execPath, ['scripts/browser-model.mjs', at.model], { env: { ...clean, MODEL_LOG: modelLog } })
      if (helper === 'mcp') run('mcp', process.execPath, ['scripts/mcp-test-servers.mjs', at.mcp])
      if (helper === 'cloud') {
        const { publicKey: spki, privateKey } = generateKeyPairSync('ed25519'), key = join(dir, 'cloud-key.json')
        writeFileSync(key, JSON.stringify({ kid: 'browser-run', privateKey: privateKey.export({ type: 'pkcs8', format: 'pem' }), spki: spki.export({ type: 'spki', format: 'der' }).toString('base64') }), { mode: 0o600 })
        run('cloud', process.execPath, ['--import', './scripts/enterprise-resolve.mjs', 'scripts/fake-slatebox-cloud.mjs', at.cloud, key, `${host}=http://127.0.0.1:${at.app}`])
      }
    }
    const appEnv = {
      ...clean, NODE_OPTIONS: `--require ${join(root, 'scripts/lib/no-outside.cjs')}`, MONGO_URL: `${mongo}?replicaSet=rs0`, METEOR_SETTINGS: JSON.stringify(settings),
      SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64'), SLATEBOX_TELEMETRY: 'off', SLATEBOX_UPDATES: 'off', SLATEBOX_LIBRARY_SYNC: 'off', SLATEBOX_CLOUD_URL: 'http://127.0.0.1:9',
      SLATEBOX_INFOGRAPHICS: '1', SLATEBOX_REPO_MAP: 'on', SLATEBOX_MULTI_TEAM: '1', SLATEBOX_PROBE_IDP: '1', SLATEBOX_ROOMS: '1',
      SLATEBOX_GOOGLE_CLIENT_ID: 'stand-in.apps.googleusercontent.com', SLATEBOX_GOOGLE_CLIENT_SECRET: 'stand-in', SLATEBOX_GITHUB_CLIENT_ID: 'Iv1.standin', SLATEBOX_GITHUB_CLIENT_SECRET: 'stand-in',
      ...setup.env?.(at, given),
    }
    if (setup.proxy) front = await proxy(at.app, at.behind)
    const versions = [['app', build, at.app], ...(setup.before ? [['before', before, at.before]] : [])]
    for (const [label, folder, port] of versions) {
      const child = run(label, process.execPath, ['main.js'], { cwd: folder, env: { ...appEnv, PORT: setup.proxy ? at.behind : port, ROOT_URL: `http://${host}:${port}` } })
      if (!await answers(`http://127.0.0.1:${port}/`, 240, child)) throw new Error(`${label} gave no answer (${name}): ${lastLine(label)}`)
    }
    const lost = children.find(gone)
    if (lost) throw new Error(`${lost.label} stopped (${name}): ${lastLine(lost.label)}`)
    if (setup.after) { await store(setup.after); await sleep(setup.settle ?? 0) }
    await client.close()

    // what the tests call: promote, mark-paid and mongosh, each on this app's own database
    const bin = join(dir, 'bin'), db = `exec "${process.execPath}" "${join(root, 'scripts/lib/local-db.mjs')}"`
    mkdirSync(bin)
    script(join(bin, 'mongosh'), `${db} shell "$@"`)
    const promote = script(join(bin, 'promote'), `${db} ${setup.promote ?? 'promote'} "$@"`), paid = script(join(bin, 'mark-paid'), `${db} mark-paid`)
    let browser = chromium
    if (setup.browserHost) browser = script(join(bin, 'chromium'), `exec "${chromium}" --host-resolver-rules="MAP ${setup.browserHost} 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost" "$@"`)
    const env = (file) => ({
      ...clean, PATH: `${bin}:${process.env.PATH}`, SLATEBOX_ORIGIN: setup.origin?.[file] ? `http://${setup.origin[file]}:${at.app}` : origin, SLATEBOX_CHROMIUM: browser,
      SLATEBOX_MONGO: mongo, SLATEBOX_LIVE_MONGO_URL: `${mongo}?directConnection=true`, SLATEBOX_TEST_MONGODB_DRIVER: driverIn(build), SLATEBOX_PROMOTE: promote, SLATEBOX_MARK_PAID: paid, SLATEBOX_RELAY: '1',
      ...((setup.helpers ?? []).includes('model') && { SLATEBOX_AI_LOG: modelLog }), ...Object.fromEntries(Object.entries(setup.spec?.(at) ?? {}).map(([key, value]) => [key, String(value)])),
    })
    return { origin, env, stop, dir, logs }
  } catch (error) { await stop(); throw Object.assign(error, { logs: logs() }) }
}

/** Playwright's own Chromium without a window, where it is installed; its full Chromium otherwise. */
export function headlessChromium(executable) {
  const [, home, revision] = /^(.*)\/chromium-(\d+)\//.exec(executable) ?? []
  const shells = home ? join(home, `chromium_headless_shell-${revision}`) : ''
  const platform = shells && existsSync(shells) ? readdirSync(shells).find((dir) => dir.startsWith('chrome')) : null
  const shell = platform && ['chrome-headless-shell', 'headless_shell'].map((file) => join(shells, platform, file)).find((path) => existsSync(path))
  return shell || (existsSync(executable) ? executable : null)
}
