// A network that drops WebSockets and is slow (web/app/imports/api/common/socket-fallback.mjs): the page connects with
// plain requests at its second try, remembers it in this tab for a while, and every other network connects as it did.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { BRIEF_MOST, BRIEF_MS, PLAIN_AGAIN_MS, PLAIN_KEY, PLAIN_MS, PLAIN_TRANSPORTS, SHORT_MS, plainWhenDropped } from '../web/app/imports/api/common/socket-fallback.mjs'

const store = (kept = {}) => ({ kept, getItem: (key) => kept[key] ?? null, setItem: (key, value) => { kept[key] = value }, removeItem: (key) => { delete kept[key] } })
/** Meteor's stream, as far as this reads it: each launch records what it would try. */
function page({ storage = store(), start = 1e6, options = {}, onLine = true, connected = false } = {}) {
  let time = start
  const tried = []
  const stream = {
    options, CONNECT_TIMEOUT: 10000, currentStatus: { connected, status: connected ? 'connected' : 'connecting' }, socket: { _rto: 0, readyState: 0 }, lost: [],
    _launchConnection() { this.socket = { _rto: 0, readyState: 0 }; this.currentStatus = { connected: false, status: 'connecting' }; tried.push(this.options._sockjsOptions?.transports ? 'plain' : 'usual') },
    _connected() { this.currentStatus = { connected: true, status: 'connected' } },
    _lostConnection(error) { this.lost.push(error?.message); this.currentStatus = { connected: false, status: 'waiting' } },
    reconnect() { this._lostConnection(); this._launchConnection() },
  }
  const plain = plainWhenDropped(stream, { storage, now: () => time, onLine: () => onLine })
  return { stream, storage, tried, plain, wait: (ms) => { time += ms },
    timeOut({ answered = true, after = 10000 } = {}) { time += after; stream.socket._rto = answered ? 4000 : 0; stream._lostConnection(new Error('DDP connection timed out')) } }
}

test('the first try is as it was; one that ran out of time after the server answered makes the next use plain requests', () => {
  const p = page()
  assert.deepEqual([p.tried, p.stream.options], [[], {}], 'nothing is started, asked or changed on a page that opens')
  p.timeOut()
  assert.deepEqual(p.stream.lost, ['DDP connection timed out'], 'Meteor hears of it as before')
  p.stream._launchConnection()
  assert.deepEqual(p.stream.options._sockjsOptions.transports, [...PLAIN_TRANSPORTS])
  p.stream._connected(); p.wait(SHORT_MS + 1); p.stream._lostConnection()
  p.stream._launchConnection()
  assert.deepEqual(p.tried, ['plain', 'plain'], 'a connection that worked is made the same way again')
  p.wait(PLAIN_MS); p.stream._lostConnection(); p.stream._launchConnection()
  assert.equal(p.tried.at(-1), 'usual', 'and a little later a WebSocket is tried first again')
  assert.equal(p.stream.options._sockjsOptions.transports, undefined)
})

test('not remembered: no answer at all, no network, a laptop that slept, a refusal, a connection that was up', () => {
  const kept = (p) => p.storage.kept[PLAIN_KEY]
  for (const [name, given, how] of [['no answer', {}, { answered: false }], ['no network', { onLine: false }, {}], ['asleep', {}, { after: 60000 }], ['was up', { connected: true }, {}]]) {
    const p = page(given); p.timeOut(how); assert.equal(kept(p), undefined, name)
  }
  const refused = page(); refused.stream.socket = { _rto: 400, readyState: 3 }; refused.stream._lostConnection()
  assert.equal(kept(refused), undefined)
})

test('the tab remembers it for its next page, which starts over at once; another tab does not', () => {
  const first = page(); first.timeOut()
  const next = page({ storage: first.storage, start: 1e6 + 20000 })
  assert.deepEqual(next.tried, ['plain'])
  assert.deepEqual(page().tried, [])
  const later = page({ storage: first.storage, start: 1e6 + PLAIN_MS + 20000 })
  assert.deepEqual(later.tried, [], 'over by then')
  // it happened again before a WebSocket got through: longer
  later.timeOut()
  const again = page({ storage: first.storage, start: 1e6 + PLAIN_MS + 30000 + PLAIN_AGAIN_MS - 1000 })
  assert.deepEqual(again.tried, ['plain'])
  const third = page({ storage: first.storage, start: 1e6 + PLAIN_MS + 30000 + PLAIN_AGAIN_MS })
  third.stream.socket.transport = 'websocket'; third.stream._connected()
  assert.equal(PLAIN_KEY in first.storage.kept, false, 'one got through: the next slow start is a first one')
  const odd = page({ storage: store({ [PLAIN_KEY]: '9e15' }) })
  assert.deepEqual(odd.tried, [], 'a clock set back never keeps it for good')
  const up = page({ storage: first.storage, start: 1e6 + 20000, connected: true })
  assert.deepEqual(up.tried, [], 'a connection that is up is left alone')
})

test('never stuck with plain requests that do not work either', () => {
  const after = (fail) => { const p = page(); p.timeOut(); p.stream._launchConnection(); fail(p); p.stream._launchConnection(); return p.tried.at(-1) }
  assert.equal(after((p) => p.timeOut()), 'usual', 'it ran out of time')
  assert.equal(after((p) => { p.stream.socket.readyState = 3; p.stream._lostConnection() }), 'usual', 'it was closed')
  assert.equal(after((p) => { p.stream._connected(); p.wait(500); p.stream._lostConnection() }), 'usual', 'it opened and went at once')
  assert.equal(after((p) => p.stream._lostConnection()), 'plain', 'the page asked to try again meanwhile')
  // something on the way ends each one after 12 s
  const cut = (lasts) => { const p = page(); p.timeOut(); for (const ms of lasts) { p.stream._launchConnection(); p.stream._connected(); p.wait(ms); p.stream._lostConnection() } p.stream._launchConnection(); return p.tried.at(-1) }
  assert.equal(BRIEF_MOST, 3)
  assert.equal(cut([12000, 12000]), 'plain')
  assert.equal(cut([12000, 12000, 12000]), 'usual')
  assert.equal(cut([12000, BRIEF_MS, 12000, 12000]), 'plain', 'in a row')
})

test('storage that throws, a stream of another shape: the page connects as ever', () => {
  const p = page({ storage: { getItem() { throw new Error('denied') }, setItem() { throw new Error('denied') }, removeItem() { throw new Error('denied') } } })
  p.timeOut(); p.stream._launchConnection()
  assert.deepEqual(p.tried, ['plain'])
  assert.equal(plainWhenDropped(undefined)(), false)
  assert.equal(plainWhenDropped({ options: {} })(), false)
  const main = readFileSync(new URL('../web/app/client/main.jsx', import.meta.url), 'utf8')
  assert.match(main, /^import '\.\.\/imports\/api\/client\/socketFallback'$/m)
})
