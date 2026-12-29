// Private ideas (a private round): imports/api/common/private-ideas.mjs, server/ideas/core.mjs,
// server/ideas/feed.mjs and server/actions/ideas.mjs. Ideas stay with their author until the reveal,
// on the server and never in the slate or its live document, so no other screen, agent or the
// collaboration room gets them; the reveal puts them all on the slate at once (anonymous: no names,
// shuffled, and the round keeps no author); "Group ideas" is a Slatebox agent task naming the notes by
// id prefix. Every action is on every surface, bound into exec with an idempotency key.
// Run: node --test scripts/private-ideas.test.mjs
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { boundActions } from '../web/app/server/actions/exec-binding.mjs'
import { buildClientManifest, execDescription, renderExecTool } from '../web/app/server/actions/client-render.mjs'
import { buildOpenApi } from '../web/app/server/actions/openapi.mjs'
import { createIdempotencyStore } from '../web/app/server/actions/idempotency.mjs'
import { promotionalWords } from '../web/app/server/actions/agent-surface.mjs'
import { AUDIT_ACTIONS, describeEntry } from '../web/app/server/audit/events.mjs'
import { ACTION_AUDIT } from '../web/app/server/audit/action-specs.mjs'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { createIdeas } from '../web/app/server/ideas/core.mjs'
import { createIdeasFeed } from '../web/app/server/ideas/feed.mjs'
import {
  IDEA_LIMITS, clusterRequest, ideaNotePrefix, ideaRefusal, ideaTurnout, ideasView, revealPlan, withIdea,
} from '../web/app/imports/api/common/private-ideas.mjs'
import { memoryDriverCollection } from './action-test-stores.mjs'
import { makeExecWorld } from './exec-test-world.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { applyPlanToJSON } = appRequire('slateboxjs/operations')

const IDS = ['ideas.get', 'ideas.start', 'ideas.add', 'ideas.reveal', 'ideas.clear', 'ideas.cluster']
const WRITE_IDS = IDS.filter((id) => id !== 'ideas.get')
const sha = (text) => createHash('sha256').update(text).digest('hex')
const note = (id, text, x = 100) => ({ options: { id, text, xPos: x, yPos: 100, width: 180, height: 100, vectorPath: 'rectangle' }, relationships: { associations: [] } })

// ---- the rules -------------------------------------------------------------------------------

test('the rules: one person\'s ideas, taken back only by them, a cap each, words kept plain', () => {
  assert.equal(ideaRefusal(null, 'ada', { text: 'x' }).code, 'no_round')
  let round = { id: 'r1', status: 'open', anonymous: true, ideas: [] }
  assert.equal(ideaRefusal(round, 'ada', { text: '   ' }).code, 'invalid_request')
  assert.equal(ideaRefusal(round, 'ada', { text: 'Fewer meetings' }), null)
  assert.equal(ideaRefusal(round, 'ada', { text: 'x'.repeat(IDEA_LIMITS.text + 1) }).code, 'invalid_request', 'never cut short in silence')
  assert.equal(ideaRefusal(round, 'ada', { text: '<b>' + 'x'.repeat(IDEA_LIMITS.text - 3) }), null, 'every letter typed counts')
  round = withIdea(round, 'ada', { id: 'i1', text: 'Fewer <b>   meetings', at: 1 })
  assert.deepEqual(round.ideas, [{ id: 'i1', by: 'ada', text: 'Fewer <b> meetings', at: 1 }])
  assert.equal(ideaRefusal(round, 'ben', { remove: 'i1' }).code, 'not_found', 'nobody takes back someone else\'s idea')
  assert.equal(withIdea(round, 'ben', { remove: 'i1' }).ideas.length, 1)
  assert.equal(withIdea(round, 'ada', { remove: 'i1' }).ideas.length, 0)
  for (let i = 2; i <= IDEA_LIMITS.perPerson; i += 1) round = withIdea(round, 'ada', { id: 'i' + i, text: 'idea ' + i, at: i })
  assert.equal(ideaRefusal(round, 'ada', { text: 'one more' }).code, 'too_many_ideas')
  assert.equal(ideaRefusal(round, 'ben', { text: 'mine' }), null, 'the cap is per person')
  assert.equal(ideaRefusal({ ...round, status: 'revealed' }, 'ben', { text: 'late' }).code, 'round_closed')
  assert.deepEqual(ideaTurnout(withIdea(round, 'ben', { id: 'b1', text: 'b', at: 1 })), { ideas: 21, people: 2 })
})

test('a viewer sees only their own ideas and the turnout: nobody else\'s words or name', () => {
  let round = { id: 'r1', status: 'open', anonymous: true, startedBy: 'Ed', startedAt: 0, ideas: [] }
  round = withIdea(round, 'cora', { id: 'c1', text: 'Cora secret idea', at: 1 })
  round = withIdea(round, 'ben', { id: 'b1', text: 'Ben thought', at: 2 })
  const ben = ideasView({ round }, 'ben')
  assert.deepEqual(ben.round.mine, [{ id: 'b1', text: 'Ben thought' }])
  assert.deepEqual([ben.round.ideas, ben.round.people, ben.round.left], [2, 2, IDEA_LIMITS.perPerson - 1])
  assert.doesNotMatch(JSON.stringify(ben), /Cora|cora|c1/)
  const reader = ideasView({ round }, 'rita')
  assert.deepEqual(reader.round.mine, [])
  assert.doesNotMatch(JSON.stringify(reader), /secret|thought|cora|ben/)
})

test('the reveal plan: a grid of sticky notes beside the slate\'s notes; anonymous is unnamed and shuffled, named ends with the name', () => {
  const ideas = ['a', 'b', 'c', 'd', 'e'].map((k, i) => ({ id: 'id-' + k, by: i % 2 ? 'ben' : 'cora', text: 'Idea ' + k, at: i }))
  const nodes = [note('n1', 'One', 100), note('n2', 'Two', 600)]
  const anon = revealPlan({ id: 'R1', anonymous: true, ideas }, { nodes, names: () => 'Cora' })
  assert.equal(anon.operations.length, 5)
  assert.deepEqual(anon.noteIds, [1, 2, 3, 4, 5].map((n) => ideaNotePrefix('R1') + n))
  assert.ok(anon.operations.every((op) => op.kind === 'add_nodes' && op.count === 1 && op.shape === 'stickynote' && !/Cora|ben/.test(op.text)))
  assert.ok(anon.operations.every((op) => op.x >= 600 + 180 + 160), 'to the right of the slate\'s notes')
  assert.notDeepEqual(anon.operations.map((op) => op.text), ideas.map((i) => i.text), 'not in the order written')
  assert.deepEqual(revealPlan({ id: 'R1', anonymous: true, ideas: [...ideas].reverse() }, { nodes }).operations.map((op) => op.text), anon.operations.map((op) => op.text), 'the same round reveals in the same order')
  const named = revealPlan({ id: 'R2', anonymous: false, ideas }, { nodes, names: (id) => ({ cora: 'Cora', ben: 'Ben' })[id] })
  assert.deepEqual(named.operations.map((op) => op.text), ['Idea a\n— Cora', 'Idea b\n— Ben', 'Idea c\n— Cora', 'Idea d\n— Ben', 'Idea e\n— Cora'])
  assert.deepEqual([named.operations[0].x, named.operations[0].y], [600 + 180 + 160, 100])
  const empty = revealPlan({ id: 'R3', anonymous: true, ideas: [ideas[0]] }, { nodes: [] })
  assert.deepEqual([empty.operations[0].x, empty.operations[0].y], [5000, 5000])
})

test('the grouping request names the notes by id prefix and count, never anyone\'s words, at most 500 characters', () => {
  const text = clusterRequest({ id: 'R1', count: 23, noteIds: [] })
  assert.ok(text.length <= 500)
  assert.match(text, /^Group the 23 ideas revealed in this slate's private round \(the notes whose ids start with idea-R1-\)/)
  assert.match(text, /Change no other note\.$/)
})

// ---- the store ---------------------------------------------------------------------------------

test('many ideas at once never pass the cap; two reveals at once claim once', async () => {
  const collection = memoryDriverCollection()
  const findOne = collection.findOne.bind(collection)
  collection.findOne = async (q) => { const found = await findOne(q); await new Promise((resolve) => setImmediate(resolve)); return found }
  let n = 0
  const ideas = createIdeas({ collection, newId: () => 'id' + (n += 1), rate: { count: 1000, windowMs: 60_000 } })
  const slate = { _id: 's1', shareId: 'demo' }
  await ideas.start(slate, { userId: 'ed', label: 'Ed' }, {})
  for (let i = 0; i < IDEA_LIMITS.perPerson - 3; i += 1) await ideas.add(slate, { userId: 'cora' }, { text: 'early ' + i })
  const results = await Promise.allSettled(Array.from({ length: 8 }, (_, i) => ideas.add(slate, { userId: 'cora' }, { text: 'idea ' + i })))
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 3)
  assert.equal((await collection.findOne({ _id: 's1' })).round.ideas.length, IDEA_LIMITS.perPerson)
  assert.ok(results.filter((r) => r.status === 'rejected').every((r) => r.reason.code === 'too_many_ideas'))
  const claims = await Promise.allSettled([ideas.claimReveal(slate), ideas.claimReveal(slate)])
  assert.equal(claims.filter((c) => c.status === 'fulfilled' && c.value.claimed).length, 1)
  assert.ok(claims.every((c) => c.status === 'fulfilled' || c.reason.code === 'reveal_in_progress'))
  await assert.rejects(ideas.add(slate, { userId: 'ben' }, { text: 'too late' }), { code: 'round_closed' })
  await assert.rejects(ideas.clear(slate), { code: 'reveal_in_progress' })
})

test('one person adds and takes back at most 30 ideas a minute on a slate', async () => {
  let t = 0
  const ideas = createIdeas({ collection: memoryDriverCollection(), now: () => t })
  const slate = { _id: 's', shareId: 'demo' }
  await ideas.start(slate, { userId: 'ed' }, {})
  for (let i = 0; i < 15; i += 1) {
    const { ideaId } = await ideas.add(slate, { userId: 'cora' }, { text: 'x' })
    await ideas.add(slate, { userId: 'cora' }, { remove: ideaId })
  }
  await assert.rejects(ideas.add(slate, { userId: 'cora' }, { text: 'x' }), (e) => e.status === 429 && e.code === 'rate_limited' && e.details.retryAfter === 60)
  await ideas.add(slate, { userId: 'ben' }, { text: 'not slowed' })
  t += 60_000
  await ideas.add(slate, { userId: 'cora' }, { text: 'again' })
})

// ---- the actions --------------------------------------------------------------------------------

// A slate ed owns, saved through the real save core and engine: cora comments, ben edits, rita reads.
function world({ withTasks = true, withSuggestions = true } = {}) {
  const rows = memoryDriverCollection()
  rows.docs.set('slate-1', { _id: 'slate-1', shareId: 'demo', userId: 'ed', orgId: null, revision: 3, options: { name: 'Retro' }, nodes: [note('a', 'Agenda')] })
  const roles = { ed: 'EDIT', ben: 'EDIT', cora: 'COMMENT', rita: 'READ' }
  const audits = []
  const tasks = []
  const runs = []
  let t = 10_000
  let ids = 1000
  const current = () => structuredClone(rows.docs.get('slate-1'))
  const saveCore = createSlateSaveCore({ slates: rows, events: memoryDriverCollection(), now: () => t })
  const saves = []
  const deps = {
    // (ids of digits alone: the tests look for names in whole answers, and a random id can hold "ben")
    ideas: createIdeas({ collection: memoryDriverCollection(), now: () => t, newId: () => String(ids += 1) }),
    userName: async (id) => ({ ed: 'Ed', ben: 'Ben', cora: 'Cora', rita: 'Rita' })[id] || '',
    saveCore: { ...saveCore, save: (request) => { saves.push(request.actor?.userId); return saveCore.save(request) } },
    applySlateOperationPlanToJSON: applyPlanToJSON,
    operationRuns: { findOneAsync: async () => null, insertAsync: async (run) => { runs.push(run) } },
    async resolveSlateForUser(shareId, userId) {
      if (shareId !== 'demo' || !roles[userId]) return null
      return { slate: current(), canRead: true, canEdit: roles[userId] === 'EDIT' }
    },
    canComment: async (_slate, userId) => ['EDIT', 'COMMENT'].includes(roles[userId]),
    async authorizeTokenForSlate(token, shareId, write) {
      const role = roles[token.userId]
      if (shareId !== 'demo' || !role) return { authorized: false, slate: null }
      if (write && role !== 'EDIT') return { authorized: false, slate: current() }
      return { authorized: true, slate: current(), access: { role, canEdit: role === 'EDIT' } }
    },
    // The grouping is filed as suggestions (server/agents/suggestions.mjs; the draft run itself is tested
    // in scripts/agent-tasks.test.mjs): here only that the server has them.
    ...(withSuggestions && { suggestions: { list: async () => [] } }),
    ...(withTasks && {
      agentTasks: {
        store: { create: async (task) => { const doc = { _id: 'task-' + (tasks.length + 1), status: 'submitted', ...task, slateId: task.slate._id }; tasks.push(doc); return doc } },
        labelOf: async (principal) => (principal.kind === 'agent' ? 'Ed\'s agent' : 'Ed'),
        onAssigned: (doc) => { doc.started = true },
      },
    }),
  }
  const audit = { record: async (entry) => { audits.push(entry) }, flush: async () => {}, discard: () => {} }
  const idempotency = createIdempotencyStore({ collection: memoryDriverCollection(), now: () => t })
  const registry = createAppRegistry({ deps, audit, idempotency, now: () => t })
  const person = (userId) => ({ kind: 'person', userId, tokenId: null, scopes: ['slates:read', 'slates:write', 'slates:delete', 'slates:share'] })
  const agent = (userId, scopes = ['slates:read', 'slates:write']) => ({ kind: 'agent', userId, tokenId: 'tok-' + userId, tokenName: 'Agent', scopes })
  const run = (principal, id, input, options) => registry.run(principal, id, { shareId: 'demo', ...input }, options).then((r) => r.body)
  return { registry, deps, rows, current, audits, tasks, runs, saves, person, agent, run, tick: (ms) => (t += ms) }
}

test('private until the reveal: no other screen, agent, save or live-document change carries an idea; then every idea at once, without names', async () => {
  const w = world()
  const ed = w.person('ed')
  const before = JSON.stringify(w.current())
  const started = await w.run(ed, 'ideas.start', { prompt: 'What slowed us down?' })
  assert.deepEqual([started.round.status, started.round.anonymous, started.round.prompt], ['open', true, 'What slowed us down?'])

  const added = await w.run(w.person('cora'), 'ideas.add', { text: 'Cora: the deploy queue' })
  assert.ok(added.ideaId)
  assert.deepEqual(added.round.mine, [{ id: added.ideaId, text: 'Cora: the deploy queue' }])
  // Cora's agent adds as Cora: her ideas, her allowance.
  const viaAgent = await w.run(w.agent('ben'), 'ideas.add', { text: 'Ben: flaky tests' })
  await w.run(w.person('ben'), 'ideas.add', { text: 'Ben: unclear owners' })
  assert.equal(viaAgent.round.left, IDEA_LIMITS.perPerson - 1)

  // Nothing reached the slate: no save, no run (what every canvas draws), the slate as it was. The
  // collaboration room only ever relays the slate's own live document, which never held the ideas.
  assert.deepEqual(w.saves, [])
  assert.deepEqual(w.runs, [])
  assert.equal(JSON.stringify(w.current()), before)
  // Every other viewer, person or agent, sees the count only.
  for (const [principal, mineCount] of [[ed, 0], [w.agent('ed'), 0], [w.person('rita'), 0], [w.person('ben'), 2], [w.agent('ben'), 2]]) {
    const view = await w.run(principal, 'ideas.get', {})
    assert.deepEqual([view.round.ideas, view.round.people, view.round.mine.length], [3, 2, mineCount])
    assert.doesNotMatch(JSON.stringify(view), /deploy queue|cora/i, 'Cora\'s words and name stay hers')
  }
  // And Ben's own words reach Ben only.
  assert.doesNotMatch(JSON.stringify(await w.run(w.person('cora'), 'ideas.get', {})), /flaky|unclear|ben/i)

  w.tick(1000)
  const revealed = await w.run(ed, 'ideas.reveal', {})
  assert.equal(revealed.round.status, 'revealed')
  assert.deepEqual([revealed.round.ideas, revealed.round.people], [3, 2])
  assert.equal(revealed.round.noteIds.length, 3)
  // One save, one run every canvas draws, the notes on the slate with their words and no names.
  assert.deepEqual(w.saves, ['ed'])
  assert.equal(w.runs.length, 1)
  const slate = w.current()
  assert.equal(slate.revision, 4)
  const texts = revealed.round.noteIds.map((id) => slate.nodes.find((n) => n.options.id === id)?.options?.text)
  assert.deepEqual([...texts].sort(), ['Ben: flaky tests', 'Ben: unclear owners', 'Cora: the deploy queue'])
  // The round keeps no author once revealed (the words are the authors' own; the names are not kept).
  const stored = await w.deps.ideas.read('slate-1')
  assert.equal(stored.round.ideas, undefined)
  assert.doesNotMatch(JSON.stringify(stored), /"by"|cora|"ben"/)
  // Revealing again is the same reveal: no second set of notes.
  await w.run(ed, 'ideas.reveal', {})
  assert.equal(w.runs.length, 1)
  await assert.rejects(w.run(w.person('cora'), 'ideas.add', { text: 'late' }), { status: 409, code: 'round_closed' })

  // The log: started, revealed (with the count, never who or what); an idea leaves no entry.
  assert.deepEqual(w.audits.map((e) => e.action), ['ideas.started', 'ideas.revealed', 'ideas.revealed'])
  assert.equal(describeEntry({ ...w.audits[1], target: { type: 'slate', name: 'Retro' } }), 'revealed the private round on Retro (3 ideas)')

  // A new round over this one: refused unless it says replace.
  await assert.rejects(w.run(ed, 'ideas.start', {}), { status: 409, code: 'round_in_progress' })
  const cleared = await w.run(ed, 'ideas.clear', {})
  assert.equal(cleared.round, null)
  assert.equal(w.current().nodes.length, 4, 'clearing the round leaves the revealed notes')
})

test('a named reveal ends each note with its author\'s name; a failed save puts the round back, ideas and all', async () => {
  const w = world()
  await w.run(w.person('ed'), 'ideas.start', { anonymous: false })
  await w.run(w.person('cora'), 'ideas.add', { text: 'Pair more' })
  const save = w.deps.saveCore.save
  w.deps.saveCore.save = async () => { throw Object.assign(new Error('down'), { code: 'save_refused' }) }
  await assert.rejects(w.run(w.person('ed'), 'ideas.reveal', {}), { status: 409 })
  const back = await w.run(w.person('cora'), 'ideas.get', {})
  assert.deepEqual([back.round.status, back.round.mine.length], ['open', 1])
  w.deps.saveCore.save = save
  const shown = await w.run(w.person('ed'), 'ideas.reveal', {})
  assert.equal(w.current().nodes.find((n) => n.options.id === shown.round.noteIds[0]).options.text, 'Pair more\n— Cora')
})

test('each action refuses the roles that may not use it, for people and agents', async () => {
  const w = world()
  await w.run(w.person('ed'), 'ideas.start', {})
  await assert.rejects(w.run(w.person('stranger'), 'ideas.get', {}), { status: 404, code: 'not_found' })
  await assert.rejects(w.run(w.agent('stranger'), 'ideas.get', {}), { status: 404 })
  await assert.rejects(w.run(w.person('rita'), 'ideas.add', { text: 'x' }), { status: 403, code: 'idea_role_required' })
  await assert.rejects(w.run(w.agent('rita'), 'ideas.add', { text: 'x' }), { status: 403 })
  for (const id of ['ideas.start', 'ideas.reveal', 'ideas.clear', 'ideas.cluster']) {
    await assert.rejects(w.run(w.person('cora'), id, {}), { status: 403, code: 'edit_role_required' }, id)
  }
  for (const id of WRITE_IDS) {
    await assert.rejects(w.run(w.agent('ed', ['slates:read']), id, id === 'ideas.add' ? { text: 'x' } : {}), { status: 403, code: 'insufficient_scope' }, id)
  }
  await assert.rejects(w.run(w.person('cora'), 'ideas.add', {}), { status: 400, code: 'invalid_request' })
  // An agent's reveal stops while people on the slate have paused its agents.
  w.deps.suggestions = { controlsOf: async () => ({ paused: true }) }
  await assert.rejects(w.run(w.agent('ed'), 'ideas.reveal', {}), { status: 423, code: 'agents_paused' })
  delete w.deps.suggestions
  // A slate drawn some other way (not notes, not a board) has no private rounds.
  w.rows.docs.get('slate-1').creative = { model: { kind: 'mindmap' } }
  await assert.rejects(w.run(w.person('ed'), 'ideas.reveal', {}), { status: 400, code: 'not_supported' })
  delete w.rows.docs.get('slate-1').creative
  await assert.rejects(w.run(w.person('cora'), 'ideas.add', { remove: 'nope' }), { status: 404, code: 'not_found' })
  assert.deepEqual(w.registry.get('ideas.cluster').principals, ['person', 'agent'])
  assert.deepEqual(w.registry.get('ideas.add').principals, ['person', 'guest', 'agent'])
})

test('Group ideas: only after the reveal, as one Slatebox agent draft task naming the notes by id prefix', async () => {
  const w = world()
  const ed = w.person('ed')
  await assert.rejects(w.run(ed, 'ideas.cluster', {}), { status: 409, code: 'no_round' })
  await w.run(ed, 'ideas.start', {})
  await w.run(w.person('cora'), 'ideas.add', { text: 'Secret words here' })
  await assert.rejects(w.run(ed, 'ideas.cluster', {}), { status: 409, code: 'not_revealed' })
  const shown = await w.run(ed, 'ideas.reveal', {})
  const asked = await w.run(w.agent('ed'), 'ideas.cluster', {}, { idempotencyKey: 'g-1' })
  assert.deepEqual([asked.taskId, asked.asked, w.tasks.length], ['task-1', true, 1])
  const task = w.tasks[0]
  assert.equal(task.assignee, 'slatebox')
  assert.equal(task.nodeId, shown.round.noteIds[0])
  assert.equal(task.started, true)
  assert.equal(task.draft, true, 'the grouping is a draft: suggestions people keep or discard, never saved by the agent')
  assert.match(task.text, new RegExp(ideaNotePrefix(shown.round.id)))
  assert.doesNotMatch(task.text, /Secret/)
  const twice = await w.run(ed, 'ideas.cluster', {})
  assert.deepEqual([twice.taskId, twice.asked, w.tasks.length], ['task-1', false, 1])
  assert.equal((await w.run(ed, 'ideas.get', {})).round.clusterTaskId, 'task-1')
  assert.equal((await w.run(ed, 'ideas.cluster', { again: true })).taskId, 'task-2')
  // An empty round has nothing to group; a server without agent tasks says so.
  const e = world()
  await e.run(e.person('ed'), 'ideas.start', {})
  await e.run(e.person('ed'), 'ideas.reveal', {})
  assert.deepEqual(e.runs, [], 'an empty reveal saves nothing')
  await assert.rejects(e.run(e.person('ed'), 'ideas.cluster', {}), { status: 409, code: 'no_ideas' })
  const bare = world({ withTasks: false })
  await assert.rejects(bare.run(bare.person('ed'), 'ideas.cluster', {}), { status: 503, code: 'agent_tasks_unavailable' })
  // Without suggestions the grouping would save at once: refused instead, and no task is made.
  const plain = world({ withSuggestions: false })
  await plain.run(plain.person('ed'), 'ideas.start', {})
  await plain.run(plain.person('cora'), 'ideas.add', { text: 'An idea' })
  await plain.run(plain.person('ed'), 'ideas.reveal', {})
  await assert.rejects(plain.run(plain.person('ed'), 'ideas.cluster', {}), { status: 503, code: 'suggestions_unavailable' })
  assert.equal(plain.tasks.length, 0)
})

// ---- the publication: what reaches each screen -----------------------------------------------------

test('the live feed sends each screen its own view only; a burst is one read; access taken away sends nothing', async () => {
  const timers = { setTimeout: (fn) => { timers.pending.push(fn); return 1 }, clearTimeout: () => {}, setInterval: (fn) => { timers.tick = fn; return 1 }, clearInterval: () => {}, pending: [] }
  const flush = async () => { for (const fn of timers.pending.splice(0)) fn(); await new Promise((r) => setImmediate(r)); await new Promise((r) => setImmediate(r)) }
  let round = { id: 'r', status: 'open', anonymous: true, startedAt: 0, ideas: [] }
  let reads = 0
  let allowed = true
  const screens = {}
  const feeds = ['ben', 'rita'].map((userId) => {
    screens[userId] = []
    return createIdeasFeed({
      userId,
      access: async () => (allowed ? { slateId: 's', canWrite: userId !== 'rita', canRun: false } : null),
      readIdeas: async () => { reads += 1; return { round } },
      send: (row) => screens[userId].push(row),
      timers,
    })
  })
  for (const feed of feeds) assert.equal(await feed.start(), true)
  for (let i = 0; i < 50; i += 1) { round = withIdea(round, 'cora', { id: 'c' + i, text: 'Cora idea ' + i, at: i }); feeds.forEach((f) => f.changed()) }
  await flush()
  assert.equal(reads, 4, 'one read per screen for the burst')
  for (const rows of Object.values(screens)) {
    assert.equal(rows.at(-1).round.ideas, 50)
    assert.doesNotMatch(JSON.stringify(rows), /Cora idea|cora/)
  }
  allowed = false
  await feeds[0].recheck()
  assert.equal(screens.ben.at(-1), null)
  feeds.forEach((f) => f.stop())
})

// ---- every surface, one contract ------------------------------------------------------------------

test('every ideas action is on every surface: a route, a Meteor method, a typed MCP tool and an exec client method, with an idempotency key', () => {
  const registry = createAppRegistry()
  const manifest = buildClientManifest(registry)
  const bound = new Set(boundActions(registry).map((action) => action.id))
  const openapi = buildOpenApi(registry)
  const tools = renderExecTool(manifest)
  const names = { 'ideas.get': 'get_private_round', 'ideas.start': 'start_private_round', 'ideas.add': 'add_private_idea', 'ideas.reveal': 'reveal_private_round', 'ideas.clear': 'clear_private_round', 'ideas.cluster': 'cluster_ideas' }
  for (const id of IDS) {
    const action = registry.get(id)
    assert.ok(bound.has(id), `${id} is an exec client method`)
    assert.equal(action.mounts.ddp, true, `${id} is a Meteor method (the ideas bar)`)
    assert.equal(action.toolset, 'facilitation')
    if (action.kind === 'write') assert.equal(action.idempotency, 'optional', `${id} takes an idempotency key`)
    const op = Object.values(openapi.paths).flatMap((path) => Object.values(path)).find((o) => o.operationId === action.mounts.http.operationId)
    assert.ok(op, `${id} is in OpenAPI`)
    const tool = tools.typed.find((typed) => typed.method === id)
    assert.equal(tool?.name, names[id], `${id} is the MCP tool ${names[id]}`)
    assert.deepEqual(promotionalWords(tool.description + JSON.stringify(tool.inputSchema)), [])
    assert.ok(manifest.methods.some((m) => m.name === id), `${id} is in describe`)
    assert.ok(!tools.exec.description.includes(id + '('), `${id} is tool-only`)
  }
  assert.equal(execDescription(manifest), tools.exec.description)
  assert.equal(registry.get('ideas.clear').destructive, true)
  assert.deepEqual([registry.get('ideas.start').removes({ shareId: 'demo' }), registry.get('ideas.start').removes({ shareId: 'demo', replace: true })], [false, true])
  for (const id of WRITE_IDS) assert.ok(registry.get(id).audit || ACTION_AUDIT[id], id)
  for (const action of ['ideas.started', 'ideas.revealed', 'ideas.cleared']) assert.equal(AUDIT_ACTIONS[action].group, 'voting')
  const client = JSON.parse(readFileSync(new URL('../packages/slatebox-mcp/generated/client.json', import.meta.url), 'utf8'))
  for (const id of IDS) assert.ok(JSON.stringify(client).includes(`"${id}"`), `${id} in the shipped client`)
})

test('an agent\'s script: an idea and a reveal are not held; clearing the round waits for the person', async (t) => {
  const w = makeExecWorld()
  t.after(() => w.close())
  w.deps.ideas = createIdeas({ collection: memoryDriverCollection() })
  const principal = await w.principalFor(['slates:read', 'slates:write'])
  const gate = w.exec.gate
  const ctx = gate.newContext({ execId: '00000000-0000-4000-8000-000000000011', principal, surface: 'api', codeSha256: sha('ideas'), intent: 'ideas', execKey: 'run-i1' })
  const started = await gate.call(ctx, { seq: 1, method: 'ideas.start', input: { shareId: 'demo' } })
  assert.equal(started.ok, true, JSON.stringify(started.error))
  const added = await gate.call(ctx, { seq: 2, method: 'ideas.add', input: { shareId: 'demo', text: 'Ship smaller' } })
  assert.equal(added.ok, true, JSON.stringify(added.error))
  const ctx2 = gate.newContext({ execId: '00000000-0000-4000-8000-000000000012', principal, surface: 'api', codeSha256: sha('clear'), intent: 'clear', execKey: 'run-i2' })
  const held = await gate.call(ctx2, { seq: 1, method: 'ideas.clear', input: { shareId: 'demo' } })
  assert.equal(held.error.code, 'confirmation_required')
  assert.equal((await w.deps.ideas.read('slate-1')).round.ideas.length, 1, 'nothing cleared before the person agrees')
  const ctx3 = gate.newContext({ execId: '00000000-0000-4000-8000-000000000013', principal, surface: 'api', codeSha256: sha('reveal'), intent: 'reveal', execKey: 'run-i3' })
  const shown = await gate.call(ctx3, { seq: 1, method: 'ideas.reveal', input: { shareId: 'demo' } })
  assert.equal(shown.ok, true, JSON.stringify(shown.error))
  const noteId = shown.value.round.noteIds[0]
  assert.equal(w.slate('demo').nodes.find((n) => n.options.id === noteId)?.options?.text, 'Ship smaller')
})
