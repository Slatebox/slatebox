// Mermaid through the API (and so MCP, the CLI and exec): export_mermaid reads any slate the
// caller may read as Mermaid, import_mermaid draws Mermaid as real notes and lines on a slate
// the caller may edit or on a new private slate, and a public slate has a stable plain-text
// address, /slates/<id>.mmd. The registry runs here on in-memory stores.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import express from 'express'
import { beforeEach, test } from 'node:test'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { createApiTokenService } from '../web/app/server/api-token-core.mjs'
import { actions, createAppRegistry } from '../web/app/server/actions/index.mjs'
import { buildContract } from '../web/app/server/actions/contract.mjs'
import { createIdempotencyStore } from '../web/app/server/actions/idempotency.mjs'
import { principalFromToken, principalFromUser } from '../web/app/server/actions/principal.mjs'
import { ddpMethodsFor } from '../web/app/server/actions/ddp.mjs'
import { mountMermaidFiles } from '../web/app/server/actions/mermaid-file.mjs'
import { diagramFile } from '../web/app/server/actions/slate-export.mjs'
import { guardedMermaid, KEEP, keptMermaid, mermaidSize, rememberedMermaid, slateVersion, TOO_MANY_FOR_MERMAID } from '../web/app/server/common/mermaid-guard.mjs'
import { API_TOKEN_SCOPES } from '../web/app/server/api-token-core.mjs'
import { memoryDriverCollection, memoryMeteorCollection, serve } from './action-test-stores.mjs'
import { mermaidAccepts, mermaidStructure } from './mermaid-oracle.mjs'
import { KIND_CASES } from './mermaid-kind-cases.mjs'
import { createDiagramReader } from '../web/app/server/apart/diagrams.mjs'
import { ReadingError } from '../web/app/server/apart/readings.mjs'
import { NOTE_STYLE } from '../web/app/imports/api/common/mermaid/plan.mjs'

const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')
const { DEFAULT_NOTE_STYLE } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/workshops/model')

const note = (id, text, x, y) => ({
  options: { id, text, xPos: x, yPos: y, width: 180, height: 80, vectorPath: 'rectangle' },
  relationships: { associations: [] },
})

let world

function makeWorld() {
  const users = memoryMeteorCollection('user')
  users.docs.push({ _id: 'owner' }, { _id: 'reader' }, { _id: 'guest', isAnonymous: true })
  const tokens = memoryMeteorCollection('token')
  const grants = memoryMeteorCollection('grant')
  const slates = []
  const add = (row) => {
    slates.push({ revision: 0, lastSaved: 1000, ...row })
    return slates.at(-1)
  }
  const demo = add({
    _id: 'slate-1', shareId: 'demo', userId: 'owner',
    options: { name: 'Demo', isPrivate: true },
    nodes: [
      { ...note('a', 'Plan', 0, 0), relationships: { associations: [{ id: 'a->b', parentId: 'a', childId: 'b', label: 'then' }] } },
      { ...note('b', 'Ship "it"', 300, 0), options: { ...note('b', 'Ship "it"', 300, 0).options, backgroundColor: '#e2f0d9', borderColor: '#38761d' } },
    ],
  })
  const open = add({
    _id: 'slate-2', shareId: 'open', userId: 'owner',
    options: { name: 'Open map', isPublic: true, isPrivate: false },
    nodes: [note('x', 'Public idea', 0, 0)],
  })
  add({
    _id: 'slate-3', shareId: 'plan', userId: 'owner',
    options: { name: 'Plan board' },
    nodes: [note('own', 'Own note', 0, 0)],
    creative: { revision: 2, model: { kind: 'workshop', version: 1, workshop: {
      version: 1, kind: 'release-plan', title: 'Plan board',
      lanes: [{ id: 'now', label: 'Now' }, { id: 'next', label: 'Next' }],
      cards: [{ id: 'one', label: 'One', laneId: 'now', points: 2 }, { id: 'two', label: 'Two', laneId: 'next', points: 1, dependsOn: ['one'] }],
    } } },
  })
  add({ _id: 'slate-4', shareId: 'gallery', userId: 'owner', options: { name: 'Gallery' }, nodes: [], creative: { revision: 0, model: { kind: 'moon-gallery' } } })
  grants.docs.push({ slateId: 'slate-1', type: 'private', userId: 'reader', slateAccessPermissionId: 'READ' })
  const byShareId = (shareId) => slates.find((s) => s.shareId === shareId) ?? null
  const service = createApiTokenService({
    apiTokens: tokens,
    users,
    slates: { findOneAsync: async ({ shareId }) => byShareId(shareId) },
    slateAccess: grants,
    now: () => 5000,
  })
  const runs = []
  const events = []
  const saveCore = createSlateSaveCore({
    slates: {
      async findOne(selector) {
        const slate = slates.find((s) => s._id === selector._id)
        if (!slate) return null
        const holds = Object.entries(selector).every(([key, want]) =>
          key === 'revision' ? (slate.revision ?? null) === want : want === null ? slate[key] == null : key.includes('.') ? true : slate[key] === want)
        return holds ? structuredClone(slate) : null
      },
      async updateOne(selector, modifier) {
        const slate = slates.find((s) => s._id === selector._id)
        if (!slate || (slate.revision ?? null) !== selector.revision) return { matchedCount: 0 }
        for (const [path, value] of Object.entries(modifier.$set)) {
          const keys = path.split('.')
          keys.slice(0, -1).reduce((record, key) => (record[key] ||= {}), slate)[keys.at(-1)] = value
        }
        slate.revision = (slate.revision ?? 0) + 1
        return { matchedCount: 1 }
      },
      async insertOne(row) {
        slates.push(structuredClone(row))
        return { insertedId: row._id }
      },
    },
    events: { insertOne: async (row) => events.push(row) },
    now: () => 2000,
  })
  let ids = 0
  const deps = {
    apiTokens: service,
    authorizeTokenForSlate: service.authorizeTokenForSlate,
    applySlateOperationPlanToJSON: applyPlanToJSON,
    saveCore,
    operationRuns: {
      findOneAsync: async (q) => runs.find((r) => r.tokenId === q.tokenId && r.idempotencyKey === q.idempotencyKey),
      insertAsync: async (run) => runs.push(run),
    },
    async resolveSlateForUser(shareId, userId) {
      const slate = byShareId(shareId)
      if (!slate) return null
      const owner = slate.userId === userId
      const grant = grants.docs.find((g) => g.slateId === slate._id && g.userId === userId)
      return { slate, canRead: owner || Boolean(grant) || slate.options.isPublic === true, canEdit: owner || grant?.slateAccessPermissionId === 'EDIT' }
    },
    loadUser: (userId) => users.findOneAsync({ _id: userId }),
    generateShareId: async () => `new${(ids += 1)}`,
    newId: () => `id-${(ids += 1)}`,
    appOrigin: () => 'https://app.example',
  }
  const idempotencyRows = memoryDriverCollection()
  const build = () => createAppRegistry({ deps, now: () => 3000, idempotency: createIdempotencyStore({ collection: idempotencyRows, now: () => 3000 }) })
  const authenticate = async (req) => principalFromToken(await service.authenticateApiRequest(req))
  const mint = (scopes = ['slates:read', 'slates:write'], userId = 'owner') => service.createApiToken({ userId, name: 'Agent', scopes })
  return { deps, slates, demo, open, runs, events, build, authenticate, mint, byShareId, users, grants }
}

beforeEach(() => {
  world = makeWorld()
})

const person = (userId) => principalFromUser(world.users.docs.find((u) => u._id === userId), API_TOKEN_SCOPES)

// ─── Declared once, served everywhere ──────────────────────────────────

test('export_mermaid and import_mermaid are actions with a route, a tool and a command', () => {
  const contract = buildContract(world.build())
  const exp = contract.actions.find((a) => a.id === 'slates.exportMermaid')
  const imp = contract.actions.find((a) => a.id === 'slates.importMermaid')
  assert.equal(exp.tool.name, 'export_mermaid')
  assert.equal(imp.tool.name, 'import_mermaid')
  assert.deepEqual([exp.http.method, exp.http.path], ['GET', '/api/v1/slates/{shareId}/mermaid'])
  assert.deepEqual([imp.http.method, imp.http.path], ['POST', '/api/v1/slates/mermaid'])
  assert.equal(exp.tool.annotations.readOnlyHint, true)
  assert.equal(imp.tool.annotations.destructiveHint, true, 'sync deletes the notes and lines the diagram drops')
  const action = actions.find((a) => a.id === 'slates.importMermaid')
  assert.ok(action.mounts.ddp, 'the app calls the same action')
  assert.deepEqual(action.modes, ['save', 'preview'])
})

// ─── Export ────────────────────────────────────────────────────────────

test('a token reads a slate it may open as Mermaid, in the format it asks for', async (t) => {
  const call = await serve(t, world.build(), world.authenticate)
  const { token } = await world.mint(['slates:read'])
  const got = await call('/api/v1/slates/demo/mermaid', { token })
  assert.equal(got.status, 200)
  assert.equal(got.body.format, 'flowchart')
  assert.equal(got.body.shareId, 'demo')
  assert.equal(got.body.revision, 0)
  assert.equal(got.body.markdown, '```mermaid\n' + got.body.mermaid + '\n```\n')
  assert.equal(got.body.publicUrl, null, 'a private slate has no public address')
  const read = await mermaidStructure(got.body.mermaid)
  assert.deepEqual(read.nodes.map((n) => n.text).sort(), ['Plan', 'Ship "it"'])
  assert.deepEqual(read.edges.map((e) => [e.from, e.to, e.text]), [['a', 'b', 'then']])
  const mind = await call('/api/v1/slates/demo/mermaid?format=mindmap', { token })
  assert.equal(mind.body.format, 'mindmap')
  const gantt = await call('/api/v1/slates/demo/mermaid?format=gantt', { token })
  assert.equal(gantt.status, 422)
  assert.equal(gantt.body.error.code, 'mermaid_unavailable')
  const plan = await call('/api/v1/slates/plan/mermaid?format=gantt&start=2026-12-01', { token })
  assert.equal(plan.status, 200)
  assert.match(plan.body.mermaid, /^gantt\n/)
  const bad = await call('/api/v1/slates/demo/mermaid?format=sequence', { token })
  assert.equal(bad.status, 400)
})

test('a public slate reads as Mermaid without a token; a private one does not', async (t) => {
  const call = await serve(t, world.build(), world.authenticate)
  const open = await call('/api/v1/slates/open/mermaid')
  assert.equal(open.status, 200)
  assert.equal(open.body.publicUrl, 'https://app.example/slates/open.mmd')
  const hidden = await call('/api/v1/slates/demo/mermaid')
  assert.equal(hidden.status, 401)
  // Someone invited to read may export; a stranger's token may not.
  const reader = await world.mint(['slates:read'], 'reader')
  assert.equal((await call('/api/v1/slates/demo/mermaid', { token: reader.token })).status, 200)
})

async function serveFiles(t, registry) {
  const app = express()
  mountMermaidFiles(app, registry)
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const base = `http://127.0.0.1:${server.address().port}`
  return async (path, headers = {}) => {
    const response = await fetch(base + path, { headers })
    return { status: response.status, headers: response.headers, text: await response.text() }
  }
}

test('a public slate has a stable plain-text address: /slates/<id>.mmd and .md', async (t) => {
  const registry = world.build()
  const get = await serveFiles(t, registry)
  const mmd = await get('/slates/open.mmd')
  assert.equal(mmd.status, 200)
  assert.equal(mmd.headers.get('content-type'), 'text/plain; charset=utf-8')
  assert.equal(mmd.headers.get('x-content-type-options'), 'nosniff')
  assert.match(mmd.text, /^---\ntitle: "Open map"\n---\nflowchart/)
  assert.match(mmd.text, /x\["Public idea"\]/)
  const md = await get('/slates/open.md')
  assert.equal(md.headers.get('content-type'), 'text/markdown; charset=utf-8')
  assert.equal(md.text, '```mermaid\n' + mmd.text.replace(/\n$/, '') + '\n```\n')
  assert.match((await get('/slates/open.mmd?format=mindmap')).text, /^mindmap\n/)
  // A private slate, or none, is not found, and says nothing more; a token is never read here.
  for (const path of ['/slates/demo.mmd', '/slates/nope.mmd']) {
    const missing = await get(path, { authorization: 'Bearer anything' })
    assert.equal(missing.status, 404)
    assert.equal(missing.text, 'Not found. Only a public slate has a Mermaid address.\n')
  }
  // Anything else under /slates is the app's own page.
  assert.equal((await get('/slates/open')).status, 404)
})

test('a slate past the Mermaid limits is answered in plain words on every door', async (t) => {
  const many = (n, linesEach = 0) => Array.from({ length: n }, (_, i) => ({
    ...note(`n${i}`, `Note ${i}`, (i % 100) * 200, Math.floor(i / 100) * 100),
    relationships: { associations: Array.from({ length: linesEach }, (_, k) => ({ id: `l${i}-${k}`, parentId: `n${i}`, childId: `n${(i + k + 1) % n}` })) },
  }))
  const big = world.byShareId('open')
  big.nodes = many(2001)
  const call = await serve(t, world.build(), world.authenticate)
  const api = await call('/api/v1/slates/open/mermaid')
  assert.equal(api.status, 422)
  assert.equal(api.body.error.code, 'too_many_notes')
  assert.equal(api.body.error.message, TOO_MANY_FOR_MERMAID)
  assert.equal(TOO_MANY_FOR_MERMAID, 'This slate is too large to write as Mermaid: more than 2,000 notes or 10,000 lines, too many of both at once, or nested too deeply.')
  const get = await serveFiles(t, world.build())
  for (const path of ['/slates/open.mmd', '/slates/open.md', '/slates/open.mmd?format=mindmap']) {
    const file = await get(path)
    assert.equal(file.status, 422)
    assert.equal(file.text, `${TOO_MANY_FOR_MERMAID}\n`)
  }
  // A file export as Mermaid says the same.
  assert.throws(() => diagramFile(big, 'mermaid'), (error) => error.status === 422 && error.code === 'too_many_notes')
  // Lines count too: past 10,000 of them, or notes times lines past 3,000,000; a line kept by both its notes counts once.
  const refused = (nodes) => { try { guardedMermaid({ nodes }, () => 'written'); return false } catch (error) { return error.code === 'too_many_notes' } }
  assert.equal(refused(many(100, 101)), true)
  assert.equal(refused(many(100, 100)), false)
  assert.equal(refused(many(1000, 4)), true)
  assert.equal(refused(many(1000, 3)), false)
  const twice = many(2, 1)
  twice[1].relationships.associations.push({ ...twice[0].relationships.associations[0] })
  assert.deepEqual(mermaidSize({ nodes: twice }), { notes: 2, lines: 2 })
  // A stack overflow while writing ends as the same answer, never a server error; other errors are as they were.
  assert.throws(() => guardedMermaid({ nodes: [] }, () => { const deep = () => deep(); deep() }), (error) => error.code === 'too_many_notes' && error.message === TOO_MANY_FOR_MERMAID)
  assert.throws(() => guardedMermaid({ nodes: [] }, () => { throw new Error('other') }), /other/)
  // 2,000 notes are still written.
  big.nodes = many(2000)
  big.revision = 1
  const fine = await call('/api/v1/slates/open/mermaid')
  assert.equal(fine.status, 200)
  assert.equal(fine.body.notes, 2000)
})

test('Mermaid answers are kept briefly, within a size, and each caller gets its own copy', () => {
  let writes = 0
  const make = () => ({ mermaid: `flowchart LR ${(writes += 1)}`, warnings: [] })
  assert.equal(rememberedMermaid('v1|a', make, 1000).mermaid, 'flowchart LR 1')
  const again = rememberedMermaid('v1|a', make, 20_000)
  assert.equal(again.mermaid, 'flowchart LR 1')
  again.warnings.push('changed by a caller')
  again.mermaid = 'changed'
  assert.deepEqual(rememberedMermaid('v1|a', make, 20_001), { mermaid: 'flowchart LR 1', warnings: [] })
  assert.equal(rememberedMermaid('v2|a', make, 20_000).mermaid, 'flowchart LR 2')
  assert.equal(rememberedMermaid('v1|a', make, 31_001).mermaid, 'flowchart LR 3')
  // a refusal is kept too; any other failure is not
  let refusals = 0
  const refuse = () => { refusals += 1; throw Object.assign(new Error('too many'), { code: 'too_many_notes' }) }
  assert.throws(() => rememberedMermaid('v3', refuse, 31_002), /too many/)
  assert.throws(() => rememberedMermaid('v3', refuse, 31_003), /too many/)
  assert.equal(refusals, 1)
  let failures = 0
  const fail = () => { failures += 1; throw new Error('boom') }
  assert.throws(() => rememberedMermaid('v4', fail, 31_004), /boom/)
  assert.throws(() => rememberedMermaid('v4', fail, 31_005), /boom/)
  assert.equal(failures, 2)
  // an answer past KEEP.one is never kept; all of them together stay within KEEP.all, the oldest out first
  let large = 0
  const huge = () => ({ mermaid: 'x'.repeat(KEEP.one + 1), n: (large += 1) })
  rememberedMermaid('huge', huge, 40_000)
  rememberedMermaid('huge', huge, 40_001)
  assert.equal(large, 2)
  const half = (i) => () => ({ mermaid: `${i}`.padEnd(KEEP.one - 10, '.') })
  for (let i = 0; i < 40; i += 1) rememberedMermaid(`part${i}`, half(i), 50_000 + i)
  const { size, entries } = keptMermaid()
  assert.ok(size <= KEEP.all, `${size} kept`)
  assert.ok(entries <= Math.floor(KEEP.all / (KEEP.one - 10)))
  let remade = 0
  rememberedMermaid('part0', () => { remade += 1; return { mermaid: 'again' } }, 50_100)
  assert.equal(remade, 1, 'the oldest left first')
  // expired answers leave when another is kept
  rememberedMermaid('late', () => ({ mermaid: 'late' }), 50_000 + KEEP.ms + 200)
  assert.equal(keptMermaid().entries, 1)
  // a slate's version: its id and address, revision, last save and note count
  const v = slateVersion({ _id: 's', shareId: 'one', revision: 3, lastSaved: 9, nodes: [{}, {}] })
  assert.equal(v, 's|one|3|9|2')
  assert.notEqual(slateVersion({ shareId: 'two', revision: 3, lastSaved: 9, nodes: [{}, {}] }), slateVersion({ shareId: 'one', revision: 3, lastSaved: 9, nodes: [{}, {}] }))
})

test('a kept answer is one person\'s or one token\'s: what a slate shows may differ from person to person', async () => {
  // this slate as each of them has it: the same version, one note of it only for its owner's eyes
  const { authorizeTokenForSlate } = world.deps
  world.deps.authorizeTokenForSlate = async (token, ...rest) => {
    const found = { ...await authorizeTokenForSlate(token, ...rest) }
    if (token.userId !== 'owner') found.slate = { ...found.slate, nodes: found.slate.nodes.map((n, i) => (i ? n : { ...n, options: { ...n.options, text: 'Hidden for now' } })) }
    return found
  }
  const registry = world.build()
  const first = world.demo.nodes[0].options.text
  const read = async (userId) => (await registry.run(person(userId), 'slates.exportMermaid', { shareId: 'demo' })).body.mermaid
  const mine = await read('owner')
  assert.ok(mine.includes(first))
  const theirs = await read('reader')
  assert.ok(theirs.includes('Hidden for now') && !theirs.includes(first), theirs)
  assert.equal(await read('owner'), mine)
})

// ─── Import ────────────────────────────────────────────────────────────

const flow = 'flowchart LR\n  s1["First"] --> s2(["Second"])\n  s2 -.->|"maybe"| s3{"Third?"}\n  subgraph team["Team"]\n    s3\n  end'

test('import adds real notes and lines beside what a slate holds, and open canvases draw it', async (t) => {
  const call = await serve(t, world.build(), world.authenticate)
  const { token } = await world.mint()
  const preview = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { shareId: 'demo', mermaid: flow, mode: 'preview' } })
  assert.equal(preview.status, 200)
  assert.equal(preview.body.mode, 'preview')
  assert.deepEqual([preview.body.notes, preview.body.frames, preview.body.lines], [3, 1, 2])
  assert.equal(world.demo.nodes.length, 2, 'a preview saves nothing')
  assert.equal(world.runs.length, 0)

  const saved = await call('/api/v1/slates/mermaid', { token, key: 'import-1', method: 'POST', body: { shareId: 'demo', mermaid: flow } })
  assert.equal(saved.status, 201)
  assert.equal(saved.body.mode, 'save')
  assert.equal(saved.body.kind, 'flowchart')
  assert.equal(saved.body.revision, 1, 'one save')
  assert.equal(saved.body.url, 'https://app.example/canvas/demo')
  assert.deepEqual(saved.body.created, ['team', 's1', 's2', 's3'])
  const ids = world.demo.nodes.map((n) => n.options.id)
  assert.deepEqual(ids, ['a', 'b', 'team', 's1', 's2', 's3'])
  const byId = Object.fromEntries(world.demo.nodes.map((n) => [n.options.id, n.options]))
  assert.equal(byId.s2.shape, 'ellipse')
  assert.equal(byId.s3.shape, 'diamond')
  assert.equal(byId.team.text, 'Team')
  assert.ok(byId.s1.xPos > 480, 'to the right of the slate\'s own notes')
  // The new notes take after the slate's last note, as a note a person adds does.
  assert.equal(byId.s1.backgroundColor, '#e2f0d9')
  assert.equal(byId.s1.borderColor, '#38761d')
  const line = world.demo.nodes.flatMap((n) => n.relationships.associations).find((a) => a.parentId === 's2')
  assert.equal(line.label, 'maybe')
  assert.equal(line.lineDash, 'dotted')
  // The run is what open canvases replay (SlateOperationListener): the same plan, as saved.
  assert.equal(world.runs.length, 1)
  assert.equal(world.runs[0].slateShareId, 'demo')
  assert.equal(world.runs[0].idempotencyKey, 'import-1')
  assert.equal(world.runs[0].plan.operations.length, 6)
  // Exported again, it reads as it was written.
  const back = await call('/api/v1/slates/demo/mermaid', { token })
  const read = await mermaidStructure(back.body.mermaid)
  assert.deepEqual(read.subgraphs.map((s) => [s.id, s.title, s.nodes]), [['team', 'Team', ['s3']]])
  // The same key and body replay; the slate does not change again.
  const again = await call('/api/v1/slates/mermaid', { token, key: 'import-1', method: 'POST', body: { shareId: 'demo', mermaid: flow } })
  assert.equal(again.status, 200)
  assert.equal(world.demo.nodes.length, 6)
})

test('Add to this slate takes after a note made without a font (the engine default stack), never refused', async (t) => {
  // A note made through the API or MCP has no font; the canvas draws and saves it with the engine's default stack.
  assert.equal(DEFAULT_NOTE_STYLE.fontFamily, 'Arial, sans-serif')
  world.demo.nodes.at(-1).options.fontFamily = DEFAULT_NOTE_STYLE.fontFamily
  const call = await serve(t, world.build(), world.authenticate)
  const { token } = await world.mint()
  const preview = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { shareId: 'demo', mermaid: flow, mode: 'preview' } })
  assert.equal(preview.status, 200, JSON.stringify(preview.body))
  const saved = await call('/api/v1/slates/mermaid', { token, key: 'default-font', method: 'POST', body: { shareId: 'demo', mermaid: flow } })
  assert.equal(saved.status, 201, JSON.stringify(saved.body))
  const byId = Object.fromEntries(world.demo.nodes.map((n) => [n.options.id, n.options]))
  // The new notes take the font the last note is drawn in, as the operations name it.
  for (const id of ['s1', 's2', 's3']) assert.equal(byId[id].fontFamily, 'Arial', id)
  assert.equal(byId.s1.backgroundColor, '#e2f0d9', 'still in the last note\'s colours')
  // A font this instance does not offer is left out (the default), not a refusal.
  world.demo.nodes.at(-1).options.fontFamily = 'Comic Papyrus, cursive'
  const other = await call('/api/v1/slates/mermaid', { token, key: 'other-font', method: 'POST', body: { shareId: 'demo', mermaid: 'flowchart LR\n  t1["Next"]' } })
  assert.equal(other.status, 201, JSON.stringify(other.body))
  assert.equal(world.demo.nodes.find((n) => n.options.text === 'Next').options.fontFamily, 'Manrope')
})

test('a large import is saved once and replayed on open canvases in plans of at most 50 operations', async (t) => {
  const call = await serve(t, world.build(), world.authenticate)
  const { token } = await world.mint()
  const lines = ['flowchart TD']
  for (let k = 0; k < 60; k += 1) lines.push(`  n${k} --> n${k + 1}`)
  const saved = await call('/api/v1/slates/mermaid', { token, key: 'big', method: 'POST', body: { shareId: 'demo', mermaid: lines.join('\n') } })
  assert.equal(saved.status, 201)
  assert.equal(saved.body.notes, 61)
  assert.equal(world.demo.revision, 1)
  assert.equal(world.runs.length, 3)
  assert.ok(world.runs.every((run) => run.plan.operations.length <= 50))
  assert.deepEqual(world.runs.map((run) => run.idempotencyKey), ['big', null, null], 'the key names the first run only')
  assert.deepEqual(world.runs.map((run) => run.createdAt), [3000, 3001, 3002], 'in order')
  // Replaying the runs in order on the slate as it was gives the slate as saved.
  let replay = { options: {}, nodes: makeWorld().demo.nodes }
  for (const run of world.runs) replay = applyPlanToJSON(replay, run.plan, { replay: true }).slate
  assert.deepEqual(replay.nodes.map((n) => n.options.id), world.demo.nodes.map((n) => n.options.id))
})

test('a large diagram is laid out beside the app, a small one in it: the same notes and lines are saved', async () => {
  const text = 'flowchart LR\n' + Array.from({ length: 90 }, (_, i) => `n${i % 60}[Note ${i % 60}] --> n${(i * 7 + 1) % 60}`).join('\n')
  const drawn = async (mermaid, shareId) => {
    const registry = world.build()
    const { body } = await registry.run(person('owner'), 'slates.importMermaid', { mermaid, ...(shareId && { shareId }) })
    return body
  }
  const jobs = []
  const bundle = readFileSync(new URL('../web/app/private/apart/diagrams.cjs', import.meta.url), 'utf8')
  const lay = createDiagramReader({ program: async () => bundle })
  const nodesOf = (body) => structuredClone(world.byShareId(body.shareId).nodes)
  const here = nodesOf(await drawn(text))
  world.deps.layOutDiagram = async (job, options) => {
    jobs.push([job.source.mermaid.length, options.person])
    return lay(job, options)
  }
  assert.deepEqual(nodesOf(await drawn(text)), here)
  assert.deepEqual(jobs, [[text.length, 'owner']])
  await drawn('flowchart LR\na-->b', 'demo')
  assert.equal(jobs.length, 1)
  await drawn(text, 'demo')
  assert.equal(jobs.length, 2)
  // a plan's tasks and what each follows count as notes and lines do
  const plan = 'gantt\n' + Array.from({ length: 70 }, (_, i) => `Task ${i} : t${i}, ${i ? `after t${i - 1}` : '2026-01-01'}, 3d`).join('\n')
  assert.equal((await drawn(plan)).kind, 'gantt')
  assert.deepEqual(jobs.at(-1), [plan.length, 'owner'])
  world.deps.layOutDiagram = async () => { throw new ReadingError('reading_busy', 503, 'This diagram could not be laid out right now. Try again in a few minutes.') }
  await assert.rejects(drawn(text), { status: 503, code: 'reading_busy', message: /^This diagram could not/ })
})

test('import with no slate makes a new private slate of the caller\'s; a mind map is a mind-map slate', async (t) => {
  const call = await serve(t, world.build(), world.authenticate)
  const { token } = await world.mint()
  const made = await call('/api/v1/slates/mermaid', {
    token, key: 'new-1', method: 'POST',
    body: { mermaid: 'mindmap\n  root((Launch))\n    A\n    B', name: 'Ideas' },
  })
  assert.equal(made.status, 201)
  const row = world.byShareId(made.body.shareId)
  assert.equal(row.userId, 'owner')
  assert.equal(row.options.name, 'Ideas')
  assert.equal(row.options.isPrivate, true)
  assert.equal(row.options.mindMapMode, true)
  assert.equal(row.nodes.length, 3)
  // Restated (what an agent draws, 2026-12-28): each branch of an agent's mind map has a color of its own, strong enough for
  // white words. The rest of the look is the first note's a person adds there, and so is the color where a map says one itself.
  assert.deepEqual(row.nodes.map((n) => n.options.backgroundColor), ['#22282b', '#1f7a4d', '#1f5fbf'])
  assert.ok(row.nodes.every((n) => n.options.foregroundColor === '#ffffff'), row.nodes.map((n) => n.options.foregroundColor).join(' '))
  const own = await call('/api/v1/slates/mermaid', { token, key: 'new-3', method: 'POST', body: { mermaid: 'flowchart TD\n  A[One] --> B[Two]\n  style A fill:#123456', name: 'Own' } })
  assert.deepEqual(world.byShareId(own.body.shareId).nodes.map((n) => n.options.backgroundColor), ['#123456', NOTE_STYLE.backgroundColor])
  assert.equal(made.body.url, `https://app.example/canvas/${made.body.shareId}`)
  assert.equal(made.body.kind, 'mindmap')
  // The front matter title names a slate when no name is given.
  const titled = await call('/api/v1/slates/mermaid', { token, key: 'new-2', method: 'POST', body: { mermaid: '---\ntitle: From README\n---\nflowchart TD\n  A --> B' } })
  assert.equal(world.byShareId(titled.body.shareId).options.name, 'From README')
})

test('another kind of diagram is refused with a plain reason and nothing changes; a mistake names its line', async (t) => {
  const call = await serve(t, world.build(), world.authenticate)
  const { token } = await world.mint()
  const seq = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { shareId: 'demo', mermaid: 'sequenceDiagram\n  A->>B: hi' } })
  assert.equal(seq.status, 422)
  assert.equal(seq.body.error.code, 'mermaid_unsupported')
  assert.match(seq.body.error.message, /sequence diagram/)
  const broken = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { shareId: 'demo', mermaid: 'flowchart TD\n  A --> B\n  C["open' } })
  assert.equal(broken.status, 400)
  assert.equal(broken.body.error.code, 'mermaid_invalid')
  assert.equal(broken.body.error.details.line, 3)
  assert.equal(world.demo.nodes.length, 2)
  assert.equal(world.slates.length, 4)
})

test('a name given twice in a new kind is a mistake naming its line (400), never a server error', async (t) => {
  const call = await serve(t, world.build(), world.authenticate)
  const { token } = await world.mint()
  const before = world.demo.nodes.length
  for (const [mermaid, line] of [
    ['C4Context\n  Boundary(b, "B") {\n    System(s, "S")\n  }\n  Boundary(b, "Again") {\n    System(t, "T")\n  }', 5],
    ['C4Context\n  Boundary(x, "X") {\n    System(x, "S")\n  }', 3],
    ['architecture-beta\n  group g(cloud)[G]\n  service g(server)[S]', 3],
  ]) {
    for (const body of [{ shareId: 'demo', mermaid }, { mermaid }]) {
      const res = await call('/api/v1/slates/mermaid', { token, method: 'POST', body })
      assert.equal(res.status, 400, JSON.stringify(res.body))
      assert.equal(res.body.error.code, 'mermaid_invalid')
      assert.equal(res.body.error.details.line, line)
      assert.match(res.body.error.message, /already names/)
    }
  }
  // A namespace written twice is one namespace, drawn.
  const twice = await call('/api/v1/slates/mermaid', { token, key: 'namespace-twice', method: 'POST', body: { shareId: 'demo', mermaid: 'classDiagram\n  namespace N {\n    class A\n  }\n  namespace N {\n    class B\n  }' } })
  assert.equal(twice.status, 201, JSON.stringify(twice.body))
  assert.equal(twice.body.frames, 1)
  assert.equal(world.demo.nodes.length, before + twice.body.created.length)
})

test('an import too large for a slate is refused early with a plain reason (422), never a server error', async (t) => {
  const call = await serve(t, world.build(), world.authenticate)
  const { token } = await world.mint()
  const side = (p) => Array.from({ length: 1000 }, (_, k) => `${p}${k}`).join('&')
  const pairs = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { shareId: 'demo', mermaid: `flowchart TD\n${side('a')}-->${side('b')}` } })
  assert.equal(pairs.status, 422)
  assert.equal(pairs.body.error.code, 'mermaid_too_large')
  const nested = Array.from({ length: 60 }, (_, k) => `subgraph s${k}`).join('\n') + '\nx\n' + 'end\n'.repeat(60)
  const deep = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { mermaid: `flowchart TD\n${nested}`, mode: 'preview' } })
  assert.equal(deep.status, 422)
  assert.equal(deep.body.error.code, 'mermaid_too_large')
  // Too much for one frame: found only when laid out, refused the same way.
  const crowd = Array.from({ length: 400 }, (_, k) => `    p${k}["${'a long label that wraps '.repeat(6)}"]`).join('\n')
  const frame = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { shareId: 'demo', mermaid: `flowchart TD\n  subgraph Crowd["Everyone"]\n${crowd}\n  end` } })
  assert.equal(frame.status, 422)
  assert.equal(frame.body.error.code, 'mermaid_too_large')
  assert.match(frame.body.error.message, /Everyone/)
  assert.equal(world.demo.nodes.length, 2)
})

test('who may import: an editor; never a reader, a guest without a slate, or a token without write', async (t) => {
  const registry = world.build()
  const call = await serve(t, registry, world.authenticate)
  const readerToken = await world.mint(['slates:read', 'slates:write'], 'reader')
  const denied = await call('/api/v1/slates/mermaid', { token: readerToken.token, method: 'POST', body: { shareId: 'demo', mermaid: flow } })
  assert.equal(denied.status, 403)
  const readOnly = await world.mint(['slates:read'])
  assert.equal((await call('/api/v1/slates/mermaid', { token: readOnly.token, method: 'POST', body: { shareId: 'demo', mermaid: flow } })).body.error.code, 'insufficient_scope')
  // The app's own call (a Meteor method, a signed-in person) goes through the same action.
  const mine = await registry.run(person('owner'), 'slates.importMermaid', { shareId: 'demo', mermaid: flow })
  assert.equal(mine.status, 201)
  assert.equal(world.runs.at(-1).tokenId, null)
  await assert.rejects(registry.run(person('reader'), 'slates.importMermaid', { shareId: 'demo', mermaid: flow }), (e) => e.status === 404)
  await assert.rejects(registry.run(person('guest'), 'slates.importMermaid', { mermaid: flow }), (e) => e.code === 'registration_required')
})

// slates.importMermaid as a guest's page calls it: the Meteor method, signed in as the guest.
function guestImport() {
  const registry = world.build()
  const methods = ddpMethodsFor(registry, registry.list(), {
    makeError: (code, message) => Object.assign(new Error(message), { code }), loadUser: world.deps.loadUser, scopes: API_TOKEN_SCOPES,
  })
  return (input) => methods['slates.importMermaid'].call({ userId: 'guest', connection: { clientAddress: '192.0.2.1' } }, input)
}

// A guest's page says "Adding it to this slate works as you are": asked as the page asks, through the Meteor method.
test('a guest adds a diagram to a slate they may edit; a slate of its own still needs an account', async () => {
  const asGuest = guestImport()
  const refused = (input, code) => assert.rejects(asGuest(input), (e) => e.code === code, JSON.stringify(input))
  const drawnOn = (row) => world.byShareId(row).nodes.length
  for (const shareId of ['mine', 'boards']) world.slates.push({ _id: `slate-${shareId}`, shareId, userId: 'guest', revision: 0, lastSaved: 1000, options: { name: 'Mine', isPrivate: true }, nodes: [] })

  const made = await asGuest({ shareId: 'mine', mermaid: flow })
  assert.equal(made.shareId, 'mine')
  assert.ok(made.notes > 0)
  assert.equal(drawnOn('mine'), made.notes + made.frames)
  assert.deepEqual([world.runs.at(-1).userId, world.runs.at(-1).tokenId], ['guest', null])
  assert.equal((await asGuest({ shareId: 'boards', mermaid: KIND_CASES.kanban })).board.component, 'team-board')

  // Someone else's slate: only once they were let in to edit it.
  await refused({ shareId: 'demo', mermaid: flow }, 'not_found')
  await refused({ shareId: 'open', mermaid: flow }, 'not_found')
  assert.equal(drawnOn('demo'), 2)
  world.grants.docs.push({ slateId: 'slate-1', type: 'private', userId: 'guest', slateAccessPermissionId: 'EDIT' })
  await asGuest({ shareId: 'demo', mermaid: flow })
  assert.ok(drawnOn('demo') > 2)

  // A failed import leaves nothing on the slate, and nothing for an open canvas to replay.
  const kept = JSON.stringify(world.byShareId('mine')), runs = world.runs.length
  await assert.rejects(asGuest({ shareId: 'mine', mermaid: 'flowchart LR\n  a[[[' }))
  const { save } = world.deps.saveCore
  world.deps.saveCore.save = async () => { throw Object.assign(new Error('changed'), { code: 'slate_changed' }) }
  for (const mermaid of [flow, KIND_CASES.kanban]) await refused({ shareId: 'mine', mermaid }, 'slate_changed')
  world.deps.saveCore.save = save
  assert.deepEqual([JSON.stringify(world.byShareId('mine')), world.runs.length], [kept, runs])

  const before = world.slates.length
  for (const more of [{}, { mode: 'preview' }, { projectId: 'p1' }]) await refused({ mermaid: flow, ...more }, 'registration_required')
  await refused({ mermaid: KIND_CASES.kanban }, 'registration_required')
  await refused({ outline: 'Trip\n  Pack' }, 'registration_required')
  assert.equal(world.slates.length, before)
})

test('a guest reads a diagram back onto a slate they may edit, and takes nothing off any other', async () => {
  const asGuest = guestImport()
  const base = 'flowchart LR\n  a["Plan"]\n  b["Go"]', mermaid = 'flowchart LR\n  a["Plan it"]'
  world.slates.push({ _id: 'slate-mine', shareId: 'mine', userId: 'guest', revision: 0, lastSaved: 1000, options: { name: 'Mine', isPrivate: true },
    nodes: [note('a', 'Plan', 0, 0), note('b', 'Go', 300, 0), note('own', 'Not in the diagram', 0, 300)] })
  const synced = await asGuest({ shareId: 'mine', mermaid, base, sync: true })
  assert.deepEqual([synced.updated, synced.deleted, synced.created], [['a'], ['b'], []])
  assert.deepEqual(world.byShareId('mine').nodes.map((n) => [n.options.id, n.options.text]), [['a', 'Plan it'], ['own', 'Not in the diagram']])

  const kept = JSON.stringify([world.demo, world.open]), runs = world.runs.length
  world.grants.docs.push({ slateId: 'slate-1', type: 'private', userId: 'guest', slateAccessPermissionId: 'READ' })
  for (const shareId of ['demo', 'open']) await assert.rejects(asGuest({ shareId, mermaid, base, sync: true }), (e) => e.code === 'not_found', shareId)
  assert.deepEqual([JSON.stringify([world.demo, world.open]), world.runs.length], [kept, runs])
})

test('a workshop slate takes an import beside its lanes; a slate that keeps its own drawing refuses one', async (t) => {
  const call = await serve(t, world.build(), world.authenticate)
  const { token } = await world.mint()
  // The canvas draws the workshop's lanes and cards as lane-* and card-* notes: an import named so takes other ids.
  const saved = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { shareId: 'plan', mermaid: 'flowchart TD\n  lane-now --> card-one' } })
  assert.equal(saved.status, 201)
  const ids = world.byShareId('plan').nodes.map((n) => n.options.id)
  assert.deepEqual(ids, ['own', 'lane-now_2', 'card-one_2'])
  const gallery = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { shareId: 'gallery', mermaid: flow } })
  assert.equal(gallery.status, 400)
  assert.equal(gallery.body.error.code, 'invalid_operation_plan')
})

// ─── Canonical export and sync import (a repository keeps the diagram) ──

test('canonical export reads back with sync: a relabel and a new line change only those, nothing moves', async (t) => {
  const call = await serve(t, world.build(), world.authenticate)
  const { token } = await world.mint()
  const out = await call('/api/v1/slates/demo/mermaid?canonical=true', { token })
  assert.equal(out.status, 200)
  assert.equal(out.body.canonical, true)
  assert.match(out.body.mermaid, /^%% slatebox:demo rev:0 hash:[0-9a-f]{16}\n/)
  assert.match(out.body.mermaid, /\n {2}a\["Plan"\]\n {2}b\["Ship #quot;it#quot;"\]\n {2}a -->\|"then"\| b\n/)
  const before = world.demo.nodes.map((n) => [n.options.id, n.options.xPos, n.options.yPos])
  const edited = out.body.mermaid.replace('"Plan"', '"Plan it"') + '  b --> a\n'
  const same = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { shareId: 'demo', mermaid: out.body.mermaid, sync: true, base: out.body.mermaid } })
  assert.equal(same.status, 200, 'the same diagram is no change and no save')
  assert.equal(world.demo.revision, 0)
  const synced = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { shareId: 'demo', mermaid: edited, sync: true, base: out.body.mermaid } })
  assert.equal(synced.status, 201)
  assert.deepEqual(synced.body.updated, ['a'])
  assert.deepEqual(synced.body.created, [])
  assert.equal(synced.body.lines, 1)
  assert.equal(world.demo.nodes.find((n) => n.options.id === 'a').options.text, 'Plan it')
  assert.deepEqual(world.demo.nodes.map((n) => [n.options.id, n.options.xPos, n.options.yPos]), before)
  assert.equal(world.runs.at(-1).plan.operations.length, 2, 'open canvases replay the two changes')
  const dropped = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { shareId: 'demo', mermaid: 'flowchart LR\n  a["Plan it"]\n', sync: true, base: edited } })
  assert.deepEqual(dropped.body.deleted, ['b'])
  const refused = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { mermaid: edited, sync: true } })
  assert.equal(refused.status, 400)
})

// ─── An outline instead of Mermaid (slates.importMermaid outline, the Zapier Create Slate step) ───

test('an outline makes a mind-map slate, each item\'s words exactly as written', async (t) => {
  const call = await serve(t, world.build(), world.authenticate)
  const { token } = await world.mint()
  const outline = '# Launch (Q3)\n- Pricing ["draft"]\n  - Tiers & seats\n- Docs\n## Risks\n1. Late [vendor] contract'
  const made = await call('/api/v1/slates/mermaid', { token, key: 'outline-1', method: 'POST', body: { outline, name: 'Launch plan' } })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  assert.equal(made.body.kind, 'mindmap')
  assert.match(made.body.message, /^Drew the outline as a mind map: 6 notes, 5 lines/)
  const row = world.byShareId(made.body.shareId)
  assert.equal(row.options.name, 'Launch plan')
  assert.equal(row.options.mindMapMode, true)
  const texts = row.nodes.map((n) => n.options.text)
  assert.deepEqual(texts.sort(), ['Docs', 'Late [vendor] contract', 'Launch (Q3)', 'Pricing ["draft"]', 'Risks', 'Tiers & seats'].sort())
  // Into an existing slate, beside what it holds.
  const beside = await call('/api/v1/slates/mermaid', { token, key: 'outline-2', method: 'POST', body: { shareId: 'demo', outline: 'One\nTwo' } })
  assert.equal(beside.status, 201)
  assert.equal(world.demo.nodes.length, 2 + 3, 'two items around the central idea "Outline"')
  assert.ok(world.demo.nodes.some((n) => n.options.text === 'Outline'))
})

test('an outline: exactly one of mermaid and outline, never with sync; empty is 400, too large is 422', async (t) => {
  const call = await serve(t, world.build(), world.authenticate)
  const { token } = await world.mint()
  const both = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { mermaid: 'mindmap\n  A', outline: 'A' } })
  assert.equal(both.status, 400)
  assert.equal(both.body.error.code, 'invalid_request')
  const neither = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { name: 'x' } })
  assert.equal(neither.status, 400)
  const synced = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { shareId: 'demo', outline: 'A', sync: true } })
  assert.equal(synced.status, 400)
  const blank = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { outline: '  \n\t\n' } })
  assert.equal(blank.status, 400)
  assert.equal(blank.body.error.code, 'mermaid_invalid')
  const long = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { outline: 'x'.repeat(20001) } })
  assert.equal(long.status, 422)
  assert.equal(long.body.error.code, 'mermaid_too_large')
  const many = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { outline: Array.from({ length: 1001 }, (_, k) => `i${k}`).join('\n') } })
  assert.equal(many.status, 422)
  assert.equal(many.body.error.code, 'mermaid_too_large')
  const preview = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { outline: 'Root\n  Child', mode: 'preview' } })
  assert.equal(preview.status, 200)
  assert.equal(preview.body.notes, 2)
  assert.equal(world.slates.length, 4, 'nothing was saved')
})

// ─── Every kind (W1.2): class, state, ER, C4, architecture, kanban, quadrant ──

test('a token draws a class, state, ER, C4 or architecture diagram beside what a slate holds', async (t) => {
  const call = await serve(t, world.build(), world.authenticate)
  const { token } = await world.mint()
  let notes = world.demo.nodes.length
  for (const kind of ['class', 'state', 'er', 'c4', 'architecture']) {
    const saved = await call('/api/v1/slates/mermaid', { token, key: `kind-${kind}`, method: 'POST', body: { shareId: 'demo', mermaid: KIND_CASES[kind] } })
    assert.equal(saved.status, 201, JSON.stringify(saved.body))
    assert.equal(saved.body.kind, kind)
    assert.match(saved.body.message, new RegExp(`^Imported a Mermaid (class|state|ER|C4|architecture) diagram: `))
    assert.equal(world.demo.nodes.length, notes + saved.body.created.length, kind)
    notes = world.demo.nodes.length
  }
  // The new notes keep their kind's look: a C4 database is drawn with Living architecture's cylinder.
  assert.ok(world.demo.nodes.some((n) => n.options.text?.startsWith('Database\n[Postgres]') && JSON.stringify(n.options).includes('cylinder')))
})

test('a kanban becomes a team board on the slate, beside its notes; a quadrant chart an impact × effort board', async (t) => {
  const call = await serve(t, world.build(), world.authenticate)
  const { token } = await world.mint()
  const preview = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { shareId: 'demo', mermaid: KIND_CASES.kanban, mode: 'preview' } })
  assert.equal(preview.status, 200)
  assert.deepEqual(preview.body.board, { component: 'team-board', title: 'Sprint 12', lanes: 4, cards: 4 })
  assert.equal(world.demo.creative, undefined, 'a preview saves nothing')
  const saved = await call('/api/v1/slates/mermaid', { token, key: 'kanban-1', method: 'POST', body: { shareId: 'demo', mermaid: KIND_CASES.kanban } })
  assert.equal(saved.status, 201, JSON.stringify(saved.body))
  assert.equal(saved.body.kind, 'kanban')
  assert.equal(saved.body.board.boardId, 'main')
  assert.equal(saved.body.message, 'Imported a Mermaid kanban board as a team board: 4 lanes, 4 cards.')
  const board = world.demo.creative.model.workshop
  assert.equal(world.demo.creative.model.kind, 'workshop')
  assert.deepEqual(board.lanes.map((l) => l.label), ['To do', 'In progress', 'Review', 'Done'])
  assert.equal(board.cards.length, 4)
  assert.equal(world.demo.nodes.length, 2, 'the slate\'s own notes stay')
  assert.ok(world.demo.options.workshopOrigin.x > 300, 'the board sits beside the notes')
  // A second board goes beside the first; a replay of the same key changes nothing.
  const quad = await call('/api/v1/slates/mermaid', { token, key: 'quad-1', method: 'POST', body: { shareId: 'demo', mermaid: KIND_CASES.quadrant } })
  assert.equal(quad.status, 201, JSON.stringify(quad.body))
  assert.equal(quad.body.board.component, 'impact-effort')
  assert.notEqual(quad.body.board.boardId, 'main')
  assert.equal(world.demo.boards[quad.body.board.boardId].model.workshop.cards.length, 6)
  const again = await call('/api/v1/slates/mermaid', { token, key: 'quad-1', method: 'POST', body: { shareId: 'demo', mermaid: KIND_CASES.quadrant } })
  assert.equal(again.body.board.boardId, quad.body.board.boardId)
  assert.equal(Object.keys(world.demo.boards).length, 1)
})

test('a kanban with no slate makes a new private slate holding the board', async (t) => {
  const call = await serve(t, world.build(), world.authenticate)
  const { token } = await world.mint()
  const made = await call('/api/v1/slates/mermaid', { token, key: 'kanban-new', method: 'POST', body: { mermaid: KIND_CASES.kanban } })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const row = world.byShareId(made.body.shareId)
  assert.equal(row.userId, 'owner')
  assert.equal(row.options.isPrivate, true)
  assert.equal(row.options.name, 'Sprint 12')
  assert.equal(row.nativeCanvasDrawing, true)
  assert.equal(row.creative.model.workshop.cards.length, 4)
  assert.ok(Number.isFinite(row.options.workshopOrigin.x))
})

test('who may import a board or a new kind: an editor; never a reader or a token without write, and nothing changes', async (t) => {
  const registry = world.build()
  const call = await serve(t, registry, world.authenticate)
  const readerToken = await world.mint(['slates:read', 'slates:write'], 'reader')
  const readOnly = await world.mint(['slates:read'])
  for (const kind of ['kanban', 'quadrant', 'class', 'state', 'er', 'c4', 'architecture']) {
    const denied = await call('/api/v1/slates/mermaid', { token: readerToken.token, method: 'POST', body: { shareId: 'demo', mermaid: KIND_CASES[kind] } })
    assert.equal(denied.status, 403, kind)
    const scoped = await call('/api/v1/slates/mermaid', { token: readOnly.token, method: 'POST', body: { shareId: 'demo', mermaid: KIND_CASES[kind] } })
    assert.equal(scoped.body.error.code, 'insufficient_scope', kind)
    await assert.rejects(registry.run(person('reader'), 'slates.importMermaid', { shareId: 'demo', mermaid: KIND_CASES[kind] }), (e) => e.status === 404, kind)
  }
  await assert.rejects(registry.run(person('guest'), 'slates.importMermaid', { mermaid: KIND_CASES.kanban }), (e) => e.code === 'registration_required')
  assert.equal(world.demo.nodes.length, 2)
  assert.equal(world.demo.creative, undefined)
  assert.equal(world.slates.length, 4)
})

test('who may export as class, state or ER: anyone who may read the slate; never a stranger', async (t) => {
  const call = await serve(t, world.build(), world.authenticate)
  const reader = await world.mint(['slates:read'], 'reader')
  for (const format of ['class', 'state', 'er']) {
    const got = await call(`/api/v1/slates/demo/mermaid?format=${format}`, { token: reader.token })
    assert.equal(got.status, 200, format)
    assert.equal(got.body.format, format)
    assert.ok(got.body.formats.includes(format))
    assert.ok(await mermaidAccepts(got.body.mermaid), got.body.mermaid)
    assert.equal((await call(`/api/v1/slates/demo/mermaid?format=${format}`)).status, 401, 'a private slate needs a token')
  }
  world.users.docs.push({ _id: 'stranger' })
  const stranger = await world.mint(['slates:read'], 'stranger')
  const denied = await call('/api/v1/slates/demo/mermaid?format=class', { token: stranger.token })
  assert.ok([403, 404].includes(denied.status), String(denied.status))
  const open = await call('/api/v1/slates/open/mermaid?format=state')
  assert.equal(open.status, 200, 'a public slate reads as any kind without a token')
})

test('sync reads only a flowchart back; a board on a slate that keeps its own drawing is refused', async (t) => {
  const call = await serve(t, world.build(), world.authenticate)
  const { token } = await world.mint()
  const sync = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { shareId: 'demo', mermaid: KIND_CASES.class, sync: true } })
  assert.equal(sync.status, 422)
  assert.equal(sync.body.error.code, 'mermaid_unsupported')
  assert.match(sync.body.error.message, /class diagram/)
  const gallery = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { shareId: 'gallery', mermaid: KIND_CASES.kanban } })
  assert.equal(gallery.status, 400)
  assert.equal(world.byShareId('gallery').creative.model.kind, 'moon-gallery')
})
