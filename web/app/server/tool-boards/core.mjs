// The boards Slatebox made for a person whose cards come from somewhere (tool-boards.mjs): filling one from the tool it is
// about, and what the card beside it does.
//   read(principal, { shareId, boardId?, scope?, keep? })   the person's own items put on their board, or why it is empty:
//                                                    { source }, as the slate keeps it (options.boardSource).
//                                                    keep: read again whenever its owner opens the slate; false: not any more
//   fill(principal, { shareId })                     the same for every board of a slate just made; never fails the making:
//                                                    { sources, revision }, or null where it could not
//   make(principal, { shareId, message })            Ask Slatebox, "a board of my open PRs": the board on this slate, filled;
//                                                    { reply, sources? }; no board where no tool is named that can be read
//   examples(principal, { shareId, keep, some })     the agent's example cards cleared, but those somebody has worked on: { cleared: [{ boardId,
//                                                    before, after, revision, gone }] }, which the page can take back; or kept and not spoken
//                                                    of again; some: the boards that hold the person's own cards too, which are only ever kept
// The slate's owner only, for themselves: their own connection and rights, looked up only (hooks.mjs). A class's slate and
// a student's account are never read for. No model is asked and nothing is metered. No Meteor: meteor.js wires the real
// dependencies, the tests use stand-ins.
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { cardNotesOf } from '../../imports/api/common/board-away.mjs'
import { MAX_BOARDS, boardSaveWrite, slateAsBoard, slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { boardNamesSlate, componentPlacing } from '../../imports/api/common/component-add.mjs'
import { isItemCard } from '../../imports/api/common/tool-cards.mjs'
import { FILLED_WORDS, WORK_TOOLS, lanesBoard, NOT_IN_CLASS, sourceOf, sourceReply, toolOfBoard, toolSource, workSubject } from '../../imports/api/common/tool-boards.mjs'
import { undoWithMoves } from '../methods/board-moves.mjs'
import { recordedUndo } from '../methods/workshop-replace.mjs'
import { withItems, withoutExamples } from './board.mjs'

const fail = (status, code, message) => Object.assign(new Error(message), { status, code })
const SOME_STAY = 'Some of these cards hold what you wrote, so they are not cleared together. Take off the ones you do not want.'
const gone = () => fail(404, 'not_found', 'This slate is unavailable.')
// a refusal of the integrations code, as the board says it; anything else is a read that failed
const STATES = Object.freeze({ not_connected: 'connect', not_found: 'connect', needs_sign_in: 'sign_in', not_allowed: 'not_allowed', tools_changed: 'not_allowed' })

/**
 * deps: {
 *   resolveSlateForUser(shareId, userId) → { slate, canEdit } | null
 *   saveCore
 *   readItems(principal, { ref, subject, scope })   hooks.mjs readToolItems
 *   mayRead(principal, slate) → boolean | 'guest'   false for a student's account and a class's slate; a guest signs up first
 *   alone(slate) → boolean                          whether nobody else can open the slate; where others can, their tool is
 *                                                   read only on the owner's own press
 *   connectedTools(userId) → [{ name, cardId }]
 *   answeredOn(slate, noteIds) → Set of those notes that somebody commented or voted on
 *   now?()
 * }
 */
export function createToolBoards(deps) {
  const now = deps.now || Date.now

  async function owned(principal, shareId) {
    if (!principal?.userId || typeof shareId !== 'string' || !/^[A-Za-z0-9]{1,40}$/.test(shareId)) throw gone()
    const access = await deps.resolveSlateForUser(shareId, principal.userId)
    if (!access?.canEdit || access.slate?.userId !== principal.userId) throw gone()
    return access.slate
  }

  // Boards' cards and what the slate says of them, in one write, made on the slate as it stands at the save.
  const save = (principal, slate, change) => deps.saveCore.save({
    slateId: slate._id, actor: principal, source: 'workshop', conditions: { userId: principal.userId },
    build(current) {
      const set = {}, inc = {}
      for (const [boardId, source] of Object.entries(current.options?.boardSource ?? {})) {
        const board = slateAsBoard(current, boardId)
        const next = change(source, boardId, board?.creative?.model?.workshop ?? null)
        if (!next) continue
        if (next.source !== undefined) set['options.boardSource.' + boardId] = next.source
        if (!next.workshop) continue
        const write = boardSaveWrite(board, current, { model: { ...board.creative.model, workshop: next.workshop }, revision: board.creative.revision, undo: next.undo?.(board.creative) ?? null })
        Object.assign(set, write.set)
        Object.assign(inc, write.inc)
      }
      return Object.keys(set).length ? { set, inc } : null
    },
  })

  async function readBoard(principal, slate, boardId, asked, keep) {
    const source = slate.options?.boardSource?.[boardId]
    if (source?.from !== 'tool' || !source.subject) throw fail(409, 'not_from_a_tool', 'This board is not one from a tool.')
    const may = await deps.mayRead(principal, slate)
    if (!may) throw fail(403, 'not_here', 'No tool is read for a class’s slate or a student’s account.')
    // the one question: one of the names shown, or everything
    const scope = asked === undefined ? source.scope ?? null : asked
    if (scope !== null && !(source.scopes ?? []).some((item) => item.key === scope)) throw fail(400, 'invalid_request', 'Choose one of the names shown.')
    let found = null, state = may === 'guest' ? 'sign_up' : null
    if (!state) try { found = await deps.readItems(principal, { ref: source.ref, subject: source.subject, scope }) } catch (error) { state = STATES[error?.code] ?? 'failed' }
    const stays = (stored) => ((keep ?? stored.keep) === true ? { keep: true } : {})
    let answer = null
    await save(principal, slate, (stored, id, workshop) => {
      if (id !== boardId || stored?.from !== 'tool' || !workshop) return null
      if (!found) {
        const { keep: _was, ...rest } = stored
        answer = { ...rest, ...stays(stored), state, held: workshop.cards.filter(isItemCard).length }
        return { source: answer }
      }
      const filled = withItems(workshop, source, found.items, { now: now() })
      const { scopes, scopeKind } = scope === null ? found : stored
      answer = {
        ...toolSource(source), state: filled.count || found.total > 0 ? 'filled' : 'none', readAt: new Date(now()), count: filled.count, more: Math.max(0, found.total - filled.open),
        partial: found.partial, scope, scopes: scopes ?? [], scopeKind: scopeKind ?? null, ...stays(stored),
      }
      return { source: answer, workshop: filled.workshop }
    })
    if (!answer) throw gone()
    return answer
  }

  async function read(principal, { shareId, boardId = 'main', scope, keep } = {}) {
    const slate = await owned(principal, shareId)
    if (keep === false) {
      let source = null
      await save(principal, slate, (stored, id) => {
        if (id !== String(boardId) || stored?.from !== 'tool') return null
        const { keep: _was, ...rest } = stored
        return { source: source = rest }
      })
      if (!source) throw gone()
      return { source }
    }
    return { source: await readBoard(principal, slate, String(boardId), scope, keep === true ? true : undefined) }
  }

  async function fill(principal, { shareId } = {}) {
    try {
      const slate = await owned(principal, shareId)
      for (const [boardId, source] of Object.entries(slate.options?.boardSource ?? {})) {
        if (source?.from !== 'tool' || !source.subject || source.state !== 'unread' || source.shared) continue
        if (await deps.alone(slate)) await readBoard(principal, slate, boardId)
        else await save(principal, slate, (stored, id) => (id === boardId ? { source: { ...stored, shared: true } } : null))
      }
      const now = await owned(principal, shareId)
      return { sources: now.options?.boardSource ?? {}, revision: now.revision ?? 0 }
    } catch (error) {
      // the slate is made and says its board is unread, with Try again: never what the tool said
      console.warn('[board-source] not filled:', error?.code || error?.name)
      return null
    }
  }

  async function make(principal, { shareId, message } = {}) {
    const access = principal?.userId && typeof shareId === 'string' ? await deps.resolveSlateForUser(shareId, principal.userId) : null
    if (!access?.canEdit) throw gone()
    const words = String(message ?? '').slice(0, 400)
    const { slate } = access
    const tools = await deps.connectedTools(principal.userId)
    const tool = toolOfBoard({ tools, words: [words], asked: true })
    if (!tool?.subject) throw fail(400, 'invalid_request', 'Name the tool and what to bring from it.')
    if (slate.userId !== principal.userId) return { reply: `Slatebox puts what is in your ${tool.name} only on a slate of your own. Ask for it on a new slate.` }
    if (!await deps.mayRead(principal, slate)) return { reply: NOT_IN_CLASS }
    const of = (source) => source?.from === 'tool' && source.ref === tool.ref && source.subject === tool.subject
    const here = slateBoards(slate).map((board) => board.id).find((id) => of(slate.options?.boardSource?.[id]))
    if (here) {
      const source = await readBoard(principal, slate, here)
      return { reply: `That board is here already, and was read again. ${sourceReply(source)}`, sources: { ...slate.options.boardSource, [here]: source } }
    }
    if (slateBoards(slate).length >= MAX_BOARDS) return { reply: `A slate holds ${MAX_BOARDS} boards, and this one has them. Ask for it on a new slate.` }
    const [, many] = workSubject(tool.ref, tool.subject).what
    const workshop = validateWorkshop(lanesBoard(tool, `My ${tool.name} ${many}`))
    let titled = null
    await deps.saveCore.save({
      slateId: slate._id, actor: principal, source: 'operations', conditions: { userId: principal.userId },
      build(current) {
        const placed = componentPlacing(current, workshop)
        const name = boardNamesSlate(current, workshop)
        titled = name['options.name'] ?? null
        return { set: { ...placed.set, ...name, ['options.boardSource.' + placed.boardId]: toolSource(tool) }, inc: { nativeConversationRevision: 1 } }
      },
    })
    const sources = (await fill(principal, { shareId }))?.sources
    const source = Object.values(sources ?? {}).find(of) ?? toolSource(tool)
    // two tools in one sentence: one board is one tool's, and the other is not left out in silence
    const other = Object.entries(WORK_TOOLS).find(([ref, item]) => ref !== tool.ref && item.say.test(words))?.[1].name
    return { reply: `Here is the board. ${sourceReply(source)}${source.state === 'filled' ? ` ${FILLED_WORDS.moves(tool.name)}` : ''}${other ? ` It holds ${tool.name} only: ask for ${other} next, and it gets a board of its own.` : ''}`, ...(sources && { sources }), ...(titled && { named: titled }) }
  }

  async function examples(principal, { shareId, keep = false, some = false } = {}) {
    const slate = await owned(principal, shareId)
    const held = Object.values(slate.options?.boardSource ?? {}).filter((source) => source?.from === 'examples')
    if (keep !== true && (some === true || (held.length && held.every((source) => source.some)))) throw fail(409, 'holds_own', SOME_STAY)
    // a card somebody commented or voted on is no longer only an example
    const notes = new Map(keep === true ? [] : slateBoards(slate).flatMap((board) => cardNotesOf(board).map((note, at) => [note, `${board.id} ${board.model.workshop.cards[at].id}`])))
    const answered = new Set([...(notes.size && await deps.answeredOn?.(slate, [...notes.keys()])) || []].map((note) => notes.get(note)))
    const cleared = new Map()
    await save(principal, slate, (source, boardId, workshop) => {
      if (source?.from !== 'examples' || Boolean(source.some) !== (some === true)) return null
      if (keep === true || !workshop) return { source: null }
      const { workshop: after, gone } = withoutExamples(workshop, source, (id) => answered.has(`${boardId} ${id}`))
      cleared.delete(boardId)
      // what is said of them stays with those that went: an Undo brings the cards and the words beside them back
      const said = { source: sourceOf(source, gone) }
      return !gone.length ? said : { ...said, workshop: after, undo: ({ revision, undo }) => {
        cleared.set(boardId, { boardId, before: workshop, after, revision: revision + 1, gone })
        return undoWithMoves(recordedUndo(workshop, revision + 1, principal.userId), undo?.moves, workshop, after, principal.userId)
      } }
    })
    return { cleared: [...cleared.values()] }
  }

  return { read, fill, make, examples }
}
