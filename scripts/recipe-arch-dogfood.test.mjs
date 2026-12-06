// Living architecture, dogfooded on Slatebox's own repositories on PROD v2.13.1 (2026-12-06):
//   1. "Anyone with the link can view the architecture": the settings select showed its label as if chosen
//      while the value was blank, and a run never set the slates' own sharing (they stayed Private in the
//      Share dialog). The select shows the default; every run sets each slate's link from the setting,
//      slates made before included, and a person's own choice wins.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-arch-dogfood.test.mjs
import assert from 'node:assert/strict'
import { generateKeyPairSync, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import G1 from '../enterprise/recipes/github-architecture/index.mjs'
import { FILES, REPO } from '../web/app/imports/api/common/architecture/fixtures/acme-monorepo.mjs'
import { memoryCollection } from '../enterprise/server/recipes/vendors/github/store.mjs'
import { createVendor } from '../enterprise/server/recipes/vendors/github/index.mjs'
import { linkSharingPlan } from '../enterprise/server/recipes/public-view.mjs'
import { configFields, selectValue } from '../enterprise/client/recipes/recipesModel.mjs'
import { manifest } from '../enterprise/recipes/github-architecture/manifest.mjs'
import { recipeLinkSharing } from '../web/app/server/methods/general-slate-link.mjs'
import { PUBLIC_ROLES } from '../web/app/imports/api/common/architecture-public.mjs'
import { loadMasterKey } from '../web/app/server/metering/vault.mjs'
import { fakeCollection } from './project-test-stores.mjs'
import { createFakeGithub } from './fakes/github-api.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

async function setup({ isPrivate = false } = {}) {
  const at = Date.UTC(2026, 11, 6, 12)
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const github = createFakeGithub({ now: () => at })
  github.addRepo(REPO, { files: FILES, isPrivate })
  const collections = { installations: memoryCollection(), deliveries: memoryCollection(), appSettings: memoryCollection(), flows: memoryCollection() }
  const settings = { appId: '123', slug: 'slatebox', clientId: 'Iv1.abc', clientSecret: 'cs_test', privateKey: privateKey.export({ type: 'pkcs1', format: 'pem' }), webhookSecret: 'whsec_github_app_test' }
  const vendor = createVendor({
    collections, master: loadMasterKey({ SLATEBOX_KEY_ENCRYPTION_KEY: randomBytes(32).toString('base64') }), settings: () => settings,
    fetch: github.fetch, now: () => at, origin: () => 'https://app.test', later: () => {},
  })
  const w = createRecipeWorld({ recipes: [G1], realVendors: { github: vendor }, now: at })
  const drive = w.projects.addDrive({ ownerId: 'ana', name: 'Architecture' })
  await vendor.stores.installations.upsert('42', { account: 'acme', repos: [REPO], allRepos: false, suspended: false })
  await vendor.stores.installations.linkUser('42', 'ana')
  return { w, drive, ana: w.person('ana') }
}

const why = (x) => JSON.stringify({ state: x?.state, error: x?.run?.error || x?.error || null, log: (x?.run?.log || x?.log || []).map((l) => `${l.code}: ${l.msg}`) })
const sharingOf = (w, instance) => Object.fromEntries(Object.entries(instance.slateMap).map(([k, id]) => [k, w.projects.slates.get(id)?.sharing || 'private']))
const isPublicRole = (roleKey) => PUBLIC_ROLES.includes(roleKey.split('/')[0])

test('1a. the link select shows its default while nothing is set, never a blank box under its label', () => {
  const field = configFields(manifest.configSchema).find((f) => f.key === 'publicView')
  assert.equal(field.kind, 'select')
  assert.equal(selectValue(field, undefined), 'public-repos')
  assert.equal(selectValue(field, ''), 'public-repos')
  assert.equal(selectValue(field, null), 'public-repos')
  assert.equal(selectValue(field, 'none'), 'none')
  assert.equal(selectValue(field, 'all'), 'all')
  assert.equal(selectValue(field, 'nonsense'), 'public-repos')
  assert.deepEqual(selectValue({ ...field, multiple: true }, undefined), [])
  assert.equal(selectValue({ kind: 'select', options: ['a', 'b'] }, undefined), '', 'no default: empty')
  assert.match(read('enterprise/client/recipes/ConfigForm.jsx'), /value=\{selectValue\(f, v\)\}/)
})

test('1b. recipeLinkSharing: open makes a Private slate Unlisted can-view; a person\'s own choice wins', async () => {
  const boards = fakeCollection([
    { _id: 's1', userId: 'ana', options: { isPrivate: true } },
    { _id: 's2', userId: 'ana', options: { isPublic: true } },
    { _id: 's3', userId: 'ana', options: {} },
  ])
  const grants = fakeCollection([])
  const key = () => 'k1234567'
  const board = async (id) => boards.findOne({ _id: id })
  assert.equal(await recipeLinkSharing({ board: await board('s1'), boards, grants }, { open: true, generateKey: key }), true)
  assert.deepEqual((await board('s1')).options, { isPrivate: false, isUnlisted: true, isPublic: false })
  const link = await grants.findOne({ _id: 's1' })
  assert.equal(link.type, 'unlisted')
  assert.equal(link.slateAccessPermissionId, 'READ')
  assert.equal(await recipeLinkSharing({ board: await board('s1'), boards, grants }, { open: true, generateKey: key }), false, 'already open: nothing to do')
  assert.equal(await recipeLinkSharing({ board: await board('s2'), boards, grants }, { open: true, generateKey: key }), false, 'Public stays Public')
  assert.equal(await recipeLinkSharing({ board: await board('s3'), boards, grants }, { open: true, generateKey: key }), true, 'no flags at all reads as Private')
  // close: back to Private while the link is still what open made
  assert.equal(await recipeLinkSharing({ board: await board('s1'), boards, grants }, { open: false, generateKey: key }), true)
  assert.equal((await board('s1')).options.isPrivate, true)
  assert.equal(await grants.findOne({ _id: 's1' }), null)
  // a person made the link can-edit: closing leaves it
  await recipeLinkSharing({ board: await board('s3'), boards, grants }, { open: true, generateKey: key })
  await grants.updateOne({ _id: 's3' }, { $set: { slateAccessPermissionId: 'EDIT' } })
  assert.equal(await recipeLinkSharing({ board: await board('s3'), boards, grants }, { open: false, generateKey: key }), false)
  assert.equal(await recipeLinkSharing({ board: await board('s2'), boards, grants }, { open: false, generateKey: key }), false, 'Public is never closed by a recipe')
})

test('1c. a run sets each architecture slate\'s link from the setting; the status slate stays with the team', async () => {
  const { w, drive, ana } = await setup({ isPrivate: false })
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'github-architecture', config: { repos: [REPO], labels: false, publicView: 'public-repos' } })
  await w.service.activate(ana, recipe.instanceId)
  const [first] = await w.drain()
  assert.ok(['done', 'partial'].includes(first.state), why(first))
  const instance = await w.store.instances.findOne({ _id: recipe.instanceId })
  const sharing = sharingOf(w, instance)
  const opened = Object.entries(sharing).filter(([k]) => isPublicRole(k))
  assert.ok(opened.length >= 2, JSON.stringify(sharing))
  for (const [k, s] of opened) assert.equal(s, 'unlisted', `${k} opens to anyone with the link`)
  for (const [k, s] of Object.entries(sharing).filter(([k]) => !isPublicRole(k))) assert.equal(s, 'private', `${k} stays with the team`)
  assert.equal(Object.keys(instance.linkOpened || {}).length, opened.length)
})

test('1d. slates made before follow on the next run; turned off, the recipe\'s own links close; a person\'s choice wins', async () => {
  const { w, drive, ana } = await setup({ isPrivate: false })
  const { recipe } = await w.service.create(ana, drive, { recipeId: 'github-architecture', config: { repos: [REPO], labels: false, publicView: 'none' } })
  await w.service.activate(ana, recipe.instanceId)
  const [first] = await w.drain()
  assert.ok(['done', 'partial'].includes(first.state), why(first))
  let instance = await w.store.instances.findOne({ _id: recipe.instanceId })
  for (const [k, s] of Object.entries(sharingOf(w, instance))) assert.equal(s, 'private', `${k}: off keeps it with the team`)

  // the owner sets "On for public repositories" and runs it again: the slates made before open
  await w.service.update(ana, recipe.instanceId, { config: { ...instance.config, publicView: 'public-repos' } })
  await w.service.runNow(ana, recipe.instanceId)
  const [second] = await w.drain()
  assert.ok(['done', 'partial', 'skipped'].includes(second.state), why(second))
  instance = await w.store.instances.findOne({ _id: recipe.instanceId })
  const keys = Object.keys(instance.slateMap).filter(isPublicRole)
  for (const k of keys) assert.equal(sharingOf(w, instance)[k], 'unlisted', `${k} opened on the next run`)

  // a person makes one Public; the setting goes off: the recipe's other links close, the person's stays
  const mine = instance.slateMap[keys[0]]
  w.projects.slates.get(mine).sharing = 'public'
  await w.service.update(ana, recipe.instanceId, { config: { ...instance.config, publicView: 'none' } })
  await w.service.runNow(ana, recipe.instanceId)
  await w.drain()
  instance = await w.store.instances.findOne({ _id: recipe.instanceId })
  const after = sharingOf(w, instance)
  assert.equal(after[keys[0]], 'public', 'a person\'s Public stays')
  for (const k of keys.slice(1)) assert.equal(after[k], 'private', `${k} closed again`)
  assert.deepEqual(instance.linkOpened, {})
})

test('1e. a private repository: "On for public repositories" opens nothing', () => {
  const instance = {
    _id: 'i', recipeId: 'github-architecture', state: 'active', config: { repos: ['acme/api'], publicView: 'public-repos' },
    slateMap: { 'arch-context/acme/api': 's1', 'status': 's0' }, cursor: { repos: { 'acme/api': { private: true, visibilityAt: 1000 } } },
  }
  assert.deepEqual(linkSharingPlan(instance, 2000), [])
  assert.deepEqual(linkSharingPlan({ ...instance, config: { ...instance.config, publicView: 'all' } }, 2000), [{ slateId: 's1', open: true }])
  assert.deepEqual(linkSharingPlan({ ...instance, linkOpened: { s1: true } }, 2000), [{ slateId: 's1', open: false }])
})

// ---- 2: a library repository (the engine): parts that drill down, a landscape Containers view ----------
// A library shaped like the engine: its core and workshops are FLAT folders of many files that import
// each other (no folders under them), so splitting by folder alone never gave a part components.
const LIB = 'acme/sketchjs'
function flatLibraryFiles() {
  const files = {
    'package.json': JSON.stringify({ name: 'sketchjs', version: '4.1.0', description: 'SketchJS: the canvas engine behind Acme.', main: 'dist/sketchjs.js', module: 'dist/sketchjs.mjs', types: 'dist/index.d.ts' }),
    'src/index.ts': "import { Slate } from './core/Slate'\nimport { board } from './workshops/board'\nexport { Slate, board }\n",
  }
  const core = ['Slate', 'SlateDelta', 'SlateOperations', 'SlatePackage', 'Node', 'NodesManager', 'NoteDefaults', 'Connector', 'Relationship', 'Relationships', 'LineTool', 'LineEnds',
    'Camera', 'PanZoom', 'ZoomSlider', 'BirdsEye', 'Export', 'exportFonts', 'exportModes', 'Paint', 'paintLazy', 'Images', 'MediaNote', 'MediaInput', 'Keyboard', 'Menu', 'ContextMenu', 'Editor']
  // imports inside families (Slate*, Node*, line*, camera, export, paint, media, input), a few across
  const family = (f) => (/^Slate/.test(f) ? 'Slate' : /^Node|^Note/.test(f) ? 'Node' : /Line|Connector|Relation/.test(f) ? 'Connector' : /Camera|Pan|Zoom|Birds/.test(f) ? 'Camera' : /xport/.test(f) ? 'Export' : /aint|Images/.test(f) ? 'Paint' : /Media/.test(f) ? 'MediaNote' : 'Keyboard')
  for (const f of core) {
    const hub = family(f)
    const imports = [hub !== f ? `import { x as a } from './${hub}'` : '', f === 'Slate' ? "import { y } from './Node'\nimport { z } from './Camera'" : ''].filter(Boolean).join('\n')
    files[`src/core/${f}.ts`] = `${imports}\nexport const x = 1\n`
  }
  for (const f of ['board', 'learnBoards', 'learnHooks', 'learnKinds', 'learnModel', 'learnRules', 'quiz', 'quizResponse', 'grid', 'gridGeometry', 'gridQr', 'nest', 'nestPlus', 'rules', 'ruleControls', 'timeRules', 'model', 'kinds', 'samples', 'schedule', 'calendar', 'tally']) {
    const hub = /^learn/.test(f) && f !== 'learnModel' ? "import { x } from './learnModel'\n" : /^quiz/.test(f) && f !== 'quiz' ? "import { x } from './quiz'\n" : /^grid/.test(f) && f !== 'grid' ? "import { x } from './grid'\n" : /^nest/.test(f) && f !== 'nest' ? "import { x } from './nest'\n" : /ules/.test(f) && f !== 'rules' ? "import { x } from './rules'\n" : f !== 'model' ? "import { x } from './model'\n" : "import { Slate } from '../core/Slate'\n"
    files[`src/workshops/${f}.ts`] = `${hub}export const x = 1\n`
  }
  for (const f of ['apply', 'plan', 'values', 'keys', 'undo']) files[`src/operations/${f}.ts`] = "import { Slate } from '../core/Slate'\nexport const x = 1\n"
  return files
}

async function libraryRun() {
  const { createTestContext, memoryLedger } = await import('./fakes/github-recipe-context.mjs')
  const github = createFakeGithub()
  github.addRepo(LIB, { files: flatLibraryFiles() })
  const { ctx } = createTestContext({ github, config: { repos: [LIB], labels: false }, ledger: memoryLedger(), now: () => Date.parse('2026-12-06T12:00:00Z') })
  return G1.run(ctx)
}

test('2a. fileClusters: a flat folder splits into 5 to 12 named groups by its imports, every file once, the same each time', async () => {
  const { fileClusters, FLAT_SPLIT_MAX_FILES } = await import('../web/app/imports/api/common/architecture/rules.mjs')
  const files = Object.keys(flatLibraryFiles()).filter((f) => f.startsWith('src/core/'))
  const edges = new Map()
  for (const f of files) {
    const text = flatLibraryFiles()[f]
    for (const m of text.matchAll(/from '\.\/(\w+)'/g)) (edges.get(f) || edges.set(f, new Set()).get(f)).add(`src/core/${m[1]}.ts`)
  }
  const weightOf = (a, b) => {
    const bs = new Set(b)
    let w = 0
    for (const f of a) for (const t of edges.get(f) || []) if (bs.has(t)) w += 1
    for (const f of b) for (const t of edges.get(f) || []) if (a.includes(t)) w += 1
    return w
  }
  const groups = fileClusters(files, weightOf)
  assert.ok(groups.length >= 5 && groups.length <= 12, `${groups.length} groups`)
  assert.deepEqual(groups.flatMap((g) => g.files).sort(), [...files].sort(), 'every file in exactly one group')
  assert.equal(new Set(groups.map((g) => g.name.toLowerCase())).size, groups.length, `names apart: ${groups.map((g) => g.name).join(', ')}`)
  assert.ok(groups.every((g) => g.name && !/^index$/i.test(g.name)), groups.map((g) => g.name).join(', '))
  // a family joined by its imports stays together
  const slate = groups.find((g) => g.files.includes('src/core/SlateDelta.ts'))
  assert.ok(slate.files.includes('src/core/Slate.ts') && slate.files.includes('src/core/SlatePackage.ts'), slate.files.join(', '))
  assert.deepEqual(fileClusters(files, weightOf), groups, 'deterministic')
  assert.deepEqual(fileClusters(files.slice(0, 6), weightOf), [], 'too few files: not split')
  assert.ok(FLAT_SPLIT_MAX_FILES >= 200)
})

test('2b. a library\'s flat parts drill down: Containers boxes link to their Components slates, and those are drawn', async () => {
  const out = await libraryRun()
  const l2 = out.desired.slates.find((s) => s.role === 'arch-containers' && s.key === LIB)
  const parts = l2.graph.nodes.filter((n) => n.key.startsWith('ctr:'))
  const drilling = parts.filter((n) => n.link?.slate?.role === 'arch-components')
  assert.ok(drilling.length >= 2, `parts that drill: ${parts.map((n) => `${n.text.split('\n')[0]}${n.link?.slate ? ' ›' : ''}`).join(', ')}`)
  for (const n of drilling) {
    assert.match(n.text, /\d+ components ›/)
    const view = out.desired.slates.find((s) => s.role === 'arch-components' && s.key === n.link.slate.key)
    assert.ok(view && view.graph.nodes.filter((x) => x.key.startsWith('cmp:')).length >= 5, `${n.key} has its Components slate`)
  }
})

test('2c. a library\'s Containers view is one band of parts (at most two staggered rows), never a row per role', async () => {
  const { c4Layout } = await import('../web/app/imports/api/common/architecture/layout-c4.mjs')
  const out = await libraryRun()
  const l2 = out.desired.slates.find((s) => s.role === 'arch-containers' && s.key === LIB)
  const parts = l2.graph.nodes.filter((n) => n.key.startsWith('ctr:'))
  assert.ok(parts.length >= 4, parts.map((n) => n.key).join(', '))
  assert.equal(new Set(parts.map((n) => Math.floor(n.tier))).size, 1, `one band: ${parts.map((n) => `${n.text.split('\n')[0]}@${n.tier}`).join(', ')}`)
  const size = new Map(l2.graph.nodes.map((n) => [n.key, { width: 200, height: 160 }]))
  const places = c4Layout(l2.graph, size)
  const rows = new Set(parts.map((n) => places.get(n.key).y))
  assert.ok(rows.size <= 2, `${rows.size} rows of parts`)
  // six parts (the engine's): two rows of three, wider than tall
  const six = { ...l2.graph, nodes: [...l2.graph.nodes, ...[1, 2].map((i) => ({ ...parts[0], key: `ctr:acme/sketchjs:extra-${i}` }))], frames: l2.graph.frames.map((f) => ({ ...f, members: [...f.members, 'ctr:acme/sketchjs:extra-1', 'ctr:acme/sketchjs:extra-2'] })) }
  six.nodes = six.nodes.map((n) => ({ ...n, tier: n.key.startsWith('ctr:') ? Math.floor(n.tier) : n.tier }))
  const sixSize = new Map(six.nodes.map((n) => [n.key, { width: 200, height: 160 }]))
  const at = c4Layout(six, sixSize)
  const xs = [...at.values()]
  const width = Math.max(...xs.map((p) => p.x + p.width)) - Math.min(...xs.map((p) => p.x))
  const height = Math.max(...xs.map((p) => p.y + p.height)) - Math.min(...xs.map((p) => p.y))
  assert.ok(width >= height, `${width} x ${height}`)
})

// ---- 4: the recipe card follows its run to the end, without a refresh ----------------------------
test('4. a card saying "Its first run is under way…" moves on when the run ends, from the run itself', async () => {
  const { runStatusLine, waitsOnRun, withLatestRun } = await import('../enterprise/client/recipes/recipesModel.mjs')
  const NOW = Date.parse('2026-12-06T13:30:00Z')
  const card = { _id: 'i1', state: 'active', running: true, lastRun: null }
  assert.equal(runStatusLine(card, NOW), 'Its first run is under way…')
  assert.equal(waitsOnRun(card), true)
  assert.equal(waitsOnRun({ state: 'active', lastRun: null }), true, 'turned on, first run not started yet')
  assert.equal(waitsOnRun({ state: 'active', lastRun: { at: NOW } }), false, 'nothing to watch')
  // the run is still going: nothing changes
  assert.equal(withLatestRun(card, { _id: 'r1', state: 'running', finishedAt: null }), card)
  // the run ended (the instance list has not said so yet): the card says how it went
  const done = withLatestRun(card, { _id: 'r1', state: 'done', finishedAt: new Date(NOW - 60000), stats: { added: 324, updated: 0, removed: 0 } })
  assert.equal(done.running, false)
  assert.equal(runStatusLine(done, NOW), '1 min ago · 324 notes changed')
  // an older run the instance already counts says nothing about a run under way now
  const second = { ...card, lastRun: { at: new Date(NOW - 60000), outcome: 'done', changed: 3 } }
  assert.equal(withLatestRun(second, { _id: 'r1', state: 'done', finishedAt: new Date(NOW - 60000) }), second)
  const src = read('enterprise/client/recipes/ProjectRecipes.jsx')
  assert.match(src, /Meteor\.subscribe\('recipes\.runsFor', listed\._id, 1\)/)
  assert.match(src, /const instance = withLatestRun\(listed, latest\)/)
})

// ---- 7: the guest's "Welcome to Slatebox!" title reads in dark mode -------------------------------
// (TEST 2026-12-06, a signed-out visitor on an unlisted slate, dark scheme: title rgb(57, 96, 76) on paper rgb(35, 54, 45))
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05) }

test('7. the confirm dialog\'s title takes the scheme\'s own secondary, which reads on that scheme\'s paper', () => {
  const src = read('web/app/imports/ui/common/confirm/Confirm.jsx')
  assert.doesNotMatch(src, /DialogTitle style=\{\{ color: theme\?\.palette\?\.secondary\?\.main \}\}/, 'never the light value read off the theme object')
  assert.match(src, /<DialogTitle data-confirm-title="" sx=\{\{ color: 'secondary\.main' \}\}>/)
  const themes = read('web/app/imports/ui/common/muiThemes.js')
  const scheme = (name) => themes.slice(themes.indexOf(`${name}: {`), themes.indexOf('},\n    },', themes.indexOf(`${name}: {`)))
  for (const name of ['light', 'dark']) {
    const block = scheme(name)
    const secondary = block.match(/secondary: \{ main: '(#[0-9a-f]{6})'/)[1]
    const paper = block.match(/paper: '(#[0-9a-f]{6})'/)[1]
    assert.ok(contrast(secondary, paper) >= 4.5, `${name}: ${secondary} on ${paper} is ${contrast(secondary, paper).toFixed(2)}:1`)
  }
  // what the guest saw: the light secondary on the dark paper
  assert.ok(contrast('#39604c', '#23362d') < 3, 'the old pairing was unreadable')
})

// ---- 8: the presence chip never covers the "Made with Slatebox" mark ------------------------------
// (TEST 2026-12-06, visitor on an unlisted slate at 1280: mark x 12..295, y 725..752; chip x 21..79, y 709..739)
test('8. the presence pill starts right of the Made with Slatebox mark, which says where it ends', async () => {
  const { cornerPlace, CORNER_MARK_VAR } = await import('../web/app/imports/api/common/corner-model.mjs')
  assert.equal(CORNER_MARK_VAR, '--sb-made-with-end')
  for (const narrow of [true, false]) {
    const { left } = cornerPlace(narrow)
    assert.match(left, /max\(var\(--sb-undo-redo-end, \d+px\), var\(--sb-made-with-end, 0px\)\)/, left)
  }
  const mark = read('web/app/imports/ui/components/MadeWithSlatebox.jsx')
  assert.match(mark, /root\.style\.setProperty\(CORNER_MARK_VAR, `\$\{Math\.round\(box\.right\)\}px`\)/)
  assert.match(mark, /placement !== 'bottom-left'/)
  assert.match(mark, /root\.style\.removeProperty\(CORNER_MARK_VAR\)/)
  assert.match(read('web/app/imports/ui/components/presence/CornerPresence.jsx'), /--sb-made-with-end/)
})
