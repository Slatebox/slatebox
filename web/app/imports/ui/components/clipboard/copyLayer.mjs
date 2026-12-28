// Notes copied on one slate and pasted on another. The canvas's engine keeps what Ctrl+C took inside one slate; here the
// key goes on to the browser instead, whose own clipboard every tab and window reads (common/notes-clipboard.mjs says what
// is put there and what is taken from one).
//
//   - Ctrl or Cmd+C with notes selected: the browser's copy event, filled with the notes. Text somebody marked on the page
//     (in the chat) is copied as text, as anywhere.
//   - Ctrl or Cmd+V: the browser's paste event. Notes on the clipboard are the canvas's; anything else goes on to whoever
//     reads it (a photo, a video's address).
//   - The buttons (clipboardBus.js) use the clipboard inside their press. Where a browser refuses, the notes copied last on
//     this page are kept here.
//
// Pasted where they came from, the notes are the same ones, a little to the side. Elsewhere they come through the reader
// and land under the mouse, else in the middle of the view. One step for Undo, and sent to everyone as any new note is.
//
// What a board still hides from this person (a quiz's answer before it is shown) is not theirs to copy: it is in neither form
// of the clipboard, by the canvas's own rule (common/unseenNotes.mjs).
//
// Notes of another slate wait for the server (`arrive`): what it keeps of the slate they are from (a class's) goes onto this one
// before a note is drawn here. It looks that up itself; the clipboard says only which slate. What another program or browser
// passes on as plain words names no slate, and nothing is said of it.
//
// No Meteor and no React: scripts/notes-clipboard-browser.mjs runs it on the real engine.
import {
  alsoWaiting, boxOfNotes, clipboardOf, copiedLine, movedTo, NOTHING_TO_COPY, NOTHING_TO_PASTE, notReadLine, packedIn, packNotes, PART_OF_A_BOARD, pastedLine, readNotes, TOO_MUCH_TO_COPY,
} from '../../../api/common/notes-clipboard.mjs'
import { waitingWords } from '../../../api/common/waiting-words.mjs'
import { hiddenNotes } from '../../common/hiddenNotes.mjs'
import { unseenOn } from '../../common/unseenNotes.mjs'
import { CLIPBOARD_EVENT, COPIED_KEY } from './clipboardBus.js'

export const MAY_NOT_COPY = 'The notes of this slate can\'t be copied by someone who only views it.'
export const MAY_NOT_PASTE = 'You may only view this slate, so nothing can be pasted here.'
export const NOT_NOW = 'Notes of another slate need a connection to Slatebox, and it can\'t be reached just now. Paste them again in a moment.'
export const WAITING = 'Waiting for Slatebox. The notes come as soon as it answers.', CALLED_OFF = 'Nothing was pasted.'
const ANSWER_WITHIN = 20_000, SLOW_AFTER = 2_000
/** Why the server kept the notes off, from what a call threw. (One with no code of its own never reached it, or was not answered.) */
export function keptOff(error) {
  if (error?.error === 'too-many-requests') return 'That was too many pastes at once. Nothing was pasted. Wait a minute, then paste again.'
  if (error?.error === 404) return 'Slatebox is being updated just now. Nothing was pasted. Paste again in a few minutes.'
  if (error?.error === 500) return 'Something went wrong in Slatebox. Nothing was pasted. Paste again in a moment.'
  return error?.error && error.reason ? `Nothing was pasted. ${error.reason}` : NOT_NOW
}

// Who else owns a key or a paste: a field, and what opens over the canvas. (A button beside the canvas does not.)
const NOT_THE_CANVAS = 'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="dialog"], [aria-modal="true"], [role="menu"], [role="listbox"]'

// The notes copied last on this page: it outlives a slate, so the buttons work from one slate to the next.
let last = null

const digest = async (text) => {
  try {
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  } catch { return null } // (no secure address: nothing is told apart, and nothing is trusted)
}
const remembered = () => { try { return localStorage.getItem(COPIED_KEY) } catch { return null } }
const remember = async (packed) => {
  const mark = await digest(packed)
  try { localStorage.setItem(COPIED_KEY, mark ?? 'copied') } catch { /* private mode */ }
}

const copyOf = (value) => { try { return JSON.parse(JSON.stringify(value)) } catch { return { ...value } } }

/**
 * The notes selected on this canvas, ready to pack: { selected, notes, lines, cards }. kept: how many of them a board hides from
 * this person, which stay behind; waiting: how many it still hides from others, and this person sees.
 */
export function selectedNotes(engine) {
  const selected = engine.getSelectedNodes?.() ?? []
  const picked = new Set(engine.pages?.withParts?.(selected) ?? selected)
  const nodes = [], cards = new Set(), hides = hiddenNotes(engine), unseen = unseenOn(engine)
  let kept = 0
  for (const node of engine.nodes.allNodes) {
    if (!picked.has(node)) continue
    if (unseen.has(node.id)) { if (hides.has(node.id)) kept += 1; continue }
    const held = engine.governanceOf?.(node)?.capabilities
    // A board's card goes along as what it says and how it looks. Its lanes and grips are the board's, and an answer is its learner's.
    if (held && !(held.canMove && held.canEditText && !held.viewOnlyMove && !held.viewOnlyEdit)) continue
    if (!held && engine.capabilitiesOf?.(node)?.canDuplicate === false) continue
    if (held) cards.add(node.id)
    nodes.push(node)
  }
  const ids = new Set(nodes.map((node) => node.id)), lines = []
  for (const node of nodes) {
    for (const line of node.relationships?.assocMap?.values?.() ?? []) if (ids.has(line.childId) && line.parentId === node.id) lines.push({ from: node.id, to: line.childId, data: copyOf(line) })
  }
  const notes = nodes.map((node) => {
    const { parentArrowForChildren: _a, noChildArrowForChildren: _b, associations: _c, relationships: _d, customRender: _e, ...options } = copyOf(node.options)
    return { ...options, id: node.id }
  })
  return { selected: selected.length, notes, lines, cards, kept, waiting: nodes.filter((node) => hides.has(node.id)).length }
}

// slateId: this slate's id. arrive(from): tells the server that notes of that slate are about to come onto this one, and ends when it has
// done its part; one that fails keeps them off. say(words, severity, action): action, a button beside the words ({ label, run }); hush(): those words go.
export function createNotesClipboard({ engine, may, slateId = null, arrive = async () => {}, answerWithin = ANSWER_WITHIN, slowAfter = SLOW_AFTER, say = () => {}, hush = () => {}, designParts = async () => {}, knowsFonts = async () => true, target = engine.element.ownerDocument, view = target.defaultView }) {
  let pointer = null // where the mouse is over this canvas
  let waiting = null, stopped = false
  let pastes = { of: null, at: null, count: 0 }

  const typing = () => engine.nodes?.allNodes?.some((node) => node?.editor?.isInlineEditing?.())
  const ours = (el) => !el?.closest?.(NOT_THE_CANVAS) && !typing()
  const textMarked = () => { const marked = target.getSelection?.(); return Boolean(marked && !marked.isCollapsed && String(marked).trim()) }

  // → { text, html }, or null with the reason said
  function take() {
    if (!may().copy) { say(MAY_NOT_COPY); return null }
    const { notes, lines, cards, kept, waiting: hidden } = selectedNotes(engine)
    const packet = packNotes({ notes, lines, cards: cards.size, from: slateId })
    if (!packet) { say(kept ? `${waitingWords(kept)[0]}.` : engine.getSelectedNodes().every((node) => !node.options.isComment) ? PART_OF_A_BOARD : NOTHING_TO_COPY); return null }
    const made = clipboardOf(packet)
    if (!made) { say(TOO_MUCH_TO_COPY, 'warning'); return null }
    // (pasted on this same slate, a note is the same note: every option it has, not only those that travel)
    const free = notes.filter((note) => !note.isComment && note.hidden !== true)
    last = { packed: made.packed, engine: new WeakRef(engine), whole: new Map(free.flatMap((note, at) => (cards.has(note.id) ? [] : [[packet.notes[at].id, note]]))) }
    remember(made.packed)
    pastes = { of: null, at: null, count: 0 }
    engine.announce?.(copiedLine(packet.notes.length))
    // (said on the page, whoever pressed the keys too: something is missing, or goes where nothing hides it)
    const more = kept ? `${waitingWords(kept)[0]}.` : hidden ? alsoWaiting(hidden) : ''
    if (more) say(`${copiedLine(packet.notes.length)} ${more}`)
    return { ...made, count: packet.notes.length, told: Boolean(more) }
  }

  async function write(made) {
    try {
      const { ClipboardItem, navigator, Blob } = view
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([made.html], { type: 'text/html' }), 'text/plain': new Blob([made.text], { type: 'text/plain' }) })])
    } catch { /* kept on this page all the same */ }
  }

  const inView = (box) => { const seen = engine.canvas.viewbox(); return box.x < seen.x + seen.width && box.x + box.width > seen.x && box.y < seen.y + seen.height && box.y + box.height > seen.y }
  const middle = () => { const seen = engine.canvas.viewbox(); return { x: seen.x + seen.width / 2, y: seen.y + seen.height / 2 } }

  /** → null once the server knows, or the sentence why nothing is pasted. */
  async function told(from) {
    let late
    try {
      await Promise.race([arrive(from), new Promise((_, no) => { late = view.setTimeout(() => no(new Error('no answer')), answerWithin) })])
      return null
    } catch (error) {
      // eslint-disable-next-line no-console
      console.warn('The notes wait for the server', error?.reason ?? error?.message ?? error)
      return keptOff(error)
    } finally { view.clearTimeout(late) }
  }
  let slow = null // the wait that is said now: ends its words
  /** What a paste waits for. A wait of more than a moment is said, and can be called off. → what came, or null: called off, or the page was left. */
  async function waited(parts) {
    let off
    const quiet = () => { if (slow === quiet) { slow = null; hush() } }
    const calledOff = new Promise((done) => { off = () => { if (slow === quiet) slow = null; done(null); say(CALLED_OFF) } })
    const timer = view.setTimeout(() => { if (!stopped) { slow = quiet; say(WAITING, 'info', { label: 'Cancel', run: off }) } }, slowAfter)
    try {
      const came = await Promise.race([Promise.all(parts), calledOff])
      return stopped ? null : came
    } finally {
      view.clearTimeout(timer)
      quiet()
    }
  }

  async function put(packed, { atPointer = true } = {}) {
    const trusted = last?.packed === packed || (Boolean(remembered()) && (await digest(packed)) === remembered())
    const got = readNotes(packed, { trusted, origin: view.location.origin })
    if (!got) { say(notReadLine(packed), 'warning'); return }
    const here = last?.packed === packed && last.engine.deref() === engine
    let notes = got.notes
    if (here) notes = notes.map((note) => (last.whole.has(note.id) ? { ...last.whole.get(note.id), x: note.x, y: note.y, id: note.id, groupId: note.groupId, ...(note.pageId && { pageId: note.pageId }), ...(note.pageSet && { pageSet: note.pageSet }) } : note))
    const beside = here && inView(boxOfNotes(notes))
    const at = beside ? null : (atPointer && pointer) || null, spot = at ? `${at.x},${at.y}` : beside ? 'beside' : 'middle'
    pastes = pastes.of === packed && pastes.at === spot ? { ...pastes, count: pastes.count + 1 } : { of: packed, at: spot, count: 1 }
    if (!beside) notes = movedTo(notes, at ? engine.clientToWorld(at) : middle())
    const designs = notes.some((note) => note.page || note.pageId || note.set)
    const came = await waited([here || !got.from || got.from === slateId ? null : told(got.from), knowsFonts({ notes }).catch(() => false), designs && designParts()])
    if (!came) return
    if (came[0]) { say(came[0], 'warning'); return }
    // (what may be done here can have changed while a part was fetched)
    if (!may().paste || engine.isReadOnly?.() || engine.isCommentOnly?.()) { say(MAY_NOT_PASTE); return }
    const history = engine.undoRedo
    history?.beginGesture?.()
    let made = []
    try {
      made = engine.addCopies(notes, 20 * (beside ? pastes.count : pastes.count - 1), got.lines.map(({ from, to, data }) => ({ parentSrcId: from, childSrcId: to, data })))
      await Promise.allSettled(made.map((node) => node.ready))
    } finally { history?.endGesture?.() }
    if (made.length) {
      const box = boxOfNotes(made.map(({ options }) => ({ x: options.x ?? options.xPos, y: options.y ?? options.yPos, width: options.width, height: options.height })))
      if (!inView(box)) { const seen = middle(); engine.panBy?.({ x: box.x + box.width / 2 - seen.x, y: box.y + box.height / 2 - seen.y }) }
      engine.announce?.(`${made.length} ${made.length === 1 ? 'note' : 'notes'} pasted.`)
    }
    const words = here ? '' : pastedLine(got)
    if (words) say(words)
  }
  // One after another: a second paste waits for the first, so each is a step of its own.
  let line = Promise.resolve()
  const paste = (packed, how) => (line = line.then(() => put(packed, how)).catch((error) => {
    // eslint-disable-next-line no-console
    console.error('The notes could not be pasted', error)
    say('The notes could not be pasted. Try again.', 'error')
  }))

  const onKey = (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || String(event.key).toLowerCase() !== 'c') return
    if (!ours(event.target) || !engine.getSelectedNodes?.().length) return
    // The browser copies: the engine, which would keep the notes to this slate, is not asked.
    event.stopImmediatePropagation()
    if (textMarked()) return
    view.clearTimeout(waiting)
    waiting = view.setTimeout(() => { waiting = null; const made = take(); if (made) write(made) }, 60) // (a browser that sends no copy event with nothing marked)
  }
  const onCopy = (event) => {
    if (event.defaultPrevented || !ours(event.target) || textMarked() || !engine.getSelectedNodes?.().length) return
    view.clearTimeout(waiting)
    waiting = null
    const made = take()
    event.preventDefault()
    if (!made) return
    event.clipboardData.setData('text/html', made.html)
    event.clipboardData.setData('text/plain', made.text)
  }
  const onPaste = (event) => {
    if (event.defaultPrevented || !ours(event.target)) return
    const packed = packedIn(event.clipboardData?.getData('text/html'))
    if (!packed) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (!may().paste) { say(MAY_NOT_PASTE); return }
    paste(packed)
  }
  const onAsk = async (event) => {
    if (event.detail?.what === 'which') {
      if (!may().copy) event.detail.refused = MAY_NOT_COPY
      else {
        const { notes, kept } = selectedNotes(engine)
        event.detail.ids = notes.filter((note) => !note.isComment && note.hidden !== true).map((note) => note.id)
        if (!event.detail.ids.length && kept) event.detail.refused = `${waitingWords(kept)[0]}.`
      }
      return
    }
    if (event.detail?.what === 'copy') {
      const made = take()
      if (made) { if (!made.told) say(copiedLine(made.count)); await write(made) }
      return
    }
    if (event.detail?.what !== 'paste') return
    if (!may().paste) { say(MAY_NOT_PASTE); return }
    let packed = null
    try {
      for (const item of await view.navigator.clipboard.read()) if (item.types.includes('text/html')) packed ??= packedIn(await (await item.getType('text/html')).text())
    } catch { /* not allowed, or not there: the notes copied last on this page */ }
    packed ??= last?.packed ?? null
    if (packed) await paste(packed, { atPointer: false })
    else say(NOTHING_TO_PASTE)
  }
  const onMove = (event) => { pointer = event.pointerType === 'touch' ? null : { x: event.clientX, y: event.clientY } }
  const onLeave = () => { pointer = null }

  view.addEventListener('keydown', onKey, true)
  target.addEventListener('copy', onCopy, true)
  target.addEventListener('paste', onPaste, true)
  view.addEventListener(CLIPBOARD_EVENT, onAsk)
  engine.element.addEventListener('pointermove', onMove, true)
  engine.element.addEventListener('pointerleave', onLeave)
  return {
    stop() {
      stopped = true
      slow?.()
      view.clearTimeout(waiting)
      view.removeEventListener('keydown', onKey, true)
      target.removeEventListener('copy', onCopy, true)
      target.removeEventListener('paste', onPaste, true)
      view.removeEventListener(CLIPBOARD_EVENT, onAsk)
      engine.element.removeEventListener('pointermove', onMove, true)
      engine.element.removeEventListener('pointerleave', onLeave)
    },
  }
}
