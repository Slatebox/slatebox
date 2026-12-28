// A recipe as data (web/app/imports/api/common/recipe-spec.mjs): what a spec may say, what it must
// never carry, the card's four lines, and what stays behind when a recipe travels.
// Run: node --test scripts/recipe-spec.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { BOARD_COMPONENTS, BUILTIN_RECIPE_IDS, BUILTIN_RECIPE_TRIGGERS, cronWords, recipeRepeat, scheduleRepeat, describeSpec, fillTemplate, readCron, RECIPE_SCHEMA, specBranch, specChanges, specHash, specIntegrations, stripRecipe, validateSpec } from '../web/app/imports/api/common/recipe-spec.mjs'
import { RECIPE_TEMPLATES, templateForPage } from '../web/app/imports/api/common/recipe-templates.mjs'
import { CATALOG } from '../enterprise/common/recipes/catalog.mjs'

const triage = () => structuredClone(RECIPE_TEMPLATES.find((t) => t.id === 'web-bugs-triage').spec)
const problems = (spec) => validateSpec(spec).problems.join(' | ')

test('every template the library seeds is a valid spec', () => {
  for (const t of RECIPE_TEMPLATES) assert.deepEqual(validateSpec(t.spec), { ok: true, problems: [] }, t.id)
  // (2026-12-03: the three GitHub cards are two, Living architecture: code and infrastructure)
  assert.ok(RECIPE_TEMPLATES.filter((t) => t.spec.engine !== 'custom').length >= 13)
  assert.deepEqual(RECIPE_TEMPLATES.filter((t) => t.spec.category === 'map' && t.id.startsWith('github-')).map((t) => t.spec.name), ['Living architecture: code', 'Living architecture: infrastructure'])
  assert.equal(templateForPage('mermaid-diagrams-in-your-repo').id, 'github-architecture', 'the Mermaid page opens the code recipe')
  assert.equal(templateForPage('weekly-status-update').id, 'slack-digest', 'a page opens its built-in first')
  assert.equal(templateForPage('client-call-record'), null, 'no Use button until call recipes ship')
})

test('the board list is the one webhook-render draws', async () => {
  const { RENDER_COMPONENTS } = await import('../enterprise/recipes/webhook-render/manifest.mjs')
  assert.deepEqual([...BOARD_COMPONENTS], [...RENDER_COMPONENTS])
})

test('secrets, addresses, contact details and ids are refused', () => {
  const cases = [
    ['token', (s) => { s.make = { kind: 'board', via: 'agent', component: 'triage', instruction: 'Use xoxb-1234567890-abcdefghij to read' } }, /access token/],
    ['github token', (s) => { s.summary = 'Reads with ghp_abcdefghijklmnopqrstuvwxyz0123' }, /access token/],
    ['linear key', (s) => { s.summary = 'Uses lin_api_abcdefghij0123456789' }, /access token/],
    ['openai key', (s) => { s.name = 'Bugs sk-proj0123456789abcdefgh' }, /access token/],
    ['url', (s) => { s.summary = 'Bugs from https://linear.app/acme' }, /web addresses/],
    ['userinfo', (s) => { s.into.name = 'ftp://ana:pw@host' }, /sign-in in it/],
    ['email', (s) => { s.summary = 'Bugs, then mail ana@example.com' }, /email addresses/],
    ['phone', (s) => { s.name = 'Call 415-555-0134 about bugs' }, /phone numbers/],
    ['channel id', (s) => { s.into.name = 'Bugs C0123ABCD45' }, /by its id/],
    ['uuid', (s) => { s.read[0].filter.label = '9f1c2d3e-1234-4abc-8def-0123456789ab' }, /by its id|short name/],
    ['personal field', (s) => { s.config = { team: 'x' } }, /Personal settings stay with your copy/],
    ['targetShareId', (s) => { s.into.targetShareId = 'abcd' }, /has no "targetShareId"/],
  ]
  for (const [name, change, pattern] of cases) {
    const s = triage()
    change(s)
    const out = validateSpec(s)
    assert.equal(out.ok, false, name)
    assert.match(out.problems.join(' '), pattern, name)
  }
})

test('loops and floods are refused', () => {
  let s = triage()
  s.when = { kind: 'recipe_event', event: 'x.y' }
  assert.match(problems(s), /never runs after another recipe/)
  s = triage()
  s.when = { kind: 'schedule', cron: '*/5 * * * *' }
  assert.match(problems(s), /at most every 15 minutes/)
  s.when = { kind: 'schedule', cron: '0,10 9 * * *' }
  assert.match(problems(s), /at most every 15 minutes/)
  s.when = { kind: 'schedule', cron: '0 * * * *' }
  assert.equal(validateSpec(s).ok, true, 'hourly is fine')
  // posting into the channel it reads
  s = structuredClone(RECIPE_TEMPLATES.find((t) => t.id === 'weekly-status-words').spec)
  s.write[0].to = '{channel}'
  assert.match(problems(s), /post into the channel it reads/)
  // a slate it watches that it also writes: a recipe only ever writes its own new slate (Restated 2026-11-29:
  // into a picked slate was never honored by the runner, so the spec no longer offers it; the loop cannot be written)
  s = triage()
  s.slots.board = { picker: 'slatemaps', label: 'Board' }
  s.when = { kind: 'slate_saved', slot: 'board' }
  s.into = { slate: 'slot', slot: 'board', name: 'Bugs', per: 'run', merge: 'replace' }
  assert.match(problems(s), /keeps its own new slate/)
  // too big
  s = triage()
  s.summary = 'x'.repeat(17000)
  assert.match(problems(s), /at most 16 KB/)
  s = triage()
  s.read = Array.from({ length: 5 }, (_, i) => ({ op: 'linear.projects', slot: 'team', as: `p${i}` }))
  assert.match(problems(s), /at most 4 things/)
  s = triage()
  s.write.push({ kind: 'slack.post', to: '{channel}', text: 'link', mode: 'approve' }, { kind: 'slack.post', to: '{channel}', text: 'link', mode: 'approve' })
  assert.match(problems(s), /at most 2 things/)
})

test('only the writes a spec may make, and they ask first', () => {
  let s = triage()
  s.write[0].mode = 'auto'
  assert.match(problems(s), /asks you first/)
  s = triage()
  s.write = [{ kind: 'linear.update_item', to: '{team}', text: 'summary', mode: 'approve' }]
  assert.match(problems(s), /may only post a link or summary to Slack/)
  s = triage()
  s.write = [{ kind: 'email.send', to: '{channel}', text: 'link', mode: 'approve' }]
  assert.match(problems(s), /may only post/)
  s = triage()
  s.read.push({ op: 'linear.delete_issues', slot: 'team', as: 'gone' })
  assert.match(problems(s), /reads one of/)
  s = triage()
  s.make = { kind: 'board', via: 'agent', component: 'triage', instruction: 'Run ${process.exit()} please' }
  assert.match(problems(s), /plain words, without code/)
})

test('templates fill only what a recipe reads', () => {
  const s = triage()
  s.make.cards = { from: 'bugs', label: '{bugs.label|lower}', lane: '{bugs.status}' }
  assert.equal(validateSpec(s).ok, true)
  s.make.cards.label = '{constructor.prototype}'
  assert.match(problems(s), /not something Slatebox can fill in/)
  s.make.cards.label = '{bugs.label|eval}'
  assert.match(problems(s), /filter Slatebox does not have/)
  s.make.cards.label = '{other.label}'
  assert.match(problems(s), /names nothing the recipe reads/)
  const t = triage()
  t.into.name = 'Bugs {bugs.label}'
  assert.match(problems(t), /fills in only \{date\} and \{title\}/)
  assert.equal(fillTemplate('{title} for {date}', { title: 'Web bugs', date: '2026-11-30' }), 'Web bugs for 2026-11-30')
  assert.equal(fillTemplate('{item.label|lower}', { item: { label: 'Crash ON Save' } }), 'crash on save')
  assert.equal(fillTemplate('{bugs|count} open', { bugs: [1, 2, 3] }), '3 open')
})

test('schedules in words', () => {
  assert.equal(cronWords('0 9 * * 1'), 'Mondays 9:00')
  assert.equal(cronWords('30 7 * * 1-5'), 'Weekdays 7:30')
  assert.equal(cronWords('0 18 * * *'), 'Every day 18:00')
  assert.equal(cronWords('0 * * * *'), 'Every hour')
  assert.equal(readCron('nonsense').ok, false)
  assert.equal(readCron('0 9 * * 1').gap, 60)
})

test('the card is the spec, line by line', () => {
  const lines = describeSpec(triage())
  assert.deepEqual(lines.map((l) => l.key), ['when', 'reads', 'keeps', 'posts'])
  assert.equal(lines[0].text, 'Mondays 9:00 (your time zone)')
  assert.match(lines[1].text, /^Open issues in Linear labeled Bug in a Linear team you pick$/)
  assert.deepEqual(lines[1].slots, ['team'])
  assert.match(lines[2].text, /^A Triage board, in lanes by status on a new slate, "Bugs"/)
  assert.match(lines[3].text, /^The link to a Slack channel you pick\. It asks you first each time/)
  const picked = describeSpec(triage(), { team: 'Web', channel: '#eng' })
  assert.match(picked[1].text, /in Web$/)
  assert.match(picked[3].text, /to #eng in Slack/)
  const builtinLines = describeSpec(RECIPE_TEMPLATES.find((t) => t.id === 'slack-digest').spec)
  assert.equal(builtinLines[0].text, 'Mondays 7:30 (your time zone)')
  // the name a built-in recipe has in the code is for nobody who reads its card
  for (const { spec } of RECIPE_TEMPLATES.filter((t) => t.spec.engine !== 'custom')) assert.ok(!describeSpec(spec).some((line) => line.text.includes(spec.engine)), spec.engine)
  const before = triage()
  const after = triage()
  after.read[0].filter.label = 'Urgent'
  assert.deepEqual(specChanges(before, after).map((c) => c.key), ['reads'])
  assert.deepEqual(specIntegrations(triage()).sort(), ['linear', 'slack'])
})

test('stripRecipe keeps the recipe and drops every personal field', () => {
  const instance = {
    _id: 'i1', ownerId: 'ana', orgId: 'org1', projectId: 'p1', config: { team: ['9f1c2d3e-1234-4abc-8def-0123456789ab'], channel: ['C0123ABCD45'] },
    match: { linear: { teams: ['x'] } }, cursor: { at: 1 }, watchSlates: ['abcd'], slateMap: { main: 's1' }, grants: [{ kind: 'slack.post' }],
    spec: { ...triage(), hookId: 'rh_1', secret: 'shh', targetShareId: 'abcd', watchSlates: ['abcd'], ledger: [1], ownerId: 'ana', orgId: 'org1', config: { x: 1 } },
  }
  const out = stripRecipe(instance)
  const text = JSON.stringify(out)
  for (const word of ['ownerId', 'orgId', 'config', 'match', 'cursor', 'watchSlates', 'slateMap', 'grants', 'hookId', 'secret', 'targetShareId', 'ledger', 'C0123ABCD45', '9f1c2d3e']) assert.ok(!text.includes(word), word)
  assert.deepEqual(out, triage())
  assert.equal(validateSpec(out).ok, true)
  assert.equal(specHash(out), specHash(triage()))
  assert.equal(specHash(instance.spec), specHash(triage()), 'the hash ignores what strip drops')
  const other = triage()
  other.name = 'Other'
  assert.notEqual(specHash(other), specHash(triage()))
  assert.equal(stripRecipe({ ...triage(), schema: 'x' }).schema, RECIPE_SCHEMA)
})

test('a built-in carries only its preset', () => {
  const digest = structuredClone(RECIPE_TEMPLATES.find((t) => t.id === 'slack-digest').spec)
  digest.read = [{ op: 'slack.channel_messages', slot: 'c', as: 'm' }]
  assert.match(problems(digest), /carries only its preset/)
  const preset = structuredClone(RECIPE_TEMPLATES.find((t) => t.id === 'slack-digest').spec)
  preset.preset.channels = ['C0123ABCD45']
  assert.match(problems(preset), /A preset has no "channels"/)
  const unknown = structuredClone(preset)
  unknown.engine = 'delete-everything'
  assert.match(problems(unknown), /no built-in recipe/)
})

test('a pull request with its diagram: one repository, one .mmd or .md file inside it, its own slatebox/ branch, asking first', () => {
  const pr = () => ({
    schema: 'slatebox.recipe/1', engine: 'custom', name: 'Platform overview', summary: 'A diagram of the platform, kept in the repository.', agentName: 'Overview keeper',
    when: { kind: 'schedule', cron: '0 6 * * 1' },
    read: [{ op: 'github.contents', slot: 'repo', path: 'README.md', as: 'readme' }],
    make: { kind: 'mermaid', via: 'agent', instruction: 'Draw the services the README names.' },
    into: { slate: 'new', name: 'Platform overview', per: 'run', merge: 'replace' },
    write: [{ kind: 'github.pull_request', to: '{repo}', path: 'docs/architecture/overview.md', mode: 'approve' }],
    slots: { repo: { picker: 'repos', label: 'Repository', max: 1 } },
  })
  assert.equal(problems(pr()), '')
  // its own branch, from the recipe's id (never its name: two recipes never share one, a rename keeps it)
  assert.equal(specBranch(pr(), 'uc7Kq2'), 'slatebox/recipe-uc7Kq2')
  assert.equal(specBranch({ ...pr(), name: 'Architecture' }, 'uc7Kq2'), 'slatebox/recipe-uc7Kq2', 'never slatebox/architecture')
  assert.equal(specBranch(pr()), 'slatebox/recipe-…', 'a draft not added yet: the shape it will have')
  // never a file people keep, nor one in a hidden folder
  for (const path of ['README.md', 'docs/README.md', 'AGENTS.md', 'CLAUDE.md', 'CHANGELOG.md', 'SECURITY.md', '.github/copilot-instructions.md', 'docs/.hidden/x.mmd']) {
    const r = pr()
    r.write[0].path = path
    assert.match(problems(r), /keeps its own file, never/, path)
  }
  assert.deepEqual(stripRecipe(pr()).write, pr().write, 'its path travels with it')
  let s = pr()
  s.write[0].path = 'docs/../.github/workflows/x.mmd'
  assert.match(problems(s), /inside the repository/)
  s = pr()
  s.write[0].path = '/etc/x.mmd'
  assert.match(problems(s), /inside the repository/)
  s = pr()
  delete s.write[0].path
  assert.match(problems(s), /names the one file it keeps/)
  s = pr()
  s.slots.repo.max = 2
  assert.match(problems(s), /one repository/)
  s = pr()
  s.slots.channel = { picker: 'slack-channels', max: 1 }
  s.write[0].to = '{channel}'
  assert.match(problems(s), /needs a repository slot/)
  s = pr()
  s.make = { kind: 'text', via: 'agent', instruction: 'Summarize it.' }
  assert.match(problems(s), /only a diagram/)
  s = pr()
  s.write[0].mode = 'auto'
  assert.match(problems(s), /asks you first/)
  assert.match(describeSpec(pr(), { repo: ['acme/api'] }).find((l) => l.key === 'posts').text, /^Its diagram as docs\/architecture\/overview\.md in acme\/api, in a pull request from its own slatebox\/ branch that a person merges/)
})

test('the built-ins\' default triggers here are their manifests\' (the library card says when each repeats)', () => {
  assert.deepEqual(Object.keys(BUILTIN_RECIPE_TRIGGERS).sort(), [...BUILTIN_RECIPE_IDS].sort())
  for (const manifest of CATALOG) {
    const defaults = manifest.triggers.filter((t) => t.default).map(({ kind, event, cron, when }) => ({ kind, ...(event && { event }), ...(when && { when }), ...(cron && { cron }) }))
    assert.deepEqual(BUILTIN_RECIPE_TRIGGERS[manifest.id], defaults, manifest.id)
  }
})

test('when a recipe repeats, in words from its spec: every built-in, a preset schedule, a recipe from words', () => {
  const said = Object.fromEntries(RECIPE_TEMPLATES.map((t) => [t.id, recipeRepeat(t.spec)]))
  assert.deepEqual(said, {
    'github-architecture': 'On every push and each pull request',
    'github-infrastructure': 'On every push',
    'linear-roadmap': 'When Linear projects change',
    'linear-release-map': 'On each release',
    'linear-cycle-board': 'When Linear changes',
    'slack-decision-log': 'As messages arrive',
    'slack-timeline': 'As messages arrive',
    'slack-digest': 'Every Monday at 7:30',
    'webhook-render': 'When its webhook is called',
    'slack-concepts': 'Every Monday at 8:00',
    'google-sheet-board': 'When the Google file changes',
    'google-design-doc': 'When the Google file changes',
    'project-index': 'Every hour',
    'weekly-status-words': 'Every Monday at 9:00',
    'web-bugs-triage': 'Every Monday at 9:00',
  })
  // a preset's own schedule wins over the manifest's
  assert.equal(recipeRepeat({ engine: 'project-index', preset: { cron: '30 7 * * 1-5' } }), 'Weekdays at 7:30')
  assert.equal(scheduleRepeat('0 18 * * *'), 'Every day at 18:00')
  assert.equal(scheduleRepeat('0 9 * * 1,4'), 'Mondays, Thursdays at 9:00')
  assert.equal(scheduleRepeat('nonsense'), 'On a schedule')
  // never more than the schedule says: a monthly run is not "Every day", a weekday run is not every day
  assert.equal(scheduleRepeat('0 9 1 * *'), 'On a schedule')
  assert.equal(scheduleRepeat('0 9 * 6 *'), 'On a schedule')
  assert.equal(scheduleRepeat('0 * * * 1-5'), 'Every hour on weekdays')
  assert.equal(scheduleRepeat('0,30 7-19 * * 1-5'), '26 times a day on weekdays')
  assert.equal(scheduleRepeat('*/15 * * * *'), '96 times a day')
  // a built-in shared from an install carries its schedule as preset.cron (presetOf), yet installing it keeps its
  // events (presetCreate): the card still says the push, and a preset schedule a built-in never runs on is ignored
  assert.equal(recipeRepeat({ engine: 'github-architecture', preset: { cron: '0 3 * * *' } }), 'On every push and each pull request')
  assert.equal(recipeRepeat({ engine: 'github-infrastructure', preset: { cron: '0 3 * * *' } }), 'On every push')
  assert.equal(recipeRepeat({ engine: 'slack-concepts', preset: { cron: '0 9 * * 5' } }), 'Every Friday at 9:00')
  assert.equal(recipeRepeat({ engine: 'google-sheet-board', preset: { cron: '0 9 * * 1' } }), 'When the Google file changes')
  assert.equal(describeSpec({ engine: 'google-sheet-board', preset: { cron: '0 9 * * 1' } })[0].text, 'When the Google file changes', 'its When line never shows a schedule it does not run on')
  assert.equal(recipeRepeat({ engine: 'custom', when: { kind: 'vendor', event: 'linear.issue', slot: 'team' } }), 'When Linear issues change')
  assert.equal(recipeRepeat({ engine: 'custom', when: { kind: 'slate_saved', slot: 'slate' } }), 'When its slate is saved')
  assert.equal(recipeRepeat({ engine: 'custom', when: { kind: 'call_ended' } }), 'After each call')
  assert.equal(recipeRepeat({ engine: 'custom', when: { kind: 'manual' } }), 'When you run it', 'a recipe run by hand never claims to repeat')
  assert.equal(recipeRepeat({ engine: 'custom' }), null, 'nothing says when: the card falls back')
  assert.equal(recipeRepeat({ engine: 'no-such-recipe' }), null)
  // the card's "When" line of a built-in says the same, never "As its built-in recipe runs"
  for (const t of RECIPE_TEMPLATES.filter((t) => t.spec.engine !== 'custom' && !t.spec.preset?.cron)) assert.equal(describeSpec(t.spec)[0].text, said[t.id], t.id)
})
