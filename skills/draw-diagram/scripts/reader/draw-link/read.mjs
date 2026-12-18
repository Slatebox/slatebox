// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A diagram carried in a link's fragment: <app>/draw#d=1.<data>, or <app>/draw#mermaid=<text, percent-encoded> for a
// small one written by hand. A browser never sends the fragment to a server, so the diagram stays between the link and
// the page until the person keeps it. skills/draw-diagram/scripts/link.mjs writes these links.
//
// <data> is base64url of raw-deflated JSON: { "mermaid": "...", "title": "..." }. Anyone can write a link, so every part
// is bounded before it is read: the fragment's length, the bytes it may unpack to (stopped while unpacking, never
// after), the keys, the characters, and then the diagram itself (slate.mjs).

export const DRAW_LIMITS = Object.freeze({
  fragment: 60000, // characters after the #
  text: 60000, // characters of diagram
  bytes: 200000, // bytes unpacked
  title: 120,
  // what a page (and the server, when it is kept) lays out in well under a second: the time grows faster than the lines
  notes: 200,
  lines: 250,
  words: 1500, // characters on one note or line: an endless one takes a browser minutes to fit
})

/** code: empty | broken | version | too-big | kind | diagram | browser. message: a sentence for the person. */
export class DrawLinkError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'DrawLinkError'
    this.code = code
  }
}
const broken = () => new DrawLinkError('broken', 'This link is incomplete or was changed on its way here. Ask for it again, or copy the whole link.')
const tooBig = () => new DrawLinkError('too-big', 'This link holds more than a diagram link can.')

// Control characters (but tab and line breaks), and the marks that hide or reorder text.
// eslint-disable-next-line no-control-regex
const HIDDEN = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/
/** Whether a text holds a character that hides or reorders what it says. */
export const hidesText = (text) => HIDDEN.test(text)
const BASE64URL = /^[A-Za-z0-9_-]+$/

/** { mermaid, title } checked: exactly these keys, strings, within the limits. Throws DrawLinkError. */
export function checkDraw(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw broken()
  if (Object.keys(value).some((key) => key !== 'mermaid' && key !== 'title')) throw broken()
  const { mermaid, title = '' } = value
  if (typeof mermaid !== 'string' || typeof title !== 'string') throw broken()
  if (!mermaid.trim()) throw new DrawLinkError('empty', 'This link has no diagram in it.')
  if (mermaid.length > DRAW_LIMITS.text || title.length > DRAW_LIMITS.title) throw tooBig()
  if (hidesText(mermaid) || hidesText(title)) throw broken()
  return { mermaid, title: title.trim() }
}

function bytesOf(data) {
  if (!BASE64URL.test(data)) throw broken()
  let binary
  try { binary = atob(data.replace(/-/g, '+').replace(/_/g, '/')) } catch { throw broken() }
  return Uint8Array.from(binary, (c) => c.charCodeAt(0))
}

async function unpack(bytes) {
  if (typeof DecompressionStream !== 'function') throw new DrawLinkError('browser', 'This browser is too old to open a diagram link. Open it in a current one.')
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  const reader = stream.getReader()
  const parts = []
  let total = 0
  for (;;) {
    let step
    try { step = await reader.read() } catch { throw broken() }
    if (step.done) break
    total += step.value.length
    if (total > DRAW_LIMITS.bytes) {
      reader.cancel().catch(() => {})
      throw tooBig()
    }
    parts.push(step.value)
  }
  const all = new Uint8Array(total)
  let at = 0
  for (const part of parts) { all.set(part, at); at += part.length }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(all) } catch { throw broken() }
}

/** The diagram a location's hash carries: { mermaid, title }. Throws DrawLinkError. */
export async function readDrawLink(hash) {
  const fragment = `${hash ?? ''}`.replace(/^#/, '')
  if (!fragment) throw new DrawLinkError('empty', 'This link has no diagram in it.')
  if (fragment.length > DRAW_LIMITS.fragment) throw tooBig()
  if (fragment.startsWith('mermaid=')) {
    let mermaid
    // percent-decoding only: a + in a diagram stays a +
    try { mermaid = decodeURIComponent(fragment.slice('mermaid='.length)) } catch { throw broken() }
    return checkDraw({ mermaid })
  }
  const packed = /^d=(\d{1,3})\.(.+)$/s.exec(fragment)
  if (!packed) throw broken()
  if (packed[1] !== '1') throw new DrawLinkError('version', 'This link was made for a newer Slatebox. Update this one, or open the link at app.slatebox.com.')
  let value
  try { value = JSON.parse(await unpack(bytesOf(packed[2]))) } catch (error) { throw error instanceof DrawLinkError ? error : broken() }
  return checkDraw(value)
}
