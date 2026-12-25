// Notes the canvas grows to fit their words are stored at the size the canvas draws them.
//
// The engine grows a note whose words run past it as it draws it (slateboxjs Node.fitHeightToText: on load, a note
// added here or by the room, an agent's run). The stored size stayed the smaller one, so every other picture of the
// slate (the server's first view of /canvas, the SVG export, Present) drew such a note, and the ends of its lines, from
// a box the canvas never shows: on TEST 55d34d54ef 15 of 20 line ends started up to 21.9 px off (r23-1215 line walk).
//
// The engine tells the page which notes it grew as it drew them (events.onNotesSettled: each note's size now and the
// size it was drawn from). This writes the settled sizes back, once, for a person who may edit the slate:
//   - who: only a page whose person may edit it here and now (not view-only, not comment-only, not a phone in view
//     mode, not an embed, not a guest without edit rights). Any other page drops what it is told.
//   - when: only once this page's person has changed something on the slate in this visit (ownChanges: their saved
//     edit, an undo of theirs, a board change or an agent's change they kept). A page that only opened, zoomed,
//     presented or looked in 3D writes nothing; what it was told waits for that first change. Meanwhile the save base
//     is told the grown size (heldInBase), so no save of the page (the leave save as it closes, a retry of an unsaved
//     change) sends it either; the first change points the base back (settleIntoBase) and the writer saves it.
//   - only in the room: a page out of its live room (a laptop that slept, a relay that is blocked) may not have heard a
//     teammate's size. Its sizes wait until it is back and has drawn what the room holds (inRoom); then a note whose
//     size is no longer the one it grew to (a teammate's came in) is left to theirs.
//   - how often: the notes told within a quiet spell (SETTLE_QUIET_MS) are kept in one save, so a slate's load (drawn
//     in slices) saves once. The save waits for the page's fonts (ready(): notes drawn before their web font loaded
//     are fitted again once it has, and join the same save). A batch with nothing the server lacks saves nothing.
//   - what: the page's save sends what changed since what it knows the server holds (its save base,
//     slate-save-patch.mjs). A note grown before that base was taken is in the base at its grown size already, so the
//     base is told the size the note was drawn from (what the server holds) and the save sends the settled size.
//   - not: a note the page's base does not hold (a note a teammate just added, which their own save stores, or one
//     this page has not saved yet, which its own save stores grown). Such a note is looked for again a few times (an
//     agent's run joins the base only once it is drawn) and then dropped.
//   - never: sent to the room (every open canvas grows the note itself), recorded for undo, counted as the person's
//     own edit (no save nudge, no "Keep" offer), or a whole-slate save.

/** A quiet spell after the last note told before the settled sizes are saved. */
export const SETTLE_QUIET_MS = 1200
/** How many times a note the save base does not hold yet is looked for again. */
export const SETTLE_RETRIES = 3
/** How long a page out of its live room waits before it looks again (held sizes are kept meanwhile). */
export const SETTLE_AWAY_MS = 5000

const text = (value) => JSON.stringify(value ?? null)

/**
 * Resolves once the page's fonts have loaded and been laid out, or after `capMs`: a frame, every face still
 * loading (document.fonts.ready is a new promise each time loading starts), two frames, a short pause. The engine
 * fits notes drawn before then once more (slateboxjs Slate.recheckWhenFontsReady); they join the same save.
 */
export function fontsSettled({ doc = globalThis.document, frame = (fn) => globalThis.requestAnimationFrame(fn), capMs = 3000, pauseMs = 150 } = {}) {
  const fonts = doc?.fonts
  const nextFrame = () => new Promise((resolve) => { frame(resolve) })
  const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
  const settle = async () => {
    if (!fonts?.ready) return
    await nextFrame()
    for (let i = 0; i < 5 && fonts.status === 'loading'; i++) await Promise.resolve(fonts.ready).catch(() => {})
    await nextFrame()
    await nextFrame()
    await pause(pauseMs)
  }
  return Promise.race([settle(), pause(capMs)])
}

/**
 * Whether this page may store the settled sizes: a person who may edit this slate here and now.
 * access: { isEditable, isReadOnly, isCommentOnly } as the page holds it; engine: the slate engine (its isReadOnly
 * covers the page's view-only modes and a relay that lets this socket only read).
 */
export function maySettle({ access, engine, embed = false } = {}) {
  if (embed || !access?.isEditable || access.isReadOnly || access.isCommentOnly) return false
  if (engine?.isReadOnly?.() || engine?.isCommentOnly?.()) return false
  return true
}

/**
 * Point the save base at the size the server holds for each settled note it holds at the size the canvas grew it
 * to, so the page's next save sends the settled size. → { ready: ids the next save carries, waiting: ids the base
 * does not hold }. `live(id)` is the note's options as the page has them now ({ width, height }) or null.
 */
export function settleIntoBase(base, notes, live) {
  const ready = []
  const waiting = []
  for (const { id, before } of notes) {
    const now = live(id)
    if (!now) continue
    const held = base?.notes?.get?.(id)
    if (!held) {
      waiting.push(id)
      continue
    }
    let differs = false
    for (const key of ['height', 'width']) {
      const path = `options.${key}`
      if (held[path] !== text(now[key])) differs = true
      else if (Number.isFinite(before?.[key]) && before[key] !== now[key]) {
        held[path] = text(before[key])
        differs = true
      }
    }
    if (differs) ready.push(id)
  }
  return { ready, waiting }
}

/**
 * Point the save base at the size the canvas grew each note to, so that no save sends it while it is held (before
 * the person's first change). settleIntoBase points it back at the size it was drawn from.
 */
export function heldInBase(base, notes, live) {
  for (const { id, before } of notes) {
    const now = live(id)
    const held = base?.notes?.get?.(id)
    if (!now || !held) continue
    for (const key of ['height', 'width']) {
      if (Number.isFinite(before?.[key]) && held[`options.${key}`] === text(before[key])) held[`options.${key}`] = text(now[key])
    }
  }
}

/**
 * The page's writer. slate(): the page's slate (its engine is slate.v2 ?? slate, its save base slate.saveBase);
 * canWrite(): maySettle for the page now; save(): the page's own save (saveSlateLite, not as the person's edit);
 * ready(): resolves once the page's fonts have loaded (document.fonts.ready, capped).
 * ownChanges(heard): calls heard() at each change this page's person makes here, → a function that stops it.
 * inRoom(): resolves true while the page is in its live room with everything it holds drawn (or has no room).
 * → { onNotesSettled(notes), dispose(), saves() }.
 */
export function createSettledWriter({ slate, canWrite, save, ready = null, ownChanges = null, inRoom = null, quietMs = SETTLE_QUIET_MS,
  retries = SETTLE_RETRIES, awayMs = SETTLE_AWAY_MS, setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  const pending = new Map()
  const live = (id) => {
    const options = (slate?.()?.v2 ?? slate?.())?.nodes?.one?.(id)?.options
    return options && Number.isFinite(options.width) && Number.isFinite(options.height) ? options : null
  }
  // Without ownChanges every told note is written; with it, only after the person's first change here.
  let changed = !ownChanges
  const stopOwn = ownChanges?.(() => {
    if (disposed || changed) return
    changed = true
    if (pending.size && !flushing) schedule()
  })
  let timer = null
  let saving = null
  let saved = 0
  let disposed = false
  let flushing = false

  const schedule = (ms = quietMs) => {
    if (timer !== null) clearTimer(timer)
    timer = setTimer(() => { timer = null; flush() }, ms)
  }

  async function flush() {
    if (disposed) return
    if (saving) {
      // A save under way: this batch goes after it, as its own.
      await saving.catch(() => {})
      if (disposed) return
    }
    // Notes still to be fitted in their own face join this save (they are told while it waits).
    if (ready) {
      flushing = true
      try {
        await ready()
      } catch {
        // The fonts are the page's to load: a failure there saves what is told.
      } finally {
        flushing = false
      }
      if (disposed) return
      if (timer !== null) {
        clearTimer(timer)
        timer = null
      }
    }
    if (inRoom) {
      flushing = true
      let joined = false
      try {
        joined = await inRoom()
      } catch {
        // (not known: as out of the room)
      } finally {
        flushing = false
      }
      if (disposed) return
      if (!joined) {
        schedule(awayMs)
        return
      }
      if (timer !== null) {
        clearTimer(timer)
        timer = null
      }
    }
    const current = slate?.()
    if (!current || !canWrite?.()) {
      pending.clear()
      return
    }
    // (each note is read once a look)
    const seen = new Map()
    const looked = (id) => {
      if (!seen.has(id)) seen.set(id, live(id))
      return seen.get(id)
    }
    const batch = []
    for (const note of pending.values()) {
      const now = looked(note.id)
      // Its size since it was told is someone else's (a teammate's, heard in the room) or this person's (saved as their edit).
      if (now && note.size && (now.width !== note.size.width || now.height !== note.size.height)) {
        const held = current.saveBase?.notes?.get?.(note.id)
        if (held) for (const key of ['height', 'width']) held[`options.${key}`] = text(now[key])
        continue
      }
      batch.push(note)
    }
    pending.clear()
    const { ready: toSave, waiting } = settleIntoBase(current.saveBase, batch, looked)
    const again = batch.filter((note) => waiting.includes(note.id) && note.tries < retries)
    for (const note of again) pending.set(note.id, { ...note, tries: note.tries + 1 })
    if (pending.size) schedule()
    if (!toSave.length) return
    saved += 1
    saving = Promise.resolve().then(() => save())
    try {
      await saving
    } catch (error) {
      // eslint-disable-next-line no-console
      console.warn('The settled note sizes were not saved.', error?.reason ?? error?.error ?? error)
    } finally {
      saving = null
    }
  }

  return {
    onNotesSettled(notes) {
      if (disposed || !Array.isArray(notes) || !notes.length) return
      // Told on a page that may not write: nothing is kept for it.
      if (!canWrite?.()) return
      for (const note of notes) {
        if (!note || typeof note.id !== 'string') continue
        const was = pending.get(note.id)
        // The size it was first drawn from is the one the server holds.
        const size = Number.isFinite(note.width) && Number.isFinite(note.height) ? { width: note.width, height: note.height } : null
        pending.set(note.id, { id: note.id, before: was?.before ?? note.before, size, tries: was?.tries ?? 0 })
      }
      if (!changed) heldInBase(slate?.()?.saveBase, notes.filter((note) => note && typeof note.id === 'string'), live)
      if (changed && pending.size && !flushing) schedule()
    },
    dispose() {
      disposed = true
      stopOwn?.()
      pending.clear()
      if (timer !== null) clearTimer(timer)
      timer = null
    },
    saves: () => saved,
  }
}
