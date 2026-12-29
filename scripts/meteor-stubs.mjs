// Meteor stand-ins for plain node tests (MIT, test support): load a Meteor server file under
// `node --test` and call its methods and publications as a person would, instead of reading its
// source as text (2026-12-11 audit C4: a regex pin checks that a line exists, not that the method
// enforces it).
//
// Use it first in a test file (it registers module hooks when it loads; `--import ./scripts/meteor-stubs.mjs`
// works too), then import the server file dynamically:
//
//   import { meteor } from './meteor-stubs.mjs'
//   meteor.mock('server/growth/meteor', { growthStep() {} })   // before the import that reaches it
//   await import('../web/app/server/methods/slateAccess.js')
//   await meteor.call('slateAccess.get', { userId: 'owner' }, { id: 's1' })
//   (await meteor.subscribe('comments', { userId: 'u' }, { slateId: 's1' })).docs
//
// What it stands in for:
// - meteor/meteor: Meteor.methods / Meteor.publish capture their handlers (meteor.call, meteor.subscribe
//   run them with this.userId and Meteor.userId() set to the caller); Meteor.users, settings, Error,
//   startup (recorded, run by meteor.startup()), absoluteUrl, defer.
// - meteor/mongo: Mongo.Collection over scripts/fakes/mongo-memory.mjs (one in-memory database per
//   process; rawCollection() and MongoInternals' db.collection(name) are the same rows), with
//   withSession/withTransaction that just run.
// - meteor/check (check, Match), meteor/random, meteor/accounts-base (login tokens per connection:
//   meteor.loginToken(connectionId, hash)), meteor/oauth (pending credentials recorded),
//   meteor/service-configuration, meteor/ddp-rate-limiter. Any other meteor/<pkg> gets inert values
//   for the names its importer asks for.
// - App files: under web/app an import without an extension finds its .js/.mjs file, and a `.js` file
//   loads as an ES module. meteor.mock(path, exports) replaces one app file (its path under web/app,
//   no extension) or one package for every importer; a mock is read when the import is resolved, so
//   set it before the import.
import { AsyncLocalStorage } from 'node:async_hooks'
import { registerHooks } from 'node:module'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { dirname, join, resolve as resolvePath, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createMemoryDb, matches } from './fakes/mongo-memory.mjs'

const root = resolvePath(dirname(fileURLToPath(import.meta.url)), '..')
const appRoot = join(root, 'web/app') + sep
const SELF = import.meta.url
const marker = Symbol.for('slatebox.meteorStubs')

// ---------------------------------------------------------------- the invocation in flight
const invocation = new AsyncLocalStorage()
const current = () => invocation.getStore() || null

// ---------------------------------------------------------------- Meteor.Error
class MeteorError extends Error {
  constructor(error, reason, details) {
    super(reason ? `${reason} [${error}]` : `[${error}]`)
    this.name = 'Meteor.Error'
    this.errorType = 'Meteor.Error'
    this.error = error
    this.reason = reason
    this.details = details
  }
}

// ---------------------------------------------------------------- Random
const ALPHA = '23456789ABCDEFGHJKLMNPQRSTWXYZabcdefghijkmnopqrstuvwxyz'
const Random = {
  id(count = 17) {
    let out = ''
    for (let i = 0; i < count; i += 1) out += ALPHA[Math.floor(Math.random() * ALPHA.length)]
    return out
  },
  secret(count = 43) { return Random.id(count) },
  hexString(count) { let s = ''; for (let i = 0; i < count; i += 1) s += Math.floor(Math.random() * 16).toString(16); return s },
  choice(list) { return list[Math.floor(Math.random() * list.length)] },
  fraction: () => Math.random(),
}

// ---------------------------------------------------------------- check / Match
class MatchError extends Error {
  constructor(message) { super(`Match error: ${message}`); this.name = 'Match.Error'; this.errorType = 'Match.Error'; this.error = 400 }
}
class Optional { constructor(pattern) { this.pattern = pattern } }
class Maybe { constructor(pattern) { this.pattern = pattern } }
class OneOf { constructor(choices) { this.choices = choices } }
class Where { constructor(fn) { this.fn = fn } }
class Including { constructor(pattern) { this.pattern = pattern } }
const ANY = Symbol('Match.Any')
const INTEGER = Symbol('Match.Integer')

function test(value, pattern) {
  if (pattern === ANY) return true
  if (pattern === INTEGER) return typeof value === 'number' && Number.isInteger(value)
  if (pattern === String) return typeof value === 'string'
  if (pattern === Number) return typeof value === 'number' && !Number.isNaN(value)
  if (pattern === Boolean) return typeof value === 'boolean'
  if (pattern === Function) return typeof value === 'function'
  if (pattern === Object) return value !== null && typeof value === 'object' && !Array.isArray(value)
  if (pattern === Array) return Array.isArray(value)
  if (pattern === Date) return value instanceof Date
  if (pattern === null) return value === null
  if (pattern === undefined) return value === undefined
  if (['string', 'number', 'boolean'].includes(typeof pattern)) return value === pattern
  if (pattern instanceof Maybe) return value === undefined || value === null || test(value, pattern.pattern)
  if (pattern instanceof Optional) return value === undefined || test(value, pattern.pattern)
  if (pattern instanceof OneOf) return pattern.choices.some((choice) => test(value, choice))
  if (pattern instanceof Where) { try { return pattern.fn(value) !== false } catch { return false } }
  if (Array.isArray(pattern)) return Array.isArray(value) && value.every((item) => test(item, pattern[0]))
  if (typeof pattern === 'function') return value instanceof pattern
  const including = pattern instanceof Including
  const shape = including ? pattern.pattern : pattern
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  for (const [key, sub] of Object.entries(shape)) {
    const optional = sub instanceof Optional || sub instanceof Maybe
    if (!(key in value) || value[key] === undefined) { if (!optional) return false; continue }
    // As Meteor's check does: inside an object, Match.Maybe and Match.Optional only let the key be left out. A key sent
    // as null is tested against the inner pattern, so { _id: null } fails { _id: Match.Maybe(String) } with 400 Match
    // failed (r3 walk B5: NodeShape's new icon pack). An undefined key never reaches the server (EJSON drops it).
    if (!test(value[key], optional ? sub.pattern : sub)) return false
  }
  if (!including) for (const key of Object.keys(value)) if (!(key in shape)) return false
  return true
}
const Match = {
  Any: ANY,
  Integer: INTEGER,
  Optional: (pattern) => new Optional(pattern),
  Maybe: (pattern) => new Maybe(pattern),
  OneOf: (...choices) => new OneOf(choices),
  Where: (fn) => new Where(fn),
  ObjectIncluding: (pattern) => new Including(pattern),
  Error: MatchError,
  test,
}
function check(value, pattern) {
  if (!test(value, pattern)) throw new MatchError(`Failed Match check (${JSON.stringify(value)?.slice(0, 120)})`)
}

// ---------------------------------------------------------------- Mongo
// one in-memory database per process; the names used are kept so resetDb can empty them
const dbBase = createMemoryDb()

// As the app's own connection has it (measured against a real mongod 8.0, npm-mongo 6.18.1).
const isDocument = (value) => value !== null && typeof value === 'object' && [Object.prototype, null].includes(Object.getPrototypeOf(value))
function asSent(value) {
  if (Array.isArray(value)) return value.map((item) => (item === undefined ? null : asSent(item)))
  if (!isDocument(value)) return value
  return Object.fromEntries(Object.entries(value).filter(([, part]) => part !== undefined).map(([key, part]) => [key, asSent(part)]))
}
const sending = new WeakSet()
/** The in-memory collection, its selectors read as the driver sends them. */
function connected(collection) {
  if (sending.has(collection)) return collection
  sending.add(collection)
  for (const name of ['find', 'findOne', 'count', 'countDocuments', 'updateOne', 'updateMany', 'replaceOne', 'findOneAndUpdate', 'deleteOne', 'deleteMany']) {
    const run = collection[name]
    collection[name] = function (selector, ...rest) { return run.call(this, asSent(selector), ...rest) }
  }
  const { distinct } = collection
  collection.distinct = function (path, selector) { return distinct.call(this, path, asSent(selector)) }
  return collection
}
const dbNames = new Set()
const db = new Proxy({}, {
  get(_t, key) { if (typeof key !== 'string') return undefined; dbNames.add(key); return connected(dbBase[key]) },
  // Object.keys(meteor.db): every collection used so far
  ownKeys: () => [...dbNames],
  getOwnPropertyDescriptor: (_t, key) => (dbNames.has(key) ? { value: dbBase[key], enumerable: true, configurable: true } : undefined),
})

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date)
// As Mongo.Collection has it (_rewriteSelector).
const selectorOf = (args) => {
  if (!args.length) return {}
  const selector = typeof args[0] === 'string' ? { _id: args[0] } : args[0]
  if (Array.isArray(selector)) throw new Error("Mongo selector can't be an array.")
  if (!selector || ('_id' in selector && !selector._id)) return { _id: Random.id() }
  return selector
}
function project(doc, fields) {
  if (!doc || !fields || !Object.keys(fields).length) return doc
  const values = Object.values(fields)
  const exclude = values.every((v) => !v)
  const get = (obj, path) => path.split('.').reduce((at, part) => (at == null ? undefined : at[part]), obj)
  if (exclude) {
    const copy = structuredClone(doc)
    for (const path of Object.keys(fields)) {
      const parts = path.split('.')
      const parent = parts.length > 1 ? get(copy, parts.slice(0, -1).join('.')) : copy
      if (parent && typeof parent === 'object') delete parent[parts.at(-1)]
    }
    return copy
  }
  // inclusion, as Mongo does it: a dotted path reaches into arrays of documents too
  const tree = {}
  for (const [path, on] of Object.entries(fields)) {
    if (!on || path === '_id') continue
    let at = tree
    const parts = path.split('.')
    parts.forEach((part, i) => { at[part] = i === parts.length - 1 ? true : (at[part] === true ? true : at[part] || {}); at = at[part] })
  }
  const pick = (value, branch) => {
    if (branch === true) return structuredClone(value)
    if (Array.isArray(value)) return value.map((item) => (isPlainObject(item) ? pick(item, branch) : undefined)).filter((item) => item !== undefined)
    if (!isPlainObject(value)) return undefined
    const out = {}
    for (const [key, sub] of Object.entries(branch)) {
      if (value[key] === undefined) continue
      const picked = pick(value[key], sub)
      if (picked !== undefined) out[key] = picked
    }
    return out
  }
  const out = pick(doc, tree)
  if (fields._id !== 0) out._id = doc._id
  return out
}

// Observers see a change only when a test asks for it: await meteor.notice(), or meteor.observed(), reads each one's cursor
// again and tells it. page: what follows a cursor a publication handed back, as Meteor itself does.
const observers = new Set()
async function observe(cursor, tell, { page = false } = {}) {
  const seen = new Map()
  const one = {
    cursor,
    page,
    async look() {
      const rows = new Map((await cursor.rows()).map((doc) => [doc._id, doc]))
      for (const [id, doc] of [...seen]) if (!rows.has(id)) { seen.delete(id); tell.removed(doc) }
      for (const [id, doc] of rows) {
        const before = seen.get(id)
        seen.set(id, doc)
        if (!before) tell.added(doc)
        else if (!isDeepStrictEqual(before, doc)) tell.changed(doc, before)
      }
    },
    /** The row is gone, and nobody is told: a notice that was lost. */
    forget(id) { seen.delete(id) },
    stop() { observers.delete(one) },
  }
  await one.look()
  observers.add(one)
  return one
}
const byChanges = (callbacks) => ({
  added: ({ _id, ...rest }) => callbacks.added?.(_id, rest),
  // as Meteor does: only the fields that changed, one that is gone as undefined
  changed: (doc, before) => callbacks.changed?.(doc._id, Object.fromEntries([...new Set([...Object.keys(before), ...Object.keys(doc)])]
    .filter((key) => !isDeepStrictEqual(before[key], doc[key])).map((key) => [key, doc[key]]))),
  removed: (doc) => callbacks.removed?.(doc._id),
})

// What meteor.subscribe opened and nobody has left yet: what ends each.
const subscribed = new Set()

class Cursor {
  constructor(collection, selector, options = {}) {
    this.collection = collection
    this._selector = selector
    this._options = options
  }
  // As Meteor's own: a read that fails is written into the log, and the answer is that there is no row (the mongo package's
  // _rawNextObjectPromise). countAsync says that it failed.
  async fetchAsync() { try { return await this.rows() } catch (error) { console.error(error); return [] } }
  async rows() {
    const { sort, skip = 0, limit, fields, projection } = this._options
    let rows = await this.collection.raw.find(this._selector, { sort }).toArray()
    if (skip) rows = rows.slice(skip)
    if (limit) rows = rows.slice(0, limit)
    return rows.map((doc) => project(doc, fields || projection))
  }
  async countAsync() { return (await this.rows()).length }
  async forEachAsync(fn) { (await this.fetchAsync()).forEach(fn) }
  async mapAsync(fn) { return (await this.fetchAsync()).map(fn) }
  async observeAsync(callbacks = {}) {
    return observe(this, {
      added: (doc) => callbacks.added?.(doc), changed: (doc, before) => callbacks.changed?.(doc, before), removed: (doc) => callbacks.removed?.(doc),
    })
  }
  async observeChangesAsync(callbacks = {}) { return observe(this, byChanges(callbacks)) }
}

class Collection {
  constructor(name) {
    this._name = name || `local_${Random.id(6)}`
    this.raw = db[this._name]
  }
  rawCollection() { return this.raw }
  rawDatabase() { return mongoDriver.mongo.db }
  find(...args) { return new Cursor(this, selectorOf(args), args[1]) }
  async findOneAsync(...args) {
    const rows = await new Cursor(this, selectorOf(args), { ...args[1], limit: 1 }).fetchAsync()
    return rows[0]
  }
  async insertAsync(doc) {
    const row = { ...doc }
    if (row._id === undefined) row._id = Random.id()
    await this.raw.insertOne(row)
    return row._id
  }
  async updateAsync(selector, modifier, { upsert = false, multi = false } = {}) {
    const query = selectorOf([selector])
    const ops = Object.keys(modifier || {}).some((key) => key.startsWith('$'))
    if (!ops) {
      const doc = await this.raw.findOne(query)
      if (!doc) {
        if (!upsert) return 0
        await this.insertAsync({ ...modifier, ...(query._id !== undefined && { _id: query._id }) })
        return 1
      }
      this.raw.docs.set(doc._id, { ...structuredClone(modifier), _id: doc._id })
      return 1
    }
    if (multi) return (await this.raw.updateMany(query, modifier)).matchedCount
    const result = await this.raw.updateOne(query, modifier, { upsert })
    if (result.upsertedId && query._id === undefined) {
      // Meteor gives an upserted document a string id of its own
      const doc = this.raw.docs.get(result.upsertedId)
      if (doc && typeof doc._id !== 'string') { this.raw.docs.delete(doc._id); doc._id = Random.id(); this.raw.docs.set(doc._id, doc) }
    }
    return result.matchedCount + (result.upsertedCount || 0)
  }
  async upsertAsync(selector, modifier) {
    const query = selectorOf([selector])
    const before = await this.raw.findOne(query)
    const ops = Object.keys(modifier || {}).some((key) => key.startsWith('$'))
    if (!ops && !before) {
      const insertedId = await this.insertAsync({ ...modifier, ...(query._id !== undefined && { _id: query._id }) })
      return { numberAffected: 1, insertedId }
    }
    const result = await this.raw.updateOne(query, ops ? modifier : { $set: modifier }, { upsert: true })
    return { numberAffected: 1, ...(result.upsertedId && { insertedId: result.upsertedId }) }
  }
  async removeAsync(selector) { return (await this.raw.deleteMany(selectorOf([selector]))).deletedCount }
  async countDocuments(selector) { return this.raw.countDocuments(selectorOf([selector])) }
  async createIndexAsync() {}
  async ensureIndexAsync() {}
  createIndex() {}
  allow(rules) { this.allowed = rules } // (a test asks these itself)
  deny() {}
  attachSchema() {}
}

const mongoDriver = {
  mongo: {
    // command({ hello: 1 }): the database's clock, this process's here
    get db() { return { collection: (name) => db[name], async command() { return { localTime: new Date() } } } },
    client: {
      async withSession(fn) {
        const session = { async withTransaction(work) { return work(session) }, endSession() {} }
        return fn(session)
      },
      startSession() { return { async withTransaction(work) { return work(this) }, async endSession() {} } },
    },
  },
}
const MongoInternals = {
  defaultRemoteCollectionDriver: () => mongoDriver,
  // Meteor exposes the MongoDB driver here; server/file-keys-writes.js wraps its Collection.prototype writes. The
  // in-memory rows above are not driver collections, so in this harness the wrap has nothing to wrap
  // (scripts/upload-removal.test.mjs checks the wrap itself with a recording driver).
  NpmModules: { mongodb: { module: { Collection: class Collection {} } } },
}
const Mongo = { Collection, Cursor, ObjectID: class ObjectID { constructor(hex) { this._str = hex || Random.hexString(24) } toHexString() { return this._str } } }

// ---------------------------------------------------------------- Meteor
const methods = new Map()
const publications = new Map()
const startups = []
const users = new Collection('users')
const Meteor = {
  isServer: true,
  isClient: false,
  isDevelopment: false,
  isProduction: false,
  isTest: true,
  // 'dev': the settings a developer's server starts with (metering off unless a test turns it on)
  settings: { public: { env: 'dev' } },
  release: 'test',
  Error: MeteorError,
  users,
  methods(map) { for (const [name, fn] of Object.entries(map)) methods.set(name, fn) },
  publish(name, fn) { publications.set(name, fn) },
  userId() { return current()?.userId ?? null },
  async userAsync() { const id = current()?.userId; return id ? users.findOneAsync({ _id: id }) : null },
  // as Meteor 3 on the server: deprecated, and it answers a promise (so Meteor.user()?.orgId is undefined there)
  user() { const id = current()?.userId; return id ? users.findOneAsync({ _id: id }) : null },
  absoluteUrl(path = '') { return `${meteor.rootUrl.replace(/\/?$/, '/')}${String(path).replace(/^\//, '')}` },
  startup(fn) { startups.push(fn) },
  defer(fn) { setImmediate(fn) },
  // a server's timers never keep a test process alive
  setTimeout: (fn, ms) => setTimeout(fn, ms).unref(),
  clearTimeout: (handle) => clearTimeout(handle),
  setInterval: (fn, ms) => setInterval(fn, ms).unref(),
  clearInterval: (handle) => clearInterval(handle),
  bindEnvironment: (fn) => fn,
  EnvironmentVariable: class EnvironmentVariable {
    constructor() { this.storage = new AsyncLocalStorage() }
    get() { return this.storage.getStore() }
    getOrNullIfOutsideFiber() { return this.storage.getStore() ?? null }
    withValue(value, fn) { return this.storage.run(value, fn) }
  },
  wrapAsync: (fn) => fn,
  onConnection() { return { stop() {} } },
  async callAsync(name, ...args) { return meteor.call(name, current() || {}, ...args) },
  // with a callback last, as Meteor's own: the answer or the error goes to it
  async call(name, ...args) {
    const done = typeof args.at(-1) === 'function' ? args.pop() : null
    const answer = meteor.call(name, current() || {}, ...args)
    return done ? answer.then((result) => done(undefined, result), (error) => done(error)) : answer
  },
  server: { method_handlers: methods, publish_handlers: publications },
  _debug() {},
}

// ---------------------------------------------------------------- accounts, oauth, service configuration
const loginTokens = new Map()
const accountsHooks = { findUser: [], beforeExternalLogin: [], validateNewUser: [], onLogin: [], onCreateUser: [] }
const Accounts = {
  _getLoginToken: (connectionId) => loginTokens.get(connectionId) ?? null,
  _hashLoginToken: (token) => `hashed:${token}`,
  _generateStampedLoginToken: () => ({ token: `token-${Math.random().toString(36).slice(2)}`, when: new Date() }),
  // as accounts-base: every sign-in token made on the server is written here
  async _insertLoginToken(userId, stamped) {
    await users.updateAsync({ _id: userId }, { $push: { 'services.resume.loginTokens': { hashedToken: Accounts._hashLoginToken(stamped.token), when: stamped.when } } })
  },
  async _checkPasswordAsync(user, password) {
    const want = user?.services?.password?.plain
    const given = typeof password === 'string' ? password : password?.digest
    return want !== undefined && want === given ? { userId: user._id } : { userId: user?._id, error: new MeteorError(403, 'Incorrect password') }
  },
  async findUserByEmail(email) { return users.findOneAsync({ 'emails.address': String(email).toLowerCase() }) },
  setAdditionalFindUserOnExternalLogin(fn) { accountsHooks.findUser.push(fn) },
  beforeExternalLogin(fn) { accountsHooks.beforeExternalLogin.push(fn) },
  validateNewUser(fn) { accountsHooks.validateNewUser.push(fn) },
  onLogin(fn) { accountsHooks.onLogin.push(fn); return { stop() {} } },
  onLoginFailure() { return { stop() {} } },
  onLogout() { return { stop() {} } },
  onCreateUser(fn) { accountsHooks.onCreateUser.push(fn) },
  oauth: { registerService() {}, serviceNames: () => [] },
  validateLoginAttempt() { return { stop() {} } },
  addAutopublishFields() {},
  registerLoginHandler() {},
  config() {},
  _options: {},
  emailTemplates: {},
  urls: {},
}
const pendingCredentials = []
const OAuth = {
  async _storePendingCredential(key, credential, secret) { pendingCredentials.push({ key, credential, secret }) },
  async _retrievePendingCredential(key) { return pendingCredentials.find((row) => row.key === key)?.credential },
  _redirectUri: (service) => Meteor.absoluteUrl(`_oauth/${service}`),
  registerService() {},
  openSecret: (secret) => secret,
  async _fetch() { throw new Error('meteor-stubs: OAuth._fetch has no network in tests') },
}
const ServiceConfiguration = { configurations: new Collection('meteor_accounts_loginServiceConfiguration') }
const DDPRateLimiter = { addRule() { return Random.id() }, removeRule() {}, setErrorMessage() {} }

// ---------------------------------------------------------------- the packages, by name
const inert = () => new Proxy(function inertValue() {}, {
  get: (_t, key) => (key === 'then' ? undefined : key === Symbol.toPrimitive ? () => '' : inert()),
  apply: () => undefined,
  construct: () => inert(),
})
export const packages = {
  meteor: { Meteor },
  mongo: { Mongo, MongoInternals },
  check: { check, Match },
  random: { Random },
  'accounts-base': { Accounts },
  oauth: { OAuth },
  'service-configuration': { ServiceConfiguration },
  'ddp-rate-limiter': { DDPRateLimiter },
  // the running call, with its connection (_CurrentMethodInvocation.get())
  'ddp-client': { DDP: { _CurrentMethodInvocation: { get: () => current(), withValue: (store, fn) => invocation.run(store, fn) }, _CurrentPublicationInvocation: { get: () => null } } },
  ejson: { EJSON: { clone: (v) => structuredClone(v), stringify: JSON.stringify, parse: JSON.parse, equals: (a, b) => JSON.stringify(a) === JSON.stringify(b) } },
  tracker: { Tracker: { autorun: (fn) => { fn({}); return { stop() {} } }, nonreactive: (fn) => fn(), Dependency: class { depend() {} changed() {} } } },
  fetch: { fetch: (...args) => globalThis.fetch(...args) },
  webapp: { WebApp: { httpServer: { listeners: () => [], removeAllListeners() {}, on() {}, off() {} }, connectHandlers: { use() {} }, rawConnectHandlers: { use() {} }, handlers: { use() {} }, rawHandlers: { use() {} } }, WebAppInternals: {} },
  email: { Email: { sendAsync: async () => {}, send() {}, hookSend() { return { stop() {} } } } },
}
const mocks = new Map()

// ---------------------------------------------------------------- the test-side API
export const meteor = {
  Meteor, Mongo, MongoInternals, Accounts, OAuth, ServiceConfiguration, Random, check, Match,
  methods, publications, accountsHooks, pendingCredentials,
  rootUrl: 'http://localhost:3000/',
  /** The in-memory database: db.<collection>.docs is a Map of its rows. */
  get db() { return db },
  /** Replaces an app file (its path under web/app, no extension) or a package, for imports resolved from now on. */
  mock(key, exports) { mocks.set(key.replace(/\.(m?js|jsx)$/, ''), exports); return exports },
  /** Runs a method as a person: ctx { userId, connection: { id } }. */
  async call(name, ctx = {}, ...args) {
    const handler = methods.get(name)
    if (!handler) throw new Error(`meteor-stubs: no method named ${name}`)
    const store = { userId: ctx.userId ?? null, connection: ctx.connection ?? { id: ctx.connectionId ?? 'connection-test', clientAddress: '127.0.0.1', httpHeaders: {} } }
    const self = { ...store, isSimulation: false, unblock() {}, setUserId(id) { store.userId = id } }
    return invocation.run(store, () => handler.apply(self, args))
  },
  /** Tells every observer still going what changed in the database since it last looked, and lets what follows from that run:
   * changes close together are asked about together, 25 ms after the first (link-protection/live-recheck.mjs SOON_MS). */
  async observed(ms = 60) {
    for (const one of [...observers]) if (observers.has(one)) await one.look() // eslint-disable-line no-await-in-loop
    const until = Date.now() + ms
    while (Date.now() < until) await new Promise((resolve) => { setTimeout(resolve, 5) }) // eslint-disable-line no-await-in-loop
    for (let i = 0; i < 20; i += 1) await new Promise((resolve) => { setImmediate(resolve) }) // eslint-disable-line no-await-in-loop
  },
  notice() { return this.observed() },
  /** How many observers are open; with a collection's name, those on it. */
  observing: (name) => (name === undefined ? observers.size : [...observers].filter((one) => one.cursor.collection._name === name)),
  /** How many of them the server keeps for itself (not a page's own cursors). */
  watches: () => [...observers].filter((one) => !one.page).length,
  /** Runs a publication as a person. Answers { docs, page, sent, ready, answered, handled, stop, stopped, now }: docs from the cursor(s) it
   * returned and from this.added, which follow this.changed; page: _id → what the page has now; stop() ends it as leaving the
   * page does; stopped() is whether the publication ended it; now() what it sends at this moment: this.added's rows and its
   * cursor(s)' (none once it is over); sent: every row this.added ever sent; answered: whether the page hears it is ready (it said
   * so, or handed back a cursor: Meteor says it then; rows alone, or nothing at all, never do). */
  async subscribe(name, ctx = {}, ...args) {
    const handler = publications.get(name)
    if (!handler) throw new Error(`meteor-stubs: no publication named ${name}`)
    const store = { userId: ctx.userId ?? null, connection: ctx.connection ?? { id: ctx.connectionId ?? 'connection-test', clientAddress: '127.0.0.1', httpHeaders: {} } }
    const added = []
    const sent = []
    const page = new Map() // what the page has now
    const stops = []
    let ready = false
    let over = false
    let byItself = false
    const end = () => { over = true; subscribed.delete(end); stops.splice(0).forEach((fn) => fn()) }
    subscribed.add(end)
    const at = (collection, id) => added.findIndex((doc) => doc._collection === collection && doc._id === id)
    const self = {
      ...store,
      ready() { ready = true },
      onStop(fn) { if (over) fn(); else stops.push(fn) },
      stop() { if (!over) byItself = true; end(); page.clear() }, // ended by the publication: the page loses its rows
      error(error) { throw error },
      added(collection, id, fields) { sent.push(id); added.push({ _collection: collection, _id: id, ...fields }); page.set(id, { _id: id, ...fields }) },
      changed(collection, id, fields) { page.set(id, { ...page.get(id), ...fields }); Object.assign(added[at(collection, id)], fields) },
      removed(collection, id) { page.delete(id); if (at(collection, id) >= 0) added.splice(at(collection, id), 1) },
    }
    const result = await invocation.run(store, () => handler.apply(self, args))
    const cursors = Array.isArray(result) ? result : result && typeof result.fetchAsync === 'function' ? [result] : []
    const docs = [...added]
    for (const cursor of cursors) {
      docs.push(...await cursor.fetchAsync())
      if (over) continue
      // a cursor handed back is followed to the page, as Meteor does
      const handle = await observe(cursor, byChanges({ added: (id, fields) => page.set(id, { _id: id, ...fields }), changed: (id, fields) => page.set(id, { ...page.get(id), ...fields }), removed: (id) => page.delete(id) }), { page: true })
      self.onStop(() => handle.stop())
    }
    const now = async () => (over ? [] : [...added, ...(await Promise.all(cursors.map((cursor) => cursor.fetchAsync()))).flat()])
    return { docs, page, sent, ready, answered: ready || cursors.length > 0, handled: cursors.length > 0 || ready || added.length > 0, stop: end, stopped: () => byItself, now }
  },
  /** Runs what Meteor.startup collected so far. */
  async startup() { while (startups.length) await startups.shift()() },
  /** The login token's hash on a DDP connection (what Accounts._getLoginToken answers). */
  loginToken(connectionId, hash) { if (hash === null) loginTokens.delete(connectionId); else loginTokens.set(connectionId, hash) },
  /** Empties the database (collections stay bound to it), and whoever has something open leaves. */
  resetDb() { for (const end of [...subscribed]) end(); observers.clear(); for (const collection of collectionsSeen()) collection.docs.clear() },
  /** The collections used so far (scripts/fakes/mongo-memory.mjs). */
  collections: () => collectionsSeen(),
  /** Every row of every collection used so far, as one string: two equal snapshots mean nothing was written between them. */
  snapshot() {
    const out = {}
    for (const name of [...dbNames].sort()) {
      const rows = [...dbBase[name].docs.values()].map((doc) => JSON.stringify(doc)).sort()
      if (rows.length) out[name] = rows
    }
    return JSON.stringify(out)
  },
  matches,
}
const collectionsSeen = () => [...dbNames].map((name) => dbBase[name])

// ---------------------------------------------------------------- module hooks
const stubPrefix = 'meteor-stub:'
const mockPrefix = 'meteor-mock:'

function namesImported(parentURL, specifier) {
  let source = ''
  try { source = readFileSync(fileURLToPath(parentURL), 'utf8') } catch { return [] }
  const escaped = specifier.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const names = new Set()
  for (const match of source.matchAll(new RegExp(`import\\s+([^'"\`;]*?)\\s+from\\s+['"]${escaped}['"]`, 'g'))) {
    const braces = /\{([^}]*)\}/.exec(match[1])
    if (braces) for (const part of braces[1].split(',')) { const name = part.trim().split(/\s+as\s+/)[0].trim(); if (name) names.add(name) }
  }
  for (const match of source.matchAll(new RegExp(`export\\s*\\{([^}]*)\\}\\s*from\\s+['"]${escaped}['"]`, 'g'))) {
    for (const part of match[1].split(',')) { const name = part.trim().split(/\s+as\s+/)[0].trim(); if (name) names.add(name) }
  }
  return [...names]
}

const EXTENSIONS = ['.js', '.mjs', '.jsx', '/index.js', '/index.mjs']
function appFile(path) {
  if (existsSync(path) && statSync(path).isFile()) return path
  for (const ext of EXTENSIONS) if (existsSync(path + ext)) return path + ext
  return null
}
const appKey = (path) => path.slice(appRoot.length).replace(/\.(m?js|jsx)$/, '').replace(/\/index$/, '')

function resolve(specifier, context, next) {
  if (specifier.startsWith('meteor/')) {
    const pkg = specifier.slice('meteor/'.length)
    if (mocks.has(specifier)) return { url: `${mockPrefix}${encodeURIComponent(specifier)}`, shortCircuit: true }
    const names = packages[pkg] ? [] : namesImported(context.parentURL, specifier)
    return { url: `${stubPrefix}${encodeURIComponent(pkg)}?names=${encodeURIComponent(names.join(','))}`, shortCircuit: true }
  }
  if (mocks.has(specifier)) return { url: `${mockPrefix}${encodeURIComponent(specifier)}`, shortCircuit: true }
  const parent = context.parentURL
  if ((specifier.startsWith('.') || specifier.startsWith('/')) && parent?.startsWith('file:') && fileURLToPath(parent).startsWith(appRoot)) {
    // Meteor reads '/imports/…' from the app's root
    const absolute = specifier.startsWith('/') && !specifier.startsWith(root) && !existsSync(specifier)
    const found = appFile(absolute ? join(appRoot, specifier) : fileURLToPath(new URL(specifier, parent)))
    if (found && found.startsWith(appRoot) && !found.slice(appRoot.length).startsWith('node_modules/')) {
      const key = appKey(found)
      if (mocks.has(key)) return { url: `${mockPrefix}${encodeURIComponent(key)}`, shortCircuit: true }
      return { url: pathToFileURL(found).href, shortCircuit: true, ...(/\.jsx?$/.test(found) && { format: 'module' }) }
    }
  }
  const resolved = next(specifier, context)
  if (resolved.url?.startsWith('file:')) {
    const path = fileURLToPath(resolved.url)
    if (path.startsWith(appRoot) && !path.slice(appRoot.length).startsWith('node_modules/')) {
      const key = appKey(path)
      if (mocks.has(key)) return { url: `${mockPrefix}${encodeURIComponent(key)}`, shortCircuit: true }
      if (/\.js$/.test(path)) return { ...resolved, format: 'module' }
    }
  }
  return resolved
}

const exportLines = (source, keys, defaultExpr) => {
  const lines = [source]
  for (const name of keys) if (name !== 'default' && /^[A-Za-z_$][\w$]*$/.test(name)) lines.push(`export const ${name} = m[${JSON.stringify(name)}]`)
  lines.push(`export default ${defaultExpr}`)
  return lines.join('\n')
}

function load(url, context, next) {
  if (url.startsWith(stubPrefix)) {
    const parsed = new URL(url)
    const pkg = decodeURIComponent(parsed.pathname)
    const known = packages[pkg]
    const names = known ? Object.keys(known) : (parsed.searchParams.get('names') || '').split(',').filter(Boolean)
    const source = known
      ? `import { packages } from ${JSON.stringify(SELF)}\nconst m = packages[${JSON.stringify(pkg)}]`
      : `import { inertPackage } from ${JSON.stringify(SELF)}\nconst m = inertPackage(${JSON.stringify(pkg)})`
    return { format: 'module', source: exportLines(source, names, 'm'), shortCircuit: true }
  }
  if (url.startsWith(mockPrefix)) {
    const key = decodeURIComponent(url.slice(mockPrefix.length))
    const keys = Object.keys(mocks.get(key) || {})
    const source = `import { mockedModule } from ${JSON.stringify(SELF)}\nconst m = mockedModule(${JSON.stringify(key)})`
    return { format: 'module', source: exportLines(source, keys, `('default' in m ? m.default : m)`), shortCircuit: true }
  }
  // Meteor's bundler imports JSON without an import attribute
  if (url.startsWith('file:') && url.endsWith('.json') && fileURLToPath(url).startsWith(appRoot)) {
    return { ...next(url, { ...context, format: 'json', importAttributes: { type: 'json' } }), format: 'json', shortCircuit: true }
  }
  if (url.startsWith('file:') && fileURLToPath(url).startsWith(appRoot) && /\.(jsx?|mjs)$/.test(url) && !url.includes('/node_modules/')) {
    const path = fileURLToPath(url)
    const mutation = mutations.find((m) => join(appRoot, m.file) === path)
    if (mutation) return { format: 'module', source: mutate(path, mutation), shortCircuit: true }
    if (/\.jsx?$/.test(url)) return { ...next(url, { ...context, format: 'module' }), format: 'module', shortCircuit: true }
  }
  return next(url, context)
}

// SLATEBOX_METEOR_MUTATION (meteor-mutations.test.mjs): JSON { file, find, replace } or a list of them, file
// under web/app. The file loads with find replaced, which must occur exactly once: a guard taken out, to
// prove a test goes red without it.
const mutations = (() => {
  const raw = process.env.SLATEBOX_METEOR_MUTATION
  if (!raw) return []
  const parsed = JSON.parse(raw)
  return Array.isArray(parsed) ? parsed : [parsed]
})()
function mutate(path, { find, replace }) {
  const source = readFileSync(path, 'utf8')
  const count = source.split(find).length - 1
  if (count !== 1) throw new Error(`meteor-stubs: the mutation's text occurs ${count} times in ${path}, not once`)
  process.emitWarning(`meteor-stubs: mutated ${path.slice(appRoot.length)}`)
  return source.replace(find, () => replace)
}

const inertPackages = new Map()
export function inertPackage(pkg) {
  if (!inertPackages.has(pkg)) inertPackages.set(pkg, new Proxy({}, { get: (_t, key) => (typeof key === 'string' ? inert() : undefined) }))
  return inertPackages.get(pkg)
}
export function mockedModule(key) {
  const exports = mocks.get(key)
  if (!exports) throw new Error(`meteor-stubs: ${key} is no longer mocked`)
  return exports
}

// Meteor's global Assets: the app's private/ files
const Assets = {
  getTextAsync: async (path) => readFileSync(join(appRoot, 'private', path), 'utf8'),
  getText: (path) => readFileSync(join(appRoot, 'private', path), 'utf8'),
  getBinaryAsync: async (path) => new Uint8Array(readFileSync(join(appRoot, 'private', path))),
  absoluteFilePath: (path) => join(appRoot, 'private', path),
}

if (!globalThis[marker]) {
  globalThis[marker] = true
  globalThis.Assets ??= Assets
  globalThis.Package ??= {}
  registerHooks({ resolve, load })
}
