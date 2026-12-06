// The wizard's Preview shows every slate it would make, each with its own picture and what it holds
// (PROD v2.12.1, 2026-12-06, Living architecture of Slatebox/slatebox + Slatebox/slateboxjs: "Makes 24 slates",
// but only the first card had a picture, the other 23 were blank, and every card read "Empty for now").
//   1. a preview saves nothing, so its slates have no shareId; SnapSlate drew each into slate_<shareId>, so all
//      24 pictures went into the first card's element. Each card now has a made-up id of its own, and a
//      picture of a slate that was never saved joins no collaboration room.
//   2. the runner answered each slate's counts as this run's changes (added, updated, removed), while the
//      wizard reads notes, connectors and cards: every caption was "Empty for now". The preview now counts
//      what each slate holds (an icon drawn with a note is part of that note).
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-preview-thumbs.test.mjs
import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import G1 from '../enterprise/recipes/github-architecture/index.mjs'
import { FILES, REPO } from '../web/app/imports/api/common/architecture/fixtures/acme-monorepo.mjs'
import { slateCounts } from '../enterprise/server/recipes/reconcile.mjs'
import { memoryCollection } from '../enterprise/server/recipes/vendors/github/store.mjs'
import { createVendor } from '../enterprise/server/recipes/vendors/github/index.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'
import { previewCaption, previewCards, previewSummary } from '../enterprise/client/recipes/recipesModel.mjs'
import { createFakeGithub } from './fakes/github-api.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const OTHER = 'acme/engine'

async function livingArchitecturePreview() {
  const at = Date.UTC(2026, 11, 6, 12)
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const github = createFakeGithub({ now: () => at })
  github.addRepo(REPO, { files: FILES })
  github.addRepo(OTHER, { files: FILES })
  const collections = { installations: memoryCollection(), deliveries: memoryCollection(), appSettings: memoryCollection(), flows: memoryCollection() }
  const settings = { appId: '123', slug: 'slatebox', clientId: 'Iv1.abc', clientSecret: 'cs_test', privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }), webhookSecret: 'whsec_github_app_test' }
  const vendor = createVendor({ collections, master: loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') }), settings: () => settings, fetch: github.fetch, now: () => at, origin: () => 'https://app.test', later: () => {} })
  const w = createRecipeWorld({ recipes: [G1], realVendors: { github: vendor }, now: at })
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Architecture' })
  await vendor.stores.installations.upsert('42', { account: 'acme', repos: [REPO, OTHER], allRepos: false, suspended: false })
  await vendor.stores.installations.linkUser('42', 'ana')
  const ana = w.person('ana')
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'github-architecture', config: { repos: [REPO, OTHER] } })
  return w.service.preview(ana, recipe.instanceId)
}

test('each drawn preview slate is captioned with what it holds, never "Empty for now"', async () => {
  const shown = await livingArchitecturePreview()
  const drawn = shown.slates.filter((s) => s.slate.nodes.length > 0)
  assert.ok(drawn.length >= 6, `two repositories make several drawn slates (${drawn.length})`)
  for (const s of drawn) {
    assert.ok(s.counts.notes > 0, `${s.name}: its notes are counted (${JSON.stringify(s.counts)})`)
    assert.ok(s.counts.notes <= s.slate.nodes.length, `${s.name}: no more notes than the slate holds`)
    assert.notEqual(previewCaption(s), 'Empty for now', `${s.name}`)
    assert.match(previewCaption(s), /^\d+ notes?( · \d+ connectors?)?$/)
  }
  assert.ok(drawn.some((s) => s.counts.connectors > 0), 'lines between parts are counted')
  // the change counts stay for the API's answer (notes added, changed and removed)
  assert.ok(drawn.every((s) => Number.isFinite(s.counts.added)))
  const total = drawn.reduce((n, s) => n + s.counts.notes, 0)
  assert.match(previewSummary(shown), new RegExp(`^Makes ${shown.slates.length} slates · ${total} notes, \\d+ connectors`))
})

test('every preview card draws into an element of its own, even though no preview slate has a shareId', async () => {
  const shown = await livingArchitecturePreview()
  assert.ok(shown.slates.every((s) => !s.slate.shareId), 'a preview saves no slate, so none has a shareId')
  const cards = previewCards(shown)
  assert.equal(cards.length, shown.slates.length)
  const ids = cards.map((c) => c.slate.shareId)
  assert.equal(new Set(ids).size, ids.length, 'one picture element per card')
  for (const id of ids) assert.match(id, /^recipe_preview_\d+_[A-Za-z0-9_]*$/, 'a made-up id, safe in an element id')
  cards.forEach((c, i) => {
    assert.equal(c.name, shown.slates[i].name)
    assert.deepEqual(c.slate.nodes, shown.slates[i].slate.nodes, 'the same notes drawn')
    assert.equal(c.counts, shown.slates[i].counts)
  })
  assert.equal(shown.slates[0].slate.shareId ?? null, null, 'the answer itself is left as it was')
  // the same two names (a repository drawn twice) still get two elements
  const twice = previewCards({ slates: [{ role: 'arch-context', key: 'a/b', slate: { nodes: [] } }, { role: 'arch-context', key: 'a/b', slate: null }] })
  assert.notEqual(twice[0].slate.shareId, twice[1].slate.shareId)
  assert.deepEqual(twice[1].slate.nodes, [])
})

test('the wizard draws each card from previewCards, with no collaboration room, and captions it from previewCaption', () => {
  const shown = read('enterprise/client/recipes/install/steps/PreviewShown.jsx')
  assert.match(shown, /const slates = previewCards\(preview\)/)
  assert.match(shown, /<SnapSlate slate=\{s\.slate\} allowDrag=\{false\} allowZoom=\{false\} disableCollab index=\{i\} \/>/)
  assert.doesNotMatch(shown, /preview\.slates \|\| \[\]/, 'never the raw slates, which share one element')
  assert.equal((shown.match(/\{previewCaption\(s\)\}/g) || []).length, 2, 'phone list and computer cards')
  // SnapSlate itself never names two pictures slate_undefined: one with no shareId gets an id of its own
  const snap = read('web/app/imports/ui/components/SnapSlate.jsx')
  assert.match(snap, /const containerId = overrideContainer \? 'slatePreviewContainer' : `slate_\$\{slate\?\.shareId \|\| `snap\$\{ownId\}`\}`/)
  assert.match(snap, /container: containerId,/)
  assert.match(snap, /id=\{containerId\}/)
  assert.doesNotMatch(snap, /`slate_\$\{(ss|slate\?)\.shareId\}`/)
})

test('slateCounts: an icon drawn with its note is that note; a group of notes is its notes; lines once each', () => {
  const node = (id, extra = {}, associations = []) => ({ options: { id, text: id, ...extra }, relationships: { associations } })
  const slate = {
    nodes: [
      node('n1', { groupId: 'n1' }, [{ parentId: 'n1', childId: 'n2' }]),
      node('i1', { text: '', groupId: 'n1' }), // n1's icon
      node('n2', {}, [{ parentId: 'n1', childId: 'n2' }]), // the same line, kept on both ends
      node('g1', { groupId: 'grp' }), // a person's group of two notes: both count
      node('g2', { groupId: 'grp' }, [{ parentId: 'g2', childId: 'g1' }]),
    ],
  }
  assert.deepEqual(slateCounts(slate), { notes: 4, connectors: 2, cards: 0 })
  assert.deepEqual(slateCounts({ nodes: [] }, { boards: [{ cards: [{}, {}] }, { cards: [{}] }, {}] }), { notes: 0, connectors: 0, cards: 3 })
  assert.deepEqual(slateCounts(null), { notes: 0, connectors: 0, cards: 0 })
  assert.equal(previewCaption({ counts: { notes: 1, connectors: 1, cards: 2 } }), '1 note · 1 connector · 2 cards')
  assert.equal(previewCaption({ counts: { added: 14 } }), 'Empty for now')
})
