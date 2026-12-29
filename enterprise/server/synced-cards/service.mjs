// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Synced work cards: a card on any board is a live Linear issue. Moving the card moves the issue in
// Linear; Linear moving the issue moves the card. The rules are core.mjs; this is the service over
// its stores, the slate's board, the board's move log and Linear, each handed in (meteor.js), so the
// whole of it runs against fakes in scripts/synced-cards.test.mjs.
//
//   bind     a card and an issue: an issue named ("ENG-212" or its link) onto a card named, or onto a
//            new card in the lane of the issue's status; or a new issue made from a card's words
//            (create). A person's create makes the issue at once. An agent's waits as a draft (the
//            card says so) until a person makes it: bind_card with create on that card. title: the
//            words the person saw. A card that says something else by now makes nothing.
//            The card may go only to lanes with a Linear status from then on (the board's own rule).
//   sync     every bound card of a slate (or one board) against its issue, both ways (core.mjs
//            decide). Each binding's Linear grant is the person's who bound it, so a teammate's move
//            on the board reaches Linear through the binding, as on any shared board.
//   heard    Linear's webhook said an issue changed: its boards sync (pull). A person moved a card on
//            a board with bound cards: that slate syncs a few seconds later (push). The sync's own
//            saves are told apart by its token id and never start another.
// Conflicts (both sides moved since the last sync): the later change wins, and the activity log
// keeps an entry saying which side won (cards.conflict).
import { createHash } from 'node:crypto'
import { MAIN_BOARD, chooseBoard, slateBoards } from '/imports/api/common/slate-boards.mjs'
import { SYNC_LIMITS, allowedLanes, cardLabel, decide, laneForState, laneStatuses, lastMoves, parseIssueRef } from './core.mjs'

export const SYNC_TOKEN_ID = 'cards:linear'
export const SYNC_TIMING = Object.freeze({ debounceMs: 4000, watchCacheMs: 30000, cacheSize: 2000 })
const DRAFT_PREFIX = 'Draft: '

export class CardSyncError extends Error {
  constructor(status, code, message, details = undefined) {
    super(message)
    this.name = 'CardSyncError'
    this.status = status
    this.code = code
    if (details) this.details = details
  }
}
const refuse = (status, code, message, details) => {
  throw new CardSyncError(status, code, message, details)
}

const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16)
const oneLine = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()
const squash = (text) => String(text ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
export const bindingId = (slateId, boardId, cardId) => `${slateId}:${boardId}:${cardId}`

/** The card a person names: its id, or its words (exactly, then the one card that starts with them). */
export function findCard(cards, ref) {
  const want = String(ref ?? '').trim()
  if (!want) return null
  const exact = cards.find((c) => c.id === want) || cards.filter((c) => squash(c.label) === squash(want))
  if (!Array.isArray(exact)) return exact
  if (exact.length === 1) return exact[0]
  if (exact.length > 1) refuse(409, 'ambiguous_card', `More than one card says “${want}”. Name it by its id.`, { cards: exact.map((c) => ({ id: c.id, label: c.label })) })
  const starts = cards.filter((c) => squash(c.label).startsWith(squash(want)))
  if (starts.length === 1) return starts[0]
  return null
}

const findLane = (lanes, ref) => lanes.find((l) => l.id === ref) || lanes.find((l) => squash(l.label) === squash(ref)) || null

/** The board's lanes and cards as plain data. */
const boardView = (board) => ({
  id: board.id,
  revision: board.revision ?? 0,
  lanes: (board.model?.workshop?.lanes || []).map((l) => ({ id: l.id, label: String(l.label || '') })),
  cards: (board.model?.workshop?.cards || []).map((c) => ({ id: c.id, label: String(c.label || ''), laneId: c.laneId, allowed: Array.isArray(c.allowedLaneIds) ? c.allowedLaneIds : null })),
})

/** What one bound card looks like to a caller. */
const cardOut = (b, extra = {}) => ({
  cardId: b.cardId, boardId: b.boardId, vendor: b.vendor, issueId: b.issueId || null, identifier: b.identifier || null, url: b.url || null,
  status: b.stateName || null, draft: Boolean(b.draft), ...extra,
})

/**
 * deps:
 *   store    { bindings: { forSlate(slateId), forIssue(issueId), get(id), put(doc), remove(id), countForShare(shareId) },
 *              boards: { get(id), put(doc) } }   a board's chosen statuses: { _id: slateId:boardId, statuses: { laneId: name } }
 *   slates   { byShare(shareId), byId(slateId), edits(principal, slate, boardId, edits) → { revision }, moveLog(slateId) → [{ at, moves }],
 *              canEdit(userId, slate) → whether that person may still edit the slate (a binding's grant is used only then) }
 *   linear   { accountOf(userId) → { status, organizationId } | null, session(userId, { writable }) → Linear session }
 *   principalFor(ownerId) → the principal a sync with nobody present saves as (token id SYNC_TOKEN_ID)
 *   audit(entry), now(), later(fn, ms) (a timer), log
 */
export function createSyncedCards({ store, slates, linear, principalFor, audit = () => {}, now = Date.now, later = (fn, ms) => setTimeout(fn, ms), log = () => {}, timing = SYNC_TIMING, savesQuietly = async () => false, onClassSlate = async () => false }) {
  async function connected(userId) {
    const row = userId ? await linear.accountOf(userId) : null
    if (!row || row.status !== 'active') refuse(409, 'linear_not_connected', 'Connect Linear first: Integrations › Linear › Connect.')
    return row
  }

  const boardOf = (slate, boardId) => {
    try {
      return boardView(chooseBoard(slate, boardId))
    } catch (error) {
      if (error?.code === 'board_not_found') refuse(404, 'board_not_found', error.message, { boards: error.boards })
      if (error?.code === 'board_required') refuse(400, 'board_required', error.message, { boards: error.boards })
      refuse(409, 'not_a_board', 'This slate holds no board. Add one (a team board, a kanban) first.')
    }
    return null
  }

  async function chosenStatuses(slateId, boardId) {
    return (await store.boards.get(`${slateId}:${boardId}`))?.statuses || {}
  }

  // A board's edits, saved as the caller (or the binding's person when nobody is present). A rule that
  // refuses one edit (a lane that is full) drops that edit, says so, and the rest are saved.
  // own: the caller asked for exactly these edits, so the change is theirs (sync's are Linear's).
  async function save(principal, slate, boardId, edits, { own = false } = {}) {
    let left = edits.filter(Boolean)
    const refused = []
    for (let tries = 0; left.length && tries < 5; tries += 1) {
      try {
        const made = await slates.edits(principal, slate, boardId, left, { own })
        return { revision: made?.revision ?? null, refused }
      } catch (error) {
        const at = error?.details?.editIndex
        if (!Number.isInteger(at) || !left[at]) throw error
        refused.push({ edit: left[at], sentence: String(error.message || 'The board\'s rules refused it.').slice(0, 200) })
        left = left.filter((_, i) => i !== at)
        // read the board again: its revision moved only if something saved (it did not)
      }
    }
    return { revision: null, refused }
  }

  // ---------- bind ----------

  async function bind(principal, input, { slate: given = null } = {}) {
    const slate = given || (await slates.byShare(input.shareId))
    if (!slate) refuse(404, 'not_found', 'Slate not found or unavailable.')
    const board = boardOf(slate, input.boardId)
    const vendor = input.vendor || 'linear'
    if (vendor !== 'linear') refuse(400, 'vendor_not_available', 'Cards sync with Linear today. GitHub and Jira come next.')

    if (input.unbind) {
      const card = findCard(board.cards, input.card)
      if (!card) refuse(404, 'card_not_found', 'No card on this board says that.')
      const row = await store.bindings.get(bindingId(slate._id, board.id, card.id))
      if (!row) return { shareId: slate.shareId, unbound: false, card: null }
      await store.bindings.remove(row._id)
      await save(principal, slate, board.id, [{ kind: 'set_card_lanes', card: { id: card.id }, lanes: null }], { own: true }).catch(() => null)
      audit({ action: 'cards.unbound', target: { type: 'slate', id: slate.shareId }, details: { vendor, to: row.identifier || 'draft' } })
      return { shareId: slate.shareId, unbound: true, card: cardOut(row) }
    }

    const existing = await store.bindings.forSlate(slate._id)
    if (existing.length >= SYNC_LIMITS.bindingsPerSlate) refuse(409, 'too_many', `A slate keeps up to ${SYNC_LIMITS.bindingsPerSlate} synced cards.`)
    const named = input.card !== undefined && input.card !== null && input.card !== '' ? findCard(board.cards, input.card) : null
    if (input.card && !named) refuse(404, 'card_not_found', 'No card on this board says that. Name it by its id or its words.')

    // A new issue from a card's words: a person's is made now; an agent's waits as a draft for a person.
    if (input.create) {
      if (!named) refuse(400, 'card_required', 'Name the card whose words become the new issue.')
      // a card that is already a live issue never makes a second one (a retry, a second click)
      const mine = existing.find((b) => b.boardId === board.id && b.cardId === named.id && !b.draft)
      if (mine) refuse(409, 'already_bound', `This card is already ${mine.identifier} in Linear.`, { cardId: named.id, identifier: mine.identifier })
      const title = named.label.startsWith(DRAFT_PREFIX) ? named.label.slice(DRAFT_PREFIX.length) : named.label
      if (!title.trim()) refuse(400, 'card_empty', 'That card has no words to name an issue with.')
      if (input.title !== undefined && oneLine(input.title) !== oneLine(named.label)) refuse(409, 'card_changed', `This card says “${named.label}” now. Look at it, then make the issue.`, { cardId: named.id, words: named.label })
      await connected(principal.userId)
      const session = await linear.session(principal.userId, { writable: principal.kind !== 'agent' })
      const teams = await session.teams()
      const want = typeof input.team === 'string' ? input.team.trim() : ''
      const team = want ? teams.find((t) => t.id === want || squash(t.key) === squash(want) || squash(t.name) === squash(want)) : teams.length === 1 ? teams[0] : null
      if (!team) refuse(400, 'team_required', want ? 'No Linear team of yours is called that.' : 'Say which Linear team the issue goes to (team).', { teams: teams.slice(0, 20).map((t) => ({ id: t.id, key: t.key, name: t.name })) })
      if (principal.kind === 'agent') {
        const draft = { _id: bindingId(slate._id, board.id, named.id), slateId: slate._id, shareId: slate.shareId, boardId: board.id, cardId: named.id, vendor, ownerId: principal.userId, draft: true, teamId: team.id, title: title.slice(0, 200), laneId: named.laneId, at: new Date(now()) }
        if (!named.label.startsWith(DRAFT_PREFIX)) await save(principal, slate, board.id, [{ kind: 'rename_card', card: { id: named.id }, label: `${DRAFT_PREFIX}${named.label}`.slice(0, SYNC_LIMITS.labelChars) }], { own: true })
        await store.bindings.put(draft)
        audit({ action: 'cards.bound', target: { type: 'slate', id: slate.shareId }, details: { vendor, to: 'draft', mode: 'draft' } })
        return { shareId: slate.shareId, unbound: false, card: cardOut(draft, { said: `A draft: a person makes it a ${team.key} issue in Linear (bind_card with create on this card).` }) }
      }
      const issue = await session.createIssue(team.id, title)
      return attach(principal, slate, board, named, issue, vendor, { created: true })
    }

    const identifier = parseIssueRef(input.issue)
    if (!identifier) refuse(400, 'issue_required', 'Name the Linear issue: its id (ENG-212) or its link.')
    await connected(principal.userId)
    const session = await linear.session(principal.userId, { writable: false })
    const [issue] = (await session.boundIssues({ identifiers: [identifier] })).filter((i) => i.identifier === identifier)
    if (!issue) refuse(404, 'issue_not_found', `Linear shows you no issue ${identifier}.`)
    const twin = existing.find((b) => b.boardId === board.id && b.issueId === issue.id && b.cardId !== named?.id)
    if (twin) refuse(409, 'already_bound', `${identifier} is already a card on this board.`, { cardId: twin.cardId })
    return attach(principal, slate, board, named, issue, vendor, {})
  }

  async function attach(principal, slate, board, card, issue, vendor, { created = false }) {
    const statuses = laneStatuses(board.lanes, issue.team.states, await chosenStatuses(slate._id, board.id))
    const allowed = allowedLanes(board.lanes, statuses)
    if (!allowed.length) refuse(409, 'no_status_lanes', 'None of this board\'s columns matches a Linear status. Rename one (To do, In progress, Done), or name each column\'s status (sync_cards statuses).', { lanes: board.lanes.map((l) => l.label) })
    const laneId = laneForState(statuses, issue.state) || allowed[0]
    const label = cardLabel(issue)
    let made = card
    if (!made) {
      if (board.cards.length >= SYNC_LIMITS.cardsPerBoard) refuse(409, 'board_full', `A board holds up to ${SYNC_LIMITS.cardsPerBoard} cards.`)
      const before = new Set(board.cards.map((c) => c.id))
      await save(principal, slate, board.id, [{ kind: 'add_card', lane: { id: laneId }, label }], { own: true })
      const fresh = boardOf(await slates.byId(slate._id), board.id)
      made = fresh.cards.find((c) => !before.has(c.id) && c.label === label) || fresh.cards.find((c) => !before.has(c.id))
      if (!made) refuse(409, 'card_not_added', 'The board did not take the new card.')
      slate = await slates.byId(slate._id)
    }
    const edits = [
      made.label !== label && { kind: 'rename_card', card: { id: made.id }, label },
      // Linear's status is the truth: past a board rule too (the card wears the engine's "moved anyway" mark)
      made.laneId !== laneId && { kind: 'move_card', card: { id: made.id }, lane: { id: laneId }, override: true },
      { kind: 'set_card_lanes', card: { id: made.id }, lanes: allowed.map((id) => ({ id })) },
    ]
    const saved = await save(principal, slate, board.id, edits, { own: true })
    const movedTo = saved.refused.some((r) => r.edit.kind === 'move_card') ? made.laneId : laneId
    const row = {
      _id: bindingId(slate._id, board.id, made.id), slateId: slate._id, shareId: slate.shareId, boardId: board.id, cardId: made.id, vendor,
      ownerId: principal.userId, issueId: issue.id, identifier: issue.identifier, url: issue.url, teamId: issue.team.id,
      title: issue.title, stateId: issue.state.id, stateName: issue.state.name, laneId: movedTo, draft: false, at: new Date(now()), syncedAt: new Date(now()),
    }
    await store.bindings.put(row)
    audit({ action: 'cards.bound', target: { type: 'slate', id: slate.shareId }, details: { vendor, to: issue.identifier, mode: created ? 'created' : 'linked' } })
    return { shareId: slate.shareId, unbound: false, card: cardOut(row, { created, ...(saved.refused.length && { said: saved.refused[0].sentence }) }) }
  }

  // ---------- sync ----------

  /**
   * principal: the caller (null: nobody present; each board saves as its first binding's person).
   * input: { shareId | slateId, boardId?, statuses? { lane: 'Linear status name' }, dryRun? }
   */
  async function sync(principal, input, { slate: given = null } = {}) {
    const slate = given || (input.slateId ? await slates.byId(input.slateId) : await slates.byShare(input.shareId))
    if (!slate) refuse(404, 'not_found', 'Slate not found or unavailable.')
    let rows = await store.bindings.forSlate(slate._id)
    if (input.boardId) rows = rows.filter((r) => r.boardId === (input.boardId || MAIN_BOARD))
    const boards = new Map(slateBoards(slate).map((b) => [b.id, boardView(b)]))

    // A person names a lane's status: kept for the board (every later sync and bind reads it).
    if (input.statuses && typeof input.statuses === 'object' && !input.dryRun) {
      const board = boardOf(slate, input.boardId)
      const chosen = { ...(await chosenStatuses(slate._id, board.id)) }
      for (const [ref, name] of Object.entries(input.statuses).slice(0, 8)) {
        const lane = findLane(board.lanes, ref)
        if (!lane) refuse(404, 'lane_not_found', `This board has no column called “${ref}”.`, { lanes: board.lanes.map((l) => l.label) })
        if (name === null || name === '') delete chosen[lane.id]
        else chosen[lane.id] = String(name).slice(0, 40)
      }
      await store.boards.put({ _id: `${slate._id}:${board.id}`, slateId: slate._id, boardId: board.id, statuses: chosen })
    }

    const moved = lastMoves(await slates.moveLog(slate._id).catch(() => []))
    const out = []
    // yours: Linear hears this card's moves through the caller's own connection
    const shown = (row, extra) => cardOut(row, { ...extra, yours: Boolean(principal?.userId) && row.ownerId === principal.userId })
    const editsBy = new Map() // boardId → { edits, owner }
    const updates = []
    const pushes = []
    // Linear, per person whose grant the bindings use (one call for up to 24 cards)
    const issuesBy = new Map()
    const live = rows.filter((r) => !r.draft && r.issueId)
    for (const owner of [...new Set(live.map((r) => r.ownerId))]) {
      const mine = live.filter((r) => r.ownerId === owner)
      // A binding speaks for its person in Linear only while they may still edit this slate.
      if (!(await slates.canEdit(owner, slate).catch(() => false))) {
        for (const r of mine) r.unreachable = 'needs_access'
        continue
      }
      try {
        const session = await linear.session(owner, { writable: false })
        for (let i = 0; i < mine.length; i += 24) for (const issue of await session.boundIssues({ ids: mine.slice(i, i + 24).map((r) => r.issueId) })) issuesBy.set(issue.id, issue)
      } catch (error) {
        for (const r of mine) r.unreachable = error?.code === 'needs_sign_in' ? 'needs_sign_in' : 'unreachable'
      }
    }

    for (const row of rows) {
      const board = boards.get(row.boardId)
      const card = board?.cards.find((c) => c.id === row.cardId) || null
      // Its board was deleted: nothing is written on either side, and the link stays for an Undo that brings the board back.
      // (a board's id is never given to another one: slate-boards.mjs)
      if (!board && !slateBoards(slate).some((b) => b.id === row.boardId)) {
        out.push(shown(row, { outcome: 'board_away' }))
        continue
      }
      if (row.draft) {
        if (!card) {
          if (!input.dryRun) await store.bindings.remove(row._id)
          out.push(shown(row, { outcome: 'gone' }))
        } else out.push(shown(row, { outcome: 'draft' }))
        continue
      }
      if (row.unreachable) {
        out.push(shown(row, { outcome: row.unreachable }))
        continue
      }
      const issue = issuesBy.get(row.issueId) || null
      const statuses = issue ? laneStatuses(board?.lanes || [], issue.team.states, await chosenStatuses(slate._id, row.boardId)) : new Map()
      const verdict = decide({ binding: row, card, issue, statuses, cardMovedAt: card ? moved.get(card.id) ?? null : null, now: now() })
      const laneName = (id) => board?.lanes.find((l) => l.id === id)?.label || null
      if (verdict.outcome === 'gone') {
        if (!input.dryRun) await store.bindings.remove(row._id)
        out.push(shown(row, { outcome: 'gone' }))
        continue
      }
      if (verdict.outcome === 'missing') {
        out.push(shown(row, { outcome: 'missing', lane: laneName(card.laneId) }))
        continue
      }
      const edits = []
      if (verdict.label) edits.push({ kind: 'rename_card', card: { id: card.id }, label: verdict.label })
      if ((verdict.outcome === 'pull' || verdict.outcome === 'refused') && verdict.laneId && verdict.laneId !== card.laneId) edits.push({ kind: 'move_card', card: { id: card.id }, lane: { id: verdict.laneId }, override: true })
      // the card's allowed lanes follow the board's columns (a lane added or renamed since)
      const allowed = allowedLanes(board.lanes, statuses)
      if (allowed.length && allowed.join('|') !== (card.allowed || []).join('|')) edits.push({ kind: 'set_card_lanes', card: { id: card.id }, lanes: allowed.map((id) => ({ id })) })
      if (edits.length) {
        if (!editsBy.has(row.boardId)) editsBy.set(row.boardId, { edits: [], owner: row.ownerId })
        editsBy.get(row.boardId).edits.push(...edits)
      }
      const laneAfter = verdict.outcome === 'pull' || verdict.outcome === 'refused' ? verdict.laneId || card.laneId : card.laneId
      const stateAfter = verdict.outcome === 'push' ? { id: verdict.stateId, name: verdict.stateName } : issue.state
      if (verdict.outcome === 'push') pushes.push({ row, issue, stateId: verdict.stateId })
      updates.push({ row, set: { laneId: laneAfter, stateId: stateAfter.id, stateName: stateAfter.name, title: issue.title, url: issue.url, syncedAt: new Date(now()) }, verdict })
      out.push(shown({ ...row, stateName: stateAfter.name }, { outcome: verdict.outcome, lane: laneName(laneAfter), ...(verdict.conflict && { conflict: true, winner: verdict.winner }) }))
    }

    if (input.dryRun) return summary(slate, out, true)

    // Card → Linear: each push as the binding's person (their Linear grant). One that fails leaves the binding as it was.
    for (const push of pushes) {
      try {
        const session = await linear.session(push.row.ownerId, { writable: true })
        await session.updateIssueState(push.row.issueId, push.stateId)
      } catch (error) {
        const u = updates.find((x) => x.row === push.row)
        if (u) u.failed = error?.code === 'needs_sign_in' ? 'needs_sign_in' : 'push_failed'
        const o = out.find((x) => x.cardId === push.row.cardId && x.boardId === push.row.boardId)
        if (o) o.outcome = u?.failed || 'push_failed'
        log({ kind: 'push_failed', code: error?.code || null })
      }
    }
    // Linear → card: each board's edits in one save.
    for (const [boardId, { edits, owner }] of editsBy) {
      const saved = await save(principal || principalFor(owner), slate, boardId, edits).catch((error) => {
        log({ kind: 'board_failed', code: error?.code || null })
        return { revision: null, refused: edits.map((edit) => ({ edit, sentence: 'The board could not be saved.' })), failed: true }
      })
      for (const r of saved.refused) {
        if (r.edit.kind !== 'move_card') continue
        const o = out.find((x) => x.boardId === boardId && x.cardId === r.edit.card.id)
        if (o) Object.assign(o, { outcome: 'held', said: r.sentence })
        // the card stays where it is; the next sync tries again
        const u = updates.find((x) => x.row.boardId === boardId && x.row.cardId === r.edit.card.id)
        if (u) u.set.laneId = u.row.laneId
      }
    }
    for (const u of updates) {
      if (u.failed) continue
      await store.bindings.put({ ...u.row, ...u.set, unreachable: undefined })
      if (u.verdict.conflict) audit({ action: 'cards.conflict', target: { type: 'slate', id: slate.shareId }, details: { vendor: u.row.vendor, to: u.row.identifier, outcome: u.verdict.winner === 'card' ? 'card' : 'linear' } })
    }
    const changed = out.filter((o) => ['push', 'pull', 'refused'].includes(o.outcome)).length
    if (changed) audit({ action: 'cards.synced', target: { type: 'slate', id: slate.shareId }, details: { vendor: 'linear', count: changed } })
    return summary(slate, out, false)
  }

  const summary = async (slate, cards, dryRun) => ({
    shareId: slate.shareId,
    dryRun,
    ...(await onClassSlate(slate) && { studentMovesWait: true }),
    pushed: cards.filter((c) => c.outcome === 'push').length,
    pulled: cards.filter((c) => c.outcome === 'pull' || c.outcome === 'refused').length,
    conflicts: cards.filter((c) => c.conflict).length,
    cards,
  })

  // ---------- heard: Linear's webhook, a person's save ----------

  // One sync per slate at a time on this server: a change heard while one is waiting joins it, and one
  // heard while it runs makes it run once more after (never two at once, so a move is sent once).
  const timers = new Map() // slateKey → 'waiting' | 'running' | 'again'
  function soon(slateKey, run) {
    const state = timers.get(slateKey)
    if (state === 'waiting' || state === 'again') return false
    if (state === 'running') {
      timers.set(slateKey, 'again')
      return true
    }
    timers.set(slateKey, 'waiting')
    later(async () => {
      timers.set(slateKey, 'running')
      try {
        await run()
      } catch (error) {
        log({ kind: 'sync_failed', code: error?.code || null })
      }
      const again = timers.get(slateKey) === 'again'
      timers.delete(slateKey)
      if (again) soon(slateKey, run)
    }, timing.debounceMs)
    return true
  }

  /** Linear said an issue changed (a verified delivery): the slates its cards are on sync soon. */
  async function issueChanged({ issueId }) {
    const rows = await store.bindings.forIssue(issueId)
    for (const slateId of [...new Set(rows.map((r) => r.slateId))]) soon(`id:${slateId}`, () => sync(null, { slateId }))
    return rows.length
  }

  const watched = new Map() // shareId → { at, has }
  /** A slate was saved: one with bound cards syncs a few seconds after (its own saves never count). */
  async function slateSaved({ shareId, actor = null } = {}) {
    if (typeof shareId !== 'string' || !shareId || actor?.tokenId === SYNC_TOKEN_ID) return false
    const known = watched.get(shareId)
    let has = known && now() - known.at < timing.watchCacheMs ? known.has : null
    if (has === null) {
      has = (await store.bindings.countForShare(shareId)) > 0
      if (watched.size >= timing.cacheSize) watched.delete(watched.keys().next().value)
      watched.set(shareId, { at: now(), has })
    }
    // a student's move waits on the board: it goes out when the teacher next saves, or the issue changes
    if (!has || await savesQuietly({ userId: actor?.userId, shareId })) return false
    return soon(`share:${shareId}`, () => sync(null, { shareId }))
  }
  /** A binding was added on this server: its slate's saves count at once. */
  const remember = (shareId) => watched.set(shareId, { at: now(), has: true })

  return {
    bind: async (principal, input, opts) => {
      const out = await bind(principal, input, opts)
      remember(out.shareId)
      return out
    },
    sync,
    issueChanged,
    slateSaved,
  }
}
