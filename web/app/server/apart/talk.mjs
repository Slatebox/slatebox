// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// How the app and a reader's process (child.mjs) talk over their one pipe: frames of a length, a type and a body, the
// same both ways. JSON for calls and answers, plain bytes for a file being downloaded. Used by both sides, so it holds
// nothing of the app's.
const JSON_FRAME = 1
const BYTES_FRAME = 2
const HEAD = 5

/** One frame: a message (any JSON), or a piece of the bytes numbered id (none: that was the last). */
export function frame(message) {
  const body = Buffer.from(JSON.stringify(message), 'utf8')
  const head = Buffer.allocUnsafe(HEAD)
  head.writeUInt32BE(body.length, 0)
  head[4] = JSON_FRAME
  return [head, body]
}
export function bytesFrame(id, bytes) {
  const head = Buffer.allocUnsafe(HEAD + 4)
  head.writeUInt32BE(bytes.length + 4, 0)
  head[4] = BYTES_FRAME
  head.writeUInt32BE(id, HEAD)
  return [head, bytes]
}

/**
 * Reads frames from pieces as they come: feed(chunk). onMessage(message), onBytes(id, buffer).
 * most: the longest one frame, total: the most of all of them together; past either, onTooMuch() once and no more.
 */
export function frameReader({ onMessage, onBytes = () => {}, onTooMuch = () => {}, most = Infinity, total = Infinity }) {
  let parts = []
  let held = 0
  let need = HEAD
  let type = 0 // 0: the next is a head
  let seen = 0
  let over = false
  const take = (n) => {
    const all = parts.length === 1 ? parts[0] : Buffer.concat(parts, held)
    parts = all.length > n ? [all.subarray(n)] : []
    held -= n
    return all.subarray(0, n)
  }
  return function feed(chunk) {
    if (over || !chunk.length) return
    seen += chunk.length
    parts.push(chunk)
    held += chunk.length
    while (held >= need && !over) {
      if (!type) {
        const head = take(HEAD)
        need = head.readUInt32BE(0)
        type = head[4]
        if (need > most || seen > total || (type !== JSON_FRAME && type !== BYTES_FRAME) || (type === BYTES_FRAME && need < 4)) {
          over = true
          parts = []
          return onTooMuch()
        }
        continue
      }
      const body = take(need)
      const was = type
      need = HEAD
      type = 0
      if (was === JSON_FRAME) onMessage(JSON.parse(body.toString('utf8')))
      else onBytes(body.readUInt32BE(0), body.subarray(4))
    }
  }
}
