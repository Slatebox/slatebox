// Someone with no right to a slate, or to a drawing, is refused at once: they used to be asked to have the change confirmed
// first (409), and refused only after that. By REST and in a script. Whoever has the right is asked as before.
// Run: node --import ./scripts/one-engine.mjs --test scripts/refused-before-asked.test.mjs
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { test } from 'node:test'
import { createShapeLibrary } from '../web/app/server/shapes/shape-library.mjs'
import { memoryStores } from './photo-link-stores.mjs'
import { createPhotoLinks } from '../web/app/server/photos/links.mjs'
import { makeExecWorld } from './exec-test-world.mjs'
import { picturesOn } from './pictures-on.mjs'

const SCOPES = ['slates:read', 'slates:write', 'slates:share', 'slates:delete']
const DRAWING = `lib:${'d'.repeat(17)}`

async function world(t) {
  const was = { SLATEBOX_DESIGN: process.env.SLATEBOX_DESIGN, SLATEBOX_PHOTO_LINKS: process.env.SLATEBOX_PHOTO_LINKS }
  Object.assign(process.env, { SLATEBOX_DESIGN: '1', SLATEBOX_PHOTO_LINKS: '1' })
  t.after(picturesOn())
  t.after(() => { for (const [name, value] of Object.entries(was)) if (value === undefined) delete process.env[name]; else process.env[name] = value })
  const w = makeExecWorld()
  t.after(() => w.close())
  let n = 0
  w.deps.photoLinks = createPhotoLinks({ ...memoryStores().stores, files: { letGo: async () => {} }, token: () => `t${++n}`.padEnd(32, '0'), id: () => `p${++n}`, keyed: async (text) => text })
  w.deps.loadUser = async (id) => ({ _id: id, orgId: 'team' })
  // Ada's own drawing, shared with the team both are in
  const kept = { _id: DRAWING.slice(4), kind: 'drawing', ownerId: 'owner', teamId: 'team', visibility: 'team', name: 'Fox', viewBox: [0, 0, 1, 1], removedAt: null }
  const library = createShapeLibrary({ newId: () => 'x', collection: {
    findOne: async (query) => (query.$and.some((part) => part._id === kept._id) && query.$and.some((part) => part.kind === 'drawing') && !kept.removedAt ? kept : null),
    updateOne: async (_query, { $set }) => { Object.assign(kept, $set) },
  } })
  w.deps.shapes = { library }
  return { w, kept }
}
const CALLS = [
  ['photoLinks.start', 'POST', '/api/v1/slates/demo/photo-link', { shareId: 'demo' }, {}],
  ['photoLinks.remove', 'POST', '/api/v1/slates/demo/photo-link/remove', { shareId: 'demo', photoIds: ['p1'] }, { photoIds: ['p1'] }],
  ['slates.delete', 'DELETE', '/api/v1/slates/demo', { shareId: 'demo' }, undefined],
  ['drawings.remove', 'DELETE', `/api/v1/drawings/${DRAWING}`, { id: DRAWING }, undefined],
]

test('by REST and in a script: no right, no question; with the right, the question as before', async (t) => {
  const { w, kept } = await world(t)
  const call = await w.serve(t)
  const held = () => w.collections.confirmations.docs.size
  for (const [who, answered] of [['other', 404], ['owner', 409]]) {
    const { token } = await w.mint(SCOPES, who)
    const principal = await w.principalFor(SCOPES, who)
    for (const [method, verb, path, input, body] of CALLS) {
      // (a drawing of the team's is there for everyone in it: only taking it away is not theirs)
      const expected = who === 'other' && method.startsWith('drawings.') ? 403 : answered
      const before = held()
      const answer = await call(path, { token, method: verb, body })
      assert.equal(answer.status, expected, `${who} ${method} by REST: ${JSON.stringify(answer.body)}`)
      const ctx = w.exec.gate.newContext({ execId: randomUUID(), principal, surface: 'api', codeSha256: 'a'.repeat(64), intent: 'try' })
      const { error } = await w.exec.gate.call(ctx, { seq: 1, method, input })
      assert.equal(error.status, expected, `${who} ${method} in a script: ${error.message}`)
      assert.equal(held() - before, expected === 409 ? 2 : 0, `${who} ${method}: what is kept for a yes`)
    }
  }
  assert.ok(w.slate('demo'))
  assert.equal(kept.removedAt, null)
})

test('a class account is told it makes no photo link before anyone is asked, and an agreed change is still made', async (t) => {
  const { w, kept } = await world(t)
  const call = await w.serve(t)
  const { token } = await w.mint(SCOPES, 'owner')
  w.deps.photoLinkRefusal = async () => 'Student accounts cannot make a photo link. Ask your teacher.'
  const refused = await call('/api/v1/slates/demo/photo-link', { token, method: 'POST', body: {} })
  assert.deepEqual([refused.status, /Ask your teacher/.test(JSON.stringify(refused.body))], [403, true])
  const path = `/api/v1/drawings/${DRAWING}`
  const asked = await call(path, { token, method: 'DELETE' })
  const id = asked.body.error?.details?.confirmationId ?? asked.body.details?.confirmationId
  assert.equal((await call(path, { token, method: 'DELETE', headers: { 'slatebox-confirm': id } })).status, 201)
  assert.ok(kept.removedAt)
})
