// The words of a note whose text field is still open are nowhere but in that field. While somebody types they are kept in this
// browser, for that person and slate alone, and go as the field closes; a page that went away with the field open (a closed tab,
// a crash, an empty battery) finds them again at the next open. Nobody else sees them and nothing is sent.
//
// Plain data over a Storage, no page (scripts/typed-note-words.test.mjs); the listening is imports/api/client/typedWords.js.

import { TYPED_PREFIX } from './clear-browser-storage.mjs'

/** slatebox:typed:<person>:<slate>:<page>:<note>. A browser's page has a name of its own: two tabs never write over each other. */
export { TYPED_PREFIX }
export const KEPT_MS = 7 * 24 * 60 * 60 * 1000

const keysOf = (storage) => {
  const keys = []
  try { for (let i = 0; i < storage.length; i += 1) keys.push(storage.key(i)) } catch { return [] }
  return keys.filter((key) => typeof key === 'string')
}
const remove = (storage, key) => { try { storage?.removeItem(key) } catch { /* storage is blocked */ } }
const read = (storage, key) => {
  try {
    const kept = JSON.parse(storage.getItem(key))
    return kept && typeof kept.noteId === 'string' && typeof kept.text === 'string' && typeof kept.opened === 'string' && Number.isFinite(kept.at) ? kept : null
  } catch { return null }
}

/**
 * What this page keeps, and what an earlier one left.
 * `userId`: null for a visitor without an account (their storage is the tab's own). `cleared`: whether this person's words were
 * cleared since the page was opened (a sign-out, here or in another tab): nothing is written after that.
 */
export function typedWords({ storage, userId = null, slateId, page, now = Date.now, cleared = () => false }) {
  const whose = `${userId ?? ''}:${slateId}:`, own = TYPED_PREFIX + whose
  const last = new Map() // note → the words last written, so that nothing is written twice
  const drop = (noteId) => { if (last.delete(noteId)) remove(storage, `${own}${page}:${noteId}`) }
  return {
    page,
    /** Whether this page keeps words now: its field is still open. */
    typing: () => last.size > 0,
    /** { noteId, text, opened: what the field said as it opened, saved: the slate has the note, note: a new note's place } */
    keep({ noteId, text, opened, saved = true, note = null }) {
      if (text === opened) return drop(noteId)
      if (last.get(noteId) === text || cleared()) return undefined
      last.set(noteId, text)
      try { storage?.setItem(`${own}${page}:${noteId}`, JSON.stringify({ whose, noteId, text, opened, saved, note, at: now() })) } catch { /* full or blocked: the typing goes on */ }
      return undefined
    },
    drop,
    /** What other pages of this person left on this slate, one for each note, the latest first. What is too old goes. */
    waiting() {
      const found = new Map()
      for (const key of keysOf(storage)) {
        if (!key.startsWith(own) || key.startsWith(`${own}${page}:`)) continue
        const kept = read(storage, key)
        if (!kept || kept.whose !== whose || now() - kept.at >= KEPT_MS) { remove(storage, key); continue }
        if (!(found.get(kept.noteId)?.at >= kept.at)) found.set(kept.noteId, { ...kept, page: key.slice(own.length).split(':')[0] })
      }
      return [...found.values()].sort((a, b) => b.at - a.at)
    },
    /** The words have been given back, or their person let them go: every page's copy for this note goes. */
    settle(noteId) {
      for (const key of keysOf(storage)) if (key.startsWith(own) && read(storage, key)?.noteId === noteId) remove(storage, key)
      last.delete(noteId)
    },
  }
}

/**
 * What becomes of kept words now that the slate is open again. `note`: { text } as the slate has it, or null.
 * 'none' they arrived after all · 'back' put back, the note says what it said · 'choose' somebody changed it: theirs or mine ·
 * 'make' the slate never got the note: it comes back in its place · 'gone' no note to put them in: told, to be copied.
 */
export function whatNow(kept, note, { mayEdit = true } = {}) {
  if (note && (note.text ?? '') === kept.text) return 'none'
  if (!mayEdit) return 'gone'
  if (!note) return !kept.saved && kept.note ? 'make' : 'gone'
  return (note.text ?? '') === kept.opened ? 'back' : 'choose'
}
