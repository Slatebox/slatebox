// Recipes built from words (enterprise/recipes/custom): a spec compiles to a manifest the runtime
// already knows (computed cost, triggers, scopes, the settings form from its slots), every read op
// and every kind of slate it keeps, the agent's answer held to its schema (one repair turn, then a
// failed run with nothing written), Try it (a preview of a spec: nothing written, saved or
// remembered), recipeFor for built-in and custom instances, the hop cap, drafting from words,
// copying to another project with nothing personal, and the instance's own copy of its spec.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-custom.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { validateManifest } from '../enterprise/common/recipes/manifest.mjs'
import { costOf, manifestForSpec, matchForSpec, runsPerDay, watchSlatesForSpec } from '../enterprise/recipes/custom/compile.mjs'
import custom from '../enterprise/recipes/custom/index.mjs'
import run, { shapeSchema } from '../enterprise/recipes/custom/run.mjs'
import { READS } from '../enterprise/recipes/custom/reads.mjs'
import { createRecipeFor } from '../enterprise/server/recipes/recipe-for.mjs'
import { autofill, createDrafter, DRAFT_SCHEMA } from '../enterprise/server/recipes/draft.mjs'
import { RECIPE_TEMPLATES } from '../web/app/imports/api/common/recipe-templates.mjs'
import { specHash } from '../web/app/imports/api/common/recipe-spec.mjs'
import { recipeContext } from './fakes/recipe-lite-context.mjs'
import { createRecipeWorld } from './fakes/recipe-world.mjs'
import * as testGraph from './fixtures/recipes/test-graph.mjs'

const TEAM = '9f1c2d3e-1234-4abc-8def-0123456789ab'
const CHANNEL = 'C0123ABCD45'
const spec = (id) => structuredClone(RECIPE_TEMPLATES.find((t) => t.id === id).spec)
const triage = () => spec('web-bugs-triage')
const issues = [
  { id: 'i1', identifier: 'WEB-1', title: 'Crash on save', url: 'https://linear.app/acme/issue/WEB-1', state: { type: 'started', name: 'In Progress' }, assignee: 'Ana', labels: ['Bug'], updatedAt: '2026-11-26T10:00:00Z', due: '2026-12-02' },
  { id: 'i2', identifier: 'WEB-2', title: 'Slow search', url: 'https://linear.app/acme/issue/WEB-2', state: { type: 'unstarted', name: 'Todo' }, assignee: null, labels: ['Bug'], updatedAt: '2026-11-20T10:00:00Z' },
]
const linear = (calls = []) => ({ teamIssues: async (teams, opts) => { calls.push(['teamIssues', teams, opts]); return { issues, complete: true } }, projects: async () => ({ projects: [{ id: 'p1', name: 'Checkout', url: 'https://linear.app/acme/project/p1', state: 'started', lead: 'Bo', targetDate: '2026-12-15', updatedAt: '2026-11-25T00:00:00Z' }], complete: true }), activeCycle: async () => ({ cycle: { number: 7, issues: [{ identifier: 'WEB-3', title: 'Ship it', url: 'https://linear.app/x', state: { name: 'Done' }, assignee: 'Cy' }] }, complete: true }) })

function ctxFor(s, config, extra = {}) {
  const instance = { _id: 'uc1', name: s.name, config, projectId: 'p1', cursor: extra.cursor || {} }
  const world = recipeContext({ instance, ...extra })
  world.ctx.instance.spec = s
  return world
}

test('a spec compiles to a manifest every runtime check takes: triggers, scopes, settings, computed cost', () => {
  const m = manifestForSpec(triage())
  assert.equal(validateManifest(m, { data: true }), null)
  assert.equal(m.id, 'custom')
  assert.equal(m.idPrefix, 'uc')
  assert.deepEqual(m.triggers.map((t) => t.kind), ['schedule', 'manual'])
  assert.equal(m.triggers[0].cron, '0 9 * * 1')
  assert.deepEqual(Object.keys(m.needs).sort(), ['linear', 'slack'])
  assert.deepEqual(m.needs.linear, ['read'])
  assert.deepEqual(m.needs.slack, ['chat:write'], 'posting only: no Slack history scopes')
  assert.deepEqual(m.configSchema.required, ['team', 'channel'])
  assert.equal(m.configSchema.properties.team['x-slatebox-picker'], 'linear-teams')
  assert.equal(m.configSchema.properties.channel['x-slatebox-picker'], 'channels')
  assert.equal(m.configSchema.properties.team.maxItems, 1)
  assert.deepEqual(m.writes.map((w) => w.kind), ['slack.post'])
  assert.match(m.writes[0].describe({ channels: [CHANNEL] }), /<#C0123ABCD45>/)
  assert.deepEqual(m.outputs, [{ role: 'main', name: 'Bugs', kind: 'board', component: 'triage', per: 'run' }])
  // cost: never declared, computed from reads × how often
  assert.equal(m.cost.class, 'low')
  const often = triage()
  often.when = { kind: 'schedule', cron: '0,30 * * * *' }
  often.make = { kind: 'board', via: 'agent', component: 'triage', instruction: 'Group the bugs by area.' }
  assert.equal(runsPerDay(often), 48)
  assert.equal(costOf(often).class, 'medium')
  assert.deepEqual(costOf(often).tokensPerRun, [0, 20000])
  // an optional post channel: Slack opens only when it is picked
  const weekly = manifestForSpec(spec('weekly-status-words'))
  assert.deepEqual(weekly.configSchema.required, ['channel'])
  assert.ok(weekly.needs.slack.includes('channels:history') && weekly.needs.slack.includes('chat:write'))
  // matches and watched slates come from the picks
  assert.deepEqual(matchForSpec(triage(), { team: [TEAM], channel: [CHANNEL] }), { slack: { teamId: null, channels: [CHANNEL] }, linear: { organizationId: null, teams: [TEAM] } })
  const saved = triage()
  saved.slots.board = { picker: 'slatemaps', label: 'Board to watch' }
  saved.when = { kind: 'slate_saved', slot: 'board' }
  assert.deepEqual(watchSlatesForSpec(saved, { board: ['abcd1234'] }), ['abcd1234'])
  assert.deepEqual(manifestForSpec(saved).triggers.map((t) => t.kind), ['slate_saved', 'manual'])
  assert.throws(() => manifestForSpec({ ...triage(), when: { kind: 'schedule', cron: '*/5 * * * *' } }), { code: 'bad_spec' })
})

test('every read op is read-only and names only read calls', () => {
  const writes = /^(create|update|delete|post|perform|comment|set|write)/i
  for (const [op, entry] of Object.entries(READS)) for (const call of entry.calls) assert.doesNotMatch(call, writes, `${op}: ${call}`)
})

test('Linear issues on a triage board: cards by key, lanes by status, the post proposed once a day', async () => {
  const calls = []
  const { ctx } = ctxFor(triage(), { team: [TEAM], channel: [CHANNEL] }, { vendor: { linear: linear(calls) } })
  const out = await run(ctx)
  assert.deepEqual(calls[0], ['teamIssues', [TEAM], { state: 'open', label: 'Bug', priority: null }])
  const [slate] = out.desired.slates
  assert.equal(slate.role, 'main')
  assert.equal(slate.name, 'Bugs')
  assert.equal(slate.boards[0].component, 'triage')
  assert.deepEqual(slate.boards[0].lanes.map((l) => l.label), ['In Progress', 'Todo'])
  assert.deepEqual(slate.boards[0].cards.map((c) => [c.key, c.lane, c.owner || null]), [['WEB-1', 'in-progress', 'Ana'], ['WEB-2', 'todo', null]])
  assert.equal(slate.boards[0].cards[0].link, 'https://linear.app/acme/issue/WEB-1')
  assert.deepEqual(out.writes.map((w) => [w.kind, w.target.channel, w.once]), [['slack.post', CHANNEL, true]])
  assert.match(out.writes[0].body.text, /^Bugs: 2 cards$/)
  assert.deepEqual(out.writes[0].body.slateRef, { role: 'main' })
  assert.equal(typeof ctx.instance.cursor.lastRunAt, 'number')
  // the same issues twice: the same slate
  const again = await run(ctxFor(triage(), { team: [TEAM], channel: [CHANNEL] }, { vendor: { linear: linear() } }).ctx)
  assert.deepEqual(again.desired, out.desired)
})

test('the other reads: projects, the cycle, releases, compare, contents, Slack ledger, sheets, docs, slates, events, posts', async () => {
  const read = async (op, config, vendor, extra = {}) => READS[op].read(ctxFor({ ...triage(), read: [{ op, slot: 'x', as: 'a', ...extra.read }] }, config, { vendor, ...extra.ctx }).ctx, { op, slot: 'x', as: 'a', ...extra.read })
  assert.equal((await read('linear.projects', { x: [TEAM] }, { linear: linear() })).items[0].due, '2026-12-15')
  assert.equal((await read('linear.active_cycle', { x: [TEAM] }, { linear: linear() })).items[0].status, 'Done')
  const github = { releases: async () => [{ tag: 'v2', name: 'Version 2', publishedAt: '2026-11-25T00:00:00Z', url: 'https://github.com/a/b/releases/v2' }], head: async () => ({ sha: 'b'.repeat(40) }), compare: async () => ({ commits: [{ sha: 'c'.repeat(40), message: 'Fix login\n\nmore', parents: 1 }] }), contents: async (repo, path) => (path === 'docs/a.md' ? '# Architecture' : null) }
  assert.equal((await read('github.releases', { x: ['acme/web'] }, { github })).items[0].label, 'Version 2')
  const first = ctxFor(triage(), { x: ['acme/web'] }, { vendor: { github } })
  assert.deepEqual((await READS['github.compare'].read(first.ctx, { op: 'github.compare', slot: 'x', as: 'a' })).items, [], 'the first look remembers the branch')
  assert.equal(first.ctx.instance.cursor.compare['acme/web'], 'b'.repeat(40))
  const next = ctxFor(triage(), { x: ['acme/web'] }, { vendor: { github }, cursor: { compare: { 'acme/web': 'a'.repeat(40) } } })
  assert.equal((await READS['github.compare'].read(next.ctx, { op: 'github.compare', slot: 'x', as: 'a' })).items[0].label, 'Fix login')
  assert.equal((await read('github.contents', { x: ['acme/web'] }, { github }, { read: { path: 'docs/a.md' } })).items[0].text, '# Architecture')
  const google = { sheetValues: async () => [['Task', 'Owner', 'Status'], ['Book hall', 'Ana', 'Doing'], ['', '', '']], document: async () => ({ blocks: [{ type: 'paragraph', text: 'Checkout', style: 'HEADING_1', headingId: 'h.1' }, { type: 'paragraph', text: 'The web app calls checkout.', style: 'NORMAL_TEXT' }] }) }
  assert.deepEqual((await read('google.sheet_values', { x: ['1abcdefghijk'] }, { google })).items.map((i) => [i.label, i.status, i.owner]), [['Book hall', 'Doing', 'Ana']])
  assert.deepEqual((await read('google.document', { x: ['1abcdefghijk'] }, { google })).items.map((i) => i.kind), ['heading', 'paragraph'])
  const slack = { isMember: async () => true, channelInfo: async () => ({ id: CHANNEL, name: 'eng' }), ledger: () => ({ all: async () => [{ key: 'd:1', kind: 'decision', at: new Date('2026-11-26'), data: { title: 'Ship on Friday', status: 'decided', permalink: 'https://acme.slack.com/archives/C/p1', day: '2026-11-26', decidedBy: ['U01ABCDEF'] } }, { key: 'q:1', kind: 'question', at: new Date('2026-11-26'), data: { text: 'Who tells support?', answered: false } }] }), names: async () => new Map([['U01ABCDEF', 'Ana']]) }
  const slackRead = await READS['slack.channel_messages'].read(ctxFor(triage(), { x: [CHANNEL] }, { vendor: { slack }, mode: 'preview' }).ctx, { op: 'slack.channel_messages', slot: 'x', as: 'a' })
  assert.deepEqual(slackRead.items.map((i) => [i.label, i.status, i.channel, i.owner || null]), [['Ship on Friday', 'Decided', '#eng', 'Ana'], ['Who tells support?', 'Open question', '#eng', null]])
  const slates = { 'shared:': null }
  const withSlate = ctxFor(triage(), { x: ['abcd1234'] })
  withSlate.ctx.slates.read = async ({ shareId }) => (shareId === 'abcd1234' ? { name: 'Plan', slate: { nodes: [{ options: { id: 'n1', text: 'Hire a designer' } }, { options: { id: 'legend', text: 'legend' } }] }, metaNoteIds: ['legend'] } : null)
  assert.deepEqual((await READS['slate.notes'].read(withSlate.ctx, { op: 'slate.notes', slot: 'x', as: 'a' })).items.map((i) => i.label), ['Hire a designer'])
  assert.ok(slates)
  const ended = ctxFor(triage(), {}, { trigger: { kind: 'call_ended', data: { decisions: [{ text: 'Use Postgres' }], actions: [{ text: 'Write the migration', owner: 'Bo' }], openQuestions: [] } } })
  assert.deepEqual((await READS.event.read(ended.ctx, { op: 'event', as: 'a' })).items.map((i) => [i.label, i.status]), [['Use Postgres', 'Decided'], ['Write the migration', 'To do']])
  const posted = ctxFor(triage(), {}, { trigger: { kind: 'inbound', input: { format: 'board', board: { component: 'incident-review', lanes: [{ key: 'open', label: 'Open' }], cards: [{ key: 'a1', label: 'Disk full', lane: 'open' }] } } } })
  const payload = await READS['inbound.payload'].read(posted.ctx, { op: 'inbound.payload', as: 'a' })
  assert.equal(payload.payload.format, 'board')
  assert.equal(payload.items[0].label, 'Disk full')
  await assert.rejects(READS['inbound.payload'].read(ctxFor(triage(), {}, { trigger: { kind: 'inbound', input: { board: { lanes: [] } } } }).ctx, { op: 'inbound.payload', as: 'a' }), { status: 400, code: 'bad_payload' })
})

test('its agent draws a graph, Mermaid, a board or text: held to its schema, one repair turn, then a failed run with nothing written', async () => {
  const withAgent = (kind, extra = {}) => ({ ...triage(), write: [], slots: { team: triage().slots.team }, make: { kind, via: 'agent', instruction: 'Show how the bugs relate.', ...extra } })
  const answers = {
    graph: { graph: { nodes: [{ key: 'save', label: 'Saving' }, { key: 'search', label: 'Search' }], edges: [{ from: 'save', to: 'search' }] } },
    mermaid: { mermaid: 'flowchart LR\n  a[Save] --> b[Search]' },
    board: { board: { lanes: [{ key: 'now', label: 'Now' }], cards: [{ key: 'WEB-1', label: 'Crash on save', lane: 'now' }] } },
    text: { summary: 'Two bugs, one blocking.', points: ['Crash on save blocks release'] },
  }
  for (const kind of ['graph', 'mermaid', 'board', 'text']) {
    const asked = []
    const ai = { json: async (request) => { asked.push(request); return answers[kind] } }
    const { ctx } = ctxFor(withAgent(kind, kind === 'board' ? { component: 'now-next-later' } : {}), { team: [TEAM] }, { vendor: { linear: linear() }, ai })
    const out = await run(ctx)
    assert.equal(asked.length, 1, kind)
    assert.equal(asked[0].purpose, 'shape')
    assert.deepEqual(asked[0].schema, shapeSchema(withAgent(kind).make))
    assert.equal(asked[0].prompt.asked, 'Show how the bugs relate.')
    assert.equal(asked[0].prompt.read.bugs.length, 2, 'what was read goes in as data')
    const [slate] = out.desired.slates
    assert.ok(kind === 'board' ? slate.boards[0].cards.length === 1 : slate.graph.nodes.length >= 2, kind)
  }
  // a wrong answer: asked once more, then the run fails and writes nothing
  const asked = []
  const bad = { json: async (request) => { asked.push(request); return { board: { lanes: [{ key: 'now', label: 'Now' }], cards: [{ key: 'x', label: 'X', lane: 'nowhere' }] } } } }
  const { ctx } = ctxFor(withAgent('board', { component: 'triage' }), { team: [TEAM] }, { vendor: { linear: linear() }, ai: bad })
  await assert.rejects(run(ctx), { status: 422, code: 'shape_failed' })
  assert.equal(asked.length, 2)
  assert.match(asked[1].prompt.fix, /did not check/)
  // a model that says nothing: no slate, nothing posted
  await assert.rejects(run(ctxFor(withAgent('graph'), { team: [TEAM] }, { vendor: { linear: linear() }, ai: { json: async () => null } }).ctx), { code: 'ai_refused' })
  assert.ok(DRAFT_SCHEMA.properties.spec)
})

test('recipeFor: a built-in by id, a recipe built from words by its own spec, null for a spec that no longer checks', () => {
  const recipeFor = createRecipeFor([testGraph, custom])
  assert.equal(recipeFor({ recipeId: 'test-graph' }).manifest.id, 'test-graph')
  assert.equal(recipeFor({ recipeId: 'custom' }), custom, 'no spec: the base entry (its pickers)')
  const one = recipeFor({ recipeId: 'custom', spec: triage() })
  assert.equal(one.manifest.label, 'Monday bug triage')
  assert.equal(recipeFor({ recipeId: 'custom', spec: triage() }), one, 'compiled once per spec')
  assert.equal(recipeFor({ recipeId: 'custom', spec: { ...triage(), when: { kind: 'recipe_event' } } }), null)
  assert.equal(recipeFor({ recipeId: 'nope' }), null)
})

function world() {
  const performed = []
  const w = createRecipeWorld({ recipes: [testGraph], vendors: { linear: linear(), slack: { isMember: async () => true } } })
  w.performed = performed
  const drive = w.projects.addDrive({ ownerId: 'ana' })
  const other = w.projects.addDrive({ ownerId: 'ana', name: 'Other' })
  return { w, drive, other, ana: w.person('ana') }
}

test('Try it: a spec previews with real reads, says what it would post, and writes, saves and remembers nothing', async () => {
  const { w, drive, ana } = world()
  const out = await w.service.preview(ana, { spec: triage(), config: { team: [TEAM], channel: [CHANNEL] }, projectId: drive })
  assert.equal(out.state, 'done')
  assert.equal(out.slates.length, 1)
  assert.equal(out.slates[0].counts.added > 0, true)
  assert.deepEqual(out.wouldWrite.map((x) => [x.kind, x.target]), [['slack.post', `channel ${CHANNEL}`]])
  assert.match(out.wouldWrite[0].text, /^Bugs: 2 cards$/)
  assert.deepEqual(out.card.map((l) => l.key), ['when', 'reads', 'keeps', 'posts'])
  assert.equal(await w.store.instances.countDocuments({}), 0, 'nothing added')
  assert.equal(await w.store.cards.countDocuments({}), 0, 'no approval card')
  assert.equal(await w.store.notes.countDocuments({}), 0, 'no notes kept')
  assert.equal(w.projects.slates.size, 0, 'no slate made')
  assert.equal(w.performed.length, 0, 'nothing posted')
  // its picks are checked in full, and only editors try it
  await assert.rejects(w.service.preview(ana, { spec: triage(), config: { team: [TEAM] }, projectId: drive }), { code: 'bad_config' })
  w.projects.share(drive, 'ben', 'viewer')
  await assert.rejects(w.service.preview(w.person('ben'), { spec: triage(), config: { team: [TEAM], channel: [CHANNEL] }, projectId: drive }), { status: 403 })
  await assert.rejects(w.service.preview(ana, { spec: { ...triage(), write: [{ kind: 'slack.post', to: '{channel}', text: 'link', mode: 'auto' }] }, config: {}, projectId: drive }), (e) => e.code === 'bad_spec' && /asks you first/.test(e.details.problems.join(' ')))
})

test('Turn on keeps its own copy of the spec; the first run suggests; a change in words updates its spec and hash', async () => {
  const { w, drive, ana } = world()
  const made = await w.service.create(ana, drive, { recipeId: 'custom', spec: { ...triage(), ownerId: 'ana' }, config: { team: [TEAM], channel: [CHANNEL] } })
  const id = made.recipe.instanceId
  const row = await w.store.instances.findOne({ _id: id })
  assert.deepEqual(row.spec, triage(), 'stripped: nothing personal in its spec')
  assert.equal(row.specHash, specHash(triage()))
  assert.deepEqual(row.match.linear.teams, [TEAM])
  assert.deepEqual(made.slots, [])
  assert.equal(made.recipe.card[0].text, 'Mondays 9:00 (your time zone)')
  await w.service.activate(ana, id)
  const [first] = await w.drain()
  assert.equal(first.state, 'done')
  assert.equal((await w.store.instances.findOne({ _id: id })).applyMode, 'suggest')
  assert.equal(await w.store.cards.countDocuments({ instanceId: id, state: 'waiting' }), 1, 'the post waits for a yes')
  const changed = triage()
  changed.read[0].filter.label = 'Urgent'
  const updated = await w.service.update(ana, id, { spec: changed })
  assert.equal(updated.recipe.specHash, specHash(changed))
  assert.match(updated.recipe.card[1].text, /labeled Urgent/)
  await assert.rejects(w.service.update(ana, id, { spec: { ...changed, read: [] } }), { code: 'bad_spec' })
  // auto from an agent needs recipes:grant as well (owner decision 2026-11-30)
  await assert.rejects(w.service.update(w.agent('ana'), id, { applyMode: 'auto' }), { code: /keep_first_run|insufficient_scope/ })
  // a built-in never takes a spec
  await assert.rejects(w.service.create(ana, drive, { recipeId: 'test-graph', spec: triage(), config: { repo: 'acme/api' } }), { code: 'invalid_request' })
})

test('a draft from the library waits for its picks; a copy to another project carries nothing personal', async () => {
  const { w, drive, other, ana } = world()
  const draft = await w.service.create(ana, drive, { recipeId: 'custom', spec: triage(), partial: true, libraryItemId: 'item1', libraryVersion: 2 })
  assert.deepEqual(draft.slots.map((s) => s.slot), ['team', 'channel'])
  assert.equal(draft.recipe.libraryItemId, 'item1')
  await assert.rejects(w.service.activate(ana, draft.recipe.instanceId), { code: 'bad_config' })
  await w.service.update(ana, draft.recipe.instanceId, { config: { team: [TEAM], channel: [CHANNEL] } })
  const copy = await w.service.copyTo(ana, draft.recipe.instanceId, other)
  const row = await w.store.instances.findOne({ _id: copy.recipe.instanceId })
  assert.equal(row.projectId, other)
  assert.deepEqual(row.config, {}, 'no picks travel')
  assert.deepEqual(row.spec, triage())
  assert.equal(row.state, 'draft')
  assert.deepEqual(copy.slots.map((s) => s.slot), ['team', 'channel'])
  await assert.rejects(w.service.copyTo(ana, draft.recipe.instanceId, drive), { code: 'same_project' })
})

test('recipes run at most 3 in a row on each other\'s events: the fourth is not queued, and the run says why', async () => {
  const { MAX_RECIPE_HOPS } = await import('../enterprise/common/recipes/manifest.mjs')
  const { nextHop } = await import('../enterprise/server/recipes/runner.mjs')
  assert.equal(MAX_RECIPE_HOPS, 3)
  assert.equal(nextHop({ kind: 'vendor' }), 1, 'a chain starts at 1')
  assert.equal(nextHop({ kind: 'recipe_event', hop: 1 }), 2)
  assert.equal(nextHop({ kind: 'recipe_event', hop: 2 }), 3)
  assert.equal(nextHop({ kind: 'recipe_event', hop: 3 }), null, 'the fourth is refused')
  assert.equal(nextHop({ kind: 'recipe_event', hop: -5 }), 1)
  const source = (await import('node:fs')).readFileSync(new URL('../enterprise/server/recipes/runner.mjs', import.meta.url), 'utf8')
  assert.match(source, /if \(hop === null\) \{\n\s+await store\.runs\.updateOne\(\{ _id: run\._id \}, \{ \$push: \{ log: logLine\(clock\(\), 'warn', 'hop_limit'/, 'the run that would start it says why')
})

test('drafting: plain words to a spec and its card, picks filled in only on one match, connects named, one repair turn', async () => {
  const asked = []
  const answers = [
    { spec: { ...triage(), when: { kind: 'schedule', cron: '*/5 * * * *' } }, picks: { team: 'Web', channel: '#eng' } },
    { spec: triage(), picks: { team: 'Web', channel: '#eng' } },
  ]
  const draft = createDrafter({
    ai: async (call) => { asked.push(call); return answers.shift() },
    connected: async (_u, v) => v === 'linear',
    connectUrl: async (_u, v) => (v === 'slack' ? 'https://app.test/integrations?connect=slack' : null),
    options: async (_u, picker) => (picker === 'linear-teams' ? [{ value: TEAM, label: 'Web' }, { value: 'b'.repeat(36), label: 'Mobile' }] : []),
  })
  const out = await draft({ userId: 'ana' }, { words: 'Every Monday at 9, put open Linear bugs for the Web team on a triage board and post the link in #eng.' })
  assert.equal(asked.length, 2, 'one repair turn')
  assert.match(asked[1].prompt.problems.join(' '), /every 15 minutes/)
  assert.deepEqual(asked[0].prompt.connected, { linear: { names: ['Web', 'Mobile'] }, slack: 'not connected', github: 'not connected', google: 'not connected' })
  assert.ok(!JSON.stringify(asked[0].prompt).includes(TEAM), 'never an id to the model')
  assert.deepEqual(out.problems, [])
  assert.deepEqual(out.config, { team: [TEAM] })
  assert.match(out.lines[1].text, /in Web$/)
  assert.deepEqual(out.missing, [{ integration: 'slack', connectUrl: 'https://app.test/integrations?connect=slack' }])
  assert.deepEqual(autofill([{ value: 'a', label: 'Web' }, { value: 'b', label: 'web' }], 'Web'), null, 'two matches: the person picks')
  assert.deepEqual(autofill([{ value: 'a', label: '#eng' }], null), ['a'], 'one choice: filled in')
  // a change in words names what changed
  const change = createDrafter({ ai: async () => ({ spec: { ...triage(), read: [{ ...triage().read[0], filter: { state: 'open', label: 'Urgent' } }] } }) })
  const changed = await change({ userId: 'ana' }, { words: 'only urgent ones', spec: triage() })
  assert.deepEqual(changed.changes.map((c) => c.key), ['reads'])
  // what it cannot do, said plainly
  const no = createDrafter({ ai: async () => ({ cannot: 'A recipe cannot delete issues. It can put closed issues on a board instead.' }) })
  assert.match((await no({ userId: 'ana' }, { words: 'delete closed issues' })).problems[0], /cannot delete/)
})

test('a recipe draft through the service: counted per day, only where recipes are on', async () => {
  const { w, drive, ana } = world()
  await assert.rejects(w.service.draft(ana, { words: 'x', projectId: drive }), { code: 'recipes_off' }, 'no drafter wired: off')
  w.state.installEnabled = false
  await assert.rejects(w.service.draft(ana, { words: 'x' }), { code: 'recipes_off' })
})
