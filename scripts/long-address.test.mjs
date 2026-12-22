// A page address longer than any of ours is answered first of all (server/long-address.mjs).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createServer, get } from 'node:http'
import { test } from 'node:test'
import { LONGEST_PATH, longAddressHandler } from '../web/app/server/long-address.mjs'

const ask = (port, path) => new Promise((resolve, reject) => {
  get({ port, path }, (res) => { let body = ''; res.on('data', (d) => { body += d }); res.on('end', () => resolve({ status: res.statusCode, body })) }).on('error', reject)
})

test('a path over the limit answers 414 at once; the limit itself, a long query and ordinary pages pass', async (t) => {
  let passed = 0
  const server = createServer((req, res) => longAddressHandler(req, res, () => { passed += 1; res.end('page') }))
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const { port } = server.address()
  for (const path of ['/', '/canvas/abc?x=1', `/${'a'.repeat(LONGEST_PATH - 1)}`, `/_oauth/google?code=${'c'.repeat(9000)}`]) {
    assert.deepEqual(await ask(port, path), { status: 200, body: 'page' }, path.slice(0, 40))
  }
  assert.equal(passed, 4)
  for (const path of [`/${'a'.repeat(LONGEST_PATH)}`, `/${'a/b'.repeat(3000)}`, `/${'a/b'.repeat(3000)}?y=1`]) {
    assert.deepEqual(await ask(port, path), { status: 414, body: 'That address is too long.' })
  }
  assert.equal(passed, 4)
})

test('it is the first of our own imports', () => {
  const main = readFileSync(new URL('../web/app/server/main.js', import.meta.url), 'utf8')
  const imports = [...main.matchAll(/^import (?:.* from )?'(\.[^']+)'/gm)].map((m) => m[1])
  assert.equal(imports[0], './long-address-meteor')
})
