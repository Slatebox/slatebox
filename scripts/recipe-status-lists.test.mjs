// The recipe's status slate and its webhooks go by the project's present list of slates.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-status-lists.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { STATUS_ROLE } from '../enterprise/server/recipes/status-slate.mjs'
import { recipeBoards } from './fakes/recipe-boards.mjs'

test('the status slate and the webhooks go by the present list of slates', async () => {
  let n = 0
  const s = await recipeBoards({ boards: () => [{ key: 'plan', cards: [{ key: 't1', label: 'Book the hall', lane: 'todo' }, { key: `n${n += 1}`, label: `Task ${n}`, lane: 'todo' }] }] })
  const { world: w, ids: [id] } = s
  const slateId = await s.slateId()
  const slate = w.projects.slates.get(slateId)
  const project = slate.projectId
  w.projects.share(project, 'lee', 'manager')
  for (const who of ['ana', 'lee']) await w.service.hooksAdd(w.person(who), { projectId: project, direction: 'outbound', url: `https://hooks.acme.example/${who}`, events: ['*'] })
  const ownerOf = Object.fromEntries((await w.store.hooks.find({}).toArray()).map((h) => [h._id, h.ownerId]))
  const run = async () => {
    await w.store.deliveries.deleteMany({})
    await s.go()
    const sent = { ana: [], lee: [] }
    for (const d of await w.store.deliveries.find({}).toArray()) sent[ownerOf[d.hookId]].push(d)
    const status = JSON.stringify(w.projects.slates.get((await w.store.instances.findOne({ _id: id })).slateMap[STATUS_ROLE]).nodes)
    const names = (what) => [slate.shareId, slate.name, slateId].some((word) => JSON.stringify(what).includes(word))
    return {
      updated: Object.fromEntries(Object.entries(sent).map(([who, rows]) => [who, rows.filter((d) => d.event === 'slate.updated').length])),
      finished: Object.fromEntries(Object.entries(sent).map(([who, rows]) => [who, rows.filter((d) => d.event === 'run.finished').length])),
      named: { ana: names(sent.ana), lee: names(sent.lee) },
      status: { names: names(status), keeps: /it keeps/.test(status) },
    }
  }
  assert.deepEqual(await run(), { updated: { ana: 1, lee: 1 }, finished: { ana: 1, lee: 1 }, named: { ana: true, lee: true }, status: { names: true, keeps: true } })
  slate.projectId = w.projects.addDrive({ ownerId: 'ana', name: 'Own' })
  slate.name = 'Budget 2027'
  // (no event in its place, and no line)
  assert.deepEqual(await run(), { updated: { ana: 1, lee: 0 }, finished: { ana: 1, lee: 1 }, named: { ana: true, lee: false }, status: { names: false, keeps: false } })
  slate.projectId = project
  assert.deepEqual(await run(), { updated: { ana: 1, lee: 1 }, finished: { ana: 1, lee: 1 }, named: { ana: true, lee: true }, status: { names: true, keeps: true } })
})
