import { useEffect, useRef, useState } from 'react'
import { DRAFT_WAIT_TRIES } from '../../api/common/chat-words.mjs'

/**
 * A drawing asked for past the draft burst (canvasConversation.preview says busy, with retryAfterMs), on a slate with a
 * board: `left` milliseconds are counted down, and the request is sent again, `send(...request, waits)`, when the time is
 * up, while the person stays. Up to DRAFT_WAIT_TRIES times in a row; then the refusal stands, as it is said.
 *
 * `begin(error, waits, request)` answers how long it waits, or 0 when there is nothing to wait for. `drop()` ends the wait.
 */
export default function useDraftWait(send) {
  const [wait, setWait] = useState(null)
  const [left, setLeft] = useState(0)
  const latest = useRef(send)
  latest.current = send
  useEffect(() => {
    if (!wait) return undefined
    const timer = setInterval(() => {
      const more = wait.until - Date.now()
      if (more > 0) { setLeft(more); return }
      setWait(null)
      latest.current(...wait.request, wait.waits)
    }, 1000)
    return () => clearInterval(timer)
  }, [wait])
  return {
    left: wait ? left : 0,
    /** The request that waits, as begin() was given it. */
    request: wait?.request ?? null,
    drop: () => setWait(null),
    begin(error, waits, request) {
      const ms = error?.error === 'busy' ? Math.min(60000, Math.floor(Number(error.details?.retryAfterMs) || 0)) : 0
      if (!(ms > 0) || waits >= DRAFT_WAIT_TRIES) return 0
      setLeft(ms)
      setWait({ until: Date.now() + ms, request, waits: waits + 1 })
      return ms
    },
  }
}
