// The pictures inside an SVG that is about to be drawn. The drawing decodes each one whole, and there are many ways to
// write one down, so the SVG is read and written again here with one rule: a picture is a plain data address of a PNG, JPEG,
// WebP or GIF whose first bytes say its size (picture-header.mjs). Any other is left out, wherever and however it is
// written, and pictures that are too large together refuse the drawing. What is drawn is what was read here, in UTF-8.
// Everything else stays as it was, but for comments, processing instructions and the DOCTYPE's name.
// MIT, runs without Meteor (scripts/svg-pictures.test.mjs).
import { createHash } from 'node:crypto'
import { heldBytes, pictureHeader } from './picture-header.mjs'

export const SVG_PICTURE_LIMITS = Object.freeze({
  /** Most pixels, of one picture and of all in one SVG (the same one used twice is one). */
  maxPixels: 40_000_000,
  /** Most the drawing may hold of them. */
  maxHeldBytes: 420 * 1024 * 1024,
})

export class SvgRenderError extends Error {
  constructor(code, message) {
    super(message)
    this.name = 'SvgRenderError'
    this.code = code
  }
}
const unreadable = (why) => new SvgRenderError('invalid', `That image could not be drawn: ${why}`)

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
const read = (raw) => (raw.includes('&') ? raw.replace(/&([^;&]{0,12};)?/g, (whole, ref = '') => {
  const name = ref.slice(0, -1)
  if (Object.hasOwn(NAMED, name)) return NAMED[name]
  const [, hex, ten] = /^#(?:x([0-9a-f]{1,6})|(\d{1,7}))$/i.exec(name) ?? []
  const code = hex ? parseInt(hex, 16) : ten ? Number(ten) : -1
  if (code < 1 || code > 0x10ffff) throw unreadable('it names a character it does not explain.')
  return String.fromCodePoint(code)
}) : raw)
const written = (text) => text.replace(/[&<>"\t\n\r]/g, (c) => `&#${c.charCodeAt(0)};`)
const words = (text) => text.replace(/[&<>\r]/g, (c) => `&#${c.charCodeAt(0)};`)

// Text that names no data address, however it is written: an address drops line breaks, and a style may write any letter
// by its number (\64 ata:).
const asRead = (text) => text.replace(/\\(?:([0-9a-f]{1,6})\s?|([^\n]))/gi, (_, hex, plain) => (hex ? String.fromCodePoint(Math.min(parseInt(hex, 16) || 0xfffd, 0x10ffff)) : plain)).replace(/[\t\n\r]/g, '')
const count = (text) => text.match(/data:/gi)?.length ?? 0
function withoutData(text) {
  if (!text.includes(':') && !text.includes('\\')) return text
  const without = text.replace(/data:/gi, 'x:')
  return count(asRead(without)) ? '' : without
}

function sourceOf(svg) {
  if (!Buffer.isBuffer(svg)) return String(svg)
  const [, label] = /^\s*<\?xml[^>]*?\sencoding\s*=\s*["']([\w.:-]+)["']/.exec(svg.toString('latin1', 0, 300)) ?? []
  const [a, b] = svg
  const named = (a === 0xff && b === 0xfe) ? 'utf-16le' : (a === 0xfe && b === 0xff) ? 'utf-16be' : label || 'utf-8'
  try { return new TextDecoder(named).decode(svg) } catch { throw unreadable('its text is in an unknown encoding.') }
}

const TAG_NAME = /[^\s/>=<"'&]+/y
const SPACE = /\s*/y

/** { svg, pixels }: the SVG as text to draw, and the pixels of the pictures in it. Throws code 'too-large' or 'invalid'. */
export function withPlainPictures(input, limits = SVG_PICTURE_LIMITS) {
  const s = sourceOf(input).replace(/^\ufeff/, '')
  const out = []
  const seen = new Set()
  const sum = { pixels: 0, held: 0 }

  // The picture's address, plainly written, or null when it is left out.
  const picture = (value) => {
    const [, body] = /^data:[^,]{0,200};base64,([A-Za-z0-9+/]+={0,2})$/i.exec(value.replace(/\s+/g, '')) ?? []
    const bytes = body && Buffer.from(body, 'base64')
    const header = bytes && pictureHeader(bytes)
    if (!header) return null
    const name = createHash('sha256').update(bytes).digest('hex')
    if (!seen.has(name)) {
      seen.add(name)
      const pixels = header.width * header.height
      sum.pixels += pixels
      sum.held += heldBytes({ ...header, inOrder: false }) + pixels * 4 // (decoded whole, then kept as the drawing uses it)
      if (sum.pixels > limits.maxPixels || sum.held > limits.maxHeldBytes) throw new SvgRenderError('too-large', 'The pictures in that image are too large to draw.')
    }
    return `data:image/${header.kind};base64,${body}`
  }

  const past = (mark, from) => {
    const at = s.indexOf(mark, from)
    if (at < 0) throw unreadable('it ends too soon.')
    return at + mark.length
  }
  let style = null // the text of the <style> being read, joined: a word may be cut in two by a CDATA section
  let deep = 0
  const text = (said) => {
    if (style) style.push(said)
    else if (deep) out.push(words(said))
    else if (said.trim()) throw unreadable('it has words outside its drawing.')
  }
  let i = 0
  while (i < s.length) {
    const lt = s.indexOf('<', i)
    if (lt !== i) text(read(s.slice(i, lt < 0 ? s.length : lt)))
    if (lt < 0) break
    i = lt
    if (s.startsWith('<!--', i)) i = past('-->', i + 4)
    else if (s.startsWith('<![CDATA[', i)) {
      const end = past(']]>', i + 9)
      text(s.slice(i + 9, end - 3))
      i = end
    } else if (s.startsWith('<?', i)) i = past('?>', i + 2)
    else if (s.startsWith('<!', i)) {
      const end = past('>', i)
      if (deep || !/^<!doctype\s[^[<]*>$/i.test(s.slice(i, end))) throw unreadable('it defines its own words.')
      i = end
    } else if (s[i + 1] === '/') {
      const end = past('>', i)
      const name = s.slice(i + 2, end - 1).trim()
      if (style && /(?:^|:)style$/i.test(name)) {
        out.push(words(withoutData(style.join(''))))
        style = null
      }
      out.push(`</${name}>`)
      deep -= 1
      i = end
    } else {
      TAG_NAME.lastIndex = i + 1
      const name = TAG_NAME.exec(s)?.[0]
      if (!name || style) throw unreadable('it is not well formed.')
      const local = name.slice(name.lastIndexOf(':') + 1).toLowerCase()
      out.push(`<${name}`)
      i += 1 + name.length
      for (;;) {
        SPACE.lastIndex = i
        i += SPACE.exec(s)[0].length
        if (s[i] === '>' || (s[i] === '/' && s[i + 1] === '>')) break
        TAG_NAME.lastIndex = i
        const key = TAG_NAME.exec(s)?.[0]
        if (!key) throw unreadable('it is not well formed.')
        SPACE.lastIndex = i + key.length
        let at = i + key.length + SPACE.exec(s)[0].length
        if (s[at] !== '=') throw unreadable('it is not well formed.')
        SPACE.lastIndex = at + 1
        at += 1 + SPACE.exec(s)[0].length
        const quote = s[at]
        if (quote !== '"' && quote !== "'") throw unreadable('it is not well formed.')
        const end = past(quote, at + 1)
        const value = read(s.slice(at + 1, end - 1))
        const isPicture = (local === 'image' || local === 'feimage') && /(?:^|:)href$/i.test(key)
        const kept = isPicture ? (value.startsWith('#') ? value : picture(value)) : withoutData(value)
        if (kept !== null) out.push(` ${key}="${written(kept)}"`)
        i = end
      }
      const closed = s[i] === '/'
      out.push(closed ? '/>' : '>')
      i += closed ? 2 : 1
      if (!closed) {
        deep += 1
        if (local === 'style') style = []
      }
    }
  }
  return { svg: out.join(''), pixels: sum.pixels }
}
