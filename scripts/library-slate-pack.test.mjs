// The shared seeder for the library's built-in slates (web/app/server/library/slate-pack.mjs): an
// entry is drawn by the engine's own applier (plans() or a drawing spec), published once under its
// category, refreshed only when its content or details change, unpublished (never deleted) when it
// leaves the list, and never touches the security templates (builtin-slate-*) or another holder of
// its slug. An entry with board() carries that smart component as the slate's first board.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { LIBRARY_SLATES } from '../web/app/imports/api/common/library-slates/index.mjs'
import { LIBRARY_CATEGORIES } from '../web/app/imports/api/common/library-model.mjs'
import { catalogSample } from '../web/app/imports/api/common/library.mjs'
import { cardsLike, librarySlateContent, padWords, seedLibrarySlates, slateEntryMeta, SLATE_PACK_PREFIX } from '../web/app/server/library/slate-pack.mjs'
import { SECURITY_PREFIX } from '../web/app/server/library/security-pack.mjs'
import { libraryCollection } from './library-test-stores.mjs'

const require = createRequire(new URL('../web/app/package.json', import.meta.url))
const { applyPlanToJSON } = require('slateboxjs/operations')
const { catalogSamples } = require('slateboxjs/workshops/samples')

const plans = (text) => () => [{ message: 'test', operations: [{ kind: 'add_nodes', count: 1, ids: ['n1'], shape: 'rectangle', text, x: 0, y: 0, width: 200, height: 80 }] }]
const entry = (slug, extra = {}) => ({
  slug, title: `Slate ${slug}`, summary: 'A test slate.', description: 'Made for the seeder test.', category: 'plan', synonyms: ['test'], plans: plans(slug), ...extra,
})

function stores() {
  let n = 0
  return { items: libraryCollection(), versions: libraryCollection(), events: libraryCollection(), newId: () => `e${(n += 1)}`, apply: applyPlanToJSON, now: () => 1000 }
}

test('every listed slate has its details within the library limits, a category, and its own slug', () => {
  const slugs = new Set()
  for (const e of LIBRARY_SLATES) {
    assert.doesNotThrow(() => slateEntryMeta(e), e.slug)
    assert.ok(LIBRARY_CATEGORIES.includes(e.category), e.slug)
    assert.ok(!slugs.has(e.slug), `${e.slug} twice`)
    slugs.add(e.slug)
  }
})

test('a new entry is published once under its category; a second run changes nothing', async () => {
  const deps = stores()
  const first = await seedLibrarySlates({ ...deps, slates: [entry('slate-a'), entry('slate-b', { category: 'make' })] })
  assert.deepEqual(first.created, [`${SLATE_PACK_PREFIX}slate-a`, `${SLATE_PACK_PREFIX}slate-b`])
  const b = deps.items.docs.find((d) => d._id === `${SLATE_PACK_PREFIX}slate-b`)
  assert.deepEqual([b.kind, b.origin, b.status, b.category, b.authorName], ['slate', 'builtin', 'published', 'make', 'Slatebox'])
  const version = deps.versions.docs.find((v) => v.itemId === b._id)
  assert.equal(version.meta.category, 'make')
  assert.equal(version.content.slate.nodes[0].options.text, 'slate-b')
  const again = await seedLibrarySlates({ ...deps, slates: [entry('slate-a'), entry('slate-b', { category: 'make' })] })
  assert.deepEqual([again.created.length, again.updated.length, again.unchanged.length], [0, 0, 2])
})

test('changed words add a version; a changed category updates the item without one', async () => {
  const deps = stores()
  await seedLibrarySlates({ ...deps, slates: [entry('slate-a')] })
  const moved = await seedLibrarySlates({ ...deps, slates: [entry('slate-a', { category: 'decide' })] })
  assert.deepEqual(moved.updated, [`${SLATE_PACK_PREFIX}slate-a`])
  assert.equal(deps.versions.docs.length, 1)
  assert.equal(deps.items.docs[0].category, 'decide')
  await seedLibrarySlates({ ...deps, slates: [entry('slate-a', { category: 'decide', plans: plans('new words') })] })
  assert.equal(deps.versions.docs.length, 2)
  assert.equal(deps.items.docs[0].publishedVersion, 2)
})

test('an entry gone from the list is unpublished; the security templates and other slates are left alone', async () => {
  const deps = stores()
  await deps.items.insertOne({ _id: `${SECURITY_PREFIX}threat-model`, kind: 'slate', origin: 'builtin', status: 'published', slug: 'threat-model' })
  await seedLibrarySlates({ ...deps, slates: [entry('slate-a'), entry('slate-b')] })
  const fewer = await seedLibrarySlates({ ...deps, slates: [entry('slate-a')] })
  assert.deepEqual(fewer.unpublished, [`${SLATE_PACK_PREFIX}slate-b`])
  assert.equal(deps.items.docs.find((d) => d._id === `${SECURITY_PREFIX}threat-model`).status, 'published')
  assert.ok(deps.items.docs.find((d) => d._id === `${SLATE_PACK_PREFIX}slate-b`), 'never deleted')
})

test('a slug another item holds is skipped, and a bad entry is refused by name', async () => {
  const deps = stores()
  await deps.items.insertOne({ _id: 'someone-else', kind: 'slate', origin: 'community', status: 'published', slug: 'slate-a' })
  const report = await seedLibrarySlates({ ...deps, slates: [entry('slate-a')] })
  assert.deepEqual(report.skipped, [`${SLATE_PACK_PREFIX}slate-a`])
  await assert.rejects(seedLibrarySlates({ ...stores(), slates: [entry('slate-c', { category: 'misc' })] }), /library slate slate-c: category/)
  assert.throws(() => librarySlateContent(entry('slate-d', { plans: undefined }), applyPlanToJSON), /give it spec\(\) or plans\(\)/)
})

test('an entry with board() carries the smart component as the slate\'s first board, beside its notes', () => {
  const workshop = catalogSample('retro', catalogSamples)
  const { slate } = librarySlateContent(entry('slate-e', { board: () => ({ workshop, origin: { x: 260.4, y: 0 } }) }), applyPlanToJSON)
  assert.deepEqual(slate.options.workshopOrigin, { x: 260, y: 0 })
  assert.equal(slate.creative.revision, 0)
  assert.equal(slate.creative.model.kind, 'workshop')
  assert.equal(slate.nodes.length, 1)
})

test('padWords keeps framed words off the edge they sit against; a note drawn inside another, a centered or a one-line note is left as it is', () => {
  const n = (id, o) => ({ options: { id, text: 'words', width: 200, height: 100, ...o } })
  const [left, top, inside, centered, short] = padWords([
    n('left', { textXAlign: 'left', textYAlign: 'middle' }),
    n('top', { textXAlign: 'left', textYAlign: 'top' }),
    n('inside', { textXAlign: 'left', textYAlign: 'top', groupId: 'frame' }),
    n('centered', { textXAlign: 'center', textYAlign: 'middle' }),
    n('short', { textXAlign: 'left', textYAlign: 'top', height: 40 }),
  ], 10)
  assert.deepEqual(left.options.textInset, { left: 0.05, right: 0.05 })
  assert.deepEqual(top.options.textInset, { left: 0.05, right: 0.05, top: 0.1 })
  assert.equal(inside.options.textInset, undefined)
  assert.equal(centered.options.textInset, undefined)
  assert.deepEqual(short.options.textInset, { left: 0.05, right: 0.05 })
})

test('cardsLike moves the named note first; a name that is not a note fails the start', () => {
  const nodes = ['a', 'b', 'c'].map((id) => ({ options: { id } }))
  assert.deepEqual(cardsLike(nodes, 'c').map((n) => n.options.id), ['c', 'a', 'b'])
  assert.throws(() => cardsLike(nodes, 'x', 'slug'), /cardsLike x/)
})

test('a slate that carries a board gives its cards a note look, never its title band: the first note with words is a readable sticky', () => {
  for (const item of LIBRARY_SLATES.filter((e) => typeof e.board === 'function')) {
    const { slate } = librarySlateContent(item, applyPlanToJSON)
    const first = slate.nodes.find((n) => String(n.options.text || '').trim() && !n.options.image)
    assert.ok(Number(first.options.fontSize) <= 18, `${item.slug}: cards follow ${first.options.id} (font ${first.options.fontSize})`)
    assert.ok(!/title|band|kicker|name/.test(first.options.id), `${item.slug}: cards follow ${first.options.id}, not the title`)
  }
})
