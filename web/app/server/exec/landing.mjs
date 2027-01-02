// What Slatebox's own agent makes on an empty slate of the person who asked is saved at once: there is nothing there that a Keep
// would protect. Everywhere else, and as soon as anybody has something on it, it waits for Keep or Discard as ever.
// Decided from the slate as it is stored, before the drawing is made and once more in the very save that puts it there (stillEmpty).
import { slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { isCourseSlate } from '../learn/course-mark.mjs'
import { onePlan } from './waiting.mjs'
import { previewIsEmpty } from '../../imports/api/common/conversation-preview.mjs'

// What only draws on the slate it was asked on. Anything else a program may do (invite, share, comment) is for the person to press.
const DRAWS = new Set(['slates.applyOperations', 'infographics.create', 'presence.plan', 'presence.step'])
// What is only told beside a drawing; any other warning is a question, and Keep is its answer.
const TOLD = new Set(['design_check', 'own_facts', 'said_left', 'words_lost'])

const boardsOf = (slate) => slateBoards(slate).map(({ id, revision }) => ({ id, revision: revision ?? 0 }))

// The boards the start page's talk built for this very request, as it built them, and the drawing it planned beside them.
function begunFor(slate, message, boards) {
  const talk = slate.options?.startTalk
  return talk?.state === 'built' && typeof talk.drawBrief === 'string' && talk.drawBrief === String(message ?? '').trim()
    && boards.length === (talk.added?.length ?? 0) + (talk.fallback ? 1 : 0) && boards.every(({ revision }) => revision === 0)
}

/**
 * Whether this slate is this person's own and holds nothing yet, or (beside) only what the start page put there for this request. too: a
 * board they asked for together with the design that is there by now ("a flyer and a board"): notes are no hindrance, another board is.
 */
export function emptyForThem(slate, userId, { message = '', beside = true, too = false } = {}) {
  if (!slate || !userId || slate.userId !== userId || (slate.nodes?.length && !too) || slate.archivedDate || slate.library?.mode === 'review' || slate.classCopy === true || isCourseSlate(slate)) return false
  const boards = boardsOf(slate)
  return boards.length ? beside && begunFor(slate, message, boards) : !slate.creative
}

const notEmpty = () => Object.assign(new Error('Something is on this slate now.'), { code: 'slate_changed', details: { notEmpty: true } })
/** Whether a save was refused because the slate is no longer empty (stillEmpty). */
export const refusedAsFull = (error) => error?.details?.notEmpty === true || error?.details?.details?.notEmpty === true

/** For the save itself: throws when the slate it is about to change is not the empty one it was made for, or its person stopped it (p.left). */
export const stillEmpty = (userId, about = {}, p = null) => (current) => { if (p?.left || !emptyForThem(current, userId, about)) throw notEmpty() }

const drawn = (writes) => (writes ?? []).filter(({ method }) => !method.startsWith('presence.'))
/** The one plan that is all of a drawing (what can be previewed again on a slate that is no longer empty), or null. */
export const solePlan = (writes) => onePlan(drawn(writes))

/** Whether a drawing may land by itself: it only draws here, asks nothing, and is not one of several to choose from. */
export const landsAlone = (shown, writes, shareId) =>
  Boolean(writes?.length) && writes.every(({ method, input }) => DRAWS.has(method) && (method.startsWith('presence.') || input?.shareId === shareId))
  && !(shown.warnings ?? []).some(({ rule }) => !TOLD.has(rule)) && !(shown.drawing?.candidates?.length > 1) && !previewIsEmpty(shown)

/**
 * ofClass(shareId): whether it is a class's slate or was made from one (classroom/outside-search.mjs; the slate a person opens doesn't
 * say the second); waiting(slateId): whether an agent's suggestions wait for somebody there.
 * → { may(slate, userId, { message }) }: whether what is made on this slate now may land by itself.
 */
export function createLanding({ ofClass, waiting }) {
  return {
    async may(slate, userId, about = {}) {
      if (!emptyForThem(slate, userId, about)) return false
      const inTheWay = await Promise.all([ofClass(slate.shareId), waiting(slate._id)])
      return !inTheWay.some(Boolean)
    },
  }
}

/** A request's own name, given by its page (view.lands): the same request sent again after a lost connection has the same one. */
export const isRequestName = (name) => typeof name === 'string' && /^[A-Za-z0-9]{17}$/.test(name)
/** Whether what a preview is asked with (its method's arguments) goes on an empty slate by itself: new words under a name. */
export const landsByName = (shareId, message, history, selection, view) => isRequestName(view?.lands) && !view.revise && typeof message === 'string'

/**
 * The request sent again is on the slate already, and nobody here remembers more of it (another server put it there, or a while ago):
 * what its page asks to land then, which answers that it is there. Null when it is not.
 */
export function landedBefore(slate, userId, name) {
  const last = slate?.lastNativeCanvasProposal
  if (!isRequestName(name) || last?.ask !== name || last.uid !== userId) return null
  return { id: last.id, mode: last.boardId ? 'play' : 'draw', format: 'drawing', provider: 'ai', labels: [], links: 0, changes: [], removed: [], warnings: [], calls: [], lands: true }
}

/**
 * What is to land when its page asks for it, and by itself when that page went away before it could (its tab was closed, its connection
 * was lost). One request, one drawing: a page that comes back sends again what was not answered, by the name the request has, and is
 * given what is there, on its way or on the slate by then, made and counted once. (One server's own; landedBefore for the others.)
 * What its person stopped or threw away, and what they asked for before their newest request on that slate, never lands by itself.
 */
export function createArrivals({ keepMs = 120_000 } = {}) {
  const made = new Map() // per-pod: what is being made or was made a moment ago, by its request
  const keyOf = ({ userId, shareId, name }) => JSON.stringify([userId, shareId, name])
  const stop = (one) => {
    if (one.p?.kept) return
    one.left = true
    if (one.p) Object.assign(one.p, { left: true, lands: false })
  }
  function leave({ userId, shareId }) {
    for (const one of made.values()) if (one.userId === userId && one.shareId === shareId) stop(one)
  }
  return {
    /** They stopped it, threw it away or asked for something else: nothing they asked for here before this moment lands by itself. */
    leave,
    /**
     * make(left) → { shown, p } (p: what is to land, or null); left() says whether it was stopped meanwhile. → the same, with again: true
     * when this very request was answered or is being answered already; without `lands` when it was stopped.
     */
    async once({ userId, shareId, name }, make) {
      const key = keyOf({ userId, shareId, name }), was = made.get(key)
      if (was) {
        const there = await was.answer.catch(() => null)
        if (there) {
          const { lands, ...waits } = there.shown
          return { ...there, shown: lands && !was.left ? there.shown : waits, again: true }
        }
      }
      leave({ userId, shareId })
      const mine = { userId, shareId, left: false, p: null }
      mine.answer = make(() => mine.left)
      made.set(key, mine)
      const forget = () => { if (made.get(key) === mine) made.delete(key) }
      mine.answer.then(({ p }) => {
        if (!p) { forget(); return }
        mine.p = p
        if (mine.left) stop(mine)
        setTimeout(forget, keepMs).unref?.()
      }, forget)
      return mine.answer
    },
    /** What was made under this id for them, on whichever connection, or null. */
    find: (userId, id) => [...made.values()].find(({ p }) => p?.id === id && p.uid === userId)?.p ?? null,
    /** land() when this connection is gone and p still waits for its page. */
    whenGone(connection, p, land) {
      connection.onClose?.(() => {
        if (p.lands !== true || p.kept || p.left) return
        p.lands = false
        Promise.resolve().then(land).catch((error) => console.warn('[landing] not saved after its page left:', error?.error || error?.message)) // eslint-disable-line no-console
      })
    },
  }
}
