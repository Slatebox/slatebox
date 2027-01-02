// What every action says of the things it is asked for by their ids (server/teams/own-team.mjs NAMED_THINGS), and the clock of a call.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/named-things.test.mjs
import './enterprise-resolve.mjs'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { after, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { ownTeamWorld } from './own-team-world.mjs'

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
const { Meteor, db } = meteor
Meteor.settings.public.baseUrl = 'https://slatebox.example'
Meteor.settings.teams = { multi: true }
Meteor.settings.slateboxAPI = { publicKey: 'pk', secretKey: 'sk' }
Meteor.settings.public.wsUrl = 'wss://relay.example'
const { deps, registry } = await import('../web/app/server/actions/mount.js')
await import('../web/app/server/oauth/meteor.js')
const { createRegistry } = await import('../web/app/server/actions/registry.mjs')
const { principalFromToken, principalFromUser, principalFromVisitor } = await import('../web/app/server/actions/principal.mjs')
const { API_TOKEN_SCOPES } = await import('../web/app/server/api-token-core.mjs')
const { NAMED_THINGS, createOwnTeam, namedFields, otherId } = await import('../web/app/server/teams/own-team.mjs')
const { SAME_ANSWER_MS } = await import('../web/app/server/actions/same-time.mjs')
const { createGate } = await import('../web/app/server/exec/gate.mjs')
const { buildClientManifest } = await import('../web/app/server/actions/client-render.mjs')
const { problem } = await import('../web/app/server/actions/errors.mjs')
const { slateVisibility } = await import('../web/app/server/methods/slate-role.mjs')
const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
const { MongoInternals } = await import('meteor/mongo')
const raw = (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name)
const { token, world, slate } = ownTeamWorld({ meteor, principalFromToken, scopes: API_TOKEN_SCOPES })

const STEP = 12
const run = createRegistry({
  scopes: API_TOKEN_SCOPES, actions: registry.list(), deps: { ...deps, ownTeam: createOwnTeam({ collection: raw }) }, sameMs: STEP,
  idempotency: { reserve: async () => ({ state: 'reserved' }), complete: async () => {}, release: async () => {} },
})

// What an action needs beside its required fields, and what no schema says of a field.
const MAIL = 'ana@team.example', HEX = 'a'.repeat(64)
const MINE = 'mineOfDee00000001'
const INPUTS = {
  'slates.revokeInvite': { inviteId: 'a'.repeat(32) },
  'invites.protect': { password: null },
  'invites.email': { email: MAIL },
  'slates.importMermaid': { mermaid: 'graph TD; A-->B', outline: undefined },
  'slates.importDiagram': { text: 'graph TD; A-->B', fileName: 'plan.mmd' },
  'presentations.create': { topic: 'How we plan the week' },
  'presentations.live.move': { controlKey: HEX },
  'presentations.live.end': { controlKey: HEX },
  'slates.list': { scope: 'project' },
  'library.saveDraft': { shareId: 'inA' },
  'library.submit': { kind: 'slate', title: 'A plan', summary: 'How we plan the week', category: 'plan' },
  'infographics.plan': { noteIds: ['n1'] },
  'infographics.create': { brief: 'How we plan the week' },
  'infographics.facts.update': { display: '12' },
  'projects.update': { projectId: 'folderA' },
  'projects.share': { email: MAIL, role: 'viewer' },
  'slates.takeNotes': { shareId: 'inA', noteIds: ['n1'], to: 'own' },
  'trail.setParent': { shareId: MINE },
  'learn.unassign': { assignmentId: 'a'.repeat(24) },
}
const made = (schema, name) => {
  if (!schema) return 'x'
  for (const key of ['default', 'const']) if (schema[key] !== undefined) return schema[key]
  if (schema.enum) return schema.enum[0]
  const one = schema.oneOf ?? schema.anyOf
  if (one) return made(one[0], name)
  const type = [schema.type].flat()[0]
  if (type === 'integer' || type === 'number') return Math.max(schema.minimum ?? 1, 1)
  if (type === 'boolean') return true
  if (type === 'array') return Array.from({ length: Math.max(1, schema.minItems ?? 1) }, () => made(schema.items, name))
  if (type === 'object') return Object.fromEntries((schema.required ?? []).map((key) => [key, made(schema.properties?.[key], key)]))
  return 'x'.repeat(Math.max(8, schema.minLength ?? 1))
}
const inputFor = (action, field) => {
  const input = { ...made({ ...action.input, type: 'object' }), ...INPUTS[action.id] }
  if (field !== 'shareId' && 'shareId' in input && input.shareId !== MINE) input.shareId = 'inA'
  if (field !== 'projectId' && 'projectId' in input && input.projectId !== 'folderA') input.projectId = 'driveA'
  return input
}

// Fields that name a slate beside those.
const BESIDE = {
  'slates.takeNotes to': (id) => ({ to: id }),
  'trail.setParent parent': (id) => ({ parent: id }),
  'embeds.get url': (id) => ({ url: `https://slatebox.example/canvas/${id}` }),
}
// Rows that are not the caller's, each under an id of its own (letters and figures, as long as the longest asks for).
const KINDS = { 'of another team': 'awayOfBo000000001', 'in a trash': 'binnedOfBo0000001', 'taken away': 'takenOfBo00000001', 'of a stranger': 'hiddenOfCy0000001' }
const NOWHERE = 'nothingHasThis001'
// a signed-off version of the slate of the same id
const signed = (_id, userId, orgId) => ({
  _id, recordVersion: 2, slateId: _id, shareId: _id, orgId, seq: 1, revision: 1, canonicalVersion: 1, content: '{}', contentHash: createHash('sha256').update('{}').digest('hex'), contentBytes: 2,
  reviewer: { userId, name: 'Bo Ode', ownChange: 'yes' }, reviewedAt: new Date('2026-12-01T10:00:00Z'), note: 'Then.', sources: [], selfReview: true, changedBy: [], previous: '0'.repeat(64),
  publicAtSignOff: false, name: 'Plan of theirs', placeHash: '', expiresAt: new Date('2028-12-01T10:00:00Z'),
})
async function things() {
  await world()
  const [away, binned, taken, hidden] = Object.values(KINDS)
  const at = (id, userId, orgId) => ({ ...slate(id, userId, { orgId }), _id: id })
  await db.slates.insertMany([at(MINE, 'dee', 'A'), at(away, 'bo', 'B'), at(taken, 'bo', 'B'), at(hidden, 'cy', 'C')])
  await db.slateTrash.insertOne({ ...at(binned, 'bo', 'B'), trashedAt: 1, trashedBy: 'bo' })
  await db.slateAccess.insertOne({ _id: 'g9', slateId: taken, type: 'private', userId: 'dee', orgId: 'B', slateAccessPermissionId: 'EDIT', accessKey: 'k9', endedAt: 1 })
  const project = (_id, ownerId, orgId, more) => ({ _id, rootId: _id, parentId: null, ownerId, orgId, name: _id, depth: 0, ...more })
  await db.projects.insertMany([project(away, 'bo', 'B'), project(binned, 'bo', 'B', { trashedAt: 1 }), project(taken, 'bo', 'B'), project(hidden, 'cy', 'C'),
    project('folderA', 'dee', 'A', { rootId: 'driveA', parentId: 'driveA', depth: 1 })])
  for (const name of new Set(Object.values(NAMED_THINGS).flat().map((one) => one.in))) {
    if (['slates', 'projects'].includes(name)) continue
    const row = (_id, userId, orgId, more) => ({ _id, orgId, userId, ownerId: userId, authorId: userId, hostUserId: userId, createdBy: userId, team: { orgId, version: 1 }, status: 'draft', ...more })
    if (name === 'slateAttestations') { await db[name].insertMany([signed(away, 'bo', 'B'), signed(binned, 'bo', 'B'), signed(taken, 'bo', 'B'), signed(hidden, 'cy', 'C')]); continue }
    await db[name]?.insertMany([row(away, 'bo', 'B'), row(binned, 'bo', 'B', { trashedAt: 1 }), row(taken, 'bo', 'B'), row(hidden, 'cy', 'C')])
  }
}

const CALLERS = {
  'a token': () => token(),
  'a person in the page': () => principalFromUser({ _id: 'dee', orgId: 'A', isAnonymous: false }, API_TOKEN_SCOPES),
  'somebody signed out': () => principalFromVisitor('address'),
}
let turn = 0
async function answer(who, action, input) {
  await things()
  const began = performance.now()
  const options = { ...(action.idempotency !== 'none' && { idempotencyKey: `key-${turn += 1}` }) }
  const said = await run.run(who, action.id, input, options)
    .then(({ status, body }) => ({ status, body }), ({ status, code, message, details }) => ({ status, code, message, details }))
  return { said, late: performance.now() - began >= STEP }
}
const plain = (said, id) => JSON.stringify(said).replaceAll(id, '<id>')

for (const [name, caller] of Object.entries(CALLERS)) {
  test(`${name}: what each action says of a thing by its id`, async () => {
    const kept = [console.error, console.warn]
    console.error = () => {}
    console.warn = () => {}
    const other = [], unasked = [], seen = new Set()
    try {
      for (const action of registry.list().filter(({ principals }) => principals.includes(caller().kind))) {
        const beside = Object.keys(BESIDE).filter((one) => one.startsWith(`${action.id} `)).map((one) => one.split(' ')[1])
        for (const field of [...Object.keys(NAMED_THINGS).filter((one) => action.input.properties?.[one] && namedFields(action, { [one]: 'x' }).length), ...beside]) {
          const put = BESIDE[`${action.id} ${field}`] ?? ((id) => ({ [field]: id }))
          const ask = (id) => answer(caller(), action, { ...inputFor(action, field), ...put(id) })
          const nothing = await ask(NOWHERE)
          if (nothing.said.code === 'invalid_request' && nothing.said.details) unasked.push(`${action.id} ${field}: ${nothing.said.message}`)
          for (const [kind, id] of Object.entries(KINDS)) {
            const { said, late } = await ask(id), text = JSON.stringify(said)
            seen.add(`${action.id} ${field}`)
            // (the public record of a signed-off version, as its page /verify/<id> shows it)
            if (action.id === 'attestations.get' && said.status === 200) {
              if (said.body.access !== 'public' || /theirs|Then\.|"shareId"/.test(text)) other.push(`${action.id} ${field}, ${kind}: ${text}`)
              continue
            }
            if (plain(said, id) !== plain(nothing.said, NOWHERE) || late !== nothing.late) other.push(`${action.id} ${field}, ${kind}: ${late} ${text.slice(0, 160)} | ${nothing.late} ${JSON.stringify(nothing.said).slice(0, 160)}`)
            if (!late && beside.includes(field)) other.push(`${action.id} ${field}, ${kind}: at once`)
            if (text.includes(otherId(id))) other.push(`${action.id} ${field}, ${kind}: an id nobody sent is shown`)
          }
        }
      }
    } finally { [console.error, console.warn] = kept }
    if (process.env.SHOW) console.log(name, seen.size, 'asked;', other.length, 'other;', unasked.length, 'unasked\n' + [...other, ...unasked].join('\n'))
    assert.deepEqual(other, [])
    assert.deepEqual(unasked, [])
  })
}

test('the clock of a call, 200 calls on each road', async () => {
  await things()
  await db.sharedLinks.insertMany(Object.values(KINDS).map((_id) => ({ _id: `l-${_id}`, slateId: _id, ownerId: 'bo', on: true, forms: ['view'], createdAt: new Date(1) })))
  // these rows take 40 ms longer to read
  const slow = (name) => {
    const at = raw(name)
    return new Proxy(at, { get: (_, key) => (key !== 'findOne' ? (typeof at[key] === 'function' ? at[key].bind(at) : at[key]) : async (...args) => {
      const row = await at.findOne(...args)
      if (row && Object.values(KINDS).some((id) => [row._id, row.shareId].includes(id))) await new Promise((resolve) => { setTimeout(resolve, 40) })
      return row
    }) })
  }
  // for the roads that read by themselves: every read of these rows
  let lag = 0
  const kept = { findOne: db.slates.findOne, find: db.slates.find }
  const late = async (row) => { if (lag && row && Object.values(KINDS).includes(row.shareId ?? row._id)) { reads += 1; await new Promise((resolve) => { setTimeout(resolve, lag) }) } return row }
  let reads = 0
  db.slates.findOne = async function findOne(...args) { return late(await kept.findOne.apply(this, args)) }
  db.slates.find = function find(...args) {
    const found = kept.find.apply(this, args), { toArray } = found
    return Object.assign(found, { toArray: async () => { const rows = await toArray.call(found); await late(rows[0]); return rows } })
  }
  after(() => Object.assign(db.slates, kept))
  const real = createRegistry({ scopes: API_TOKEN_SCOPES, actions: registry.list(), deps: { ...deps, ownTeam: createOwnTeam({ collection: slow }) } })
  const manifest = buildClientManifest(registry), [DELETE, TURN_OFF, UNDO] = ['slates.delete', 'links.turnOff', 'slates.undo'].map((action) => manifest.methods.find(({ id }) => id === action).name)
  const gate = createGate({
    registry: real, manifest, readSlate: async () => null, audienceOf: async () => 'private', store: { addHeld: async () => {} },
    isReplay: async () => false,
  })
  const roads = {
    'a call': (id) => real.run(token(), 'slates.get', { shareId: id }),
    'a project': (id) => real.run(token(), 'projects.get', { projectId: id }),
    'the page': (id) => real.run(CALLERS['a person in the page'](), 'versions.list', { shareId: id }),
    'before a large body': (id) => real.mayStart(token(), 'slates.applyOperations', { shareId: id }),
    'before a yes': (id) => real.reaches(token(), 'slates.delete', { shareId: id }),
    'an API call': (id) => gate.directCall(token(), 'slates.delete', { shareId: id }, { idempotencyKey: `api-${turn += 1}` }),
    'a call of a script': async (id) => {
      const { ok, failure } = await gate.step(gate.newContext({ execId: 'e1', principal: token(), surface: 'mcp', execKey: `s-${turn += 1}`, codeSha256: 'c' }), { seq: 1, method: DELETE, input: { shareId: id } })
      assert.equal(ok, false)
      throw failure
    },
    'a look first': (id) => real.peek(token(), 'links.turnOff', { linkId: id }),
    'an API call that looks first': (id) => gate.directCall(token(), 'links.turnOff', { linkId: id }),
    'a call of a script that looks first': async (id) => {
      const { ok, failure } = await gate.step(gate.newContext({ execId: 'e3', principal: token(), surface: 'mcp', execKey: `l-${turn += 1}`, codeSha256: 'c' }), { seq: 1, method: TURN_OFF, input: { linkId: id } })
      assert.equal(ok, false)
      throw failure
    },
    'a call of a script with a wrong field': async (id) => {
      const { ok, failure } = await gate.step(gate.newContext({ execId: 'e5', principal: token(), surface: 'mcp', execKey: `w-${turn += 1}`, codeSha256: 'c' }), { seq: 1, method: 'slates.get', input: { shareId: id, bogus: 1 } })
      assert.equal(ok, false)
      throw failure
    },
    // (looked at first, then made: two calls in one)
    'a call of a script made of two': async (id) => {
      const { ok, failure } = await gate.step(gate.newContext({ execId: 'e4', principal: token(), surface: 'mcp', execKey: `u-${turn += 1}`, codeSha256: 'c' }), { seq: 1, method: UNDO, input: { shareId: id } })
      assert.equal(ok, false)
      throw failure
    },
  }
  const byThemselves = {
    'where notes go': (id) => real.run(token(), 'slates.takeNotes', { shareId: 'inA', noteIds: ['n1'], to: id }),
    'the slate above': (id) => real.run(token(), 'trail.setParent', { shareId: MINE, parent: id }),
    'an address to embed': (id) => real.run(token(), 'embeds.get', { url: `https://slatebox.example/canvas/${id}` }),
    'a script\'s own ms': async (id) => {
      const { ok, failure, record } = await gate.step(gate.newContext({ execId: 'e2', principal: token(), surface: 'mcp', execKey: `m-${turn += 1}`, codeSha256: 'c' }), { seq: 1, method: DELETE, input: { shareId: id } })
      assert.equal(ok, false)
      said.push(record.ms)
      throw failure
    },
  }
  const said = []
  // (every kind is asked in the same rounds, so a busy machine slows them all alike)
  const middles = async (ask, ids) => {
    const took = ids.map(() => [])
    for (let i = 0; i < 8; i += 1) {
      await Promise.all(Array.from({ length: 25 }, () => ids.map(async (id, k) => {
        const began = performance.now()
        await ask(id).catch((error) => { if (!(error.status < 500)) throw error })
        took[k].push(performance.now() - began)
      })).flat())
    }
    return took.map((list) => { list.sort((a, b) => a - b); return { least: list[0], half: list[100] } })
  }
  for (const [road, ask] of [...Object.entries(roads), ...Object.entries(byThemselves)]) {
    lag = road in byThemselves ? 15 : 0
    reads = 0
    const kinds = Object.keys(KINDS)
    const [none, ...rest] = await middles(ask, [NOWHERE, ...kinds.map((kind) => KINDS[kind])])
    assert.ok(none.least >= SAME_ANSWER_MS, `${road}: ${none.least} ms`)
    // (one wait for the whole request, however many calls it is made of)
    assert.ok(none.half < 1.5 * SAME_ANSWER_MS, `${road}: ${none.half} ms`)
    for (const [at, kind] of kinds.entries()) {
      const { least, half } = rest[at]
      if (process.env.SHOW) console.log(road, kind, Math.round(half), 'ms, nothing there', Math.round(none.half), 'ms')
      assert.ok(least >= SAME_ANSWER_MS, `${road}, ${kind}: ${least} ms`)
      assert.ok(Math.abs(half - none.half) < 15, `${road}, ${kind}: ${half} ms, nothing there ${none.half} ms`)
    }
    if (lag) assert.ok(reads >= 200, `${road}: the rows were read ${reads} times`)
  }
  lag = 0
  assert.ok(Math.min(...said) >= SAME_ANSWER_MS && Math.max(...said) < 2 * SAME_ANSWER_MS, `a script reads ${Math.min(...said)} to ${Math.max(...said)} ms`)
  for (const [road, ask] of [['a slate', () => real.run(token(), 'slates.get', { shareId: 'inA' })], ['a project', () => real.run(token(), 'projects.get', { projectId: 'driveA' })]]) {
    const began = performance.now()
    await ask()
    assert.ok(performance.now() - began < SAME_ANSWER_MS, road)
  }
})

test('an answer has the ids the caller sent', async () => {
  await things()
  const id = KINDS['of another team']
  const echo = { ...registry.get('slates.get'), load: undefined, handler: async (_who, input) => { throw Object.assign(problem(404, 'not_found', `Nothing at ${input.shareId}.`), { details: { at: [input.shareId] } }) } }
  const say = createRegistry({ scopes: API_TOKEN_SCOPES, actions: [echo], deps: { ...deps, ownTeam: createOwnTeam({ collection: raw }) }, sameMs: STEP })
  await assert.rejects(say.run(token(), 'slates.get', { shareId: id }), { message: `Nothing at ${id}.`, details: { at: [id] } })
  const read = createRegistry({ scopes: API_TOKEN_SCOPES, actions: [{ ...echo, handler: async (_who, input) => ({ shareId: input.shareId, notes: [`on ${input.shareId}`] }) }], deps: { ...deps, ownTeam: createOwnTeam({ collection: raw }) }, sameMs: STEP })
  assert.deepEqual((await read.run(token(), 'slates.get', { shareId: id })).body, { shareId: id, notes: [`on ${id}`] })
})

// The one difference that stays: an address with no slate yet opens as a new one, because a slate that isn't saved yet has to open.
test('a page that opens an address', async () => {
  await things()
  const open = async (shareId) => {
    const began = performance.now()
    const said = await meteor.call(CONSTANTS.methods.slates.open, { userId: 'dee' }, { shareId })
    return { said, ms: performance.now() - began }
  }
  for (const [kind, id] of Object.entries(KINDS)) {
    const { said, ms } = await open(id)
    assert.equal(said, null, kind)
    assert.ok(ms >= SAME_ANSWER_MS, `${kind}: ${ms} ms`)
  }
  assert.equal((await open('abc0123def')).said.exists, false)
  const own = await open('inA')
  assert.equal(own.said.slateBase.shareId, 'inA')
})

test('what a script has read: also what an action reads for a token by the rule of its person', async () => {
  await world()
  await db.organizations.updateOne({ _id: 'A' }, { $set: { name: 'Team A' } })
  await db.users.insertOne({ _id: 'al', orgId: 'A', teams: [{ orgId: 'A', owner: false, via: 'invite' }], isAnonymous: false, profile: { firstName: 'Al' }, emails: [{ address: 'al@team.example', verified: true }] })
  await db.slates.insertMany([
    slate('alLinked0001', 'al', { orgId: 'A' }, { isPrivate: false, isUnlisted: true, name: 'Late parcels' }),
    slate('alPrivate001', 'al', { orgId: 'A' }, { name: 'For Al alone' }),
    slate('openOfDee001', 'dee', { orgId: 'A' }, { isPrivate: false, isPublic: true }),
  ])
  await db.slateAccess.insertOne({ _id: 'linked', slateId: '_alLinked0001', type: 'unlisted', userId: null, slateAccessPermissionId: 'READ', accessKey: 'alLinked0001' })
  const nodes = Array.from({ length: 14 }, (_, i) => ({ options: { id: `w${i}`, text: `Step ${i + 1}. When a parcel arrives late at the depot the clerk checks the papers, calls the carrier, writes the reason down, and tells the customer the new day.` } }))
  await db.slates.updateMany({ userId: 'al' }, { $set: { nodes } })
  const manifest = buildClientManifest(registry), named = (id) => manifest.methods.find((method) => method.id === id).name
  const gate = createGate({
    registry, manifest, readSlate: (shareId) => db.slates.findOne({ shareId }), store: { addHeld: async () => {} },
    audienceOf: async (row) => ({ public: 'public', unlisted: 'invite' })[slateVisibility(row)] ?? 'private',
  })
  const seen = {}
  for (const id of ['alLinked0001', 'alPrivate001', NOWHERE]) {
    const ctx = gate.newContext({ execId: `r-${id}`, principal: token(), surface: 'mcp', execKey: `r-${id}`, codeSha256: 'c' })
    const course = await gate.call(ctx, { seq: 1, method: named('courses.fromSlate'), input: { shareId: id } }), read = ctx.minReadRank
    const { revision = 0 } = await db.slates.findOne({ shareId: 'openOfDee001' })
    const saved = await gate.call(ctx, { seq: 2, method: named('slates.applyOperations'), input: { shareId: 'openOfDee001', expectedRevision: revision, plan: { message: 'A note', operations: [{ kind: 'add_nodes', count: 1, shape: 'rectangle', text: 'Copied' }] } } })
    seen[id] = [course.ok ? 'ok' : course.error.code, read, saved.ok ? 'saved' : (saved.error.details?.reasons ?? [saved.error]).map(({ rule, code }) => rule ?? code).join()]
  }
  if (process.env.SHOW) console.log(seen)
  assert.equal(seen.alLinked0001[1], 1)
  assert.equal(seen.alLinked0001[2], 'widens_audience')
  assert.deepEqual(seen.alPrivate001, seen[NOWHERE])
  assert.equal(seen[NOWHERE][1], null)
})
