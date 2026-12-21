// An address or a body that cannot be read is the caller's to fix, so it is answered with a 4xx in each API's own
// error shape (web/app/server/actions/errors.mjs requestFault): /api/v1 on every route with an id in its address,
// Join by phone's /j/api and /scim/v2. Anything else stays this server's failure, a 500 that says nothing more.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { makeExecWorld } from './exec-test-world.mjs'
import { requestFault } from '../web/app/server/actions/errors.mjs'
import { createRoomsRouter, ROOMS_PATH } from '../web/app/server/rooms/http.mjs'
import { mountScim, SCIM_BASE } from '../web/app/server/scim/routes.mjs'

const express = createRequire(new URL('../web/app/package.json', import.meta.url))('express')
const UNREADABLE = ['%00%ff', '%ff', '%', '%E0%A4%A']

async function listen(t, app) {
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  return `http://127.0.0.1:${server.address().port}`
}

test('every API route with an id in its address answers 400 when the id cannot be read', async (t) => {
  const world = makeExecWorld()
  t.after(() => world.close())
  const call = await world.serve(t)
  const { token } = await world.mint()
  const routes = world.registry.list().map((action) => action.mounts.http).filter((http) => http?.path.includes('{'))
  assert.ok(routes.length > 50, `the routes with an id: ${routes.length}`)
  assert.ok(routes.some((http) => http.method === 'DELETE' && http.path.startsWith('/trash/')))
  for (const { method, path } of routes) {
    // each id in the address in turn, the others plain
    for (const name of path.match(/\{[A-Za-z0-9]+\}/g)) {
      const address = `/api/v1${path.replace(name, '%00%ff').replace(/\{[A-Za-z0-9]+\}/g, 'x')}`
      const out = await call(address, { method, token })
      assert.equal(out.status, 400, `${method} ${address}`)
      assert.deepEqual(out.body, { error: { code: 'invalid_request', message: 'The address is not valid.' } }, `${method} ${address}`)
      assert.equal(out.headers.get('cache-control'), 'no-store')
    }
  }
  for (const id of UNREADABLE) assert.equal((await call(`/api/v1/trash/${id}`, { method: 'DELETE', token })).status, 400, id)
})

test('a body in a charset or encoding the API does not read is a 415; a failure of this server stays a 500', async (t) => {
  const world = makeExecWorld()
  t.after(() => world.close())
  const call = await world.serve(t)
  const { token } = await world.mint()
  for (const headers of [{ 'content-type': 'application/json; charset=latin1' }, { 'content-encoding': 'zstd-9' }]) {
    const out = await call('/api/v1/slates', { method: 'POST', token, body: { name: 'A' }, headers })
    assert.equal(out.status, 415)
    assert.equal(out.body.error.code, 'invalid_request')
  }
  assert.equal(requestFault(new URIError('URI malformed')), null, 'one thrown by our own code is not the caller\'s')
  assert.equal(requestFault(new Error('no')), null)
  assert.equal(requestFault(Object.assign(new Error('no'), { status: 502 })), null)
  assert.equal(requestFault(Object.assign(new Error('from a core'), { status: 404 })), null)
  assert.equal(requestFault(undefined), null)
})

test('Join by phone and SCIM answer the same in their own shapes', async (t) => {
  const failures = []
  const app = express()
  app.use(ROOMS_PATH, createRoomsRouter({ store: {}, feeds: {}, on: () => true, onError: (error) => failures.push(error) }))
  mountScim(app, {
    express, authenticate: async () => ({ orgId: 'acme', tokenId: 't' }), service: {}, origin: () => 'https://app.example.test',
    log: (line, error) => failures.push(error),
  })
  const base = await listen(t, app)
  for (const id of UNREADABLE) {
    for (const [method, path] of [['GET', `/rooms/${id}/me`], ['POST', `/rooms/${id}/respond`], ['GET', `/rooms/${id}/view`], ['POST', `/rooms/abcdefgh12/questions/${id}/upvote`]]) {
      const res = await fetch(base + ROOMS_PATH + path, { method })
      assert.equal(res.status, 400, path)
      assert.deepEqual(await res.json(), { error: 'invalid_request', message: 'The address is not valid.' })
    }
    for (const [method, path] of [['GET', `/Users/${id}`], ['DELETE', `/Users/${id}`], ['GET', `/Groups/${id}`], ['GET', `/Schemas/${id}`]]) {
      const res = await fetch(base + SCIM_BASE + path, { method, headers: { authorization: 'Bearer x' } })
      assert.equal(res.status, 400, path)
      const body = await res.json()
      assert.deepEqual([body.status, body.detail], ['400', 'The address is not valid.'])
    }
  }
  assert.deepEqual(failures, [], 'none is logged as a failure of this server')
})
