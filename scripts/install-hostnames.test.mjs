import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hostnameHandler, hostnameView, shareableName, HOSTNAME_PATH } from '../web/app/server/installs/hostnames-core.mjs'
import { shareableName as clientName } from '../packages/slatebox/src/hostname.mjs'

test('package and cloud accept the same bare hostnames', () => {
  assert.equal(shareableName.toString(), clientName.toString())
  assert.equal(HOSTNAME_PATH, '/api/install-hostname')
})
test('private hostname reports are separate, scoped to the removal key and time limited', async () => {
  const docs = new Map()
  const store = {
    updateOne: ({ _id }, { $setOnInsert }) => { if (!docs.has(_id)) docs.set(_id, $setOnInsert) },
    deleteOne: ({ _id }) => docs.delete(_id),
  }
  let enabled = false
  const handle = hostnameHandler({ gate: () => enabled, raw: () => store, address: () => 'bucket' })
  const post = async (body, secret = 'a', method = 'POST') => {
    const res = { setHeader() {}, end() {} }
    await handle({ headers: { authorization: 'Bearer ' + secret.repeat(64) }, method, body }, res)
    return res.statusCode
  }
  const data = { hostname: 'boards.slatebox.com' }
  assert.equal(await post(data), 404)
  enabled = true
  assert.equal(await post(data, ''), 401)
  for (const body of [{ ...data, installId: 'x' }, { hostname: 'localhost' }, { hostname: 'a.lan' }, { hostname: '10.1.2.3' }, { hostname: 'https://demo.com/?a' }, {}, undefined]) assert.equal(await post(body), 400)
  assert.equal(docs.size, 0)
  assert.equal(await post(data), 204)
  assert.equal(await post(data), 204)
  assert.equal(docs.size, 1)
  assert.notEqual([...docs.keys()][0], 'a'.repeat(64))
  assert.deepEqual(Object.keys([...docs.values()][0]).sort(), ['at', 'hostname'])
  assert.equal(await post(null, 'b', 'DELETE'), 204)
  assert.equal(docs.size, 1)
  assert.equal(await post(null, 'a', 'DELETE'), 204)
  assert.equal(docs.size, 0)
  for (let i = 0; i < 30; i++) await post(data)
  assert.equal(await post(data), 429)
  assert.equal(await post(null, 'a', 'DELETE'), 204)
})
test('admin counts come from separate sources, exclude expired reports and never expose removal keys', async () => {
  const col = {
    find(filter, options) {
      assert.equal(filter.at.$gt.getTime(), 0)
      assert.deepEqual(options.projection, { _id: 0, at: 1, hostname: 1 })
      return { toArray: () => [] }
    },
    countDocuments: () => 0,
  }
  const teams = { countDocuments(f) { assert.deepEqual(f, { status: 'active' }); return 1 } }
  assert.deepEqual(await hostnameView(col, teams, 180 * 86400000), { rows: [], count: 0, activeTeams: 1 })
})
