// The diagram round trip, server side (slatebox-mcp connect: a coding agent's Mermaid drawn on the
// person's slate and updated in place). slates.importMermaid takes touched with sync: the notes the
// person changed on the slate since the last sync. Their text and shape win, and a note they deleted
// is not drawn again (listed in kept, with no line to it). touched without sync is refused.
// Run: node --test scripts/diagram-roundtrip-server.test.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { beforeEach, test } from 'node:test'
import { createSlateSaveCore } from '../web/app/server/slate-save-core.mjs'
import { createApiTokenService } from '../web/app/server/api-token-core.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { buildContract } from '../web/app/server/actions/contract.mjs'
import { createIdempotencyStore } from '../web/app/server/actions/idempotency.mjs'
import { principalFromToken } from '../web/app/server/actions/principal.mjs'
import { memoryDriverCollection, memoryMeteorCollection, serve } from './action-test-stores.mjs'

const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')

let world

function makeWorld() {
  const users = memoryMeteorCollection('user')
  users.docs.push({ _id: 'owner' })
  const tokens = memoryMeteorCollection('token')
  const slates = []
  const byShareId = (shareId) => slates.find((s) => s.shareId === shareId) ?? null
  const service = createApiTokenService({
    apiTokens: tokens,
    users,
    slates: { findOneAsync: async ({ shareId }) => byShareId(shareId) },
    slateAccess: memoryMeteorCollection('grant'),
    now: () => 5000,
  })
  const runs = []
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
        slates.push({ revision: 0, ...structuredClone(row) })
        return { insertedId: row._id }
      },
    },
    events: { insertOne: async () => {} },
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
      return { slate, canRead: owner, canEdit: owner }
    },
    loadUser: (userId) => users.findOneAsync({ _id: userId }),
    generateShareId: async () => `rt${(ids += 1)}`,
    newId: () => `id-${(ids += 1)}`,
    appOrigin: () => 'https://app.example',
  }
  const registry = createAppRegistry({ deps, now: () => 3000, idempotency: createIdempotencyStore({ collection: memoryDriverCollection(), now: () => 3000 }) })
  const authenticate = async (req) => principalFromToken(await service.authenticateApiRequest(req))
  const mint = () => service.createApiToken({ userId: 'owner', name: 'Agent', scopes: ['slates:read', 'slates:write'] })
  return { slates, byShareId, registry, authenticate, mint }
}

beforeEach(() => {
  world = makeWorld()
})

// What the agent wrote in its first turn, and the slate it became (node names kept as note ids).
const FIRST = `flowchart LR
  cart["Cart"]
  pay["Pay"]
  queue["Queue"]
  worker["Worker"]
  cart --> pay
  pay --> queue
  queue --> worker`

const note = (slate, id) => slate.nodes.find((n) => n.options.id === id)
const ids = (slate) => slate.nodes.map((n) => n.options.id).sort()
const lines = (slate) => slate.nodes.flatMap((n) => (n.relationships?.associations || []).filter((a) => a.parentId === n.options.id).map((a) => `${a.parentId}->${a.childId}`)).sort()

async function drawn(t) {
  const call = await serve(t, world.registry, world.authenticate)
  const { token } = await world.mint()
  const made = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { mermaid: FIRST, name: 'slatebox · checkout' } })
  assert.equal(made.status, 201, JSON.stringify(made.body))
  const slate = world.byShareId(made.body.shareId)
  // a fresh import keeps the Mermaid names as note ids, so a later sync updates in place
  assert.deepEqual(ids(slate), ['cart', 'pay', 'queue', 'worker'])
  const sync = (body) => call('/api/v1/slates/mermaid', { token, method: 'POST', body: { shareId: made.body.shareId, sync: true, base: FIRST, ...body } })
  return { call, token, shareId: made.body.shareId, slate, sync }
}

test('touched.text keeps the person\'s rename when the agent writes the note again with its own words', async (t) => {
  const { slate, sync } = await drawn(t)
  // the person renamed "Pay" on the slate
  note(slate, 'pay').options.text = 'Pay with Stripe'
  const geometry = slate.nodes.map((n) => [n.options.id, n.options.xPos, n.options.yPos])
  // the agent revises: renames pay its own way and renames worker
  const revised = FIRST.replace('pay["Pay"]', 'pay["Payment"]').replace('worker["Worker"]', 'worker["Fulfilment worker"]')
  const got = await sync({ mermaid: revised, touched: { pay: ['text'] } })
  assert.equal(got.status, 201, JSON.stringify(got.body))
  assert.equal(note(slate, 'pay').options.text, 'Pay with Stripe', 'the person\'s words win')
  assert.equal(note(slate, 'worker').options.text, 'Fulfilment worker', 'what the person did not touch follows the agent')
  assert.deepEqual(got.body.kept, ['pay'])
  assert.deepEqual(got.body.updated, ['worker'])
  assert.deepEqual(slate.nodes.map((n) => [n.options.id, n.options.xPos, n.options.yPos]), geometry, 'nothing moves')
})

test('touched.deleted: a note the person deleted is not drawn again, nor any line to it, and kept says so', async (t) => {
  const { slate, sync } = await drawn(t)
  // the person deleted Queue on the slate (and with it its lines)
  slate.nodes = slate.nodes.filter((n) => n.options.id !== 'queue')
  for (const n of slate.nodes) n.relationships.associations = (n.relationships.associations || []).filter((a) => a.parentId !== 'queue' && a.childId !== 'queue')
  // the agent writes the same diagram again (it still names queue), with one new step
  const revised = `${FIRST}\n  worker --> mail["Mail"]`
  const got = await sync({ mermaid: revised, touched: { queue: ['deleted'] } })
  assert.equal(got.status, 201, JSON.stringify(got.body))
  assert.deepEqual(ids(slate), ['cart', 'mail', 'pay', 'worker'], 'queue stays deleted; mail is drawn')
  assert.deepEqual(got.body.kept, ['queue'])
  assert.deepEqual(got.body.created, ['mail'])
  assert.deepEqual(lines(slate), ['cart->pay', 'worker->mail'])
  assert.ok(!got.body.warnings.some((w) => /queue/.test(w)), `no warning about the person's own deletion: ${JSON.stringify(got.body.warnings)}`)
  // the same diagram again: nothing left to do
  const again = await sync({ mermaid: revised, base: revised, touched: { queue: ['deleted'] } })
  assert.equal(again.status, 200, JSON.stringify(again.body))
  assert.deepEqual(ids(slate), ['cart', 'mail', 'pay', 'worker'])
})

test('without touched, sync still redraws a deleted note and takes the agent\'s words (what touched changes)', async (t) => {
  const { slate, sync } = await drawn(t)
  note(slate, 'pay').options.text = 'Pay with Stripe'
  slate.nodes = slate.nodes.filter((n) => n.options.id !== 'queue')
  const got = await sync({ mermaid: FIRST.replace('pay["Pay"]', 'pay["Payment"]') })
  assert.equal(got.status, 201)
  assert.equal(note(slate, 'pay').options.text, 'Payment')
  assert.ok(ids(slate).includes('queue'))
})

test('touched goes with sync only, and holds note ids and text, shape or deleted', async (t) => {
  const { call, token, shareId } = await drawn(t)
  const without = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { shareId, mermaid: FIRST, touched: { pay: ['text'] } } })
  assert.equal(without.status, 400)
  assert.equal(without.body.error.code, 'invalid_request')
  assert.match(without.body.error.message, /touched/)
  const fresh = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { mermaid: FIRST, touched: { pay: ['text'] } } })
  assert.equal(fresh.status, 400)
  assert.match(JSON.stringify(fresh.body), /touched/)
  for (const touched of [{ pay: ['moved'] }, { 'bad id!': ['text'] }, { pay: 'text' }, { pay: ['text', 'shape', 'deleted', 'text'] }]) {
    const bad = await call('/api/v1/slates/mermaid', { token, method: 'POST', body: { shareId, mermaid: FIRST, sync: true, base: FIRST, touched } })
    assert.equal(bad.status, 400, JSON.stringify(touched))
  }
  // the contract carries it, so the CLI, MCP and exec see it
  const imp = buildContract(world.registry).actions.find((a) => a.id === 'slates.importMermaid')
  const schema = JSON.stringify(imp)
  assert.match(schema, /"touched"/)
})
