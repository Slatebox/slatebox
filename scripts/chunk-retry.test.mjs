// A part of the app that the proxy answers 502 for must not leave a page blank (TEST, 2026-12-21: 1 of 88 opens of /new
// stayed blank for good after one 502 on POST /__meteor__/dynamic-import/fetch). Every page's code goes through Meteor's
// one fetch hook, meteorInstall.fetch, so the retry is there and not on any page. A real server answers here.
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { after, test } from 'node:test'
import { RETRY_AFTER_MS, askAgain, worthAsking } from '../web/app/imports/api/client/chunk-retry.mjs'

const PATH = '/__meteor__/dynamic-import/fetch'
let faults = [], asked = 0
const server = createServer((request, response) => {
  asked++
  const fault = faults.shift()
  request.resume()
  if (fault === 'dropped') { request.socket.destroy(); return }
  if (fault === 'cut') { response.writeHead(200, { 'content-length': 100 }); response.write('{"imports"'); setTimeout(() => response.destroy(), 20); return }
  if (fault) { response.writeHead(fault, { 'content-type': 'text/html' }).end('<h1>Bad gateway</h1>'); return }
  response.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":"code"}')
})
await new Promise(done => { server.listen(0, '127.0.0.1', done) })
after(() => server.close())
const url = `http://127.0.0.1:${server.address().port}${PATH}`

// Meteor's client (dynamic-import 0.8.1, client.js fetchMissing): the answer itself is thrown when it is not ok
const install = () => {}
install.fetch = ids => fetch(url, { method: 'POST', body: JSON.stringify(ids) }).then(res => { if (!res.ok) throw res; return res.json() })
globalThis.Package = { modules: { meteorInstall: install } }
globalThis.window = globalThis
await import('../web/app/imports/api/client/sliced-import-meteor.js')
delete globalThis.window

const PAGES = ['FirstSlate', 'Canvas', 'MySlates', 'TeamSettings', 'Library']

test('any page’s code is asked for again after a 502, 503 or 504, a dropped request and an answer cut short', async () => {
  const kinds = [502, 503, 504, 'dropped', 'cut']
  for (const [i, page] of PAGES.entries()) {
    faults = [kinds[i]]; asked = 0
    assert.deepEqual(await install.fetch({ [`/imports/ui/pages/${page}.jsx`]: { module: {} } }), { ok: 'code' }, `${page} after ${kinds[i]}`)
    assert.equal(asked, 2, String(kinds[i]))
  }
})

test('three in a row are still outlasted, and a fourth passes the error on', async () => {
  const quick = { wait: async () => {} }
  const ask = () => fetch(url, { method: 'POST', body: '{}' }).then(res => { if (!res.ok) throw res; return res.json() })
  faults = [502, 503, 504]; asked = 0
  assert.deepEqual(await askAgain(ask, quick), { ok: 'code' })
  assert.equal(asked, 4)
  faults = [502, 502, 502, 502]; asked = 0
  await assert.rejects(askAgain(ask, quick), error => error.status === 502)
  assert.equal(asked, 4)
  assert.deepEqual([...RETRY_AFTER_MS], [300, 1000, 3000])
})

test('an answer that asking again can’t change is passed on at once', async () => {
  for (const status of [403, 404, 409]) {
    faults = [status]; asked = 0
    await assert.rejects(install.fetch({ '/imports/ui/pages/Canvas.jsx': {} }), error => error.status === status)
    assert.equal(asked, 1, String(status))
  }
  assert.equal(worthAsking(new TypeError('Failed to fetch'), { online: false }), false, 'offline: the page says so itself')
})
