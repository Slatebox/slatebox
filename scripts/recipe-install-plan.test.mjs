// The recipe install wizard's plan (enterprise/common/recipes/install-plan.mjs): which steps each
// built-in shows, signed in or out, connected or not; its defaults (Living architecture's above all);
// the wizard's address; every built-in's install block is valid and names the recipe by its one name;
// and the wizard's words (enterprise/client/recipes/install/wizardModel.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import { CATALOG, manifestFor } from '../enterprise/common/recipes/catalog.mjs'
import { validateManifest, publicManifest } from '../enterprise/common/recipes/manifest.mjs'
import {
  accessWords, currentStep, defaultOptions, defaultPicks, installBlock, installPlan, picksDone, triggersFor, vendorsFor, wizardPath,
} from '../enterprise/common/recipes/install-plan.mjs'
import { RESTARTED, adminSetupLink, alsoOffer, returnNote, runLine, runFinished, setupGone, stepHeading, turnOnWrites, whereLine } from '../enterprise/client/recipes/install/wizardModel.mjs'
import { RECIPE_CHIPS, RECIPE_TEMPLATES, recipeTemplate } from '../web/app/imports/api/common/recipe-templates.mjs'

const ids = (plan) => plan.map((s) => s.id)
const arch = manifestFor('github-architecture')

test('every built-in has a valid install block, named by its label (one name per recipe), and the catalog carries it', () => {
  for (const m of CATALOG) {
    assert.equal(validateManifest(m), null, m.id)
    assert.ok(m.install, m.id)
    assert.equal(m.install.projectName, m.label, m.id)
    assert.deepEqual(publicManifest(m).install, JSON.parse(JSON.stringify(m.install)), m.id)
  }
  assert.match(validateManifest({ ...arch, install: { ...arch.install, picks: ['nope'] } }), /install\.picks names nope/)
  assert.match(validateManifest({ ...arch, install: { ...arch.install, options: ['repos'] } }), /yes\/no settings/)
  assert.match(validateManifest({ ...arch, install: { ...arch.install, projectName: 'Something else' } }), /one name per recipe/)
  assert.match(validateManifest({ ...arch, install: { ...arch.install, pickDefaults: { repos: 'many' } } }), /all-if-at-most-max or only-one/)
  // the library and the describe box say Living architecture: code too (2026-12-03: code and
  // infrastructure), and the chip installs the built-in
  assert.equal(RECIPE_TEMPLATES.find((t) => t.id === 'github-architecture').spec.name, 'Living architecture: code')
  assert.equal(RECIPE_TEMPLATES.find((t) => t.id === 'github-infrastructure').spec.name, manifestFor('github-infrastructure').label)
  const chip = RECIPE_CHIPS.find((c) => c.label === 'Living architecture: code')
  assert.equal(chip.recipeId, 'github-architecture')
})

test('Living architecture: Connect, then its options (keeping the diagrams in the repo, seen before anything is made), with its repositories ticked', () => {
  const block = installBlock(arch)
  assert.deepEqual(block.picks, ['repos'])
  // (2026-12-03: pull request comments and Mermaid files in the repository are its switches, both on in the wizard)
  assert.deepEqual(block.options, ['prComments', 'keepInRepo', 'labels'])
  assert.equal(block.updates, 'Update on every push and nightly')
  // (restated 2026-12-01, redesign S10: the wizard says what it reads and that only names reach the agent)
  assert.equal(accessWords(arch, 'github'), 'Reads code structure, READMEs and pull requests; sends names, never code, to the agent. It comments on a pull request and writes Mermaid files to one branch only when you allow it.')
  // (DOGFOOD-ARCH-8, 2026-12-05: a comment on a public repository is public, so the wizard leaves comments off until asked)
  assert.deepEqual(defaultOptions(arch), { prComments: false, keepInRepo: true, labels: true }, 'keeping the diagrams in the repo: on in the wizard; pull request comments: off')
  assert.equal(arch.configSchema.properties.keepInRepo.default, false, 'the schema default stays as it is')
  const repos = Array.from({ length: 10 }, (_, k) => ({ value: `acme/r${k}` }))
  // (DOGFOOD-ARCH-3, 2026-12-05: every listed repository was ticked, one the App could not read with them)
  assert.deepEqual(defaultPicks(arch, { repos }), {}, 'ten: the person picks, nothing is ticked for them')
  assert.deepEqual(defaultPicks(arch, { repos: [repos[0]] }), { repos: ['acme/r0'] }, 'the one repository the App shows is ticked')
  assert.deepEqual(defaultPicks(arch, { repos: [{ value: 'acme/gone', unreadable: true }] }), {}, 'never one the App cannot read')
  assert.deepEqual(defaultPicks(arch, { repos }, { repos: ['acme/r1'] }), {}, 'a pick made stays')
  const signedOut = installPlan(arch, { key: 'github-architecture', signedIn: false })
  assert.deepEqual(ids(signedOut), ['account', 'where', 'connect', 'choose', 'options', 'sync', 'preview', 'turnOn'])
  assert.equal(currentStep(signedOut), 'account')
  const fresh = installPlan(arch, { key: 'github-architecture', connected: { github: false } })
  assert.deepEqual(ids(fresh), ['where', 'connect', 'choose', 'options', 'sync', 'preview', 'turnOn'])
  assert.equal(currentStep(fresh), 'connect')
  const back = installPlan(arch, { key: 'github-architecture', connected: { github: true }, connectSeen: true, config: { repos: ['acme/api'], keepInRepo: true, labels: true } })
  assert.deepEqual(ids(back), ['where', 'connect', 'choose', 'options', 'sync', 'preview', 'turnOn'], 'Connect stays, done')
  assert.equal(currentStep(back), 'options', 'Connect, then its options: the pull request it may open is seen before the preview makes anything')
  assert.equal(back.find((s) => s.id === 'options').done, false)
  const seen = installPlan(arch, { key: 'github-architecture', connected: { github: true }, connectSeen: true, optionsSeen: true, config: { repos: ['acme/api'], keepInRepo: true, labels: true } })
  assert.equal(currentStep(seen), 'sync', 'options seen once: on to Sync to GitHub (2026-12-06)')
  assert.equal(currentStep(installPlan(arch, { key: 'github-architecture', connected: { github: true }, connectSeen: true, optionsSeen: true, syncSeen: true, config: { repos: ['acme/api'] } })), 'preview', 'Sync to GitHub seen once: on to the preview')
  assert.deepEqual(back.filter((s) => s.auto).map((s) => s.id), ['where'], 'a new project named after it happens on its own: the stepper leaves it out')
  const already = installPlan(arch, { key: 'github-architecture', connected: { github: true }, config: { repos: ['acme/api'] } })
  assert.deepEqual(ids(already), ['where', 'choose', 'options', 'sync', 'preview', 'turnOn'], 'connected before: no Connect step at all')
  assert.equal(currentStep(installPlan(arch, { connected: { github: true }, config: { repos: ['a/b'] }, optionsSeen: true, syncSeen: true, previewed: true })), 'turnOn')
  assert.equal(currentStep(back, 'options'), 'options', 'a step asked for by name')
  assert.equal(currentStep(back, 'describe'), 'options', 'not one in its plan')
  // the switch maps to its triggers: on, a push, pull requests (queued only while their switch is on) and nightly (and Run now); off, Run now only
  assert.deepEqual(triggersFor(arch, true).map((t) => t.event || t.kind), ['github.push', 'github.pull_request', 'schedule', 'manual'])
  assert.deepEqual(triggersFor(arch, false), [{ kind: 'manual' }])
  assert.equal(triggersFor(arch, true, 'America/Puerto_Rico').find((t) => t.kind === 'schedule').tz, 'America/Puerto_Rico')
})

test('each built-in\'s steps, not connected', () => {
  const expect = {
    // (2026-12-06: Sync to GitHub, a step every recipe has, off by default)
    'github-pr-impact': ['where', 'connect', 'choose', 'options', 'sync', 'preview', 'turnOn'],
    'linear-roadmap': ['where', 'connect', 'choose', 'options', 'sync', 'preview', 'turnOn'],
    'slack-timeline': ['where', 'connect', 'choose', 'options', 'sync', 'preview', 'turnOn'],
    'slack-digest': ['where', 'connect', 'choose', 'options', 'sync', 'preview', 'turnOn'],
    'google-sheet-board': ['where', 'connect', 'choose', 'sync', 'preview', 'turnOn'],
    'webhook-render': ['where', 'options', 'sync', 'preview', 'turnOn'],
    'project-index': ['where', 'sync', 'preview', 'turnOn'],
  }
  for (const [id, steps] of Object.entries(expect)) assert.deepEqual(ids(installPlan(manifestFor(id), { key: id })), steps, id)
})

test('Project index asks which project first (no new, empty one to index); the rest make a new project on their own', () => {
  const index = manifestFor('project-index')
  assert.equal(installBlock(index).where, 'existing')
  const ask = installPlan(index, { key: 'project-index' })
  assert.deepEqual(ask.find((s) => s.id === 'where'), { id: 'where', label: 'Where it lives', done: false })
  assert.equal(currentStep(ask), 'where')
  assert.equal(currentStep(installPlan(index, { key: 'project-index', whereProjectId: 'p1' })), 'sync')
  assert.equal(currentStep(installPlan(index, { key: 'project-index', whereProjectId: 'p1', syncSeen: true })), 'preview')
  assert.equal(installBlock(arch).where, 'new')
  assert.match(validateManifest({ ...index, install: { ...index.install, where: 'somewhere' } }), /install\.where is new or existing/)
})

test('two vendors: the release map connects Linear and GitHub, one after the other; Connect is done only when both are', () => {
  const map = manifestFor('linear-release-map')
  assert.deepEqual(vendorsFor(map), ['linear', 'github'])
  const half = installPlan(map, { connected: { linear: true, github: false }, connectSeen: true })
  assert.equal(half.find((s) => s.id === 'connect').done, false)
  assert.equal(currentStep(half), 'connect')
  assert.equal(installPlan(map, { connected: { linear: true, github: true }, connectSeen: true }).find((s) => s.id === 'connect').done, true)
  // an optional integration the settings turn on joins Connect (the digest's Linear section)
  const digest = manifestFor('slack-digest')
  assert.deepEqual(vendorsFor(digest), ['slack'])
  assert.deepEqual(vendorsFor(digest, { linearTeams: ['T1'] }), ['slack', 'linear'])
  assert.equal(accessWords(digest, 'linear'), 'Slatebox reads your Linear teams and their issues, as you. It changes something in Linear only when you allow it for this recipe.')
})

test('Google not set up on this server: Connect stays, not done, so the wizard waits there (an admin sets it up)', () => {
  const sheet = manifestFor('google-sheet-board')
  const plan = installPlan(sheet, { connected: { google: false } })
  assert.equal(currentStep(plan), 'connect')
  assert.equal(picksDone(sheet, { fileId: 'x'.repeat(20) }), false, 'its template is a pick too')
  assert.deepEqual(installBlock(sheet).picks, ['fileId', 'template'])
})

test('a single channel or team is ticked; more are left to choose', () => {
  const log = manifestFor('slack-decision-log')
  assert.deepEqual(defaultPicks(log, { channels: [{ value: 'C1' }] }), { channels: ['C1'] })
  assert.deepEqual(defaultPicks(log, { channels: [{ value: 'C1' }, { value: 'C2' }] }), {})
  const roadmap = manifestFor('linear-roadmap')
  assert.deepEqual(defaultPicks(roadmap, { teams: [{ value: 'T1' }] }), { teams: ['T1'] })
})

test('built from words and pick: describe or pick first, then a recipe built from words derives its own block', () => {
  assert.deepEqual(ids(installPlan(null, { key: 'new' })), ['describe', 'where', 'preview', 'turnOn'])
  assert.deepEqual(ids(installPlan(null, { key: 'new', signedIn: false })), ['account', 'describe', 'where', 'preview', 'turnOn'])
  assert.deepEqual(ids(installPlan(null, { key: 'pick' })), ['pick', 'where', 'preview', 'turnOn'])
  const words = {
    id: 'custom', label: 'Custom recipe', integration: 'slack', needs: {}, triggers: [{ kind: 'schedule', cron: '0 9 * * 1', default: true }],
    configSchema: { type: 'object', required: ['channel'], properties: { channel: { type: 'array', 'x-slatebox-picker': 'channels', maxItems: 1 }, post_to: { type: 'array', 'x-slatebox-picker': 'channels' }, workspace: { type: 'string', 'x-picker': 'slack.workspace' } } },
  }
  const block = installBlock(words, { name: 'Monday bug triage' })
  assert.equal(block.projectName, 'Monday bug triage')
  assert.deepEqual(block.picks, ['channel', 'post_to'], 'its slots; what Slatebox fills in itself is not asked')
  assert.deepEqual(block.options, [])
  assert.equal(block.updates, null)
  assert.deepEqual(ids(installPlan(words, { key: 'new', connected: { slack: true } })), ['describe', 'where', 'choose', 'sync', 'preview', 'turnOn'])
})

test('the wizard\'s address: its key, and only the shapes it takes', () => {
  assert.equal(wizardPath('github-architecture'), '/recipes/install/github-architecture')
  assert.equal(wizardPath('github-architecture', { i: 'A'.repeat(22) }), `/recipes/install/github-architecture?i=${'A'.repeat(22)}`)
  assert.equal(wizardPath('pick', { project: 'abc123' }), '/recipes/install/pick?project=abc123')
  assert.equal(wizardPath('new', { words: 'keep it & up' }), '/recipes/install/new?words=keep%20it%20%26%20up')
  assert.equal(wizardPath('../evil'), '/recipes/install/new')
  assert.equal(wizardPath('x', { i: 'short', project: '../p' }), '/recipes/install/x')
})

test('the wizard\'s words: vendor returns, headings, where it goes, the run', () => {
  assert.equal(returnNote(new URLSearchParams('github=installed')).text, 'GitHub is connected.')
  assert.deepEqual(returnNote(new URLSearchParams('github=updated')), { tone: 'info', text: 'GitHub is connected.' }, 'an installation already there, with repositories changed')
  assert.equal(returnNote(new URLSearchParams('github=requested')).tone, 'waiting')
  assert.match(returnNote(new URLSearchParams('github=requested')).text, /an owner of that organization approves Slatebox first\. We sent them the request\./)
  assert.equal(returnNote(new URLSearchParams('slack=connected')).text, 'Slack is connected.')
  assert.equal(returnNote(new URLSearchParams('linear=refused')).tone, 'error')
  assert.equal(returnNote(new URLSearchParams('i=x')), null)
  assert.equal(stepHeading('turnOn', { label: 'Living architecture' }), 'Turn on Living architecture')
  assert.equal(whereLine({ projectId: null, newName: 'Living architecture' }), 'It goes in a new project, Living architecture.')
  assert.equal(whereLine({ projectId: 'p1', projectName: 'Platform' }), 'It goes in Platform.')
  assert.equal(adminSetupLink('/recipes/install/github-architecture?i=abc'), '/admin/ai?tab=integration-apps&return=%2Frecipes%2Finstall%2Fgithub-architecture%3Fi%3Dabc')
  // ready only when there is one; the plain truth when there is none, or when nobody can tell
  assert.equal(runLine({ state: 'done' }, { slates: [{}] }), 'Your slates are ready.')
  assert.equal(runLine({ state: 'partial', note: { text: 'Left out acme/web.' } }, { slates: [{}] }), 'Your slates are ready. Left out acme/web.')
  assert.equal(runLine({ state: 'done' }, { slates: [], inbound: true }), 'It\'s on. The first slate comes when something is posted to it.')
  assert.equal(runLine({ state: 'partial', note: { text: 'GitHub could not be read.' } }, { slates: [] }), 'It\'s on, but the first run made nothing: GitHub could not be read.')
  for (const slates of [undefined, null, []]) assert.doesNotMatch(runLine({ state: 'done' }, { slates }), /ready/)
  assert.equal(runFinished({ state: 'running' }), false)
  assert.equal(runFinished({ state: 'partial' }), true)
  for (const words of [returnNote(new URLSearchParams('github=requested')).text, runLine(null), runLine({ state: 'failed' })]) {
    assert.doesNotMatch(words, /\bAI\b/)
    assert.doesNotMatch(words, /colour|organis|behaviour|licence|cancelled/i)
  }
})

test('the wizard\'s rules: a gone setup starts again; Turn on says the pull request it allows; the recipe often added beside it', () => {
  assert.equal(setupGone({ error: 'not_found' }), true)
  assert.equal(setupGone({ code: 'not_found' }), true)
  assert.equal(setupGone({ error: 'forbidden' }), false)
  assert.match(RESTARTED, /new one/)
  // Sync to GitHub (it replaced keepInRepo's words): Turn on says the pull request its permission allows
  const view = (on) => ({ recipe: { install: installBlock(arch) }, options: { labels: true }, repoSync: { on, repo: '@read', folder: 'docs/architecture/', mode: 'pull_request', branch: 'slatebox/architecture' } })
  assert.match(turnOnWrites(view(true)), /open one pull request in each repository it reads from slatebox\/architecture, changing only docs\/architecture\/\. You merge it/)
  assert.equal(turnOnWrites(view(false)), null, 'switched off: nothing to say')
  assert.equal(turnOnWrites({ recipe: { install: installBlock(manifestFor('slack-digest')) }, options: {} }), null)
  assert.deepEqual(alsoOffer(recipeTemplate('github-architecture'), 'p1'), { label: 'Also map the infrastructure', to: '/recipes/install/github-infrastructure?project=p1' })
  // pull request comments: Turn on says them too
  assert.match(turnOnWrites({ recipe: { install: installBlock(arch) }, options: { prComments: true, keepInRepo: false } }), /^Turning it on lets Slatebox post one comment on each pull request in the repositories you picked, edited in place on each push\. /)
  assert.deepEqual(alsoOffer(recipeTemplate('linear-roadmap'), null), { label: 'Also map releases from GitHub', to: '/recipes/install/linear-release-map' })
  assert.equal(alsoOffer(recipeTemplate('slack-digest'), 'p1'), null)
  assert.equal(alsoOffer({ also: { id: '../evil', label: 'x' } }, 'p1'), null)
})

test('Sync to GitHub: a step for every catalog recipe but the keeper, off by default; GitHub is needed only while it is on', () => {
  for (const m of CATALOG) {
    const plan = installPlan(m, { key: m.id, connected: Object.fromEntries(vendorsFor(m).map((v) => [v, true])) })
    if (m.id === 'github-mermaid-sync') assert.ok(!plan.some((s) => s.id === 'sync'), 'the keeper has no option of its own')
    else assert.deepEqual(plan.find((s) => s.id === 'sync'), { id: 'sync', label: 'Sync to GitHub', done: false }, m.id)
  }
  const digest = manifestFor('slack-digest')
  assert.deepEqual(vendorsFor(digest, {}, null), ['slack'])
  assert.deepEqual(vendorsFor(digest, {}, { on: false, repo: 'acme/api' }), ['slack'], 'off: no GitHub')
  assert.deepEqual(vendorsFor(digest, {}, { on: true, repo: 'acme/api' }), ['slack', 'github'], 'on: Connect asks for GitHub too')
  const plan = installPlan(digest, { connected: { slack: true, github: false }, repoSync: { on: true, repo: 'acme/api' } })
  assert.equal(plan.find((s) => s.id === 'connect').done, false)
})
