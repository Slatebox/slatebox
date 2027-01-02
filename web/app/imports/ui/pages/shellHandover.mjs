// The start page takes over from the question the server's page shows on /new before the app has drawn (new-shell.mjs):
// what was typed there, where the cursor (or a selection) was, whether the person was in it, and an Enter pressed there
// while the app was on its way. The served box stays shown while someone is in it (its CSS), so every letter lands in one
// box or the other, and the switch happens within one task: no key can come between reading it and taking over.
//
// What was sent, pressed and filtered there before the app was here (server/first-load/new-shell-early.mjs) is read with it. A
// message that was sent stays over its box while the slate is made for it, so what is typed next (the next message) goes on
// into Ask Slatebox's box, wherever that opens: handNext, below.

/** The served page's question while it is shown, else null. */
export function shellBox(doc = globalThis.document) {
  const shell = doc?.getElementById?.('sb-new')
  const input = shell?.querySelector?.('input[name="say"]')
  return shell && input && !shell.hidden ? { shell, input } : null
}

/**
 * Words kept from before a reload ("Try again") go into the served box when it is empty, so they are taken over like typed
 * ones. Never into a box that is empty because its message was just sent (Enter while the app drew: the sentence stood in Ask
 * Slatebox a second time, ready to be sent again, TEST 2026-12-29). → whether they were put back.
 */
export function keepWords({ shell, input }, words) {
  if (input.value || !words || shell?.hasAttribute('data-sb-sent')) return false
  input.value = String(words)
  return true
}

/** Someone whose words came back after Try again was in the box when it stalled: they are again, the cursor at their end. */
export function backInBox(read, kept) {
  if (!kept || !read.value) return read
  return { ...read, start: read.value.length, end: read.value.length, direction: 'none', focused: true }
}

/** Words with the lines they were pasted with: the served box holds one line, so a list or a diagram lost its own there. */
export function asPasted(value, pasted) {
  const bare = String(pasted ?? '').replace(/\s+/g, '')
  if (!value || !/\S\s+\S/.test(String(pasted ?? ''))) return value
  const from = value.replace(/\s+/g, '').indexOf(bare)
  if (from < 0) return value
  // (where that letter, blanks not counted, stands in the box: a paste may be megabytes, so it is counted and never one pattern)
  const place = (nth) => { let at = 0; for (let left = nth; at < value.length; at += 1) if (!/\s/.test(value[at])) { if (!left) break; left -= 1 } return at }
  const before = value.slice(0, place(from)), after = value.slice(place(from + bare.length - 1) + 1)
  return `${before}${before.trim() ? '\n' : ''}${String(pasted).replace(/\r\n?/g, '\n').trim()}${after.trim() ? '\n' : ''}${after.trim()}`
}

/** What the served box holds, where its cursor is, and whether the person is in it, mid-word in an input method, or sent it. */
export function readShell({ shell, input }, doc = globalThis.document) {
  const pasted = shell.getAttribute?.('data-sb-paste'), value = asPasted(String(input.value || ''), pasted)
  const at = (n) => Math.min(Math.max(Number.isInteger(n) ? n : value.length, 0), value.length)
  return {
    value,
    start: at(input.selectionStart),
    end: at(input.selectionEnd),
    direction: input.selectionDirection || 'none',
    focused: doc?.activeElement === input,
    composing: input.hasAttribute('data-composing'),
    sent: asPasted(shell.getAttribute?.('data-sb-sent'), pasted) || null,
    make: shell.getAttribute?.('data-sb-make') || null,
    group: shell.getAttribute?.('data-sb-group') || null,
    ask: shell.getAttribute?.('data-sb-ask') || null,
    at: focusOf(shell, doc?.activeElement),
    scroll: shell.scrollTop || 0,
  }
}

/** The choice, the filter or the link over the question the keyboard is on, so it is on the same one in the app: { make } | { group } | { top } | null. */
function focusOf(shell, on) {
  if (!on?.getAttribute || !shell.contains?.(on)) return null
  const make = on.getAttribute('data-new-make') || on.getAttribute('data-new-job'), group = on.getAttribute('data-new-group'), top = on.getAttribute('data-new-top')
  return make ? { make } : group ? { group } : top ? { top } : null
}

/**
 * Words sent on our own home page (new-shell.mjs ownVisit), for somebody who does not see the served page (they have been here
 * before): started here at once, as a press on the button would. Only on the opening itself, never on a reload or Back, and once:
 * take() says yes the first time. search: the address's.
 */
export function ownWords({ search = '', doc = globalThis.document, opened = () => globalThis.performance?.getEntriesByType?.('navigation')[0]?.type } = {}) {
  const shell = doc?.getElementById?.('sb-new'), params = new URLSearchParams(search)
  if (!shell?.hidden || !shell.hasAttribute('data-sb-own') || opened() !== 'navigate') return null
  if (shell.getAttribute('data-sb-own') !== encodeURIComponent(params.get(params.has('say') ? 'say' : 'q') ?? '')) return null
  const words = shell.getAttribute('data-sb-own-words')
  return { words, take: () => { const is = shell.hasAttribute('data-sb-own'); for (const name of ['data-sb-own', 'data-sb-own-words']) shell.removeAttribute(name); return is } }
}

const EARLY = ['data-sb-sent', 'data-sb-make', 'data-sb-group', 'data-sb-hold', 'data-sb-ask', 'data-sb-taken', 'data-sb-paste']
const gone = (shell) => { for (const name of EARLY) shell.removeAttribute(name); shell.hidden = true }

/** The app's box takes the served one's place: the cursor where it was (only for someone who was in it), the served box hidden. */
export function takeOver({ shell }, box, read) {
  if (read.focused && box) {
    box.focus({ preventScroll: true })
    try { box.setSelectionRange(read.start, read.end, read.direction) } catch { /* a box that holds no selection */ }
  }
  gone(shell)
}

/** A sent message goes back into its box, before what was typed after it (more words than are read at once: the box says so). */
export function unsend({ shell, input }) {
  input.value = [shell.getAttribute('data-sb-sent'), input.value].filter(Boolean).join(' ')
  shell.removeAttribute('data-sb-sent')
  try { input.setSelectionRange(input.value.length, input.value.length) } catch { /* a box that holds no selection */ }
}

/** The page is where the served one was: as far down, and the keyboard on the same choice or filter. */
export function samePlace(read, { doc = globalThis.document, win = globalThis.window } = {}) {
  if (read.scroll) win.scrollTo(0, read.scroll)
  const at = read.focused ? null : read.at
  const to = at?.make ? `[data-make="${at.make}"],[data-first-job="${at.make}"]` : at?.group ? `[data-make-group="${at.group}"]` : at?.top ? `[data-start-top="${at.top}"]` : null
  if (to) doc.querySelector(to)?.focus({ preventScroll: true })
}

/** The served page with a message sent there and the next one begun, else null. */
export function nextWords(doc = globalThis.document) {
  const served = shellBox(doc)
  return served && served.shell.hasAttribute('data-sb-sent') && served.input.value ? served : null
}

/**
 * The served page goes as another page opens, unless the next message is being written in it: then it stays until Ask Slatebox's
 * box is here (handNext), but no longer than NEXT_MS. → what was still in it when it went without one, for lost(words).
 */
export const NEXT_MS = 30000
export function leaveShell({ doc = globalThis.document, lost = () => {}, later = setTimeout } = {}) {
  const served = shellBox(doc)
  if (!served) return
  if (!nextWords(doc)) { gone(served.shell); return }
  later(() => { const still = nextWords(doc); if (still) { const words = still.input.value; gone(still.shell); lost(words) } }, NEXT_MS)
}

/**
 * The next message goes on in Ask Slatebox's box: box() is that box once it stands, set(words) writes into it. The served page
 * goes in the same task in which both hold the same words. → stops trying.
 */
export function handNext({ box, set, doc = globalThis.document, frame = globalThis.requestAnimationFrame }) {
  let over = false
  const step = () => {
    const served = over ? null : nextWords(doc)
    if (!served) return
    const read = readShell(served, doc), to = box()
    if (to && !read.composing && to.value === read.value) { takeOver(served, to, read); return }
    if (to && !read.composing) set(read.value)
    frame(step)
  }
  step()
  return () => { over = true }
}
