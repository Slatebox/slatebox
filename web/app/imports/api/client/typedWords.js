// Listens to the slate's open text field and keeps its words in this browser while they are nowhere else (common/typed-words.mjs says
// what is kept and what becomes of it). One look a second at most, and only after a key: a page nobody types in does nothing here.
import { signingOut } from './offlineDevice'
import { leftHere } from '../common/left-here.mjs'
import { TYPED_PREFIX, typedWords, whatNow } from '../common/typed-words.mjs'

export const EVERY_MS = 1000
const ANSWER_MS = 300 // how long the other open tabs have to say that a field is still open in them
const FIELD = '.sb-inline-editor'
const browserStorage = (name) => { try { return window[name] } catch { return null } }
const newPage = () => { try { return crypto.randomUUID().slice(0, 8) } catch { return Math.random().toString(36).slice(2, 10) } }
const PLACE = ['x', 'y', 'xPos', 'yPos', 'width', 'height']

/** The words this page keeps for this person on this slate: a visitor without an account keeps them in the tab alone. */
export function openWords({ slateId, userId }) {
  return typedWords({
    storage: browserStorage(userId ? 'localStorage' : 'sessionStorage'), userId, slateId, page: newPage(),
    // (a sign-out in any tab: left-here.mjs)
    cleared: () => Boolean(userId) && (signingOut() || leftHere(userId)),
  })
}

/** What a note never saved needs to come back: its look and its place, not the pictures or files it may carry. */
function placeOf(node) {
  try {
    const options = JSON.parse(JSON.stringify(node.options, (key, value) => (typeof value === 'string' && value.length > 2000 ? undefined : value)))
    return PLACE.some((key) => Number.isFinite(options[key])) ? { ...options, id: node.id } : null
  } catch { return null }
}

/** What the last save left in this note (slate-save-patch.mjs: its properties as text), or null when the slate never got it. */
function savedText(slate, noteId) {
  const note = slate.saveBase?.notes?.get?.(noteId)
  if (!note) return null
  try { return String(JSON.parse(note['options.text'] ?? '""') ?? '') } catch { return '' }
}

/** Runs `done` once the note is saved with these words, or no longer says them on this page (Undo, others' words, deleted). → stop */
export function onceSaved({ slate, noteId, text, done, every = EVERY_MS }) {
  let timer = null
  const look = () => {
    const node = slate.v2?.getNode?.(noteId)
    if (!node || (node.options?.text ?? '') !== text || savedText(slate, noteId) === text) { timer = null; done() } else timer = setTimeout(look, every)
  }
  look()
  return () => clearTimeout(timer)
}

/** Follows the field on this slate from now on. → stop */
export function followTyping({ slate, words, every = EVERY_MS }) {
  const element = slate?.v2?.element
  if (!element) return () => {}
  let open = null, timer = null
  const closed = new Map() // note → stop: its field is closed, its words not saved yet
  const stopWaiting = (noteId) => { closed.get(noteId)?.(); closed.delete(noteId) }
  const look = () => {
    clearTimeout(timer); timer = null
    if (!open) return
    const draft = open.field.isConnected ? open.node.editor?.draft?.() : null
    // (the canvas went with the field still open, by Back within the app: nobody closed it, so what was kept last stays)
    if (!draft && !element.isConnected) { open = null; return }
    const { node, opened } = open, noteId = node.id
    // (closed: its words are the note's now, and kept until that is saved; or they were left on purpose, and the note says what it said)
    const text = draft ? draft.text : slate.v2.getNode?.(noteId)?.options?.text ?? opened
    // (a note others deleted meanwhile comes back with its words, as one the slate never got: noteGone.js)
    const saved = savedText(slate, noteId) !== null && slate.noteGone?.held() !== noteId
    words.keep({ noteId, text, opened, saved, note: saved ? null : placeOf(node) })
    if (draft) return
    open = null
    let over = false
    const stop = onceSaved({ slate, noteId, text, every, done: () => { over = true; closed.delete(noteId); words.drop(noteId) } })
    if (!over) closed.set(noteId, stop)
  }
  const typed = (event) => {
    const field = event.target?.closest?.(FIELD)
    if (!field) return
    if (open?.field !== field) {
      if (open) look()
      const node = slate.v2.getNode?.(field.closest('[data-node-id]')?.getAttribute('data-node-id'))
      // (a card's words are its board's to keep, and a learner's answer is for them alone: neither is a note of the slate)
      if (!node || slate.v2.governanceOf?.(node)) return
      open = { field, node, opened: node.editor?.draft?.()?.since?.text ?? node.options?.text ?? '' }
      stopWaiting(node.id)
    }
    timer ??= setTimeout(look, every)
  }
  const away = () => { if (document.visibilityState === 'hidden') look() }
  // (the field goes with a press, a key or the note itself: looked at in the same moment, once the engine is done)
  const left = (event) => { if (open && event.target === open.field) setTimeout(look, 0) }
  element.addEventListener('input', typed)
  element.addEventListener('focusout', left)
  document.addEventListener('visibilitychange', away)
  window.addEventListener('pagehide', look)
  return () => {
    look()
    clearTimeout(timer)
    element.removeEventListener('input', typed)
    element.removeEventListener('focusout', left)
    document.removeEventListener('visibilitychange', away)
    window.removeEventListener('pagehide', look)
    // (the page goes with words not saved yet: their copy stays, and the next open sees whether they arrived)
    for (const noteId of [...closed.keys()]) stopWaiting(noteId)
    open = null
  }
}

/** Other tabs with this slate's field still open keep their words: they are asked, and answer with their page's name. */
export function pagesTyping({ words, slateId, wait = ANSWER_MS }) {
  let line
  try { line = new BroadcastChannel(TYPED_PREFIX) } catch { return { ask: async () => new Set(), stop() {} } }
  const heard = new Set()
  line.onmessage = ({ data }) => {
    if (data?.slateId !== slateId) return
    if (data.ask) { if (words.typing()) line.postMessage({ slateId, page: words.page }) } else if (data.page) heard.add(data.page)
  }
  return {
    async ask() {
      line.postMessage({ slateId, ask: true })
      await new Promise((done) => { setTimeout(done, wait) })
      return heard
    },
    stop() { line.close() },
  }
}

/** Whether a note's field is open on this slate now: nothing is put anywhere before it closes. */
export const fieldOpen = (slate) => Boolean(slate.v2?.element?.querySelector?.(FIELD))

/** Writes words into a note the way a person does: through its own field, so a policy, Undo and the save see what they always see. */
export function writeInto(node, text, opened) {
  const before = document.activeElement
  const field = () => node.slate?.element?.querySelector?.(`[data-node-id="${CSS.escape(node.id)}"] ${FIELD}`)
  if (!node.editor?.startInline?.({ text, since: { text: opened, fresh: 0 }, returnFocus: false, preventScroll: true })) return false
  field()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  // (somebody who writes in the chat meanwhile goes on there)
  if (before && before !== document.body && before !== document.activeElement) before.focus?.({ preventScroll: true })
  return (node.options?.text ?? '') === text
}

/** Everything an earlier page left on this slate, each with what is to become of it. Words that arrived after all are let go. */
export async function whatWaits({ slate, words, typing, mayEdit }) {
  const kept = words.waiting()
  if (!kept.length) return []
  const open = await typing.ask()
  return kept.filter((one) => !open.has(one.page)).map((one) => {
    const node = slate.v2.getNode?.(one.noteId) ?? null
    return { ...one, now: whatNow(one, node && { text: node.options?.text }, { mayEdit }), theirs: node?.options?.text ?? '' }
  }).filter((one) => { if (one.now === 'none') words.settle(one.noteId); return one.now !== 'none' })
}

/** Puts them back: into the note, or the note itself in its place. → whether they stand there now */
export async function giveBack(slate, one) {
  let node = slate.v2.getNode?.(one.noteId) ?? null
  if (!node && one.now === 'make') {
    node = slate.v2.addNode?.({ ...one.note, id: one.noteId, text: '' })
    await node?.ready
  }
  return node ? writeInto(node, one.text, node.options?.text ?? '') : false
}

/** Takes that back again, unless somebody has changed the note since. */
export function takeBack(slate, one) {
  const node = slate.v2.getNode?.(one.noteId)
  if (!node || (node.options?.text ?? '') !== one.text) return false
  if (one.now === 'make') { node.del?.(); return true }
  return writeInto(node, one.opened, one.text)
}
