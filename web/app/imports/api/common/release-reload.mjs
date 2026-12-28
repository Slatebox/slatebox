/* eslint-disable no-underscore-dangle */
// When an open page may load a newer release by itself (imports/api/client/release-reload.js asks; ReleaseNotice.jsx says
// it). Meteor reloads a page as soon as it hears of a new release, and a page whose code the server no longer has needs
// to: both wait here while the person would lose something by it. Pure: no Meteor, no globals.
import { presentingPage } from './presenting.mjs'

export const WORDS = Object.freeze({
  line: 'Slatebox was updated. Reload when you\u2019re ready.',
  // the slate is not live either (connection-notice.mjs notLive): both have the top of the page, so one line says both
  notLiveToo: 'Slatebox was updated, and changes others make aren\u2019t reaching this page. Reload when you\u2019re ready.',
  action: 'Reload',
})
// After the last key, press, movement or scroll, or since the page was opened or left for another tab, this long is still
// "in the middle of something".
export const QUIET_MS = 2 * 60 * 1000
// The server has "just answered" for this long: the page goes only where the new one can be had.
export const FRESH_MS = 5000
// While it waits, how often it looks again; and how long it waits before it says so.
export const LOOK_MS = 2000
export const SAY_AFTER_MS = 3000
// The notice's button goes ahead after this long, whatever has not finished (a voice session takes up to 13 s to hand itself over).
export const LEAVE_MS = 15000

/** Whether something is being shown: a presentation (presentingPage) or a course or library item being played. */
export const showing = ({ presenters = 0, pathname = '', search = '' } = {}) => presentingPage({ presenters, pathname, search })
  || /^\/library\/[^/]+\/play\/?$/.test(String(pathname))

/**
 * What the page says about the release it waits to load: { line, place: 'top' | 'foot' }, or null. The connection's own words
 * come first (a page that is not connected, or is saving, says only that), except "not live", which can be true for hours:
 * it is said in the same line. Over something being shown, only when the page needs code it can no longer get.
 */
export function releaseNotice({ waiting, refused, onStage, connection = {} }) {
  if (!waiting || (onStage && !refused) || (connection.kind ?? 'none') !== 'none' || (connection.after ?? 'none') !== 'none') return null
  return onStage ? { line: WORDS.line, place: 'foot' } : { line: connection.notLive ? WORDS.notLiveToo : WORDS.line, place: 'top' }
}

/** What the page waits for before it reloads by itself, or null: reload now. Each may be a value or a function, asked in this order. */
export function waitsFor(page) {
  const is = (value) => (typeof value === 'function' ? value() : value)
  return ['showing', 'call', 'voice', 'offline', 'active', 'reading', 'typed', 'held', 'dialog', 'working', 'unsaved', 'unanswered'].find((name) => is(page[name])) ?? null
}

const NOT_WORDS = new Set(['search', 'checkbox', 'radio', 'range', 'color', 'button', 'submit', 'reset', 'hidden', 'image'])
const editable = (element) => element?.isContentEditable || ['true', 'plaintext-only', ''].includes(element?.getAttribute?.('contenteditable') ?? null)
const isWords = (element) => element.tagName === 'TEXTAREA' || (element.tagName === 'INPUT' && !NOT_WORDS.has(element.type)) || editable(element)
const wordsOf = (element) => String((editable(element) ? element.textContent : element.value) ?? '').trim()

// Calls that ask rather than keep: an answer to one does not mean the words it carried were saved.
const ASKS = /^(?:growth|metrics)\.|(?:^|\.)(?:is|has|can|may)[A-Z]|(?:^|\.)(?:get|list|search|find|check|read|preview|lookup|resolve|suggest|valid|verify|test)[^.]*$|(?:Search|Find|Check|Lookup|Available|Taken|Exists?)[^.]*$/
// Fewer letters than this are in too many calls to say whose they are.
const TELLING = 3
const MOST = 5000 // values looked at in one call (a whole slate can be in it)

/** The words of `wanted` (a Set) that a call to `method` carried to be kept. */
export function carried(method, params, wanted) {
  const found = new Set()
  if (!wanted.size || ASKS.test(String(method))) return found
  const queue = [params]
  for (let at = 0; at < queue.length && at < MOST; at += 1) {
    const value = queue[at]
    if (value && typeof value === 'object') Object.values(value).forEach((each) => queue.push(each))
    else if (typeof value === 'string' || typeof value === 'number') {
      const words = String(value).trim()
      if (words.length >= TELLING && wanted.has(words)) found.add(words)
    }
  }
  return found
}

/**
 * What the person is doing on the page: `typed()`, whether a field they wrote in holds words other than those it showed
 * when they came to it, or that were last saved from it. Sent or cleared: it does not. A field that has left the page (the
 * step before, a closed panel) still does, until a call carries its words or the person goes to another page (`place`); a
 * note's own editor does not: its words are the slate's by then (offlineDevice.js changed). `active()`, whether a hand was
 * on the page in the last QUIET_MS (a key, a press, the pointer moving, a scroll, a drag), or a press is still held.
 * `begun()`, whether one ever was: only a page nobody has touched comes back from a reload exactly as it is (the place and
 * the zoom on a slate, an open panel, a scrolled list are not kept). `sending(method, params)`, as a call leaves, answers what to run once
 * the server took it: the fields whose words it carried are saved.
 */
export function watchHands(document, { now = Date.now, place = () => '' } = {}) {
  const fields = new Map() // field -> where it was written in
  const kept = new WeakMap() // field -> its words when it was opened, or last saved
  let last = now()
  let begun = false
  let held = false
  const on = (type, run) => document.addEventListener(type, run, { capture: true, passive: true })
  const touched = () => { last = now(); begun = true }
  const fieldOf = (event) => {
    const at = event.composedPath?.()[0] ?? event.target
    const field = editable(at) ? at.closest('[contenteditable]') ?? at : at
    return field?.tagName && isWords(field) ? field : null
  }
  const opened = (event) => { const field = fieldOf(event); if (field && !fields.has(field)) kept.set(field, wordsOf(field)) }
  on('focusin', opened)
  on('beforeinput', opened)
  on('input', (event) => {
    touched()
    const field = fieldOf(event)
    if (!field) return
    // (filled in by the browser, never opened: what the page drew it with)
    if (!kept.has(field)) kept.set(field, String(field.defaultValue ?? '').trim())
    fields.set(field, field.closest?.('foreignObject') ? null : place())
  })
  // ('drag' and 'dragover': a drag of the browser's own, which ends the press with pointercancel as it begins)
  for (const type of ['keydown', 'wheel', 'pointermove', 'touchmove', 'scroll', 'drag', 'dragover']) on(type, touched)
  on('pointerdown', () => { held = true; touched() })
  const lifted = () => { held = false; touched() }
  on('pointerup', lifted)
  on('pointercancel', lifted)
  on('visibilitychange', lifted) // (gone to another tab, or back from one: a press let go meanwhile is never heard of)
  // This starts a moment after the page: a field somebody already writes in then counts as begun, whatever it holds.
  const at = document.activeElement
  if (at && isWords(at) && !at.closest?.('foreignObject') && wordsOf(at)) { kept.set(at, null); fields.set(at, place()) }
  // A note's own editor that is open, however long ago its last key was: its words are the slate's only once it closes.
  const inNote = () => { const open = document.activeElement; return Boolean(open && editable(open) && open.closest?.('foreignObject')) }
  const unsaved = (field) => { const words = wordsOf(field); return words !== '' && words !== kept.get(field) && (field.isConnected || fields.get(field) === place()) }
  const written = () => {
    fields.forEach((_, field) => { if (!unsaved(field)) fields.delete(field) })
    return [...fields.keys()]
  }
  return {
    typed: () => inNote() || written().length > 0,
    active: () => held || now() - last < QUIET_MS,
    begun: () => begun,
    sending(method, params) {
      const open = written()
      if (!open.length) return null
      const taken = carried(method, params, new Set(open.map(wordsOf)))
      const of = open.map((field) => [field, wordsOf(field)]).filter(([, words]) => taken.has(words))
      return of.length ? () => of.forEach(([field, words]) => kept.set(field, words)) : null
    },
  }
}

/** Tells `hands` what each call of a Meteor connection carries, and when the server took it (an error saves nothing). */
export function watchSaves(connection, hands) {
  const send = connection?._send
  if (typeof send !== 'function') return
  connection._send = function watched(message, ...rest) { // eslint-disable-line no-param-reassign
    try {
      const invoker = message?.msg === 'method' ? connection._methodInvokers?.[message.id] : null
      const took = invoker ? hands.sending(message.method, message.params) : null
      if (took) {
        const answered = invoker._onResultReceived
        invoker._onResultReceived = (error, ...more) => { if (!error) took(); return answered?.(error, ...more) }
      }
    } catch { /* never in the way of a call */ }
    return send.call(this, message, ...rest)
  }
}
