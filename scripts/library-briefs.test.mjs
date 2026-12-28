import assert from 'node:assert/strict'
import { test } from 'node:test'
import { makeLibrary } from './library-test-stores.mjs'
import { syncBriefs, wholeSentences } from '../web/app/server/library/briefs.mjs'
import { buildPackage, canonicalDigest } from '../web/app/server/library/package.mjs'
import { libraryPlayRow, playerCanPlay } from '../web/app/imports/ui/components/presentations/libraryPlay.mjs'

function edition() {
  const stores = makeLibrary({ seed: false })
  let seq = 0
  stores.newId = () => 'evt-' + ++seq
  const slug = 'orbits'
  const origin = 'https://slatebox.com'
  const item = { _id: 'brief-orbits', kind: 'presentation', title: 'Orbits', summary: 'Two passes', publishedAt: '2026-12-21' }
  const nodes = ['near', 'far'].map((id, i) => ({ options: { id, xPos: i * 600, yPos: 0, width: 200, height: 100, text: id } }))
  const viewpoints = nodes.map(n => ({ name: n.options.id, nodeIds: [n.options.id] }))
  const content = { kind: item.kind, slate: { nodes }, deck: { name: item.title, viewpoints } }
  const pkg = buildPackage({ item, version: { n: 1, content }, origin })
  pkg.source.url = origin + '/briefs/orbits/'
  const list = [{ slug }]
  const signoff = () => { list[0].digest = pkg.digest = canonicalDigest(pkg) }
  signoff()
  let reads = 0
  const sync = () => syncBriefs(stores, async url => {
    if (url === origin + '/briefs/presentations.json') return list
    assert.equal(url, origin + '/assets/hubs/briefs/orbits.slatebox.json')
    reads++
    return structuredClone(pkg)
  })
  const get = () => stores.library.get({ kind: 'visitor' }, { itemId: item._id })
  return { stores, pkg, list, signoff, sync, get, reads: () => reads }
}

test('an editorial deck opens through library.get, stays available and versions corrections once', async () => {
  const e = edition()
  await e.sync()
  await e.sync()
  const { item, version } = await e.get()
  assert.equal(item.slug, 'brief-orbits')
  assert.ok(playerCanPlay(libraryPlayRow(version.content)))
  assert.equal(e.reads(), 1)
  e.pkg.content.slate.nodes[0].options.text = 'nearest'
  e.signoff()
  await e.sync()
  assert.equal(e.stores.versions.docs.length, 2)
  e.list.length = 0
  await e.sync()
  assert.equal((await e.get()).version.content.slate.nodes[0].options.text, 'nearest')
})

test('rejects invalid paths, mixed editions, swapped packages and broken camera stops', async () => {
  const e = edition()
  e.list[0].slug = '../wrong'
  await assert.rejects(e.sync, /Invalid brief list/)
  assert.equal(e.reads(), 0)
  e.list[0].slug = 'orbits'
  e.list[0].digest = 'sha256:' + '0'.repeat(64)
  await assert.rejects(e.sync, /Wrong brief package/)
  e.pkg.source.itemId = 'wrong'
  e.signoff()
  await assert.rejects(e.sync, /Wrong brief package/)
  e.pkg.source.itemId = 'brief-orbits'
  e.pkg.content.deck.viewpoints[0].nodeIds = ['missing']
  e.signoff()
  await assert.rejects(e.sync, /Invalid camera stops/)
  assert.equal(e.stores.items.docs.length, 0)
})

test('an edition with a field name this server does not store is left out', async () => {
  const e = edition()
  e.pkg.content.slate.nodes[0].options['a.b'] = 1
  e.signoff()
  await assert.rejects(e.sync, /does not store/)
  assert.equal(e.stores.versions.docs.length, 0)
})

test('a brief\'s summary ends with a whole sentence, also one kept before that rule', async () => {
  const cut = 'JPL’s Dec 27, 2026 snapshot lists 8 approaches within 0.05 astronomical units of Earth from Dec 27, 2026 through Jan 2, 2027. The nearest listed pass is 2026 YP'
  const whole = cut.slice(0, cut.indexOf(' The nearest'))
  assert.equal(cut.length, 160)
  assert.equal(wholeSentences(cut), whole)
  assert.equal(wholeSentences(whole), whole)
  assert.equal(wholeSentences('Two passes'), 'Two passes', 'a short line without a period is left alone')
  const one = wholeSentences(`One sentence ${'that goes on and '.repeat(9)}`.slice(0, 160))
  assert.ok(/\S…$/.test(one) && one.length <= 160 && wholeSentences(one) === one)
  const e = edition()
  e.pkg.item.summary = cut
  e.signoff()
  await e.sync()
  assert.equal((await e.get()).item.summary, whole)
  // kept from before, the same edition: mended at the next pass, then left alone
  e.stores.items.docs[0].summary = cut
  await e.sync()
  assert.equal((await e.get()).item.summary, whole)
  await e.sync()
  assert.equal(e.reads(), 2)
  assert.equal(e.stores.versions.docs.length, 1)
})
