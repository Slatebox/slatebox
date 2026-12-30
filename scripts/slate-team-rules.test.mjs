// Whose agent settings hold on a team's slate: that team's, for everybody who asks there, and those of the team the
// person's page shows. The real methods, registry, model requests and settings service, on an in-memory database; every
// outside request is answered here.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/slate-team-rules.test.mjs
import './enterprise-resolve.mjs'
import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { after, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
const { Meteor, db } = meteor
process.env.SLATEBOX_KEY_ENCRYPTION_KEY = randomBytes(32).toString('base64')
Meteor.settings.public.baseUrl = 'https://slatebox.example'
Meteor.settings.teams = { multi: true }
let hits = []
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const outside = async (url, options) => {
  hits.push(String(url?.url ?? url))
  return json({ data: [{ id: 'desk', b64_json: '' }], choices: [{ message: { role: 'assistant', content: 'Which week does it start?' }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1 } })
}
const realFetch = globalThis.fetch
globalThis.fetch = outside
after(() => { globalThis.fetch = realFetch })
meteor.mock('node-fetch', { default: outside })
meteor.mock('server/methods/ai/connection-check', { ...await import('../web/app/server/methods/ai/connection-check.mjs'), checkConnection: async () => ({ ok: true, message: 'Works.' }) })
const { buildClientManifest } = await import('../web/app/server/actions/client-render.mjs')
meteor.mock('server/exec/meteor', { createMeteorExec: ({ registry }) => ({ manifest: buildClientManifest(registry) }), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
meteor.mock('server/common/rawMongoSearch', { default: async (collection, query) => collection.rawCollection().find(query).toArray() })
await import('../web/app/server/methods/users.js')
const { deps, registry } = await import('../web/app/server/actions/mount.js')
await import('../web/app/server/methods/canvas-conversation.js')
await import('../web/app/server/voice/meteor.js')
const { generateImagesFor } = await import('../web/app/server/methods/stabilityai.js')
const { createPresentationFor } = await import('../web/app/server/methods/presentations.js')
const { default: req } = await import('../web/app/server/methods/ai/req.js')
const { surfaceOffFor } = await import('../web/app/server/methods/ai/ai-settings.js')
const { agentPolicyRefusal } = await import('../web/app/server/agent-policy/hooks.mjs')
const { createAgentPolicyService } = await import('../enterprise/server/agent-policy/service.mjs')
const { teamPerson } = await import('../web/app/server/common/team-person.js')
const { setAgentPolicy } = await import('../web/app/server/agent-policy/hooks.mjs')
let blocked = []
// as enterprise/server/agent-policy/meteor.js startAgentPolicy, which plain node cannot load (the last test holds the two together)
const { rulingTeams } = await import('../web/app/server/teams/working-on-meteor.js')
const startAgentPolicy = () => {
  const service = createAgentPolicyService({
    store: { policyOf: async (orgId) => (await db.organizations.findOne({ _id: orgId }))?.agentPolicy ?? null, save: async () => {} },
    teamPerson,
    orgOf: async (userId) => (await Meteor.users.findOneAsync(userId, { fields: { orgId: 1 } }))?.orgId || null,
    teamsFor: rulingTeams, gateOn: async () => true, cloud: false,
    audit: async (entry, { userId }) => { blocked.push(`${entry.orgId ?? '-'}/${entry.details.reason}`) },
  })
  setAgentPolicy({ refusal: (userId, ask) => service.refusal(userId, ask) })
}
const { createConnectorService } = await import('../enterprise/server/service.mjs')
const { principalFromToken } = await import('../web/app/server/actions/principal.mjs')
const { API_TOKEN_SCOPES } = await import('../web/app/server/api-token-core.mjs')
const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')

const RULES = {
  off: { agent: false, presentations: false, voice: false, outsideAgents: false, outsideClients: 'read' },
  provider: { providers: ['anthropic'] },
  phrase: { phrases: ['payroll'] },
}
// who asks, and the team that is current for them. The slate is always team A's, open to anyone with the link for editing.
const WHO = {
  'member, A current': ['bo', 'A'], 'member, B current': ['bo', 'B'], 'member, none current': ['bo', null],
  'other team (C)': ['cy', 'C'], 'no team': ['di', null], guest: ['gu', null],
}
async function world(rule, on = 'A') {
  meteor.resetDb(); hits = []; blocked = []
  await db.claims.insertMany(Object.values(CONSTANTS.claims).map((c) => ({ ...c })))
  await db.organizations.insertMany(['A', 'B', 'C'].map((_id) => ({ _id, name: `Team ${_id}`, ...(_id === on && { agentPolicy: RULES[rule] }) })))
  const person = (_id, orgId, teams, more = {}) => ({ _id, orgId, teams: teams.map((t) => ({ orgId: t, via: 'invite' })), isAnonymous: false, emails: [{ address: `${_id}@x.example`, verified: true }], profile: { firstName: _id }, services: {}, ...more })
  await db.users.insertMany([person('ana', 'A', ['A']), person('bo', 'A', ['A', 'B']), person('cy', 'C', ['C']), person('di', null, []), person('gu', null, [], { isAnonymous: true, emails: [] })])
  await db.projects.insertOne({ _id: 'pA', orgId: 'A', name: 'Plan', ownerId: 'ana', members: [{ userId: 'bo', role: 'editor' }] })
  await db.slates.insertOne({ _id: 'sheet', shareId: 'sharesheet', userId: 'ana', orgId: 'A', projectId: 'pA', revision: 1, options: { name: 'Plan' }, nodes: ['Intake', 'Review', 'Approve', 'Pay', 'File', 'Report'].map((text, i) => ({ options: { id: `n${i + 1}`, text, xPos: 5000 + (i % 3) * 300, yPos: 5000 + Math.floor(i / 3) * 220, width: 160, height: 60, vectorPath: 'rectangle', backgroundColor: '#fff', foregroundColor: '#000', fontSize: 14 }, relationships: { associations: i < 5 ? [{ id: `a${i}`, childId: `n${i + 2}`, isDirected: true }] : [] } })) })
  await db.slateAccess.insertMany([{ _id: 'pub', slateId: 'sheet', type: 'public', userId: null, owningUserId: 'ana', slateAccessPermissionId: 'EDIT', accessKey: 'k' },
    ...['bo', 'cy', 'di'].map((userId) => ({ _id: `n-${userId}`, slateId: 'sheet', type: 'private', userId, owningUserId: 'ana', slateAccessPermissionId: 'EDIT', accessKey: `k-${userId}` }))])
  await db.slates.updateOne({ _id: 'sheet' }, { $set: { 'options.isPublic': true } })
  startAgentPolicy() // new caches each time
}
const NAME = 'desk'
const own = new Map() // a person's own connection, made once through ai.update, then put back into each new world
async function become([who, orgId]) {
  if (!own.has(who) && who !== 'gu') {
    await registry.run({ kind: 'person', userId: who, scopes: [...API_TOKEN_SCOPES] }, 'ai.update', { level: 'me', connections: [{ name: NAME, type: 'openai-compatible', baseUrl: 'https://93.184.216.34/v1', model: 'desk-model', apiKey: 'team-key-team-key-team-key-team-1' }], use: { default: 'me:desk' } }, { confirm: true })
    own.set(who, structuredClone({ keys: await db.providerKeys.find({}).toArray(), choices: await db.aiChoices.find({}).toArray() }))
  } else if (own.has(who)) {
    const { keys, choices } = structuredClone(own.get(who))
    await db.providerKeys.insertMany(keys); await db.aiChoices.insertMany(choices)
  }
  await db.users.updateOne({ _id: who }, { $set: { orgId } })
  hits = []
  return who
}
const at = (userId) => ({ userId, connection: { id: `c-${userId}-${Math.random()}`, clientAddress: '127.0.0.1', httpHeaders: {} } })
const { createHash } = await import('node:crypto')
const { default: tokens } = await import('../web/app/server/api-token-auth.mjs')
const token = async (userId, orgId) => {
  const raw = `sbx_${randomBytes(24).toString('hex')}`
  await db.slateApiTokens.deleteMany({ userId })
  await db.slateApiTokens.insertOne({ _id: `t-${userId}`, tokenHash: createHash('sha256').update(raw).digest('hex'), userId, name: 'Outside', scopes: [...API_TOKEN_SCOPES], orgId, revokedAt: null, createdAt: new Date() })
  const found = await tokens.authenticateApiRequest({ headers: { authorization: `Bearer ${raw}` } }, {})
  if (!found) throw Object.assign(new Error('not signed in (authenticateApiRequest)'), { code: 401 })
  return principalFromToken({ token: found.token })
}
const PLAN = { message: 'Removed.', operations: [{ kind: 'delete_nodes', target: { ids: ['n1'] } }] }
const TYPED = 'write a short plan for the payroll week and lay it out'
const { workOn } = await import('../web/app/server/teams/working-on.mjs')
const onSheet = (fn) => (u) => workOn({ shareId: 'sharesheet' }, () => fn(u))
const DOORS = {
  'chat (canvasConversation.preview)': (u) => meteor.call('canvasConversation.preview', at(u), 'sharesheet', TYPED, [], null, null, undefined),
  'chat shape (surfaceOffFor shape)': onSheet((u) => surfaceOffFor({ feature: 'shape', userId: u }).then((r) => { if (r) throw Object.assign(new Error(r.message), { code: 'off' }); return 'on' })),
  'presentation (createPresentationFor)': (u) => createPresentationFor({ userId: u, shareId: 'sharesheet', brief: TYPED, inApp: true }),
  'voice (voice.open voice.chat)': (u) => meteor.call('voice.open', at(u), { surface: 'voice.chat', shareId: 'sharesheet' }),
  'picture (generateImagesFor)': async (u) => { const r = await generateImagesFor(await Meteor.users.findOneAsync(u), { prompts: ['payroll barn'], slateShareId: 'sharesheet' }); if (r?.[0]?.code) throw Object.assign(new Error(r[0].message), { code: r[0].code }); return r },
  'a recipe\'s model call (req recipes)': ((ask) => (u) => workOn({ projectId: 'pA' }, () => ask(u)))(async (u) => { const r = await req({ feature: 'recipes', prompts: [{ role: 'user', content: TYPED }], userId: u, allowPlainText: true }); if (r?.abort) throw Object.assign(new Error(r.abortMessage), { code: r.code ?? r.failure }); return r }),
  'any model call (req canvas)': onSheet(async (u) => { const r = await req({ feature: 'canvas', prompts: [{ role: 'user', content: TYPED }], userId: u, allowPlainText: true }); if (r?.abort) throw Object.assign(new Error(r.abortMessage), { code: r.code ?? r.failure }); return r }),
  'outside agent (connector discover)': onSheet((u) => createConnectorService({ connections: { insert: async () => {}, findOne: async () => null, find: async () => [], update: async () => {}, remove: async () => {} }, suggestions: {}, fetch: outside, session: { discover: async () => { hits.push('mcp'); return { tools: [] } }, callTool: async () => {} }, access: { forUser: async () => null }, policy: (id, ask) => agentPolicyRefusal(id, ask) }).discover({ kind: 'person', userId: u }, { address: 'https://mcp.example.com/mcp' })),
}
const code = (e) => String(e.code ?? e.error ?? e.name)
async function press(door, rule, whoName, on = 'A') {
  await world(rule, on)
  const u = await become(WHO[whoName])
  if (door.startsWith('picture')) await db.aiChoices.deleteMany({}) // no model of one's own that cannot draw: the built-in picture service is asked
  let refused = null
  try { await DOORS[door](u) } catch (e) { refused = { code: code(e), words: String(e.reason ?? e.message) } }
  return { refused, asked: hits.length, log: blocked }
}
const GUESTS_STOP_BEFORE = /^(chat \(|voice|picture|any model|a recipe)/ // a guest is asked to sign up, or has no model here, before anybody's settings are read
for (const door of Object.keys(DOORS)) test(`${door}: the slate's team's settings hold, whoever asks and whichever team is open`, async () => {
  // recipes have a switch of their own; the other parts here know no model or words
  const rules = door.startsWith('a recipe') ? ['provider', 'phrase'] : /^(chat shape|voice|outside agent)/.test(door) ? ['off'] : ['off', 'provider', 'phrase']
  for (const rule of rules) for (const who of Object.keys(WHO)) {
    const { refused, asked, log } = await press(door, rule, who)
    const what = `${rule} | ${who}`
    assert.equal(asked, 0, `${what}: nothing is sent to a model or an agent`)
    if (who === 'guest' && (GUESTS_STOP_BEFORE.test(door) || (rule === 'provider' && door.startsWith('presentation')))) continue
    assert.ok(log.length && log.every((entry) => entry.startsWith('A/')), `${what}: it stands in the slate's team's log (${log})`)
    // a presentation is still made, without the agent
    if (door.startsWith('presentation')) continue
    assert.ok(refused, `${what}: refused`)
    if (who !== 'member, A current') assert.doesNotMatch(refused.words, /^Your team/, `${what}: ${refused.words}`)
  }
  // the other way: the settings of the team they have open hold on every slate
  if (door.startsWith('a recipe')) return
  const { asked, log } = await press(door, 'off', 'member, B current', 'B')
  assert.equal(asked, 0)
  assert.ok(log.length && log.every((entry) => entry.startsWith('B/')), `B's own: ${log}`)
})

const PLAN_KEY = () => ({ confirm: true, idempotencyKey: `k-${Math.random()}` })
test('a token\'s change (API, CLI, MCP) is asked of the slate\'s team too, once the slate is found', async () => {
  const change = async (who, now, made, on = 'A') => {
    await world('off', on)
    await db.users.updateOne({ _id: who }, { $set: { orgId: now } })
    const answer = await registry.run(await token(who, made), 'slates.applyOperations', { shareId: 'sharesheet', expectedRevision: 1, plan: PLAN }, PLAN_KEY()).then(() => 'changed', (e) => code(e))
    return [answer, (await db.slates.findOne({ _id: 'sheet' })).nodes.length, blocked.join()]
  }
  const no = (team) => ['policy_blocked', 6, `${team}/outsideClients`]
  assert.deepEqual(await change('bo', 'A', 'A'), no('A'))
  // (somebody in both teams: a token made in B, or in no team, does nothing on A's slate, and nothing is asked)
  const elsewhere = ['other_team', 6, '']
  assert.deepEqual(await change('bo', 'B', 'B'), elsewhere)
  assert.deepEqual(await change('cy', 'C', 'C'), no('A'))
  assert.deepEqual(await change('di', null, null), no('A'))
  assert.deepEqual(await change('bo', 'B', 'B', 'B'), no('B'), 'its own team\'s hold on every slate')
  assert.deepEqual(await change('bo', 'A', 'A', 'C'), ['changed', 5, ''], 'a team that has nothing to do with it is not asked')
})

test('a slate the caller may not read says nothing of its team', async () => {
  await world('off')
  await db.slates.updateOne({ _id: 'sheet' }, { $set: { 'options.isPublic': false } })
  await db.slateAccess.deleteMany({})
  await db.projects.updateOne({ _id: 'pA' }, { $set: { members: [] } })
  const said = await registry.run(await token('cy', 'C'), 'slates.applyOperations', { shareId: 'sharesheet', expectedRevision: 1, plan: PLAN }, PLAN_KEY()).then(() => 'changed', (e) => code(e))
  assert.notEqual(said, 'policy_blocked')
  assert.deepEqual(blocked, [])
})

test('a page cannot leave its team\'s settings behind by naming no team, or one they are not in', async () => {
  for (const said of [null, 'C', undefined]) {
    await world('off')
    const page = at('bo')
    if (said !== undefined) await meteor.call('teams.pageShows', page, said)
    meteor.methods.set('test.teams', async () => rulingTeams('bo', 'A'))
    assert.deepEqual(await meteor.call('test.teams', page), ['A'], String(said))
  }
  // two tabs: a page that shows B is asked by B's, though A is the team open by now
  const other = at('bo')
  await meteor.call('teams.pageShows', other, 'B')
  assert.deepEqual(await meteor.call('test.teams', other), ['B'])
})

// nobody but its owner may open the slate or its project any more
const shut = async () => {
  await db.slates.updateOne({ _id: 'sheet' }, { $set: { 'options.isPublic': false, 'options.isPrivate': true } })
  await db.slateAccess.deleteMany({})
  await db.projects.updateOne({ _id: 'pA' }, { $set: { members: [], rootId: 'pA', parentId: null, depth: 0, sharingRevision: 1 } })
}
const changesOfTokens = () => registry.list().filter((a) => a.kind === 'write' && !a.readOnly && a.toolset !== 'exec' && a.principals?.includes('agent'))
const PLACES = { shareId: ['sharesheet', 'sharesheex'], targetShareId: ['sharesheet', 'sharesheex'], slateId: ['sheet', 'sheex'], projectId: ['pA', 'pX'] }
// a call's required fields, filled in as plainly as its schema asks
const filled = (schema, key) => {
  if (schema?.enum) return schema.enum[0]
  const type = Array.isArray(schema?.type) ? schema.type[0] : schema?.type
  if (type === 'integer' || type === 'number') return schema.minimum ?? 1
  if (type === 'boolean') return true
  if (type === 'array') return Array.from({ length: schema.minItems || 0 }, () => filled(schema.items))
  if (type === 'object') return Object.fromEntries((schema.required || []).map((name) => [name, filled(schema.properties?.[name], name)]))
  return 'x'.repeat(Math.max(schema?.minLength ?? 1, /id$/i.test(key || '') ? 8 : 1))
}

test('a stranger who names a team\'s slate or project hears nothing of its settings, and its log stays empty: every change a token can ask for', async () => {
  let asked = 0
  for (const action of changesOfTokens()) {
    const fields = action.input?.properties || {}
    for (const key of Object.keys(PLACES).filter((one) => fields[one])) {
      const said = []
      // the team has settings, it has none, and an address nobody has
      for (const [rule, place] of [['off', PLACES[key][0]], [null, PLACES[key][0]], ['off', PLACES[key][1]]]) {
        await world(rule); await shut()
        const input = { ...Object.fromEntries((action.input.required || []).map((name) => [name, filled(fields[name], name)])), [key]: place }
        said.push(await registry.run(await token('cy', 'C'), action.id, input, PLAN_KEY()).then(() => 'went through', (e) => `${code(e)}: ${e.message}`))
        assert.deepEqual(blocked, [], `${action.id} ${key}: ${place}`)
      }
      assert.equal(said[0], said[1], `${action.id} ${key}`)
      for (const one of said) assert.doesNotMatch(one, /policy_blocked|Team A/, `${action.id} ${key}`)
      asked += 1
    }
  }
  assert.ok(asked > 40, `${asked} asked`)
})

test('the same for pictures: a stranger\'s are asked by their own team\'s settings alone', async () => {
  await world('off'); await shut()
  await become(WHO['other team (C)']); await shut()
  await db.aiChoices.deleteMany({})
  const cy = await Meteor.users.findOneAsync('cy')
  const said = await generateImagesFor(cy, { prompts: ['a barn'], slateShareId: 'sharesheet' }).then((r) => r?.[0]?.message ?? '', (e) => String(e.reason ?? e.message))
  assert.doesNotMatch(said, /team/i)
  assert.deepEqual(blocked, [])
  // its link alone opens an unlisted slate, and the page does not send the link: its team's settings hold there
  await db.slates.updateOne({ _id: 'sheet' }, { $set: { 'options.isPrivate': false, 'options.isUnlisted': true } })
  await generateImagesFor(cy, { prompts: ['a barn'], slateShareId: 'sharesheet' }).catch(() => {})
  assert.deepEqual([...new Set(blocked)], ['A/agent'])
})

// bo, who is in B and works on A's slates by name, with a token made in B. A lets tokens only read.
const byB = async (id, input) => registry.run(await token('bo', 'B'), id, input, PLAN_KEY()).then(() => 'done', (e) => code(e))
const inB = async (on = 'A', teams = ['B']) => {
  await world('off', on)
  await db.users.updateOne({ _id: 'bo' }, { $set: { orgId: 'B', teams: teams.map((orgId) => ({ orgId, via: 'invite' })) } })
  await db.projects.updateOne({ _id: 'pA' }, { $set: { rootId: 'pA', parentId: null, depth: 0, sharingRevision: 1 } })
  await db.projects.insertOne({ _id: 'pB', rootId: 'pB', parentId: null, depth: 0, orgId: 'B', ownerId: 'bo', name: 'Mine', sharingRevision: 1 })
  await db.projectAccess.insertOne({ _id: 'g1', projectId: 'pA', kind: 'user', userId: 'bo', role: 'editor', orgId: null, accessKey: null })
  await db.slates.insertOne({ _id: 'own', shareId: 'ownsheetxx', userId: 'bo', orgId: 'B', projectId: 'pB', revision: 1, sharingRevision: 1, options: { id: 'own', name: 'Mine' }, nodes: [] })
}
test('moving a slate into a team\'s project is a change there: that team is asked too', async () => {
  await inB()
  assert.equal(await byB('projects.moveSlate', { shareId: 'ownsheetxx', projectId: 'pA' }), 'policy_blocked')
  assert.equal((await db.slates.findOne({ _id: 'own' })).projectId, 'pB')
  assert.deepEqual([...new Set(blocked)], ['A/outsideClients'])
  await inB('C') // a team that has nothing to do with it
  assert.equal(await byB('projects.moveSlate', { shareId: 'ownsheetxx', projectId: 'pA' }), 'done')
})

test('a project open to the whole team counts as theirs, whichever of their teams they have open', async () => {
  await inB('A', ['A', 'B'])
  await db.projects.updateOne({ _id: 'pA' }, { $set: { members: [] } })
  await db.projectAccess.updateOne({ _id: 'g1' }, { $set: { kind: 'team', userId: null, orgId: 'A' } })
  assert.deepEqual([await deps.opensPlace({ userId: 'bo' }, { projectId: 'pA' }), await deps.opensPlace({ userId: 'cy' }, { projectId: 'pA' }), await deps.opensPlace({ userId: 'bo' }, { projectId: 'pX' })], [true, false, false])
})

test('bringing a team\'s slate back from the trash is a change there: that team is asked too', async () => {
  for (const [on, said, there] of [['A', 'policy_blocked', 0], ['C', 'done', 1]]) {
    // (with A open and a token made there: it is in A's trash)
    await inB(on, ['A', 'B'])
    await db.users.updateOne({ _id: 'bo' }, { $set: { orgId: 'A' } })
    await db.slates.updateOne({ _id: 'sheet' }, { $set: { userId: 'bo' }, $unset: { projectId: '' } })
    await deps.trash.put({ _id: 'sheet' }, { by: 'bo' })
    assert.equal(await registry.run(await token('bo', 'A'), 'trash.restore', { shareId: 'sharesheet' }, PLAN_KEY()).then(() => 'done', (e) => code(e)), said, on)
    assert.equal(await db.slates.countDocuments({ _id: 'sheet' }), there, on)
  }
  // somebody who may not restore it hears what they always heard
  await inB()
  await deps.trash.put({ _id: 'sheet' }, { by: 'ana' })
  assert.notEqual(await registry.run(await token('cy', 'C'), 'trash.restore', { shareId: 'sharesheet' }, PLAN_KEY()).then(() => 'done', (e) => code(e)), 'policy_blocked')
  assert.deepEqual(blocked, [])
})

test('undoing a recipe\'s run is a change on its slates: every team of theirs is asked before anything goes back', async () => {
  const { recipeActions } = await import('../enterprise/server/recipes/actions.mjs')
  const { createRegistry } = await import('../web/app/server/actions/registry.mjs')
  let undone = 0
  const service = { undoRun: async (principal, runId, { mayChange }) => { await mayChange(async () => [{ projectId: 'pB' }, { slateId: 'own' }, { slateId: 'sheet' }]); undone += 1; return { undone: 1, slates: [] } } }
  const recipes = createRegistry({ scopes: [...new Set([...API_TOKEN_SCOPES, 'recipes:read', 'recipes:write'])], actions: recipeActions(() => service).filter((one) => one.id === 'recipes.undoRun'), deps, idempotency: null, limiter: null })
  const press = async () => recipes.run(await token('bo', 'B'), 'recipes.undoRun', { runId: 'run12345' }).then(() => 'done', (e) => code(e))
  await inB()
  assert.deepEqual([await press(), undone, [...new Set(blocked)]], ['policy_blocked', 0, ['A/outsideClients']])
  await inB('C')
  assert.deepEqual([await press(), undone], ['done', 1])
})

test('a recipe\'s own id, its webhook\'s, permission\'s or waiting change\'s, and a slate a library item goes beside: that team is asked too', async () => {
  const { recipeActions } = await import('../enterprise/server/recipes/actions.mjs')
  const { createRegistry } = await import('../web/app/server/actions/registry.mjs')
  const reached = []
  const service = new Proxy({}, { get: (_, name) => async () => { if (name === 'placeOf') return { projectId: 'pA' }; reached.push(name); return {} } })
  const scopes = [...new Set([...API_TOKEN_SCOPES, 'recipes:read', 'recipes:write', 'recipes:grant'])]
  const recipes = createRegistry({ scopes, actions: recipeActions(() => service), deps, idempotency: null, limiter: null })
  const NAMED = ['instanceId', 'hookId', 'grantId', 'cardId']
  let asked = 0
  for (const action of recipes.list().filter((one) => one.kind === 'write' && !one.readOnly && one.principals.includes('agent') && NAMED.some((key) => one.input.properties[key]))) {
    for (const key of NAMED.filter((one) => action.input.properties[one])) for (const on of ['A', 'C']) {
      await inB(on); reached.length = 0
      const fields = action.input.properties
      const input = { ...Object.fromEntries((action.input.required || []).map((name) => [name, filled(fields[name], name)])), [key]: 'x'.repeat(12), ...(fields.component && { component: 'cmp:web' }), ...(fields.projectId && { projectId: 'pB' }) }
      const said = await recipes.run({ ...await token('bo', 'B'), scopes }, action.id, input).then(() => 'done', (e) => code(e))
      assert.deepEqual([said, [...new Set(blocked)]], on === 'A' ? ['policy_blocked', ['A/outsideClients']] : ['done', []], `${action.id} ${key} ${on}`)
      assert.equal(reached.length, on === 'A' ? 0 : 1, action.id)
      asked += 1
    }
  }
  assert.ok(asked >= 30, `${asked} asked`)
  const beside = async (on) => { await inB(on); return registry.run(await token('bo', 'B'), 'library.fork', { itemId: 'nosuchitem1', targetShareId: 'sharesheet' }, PLAN_KEY()).then(() => 'done', (e) => code(e)) }
  assert.deepEqual([await beside('A'), [...new Set(blocked)]], ['policy_blocked', ['A/outsideClients']])
  assert.notEqual(await beside('C'), 'policy_blocked')
})

test('work on nothing in particular keeps the slate that was named around it, however deep', async () => {
  const { workingOn } = await import('../web/app/server/teams/working-on.mjs')
  await workOn({ shareId: 'sharesheet' }, async () => {
    for (const nothing of [null, undefined, {}, { shareId: null }, { shareId: '' }]) await workOn(nothing, async () => assert.deepEqual(workingOn(), { shareId: 'sharesheet' }, JSON.stringify(nothing)))
  })
  // and so an action without a slate of its own is held by the settings of the slate it names
  await inB()
  await db.slates.updateOne({ _id: 'sheet' }, { $set: { userId: 'bo' } })
  assert.equal(await byB('slates.delete', { shareId: 'sharesheet' }), 'policy_blocked')
})

test('the team a page shows is that of the person who said it, not of who signs in there next', async () => {
  await world('off')
  const page = at('bo')
  await meteor.call('teams.pageShows', page, 'B')
  meteor.methods.set('test.teams', async (who, now) => rulingTeams(who, now))
  assert.deepEqual(await meteor.call('test.teams', page, 'bo', 'A'), ['B'])
  await db.users.updateOne({ _id: 'cy' }, { $set: { orgId: 'C', teams: [{ orgId: 'C' }, { orgId: 'B' }] } })
  assert.deepEqual(await meteor.call('test.teams', { ...page, userId: 'cy' }, 'cy', 'C'), ['C'], 'cy never said B')
})

test('a request that goes on for long reads its slate\'s team again after a few seconds', async (t) => {
  await world('off')
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() })
  await workOn({ shareId: 'sharesheet' }, async () => {
    assert.deepEqual(await rulingTeams('cy', 'C'), ['A', 'C'])
    await db.slates.updateOne({ _id: 'sheet' }, { $set: { orgId: 'B' } })
    assert.deepEqual(await rulingTeams('cy', 'C'), ['A', 'C'], 'read once for what one request asks')
    t.mock.timers.tick(5001)
    assert.deepEqual(await rulingTeams('cy', 'C'), ['B', 'C'])
  })
})

test('the server\'s own wiring asks the same teams', () => {
  const wiring = readFileSync(new URL('../enterprise/server/agent-policy/meteor.js', import.meta.url), 'utf8')
  assert.match(wiring, /teamsFor: rulingTeams,/)
  assert.match(wiring, /from '\/server\/teams\/working-on-meteor\.js'/)
})
