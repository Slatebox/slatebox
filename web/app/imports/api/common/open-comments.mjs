// Notes somebody still talks about: those with an open comment by a person other than the one who acts. What would take such a
// note away unasked leaves it there (an agent's undo, a synced diagram); a person's own Undo works as always, and says it.
//
// MIT, no Meteor, no React (scripts/undo-comments.test.mjs).

/** The open comments people wrote, by note: noteId → the names of who wrote them. rows: comments as stored; but: whose own don't count. */
export function openComments(rows, but = null) {
  const notes = new Map()
  for (const row of rows ?? []) {
    if (!row?.nodeId || row.resolved || row.fromAgent || (but && row.createdByUserId === but)) continue
    if (!notes.has(row.nodeId)) notes.set(row.nodeId, new Map())
    notes.get(row.nodeId).set(row.createdByUserId ?? row.createdByUserName, String(row.createdByUserName ?? '').trim() || 'Someone')
  }
  return new Map([...notes].map(([id, people]) => [id, [...people.values()]]))
}

/** "Ben", "Ben and Cara", "Ben and 2 others". */
export const whoOf = (names) => (names.length > 2 ? `${names[0]} and ${names.length - 1} others` : names.join(' and '))

const clip = (words) => { const line = String(words ?? '').replace(/\s+/g, ' ').trim(); return line.length > 40 ? `${line.slice(0, 39)}…` : line }

/**
 * What a person's Undo (or Redo) says when it took notes away that somebody else has an open comment on, or null.
 * gone: the ids of the notes it took away; rows: the slate's comments; me: this person's id; wordsOf(id): what a note said.
 */
export function tookCommented({ gone, rows, me, wordsOf = () => '', redo = false }) {
  const talked = openComments((rows ?? []).filter(({ nodeId }) => gone?.includes(nodeId)), me)
  if (!talked.size) return null
  const people = new Map()
  for (const row of rows) if (talked.has(row.nodeId) && !row.resolved && !row.fromAgent && row.createdByUserId !== me) people.set(row.createdByUserId, String(row.createdByUserName ?? '').trim() || 'Someone')
  const back = redo ? 'Undo' : 'Redo', who = whoOf([...people.values()]), words = talked.size === 1 ? clip(wordsOf([...talked.keys()][0])) : ''
  return talked.size === 1 ? `${who} commented on ${words || 'a note this took away'}. ${back} brings it back.` : `${who} commented on notes this took away. ${back} brings them back.`
}

/**
 * What a page keeps to say it (Canvas.jsx, UndoRedoControls.jsx): know(notes, rows) as the slate and its comments stand, heard(pkg)
 * the page's own changes, said(outcome, rows, me) once a step of the history is done.
 */
export function createUndoTalk() {
  const words = new Map()
  let took = null
  return {
    know(notes, rows) {
      const on = new Set((rows ?? []).map(({ nodeId }) => nodeId))
      for (const { options } of notes ?? []) if (on.has(options?.id)) words.set(options.id, options.text)
    },
    heard(pkg) { if (pkg?.type === 'onSlateReplaced' && ['undo', 'redo'].includes(pkg.data?.action)) took = pkg.data.removed ?? null },
    said(outcome, rows, me) {
      const gone = took
      took = null
      return outcome?.done && gone?.length ? tookCommented({ gone, rows, me, wordsOf: (id) => words.get(id), redo: outcome.action === 'redo' }) : null
    },
  }
}

const THEIRS = /^Someone else changed that since/
/** The engine's sentence about somebody else's change, for a step that did take something back: "nothing of yours" isn't said then. */
export function undoSaid({ message, done, skipped, action }) {
  if (!message || !done || !THEIRS.test(message)) return message || null
  const did = action === 'redo' ? 'made again' : 'taken back'
  return skipped ? `Someone else changed your ${action === 'redo' ? 'next' : 'last'} step since, so it stays. The one ${action === 'redo' ? 'after' : 'before'} it was ${did}.` : `Someone else changed part of that since, so that part stays. The rest was ${did}.`
}
