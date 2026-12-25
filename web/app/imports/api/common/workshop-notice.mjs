// What a workshop says as it stands, line by line, and which of it to show for a moment after a
// change. Every line is read aloud (a live region the canvas keeps out of sight); on screen only a
// line that tells more than the board already shows appears, briefly, beside the board.

/**
 * @param {{lanes: object[], cards: object[]}} workshop the workshop as it is drawn
 * @param {{id: string, label: string, text: string}[]} signals its resolved placement outcomes
 * @returns {{key: string, place: string, text: string, said: string}[]} `said` is the whole line,
 *   for a screen reader; `text` is what it adds to the board (empty when nothing)
 */
export function standingLines(workshop, signals = []) {
  const lines = []
  if (workshop.lanes[0]?.station) {
    for (const card of workshop.cards) {
      const station = workshop.lanes.find((lane) => lane.id === card.laneId)
      if (!station) continue
      const outcome = station.station?.outcome && station.station.outcome !== station.label ? station.station.outcome : ''
      lines.push({ key: 'card:' + card.id, place: station.label, text: outcome,
        said: `${card.label} · ${station.label}${outcome ? ' — ' + outcome : ''}` })
    }
  }
  for (const signal of signals) lines.push({ key: 'signal:' + signal.id, place: signal.label, text: signal.text, said: `${signal.label} — ${signal.text}` })
  return lines
}

/** The one line to show after a change: the last that changed and says something new, or null. */
export function noticeAfter(before, after) {
  const was = new Map(before.map((line) => [line.key, line]))
  const changed = after.filter((line) => line.text && (was.get(line.key)?.said !== line.said))
  const line = changed[changed.length - 1]
  return line ? { place: line.place, text: line.text } : null
}

/**
 * Shows the notice after each change and hides it `shownFor` ms later. The newest change always
 * wins: one that adds nothing takes a notice still showing away at once (a card moved into a stop,
 * then back before the notice went, no longer names that stop).
 * @param {(notice: {place: string, text: string}|null) => void} show
 * @param {number} shownFor
 * @param {{setTimeout: Function, clearTimeout: Function}} [timers]
 */
export function noticeKeeper(show, shownFor, timers = globalThis) {
  let timer = null
  const stop = () => { if (timer !== null) timers.clearTimeout(timer); timer = null }
  return {
    change(before, after) {
      stop()
      const next = noticeAfter(before, after)
      show(next)
      if (next) timer = timers.setTimeout(() => { timer = null; show(null) }, shownFor)
    },
    stop,
  }
}

// A save is said once it takes this long: most are done sooner, and a line that comes and goes with every card moved
// would make the corner jump.
export const SAVING_SAID_MS = 400

/**
 * Whether the strip says "Saving…": set(true) only once a save has taken SAVING_SAID_MS, set(false) as soon as it ends.
 * @param {(said: boolean) => void} set
 * @param {{setTimeout: Function, clearTimeout: Function}} [timers]
 */
export function savingWatch(set, timers = globalThis) {
  let timer = null
  const stop = () => { if (timer !== null) timers.clearTimeout(timer); timer = null }
  return {
    saving(on) {
      stop()
      if (!on) { set(false); return }
      timer = timers.setTimeout(() => { timer = null; set(true) }, SAVING_SAID_MS)
    },
    stop,
  }
}

/** The line the strip shows: while a save is under way, the one from before it stands (kept); otherwise the board's. */
export function heldNotice(kept, { saving, notice }) {
  return saving ? kept : notice
}

// What the tab keeps of the notices it wrote into Ask Slatebox: marks only, never a sentence (a notice can carry a board's
// words or a person's name), and no id either: a short fingerprint of whose and which slate's conversation, and when
// the notice happened. One note for the tab; it belongs to one person, and goes at sign-out (signOut.js forgetHeard).
export const HEARD_KEY = 'slatebox:heard'
const HEARD_MAX = 50

/** A short fingerprint of a string (FNV-1a, 32 bits, base 36): tells two apart, says nothing of what they were. */
export function fingerprint(text) {
  let hash = 0x811c9dc5
  for (const char of String(text)) {
    hash ^= char.codePointAt(0)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(36)
}

// What this page heard, as well: where the browser refuses storage (a private window, a blocked site), each is still said
// once while the page is open. Marks only, as in storage.
const heardHere = new Map()
const readStorage = (storage) => {
  try { return typeof storage === 'function' ? storage() : storage } catch { return null } // (a blocked getter throws)
}

/**
 * Whether a thing that happened (a notice, by when it happened: `at`) is new to this person's conversation on this board
 * of a slate (`place`): each is written there once, also after the panel is closed and opened again or the page reloads.
 * storage: a function that gives the tab's sessionStorage (read inside, so a browser that blocks storage is no error).
 * Records its mark. Someone else signed in here starts with nothing of the person before.
 */
export function firstHearing(storage, { person, place }, at) {
  if (!at || !person || !place) return false
  const who = fingerprint(person), where = fingerprint(place), when = Number(at)
  const here = `${who}:${where}`
  if (heardHere.get(here) === when) return false
  heardHere.set(here, when)
  try {
    const kept = readStorage(storage)
    let note = null
    try { note = JSON.parse(kept?.getItem(HEARD_KEY) || 'null') } catch { note = null }
    if (!note || note.p !== who || !note.m || typeof note.m !== 'object' || Array.isArray(note.m)) note = { p: who, m: {} }
    if (note.m[where] === when) return false
    note.m[where] = when
    // the newest marks only
    const marks = Object.entries(note.m).filter(([, time]) => typeof time === 'number').sort((a, b) => b[1] - a[1]).slice(0, HEARD_MAX)
    kept?.setItem(HEARD_KEY, JSON.stringify({ p: who, m: Object.fromEntries(marks) }))
  } catch { /* storage refused: this page's own marks still hold it */ }
  return true
}

/** Signed out, or someone else goes on here: the marks go too (storage: as for firstHearing). */
export function forgetHeard(storage) {
  heardHere.clear()
  try { readStorage(storage)?.removeItem(HEARD_KEY) } catch { /* storage is blocked */ }
}
