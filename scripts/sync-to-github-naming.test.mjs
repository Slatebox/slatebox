// Sync to GitHub, one name (owner 2026-12-07): the keeper (github-mermaid-sync) was "Diagram keeper" on a
// slate's panel, "Diagrams as code · <repo>" in projects and lists, and "Synced: <file>" on its chip. Now it
// is "Sync to GitHub" everywhere, shown under the recipe it belongs to; old names still find it in chat, and
// a boot migration renames instances still carrying the old default name. Copy and grouping only.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { manifest as keeper } from '../enterprise/recipes/github-mermaid-sync/manifest.mjs'
import { defaultName } from '../enterprise/server/recipes/service.mjs'
import {
  KEEPER_RECIPE, SYNC_ALIASES, SYNC_TO_GITHUB, keeperName, keeperRepo, namesKeeper, nestUnderParents, parentIdOf, recipeListName, renamedKeeperName,
} from '../enterprise/common/recipes/sync-naming.mjs'
import * as coreWords from '../web/app/imports/api/common/sync-words.mjs'
import { maintainedPill, maintainedRows } from '../enterprise/client/recipes/recipesModel.mjs'
import { MIGRATION_ID, migrateSyncName } from '../enterprise/server/recipes/migrations/sync-name-2026-12.mjs'
import { matchFacilitationIntent } from '../web/app/imports/api/common/chat-intents/facilitation-match.mjs'
import { closestRecipe, recipeByWords, startIntent } from '../web/app/imports/api/common/chat-intents/facilitation-run.mjs'

const NOW = Date.parse('2026-12-07T13:00:00Z')
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('the keeper is called Sync to GitHub: its label, agent, install project and new instances', () => {
  assert.equal(keeper.label, 'Sync to GitHub')
  assert.equal(keeper.agentName, 'Sync to GitHub')
  assert.equal(keeper.install.projectName, 'Sync to GitHub')
  assert.equal(defaultName(keeper, { repo: 'Slatebox/slatebox' }), 'Sync to GitHub · Slatebox/slatebox')
  // the repo-sync keepers were already named so; the companions now match them
  assert.match(read('enterprise/server/recipes/repo-sync.mjs'), /name: `Sync to GitHub · \$\{repo\}`/)
  assert.match(read('enterprise/server/recipes/service.mjs'), /name: `\$\{entry\.manifest\.label\} · \$\{repo\}`/)
  // no copy a person reads still says the old names
  for (const file of ['enterprise/recipes/github-mermaid-sync/manifest.mjs', 'enterprise/server/recipes/actions.mjs', 'enterprise/client/recipes/ProjectRecipes.jsx', 'enterprise/client/recipes/MaintainedNotes.jsx']) {
    const strings = read(file).split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join('\n')
    assert.doesNotMatch(strings, /Diagram keeper|'Diagrams as code'|\(Diagrams as code\)/, file)
  }
  assert.doesNotMatch(read('docs/recipes.md'), /\| Diagram keeper \||named "Diagrams as code · /)
})

test('names: the old default maps to the new one, a name a person gave is kept', () => {
  assert.equal(renamedKeeperName('Diagrams as code · Slatebox/slatebox'), 'Sync to GitHub · Slatebox/slatebox')
  assert.equal(renamedKeeperName('Diagrams as code'), 'Sync to GitHub')
  assert.equal(renamedKeeperName('Our architecture files'), null)
  assert.equal(renamedKeeperName('Diagrams as code for the API'), null, 'only the default form: label, then " · "')
  assert.equal(renamedKeeperName('Sync to GitHub · acme/api'), null, 'already renamed')
  assert.equal(keeperName('Diagrams as code · acme/api'), 'Sync to GitHub · acme/api')
  assert.equal(keeperName('Our architecture files'), 'Our architecture files')
  assert.equal(keeperName(''), SYNC_TO_GITHUB)
})

test('grouping: a keeper belongs to its companion recipe, or to the one recipe it syncs for', () => {
  assert.equal(parentIdOf({ _id: 'a-dac-x', recipeId: KEEPER_RECIPE, companionOf: 'a' }), 'a')
  assert.equal(parentIdOf({ _id: 'k', recipeId: KEEPER_RECIPE, sourceIds: ['r1'] }), 'r1')
  assert.equal(parentIdOf({ _id: 'k', recipeId: KEEPER_RECIPE, sourceIds: ['r1', 'r2'] }), null, 'shared by two recipes: its own row')
  assert.equal(parentIdOf({ _id: 'k', recipeId: KEEPER_RECIPE }), null, 'mapped by hand')
  assert.equal(parentIdOf({ _id: 'x', recipeId: 'github-architecture', companionOf: 'a' }), null, 'only the keeper')
  const companion = { _id: 'a-dac-x', recipeId: KEEPER_RECIPE, companionOf: 'a', name: 'Diagrams as code · Slatebox/slatebox' }
  assert.equal(keeperRepo(companion), 'Slatebox/slatebox', 'from its name when no config is published')
  assert.equal(keeperRepo({ ...companion, config: { repo: 'acme/api' } }), 'acme/api')
  assert.equal(recipeListName(companion, 'GitHub architect'), 'GitHub architect · Sync to GitHub: Slatebox/slatebox')
  assert.equal(recipeListName(companion, null), 'Sync to GitHub · Slatebox/slatebox')
  assert.equal(recipeListName({ recipeId: 'linear-roadmap', name: 'Roadmap' }, 'x'), 'Roadmap')
  // lists: each keeper right after its recipe; one whose recipe is not listed stays where it is
  const rows = [{ _id: 'k1', recipeId: KEEPER_RECIPE, companionOf: 'a' }, { _id: 'b' }, { _id: 'a' }, { _id: 'k2', recipeId: KEEPER_RECIPE, companionOf: 'gone' }]
  assert.deepEqual(nestUnderParents(rows).map((r) => r._id), ['b', 'a', 'k1', 'k2'])
  // the project's Recipes tab lists them so
  const tab = read('enterprise/client/recipes/ProjectRecipes.jsx')
  assert.match(tab, /nestUnderParents\(instances, \(i\) => i\._id, parentIdOf\)\.map/)
  assert.match(tab, /shownName=\{shownName\(i\)\}/)
  assert.match(read('enterprise/server/recipes/meteor.js'), /companionOf: 1, sourceIds: 1,/, 'the publication carries the link')
})

const ARCH = { instanceId: '64bwjq2rtdFiiy59u', name: 'Living architecture: code · Slatebox/slatebox', agentName: 'GitHub architect', ownerName: 'Tim Heckel', noteIds: ['a', 'b'], recipeId: 'github-architecture', integration: 'github', state: 'active', source: { repo: 'Slatebox/slatebox', more: 0 }, trigger: { kind: 'vendor', event: 'github.push' }, lastRunAt: '2026-12-07T12:20:00Z', projectId: 'P1' }
const KEEP = { instanceId: '64bwjq2rtdFiiy59u-dac-cno0zp', name: 'Diagrams as code · Slatebox/slatebox', agentName: 'Sync to GitHub', ownerName: 'Tim Heckel', noteIds: ['s1'], recipeId: KEEPER_RECIPE, integration: 'github', state: 'paused', source: { repo: 'Slatebox/slatebox', more: 0 }, trigger: { kind: 'vendor', event: 'github.push' }, lastRunAt: '2026-12-07T09:00:00Z', projectId: 'P1', parentInstanceId: '64bwjq2rtdFiiy59u', parentAgentName: 'GitHub architect' }

test('the slate panel: Sync to GitHub is a sub-line of the recipe it belongs to, with its own controls', () => {
  const rows = maintainedRows([ARCH, KEEP], NOW)
  assert.equal(rows.length, 1, 'one row')
  assert.equal(rows[0].title, 'GitHub architect')
  assert.equal(rows[0].meta, '2 notes · last run 40 min ago · runs for Tim')
  assert.deepEqual(rows[0].children, [{
    instanceId: KEEP.instanceId, title: 'Sync to GitHub', line: 'Sync to GitHub: Slatebox/slatebox · Paused', meta: '1 note · last run 4 h ago', noteIds: ['s1'],
    openPath: '/projects/P1?tab=recipes&recipe=64bwjq2rtdFiiy59u-dac-cno0zp', pullRequest: null,
  }])
  // the keeper's own pull request (ready to merge) still shows once it sits under its recipe
  const open = { number: 86, repo: 'Slatebox/slatebox', state: 'open', url: 'https://github.com/Slatebox/slatebox/pull/86' }
  const withPr = maintainedRows([ARCH, { ...KEEP, pullRequest: open }], NOW)
  assert.equal(withPr[0].children[0].pullRequest?.kind, 'waiting')
  assert.equal(withPr[0].children[0].pullRequest?.number, 86)
  assert.match(read('enterprise/client/recipes/MaintainedNotes.jsx'), /c\.pullRequest && <PullRequestCall call=\{c\.pullRequest\}/)
  assert.equal(maintainedPill([ARCH, KEEP]), 'Kept up to date by GitHub architect')
  // its recipe keeps no notes here: a row of its own, named for that recipe
  const alone = maintainedRows([{ ...ARCH, noteIds: [] }, KEEP], NOW)
  assert.deepEqual(alone.map((r) => [r.title, r.children.length]), [['GitHub architect · Sync to GitHub: Slatebox/slatebox', 0]])
  // no recipe behind it
  const own = maintainedRows([{ ...KEEP, parentInstanceId: undefined, parentAgentName: undefined, state: 'active' }], NOW)
  assert.equal(own[0].title, 'Sync to GitHub · Slatebox/slatebox')
  assert.equal(own[0].meta, '1 note · last run 4 h ago · runs for Tim')
  // the panel draws the sub-line with its own Show notes and Open recipe
  const panel = read('enterprise/client/recipes/MaintainedNotes.jsx')
  assert.match(panel, /r\.children\.map\(\(c\) =>/)
  assert.match(panel, /data-maintained-sync=\{c\.instanceId\}/)
  assert.match(panel, /showNotes\(c\.noteIds\)/)
  assert.match(panel, /to=\{c\.openPath\}/)
})

test('the server says which recipe a keeper belongs to (lists and the slate panel)', () => {
  const service = read('enterprise/server/recipes/service.mjs')
  assert.match(service, /displayName: recipeListName\(instance, parent\?\.parentAgentName\)/)
  assert.equal((service.match(/const parent = isKeeper\(instance\) \? await parentOf\(instance\) : null/g) || []).length, 2, 'recipes.list/get and recipes.notesOn')
})

function fakeInstances(rows) {
  const docs = rows.map((r) => ({ ...r }))
  return {
    docs,
    find: (q) => ({ toArray: async () => docs.filter((d) => d.recipeId === q.recipeId && new RegExp(q.name.$regex).test(d.name)) }),
    updateOne: async (q, u) => {
      const d = docs.find((x) => x._id === q._id && x.name === q.name)
      if (!d) return { matchedCount: 0, modifiedCount: 0 }
      Object.assign(d, u.$set)
      return { matchedCount: 1, modifiedCount: 1 }
    },
  }
}

test('the boot migration renames old default names only, keeps a copy, and is idempotent', async () => {
  const instances = fakeInstances([
    { _id: 'a-dac-x', recipeId: KEEPER_RECIPE, name: 'Diagrams as code · Slatebox/slatebox', companionOf: 'a', state: 'paused' },
    { _id: 'k2', recipeId: KEEPER_RECIPE, name: 'Diagrams as code', state: 'active' },
    { _id: 'k3', recipeId: KEEPER_RECIPE, name: 'Our architecture files', state: 'active' },
    { _id: 'k4', recipeId: KEEPER_RECIPE, name: 'Sync to GitHub · acme/api', state: 'active' },
    { _id: 'k5', recipeId: KEEPER_RECIPE, name: 'Diagrams as code for the API', state: 'active' },
    { _id: 'o1', recipeId: 'github-architecture', name: 'Diagrams as code · not a keeper', state: 'active' },
  ])
  const copies = []
  const backups = { insertOne: async (doc) => { if (copies.some((c) => c._id === doc._id)) throw Object.assign(new Error('dup'), { code: 11000 }); copies.push(structuredClone(doc)) } }
  const first = await migrateSyncName({ instances, backups, clock: () => NOW })
  assert.deepEqual(first, { seen: 2, renamed: 2 })
  assert.deepEqual(instances.docs.map((d) => d.name), ['Sync to GitHub · Slatebox/slatebox', 'Sync to GitHub', 'Our architecture files', 'Sync to GitHub · acme/api', 'Diagrams as code for the API', 'Diagrams as code · not a keeper'])
  assert.deepEqual(instances.docs.map((d) => d.state), ['paused', 'active', 'active', 'active', 'active', 'active'], 'nothing but the name changes')
  assert.deepEqual(copies.map((c) => [c._id, c.row.name]), [[`${MIGRATION_ID}:instances:a-dac-x`, 'Diagrams as code · Slatebox/slatebox'], [`${MIGRATION_ID}:instances:k2`, 'Diagrams as code']])
  assert.deepEqual(await migrateSyncName({ instances, backups, clock: () => NOW }), { seen: 0, renamed: 0 }, 'a second start changes nothing')
  // wired at start, with its counts logged
  const meteor = read('enterprise/server/recipes/meteor.js')
  assert.match(meteor, /migrateSyncName\(\{ instances: store\.instances, backups: db\.collection\('recipeMigrationBackups'\), clock \}\)/)
  assert.match(meteor, /code: 'sync_name_done', msg: `sync-name: \$\{out\.seen\} old-named, \$\{out\.renamed\} renamed`/)
})

test('chat: "diagram keeper", "diagrams as code" and "sync to github" all find it', async () => {
  assert.equal(SYNC_ALIASES.source, coreWords.SYNC_ALIASES.source, 'enterprise and the core say the same words')
  assert.equal(SYNC_TO_GITHUB, coreWords.SYNC_TO_GITHUB)
  assert.equal(KEEPER_RECIPE, coreWords.KEEPER_RECIPE)
  for (const words of ['diagram keeper', 'the Diagram keeper', 'diagrams as code', 'Diagrams-as-code', 'sync to github', 'Sync to GitHub', 'github sync']) assert.ok(namesKeeper(words), words)
  for (const words of ['roadmap', 'the diagrams', 'keeper']) assert.ok(!namesKeeper(words), words)
  const recipes = [
    { instanceId: 'arch', recipeId: 'github-architecture', name: 'Living architecture: code · Slatebox/slatebox', displayName: 'Living architecture: code · Slatebox/slatebox' },
    { instanceId: 'arch-dac-x', recipeId: KEEPER_RECIPE, name: 'Diagrams as code · Slatebox/slatebox', displayName: 'GitHub architect · Sync to GitHub: Slatebox/slatebox' },
  ]
  for (const words of ['diagram keeper', 'diagrams as code', 'sync to github', 'Sync to GitHub: Slatebox/slatebox', 'Diagrams as code · Slatebox/slatebox']) assert.equal(recipeByWords(recipes, words)?.instanceId, 'arch-dac-x', words)
  assert.equal(recipeByWords(recipes, 'living architecture')?.instanceId, 'arch')
  assert.equal(recipeByWords([...recipes, { ...recipes[1], instanceId: 'other' }], 'diagram keeper'), null, 'two keepers: ask which')
  // the parent's agent name leads the keeper's listed name, but naming the parent never picks the keeper
  const listed = recipes.map((r) => (r.recipeId === KEEPER_RECIPE ? { ...r, parentInstanceId: 'arch', parentAgentName: 'GitHub architect' } : r))
  assert.equal(recipeByWords(listed, 'github architect'), null, 'not the keeper: "run github architect" must not run Sync to GitHub')
  assert.equal(recipeByWords(listed, 'GitHub architect · Sync to GitHub: Slatebox/slatebox')?.instanceId, 'arch-dac-x', 'its full listed name')
  assert.equal(recipeByWords(listed, 'sync to github: slatebox')?.instanceId, 'arch-dac-x', 'its own part')
  // the rows chat names recipes from (closestRecipe: this slate's project and the recipes keeping it from
  // elsewhere): name is the listed name, storedName the instance's, aliases the agent names on the slate's panel
  const rows = listed.map((r) => ({ ...r, name: r.displayName, storedName: r.name, ...(r.recipeId !== KEEPER_RECIPE && { aliases: ['GitHub architect'] }) }))
  assert.equal(closestRecipe(rows, 'github architect')?.instanceId, 'arch', 'the parent, never its Sync to GitHub')
  for (const words of ['diagram keeper', 'diagram as code', 'diagrams as code', 'sync to github', 'Diagrams as code · Slatebox/slatebox']) assert.equal(closestRecipe(rows, words)?.instanceId, 'arch-dac-x', words)

  const calls = []
  const ctx = {
    shareId: 's1', typed: true, slate: { projectId: 'P1', name: 'System context' },
    call: async (id, input) => {
      calls.push([id, input])
      if (id === 'recipes.list') return { recipes: recipes.map((r) => ({ ...r, state: 'paused', stateText: 'Paused' })) }
      if (id === 'recipes.mine') return { paused: false, count: 2 }
      if (id === 'recipes.syncedOn') return { synced: [] }
      return {}
    },
  }
  const save = await startIntent(matchFacilitationIntent('save the diagram keeper to the repo now'), ctx)
  assert.deepEqual(calls.filter(([id]) => id === 'recipes.saveNow').map(([, i]) => i.instanceId), ['arch-dac-x'])
  assert.equal(save.reply, 'Saving "GitHub architect · Sync to GitHub: Slatebox/slatebox" to its repository now. It shows in its Runs.')
  assert.deepEqual(save.card.recipes.map((r) => r.name), ['Living architecture: code · Slatebox/slatebox', 'GitHub architect · Sync to GitHub: Slatebox/slatebox'], 'the status card shows the listed names')
  const run = await startIntent(matchFacilitationIntent('run the diagrams as code recipe'), ctx)
  assert.deepEqual(calls.filter(([id]) => id === 'recipes.run').map(([, i]) => i.instanceId), ['arch-dac-x'])
  assert.match(run.reply, /^Running "GitHub architect · Sync to GitHub: Slatebox\/slatebox" now\./)
  await startIntent(matchFacilitationIntent('run the sync to github recipe'), ctx)
  assert.deepEqual(calls.filter(([id]) => id === 'recipes.run').map(([, i]) => i.instanceId), ['arch-dac-x', 'arch-dac-x'])
})
