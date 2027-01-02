// The app side the recipes runner writes through (enterprise/server/recipes/meteor.js builds the
// real one on slates.applyOperations, the suggestion store and the event log), in memory, with the
// real engine applying every plan (slateboxjs/operations). MIT, test support.
//   read(slateId)  events(slateId, since)  waiting(slateId)  apply(principal, slateId, plan, expectedRevision)
//   applyPreview(slate, plan)  comment(principal, slateId, noteId, text)  paused(slateId)
//   board / addBoard / boardEdits   a small lanes board (24 cards at most: a batch past it is refused
//                                   whole, 409 edit_refused, as the engine refuses it)
//   mermaidHash(slateId)
// A direct save is filed in the real suggestion store, as canvasEdit files it, and undone by its real undo (undoWork).
// Test helpers: personEdit(slateId, ops) (a person's save), keepAll(slateId), discardAll(slateId), pause(slateId),
// failApply / failBoard: Map slateId → error (that slate's next saves, or its boards' edits, throw it)
// onSave({ slateId, shareId, actor }) is told of every save, as the app's save core tells recipes
// (web/app/server/recipes-hooks.mjs slateSaved).
import { applyPlanToJSON } from 'slateboxjs/operations'
import { createHash } from 'node:crypto'
import { createSuggestionStore } from '../../web/app/server/agents/suggestions.mjs'
import { createMemoryDb } from './mongo-memory.mjs'

const idOf = (node) => node?.options?.id
function diff(before, after) {
  const a = new Map((before || []).map((n) => [idOf(n), n]))
  const b = new Map((after || []).map((n) => [idOf(n), n]))
  const properties = []
  for (const [id, node] of b) {
    if (!a.has(id)) {
      properties.push([id, '*'])
      continue
    }
    const was = a.get(id).options || {}
    for (const key of new Set([...Object.keys(was), ...Object.keys(node.options || {})])) if (JSON.stringify(was[key]) !== JSON.stringify(node.options?.[key])) properties.push([id, key])
    if (JSON.stringify(a.get(id).relationships) !== JSON.stringify(node.relationships)) properties.push([id, 'relationships'])
  }
  for (const id of a.keys()) if (!b.has(id)) properties.push([id, '*'])
  return properties
}

export function createFakeSlates({ slates: store = new Map(), onSave = () => {} } = {}) {
  const events = []
  const waitingBy = new Map() // slateId → [{ plan, principal }]
  const comments = []
  const paused = new Set()
  const boards = new Map() // `${slateId}:${key}` → { boardId, lanes, cards }
  const applied = []
  const failApply = new Map()
  const failBoard = new Map()
  let n = 0
  const db = createMemoryDb()
  const suggestions = createSuggestionStore({
    collection: db.agentSuggestions, controls: db.agentSlateControls, newId: () => `sg${++n}`, findName: async () => 'Ana',
    identify: async (principal) => ({ agentId: `agent:${principal.tokenId}`, label: principal.agent?.name || 'Agent', initial: 'A', colorIndex: 0 }),
    applyPlan: async () => { throw new Error('undo saves through undoWork') },
  })
  const slateOf = (slateId) => {
    const s = store.get(slateId)
    if (!s) throw Object.assign(new Error('no slate'), { status: 404, code: 'not_found' })
    s.nodes ||= []
    s.revision ||= 0
    return s
  }
  function save(slateId, actor, next) {
    const s = slateOf(slateId)
    const properties = diff(s.nodes, next.nodes)
    s.nodes = next.nodes
    s.revision += 1
    events.push({ slateId, revision: s.revision, actor, properties })
    helpers.saves.push(Promise.resolve(onSave({ slateId, shareId: s.shareId, actor })))
    return s.revision
  }
  const adapter = {
    async read(slateId) {
      const s = store.get(slateId)
      return s ? { slate: { nodes: structuredClone(s.nodes || []) }, revision: s.revision || 0, shareId: s.shareId, name: s.name, boards: s.rooms || [] } : null
    },
    async events(slateId, since) {
      return events.filter((e) => e.slateId === slateId && e.revision > since)
    },
    async waiting(slateId) {
      const ids = new Set()
      for (const { plan } of waitingBy.get(slateId) || []) for (const op of plan.operations) for (const id of op.ids || []) ids.add(id)
      return ids
    },
    // where other agents' new notes wait
    async ghosts(slateId, principal) {
      return (waitingBy.get(slateId) || []).filter((w) => w.principal.tokenId !== principal.tokenId).flatMap(({ plan }) => applyPlanToJSON({ nodes: structuredClone(slateOf(slateId).nodes) }, plan, { requireMatches: false }).slate.nodes.filter((node) => plan.operations.some((op) => op.kind === 'add_nodes' && (op.ids || []).includes(idOf(node)))).map(({ options: o }) => ({ x: o.xPos, y: o.yPos, width: o.width, height: o.height })))
    },
    async apply(principal, slateId, plan, expectedRevision) {
      const s = slateOf(slateId)
      if (expectedRevision !== s.revision) throw Object.assign(new Error('The slate changed.'), { status: 409, code: 'slate_changed' })
      if (failApply.has(slateId)) throw failApply.get(slateId)
      applied.push({ slateId, plan, direct: Boolean(principal.direct) })
      if (!principal.direct) {
        if (!waitingBy.has(slateId)) waitingBy.set(slateId, [])
        waitingBy.get(slateId).push({ plan, principal })
        return { outcome: 'suggested', revision: s.revision, actionId: `act${++n}` }
      }
      const before = { nodes: structuredClone(s.nodes) }
      const result = applyPlanToJSON({ nodes: s.nodes }, plan, { requireMatches: false })
      const revision = save(slateId, { kind: 'agent', userId: principal.userId, tokenId: principal.tokenId }, result.slate)
      const action = await suggestions.applied(principal, { _id: slateId, shareId: s.shareId }, { before, after: result.slate, revision, message: plan.message })
      return { outcome: 'saved', revision, operationRunId: `op${++n}`, actionId: action?._id || null, ...(!action && { notesUnchanged: true }) }
    },
    applyPreview(slate, plan) {
      return applyPlanToJSON(slate, plan, { requireMatches: false }).slate
    },
    async comment(principal, slateId, noteId, text) {
      comments.push({ slateId, noteId, text, by: principal.tokenId })
    },
    async paused(slateId) {
      return paused.has(slateId)
    },
    async board(slateId, key) {
      const b = boards.get(`${slateId}:${key}`)
      return b ? structuredClone(b) : null
    },
    async addBoard(principal, slateId, { key, component, title }) {
      boards.set(`${slateId}:${key}`, { boardId: `b${++n}`, component, title, lanes: [], cards: [] })
    },
    async boardEdits(principal, slateId, boardId, edits) {
      if (failBoard.has(slateId)) throw failBoard.get(slateId)
      const saved = [...boards.entries()].find(([k, v]) => k.startsWith(`${slateId}:`) && v.boardId === boardId)?.[1]
      // the whole batch or none of it
      const b = structuredClone(saved)
      for (const [index, edit] of edits.entries()) {
        if (edit.kind === 'add_card' && b.cards.length >= 24) throw Object.assign(new Error('A workshop can have up to 24 cards. Remove one first.'), { status: 409, code: 'edit_refused', details: { editIndex: index, kind: edit.kind } })
        if (edit.kind === 'add_lane') b.lanes.push({ id: `l${++n}`, label: edit.label })
        else if (edit.kind === 'add_card') {
          const lane = b.lanes.find((l) => l.id === edit.lane || l.label === edit.lane)
          b.cards.push({ id: `c${++n}`, label: edit.label, laneId: lane?.id })
        } else if (edit.kind === 'rename_card') b.cards.find((c) => c.id === edit.card).label = edit.label
        else if (edit.kind === 'move_card') b.cards.find((c) => c.id === edit.card).laneId = edit.lane
        else if (edit.kind === 'remove_card') b.cards = b.cards.filter((c) => c.id !== edit.card)
      }
      Object.assign(saved, b)
      const s = slateOf(slateId)
      s.revision += 1
      events.push({ slateId, revision: s.revision, actor: { kind: 'agent', userId: principal.userId, tokenId: principal.tokenId }, properties: edits.map((e) => [e.card || 'board', '*']) })
    },
    // Living architecture's link setting (meteor.js setLinkSharing over general-slate-link.mjs recipeLinkSharing):
    // a slate's Share setting as s.sharing ('private' when not set); a person's own choice wins.
    async setLinkSharing(slateId, { open }) {
      const s = slateOf(slateId)
      const now = s.sharing || 'private'
      if (open) {
        if (now !== 'private') return false
        s.sharing = 'unlisted'
        s.linkRole = 'READ'
        return true
      }
      if (now !== 'unlisted' || s.linkRole !== 'READ') return false
      s.sharing = 'private'
      delete s.linkRole
      return true
    },
    async mermaidHash(slateId) {
      const s = store.get(slateId)
      return s ? createHash('sha1').update(JSON.stringify((s.nodes || []).map((x) => [x.options.id, x.options.text]).sort())).digest('hex').slice(0, 12) : null
    },
  }
  const helpers = {
    saves: [],
    /** The save hooks told so far, done. */
    settle: () => Promise.all(helpers.saves.splice(0)),
    events,
    comments,
    actions: db.agentSuggestions,
    /** What agent-suggestions.mjs undoAgentWork does, over these slates: the real undo, saved as the person. */
    async undoWork(principal, { shareId, actionId, keepChanged, leave, dry, slate }) {
      const [slateId, s] = [...store.entries()].find(([, row]) => row.shareId === shareId)
      const now = { _id: slateId, shareId, revision: s.revision, nodes: dry && slate ? slate.nodes : s.nodes }
      const talked = comments.filter((c) => c.slateId === slateId).map((c) => c.noteId)
      return suggestions.undo(principal, now, { actionId, forPerson: true, keepChanged, keepNotes: talked, leave, dry }, async (_who, _slate, plan) => ({ revision: helpers.personEdit(slateId, plan.operations, principal.userId) }))
    },
    applied,
    boards,
    failApply,
    failBoard,
    /** A person's save: operations run as a person (their event row has no token id). */
    personEdit(slateId, operations, userId = 'person') {
      const s = slateOf(slateId)
      const result = applyPlanToJSON({ nodes: s.nodes }, { message: 'person', operations }, { requireMatches: false })
      return save(slateId, { kind: 'person', userId }, result.slate)
    },
    /** A person moves a card on a board. */
    personMoveCard(slateId, key, cardId, laneId) {
      const b = boards.get(`${slateId}:${key}`)
      b.cards.find((c) => c.id === cardId).laneId = laneId
      const s = slateOf(slateId)
      s.revision += 1
      events.push({ slateId, revision: s.revision, actor: { kind: 'person', userId: 'person' }, properties: [], moves: [{ cardId }] })
    },
    /** A person renames a card on a board (its label: the card is theirs for good). */
    personRenameCard(slateId, key, cardId, label) {
      const b = boards.get(`${slateId}:${key}`)
      b.cards.find((c) => c.id === cardId).label = label
      const s = slateOf(slateId)
      s.revision += 1
      events.push({ slateId, revision: s.revision, actor: { kind: 'person', userId: 'person' }, properties: [[cardId, 'label']] })
    },
    keepAll(slateId, userId = 'person') {
      for (const { plan } of waitingBy.get(slateId) || []) {
        const s = slateOf(slateId)
        const result = applyPlanToJSON({ nodes: s.nodes }, plan, { requireMatches: false })
        save(slateId, { kind: 'person', userId }, result.slate)
      }
      waitingBy.delete(slateId)
    },
    discardAll(slateId) {
      waitingBy.delete(slateId)
    },
    pause(slateId) {
      paused.add(slateId)
    },
    notesOf(slateId) {
      return (store.get(slateId)?.nodes || []).map((node) => ({ id: idOf(node), text: node.options.text, x: node.options.xPos, y: node.options.yPos, locked: node.options.locked }))
    },
  }
  return { adapter, ...helpers }
}
