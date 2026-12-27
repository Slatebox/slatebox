// The app as Slatebox Live's pipeline meets it (MIT, test support): slates.applyOperations over the
// real engine (canvas plans with its applier; add_component with the app's own componentAddition;
// workshop_edits with the engine's board reducer, on the board's own revision), slates.undo (the
// caller's newest canvas run taken back, note by note, unless someone changed that note since), a
// revision a save and the slate's event log (properties changed and card moves, by actor). Used by
// scripts/live-*.test.mjs. Run those with --import ./scripts/enterprise-resolve.mjs.
import assert from 'node:assert/strict'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { applyWorkshopEdits } from 'slateboxjs/workshops/model'
import 'slateboxjs/workshops/behaviour'
import { catalogSamples as samples } from 'slateboxjs/workshops/samples'
import { componentAddition } from '../../web/app/imports/api/common/component-add.mjs'
import { boardPaths, slateBoards } from '../../web/app/imports/api/common/slate-boards.mjs'
import { problem } from '../../web/app/server/actions/errors.mjs'
import { createLiveSlates } from '../../enterprise/server/live/slates.mjs'

export const SLATE = 'slate1'
export const SHARE = 'share1'
const clone = (v) => structuredClone(v)
const byId = (nodes) => new Map(nodes.map((n) => [n.options.id, n]))

function setPath(doc, path, value) {
  const parts = path.split('.')
  let at = doc
  for (const part of parts.slice(0, -1)) {
    if (at[part] === null || typeof at[part] !== 'object') at[part] = {}
    at = at[part]
  }
  at[parts.at(-1)] = clone(value)
}
const getPath = (doc, path) => path.split('.').reduce((v, part) => (v == null ? undefined : v[part]), doc)

/** A fake app around one slate. name: the slate's name. */
export function fakeLiveApp({ name = 'Atlas standup', slateId = SLATE, shareId = SHARE } = {}) {
  const app = { slate: { _id: slateId, shareId, revision: 0, nodes: [], options: { name } }, events: [], runs: [], boardRuns: [], calls: [], paused: false, failNext: 0, failCode: 'slate_changed' }
  const notesOf = (nodes) => new Map(nodes.map((n) => [n.options.id, JSON.stringify(n)]))
  const changedProps = (before, after) => {
    const out = []
    const b = byId(before)
    const a = byId(after)
    for (const [id, node] of a) {
      if (!b.has(id)) out.push([id, '*'])
      else if (JSON.stringify(b.get(id)) !== JSON.stringify(node)) {
        for (const key of Object.keys(node.options)) if (JSON.stringify(node.options[key]) !== JSON.stringify(b.get(id).options[key])) out.push([id, key === 'xPos' ? 'x' : key === 'yPos' ? 'y' : key])
        if (JSON.stringify(node.relationships) !== JSON.stringify(b.get(id).relationships)) out.push([id, 'associations'])
      }
    }
    for (const id of b.keys()) if (!a.has(id)) out.push([id, '*'])
    return out
  }
  const cardChanges = (before, after) => {
    const properties = []
    const moves = []
    const b = new Map(before.cards.map((c) => [c.id, c]))
    const a = new Map(after.cards.map((c) => [c.id, c]))
    for (const [id, card] of a) {
      const was = b.get(id)
      if (!was) properties.push([id, '*'])
      else {
        if (was.label !== card.label) properties.push([id, 'label'])
        if (was.laneId !== card.laneId) moves.push({ card: id, from: was.laneId, to: card.laneId })
      }
    }
    for (const id of b.keys()) if (!a.has(id)) properties.push([id, '*'])
    return { properties, moves }
  }
  const save = (nodes, actor) => {
    const before = app.slate.nodes
    app.slate.nodes = nodes
    app.slate.revision += 1
    app.events.push({ slateId, revision: app.slate.revision, actor, properties: changedProps(before, nodes) })
    return before
  }
  const boardOf = (boardId) => slateBoards(app.slate).find((b) => b.id === boardId) || null
  // one board's edits saved on its own revision (an agent's, or a person's)
  const editBoard = (boardId, edits, expectedRevision, actor) => {
    const board = boardOf(boardId)
    if (!board) throw problem(404, 'not_found', 'There is no such board on this slate.')
    if ((board.revision ?? 0) !== expectedRevision) throw problem(409, 'slate_changed', 'The board changed since you read it.')
    const made = applyWorkshopEdits(board.model.workshop, edits, {})
    if (made.refused) throw problem(409, 'edit_refused', made.refused.reason)
    const paths = boardPaths(boardId)
    const before = board.model.workshop
    setPath(app.slate, paths.workshop, made.workshop)
    setPath(app.slate, paths.revision, (board.revision ?? 0) + 1)
    app.slate.revision += 1
    app.events.push({ slateId, revision: app.slate.revision, actor, ...cardChanges(before, made.workshop) })
    return { board: boardOf(boardId), before }
  }
  app.registry = {
    async run(principal, id, input, { idempotencyKey } = {}) {
      app.calls.push({ id, principal, input: clone(input), idempotencyKey })
      if (app.paused) throw problem(423, 'agents_paused', 'People on this slate paused its agents.')
      if (id === 'slates.applyOperations') {
        assert.equal(input.shareId, shareId)
        assert.equal(input.mode, 'save')
        const op = input.plan.operations[0]
        if (op?.kind === 'add_component') {
          assert.equal(input.plan.operations.length, 1, 'add_component is one operation a plan')
          assert.equal(input.expectedRevision, undefined, 'add_component carries its own revision')
          if (op.expectedRevision !== app.slate.revision) throw problem(409, 'slate_changed', 'The slate changed since you read it.')
          const made = componentAddition(app.slate, op, samples)
          if (made.refused) throw problem(409, 'component_opens_new_slate', made.refused)
          for (const [path, value] of Object.entries(made.set)) setPath(app.slate, path, value)
          if (!app.slate.options.name || /^untitled/i.test(app.slate.options.name)) app.slate.options.name = made.workshop.title
          app.slate.revision += 1
          app.events.push({ slateId, revision: app.slate.revision, actor: { userId: principal.userId, tokenId: principal.tokenId }, properties: [] })
          return { status: 201, body: { ok: true, boardId: made.boardId, revision: app.slate.revision } }
        }
        if (op?.kind === 'workshop_edits') {
          assert.equal(input.plan.operations.length, 1, 'a workshop plan is one operation')
          assert.equal(input.expectedRevision, undefined, 'a workshop edit carries its own revision')
          if (app.failNext > 0) {
            app.failNext -= 1
            throw problem(409, app.failCode, 'The board changed.')
          }
          const { board, before } = editBoard(op.boardId, op.edits, op.expectedRevision, { userId: principal.userId, tokenId: principal.tokenId })
          const receiptId = `workshop-${app.boardRuns.length + 1}`
          app.boardRuns.push({ _id: receiptId, tokenId: principal.tokenId, boardId: op.boardId, edits: clone(op.edits), before: clone(before) })
          return { status: 201, body: { ok: true, boardId: op.boardId, receiptId, workshop: { revision: board.revision } } }
        }
        assert.ok(Number.isInteger(input.expectedRevision), 'a canvas plan names its revision')
        if (app.failNext > 0) {
          app.failNext -= 1
          throw problem(409, app.failCode, 'The slate changed.')
        }
        const applied = applyPlanToJSON({ nodes: clone(app.slate.nodes) }, input.plan, { requireMatches: false }).slate
        const before = save(applied.nodes, { userId: principal.userId, tokenId: principal.tokenId })
        const run = { _id: `run${app.runs.length + 1}`, tokenId: principal.tokenId, idempotencyKey, before: clone(before), after: clone(applied.nodes), undoneBy: null, plan: input.plan }
        app.runs.push(run)
        return { status: 201, body: { revision: app.slate.revision } }
      }
      if (id === 'slates.undo') {
        const run = [...app.runs].reverse().find((r) => r.tokenId === principal.tokenId && !r.undoneBy)
        if (!run) throw problem(409, 'nothing_to_undo', 'Nothing to undo.')
        // a run somebody took back by hand: named, and nothing changes (slate-undo.mjs)
        if (app.gone?.has(run._id)) {
          run.undoneBy = 'gone'
          throw problem(409, 'nothing_to_undo', 'Your last edit has nothing left to take back.', { details: { edit: run._id } })
        }
        // one whose receipt could not hold what it changed: refused each time it is asked, and nothing changes
        if (app.tooLarge?.has(run._id)) throw problem(409, 'edit_too_large', 'Your last edit on this slate was too large to take back.', { details: { edit: run._id } })
        const was = notesOf(run.before)
        const became = notesOf(run.after)
        const now = clone(app.slate.nodes)
        const current = byId(now)
        let nodes = now
        const left = []
        for (const [nid, json] of became) {
          if (!was.has(nid)) {
            if (current.has(nid) && JSON.stringify(current.get(nid)) !== json) left.push({ kind: 'note', id: nid })
            else nodes = nodes.filter((n) => n.options.id !== nid)
          } else if (was.get(nid) !== json) {
            if (JSON.stringify(current.get(nid)) === json) nodes = nodes.map((n) => (n.options.id === nid ? JSON.parse(was.get(nid)) : n))
            else left.push({ kind: 'note', id: nid })
          }
        }
        for (const [nid, json] of was) if (!became.has(nid) && !current.has(nid)) nodes.push(JSON.parse(json))
        const ids = new Set(nodes.map((n) => n.options.id))
        for (const n of nodes) n.relationships = { ...(n.relationships || {}), associations: (n.relationships?.associations || []).filter((a) => ids.has(a.childId) && ids.has(a.parentId || n.options.id)) }
        save(nodes, { userId: principal.userId, tokenId: principal.tokenId })
        run.undoneBy = 'undo'
        return { status: 200, body: { ok: true, shareId, undone: run._id, revision: app.slate.revision, operations: [], left } }
      }
      throw new Error(`unexpected ${id}`)
    },
  }
  // a person's own edit, as a canvas save (their user id, no token)
  app.personEdit = (fn, userId = 'ben') => {
    const nodes = clone(app.slate.nodes)
    fn(nodes)
    save(nodes, { userId })
  }
  // a person's own board edit (the board's rules as people meet them)
  app.personBoardEdit = (boardId, edits, userId = 'ben') => {
    const board = boardOf(boardId)
    return editBoard(boardId, edits, board?.revision ?? 0, { userId })
  }
  app.slates = createLiveSlates({
    registry: app.registry,
    readSlate: async (id) => (id === slateId ? clone(app.slate) : null),
    events: async (id, since) => app.events.filter((e) => e.slateId === id && e.revision > (since ?? -1)),
    paused: async () => app.paused,
    runOf: async (tokenId, key) => app.runs.find((r) => r.tokenId === tokenId && r.idempotencyKey === key) || null,
  })
  app.saves = () => app.calls.filter((c) => c.id === 'slates.applyOperations')
  app.canvasSaves = () => app.saves().filter((c) => !['add_component', 'workshop_edits'].includes(c.input.plan.operations[0]?.kind))
  app.boardSaves = () => app.saves().filter((c) => ['add_component', 'workshop_edits'].includes(c.input.plan.operations[0]?.kind))
  app.boards = () => slateBoards(app.slate)
  app.board = (title) => app.boards().find((b) => b.model.workshop.title === title || b.model.workshop.title.endsWith(`: ${title}`)) || null
  app.getPath = (path) => getPath(app.slate, path)
  return app
}
