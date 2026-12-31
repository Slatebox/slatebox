// A recipe's boards as a slate has them: the real runner, reconciler and store over boards stored as the server stores them
// (componentAddition with the library's own samples), changed by the engine (applyWorkshopEdits: a number is given again once its
// card is gone, a board refuses what it cannot hold), saved at the revision they were read at, and logged as the save core logs
// them (diffSlate, moveAnnotation). The recipe is a small one whose boards the test gives.
import 'slateboxjs/workshops/behaviour'
import 'slateboxjs/workshops/rules'
import { applyWorkshopEdits } from 'slateboxjs/workshops/model'
import { catalogSamples } from 'slateboxjs/workshops/samples'
import * as testGraph from '../fixtures/recipes/test-graph.mjs'
import { createRecipeWorld } from './recipe-world.mjs'
import { recipeTokenId } from '../../enterprise/server/recipes/principal.mjs'
import { boardOffSet, boardPaths, slateBoards } from '../../web/app/imports/api/common/slate-boards.mjs'
import { componentAddition, samplesOn } from '../../web/app/imports/api/common/component-add.mjs'
import { diffSlate } from '../../web/app/server/slate-save-core.mjs'
import { moveAnnotation } from '../../web/app/server/workshop-move-log.mjs'

export const LANES = Object.freeze([{ key: 'todo', label: 'To do' }, { key: 'doing', label: 'Doing' }, { key: 'done', label: 'Done' }])

const copy = (value) => JSON.parse(JSON.stringify(value))
function put(doc, path, value) {
  const keys = path.split('.')
  const last = keys.pop()
  let at = doc
  for (const key of keys) at = at[key] ??= {}
  if (value === undefined) delete at[last]
  else at[last] = value
}

/**
 * boards(instance) → the boards the recipe wants now: [{ key, component?, lanes?, cards: [{ key, label, lane }] }]
 * recipes: how many of it, each on a slate of its own.
 * → { world, ids, go(times?, id?) → the runs, slateId(id?), board(slateId, boardId?), cards(slateId, boardId?) → words,
 *     person(slateId, edits, boardId?), hooks: { before, after } a save of the recipe's, take(slateId, boardId) }
 */
export async function recipeBoards({ boards, recipes = 1 }) {
  const run = async (ctx) => ({
    desired: { slates: [{ role: 'map', key: '', name: 'Map', boards: boards(ctx.instance).map((board) => ({ component: 'team-board', title: board.key, lanes: LANES, ...board })) }] },
    writes: [], summary: 'boards', source: 'boards',
  })
  const world = createRecipeWorld({ recipes: [{ manifest: testGraph.manifest, run }], vendors: { github: { tree: async () => ({ nodes: [], edges: [], sha: 'a' }) } } })
  const docs = world.projects.slates
  const { adapter, events } = world.slates
  const hooks = { before: null, after: null, take: null }
  const agent = (principal) => ({ kind: 'agent', userId: principal.userId, tokenId: principal.tokenId })

  function save(slateId, actor, set) {
    const slate = docs.get(slateId)
    const { properties, fields } = diffSlate(slate, copy(set))
    const moved = moveAnnotation(slate, set, actor.userId)
    for (const [path, value] of Object.entries(copy(set))) put(slate, path, value)
    slate.revision = (slate.revision ?? 0) + 1
    events.push({ slateId, revision: slate.revision, actor, properties, fields, ...moved })
  }
  const boardOf = (slateId, boardId = 'main') => slateBoards(docs.get(slateId)).find((b) => b.id === boardId)
  function edit(slateId, boardId, edits, actor, expected) {
    const board = boardOf(slateId, boardId)
    const now = board.revision ?? 0
    if (expected !== undefined && expected !== now) throw Object.assign(new Error('The board changed since you read it.'), { status: 409, code: 'slate_changed' })
    const made = applyWorkshopEdits(board.model.workshop, copy(edits), { actor: 'x' })
    if (made.refused) throw Object.assign(new Error(made.refused.reason ?? 'refused'), { status: 409, code: 'edit_refused', details: { editIndex: made.refused.index } })
    const paths = boardPaths(boardId)
    save(slateId, actor, { [paths.workshop]: made.workshop, [paths.revision]: now + 1 })
    return now + 1
  }

  Object.assign(adapter, {
    async addBoard(principal, slateId, { key, component, title, instanceId }) {
      const slate = docs.get(slateId)
      slate.nodes ||= []
      slate.options ||= {}
      const made = componentAddition(slate, { component, topic: title }, catalogSamples)
      if (made.refused) throw Object.assign(new Error(made.refused), { status: 409, code: 'edit_refused' })
      save(slateId, agent(principal), made.set)
      await world.store.notes.updateOne({ _id: `${instanceId}:${slateId}:${made.boardId}` }, { $set: { instanceId, slateId, noteId: made.boardId, key, kind: 'board', owner: 'recipe', personProps: [], hash: component, gone: false, pending: false, updated: new Date() } }, { upsert: true })
    },
    async board(slateId, boardKey, instanceId) {
      const row = await world.store.notes.findOne({ instanceId, slateId, kind: 'board', key: boardKey })
      const board = row && boardOf(slateId, row.noteId)
      if (!board) return null
      const { workshop } = board.model
      return {
        boardId: board.id, revision: board.revision ?? 0, slateRevision: docs.get(slateId).revision, title: String(workshop.title || ''),
        lanes: workshop.lanes.map((l) => ({ id: l.id, label: String(l.label || '') })),
        cards: workshop.cards.map((c) => ({ id: c.id, label: String(c.label || c.title || ''), laneId: c.laneId, ...(c.look && { look: c.look }) })),
        rules: (workshop.behaviour?.rules || []).map((rule) => ({ id: rule.id, kind: rule.kind })),
      }
    },
    samplesOn: async (slateId, boardId, component) => samplesOn(boardOf(slateId, boardId)?.model.workshop, component, catalogSamples),
    async takeBoard(principal, slateId, boardId, expected) {
      if (hooks.take) await hooks.take()
      if (docs.get(slateId).revision !== expected) throw Object.assign(new Error('The slate changed since you read it.'), { status: 409, code: 'slate_changed' })
      save(slateId, agent(principal), boardOffSet(docs.get(slateId), boardId))
    },
    async boardEdits(principal, slateId, boardId, edits, expected) {
      if (hooks.before) await hooks.before()
      const saved = edit(slateId, boardId, edits, agent(principal), expected)
      if (hooks.after) await hooks.after()
      return saved
    },
  })

  const drive = world.projects.addDrive({ ownerId: 'ana', name: 'Platform' })
  const ana = world.person('ana')
  const ids = []
  for (let n = 0; n < recipes; n += 1) {
    const { recipe } = await world.service.create(ana, drive, { recipeId: 'test-graph', config: { repo: `acme/api${n}` } })
    await world.service.activate(ana, recipe.instanceId)
    ids.push(recipe.instanceId)
  }
  const first = await world.drain()
  return {
    world, ids, hooks, first,
    async go(times = 1, id = ids[0]) {
      const runs = []
      for (let n = 0; n < times; n += 1) {
        world.advance(60_000)
        await world.service.runNow(ana, id)
        runs.push(...(await world.drain()))
      }
      return runs
    },
    slateId: async (id = ids[0]) => (await world.store.instances.findOne({ _id: id })).slateMap.map,
    boardIds: (slateId) => slateBoards(docs.get(slateId)).map((b) => b.id),
    /** A board's whole record: its model, revision and place. */
    whole: (slateId, boardId = 'main') => { const { id, revision, model, origin } = boardOf(slateId, boardId); return { id, revision, model, origin } },
    board: (slateId, boardId = 'main') => boardOf(slateId, boardId)?.model.workshop ?? null,
    cards: (slateId, boardId = 'main') => (boardOf(slateId, boardId)?.model.workshop.cards ?? []).map((c) => c.label),
    /** A person deletes a board. older: as a slate kept it before the numbers given out were kept: the first place is given again. */
    deleteBoard(slateId, boardId = 'main', { older = false } = {}) {
      const { boardSeq, ...set } = boardOffSet(docs.get(slateId), boardId)
      save(slateId, { kind: 'person', userId: 'bo' }, older ? set : { ...set, boardSeq })
    },
    /** A person adds a board from the library. → its id */
    ownBoard(slateId, component = 'team-board') {
      const made = componentAddition(docs.get(slateId), { component, topic: 'Ours' }, catalogSamples)
      save(slateId, { kind: 'person', userId: 'bo' }, made.set)
      return made.boardId
    },
    person: (slateId, edits, boardId = 'main') => edit(slateId, boardId, edits, { kind: 'person', userId: 'bo' }),
    add: (principal, slateId, input) => adapter.addBoard(principal, slateId, input),
    /** Edits the recipe's own token made, past its runs (a board as an older version left it). */
    edit: (slateId, edits, boardId = 'main', id = ids[0]) => edit(slateId, boardId, edits, { kind: 'agent', userId: 'ana', tokenId: recipeTokenId(id) }),
  }
}
