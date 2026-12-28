// The start page takes the served page over (shellHandover.mjs) once its own box stands: the words with their cursor, the filter,
// the choice that was pressed, where the keyboard and the page were, and what was sent. Once, in one task, so nothing moves and
// no key is lost. Used by both start pages (FirstSlate.jsx, components/make/DoorPage.jsx).
import { useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { backInBox, keepWords, readShell, shellBox, takeOver, unsend } from './shellHandover.mjs'

/**
 * on: whether there is something to take over. own: words sent on our own home page (shellHandover.mjs ownWords). box: a ref to the page's own box (or none: the served page goes all the same).
 * said: words kept from before a reload. text, setText: the box's words. before(read): the page is set as the served one is
 * (filter, choice), before anything is drawn. send(words, read): → what carries out the message that was sent, run once React has
 * put the page up (it opens another page), or null: it belongs in the box again. then(read): the served page has gone; → what
 * carries out a choice that was pressed, run the same way.
 */
export default function useShell({ on = true, own = null, box, said = '', text, setText, before, send, then }) {
  const handover = useRef(null)
  const [, setTook] = useState(0)
  const after = (read) => { const go = then?.(read); if (go) queueMicrotask(go) }
  useLayoutEffect(() => {
    // sent on our own home page, by somebody who sees no served page (words over the limit stay in the box, which says so)
    if (own?.take()) { const go = send(own.words, { sent: own.words }); if (go) { setText(''); queueMicrotask(go) } return undefined }
    const served = on && shellBox()
    if (!served) return undefined
    const kept = keepWords(served, said)
    const take = (sync) => {
      let read = backInBox(readShell(served), kept)
      if (read.sent) {
        // (it stays in sight, sent, until the slate it makes opens: shellHandover.mjs leaveShell and handNext)
        const go = send(read.sent, read)
        if (go) { globalThis.window.sbNew?.taken?.(); setText(''); queueMicrotask(go); return }
        unsend(served)
        read = { ...readShell(served), sent: null }
      }
      handover.current = { served, read }
      const set = () => { before?.(read); setText(read.value); setTook((n) => n + 1) }
      if (sync) flushSync(set)
      else set()
    }
    // mid-word in an input method: taken over once the word is in (a composition does not move between boxes)
    if (served.input.hasAttribute('data-composing')) {
      // (meanwhile the page's own box under it is neither read out nor reached: one box at a time)
      const form = box.current?.closest('form')
      if (form) form.inert = true
      const done = () => setTimeout(() => { if (form) form.inert = false; take(true) })
      served.input.addEventListener('compositionend', done, { once: true })
      return () => { served.input.removeEventListener('compositionend', done); if (form) form.inert = false }
    }
    take(false)
    return undefined
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const now = handover.current
    if (!now) return
    // a start page that draws no box of its own (a job already on its way): the served one goes all the same
    if (!box.current) { handover.current = null; takeOver(now.served, null, { ...now.read, focused: false }); after(now.read); return }
    if (box.current.value !== now.read.value) return
    // still in the same task as the reading (a layout effect), so this is the box as it is: read again if it moved
    const again = readShell(now.served)
    if (again.value !== now.read.value || again.start !== now.read.start || again.end !== now.read.end) {
      handover.current = { ...now, read: { ...again, sent: null } }
      setText(again.value)
      setTook((n) => n + 1)
      return
    }
    handover.current = null
    takeOver(now.served, box.current, now.read)
    after(now.read)
  })
}
