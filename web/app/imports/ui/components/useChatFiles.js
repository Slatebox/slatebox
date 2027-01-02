import { useEffect, useRef, useState } from 'react'
import { useReleaseHold } from '../../api/client/release-hold.mjs'
import { CHAT_FILE_ACCEPT, CHAT_FILE_LIMITS, cannotTake, likelyKind, mayBeTaken } from '../../api/common/chat-files.mjs'
import { askInPaste, isLongPaste, isPaste, pasteName, pasteTooLong, shownPaste } from '../../api/common/pasted.mjs'

// The files of the next message (the paperclip, a drop on Ask Slatebox, a paste): they go up at once, one chip each, and belong to
// the message that is sent next. What sends them (api/client/chatFiles.js) is loaded with the first of them.
const road = () => import('../../api/client/chatFiles.js')
let last = 0
const names = (files) => (files.length === 1 ? shownPaste(files[0].name) : `${files.length} files`)
/** The names of the files that did not go up, or '': a message waits for them, and is not sent without them. */
export const notUp = (items) => { const failed = (items ?? []).filter(({ state }) => state === 'failed'); return failed.length ? names(failed) : '' }
/**
 * What a paste brings as files. Words and a picture of them together (from Word, from a sheet) are words; many words pasted into
 * the message box are a file of their own (pasted.mjs), read before it is sent and never cut.
 */
export function pastedFiles(event) {
  const files = [...(event.clipboardData?.files ?? [])], text = event.clipboardData?.getData('text/plain') ?? ''
  if (!text.trim()) return files
  if (event.target?.tagName !== 'TEXTAREA' || !isLongPaste(text)) return []
  // (its words stay with it: what is said of it is read from them)
  return [Object.assign(new File([text], pasteName(text), { type: 'text/plain' }), { pasted: text })]
}

/**
 * shareId: the slate, or null before there is one. before(): done before the first of them goes up (a visitor becomes a guest). refuse(file) → why this person may not attach it, or null: asked before anything
 * goes up. onOpen: the paperclip was pressed or a file came (a countdown stops).
 * → { items: [{ key, name, size, kind, picture, share, state: 'going' | 'ready' | 'failed', attachment }], error, accept, add, remove, retry, onOpen, take, receive }
 * take() → the files of the message being sent, and they leave the box: { files: [{ name, kind }], pasted: the words of the one paste they are, asks: what a paste among them asks for (pasted.mjs) or '', ready: () => Promise<Attachment[]>, missing: () => [the names
 *   of those that did not go up, why one of them can never be taken or ''], back: (to) => void }: with the words again, in the box of `to` (a useChatFiles) where the message was
 *   handed to another page's box (the start page's to the slate's).
 */
export default function useChatFiles({ shareId = null, refuse = null, onOpen = null, before = null } = {}) {
  const [items, setItems] = useState([]), [error, setError] = useState('')
  useReleaseHold(items.length) // (they are on this page only)
  const now = useRef(items), going = useRef(new Map()), here = useRef(true), pictures = useRef([])
  const put = (next) => { now.current = next; if (here.current) setItems(next) }
  const change = (key, part) => { if (now.current.some((item) => item.key === key)) put(now.current.map((item) => (item.key === key ? { ...item, ...part } : item))) }
  useEffect(() => { here.current = true; return () => { here.current = false; pictures.current.splice(0).forEach((url) => URL.revokeObjectURL(url)) } }, [])

  // once for all of them, and again after it went wrong
  const begun = useRef(null)
  const ready = () => { begun.current ??= Promise.resolve(before?.()).catch((failure) => { begun.current = null; throw failure }); return begun.current }
  const send = (item) => {
    const at = { stop: new AbortController(), item }, { signal } = at.stop
    at.done = Promise.all([road(), ready()]).then(([{ attachFile }]) => attachFile(item.file, { shareId, signal, onProgress: (share) => change(item.key, { share }) }))
      .then((attachment) => { at.attachment = attachment; change(item.key, { state: 'ready', share: 1, attachment }); return attachment })
      .catch((failure) => {
        at.failed = true
        if (!signal.aborted) {
          // (a fault of the page itself has no words for people)
          at.why = failure?.reason || (failure?.code && failure.message) || cannotTake(item.name, 'not-sent')
          at.never = !['not-sent', undefined].includes(failure?.code)
          // (one that was sent meanwhile is said of in the talk)
          if (here.current && now.current.some(({ key }) => key === item.key)) setError(at.why)
          // what can never be taken leaves the box with its line; what only went wrong on the way stays, to try again
          if (at.never) drop(item.key)
          else change(item.key, { state: 'failed' })
        }
        throw failure
      })
    at.done.catch(() => {})
    going.current.set(item.key, at)
  }
  const drop = (key) => {
    const item = now.current.find((one) => one.key === key)
    put(now.current.filter((one) => one.key !== key))
    return item
  }
  const add = (files) => {
    onOpen?.()
    let why = ''
    const taken = []
    for (const file of files) {
      const refused = refuse?.(file) ?? (pasteTooLong(file.pasted) || (mayBeTaken(file.name) ? null : cannotTake(file.name)))
      if (refused) { why = refused; continue }
      taken.push(file)
    }
    const room = Math.max(0, CHAT_FILE_LIMITS.files - now.current.length)
    if (taken.length > room) why = `Up to ${CHAT_FILE_LIMITS.files} files go with one message. The last ${taken.length - room} ${taken.length - room === 1 ? 'was' : 'were'} left out.`
    let bytes = now.current.reduce((sum, item) => sum + item.size, 0)
    const fresh = []
    for (const file of taken.slice(0, room)) {
      const kind = likelyKind(file.name)
      // (a photo is made smaller before it goes, so its size here says little)
      if (kind !== 'picture' && bytes + file.size > CHAT_FILE_LIMITS.bytesTogether) { why = `The files of one message may be 40 MB together. "${file.name}" was left out.`; continue }
      if (kind !== 'picture') bytes += file.size
      last += 1
      const picture = /^image\/(png|jpe?g|gif|webp)$/.test(file.type) ? URL.createObjectURL(file) : null
      if (picture) pictures.current.push(picture)
      fresh.push({ key: `file-${last}`, file, name: file.name, size: file.size, kind, share: 0, state: 'going', picture, ...(isPaste(file.name) && file.pasted && { pasted: file.pasted }) })
    }
    setError(why)
    if (!fresh.length) return
    put([...now.current, ...fresh])
    fresh.forEach(send)
  }
  const remove = (key) => {
    const at = going.current.get(key), item = drop(key)
    going.current.delete(key)
    setError('')
    if (item?.state === 'going') at?.stop.abort()
    if (item?.attachment) road().then(({ removeAttachment }) => removeAttachment(item.attachment.id)).catch(() => {})
  }
  const retry = (key) => { setError(''); change(key, { state: 'going', share: 0 }); const item = now.current.find((one) => one.key === key); if (item) send(item) }
  // files of a message that did not go, each as it is now: up, not up, or still on its way (one that can never be taken stays away)
  const receive = (parts) => {
    const fresh = parts.filter(({ item, never }) => !never && !now.current.some(({ key }) => key === item.key)).map((at) => {
      const known = going.current.get(at.item.key) === at
      going.current.set(at.item.key, at)
      if (!known && !at.attachment && !at.failed) at.done.then((attachment) => change(at.item.key, { state: 'ready', share: 1, attachment }), () => change(at.item.key, { state: 'failed' }))
      // (its picture's address ended with the page it came from)
      const picture = at.item.picture && !pictures.current.includes(at.item.picture) ? URL.createObjectURL(at.item.file) : at.item.picture
      if (picture && picture !== at.item.picture) pictures.current.push(picture)
      return { ...at.item, picture, ...(at.attachment ? { state: 'ready', share: 1, attachment: at.attachment } : { state: at.failed ? 'failed' : 'going' }) }
    })
    if (fresh.length) put([...fresh, ...now.current].slice(0, CHAT_FILE_LIMITS.files))
  }
  const take = () => {
    const sent = now.current.filter((item) => item.state !== 'failed')
    if (!sent.length) return null
    const parts = sent.map((item) => going.current.get(item.key))
    put(now.current.filter((item) => item.state === 'failed'))
    setError('')
    return {
      files: sent.map(({ name, kind }) => ({ name, kind })), names: names(sent), pasted: sent.length === 1 ? sent[0].pasted ?? '' : '', asks: sent.map(({ pasted }) => askInPaste(pasted)).find(Boolean) ?? '', done: sent.every((item) => item.state === 'ready'),
      ready: () => Promise.all(parts.map(({ done }) => done)),
      missing: () => [notUp(parts.map(({ item, failed }) => ({ ...item, state: failed ? 'failed' : 'ready' }))), parts.find(({ never }) => never)?.why ?? ''],
      back: (to = null) => (to?.receive ?? receive)(parts),
    }
  }
  return { items, error, accept: CHAT_FILE_ACCEPT.join(','), add, remove, retry, take, receive, onOpen }
}
/** Two lots of files that go with one message. */
export const joined = (a, b) => (!a || !b ? a || b || null : { files: [...a.files, ...b.files], names: `${a.files.length + b.files.length} files`, asks: a.asks || b.asks, done: a.done && b.done,
  ready: async () => [...await a.ready(), ...await b.ready()], back: (to = null) => { b.back(to); a.back(to) },
  missing: () => { const [one, two] = [a.missing(), b.missing()]; return [[one[0], two[0]].filter(Boolean).join(', '), one[1] || two[1]] } })
