// Sync to GitHub on every recipe, as people see it (owner 2026-12-06: "github sync to be a standard option for
// recipes when being created - to sync as need be to a github repo"): the install wizard's Sync to GitHub step for
// a built-in, a recipe built from words and a library recipe (off by default, Continue fine as it is), the
// public-repository confirm that holds Continue, the default-branch warning and its own tick, the fix rows
// (the App cannot write; Connect when it is not installed), Settings' status (the pull request, the last sync,
// held and waiting files, the recipes it shares the pull request with), the draft card's "Syncs to" line and
// switch, the permission rows that come from the sync, and Ask Slatebox's repo-sync card. The components are
// rendered with MUI as the app does (Meteor and the app's other modules stand in) and laid out in a real browser
// at 390 and 1280: nothing passes the edge.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-repo-sync-ui.test.mjs
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import Module, { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { React, renderToStaticMarkup } from './jsx-render.mjs'
import { CATALOG, manifestFor } from '../enterprise/common/recipes/catalog.mjs'
import { installPlan } from '../enterprise/common/recipes/install-plan.mjs'
import { defaultRepoSync } from '../enterprise/common/recipes/repo-sync.mjs'
import { publicManifest } from '../enterprise/common/recipes/manifest.mjs'
import { checkOfEach, customManifestOf } from '../enterprise/client/recipes/recipesModel.mjs'
import { browserSkip } from './lib/test-skips.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const require = createRequire(import.meta.url)
let chromium = null
try { ({ chromium } = require('playwright')) } catch { chromium = null }

// What Meteor and the app hand these components for a server render: no calls answer (effects never run here).
const anything = () => new Proxy(function () { return null }, { get: (t, k) => (k === 'then' ? undefined : k === '__esModule' ? true : anything()), apply: () => null })
const STAND_INS = {
  'meteor/meteor': { Meteor: { userId: () => 'u1', subscribe: () => ({ ready: () => true }), callAsync: () => new Promise(() => {}) } },
  'meteor/react-meteor-data': { useTracker: (fn) => fn() },
  '/imports/ui/router': { Link: (p) => React.createElement('a', p), useLocation: () => ({ search: '' }), useNavigate: () => () => {} },
}
const REAL = /RepoSyncSettings|RecipePermissions|ChatRecipeCard|recipesModel|install-plan|StepActions|steps\/Sync|RepoSyncCard|\.mjs$|node_modules/
const resolve = Module._resolveFilename
Module._resolveFilename = function (request, parent, ...rest) {
  const key = Object.keys(STAND_INS).find((k) => request === k || (k.startsWith('/') && request.endsWith(k))) || request
  const fromRecipes = parent?.filename?.includes('/enterprise/client/recipes/')
  const stand = STAND_INS[key] || key.startsWith('meteor/') || (!REAL.test(key) && ((fromRecipes && /^\.\.?\//.test(key)) || key.includes('/web/app/imports/') || (fromRecipes && key.startsWith('/'))))
  if (!stand) return resolve.call(this, request, parent, ...rest)
  const id = `/repo-sync-stand-in/${key.replace(/[/.]/g, '_')}.js`
  if (!Module._cache[id]) Object.assign(Module._cache, { [id]: Object.assign(new Module(id), { filename: id, loaded: true, exports: STAND_INS[key] ? { ...STAND_INS[key] } : anything() }) })
  return id
}
const { SyncStep } = await import('../enterprise/client/recipes/install/steps/Sync.jsx')
const { RepoSyncFields, RepoSyncStatus } = await import('../enterprise/client/recipes/RepoSyncSettings.jsx')
const { default: RecipePermissions } = await import('../enterprise/client/recipes/RecipePermissions.jsx')
const { RecipeHandOff } = await import('../enterprise/client/recipes/ChatRecipeCard.jsx')
const { default: RepoSyncCard, repoSyncStatusLines } = await import('../web/app/imports/ui/components/chat-cards/RepoSyncCard.jsx')
Module._resolveFilename = resolve

const h = React.createElement
const noop = () => {}
const read = (path) => readFileSync(`${root}${path}`, 'utf8')

const LONG_REPO = 'acme-platform-engineering/slatebox-documentation-and-architecture-diagrams-monorepo'
const SPEC = { schema: 'slatebox.recipe/1', name: 'Weekly roadmap from Linear', summary: 'Keeps the roadmap up to date.', when: { kind: 'schedule' }, make: { kind: 'board' }, into: { name: 'Roadmap' } }
const RECIPES = {
  'a built-in': manifestFor('linear-roadmap') || CATALOG.find((m) => m.id !== 'github-mermaid-sync'),
  'a recipe built from words': customManifestOf({ _id: 'c1', spec: SPEC }),
  'a library recipe': { ...customManifestOf({ _id: 'c2', spec: { ...SPEC, name: 'Sprint review board' } }), libraryItemId: 'lib1' },
}
const viewFor = (recipe, extra = {}) => ({ recipe, name: recipe.label, where: { projectId: 'p1' }, connect: [{ vendor: 'github', url: 'https://github.com/apps/slatebox/installations/new?state=x' }], ...extra })
const step = (recipe, value, { check = null, confirmed = false, confirmedDefault = false } = {}) => renderToStaticMarkup(h(SyncStep, {
  view: viewFor(recipe), busy: '', value, onChange: noop, check, confirmed, onConfirm: noop, confirmedDefault, onConfirmDefault: noop, onContinue: noop, options: [{ value: 'acme/web', label: 'acme/web' }],
}))
const continueOf = (html) => html.match(/<button[^>]*data-install-sync-next=""[^>]*>/)?.[0] || ''
const disabled = (tag) => /\sdisabled=""/.test(tag)
const fine = { repo: 'acme/web', installed: true, canRead: true, canWrite: true, private: true, defaultBranch: 'main', branchExists: false, branchProtected: false, folderTaken: null, sharesWith: [], publicWarning: null, fix: null }

test('every recipe\'s plan has the Sync to GitHub step (built-in, built from words, library), but the keeper itself', () => {
  for (const [what, recipe] of Object.entries(RECIPES)) assert.ok(installPlan(recipe).some((s) => s.id === 'sync' && s.label === 'Sync to GitHub'), what)
  for (const m of CATALOG) assert.equal(installPlan(m).some((s) => s.id === 'sync'), m.id !== 'github-mermaid-sync', m.id)
})

test('the step is drawn off by default for a built-in, a recipe built from words and a library recipe; Continue as it is', () => {
  for (const [what, recipe] of Object.entries(RECIPES)) {
    const value = defaultRepoSync(recipe, { name: recipe.label })
    assert.equal(value.on, false, `${what}: off`)
    const html = step(recipe, value)
    assert.match(html, /data-install-sync="off"/, what)
    assert.match(html, /Keep these slates in a GitHub repo/, what)
    const sw = html.match(/<input[^>]*data-repo-sync-switch=""[^>]*>/)?.[0] || ''
    assert.ok(sw && !/\schecked=""/.test(sw), `${what}: the switch is off`)
    assert.doesNotMatch(html, /data-repo-sync-repo/, `${what}: no repository asked while off`)
    assert.ok(!disabled(continueOf(html)), `${what}: Continue with nothing changed`)
  }
})

test('turned on: repository, folder, how it writes, what goes there and the permission sentence', () => {
  const recipe = RECIPES['a recipe built from words']
  const value = { ...defaultRepoSync(recipe, { name: recipe.label }), on: true, repo: 'acme/web' }
  const html = step(recipe, value, { check: fine })
  assert.match(html, /data-repo-sync-repo/)
  assert.match(html, /value="docs\/weekly-roadmap-from-linear\/"/, 'the folder named after the recipe')
  for (const mode of ['pull_request', 'branch', 'default_branch']) assert.match(html, new RegExp(`data-repo-sync-mode="${mode}"`))
  assert.match(html, /Commit to main/, 'the default branch by its name')
  assert.match(html, /data-repo-sync-plan=""/)
  assert.match(html, /docs\/weekly-roadmap-from-linear\/README\.md, docs\/weekly-roadmap-from-linear\/manifest\.json/)
  assert.match(html, /Open one pull request in acme\/web from slatebox\/weekly-roadmap-from-linear, changing only docs\/weekly-roadmap-from-linear\//)
  assert.ok(!disabled(continueOf(html)))
})

test('Living architecture as a page gets it: nothing to pick, no raw words, Continue ready, and turned on again it writes where it reads', () => {
  const arch = publicManifest(manifestFor('github-architecture'))
  const value = { ...defaultRepoSync(arch, { name: arch.label }), on: true, repo: '@read' }
  const html = step(arch, value)
  assert.match(html, /Each repository it reads keeps its diagrams in docs\/architecture\/, through one pull request from slatebox\/architecture that you merge\./)
  assert.doesNotMatch(html, /@read|data-repo-sync-repo|data-repo-sync-problem|data-repo-sync-mode=|arch-overview/)
  assert.ok(!disabled(continueOf(html)))
  // the switch itself: off to on brings the repositories with it
  let changed = null
  const find = (el) => { if (!el || typeof el !== 'object') return null; if (Array.isArray(el)) return el.map(find).find(Boolean) || null; return el.props?.inputProps && 'data-repo-sync-switch' in el.props.inputProps ? el : find(el.props?.control) || find(el.props?.children) }
  let drawn = null
  renderToStaticMarkup(h(() => { drawn = RepoSyncFields({ manifest: arch, name: arch.label, value: { ...value, on: false, repo: null }, onChange: (v) => { changed = v }, options: [] }); return null }))
  find(drawn).props.onChange({ target: { checked: true } })
  assert.deepEqual([changed.on, changed.repo], [true, '@read'])
  assert.ok(!disabled(continueOf(step(arch, changed))))
  // infrastructure: a repository can be picked, each it reads first, and no list of files it does not write
  const infra = publicManifest(manifestFor('github-infrastructure'))
  const other = step(infra, { ...defaultRepoSync(infra, { name: infra.label }), on: true, repo: '@read' })
  assert.match(other, /value="Each repository it reads"/)
  assert.doesNotMatch(other, /@read|data-repo-sync-problem|infra-overview/)
  assert.ok(!disabled(continueOf(other)))
})

test('each repository it reads: the public ones are named and asked about in the step, and what to fix says where', () => {
  const arch = publicManifest(manifestFor('github-architecture'))
  const value = { ...defaultRepoSync(arch, { name: arch.label }), on: true, repo: '@read' }
  const open = (repo) => ({ ...fine, repo, private: false, publicWarning: { privateSlates: 0, fresh: true } })
  const two = checkOfEach([open('acme/site'), { ...fine, repo: 'acme/api' }, open('acme/docs')])
  const held = step(arch, value, { check: two })
  assert.match(held, /acme\/site, acme\/docs is public|acme\/site, acme\/docs are public/)
  assert.doesNotMatch(held, /acme\/api/)
  assert.ok(disabled(continueOf(held)))
  assert.ok(!disabled(continueOf(step(arch, value, { check: two, confirmed: true }))))
  const none = checkOfEach([{ ...fine, repo: 'acme/api' }])
  assert.deepEqual([none.private, none.publicWarning, none.fix], [true, null, null])
  assert.ok(!disabled(continueOf(step(arch, value, { check: none }))))
  const wrong = checkOfEach([{ ...fine, repo: 'acme/api' }, { ...fine, repo: 'acme/web', canWrite: false, fix: { code: 'app_cannot_write', words: 'The app may not write there.' } }])
  assert.match(step(arch, value, { check: wrong }), /acme\/web: The app may not write there\./)
})

test('a public repository with slates only the team sees: Continue waits for the tick', () => {
  const recipe = RECIPES['a built-in']
  const value = { ...defaultRepoSync(recipe, { name: recipe.label }), on: true, repo: 'acme/web' }
  const check = { ...fine, private: false, publicWarning: { privateSlates: 3 } }
  const held = step(recipe, value, { check })
  assert.match(held, /acme\/web is public\. Anyone on the internet will be able to read these 3 slates, including ones only your team can see now\./)
  assert.match(held, /data-repo-sync-confirm-public=""/)
  assert.ok(disabled(continueOf(held)), 'Continue waits')
  assert.ok(!disabled(continueOf(step(recipe, value, { check, confirmed: true }))), 'ticked: Continue')
})

test('Commit to the default branch: the warning, and Continue waits for its own tick', () => {
  const recipe = RECIPES['a built-in']
  const value = { ...defaultRepoSync(recipe, { name: recipe.label }), on: true, repo: 'acme/web', mode: 'default_branch' }
  const html = step(recipe, value, { check: fine })
  assert.match(html, /Changes go straight to main with no review\. Anyone watching main sees each update\./)
  assert.match(html, /data-repo-sync-confirm-default=""/)
  assert.doesNotMatch(html, /data-repo-sync-branch/, 'the default branch is the server\'s to name')
  assert.ok(disabled(continueOf(html)))
  assert.ok(!disabled(continueOf(step(recipe, value, { check: fine, confirmedDefault: true }))))
})

test('fix rows: the App cannot write (a link to accept its permissions), not installed (Connect inline), a protected branch (back to a pull request)', () => {
  const recipe = RECIPES['a built-in']
  const value = { ...defaultRepoSync(recipe, { name: recipe.label }), on: true, repo: 'acme/web' }
  const cannot = step(recipe, value, { check: { ...fine, canWrite: false, fix: { code: 'app_cannot_write', words: 'The Slatebox GitHub App cannot write here yet. Accept its updated permissions on GitHub.', url: 'https://github.com/settings/installations/42' } } })
  assert.match(cannot, /data-repo-sync-fix="app_cannot_write"/)
  assert.match(cannot, /Accept its updated permissions on GitHub\./)
  assert.match(cannot, /href="https:\/\/github\.com\/settings\/installations\/42"/)
  const again = { code: 'connect_to_write', words: 'Connect GitHub again before Slatebox writes to this repository.' }
  assert.match(step(recipe, value, { check: { ...fine, canWrite: false, fix: again } }), /data-repo-sync-connect-again/)
  const status = (projectId) => renderToStaticMarkup(h(RepoSyncStatus, { projectId, view: { on: true, repo: 'acme/web', state: 'failing', last: { at: new Date(), error: again } } }))
  assert.match(status('p1'), /data-repo-sync-connect-again="">Connect GitHub again</)
  assert.doesNotMatch(status(null), /data-repo-sync-connect-again/)
  const missing = step(recipe, value, { check: { ...fine, installed: false, canWrite: false } })
  assert.match(missing, /data-repo-sync-fix="github_not_installed"/)
  assert.match(missing, /<a[^>]*href="https:\/\/github\.com\/apps\/slatebox\/installations\/new\?state=x"[^>]*data-repo-sync-connect=""/, 'Connect is the wizard\'s own GitHub link')
  const branch = step(recipe, { ...value, mode: 'branch', branch: 'docs-site' }, { check: { ...fine, branchProtected: true } })
  assert.match(branch, /data-repo-sync-fix="protected_branch"/)
  assert.match(branch, /Use a pull request instead/)
})

test('Settings: what it syncs now, its pull request, held and waiting files, and the recipe it shares the pull request with', () => {
  const view = {
    on: true, repo: 'Slatebox/slatebox', folder: 'docs/architecture/', mode: 'pull_request', branch: 'slatebox/architecture', state: 'held',
    last: { at: new Date(Date.now() - 120000), pr: { number: 86, url: 'https://github.com/Slatebox/slatebox/pull/86', state: 'open' }, commit: null, written: 3, held: [{ path: 'docs/architecture/api.mmd', why: 'a person changed it' }], waiting: ['docs/architecture/infra/README.md'], warnings: [], error: null },
    sharesWith: [{ instanceId: 'infra', name: 'Living architecture: infrastructure' }],
  }
  const html = renderToStaticMarkup(h(RepoSyncStatus, { view }))
  assert.match(html, /Some files are held/)
  assert.match(html, /Last synced 2 min ago · pull request #86 · 3 files changed · 1 held · 1 waiting for permission/)
  assert.match(html, /href="https:\/\/github\.com\/Slatebox\/slatebox\/pull\/86"[^>]*data-repo-sync-pr="86"/)
  assert.match(html, /Open pull request #86/)
  assert.match(html, /Held: docs\/architecture\/api\.mmd \(a person changed it\)/)
  assert.match(html, /Shares pull request #86 with Living architecture: infrastructure\./)
  // straight to a branch: no pull request names the edits it went over, so the last sync does
  const straight = { ...view, mode: 'default_branch', last: { ...view.last, pr: null, commit: { sha: 'abcdef123', url: 'https://github.com/x/y/commit/abcdef123' }, replaced: ['docs/roadmap/README.md'], onto: 'main' } }
  const said = "Someone had changed docs/roadmap/README.md on main, and Slatebox's newest text took its place. Their version is in the file's history on GitHub."
  assert.ok(renderToStaticMarkup(h(RepoSyncStatus, { view: straight })).replaceAll('&#x27;', "'").includes(said))
  assert.ok(repoSyncStatusLines(straight).includes(said))
  assert.equal(renderToStaticMarkup(h(RepoSyncStatus, { view: { on: false, state: 'off' } })), '', 'off: nothing to say')
  // the section is in every recipe's Settings, its card says where it syncs, and Save to repo now follows the sync
  const tab = read('enterprise/client/recipes/ProjectRecipes.jsx')
  assert.match(tab, /<RepoSyncSettings instance=\{instance\} manifest=\{manifest\} canEdit=\{canEdit\} userId=\{Meteor\.userId\(\)\} \/>/)
  assert.match(tab, /data-recipe-syncs-to=\{instance\._id\}>\{syncsToLine\(instance\.repoSync\)\}/)
  assert.match(tab, /syncsSlates\(manifest, instance\)/)
  const settings = read('enterprise/client/recipes/RepoSyncSettings.jsx')
  for (const button of ['data-repo-sync-save-now', 'data-repo-sync-turn-off']) assert.match(settings, new RegExp(button))
  assert.match(settings, /REPO_SYNC_OFF_NOTE/)
  // the wizard draws the step, and Living architecture's old keepInRepo switch is gone from Options, Turn on and the form
  assert.match(read('enterprise/client/recipes/install/InstallWizard.jsx'), /current === 'sync' && <Sync \{\.\.\.stepProps\} \/>/)
  for (const file of ['install/steps/Options.jsx', 'install/steps/TurnOn.jsx', 'install/wizardModel.mjs']) assert.doesNotMatch(read(`enterprise/client/recipes/${file}`), /keepInRepo/, file)
  assert.match(read('enterprise/client/recipes/ConfigForm.jsx'), /RETIRED_SETTINGS = Object\.freeze\(\['keepInRepo'\]\)/)
})

test('Changes outside Slatebox lists the sync\'s permissions in their own words, with Revoke', () => {
  const grants = [{ grantId: 'g1', kind: 'github.pull_request', via: 'repoSync', describe: 'Open one pull request in acme/web from slatebox/roadmap, changing only docs/roadmap/' }]
  const html = renderToStaticMarkup(h(RecipePermissions, { instanceId: 'r1', manifest: { writes: [] }, config: {}, grants, onChanged: noop }))
  assert.match(html, /Changes outside Slatebox/)
  assert.match(html, /data-recipe-permission-via="repoSync"/)
  assert.match(html, /Open one pull request in acme\/web from slatebox\/roadmap, changing only docs\/roadmap\//)
  assert.match(html, /data-recipe-revoke-sync="g1"/)
  assert.match(html, /Revoking it turns the sync off; the files already in the repository stay\./)
})

test('a draft from words that asks for a repository: "Syncs to" on its card and the switch that goes to the wizard', () => {
  const draft = { spec: SPEC, lines: [{ key: 'when', label: 'When', text: 'Every Monday' }], repoSync: { on: true, repo: 'acme/web', folder: 'docs/roadmap/', mode: 'pull_request' } }
  const html = renderToStaticMarkup(h(RecipeHandOff, { draft, projectId: 'p1' }))
  assert.match(html, /Syncs to:<\/span> acme\/web docs\/roadmap\/, through a pull request you merge/)
  assert.match(html, /<input[^>]*checked=""[^>]*data-recipe-sync-switch=""|<input[^>]*data-recipe-sync-switch=""[^>]*checked=""/)
  const plain = renderToStaticMarkup(h(RecipeHandOff, { draft: { ...draft, repoSync: null }, projectId: 'p1' }))
  assert.doesNotMatch(plain, /Syncs to:/)
  assert.match(plain, /data-recipe-sync-switch=""/, 'every draft can turn it on')
  // Set it up carries the switch into the wizard (recipes.install.start repoSync)
  assert.match(read('enterprise/client/recipes/ChatRecipeCard.jsx'), /\.\.\.\(sync \? \{ repoSync: \{ \.\.\.\(draft\.repoSync \|\| \{\}\), on: true \} \}/)
})

test('Ask Slatebox\'s repo-sync card: the form, the confirm to stop, and what it says now', () => {
  const form = renderToStaticMarkup(h(RepoSyncCard, { card: { kind: 'repo-sync', mode: 'form', instanceId: 'r1', name: 'Roadmap', repoSync: { repo: 'acme/web', folder: 'docs/roadmap/', mode: 'pull_request' }, confirm: { kind: 'public', count: 2 }, check: null, problems: [] }, busy: false, onPress: noop }))
  assert.match(form, /Keep these slates in a GitHub repo: Roadmap/)
  assert.match(form, /value="acme\/web"/)
  assert.match(form, /data-repo-sync-confirm="public"/)
  assert.ok(disabled(form.match(/<button[^>]*data-card-press="turnOn"[^>]*>/)[0]), 'Turn on sync waits for the tick')
  const pick = renderToStaticMarkup(h(RepoSyncCard, { card: { kind: 'repo-sync', mode: 'form', instanceId: null, recipes: [{ instanceId: 'r1', name: 'Roadmap' }, { instanceId: 'r2', name: 'Standup' }], repoSync: {} }, busy: false, onPress: noop }))
  assert.equal((pick.match(/data-card-press="pick"/g) || []).length, 2)
  const off = renderToStaticMarkup(h(RepoSyncCard, { card: { kind: 'repo-sync', mode: 'off', instanceId: 'r1', name: 'Roadmap', repoSync: {}, view: { on: true } }, busy: false, onPress: noop }))
  assert.match(off, /data-card-press="turnOff"/)
  assert.match(off, /The files already in the repository stay\./)
  const status = renderToStaticMarkup(h(RepoSyncCard, { card: { kind: 'repo-sync', mode: 'status', instanceId: 'r1', name: 'Roadmap', repoSync: {}, view: { on: true, repo: 'acme/web', folder: 'docs/roadmap/', mode: 'pull_request', state: 'ok', last: { pr: { number: 12, url: 'https://github.com/acme/web/pull/12', state: 'open' } }, sharesWith: [] } }, busy: false, onPress: noop }))
  assert.match(status, /Syncs to acme\/web docs\/roadmap\/, through a pull request you merge\./)
  assert.match(status, /Open pull request #12/)
  assert.match(status, /data-card-press="saveNow"/)
  // the card is registered for the chat
  assert.match(read('web/app/imports/ui/components/chat-cards/FacilitationCards.jsx'), /'repo-sync': RepoSyncCard,/)
})

test('Ask Slatebox\'s repo-sync card for a recipe that keeps this slate in step with a file (another project): where, and Save to repo now for editors only', () => {
  const card = { kind: 'repo-sync', mode: 'status', instanceId: 'dac', name: 'Diagrams as code · Slatebox/slatebox', repoSync: {}, view: { on: false, state: 'off' },
    synced: { repo: 'Slatebox/slatebox', path: 'docs/architecture/c4/components/billing-and-team-management.mmd', commit: 'abc1234def', pending: true, canSave: true }, canSave: true }
  const editor = renderToStaticMarkup(h(RepoSyncCard, { card, busy: false, onPress: noop }))
  assert.match(editor, /Keeps this slate in step with Slatebox\/slatebox docs\/architecture\/c4\/components\/billing-and-team-management\.mmd @ abc1234, with changes waiting in its pull request\./)
  assert.doesNotMatch(editor, /Not synced to a repository/)
  assert.match(editor, /data-card-press="saveNow"/, 'an editor gets Save to repo now')
  const viewer = renderToStaticMarkup(h(RepoSyncCard, { card: { ...card, canSave: false, synced: { ...card.synced, canSave: false } }, busy: false, onPress: noop }))
  assert.doesNotMatch(viewer, /data-card-press="saveNow"/, 'a viewer does not')
  const off = renderToStaticMarkup(h(RepoSyncCard, { card: { kind: 'repo-sync', mode: 'status', instanceId: 'r1', name: 'Roadmap', repoSync: {}, view: { on: false, state: 'off' } }, busy: false, onPress: noop }))
  assert.doesNotMatch(off, /data-card-press="saveNow"/, 'nothing to save when nothing syncs')
})

function page(markup) {
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>
body{margin:0;font:400 16px Arial,sans-serif;line-height:1.5}main{box-sizing:border-box;padding:0 16px;max-width:880px}
</style></head><body><main>${markup}</main></body></html>`
}

test('nothing passes the edge at 390 and 1280: the step with a long repository, its warnings and fixes, and Settings\' status', { skip: browserSkip(!chromium && 'playwright is not installed') }, async () => {
  const recipe = { ...RECIPES['a recipe built from words'], label: 'Weekly roadmap from Linear for the platform engineering and developer experience teams' }
  const value = { ...defaultRepoSync(recipe, { name: recipe.label }), on: true, repo: LONG_REPO, mode: 'default_branch' }
  const check = { ...fine, repo: LONG_REPO, private: false, publicWarning: { privateSlates: 12 }, defaultBranch: 'main-production-release-branch-for-everything', fix: { code: 'app_cannot_write', words: 'The Slatebox GitHub App cannot write here yet. Accept its updated permissions on GitHub.', url: 'https://github.com/organizations/acme-platform-engineering/settings/installations/1234567' }, sharesWith: [{ instanceId: 'x', name: 'Living architecture: infrastructure · ' + LONG_REPO }] }
  const markup = renderToStaticMarkup(h(SyncStep, { view: viewFor(recipe), busy: '', value, onChange: noop, check, confirmed: false, onConfirm: noop, confirmedDefault: false, onConfirmDefault: noop, onContinue: noop, options: [{ value: LONG_REPO, label: LONG_REPO }] }))
    + renderToStaticMarkup(h(RepoSyncStatus, { view: { on: true, repo: LONG_REPO, folder: 'docs/weekly-roadmap-from-linear-for-the-platform/', mode: 'pull_request', state: 'held', last: { at: new Date(), pr: { number: 86, url: 'https://github.com/x/y/pull/86' }, written: 3, held: [{ path: `docs/weekly-roadmap-from-linear-for-the-platform/${'very-long-file-name-'.repeat(4)}.mmd`, why: 'looks like it contains a secret' }], waiting: [], warnings: [] }, sharesWith: check.sharesWith } }))
  const browser = await chromium.launch()
  try {
    for (const width of [390, 1280]) {
      const context = await browser.newContext({ viewport: { width, height: 900 } })
      const tab = await context.newPage()
      await tab.setContent(page(markup))
      const got = await tab.evaluate(() => {
        const main = document.querySelector('main').getBoundingClientRect()
        const out = [...document.querySelectorAll('main *')].filter((el) => !el.closest('style, .MuiSwitch-root, .MuiRadio-root, .MuiCheckbox-root')).filter((el) => {
          const r = el.getBoundingClientRect()
          return r.width > 0 && r.right > main.right - 16 + 1 && getComputedStyle(el).overflow === 'visible'
        }).map((el) => `${el.tagName.toLowerCase()} "${(el.textContent || '').slice(0, 50)}"`)
        return { pageSpills: document.scrollingElement.scrollWidth > window.innerWidth, out }
      })
      assert.equal(got.pageSpills, false, `${width}: the page does not scroll sideways`)
      assert.deepEqual(got.out, [], `${width}: nothing passes the edge`)
      await context.close()
    }
  } finally { await browser.close() }
})
