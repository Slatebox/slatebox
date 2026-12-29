// The notes a page saw go and come back: deleted (by its person or a teammate), then put back by an undo or a redo, its
// own or one from the room. The page's save base may still have such a note while the stored slate lost it with someone's
// save in between, so a save that says the slate holds that undo names them (slate-save-patch.mjs `back`). A note someone
// deleted that this page has not heard of never went here, so it is not among them and stays deleted.
//
// The other way round, a note may go from the screen though nobody took it away: someone's whole slate was written by a page
// that never had it (one from before 3D, whose undo cannot say which notes are gone; an agent saved the note, and the room
// was not told). The page's next save says nothing of such a note (`lost`): whoever did take a note away saves that.
//
// Nor does a teammate's undo that only repeats it: it lists every note its page once had and lacks now, also one an agent took away
// and somebody's save brought back. Where anyone changed that note by its name here since, or put it back by an undo, the list alone
// takes nothing away. (An undo that only changes it is no such change: one from before the agent's edit does too. A note nobody worked on goes, as the agent meant.)
//
// Known limit: only notes are followed. Words, or a line between two notes that stayed, taken back by an undo after
// someone's save had stored the change are not in the page's patch either, so the stored slate keeps them as they were.
//
// MIT, runs without Meteor (scripts/slate-save-stale.test.mjs).
import { notesNamed } from './own-words.mjs'

const list = (value) => (Array.isArray(value) ? value : [])
const idsIn = (snapshot) => {
  try {
    const slate = typeof snapshot === 'string' ? JSON.parse(snapshot) : snapshot
    return Array.isArray(slate?.nodes) ? new Set(slate.nodes.map(note => note?.options?.id).filter(Boolean)) : null
  } catch { return null }
}

/** `known`: the ids of the notes the slate has as the page starts to follow them (before it is drawn). */
export function followNotes(known = []) {
  const here = new Set(known)
  const gone = new Set()
  const back = new Map() // id -> when it came back, by count
  let count = 0
  let undos = 0 // whole-slate replacements heard
  let undosSaved = 0
  let turn = 0 // changes heard
  const said = new Map() // id -> when it was last said to be taken away, by anyone
  const worked = new Set() // ids somebody changed here, and nobody took away by name since
  let others = [] // other people's whole slates: { at, ids }
  const went = (id) => { here.delete(id); back.delete(id); gone.add(id) }
  const came = (id) => {
    here.add(id)
    said.delete(id)
    others.forEach(({ ids }) => ids.add(id))
    if (gone.delete(id)) { count += 1; back.set(id, count) }
  }
  return {
    /** A change to the slate, this page's own or (`own` false) someone else's, in the order the page draws them. */
    heard(pkg, own = true) {
      for (const one of Array.isArray(pkg) ? pkg : [pkg]) {
        const id = one?.data?.id
        turn += 1
        if (one?.type === 'onNodeDeleted' && id) { went(id); said.set(id, turn); worked.delete(id); continue }
        if (one?.type === 'onNodeAdded' && id) came(id)
        if (one?.type === 'onSlateReplaced') {
          const ids = idsIn(one.data?.snapshot)
          if (ids) { undos += 1; [...here].filter(note => !ids.has(note)).forEach(went); ids.forEach(came) }
          // (what one step took away; the notes that are gone, where that list is whole or this person's own)
          const { did, removed, removedInFull } = one.data ?? {}
          for (const gone of list(did?.removed)) worked.delete(gone)
          for (const added of list(did?.added)) worked.add(added)
          for (const gone of [...list(did?.removed), ...(own || removedInFull === true ? list(removed) : [])]) if (!worked.has(gone)) said.set(gone, turn)
          if (ids && !own) others.push({ at: turn, ids })
        } else notesNamed(one?.data).forEach((each) => worked.add(each))
      }
    },
    /**
     * What came back and is not saved yet, to hand to `saved` once a save of it is answered: { ids, undos, said }. `said`:
     * an undo was heard since the last save that named what came back. Without one, a new undo marker is from an undo this
     * page was not told of: it can't say what that brought back, and the save goes as it did before pages said so.
     */
    back: () => ({ ids: new Map(back), undos, said: undos > undosSaved, turn }),
    /** The notes somebody changed here, or put back, and nobody took away by name since. */
    worked: () => [...worked],
    /** Of these notes, which the page no longer has: those someone's whole slate left out and nobody said they took away. */
    lost: (ids) => ids.filter((id) => !said.has(id) && others.some((one) => !one.ids.has(id))),
    /**
     * A save of these was answered. `held`: the ids it named, null when it named none (no new marker): then an undo heard
     * is not saved yet, its marker still to come. A note that went and came back again since stays.
     */
    saved(sent, held = null) {
      // (what the page then had is its new save base: what went before it is not asked about again)
      if (sent) { others = others.filter(({ at }) => at > sent.turn); for (const [id, at] of said) if (at <= sent.turn) said.delete(id) }
      if (!sent || (sent.said && !held)) return
      undosSaved = Math.max(undosSaved, sent.undos)
      for (const [id, when] of sent.ids) if (back.get(id) === when && (!held || held.has(id))) back.delete(id)
    },
  }
}

/**
 * The canvas's events, with every change it reports handed to `heard` first: this page's own (onSlateChanged) and other
 * people's (onCollaboration), from the first one, before the slate is there to ask. What fails there never keeps the change from the canvas.
 */
export function hearing(events, heard) {
  const first = (handler, own) => (pkg, ...rest) => {
    try { heard(pkg, own) } catch (error) { console.warn('What came back on this slate is not followed:', error?.message ?? error) } // eslint-disable-line no-console
    return handler?.(pkg, ...rest)
  }
  return { ...events, onSlateChanged: first(events.onSlateChanged, true), onCollaboration: first(events.onCollaboration, false) }
}
