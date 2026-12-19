// Maps of GitHub repositories are off until someone turns them on (docs/repo-maps.md): nothing leads to /map while they
// are, and everything an administrator reads says the same. And what the limits keep of a visitor's address: a hash made
// with this server's key, never the address or a plain hash of it, which anyone can turn back by trying every address.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { globSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { collection } from './lib/fake-rows.mjs'
import { repoOf } from '../web/app/imports/api/common/repo-map/address.mjs'
import { repoMapOn } from '../web/app/imports/api/common/repo-map/setting.mjs'
import { createWindowQuota } from '../web/app/server/actions/rate-limit.mjs'
import { createRepoMaps } from '../web/app/server/repo-map/core.mjs'
import { createMapRoutes } from '../web/app/server/repo-map/routes.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const read = (path) => readFileSync(root + path, 'utf8')

test('while maps are off every address says so, reads nothing, and leads to no other map', async () => {
  const used = []
  const never = (what) => () => { used.push(what); throw new Error(what) }
  const maps = { get: never('get'), peek: never('peek'), prepare: never('prepare') }
  const handler = createMapRoutes({ maps, on: () => false, origin: () => 'https://box.test', contact: () => null, picture: never('picture'), blocked: never('blocked'), addressOf: never('address'), count: never('count') })
  const open = (url) => new Promise((resolve, reject) => {
    const res = { setHeader() {}, end: (body) => resolve({ status: res.statusCode, body: String(body) }) }
    handler({ method: 'GET', url, originalUrl: url, headers: {} }, res, () => reject(new Error(`${url} went on to the app's page`)))
  })
  for (const url of ['/map', '/map?repo=acme/shop', '/map/a/b', '/map/a/b/embed', '/map/a/b/badge.svg', '/map/a/b/og.png', '/map/a/b/state', '/map/a/b/copy']) {
    const { status, body } = await open(url)
    assert.equal(status, 404, url)
    assert.match(body, /turned off/i, url)
    assert.doesNotMatch(body, /(href|action|src)="[^"]*\/map\b/, `${url} links to /map`)
  }
  assert.deepEqual(used, [])
})

test("the app's own pages name /map only where a map was open before", () => {
  const files = globSync('web/app/{imports/ui,imports/api/client,client}/**/*.{js,jsx,mjs,html}', { cwd: root })
  assert.ok(files.length > 300)
  const naming = files.filter((file) => /["'`(]\/map(?=[/?"'`)])/.test(read(file))).sort()
  // the route of "Edit a copy", and its way back, which is not shown when the server says maps are off
  // (the administrator's card names it in a comment and in words, with no link)
  assert.deepEqual(naming, ['web/app/imports/ui/SBRoutes.jsx', 'web/app/imports/ui/pages/MapCopy.jsx', 'web/app/imports/ui/pages/admin/RepoMapsCard.jsx'])
  assert.doesNotMatch(read('web/app/imports/ui/pages/admin/RepoMapsCard.jsx'), /href|RouterLink|\bto=/)
  assert.match(read('web/app/imports/ui/pages/MapCopy.jsx'), /setOff\(problem\?\.error === 'turned-off'\)/)
})

test('the example settings, the self-host guide and the docs all say off', () => {
  const example = JSON.parse(read('web/app/settings.example.json'))
  assert.equal(example.repoMap.on, false)
  assert.equal(repoMapOn({}, example), false)
  const row = /^\| `SLATEBOX_REPO_MAP` \|.*$/m.exec(read('self-host/README.md'))[0]
  assert.match(row, /`on` turns on maps[^.]*\. Default `off`\./)
  assert.match(read('docs/repo-maps.md'), /Maps are \*\*off\*\* until whoever runs the server turns them on/)
  // the image passes the variable on only when it is set, so it never turns maps on by itself
  assert.match(read('self-host/rootfs/opt/slatebox/lib/configure.mjs'), /\.\.\.\(on && \{ SLATEBOX_REPO_MAP: on \}\)/)
})

test("an address is counted by a hash made with this server's key, the same on every server", async () => {
  const { addressHash } = await import('../web/app/server/metering/address-store-meteor.js')
  const ADDRESS = '203.0.113.9'
  const windows = collection()
  const maps = createRepoMaps({
    rows: collection(), quota: createWindowQuota({ collection: windows }), addressKey: (address) => addressHash('repo-map', address),
    quotas: () => ({ perAddressHour: 1, perAddressDay: 5, perHour: 60, perDay: 1000 }),
    head: async (at) => ({ ...at, sha: 'a'.repeat(40), branch: 'main' }), scan: async () => new Promise(() => {}),
  })
  const ask = (repo, address) => maps.get(repoOf(...repo.split('/')), { address, waitMs: 10 })
  await ask('acme/one', ADDRESS)
  const second = await ask('acme/two', ADDRESS)
  assert.deepEqual([second.state, second.code], ['problem', 'many'], 'the same address is the same visitor')
  assert.notEqual((await ask('acme/three', '203.0.113.10')).code, 'many', 'another address is another')
  assert.notEqual((await ask('acme/four', null)).code, 'many', 'an address many people share is nobody’s')

  const kept = [...windows.docs.keys()].join('\n')
  assert.match(kept, /^quota:repo-map:h1_[0-9a-f]{32}:3600:\d+$/m)
  assert.ok(!kept.includes(ADDRESS) && !kept.includes('null'))
  for (const encoding of ['base64url', 'hex']) for (const text of [ADDRESS, `repo-map:${ADDRESS}`]) {
    assert.ok(!kept.includes(createHash('sha256').update(text).digest(encoding).slice(0, 22)), 'not a hash anyone can make')
  }
  const row = await meteor.db.systemSettings.findOne({ _id: 'addressHashes' })
  assert.equal(Buffer.from(row.key, 'base64').length, 32, 'one key, kept for every server')
  assert.notEqual(await addressHash('repo-map', ADDRESS), await addressHash('reads', ADDRESS), 'and no use for matching other counts')
  // and that is the hash the server gives the maps
  const wired = read('web/app/server/repo-map/meteor.js')
  assert.match(wired, /addressKey: \(address\) => addressHash\('repo-map', address\),/)
  assert.doesNotMatch(wired, /createHash/)
})
