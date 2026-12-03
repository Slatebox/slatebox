// Recipes banked in the library (kind recipe) and who sees an item (audience, every kind): a recipe is
// saved as its spec with nothing personal, shared with a team at once (members only, a team admin can
// take it back), sent for public review (facts and a dry run on samples, never the reviewer's sign-ins),
// used by someone else as a draft in their own project that waits for their picks, and offered again
// when a newer version is out. Where recipes do not run, none is taken or listed (404 recipes_off).
// The Slatebox recipes are seeded as public items by Slatebox.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/library-recipes.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { audienceOf, libraryUpdate, listedKinds } from '../web/app/imports/api/common/library-model.mjs'
import { RECIPE_TEMPLATES } from '../web/app/imports/api/common/recipe-templates.mjs'
import { builtinContent, seedRecipeBuiltins } from '../web/app/server/library/builtins.mjs'
import { validateSpec } from '../web/app/imports/api/common/recipe-spec.mjs'
import { libraryRecipeHooks, presetCreate, sampleRun } from '../enterprise/server/recipes/library.mjs'
import { createRecipeFor } from '../enterprise/server/recipes/recipe-for.mjs'
import custom from '../enterprise/recipes/custom/index.mjs'
import webhookRender from '../enterprise/recipes/webhook-render/index.mjs'
import slackDigest from '../enterprise/recipes/slack-digest/index.mjs'
import { libraryCollection, makeLibrary } from './library-test-stores.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'
import { manifestFor } from '../enterprise/common/recipes/catalog.mjs'

const TEAM = '9f1c2d3e-1234-4abc-8def-0123456789ab'
const CHANNEL = 'C0123ABCD45'
const triage = () => structuredClone(RECIPE_TEMPLATES.find((t) => t.id === 'web-bugs-triage').spec)
const USERS = { ana: { orgId: 'org1', name: 'Ana Lee' }, ben: { orgId: 'org1', name: 'Ben Ito' }, cy: { orgId: 'org2', name: 'Cy Park' }, admin: { name: 'Admin' }, lone: { name: 'Lone Wolf' } }
const person = (userId) => ({ kind: 'person', userId })

function setup({ on = true } = {}) {
  const w = createRecipeWorld({ recipes: [webhookRender, slackDigest], vendors: { linear: { teamIssues: async () => ({ issues: [], complete: true }) }, slack: { isMember: async () => true } } })
  const hooks = libraryRecipeHooks({ service: w.service, recipeFor: createRecipeFor([webhookRender, slackDigest, custom]) })
  const lib = makeLibrary({ slates: libraryCollection(), saveCore: {}, users: USERS, teamAdmins: [{ userId: 'ben', orgId: 'org1' }], recipes: () => (on ? hooks : null), seed: false })
  const anaDrive = w.projects.addDrive({ ownerId: 'ana', orgId: 'org1' })
  const benDrive = w.projects.addDrive({ ownerId: 'ben', orgId: 'org1' })
  return { w, hooks, ...lib, anaDrive, benDrive }
}

test('the Recipes filter shows only where recipes run, and a locked install takes no recipe', async () => {
  assert.deepEqual(listedKinds(), ['component', 'slate', 'presentation', 'course'])
  assert.deepEqual(listedKinds({ recipesOn: true }), ['component', 'slate', 'presentation', 'course', 'recipe'])
  const { library } = setup({ on: false })
  assert.deepEqual(await library.list(person('ana'), { kind: 'recipe' }), { items: [], total: 0 })
  await assert.rejects(library.saveDraft(person('ana'), { kind: 'recipe', spec: triage() }), { status: 404, code: 'recipes_off' })
  assert.deepEqual((await library.review.queue(person('admin'), {})).recipes, false)
})

test('saving a recipe keeps its spec and nothing personal; a private item is listed for no one', async () => {
  const { w, library, items, versions, anaDrive } = setup()
  const made = await w.service.create(person('ana'), anaDrive, { recipeId: 'custom', spec: triage(), config: { team: [TEAM], channel: [CHANNEL] } })
  const saved = await library.saveDraft(person('ana'), { kind: 'recipe', instanceId: made.recipe.instanceId })
  assert.equal(saved.audience, 'private')
  const item = items.docs.find((d) => d._id === saved.itemId)
  assert.equal(item.kind, 'recipe')
  assert.equal(item.title, 'Monday bug triage')
  assert.equal(item.category, 'track')
  const text = JSON.stringify(item)
  for (const secret of [TEAM, CHANNEL, 'ownerId', 'match', 'grants', 'hookId']) assert.ok(!text.includes(secret), secret)
  assert.deepEqual(item.draft.spec, triage())
  assert.deepEqual(item.draft.card.map((l) => l.key), ['when', 'reads', 'keeps', 'posts'])
  assert.equal(versions.docs.length, 0)
  assert.deepEqual((await library.list(person('ben'), { kind: 'recipe' })).items, [])
  assert.deepEqual((await library.list(person('ana'), { kind: 'recipe' })).items, [], 'the list is what others see')
  // a spec that does not check is never saved
  await assert.rejects(library.saveDraft(person('ana'), { kind: 'recipe', spec: { ...triage(), when: { kind: 'schedule', cron: '*/5 * * * *' } } }), { code: 'bad_spec' })
  // saving keeps it private for anyone: who sees it is library.setAudience alone (the activity log records it; an agent's asks the person first)
  await assert.rejects(library.saveDraft({ kind: 'agent', userId: 'ana', tokenId: 't' }, { kind: 'recipe', spec: triage(), audience: 'team' }), { code: 'invalid_request' })
  await assert.rejects(library.saveDraft(person('ana'), { kind: 'recipe', spec: triage(), audience: 'public' }), { code: 'invalid_request' })
})

test('my team: shared at once without review, members only; a team admin can take it back', async () => {
  const { library, items } = setup()
  const draft = await library.saveDraft(person('ana'), { kind: 'recipe', spec: triage() })
  const saved = await library.setAudience(person('ana'), { itemId: draft.itemId, audience: 'team' })
  assert.equal(saved.audience, 'team')
  const item = items.docs.find((d) => d._id === saved.itemId)
  assert.deepEqual([item.status, item.team.orgId, item.team.version], ['draft', 'org1', 1])
  assert.equal(audienceOf(item), 'team')
  const benSees = await library.list(person('ben'), { kind: 'recipe' })
  assert.deepEqual(benSees.items.map((i) => [i.id, i.audience]), [[saved.itemId, 'team']])
  assert.equal((await library.list(person('ben'), { audience: 'team' })).items.length, 1)
  assert.equal((await library.list(person('ben'), { audience: 'public' })).items.length, 0)
  assert.equal((await library.get(person('ben'), { itemId: saved.itemId })).version.content.kind, 'recipe')
  assert.deepEqual((await library.list(person('cy'), { kind: 'recipe' })).items, [], 'another team sees nothing')
  await assert.rejects(library.get(person('cy'), { itemId: saved.itemId }), { status: 404 })
  await assert.rejects(library.get({ kind: 'visitor' }, { itemId: saved.itemId }), { status: 404 })
  // no team: said plainly
  const lone = await library.saveDraft(person('lone'), { kind: 'recipe', spec: triage() })
  await assert.rejects(library.setAudience(person('lone'), { itemId: lone.itemId, audience: 'team' }), { code: 'no_team' })
  // Ben is a team admin: he may take it back from the team, never change it
  await library.setAudience(person('ben'), { itemId: saved.itemId, audience: 'private' })
  assert.deepEqual((await library.list(person('ben'), { kind: 'recipe' })).items, [])
  await assert.rejects(library.setAudience(person('ben'), { itemId: saved.itemId, audience: 'team' }), { status: 404 }, 'private again: not his to see')
})

test('audience works for every kind: a smart component shared with the team', async () => {
  const { library, items } = setup()
  const id = 'comp1'
  await items.insertOne({ _id: id, kind: 'component', origin: 'user', status: 'draft', reviewStatus: null, slug: 'mine-comp1', title: 'My board', summary: 'A board.', category: 'plan', authorId: 'ana', authorName: 'Ana Lee', provenance: {}, versionCount: 0, counts: {}, draft: builtinContent((await import('slateboxjs/catalog')).catalog[0]) })
  const shared = await library.setAudience(person('ana'), { itemId: id, audience: 'team' })
  assert.equal(shared.audience, 'team')
  assert.equal((await library.list(person('ben'), { kind: 'component', audience: 'team' })).items[0].id, id)
})

test('someone else uses it: a draft in their own project that waits for their picks, with nothing of the author\'s', async () => {
  const { w, library, items, anaDrive, benDrive } = setup()
  const made = await w.service.create(person('ana'), anaDrive, { recipeId: 'custom', spec: triage(), config: { team: [TEAM], channel: [CHANNEL] } })
  const saved = await library.saveDraft(person('ana'), { kind: 'recipe', instanceId: made.recipe.instanceId })
  await library.setAudience(person('ana'), { itemId: saved.itemId, audience: 'team' })
  const used = await library.fork(person('ben'), { itemId: saved.itemId, projectId: benDrive })
  assert.deepEqual(used.slots.map((s) => s.slot), ['team', 'channel'])
  const copy = await w.store.instances.findOne({ _id: used.instanceId })
  assert.deepEqual([copy.ownerId, copy.projectId, copy.state, copy.libraryItemId, copy.libraryVersion], ['ben', benDrive, 'draft', saved.itemId, 1])
  assert.deepEqual(copy.config, {}, 'no config travels')
  assert.deepEqual(copy.spec, triage())
  assert.equal(await w.store.grants.countDocuments({ instanceId: copy._id }), 0)
  assert.equal(await w.store.hooks.countDocuments({ 'scope.instanceId': copy._id }), 0)
  assert.equal(items.docs.find((d) => d._id === saved.itemId).counts.copies, 1)
  await assert.rejects(library.fork(person('ben'), { itemId: saved.itemId }), { code: 'invalid_request' }, 'a recipe needs a project')
  // a newer version: offered, never applied
  const item = items.docs.find((d) => d._id === saved.itemId)
  assert.equal(libraryUpdate(item, copy.libraryVersion), null)
  await library.saveDraft(person('ana'), { kind: 'recipe', itemId: saved.itemId, spec: { ...triage(), summary: 'Every Monday at 9, the open Linear bugs and urgent ones on a triage board.' } })
  await library.setAudience(person('ana'), { itemId: saved.itemId, audience: 'team' })
  assert.equal(libraryUpdate(items.docs.find((d) => d._id === saved.itemId), copy.libraryVersion), 2)
  assert.deepEqual((await w.store.instances.findOne({ _id: used.instanceId })).spec, triage(), 'the running copy keeps its own spec')
})

test('everyone: sent for review (3 a day), the reviewer reads its facts and a dry run on samples, then approves', async () => {
  const { library, items } = setup()
  const saved = await library.saveDraft(person('ana'), { kind: 'recipe', spec: triage() })
  const sent = await library.setAudience(person('ana'), { itemId: saved.itemId, audience: 'public' })
  assert.equal(sent.status, 'submitted')
  await assert.rejects(library.review.approve(person('admin'), { itemId: saved.itemId }), { code: 'invalid_transition' })
  const opened = await library.review.open(person('admin'), { itemId: saved.itemId })
  assert.deepEqual(opened.reviewCheck.integrations.sort(), ['linear', 'slack'])
  assert.deepEqual(opened.reviewCheck.writes, [{ kind: 'slack.post', mode: 'approve', to: '{channel}', text: 'link' }])
  assert.equal(opened.reviewCheck.cost, 'low')
  assert.deepEqual(opened.reviewCheck.findings, [])
  assert.deepEqual(opened.reviewCheck.samples, { ok: true, cards: 3, notes: 0, wouldPost: 1 }, 'the sample bugs, never the reviewer\'s Linear')
  const approved = await library.review.approve(person('admin'), { itemId: saved.itemId })
  assert.equal(approved.status, 'published')
  const listed = await library.list({ kind: 'visitor' }, { kind: 'recipe' })
  assert.deepEqual(listed.items.map((i) => [i.id, i.audience, i.preview.trigger, i.preview.repeat]), [[saved.itemId, 'public', 'schedule', 'Every Monday at 9:00']], 'a person\'s recipe says when it repeats too')
  assert.deepEqual(listed.items[0].preview.integrations.sort(), ['linear', 'slack'])
  // its own author never approves it
  const own = await library.saveDraft(person('admin'), { kind: 'recipe', spec: { ...triage(), name: 'Admin triage' } })
  await library.submit(person('admin'), { kind: 'recipe', itemId: own.itemId })
  await assert.rejects(library.review.open(person('admin'), { itemId: own.itemId }), { code: 'self_review' })
  // three recipes a day for review
  for (let n = 0; n < 2; n += 1) {
    const more = await library.saveDraft(person('ana'), { kind: 'recipe', spec: { ...triage(), name: `Triage ${n}` } })
    await library.submit(person('ana'), { kind: 'recipe', itemId: more.itemId })
  }
  const fourth = await library.saveDraft(person('ana'), { kind: 'recipe', spec: { ...triage(), name: 'Triage again' } })
  await assert.rejects(library.submit(person('ana'), { kind: 'recipe', itemId: fourth.itemId }), { status: 429 })
  assert.ok(items.docs.length >= 5)
})

test('the Slatebox recipes are public items by Slatebox, seeded idempotently; installs preset a built-in', async () => {
  let n = 0
  const store = { items: libraryCollection(), versions: libraryCollection(), events: libraryCollection(), newId: () => 'e' + ++n, now: () => Date.parse('2026-11-30T00:00:00Z'), check: validateSpec }
  const first = await seedRecipeBuiltins(store)
  assert.equal(first.created.length, RECIPE_TEMPLATES.length)
  const digest = store.items.docs.find((d) => d._id === 'builtin-recipe-slack-digest')
  // each card says when it repeats (recipeRepeat), never "Built into Slatebox"
  assert.equal(digest.preview.repeat, 'Every Monday at 7:30')
  // (2026-12-03: Living architecture: code comments on pull requests too, while that switch is on)
  assert.equal(store.items.docs.find((d) => d._id === 'builtin-recipe-github-architecture').preview.repeat, 'On every push and each pull request')
  assert.ok(store.items.docs.every((d) => typeof d.preview.repeat === 'string' && d.preview.repeat), 'every built-in says when it repeats')
  assert.deepEqual([digest.kind, digest.origin, digest.status, digest.authorName, digest.recipePage], ['recipe', 'builtin', 'published', 'Slatebox', 'weekly-status-update'])
  const again = await seedRecipeBuiltins(store)
  assert.deepEqual([again.created.length, again.updated.length, again.unchanged.length], [0, 0, RECIPE_TEMPLATES.length])
  // an item seeded before its card said when it repeats gets the words on the next start (same content)
  const infra = store.items.docs.find((d) => d._id === 'builtin-recipe-github-infrastructure')
  delete infra.preview.repeat
  const refreshed = await seedRecipeBuiltins(store)
  assert.deepEqual([refreshed.updated, refreshed.unchanged.length], [['builtin-recipe-github-infrastructure'], RECIPE_TEMPLATES.length - 1])
  assert.equal(store.items.docs.find((d) => d._id === 'builtin-recipe-github-infrastructure').preview.repeat, 'On every push')
  assert.equal(store.versions.docs.filter((v) => v.itemId === 'builtin-recipe-github-infrastructure').length, 1, 'no new version: only its face changed')
  const fewer = await seedRecipeBuiltins({ ...store, templates: RECIPE_TEMPLATES.slice(1) })
  assert.deepEqual(fewer.unpublished, ['builtin-recipe-github-architecture'])
  // a built-in's preset becomes its settings and schedule
  assert.deepEqual(presetCreate(slackDigest.manifest, { cron: '30 7 * * 1' }), { config: {}, triggers: [{ kind: 'schedule', cron: '30 7 * * 1' }] })
  assert.deepEqual(presetCreate(webhookRender.manifest, { format: 'board', merge: 'append', component: 'incident-review' }).config, { format: 'board', merge: 'append' })
  // the custom example runs on the samples
  assert.deepEqual(await sampleRun(RECIPE_TEMPLATES.find((t) => t.id === 'weekly-status-words').spec), { ok: true, cards: 3, notes: 0, wouldPost: 1 }, 'its optional post channel picked on the samples too')
})

test('using a built-in from the library adds it with its preset, waiting for picks', async () => {
  const { w, library, items, versions, events, benDrive } = setup()
  await seedRecipeBuiltins({ items, versions, events, newId: () => 'ev' + Math.random().toString(36).slice(2), check: validateSpec })
  const used = await library.fork(person('ben'), { itemId: 'builtin-recipe-webhook-render', projectId: benDrive })
  const row = await w.store.instances.findOne({ _id: used.instanceId })
  assert.deepEqual([row.recipeId, row.libraryItemId, row.state], ['webhook-render', 'builtin-recipe-webhook-render', 'draft'])
  assert.deepEqual(row.config, { format: 'board', merge: 'append' })
  const digest = await library.fork(person('ben'), { itemId: 'builtin-recipe-slack-digest', projectId: benDrive })
  const d = await w.store.instances.findOne({ _id: digest.instanceId })
  assert.deepEqual(d.triggers.find((t) => t.kind === 'schedule').cron, '30 7 * * 1')
  assert.deepEqual(digest.slots.map((s) => s.slot), ['channels'], 'its channels are picked by the person who adds it')
})

test('a built-in\'s library summary claims no write its recipe does not make (Pull request impact writes a comment, not a check)', () => {
  const claims = [
    [/\bchecks?\b/i, 'github.check_run'],
    [/\bcomment\b/i, 'github.pr_comment'],
    [/\bpull request on\b|\bopens? a pull request\b/i, 'github.pull_request'],
  ]
  for (const t of RECIPE_TEMPLATES) {
    const manifest = manifestFor(t.spec.engine)
    if (!manifest) continue
    const writes = (manifest.writes || []).map((w) => w.kind)
    for (const [words, kind] of claims) if (words.test(t.spec.summary)) assert.ok(writes.includes(kind), `${t.id} says "${t.spec.summary}" but writes only ${writes.join(', ') || 'nothing'}`)
  }
  // (2026-12-03: Pull request impact is Living architecture: code's switch, and that recipe does comment)
  assert.equal(RECIPE_TEMPLATES.find((t) => t.id === 'github-pr-impact'), undefined, 'folded into Living architecture: code')
  const code = RECIPE_TEMPLATES.find((t) => t.id === 'github-architecture').spec.summary
  assert.match(code, /pull request comments/)
  assert.ok(manifestFor('github-architecture').writes.some((w) => w.kind === 'github.pr_comment'))
  const infra = RECIPE_TEMPLATES.find((t) => t.id === 'github-infrastructure').spec.summary
  assert.doesNotMatch(infra, /comment|check|pull request/i)
  assert.deepEqual(manifestFor('github-infrastructure').writes, [], 'read-only: it writes nothing outside Slatebox')
})
