// A page that watches one record is not handed the other records of the collection (web/app/server/common/own-record-watch.mjs).
// The watchers and the shared stream below are Meteor's own code, read from the installed package; the database, the
// question's matcher and what a page is told (the multiplexer) are small stand-ins.
// Run: node --import ./scripts/one-engine.mjs --test scripts/own-record-watch.test.mjs
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { UPSTREAM, onlyOwnRecord, watchOwnRecords, watchedId } from '../web/app/server/common/own-record-watch.mjs'

const sha256 = text => createHash('sha256').update(text).digest('hex')
const read = path => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), 'utf8')
const installed = /^mongo@(.+)$/m.exec(read('web/app/.meteor/versions'))[1]
const folder = join(homedir(), '.meteor/packages/mongo', installed, 'os')
const files = { driver: join(folder, 'changestream_observe_driver.js'), stream: join(folder, 'shared_change_stream.js') }
const none = Object.values(files).every(existsSync) ? false : 'Meteor\'s mongo package is not installed here'
const settle = async () => { for (let i = 0; i < 6; i += 1) await new Promise((r) => { setImmediate(r) }) }

// --- Meteor's two classes, with what they import given to them ---
function load(file, name, given) {
  const text = readFileSync(file, 'utf8').replace(/^import .*$/gm, '').replace(/^export class/m, 'class')
  return new Function(...Object.keys(given), `${text}\nreturn ${name}`)(...Object.values(given)) // eslint-disable-line no-new-func
}
const values = (doc, path) => path.split('.').reduce((at, key) => at.flatMap(one => one?.[key]), [doc])
const plain = id => id?.hex ?? id
const matches = (doc, selector) => Object.entries(selector).every(([path, want]) => values(doc, path).some(one => (want?.$in ? want.$in.includes(one) : plain(one) === plain(want))))

// the database's time, as the driver has it
class Timestamp {
  constructor(at) { this.at = Number(at) }

  valueOf() { return this.at }

  add(more) { return new Timestamp(this.at + more) }
}

function server({ ownFirst = true, docs = [] } = {}) {
  const counted = { walks: 0, tasks: 0 }
  const said = []
  const stored = new Map(docs.map(doc => [doc._id, doc]))
  let clock = 0
  const cursors = new Map()
  let fence = null
  let heardOfWrite = []
  let reading = Promise.resolve()
  const compareOperationTimes = (a, b) => a - b
  const Meteor = { bindEnvironment: fn => fn, defer(fn) { counted.tasks += 1; setImmediate(fn) }, _debug() {}, settings: {} }
  const Shared = load(files.stream, 'SharedChangeStream', { Meteor, MongoDB: { Timestamp } })
  const Driver = load(files.driver, 'ChangeStreamObserveDriver', {
    Meteor,
    LocalCollection: { _compileProjection: fields => doc => ({ _id: doc._id, ...Object.fromEntries(Object.keys(fields).filter(key => key in doc).map(key => [key, doc[key]])) }) },
    Random: { id: () => `d${Math.random()}` },
    MongoID: { idStringify: String, ObjectID: class { constructor(hex) { this.hex = hex } } },
    DDPServer: { _getCurrentFence: () => fence },
    DiffSequence: { makeChangedFields: (now, old) => Object.fromEntries([...new Set([...Object.keys(now), ...Object.keys(old)])].filter(key => now[key] !== old[key]).map(key => [key, now[key]])) },
    listenAll: async (_, fn) => { heardOfWrite.push(fn); return { stop() { heardOfWrite = heardOfWrite.filter(one => one !== fn) } } },
    // (Meteor walks a changed record with this, whole)
    replaceTypes(doc) { if (doc?.isRecord) counted.walks += 1; return doc },
    replaceMongoAtomWithMeteor: null,
    replaceMeteorAtomWithMongo: null,
    compareOperationTimes,
    fenceWriteTsKey: (connection, name) => `${connection}/${name}`,
  })
  const collection = name => ({
    find: selector => ({ async* [Symbol.asyncIterator]() { await reading; for (const doc of [...stored.values()]) if (matches(doc, selector)) yield { ...doc, isRecord: undefined } } }),
    watch(_, options) { const cursor = { options, on(what, fn) { this[what] = fn }, async close() {} }; cursors.set(name, cursor); return cursor },
  })
  const connection = {
    _csConnectionId: 'c1',
    _sharedChangeStreams: {},
    client: { startSession() { throw new Error('no sessions here') } },
    db: { command: async () => ({ operationTime: new Timestamp(clock) }) },
    rawCollection: collection,
  }
  // MongoConnection.prototype._acquireSharedChangeStream, word for word but for `self`
  Object.setPrototypeOf(connection, {
    _acquireSharedChangeStream(name) {
      const existing = this._sharedChangeStreams[name]
      if (existing) return existing
      const sharedStream = new Shared(this, name, () => { if (this._sharedChangeStreams[name] === sharedStream) delete this._sharedChangeStreams[name] })
      this._sharedChangeStreams[name] = sharedStream
      return sharedStream
    },
  })
  if (ownFirst) assert.equal(watchOwnRecords(connection, { say: text => said.push(text) }), true)
  const send = (operationType, id, doc, name = 'slates') => {
    clock += 1
    cursors.get(name).change({ _id: { token: clock }, operationType, documentKey: { _id: id }, clusterTime: new Timestamp(clock), ...(doc && { fullDocument: { ...doc, isRecord: true } }) })
    return clock
  }
  return {
    counted, said, connection,
    cursor: () => cursors.get('slates'),
    in: (name, operationType, doc) => { stored.set(doc._id, doc); return send(operationType, doc._id, doc, name) },
    // (what a method's write does: the watchers that hear of it join its fence, and it is answered when they are done)
    async method(doc) {
      const before = []
      let open = 0
      const all = []
      fence = { fired: false, onBeforeFire(fn) { before.push(fn) }, async beginWrite() { open += 1; return { async committed() { open -= 1; all.shift()?.() } } } }
      heardOfWrite.forEach(fn => fn())
      const mine = fence
      fence = null
      mine._csTargetTsByCollection = { 'c1/slates': clock + 1 }
      const done = Promise.all(before.map(fn => fn())).then(async () => { while (open) await new Promise((r) => { all.push(r) }) })
      return { deliver: () => { stored.set(doc._id, doc); send('update', doc._id, doc) }, done }
    },
    hold() { let go; reading = new Promise((r) => { go = r }); return go },
    save(doc) { const was = stored.has(doc._id); stored.set(doc._id, doc); return send(was ? 'update' : 'insert', doc._id, doc) },
    replace(doc) { stored.set(doc._id, doc); return send('replace', doc._id, doc) },
    remove(id) { stored.delete(id); return send('delete', id) },
    lose(id) { stored.delete(id) }, // (gone without the stream saying so)
    write(doc) { stored.set(doc._id, doc) },
    watch(selector, fields, name = 'slates') {
      const told = []
      const multiplexer = {
        _cache: { docs: new Map() },
        isReady: false,
        ready() { this.isReady = true },
        _ready() { return this.isReady },
        added(id, doc) { this._cache.docs.set(id, doc); told.push(['added', id, clean(doc)]) },
        changed(id, change) { this._cache.docs.set(id, { ...this._cache.docs.get(id), ...change }); told.push(['changed', id, clean(change)]) },
        removed(id) { this._cache.docs.delete(id); told.push(['removed', id]) },
        async onFlush(fn) { await fn() },
      }
      const driver = new Driver({ cursorDescription: { collectionName: name, selector, options: fields ? { projection: fields } : {} }, mongoHandle: connection, multiplexer, matcher: { documentMatches: doc => ({ result: matches(doc, selector) }) } })
      return { driver, told, news() { return told.splice(0) } }
    },
  }
}
const hex = id => ({ hex: id, toHexString: () => id })
const clean = doc => Object.fromEntries(Object.entries(doc).filter(([key]) => key !== 'isRecord'))
const people = count => Array.from({ length: count }, (_, i) => ({ _id: `s${i}`, name: 'old' }))

test('one save is walked once, by the page that has that record open, however many pages there are', { skip: none }, async () => {
  for (const [ownFirst, walks] of [[false, 300], [true, 1]]) {
    const s = server({ ownFirst, docs: people(300) })
    const pages = people(300).map(doc => s.watch({ _id: doc._id }))
    await settle()
    pages.forEach(page => page.news())
    Object.assign(s.counted, { walks: 0, tasks: 0 })
    s.save({ _id: 's7', name: 'new' })
    await settle()
    assert.deepEqual(s.counted, { walks, tasks: walks }, ownFirst ? 'only its own page' : 'Meteor\'s own code by itself')
    assert.deepEqual(pages.map(page => page.news()).flat(), [['changed', 's7', { name: 'new' }]])
  }
})

// What a page is told must be what Meteor alone tells it, for every kind of change.
const same = (name, run) => test(`the same is told as before: ${name}`, { skip: none }, async () => {
  const [before, after] = [await run(server({ ownFirst: false, docs: people(3) })), await run(server({ docs: people(3) }))]
  assert.deepEqual(after, before)
  assert.ok(after.flat(9).length, 'something was told')
})
same('changed, replaced, removed, and there again', async (s) => {
  const page = s.watch({ _id: 's1' })
  await settle()
  const steps = [page.news()]
  for (const step of [() => s.save({ _id: 's1', name: 'a' }), () => s.save({ _id: 's2', name: 'b' }), () => s.replace({ _id: 's1', other: 'c' }), () => s.remove('s2'), () => s.remove('s1'), () => s.save({ _id: 's1', name: 'd' })]) {
    step()
    await settle()
    steps.push(page.news())
  }
  return steps
})
same('a question that names an id and more: the record leaves it and comes back', async (s) => {
  const page = s.watch({ _id: 's1', open: true })
  await settle()
  for (const open of [true, false, true]) { s.save({ _id: 's1', open }); s.save({ _id: 's2', open }); await settle() }
  return page.news()
})
same('only the fields asked for', async (s) => {
  const page = s.watch({ _id: 's1' }, { name: 1 })
  await settle()
  s.save({ _id: 's1', name: 'old', secret: 1 })
  s.save({ _id: 's1', name: 'new', secret: 2 })
  await settle()
  return page.news()
})
same('a watcher that starts while records change', async (s) => {
  const go = s.hold()
  const page = s.watch({ _id: 's1' })
  await settle()
  s.save({ _id: 's2', name: 'other' })
  s.save({ _id: 's1', name: 'meanwhile' })
  s.remove('s2')
  go()
  await settle()
  s.save({ _id: 's1', name: 'after' })
  await settle()
  const told = page.news()
  assert.equal(told.at(-1)[2].name, 'after')
  return told
})
same('questions without one id: several ids, a field, everything', async (s) => {
  const pages = [s.watch({ _id: { $in: ['s0', 's1'] } }), s.watch({ name: 'new' }), s.watch({})]
  await settle()
  s.save({ _id: 's1', name: 'new' }); s.save({ _id: 's2', name: 'new' }); s.remove('s0')
  await settle()
  return pages.map(page => page.news())
})
same('an id that is an ObjectID', async (s) => {
  const pages = [s.watch({ _id: hex('aa') }), s.watch({ _id: 's1' })]
  await settle()
  for (const [id, name] of [['aa', 'mine'], ['bb', 'other']]) s.in('slates', 'insert', { _id: hex(id), name })
  await settle()
  const told = pages.map(page => page.news().map(([what, id, doc]) => [what, plain(id), doc]))
  assert.deepEqual(told[0], [['added', 'aa', { name: 'mine' }]])
  return told
})
same('the sign-in a connection was opened with is ended elsewhere (Meteor\'s own watcher, accounts_server.js)', async (s) => {
  const at = token => s.watch({ _id: 'ana', 'services.resume.loginTokens.hashedToken': token }, { _id: 1 }, 'users')
  const account = tokens => ({ _id: 'ana', services: { resume: { loginTokens: tokens.map(hashedToken => ({ hashedToken })) } } })
  s.write(account(['phone', 'laptop']))
  const [phone, laptop] = [at('phone'), at('laptop')]
  await settle()
  s.in('users', 'update', { _id: 'ben', services: { resume: { loginTokens: [] } } })
  s.in('users', 'update', account(['laptop']))
  await settle()
  const told = [phone.news(), laptop.news()]
  assert.deepEqual(told, [[['added', 'ana', {}], ['removed', 'ana']], [['added', 'ana', {}]]])
  return told
})
same('a stream that breaks opens again where it was and goes on', async (s) => {
  const page = s.watch({ _id: 's1' })
  await settle()
  const token = s.save({ _id: 's2', name: 'x' })
  const quiet = console.error
  console.error = () => {}
  try {
    s.cursor().error(new Error('connection lost'))
    await new Promise((r) => { setTimeout(r, 160) })
  } finally { console.error = quiet }
  assert.deepEqual(s.cursor().options.startAfter, { token }, 'from the last change it had, another record\'s')
  s.save({ _id: 's2', name: 'y' }); s.save({ _id: 's1', name: 'after' })
  await settle()
  assert.deepEqual(page.told.at(-1), ['changed', 's1', { name: 'after' }])
  return page.news()
})
same('the stream loses its history and reads again: what changed and what went meanwhile is told', async (s) => {
  const [stays, goes] = [s.watch({ _id: 's1' }), s.watch({ _id: 's2' })]
  await settle()
  const last = s.save({ _id: 's0', name: 'heard before' })
  const quiet = console.error
  console.error = () => {}
  try {
    s.write({ _id: 's1', name: 'unheard' }); s.lose('s2')
    s.cursor().error(Object.assign(new Error('history lost'), { code: 286 }))
    await new Promise((r) => { setTimeout(r, 160) })
    await settle()
  } finally { console.error = quiet }
  assert.equal(Number(s.cursor().options.startAtOperationTime), last + 1, 'opened again just after what was read again')
  assert.equal(s.cursor().options.startAfter, undefined)
  s.save({ _id: 's0', name: 'x' }); s.save({ _id: 's1', name: 'heard' })
  await settle()
  const told = [stays.news(), goes.news()]
  assert.equal(told[1].at(-1)[0], 'removed')
  assert.equal(told[0].at(-1)[2].name, 'heard')
  return told
})

test('a save waits for the stream to reach its time, and another record\'s change brings it there', { skip: none }, async () => {
  const s = server({ docs: people(3) })
  const { driver } = s.watch({ _id: 's1' })
  await settle()
  let answered = false
  driver._waitUntilCaughtUp({ _csTargetTsByCollection: { 'c1/slates': 2 } }).then(() => { answered = true })
  s.save({ _id: 's0', name: 'one' })
  await settle()
  assert.equal(answered, false)
  s.save({ _id: 's2', name: 'two' })
  await settle()
  assert.equal(answered, true)
})

test('a page that saves the slate it has open: its own change arrives, then the answer', { skip: none }, async () => {
  for (const ownFirst of [false, true]) {
    const s = server({ ownFirst, docs: people(3) })
    const pages = [s.watch({ _id: 's1' }), s.watch({ _id: 's0' })]
    await settle()
    pages.forEach(page => page.news())
    const save = await s.method({ _id: 's1', name: 'mine' })
    let told = null
    save.done.then(() => { told = pages.map(page => page.news()) })
    await settle()
    assert.equal(told, null, 'not before the stream has it')
    save.deliver()
    await settle()
    assert.deepEqual(told, [[['changed', 's1', { name: 'mine' }]], []], `ownFirst: ${ownFirst}`)
  }
})

test('every collection is served, each by its own stream', { skip: none }, async () => {
  const s = server()
  const pages = ['users', 'slates', 'votes'].map(name => s.watch({ _id: 'x' }, null, name))
  await settle()
  s.counted.walks = 0
  for (const name of ['users', 'slates', 'votes']) { s.in(name, 'insert', { _id: 'other', name }); s.in(name, 'insert', { _id: 'x', name }) }
  await settle()
  assert.equal(s.counted.walks, 3)
  assert.deepEqual(pages.map(page => page.news()), ['users', 'slates', 'votes'].map(name => [['added', 'x', { name }]]))
})

test('a stopped watcher hears nothing, and the next one on a new stream looks at the id first too', { skip: none }, async () => {
  const s = server({ docs: people(3) })
  const first = s.watch({ _id: 's1' })
  await settle()
  await first.driver.stop()
  first.news()
  const next = s.watch({ _id: 's1' })
  await settle()
  next.news()
  s.counted.walks = 0
  s.save({ _id: 's2', name: 'x' })
  first.driver._onChange({ documentKey: { _id: 's2' }, clusterTime: 99 })
  await settle()
  assert.notEqual(first.driver._lastProcessedOperationTime, 99)
  assert.deepEqual([s.counted.walks, first.news(), next.news()], [0, [], []])
})

test('ids that are not strings, and events that name no record, go to Meteor\'s own function', () => {
  const heard = []
  const driver = { _cursorDescription: { selector: { _id: 'a' } }, _onChange: change => heard.push(change), _setLastProcessedOperationTime() {} }
  assert.equal(onlyOwnRecord(driver), true)
  const passed = [{ documentKey: { _id: { toHexString: () => 'a' } } }, { operationType: 'invalidate' }, undefined, { documentKey: { _id: 'a' } }]
  for (const change of [...passed, { documentKey: { _id: 'b' } }]) driver._onChange(change)
  assert.deepEqual(heard, passed)
  for (const selector of [{ _id: { $in: ['a'] } }, { _id: /a/ }, { shareId: 'a' }, undefined]) assert.equal(watchedId({ _cursorDescription: { selector } }), null)
})

test('each of Meteor\'s private names is looked at first: without one, nothing is changed and one line says which', () => {
  const whole = () => ({ _cursorDescription: { selector: { _id: 'a' } }, _stopped: false, _onChange() {}, _setLastProcessedOperationTime() {} })
  const cases = [
    ['_acquireSharedChangeStream', {}, null],
    ['addDriver', { _acquireSharedChangeStream: () => ({ subscribe() {} }) }, null],
    ...['_cursorDescription', '_onChange', '_setLastProcessedOperationTime', '_stopped'].map((name) => {
      const driver = whole()
      delete driver[name]
      return [name, { joined: [], _acquireSharedChangeStream() { return { addDriver: one => this.joined.push(one) } } }, driver]
    }),
  ]
  for (const [name, connection, driver] of cases) {
    const said = []
    watchOwnRecords(connection, { say: text => said.push(text) })
    const had = driver?._onChange
    for (let i = 0; i < 2 && connection._acquireSharedChangeStream; i += 1) connection._acquireSharedChangeStream('users').addDriver?.(driver)
    if (driver) { assert.deepEqual(connection.joined, [driver, driver]); assert.equal(driver._onChange, had) }
    assert.equal(said.length, 1, name)
    assert.match(said[0], new RegExp(`Meteor's ${name}`))
  }
  const [driver, said] = [whole(), []]
  const fine = { _acquireSharedChangeStream: () => ({ addDriver() {} }) }
  watchOwnRecords(fine, { say: text => said.push(text) })
  const had = driver._onChange
  fine._acquireSharedChangeStream('users').addDriver(driver)
  assert.notEqual(driver._onChange, had)
  assert.deepEqual(said, [])
})

test('a watcher that polls, where change streams can\'t be had, joins no stream and is not touched', { skip: none }, () => {
  const polling = readFileSync(join(folder, 'polling_observe_driver.ts'), 'utf8')
  assert.match(polling, /class PollingObserveDriver/)
  assert.doesNotMatch(polling, /SharedChangeStream|addDriver|_onChange/)
})

test('the server puts it in place before anything can watch a record', () => {
  const imports = [...read('web/app/server/main.js').matchAll(/^import (?:.* from )?'(.+)'/gm)].map(found => found[1])
  // exactly these come before it, and none of them watches a record: the answer to an address that is too long, and the file keys
  assert.deepEqual(imports.slice(0, imports.indexOf('./common/own-record-watch-meteor') + 1), ['meteor/meteor', './long-address-meteor', './file-keys-writes', './common/own-record-watch-meteor'])
})

test('the app uses the version of Meteor\'s mongo package this was written for', () => { assert.equal(installed, UPSTREAM.mongo) })

test('Meteor\'s own code is the one this was written for: after an update, read own-record-watch.mjs again', { skip: none }, () => {
  const [driver, stream] = [files.driver, files.stream].map(file => readFileSync(file, 'utf8'))
  const texts = {
    onChange: /^ {2}_onChange\(change\) \{.*?^ {2}\}$/ms.exec(driver)?.[0],
    handleChange: /^ {2}async _handleChange\(change\) \{.*?^ {2}\}$/ms.exec(driver)?.[0],
    setTime: /^ {2}_setLastProcessedOperationTime\(ts\) \{.*?^ {2}\}$/ms.exec(driver)?.[0],
    addDriver: /^ {2}async addDriver\(driver\) \{.*?^ {2}\}$/ms.exec(stream)?.[0],
  }
  assert.deepEqual(Object.fromEntries(Object.entries(texts).map(([name, text]) => [name, sha256(text ?? '')])), { ...UPSTREAM.texts })
})
