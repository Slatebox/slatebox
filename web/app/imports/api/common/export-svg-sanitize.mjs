// A slate's SVG at its hosted address (Export › SVG › Copy hosted link) is shown by the browser as a
// page of the file store's domain (files.slatebox.com), not downloaded. The browser sends the SVG, so
// the server never trusts it: it is read here and written again from an allowlist before it is
// stored. What comes out is only drawing:
//   - SVG elements by name (no script, no foreignObject, no iframe, no animation that could set a
//     link, no element of another namespace); an <a> keeps what it holds, without the link;
//   - no event handler attribute (on*), no attribute of another namespace but xlink:href, xml:space
//     and xml:lang, no xml:base;
//   - no reference outside the file: a link (href) names an element of the file (#id), a picture is a
//     data address (data:image/...;base64), an attribute calls only what is on a fixed list (svg-values.mjs:
//     colors, transforms, filters, a url() that names an element of the file), and a style (attribute or
//     <style>) the same, with data addresses of fonts and pictures;
//   - no <style>: what its rules say is written onto the shapes they are for (svg-sheet.mjs), and only fonts written into
//     the file stay in a sheet, written again from their parts;
//   - no DOCTYPE (no entities), no processing instruction (no xml-stylesheet), no comment.
// Every name and value is written escaped by this code, so what the browser parses is what this
// code decided to keep, whatever the input's markup. Input this reader cannot read as XML is refused
// (SvgSanitizeError), never stored. The engine's export (slateboxjs Export.ts, XMLSerializer) always reads.
//
// The presenter puts a deck's drawing into its page through the same reader (slateDrawing.mjs), with the slate's
// linked pictures kept (pictures: 'linked').
//
// MIT, runs without Meteor, on the server and in the browser (scripts/hosted-export-inline.test.mjs).

import { stylePieces } from './drawing-parts.mjs'
import { sheetLimits, sheetsOntoShapes } from './svg-sheet.mjs'
import { finish } from './steps.mjs'
import { LOCAL_REF, loadsNothing, sheetLoadsNothing } from './svg-values.mjs'

export const SVG_NS = 'http://www.w3.org/2000/svg'
export const XLINK_NS = 'http://www.w3.org/1999/xlink'

export class SvgSanitizeError extends Error {
  constructor(message) {
    super(message)
    this.name = 'SvgSanitizeError'
  }
}

// The drawing elements kept, each by the name it is written with (a page knows them in any capitals: lineargradient).
export const ELEMENTS = new Set([
  'svg', 'g', 'defs', 'title', 'desc', 'symbol', 'use', 'switch',
  'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
  'text', 'tspan', 'textPath', 'image',
  'linearGradient', 'radialGradient', 'stop', 'pattern', 'clipPath', 'mask', 'marker',
  'filter', 'feBlend', 'feColorMatrix', 'feComponentTransfer', 'feComposite', 'feConvolveMatrix',
  'feDiffuseLighting', 'feDisplacementMap', 'feDistantLight', 'feDropShadow', 'feFlood',
  'feFuncA', 'feFuncB', 'feFuncG', 'feFuncR', 'feGaussianBlur', 'feMerge', 'feMergeNode',
  'feMorphology', 'feOffset', 'fePointLight', 'feSpecularLighting', 'feSpotLight', 'feTile',
  'feTurbulence',
  'style',
])
// Kept for what they hold: the element itself goes.
const UNWRAP = new Set(['a'])
// Every name above by its small letters. A name is put right once, before anything is decided by it.
export const TAGS = new Map([...ELEMENTS, ...UNWRAP].map((name) => [name.toLowerCase(), name]))
// Elements whose link (href) may name an element of the file.
const LOCAL_HREF = new Set(['use', 'textPath', 'linearGradient', 'radialGradient', 'pattern', 'filter'])

// A picture written into the file. An SVG picture in an <image> is drawn as an image (no script runs).
const DATA_IMAGE = /^data:image\/(?:png|jpeg|gif|webp|svg\+xml)(?:;charset=[\w-]+)?;base64,[A-Za-z0-9+/=\s]*$/
// With pictures: 'linked', a picture may also be a web address, an address on this site, or any picture data address.
const LINKED_IMAGE = /^(?:https?:\/\/|\/(?!\/)|data:image\/)/i
// A font or picture a style may load (a style's @font-face, a fill pattern).
const DATA_STYLE = /^data:(?:font\/[\w.+-]+|application\/(?:font-woff2?|x-font-[\w-]+|font-sfnt|vnd\.ms-fontobject|octet-stream)|image\/(?:png|jpeg|gif|webp|svg\+xml))(?:;charset=[\w-]+)?;base64,[A-Za-z0-9+/=\s]*$/

/** Characters read in one step: about a millisecond. */
export const STEP = 30_000
// Shapes a sheet's rules are matched to: past it, the drawing is written without them.
const MAX_SHAPES = 50_000
// Tags open inside each other: further in, a shape is drawn without the groups around it (a browser reads each in the last).
const MAX_DEEP = 200

export const NAME = /[A-Za-z_][A-Za-z0-9_.:-]*/y
const SPACE = /[ \t\r\n]*/y
const ATTRIBUTE_NAME = /^[A-Za-z][A-Za-z0-9_.-]*$/

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

// A character XML 1.0 allows.
export const xmlChar = (code) => code === 0x9 || code === 0xa || code === 0xd || (code >= 0x20 && code <= 0xd7ff) || (code >= 0xe000 && code <= 0xfffd) || (code >= 0x10000 && code <= 0x10ffff)

// eslint-disable-next-line no-control-regex
const BAD_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f￾￿]/

function decode(raw) {
  if (BAD_CHARS.test(raw)) throw new SvgSanitizeError('The SVG holds a character XML does not allow.')
  if (!raw.includes('&')) return raw
  return raw.replace(/&([^;&\s]{0,12});?/g, (whole, ref) => {
    if (!whole.endsWith(';')) throw new SvgSanitizeError('The SVG holds an unfinished character reference.')
    if (Object.hasOwn(ENTITIES, ref)) return ENTITIES[ref]
    const m = /^#(?:x([0-9a-fA-F]{1,6})|([0-9]{1,7}))$/.exec(ref)
    if (!m) throw new SvgSanitizeError('The SVG names an entity XML does not define.')
    const code = m[1] ? parseInt(m[1], 16) : parseInt(m[2], 10)
    if (!xmlChar(code)) throw new SvgSanitizeError('The SVG holds a character XML does not allow.')
    return String.fromCodePoint(code)
  })
}

// A replaced text may be thousands of small ones until something reads a character of it: read here, each piece costs
// its own step and not the end's.
function whole(text) {
  text.charCodeAt(0)
  return text
}

// The same for a long text, a piece at a time: cut where no reference is open.
export function* decodeAll(raw, read = decode) {
  if (raw.length <= STEP || !raw.includes('&')) return read(raw)
  const parts = []
  for (let at = 0; at < raw.length;) {
    let end = Math.min(at + STEP, raw.length)
    const open = end < raw.length ? raw.lastIndexOf('&', end - 1) : -1
    if (open > at && open > end - 14) end = open
    parts.push(whole(read(raw.slice(at, end))))
    at = end
    yield
  }
  return parts.join('')
}

export const plainSpaces = (text) => text.replace(/[\t\n\r]/g, ' ')

// What `change` makes of a text, one that looks at each character by itself: a long one a piece at a time.
export function* inPieces(text, change) {
  if (text.length <= STEP) return change(text)
  const parts = []
  for (let at = 0; at < text.length; at += STEP) {
    parts.push(whole(change(text.slice(at, at + STEP))))
    yield
  }
  return parts.join('')
}

export const escapeText = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
export const escapeAttribute = (s) => escapeText(s).replace(/"/g, '&quot;').replace(/\t/g, '&#9;').replace(/\n/g, '&#10;').replace(/\r/g, '&#13;')

// A value with the characters a browser ignores inside a scheme taken out (java\tscript:).
// eslint-disable-next-line no-control-regex
const squeezed = (value) => value.replace(/[\u0000- \u007f-\u009f]+/g, '').toLowerCase()

/** Whether a style (a style attribute's declarations, or a <style> element's sheet) loads nothing from outside the file and runs nothing. */
export function safeStyle(css, tight = typeof css === 'string' ? squeezed(css) : '') {
  if (typeof css !== 'string' || css.includes('<')) return false
  if (/javascript:|vbscript:|-moz-binding|behavior:/.test(tight)) return false
  return sheetLoadsNothing(css, (target) => LOCAL_REF.test(target) || DATA_STYLE.test(target))
}

// A style without its custom properties that point at a part of the drawing (--p: url(#a)), as the canvas draws it.
const LINKED_PROPERTY = /^\s*--[^:]*:[^]*url\(/i
export const withoutLinkedProperties = (css) => (/--/.test(css) && /url\(/i.test(css) ? stylePieces(css).filter((one) => !LINKED_PROPERTY.test(one)).join(';') : css)

// The value an attribute is written with, or null when it is left out.
function keptAttribute(element, name, value, counts, pictures, tight = squeezed(value)) {
  const drop = () => {
    counts.attributes += 1
    return null
  }
  if (name === 'xmlns' || name.startsWith('xmlns:')) return null // written by this code, on the root only
  let local = name
  if (name.includes(':')) {
    if (name === 'xlink:href') local = 'href'
    else if (name === 'xml:space' || name === 'xml:lang') return value
    else return drop()
  }
  if (!ATTRIBUTE_NAME.test(local) || /^on/i.test(local)) return drop()
  // (a page's reader takes HREF for href)
  if (/^(?:href|style|src)$/i.test(local) && local !== 'href' && local !== 'style') return drop()
  if (local === 'href') {
    const target = value.trim()
    if (element === 'image' && (DATA_IMAGE.test(target) || (pictures === 'linked' && LINKED_IMAGE.test(target)))) return target
    if (LOCAL_HREF.has(element) && LOCAL_REF.test(target)) return target
    return drop()
  }
  if (local === 'style') return safeStyle(value, tight) ? withoutLinkedProperties(value) : drop()
  // (Names and words are kept in attributes too, a note's in aria-label and data-*: no browser reads those as a value.)
  if (/^(?:aria-|data-|(?:id|class|role|rel|lang)$)/.test(local)) return value
  if (/javascript:|vbscript:|data:/.test(tight) || !loadsNothing(value)) return drop()
  return value
}

/**
 * The SVG written again from the allowlist: { svg, removed: { elements, attributes }, unstyled }, svg starting
 * with the XML declaration, unstyled when its sheets asked for too much and none of their styles were used. Throws SvgSanitizeError when the input is not one SVG document this
 * reader can read (a DOCTYPE, unclosed or mismatched tags, a root that is not <svg>).
 * pictures: 'data' (only pictures written into the file) or 'linked' (also a picture by its address, for a drawing shown
 * inside the app). limits: how much its sheets may ask for (svg-sheet.mjs).
 */
export const sanitizeExportSvg = (input, options) => finish(readExportSvg(input, options))

/** The same in steps of about STEP characters, for a server that answers others between them (server/common/turns.mjs). */
export function* readExportSvg(input, { pictures = 'data', limits = sheetLimits() } = {}) {
  const source = input instanceof Uint8Array ? new TextDecoder().decode(input) : input
  if (typeof source !== 'string' || !source.trim()) throw new SvgSanitizeError('The SVG is empty.')
  const s = source.charCodeAt(0) === 0xfeff ? source.slice(1) : source
  // What is written: `out`, joined into `done` at each step, so a long drawing never holds a million small texts.
  const done = []
  let out = []
  const join = () => {
    if (out.length) done.push(out.join(''))
    out = []
  }
  const counts = { elements: 0, attributes: 0 }
  let unstyled = false
  // One frame per open element: { name, mode: 'keep' | 'unwrap' | 'drop' }.
  const stack = []
  let rootSeen = false
  let rootClosed = false
  // A <style> being read.
  let style = null
  // The sheets' texts, where the fonts among them are written, and the shapes with where their open tags are written
  // (their places are in `out`, which is joined only when there are none).
  const sheets = []
  let shapes = /<style/i.test(s) ? [] : null
  let fontsAt = null
  const place = (list) => ({ list, at: list.push('') - 1 })

  const dropping = () => stack.length > 0 && stack[stack.length - 1].mode === 'drop'

  function* writeText(raw) {
    const text = yield* decodeAll(raw)
    if (!stack.length) {
      if (text.trim()) throw new SvgSanitizeError('The SVG has text outside its root.')
      return
    }
    if (dropping()) return
    if (style) style.text += text
    else out.push(yield* inPieces(text, escapeText))
  }

  let i = 0
  let next = STEP
  const n = s.length
  while (i < n) {
    if (i > next) {
      next = i + STEP
      if (!shapes) join()
      yield
    }
    const lt = s.indexOf('<', i)
    if (lt === -1) {
      yield* writeText(s.slice(i))
      break
    }
    if (lt > i) yield* writeText(s.slice(i, lt))
    i = lt
    if (s.startsWith('<!--', i)) {
      const end = s.indexOf('-->', i + 4)
      if (end === -1) throw new SvgSanitizeError('The SVG has an unclosed comment.')
      counts.elements += 1 // (a page's reader may end it sooner)
      i = end + 3
      continue
    }
    if (s.startsWith('<![CDATA[', i)) {
      const end = s.indexOf(']]>', i + 9)
      if (end === -1 || !stack.length) throw new SvgSanitizeError('The SVG has a stray CDATA section.')
      const text = s.slice(i + 9, end)
      if (BAD_CHARS.test(text)) throw new SvgSanitizeError('The SVG holds a character XML does not allow.')
      if (!dropping()) {
        if (style) style.text += text
        else out.push(yield* inPieces(text, escapeText))
      }
      i = end + 3
      continue
    }
    if (s.startsWith('<!', i)) throw new SvgSanitizeError('The SVG has a declaration (a DOCTYPE); it is not read.')
    if (s.startsWith('<?', i)) {
      // The XML declaration, or an instruction (xml-stylesheet): none is written again.
      const end = s.indexOf('?>', i + 2)
      if (end === -1) throw new SvgSanitizeError('The SVG has an unclosed processing instruction.')
      if (i) counts.elements += 1
      i = end + 2
      continue
    }
    if (s.startsWith('</', i)) {
      NAME.lastIndex = i + 2
      const m = NAME.exec(s)
      if (!m) throw new SvgSanitizeError('The SVG has a broken closing tag.')
      SPACE.lastIndex = NAME.lastIndex
      SPACE.exec(s)
      if (s[SPACE.lastIndex] !== '>') throw new SvgSanitizeError('The SVG has a broken closing tag.')
      const frame = stack.pop()
      if (!frame || frame.written !== m[0]) throw new SvgSanitizeError('The SVG has a closing tag that matches no open one.')
      if (frame.style) {
        if (style.applies) {
          if (!fontsAt && !shapes) join()
          fontsAt ??= place(shapes ? out : done)
          sheets.push(style.text)
        } else counts.elements += 1
        style = null
      } else if (frame.mode === 'keep') out.push(`</${frame.name}>`)
      if (!stack.length) rootClosed = true
      i = SPACE.lastIndex + 1
      continue
    }
    // An open tag.
    NAME.lastIndex = i + 1
    const m = NAME.exec(s)
    if (!m) throw new SvgSanitizeError('The SVG has a broken tag.')
    const name = TAGS.get(m[0].toLowerCase()) ?? m[0]
    let j = NAME.lastIndex
    const attributes = []
    const seen = new Set()
    const named = new Set()
    let selfClosing = false
    for (;;) {
      if (j > next) {
        next = j + STEP
        yield
      }
      SPACE.lastIndex = j
      SPACE.exec(s)
      const hadSpace = SPACE.lastIndex > j
      j = SPACE.lastIndex
      if (s[j] === '>') {
        j += 1
        break
      }
      if (s[j] === '/' && s[j + 1] === '>') {
        selfClosing = true
        j += 2
        break
      }
      if (!hadSpace) throw new SvgSanitizeError('The SVG has a broken tag.')
      NAME.lastIndex = j
      const a = NAME.exec(s)
      if (!a) throw new SvgSanitizeError('The SVG has a broken attribute.')
      j = NAME.lastIndex
      SPACE.lastIndex = j
      SPACE.exec(s)
      j = SPACE.lastIndex
      if (s[j] !== '=') throw new SvgSanitizeError('The SVG has an attribute with no value.')
      SPACE.lastIndex = j + 1
      SPACE.exec(s)
      j = SPACE.lastIndex
      const quote = s[j]
      if (quote !== '"' && quote !== "'") throw new SvgSanitizeError('The SVG has an unquoted attribute.')
      const end = s.indexOf(quote, j + 1)
      if (end === -1) throw new SvgSanitizeError('The SVG has an unclosed attribute.')
      const raw = s.slice(j + 1, end)
      if (raw.includes('<')) throw new SvgSanitizeError('The SVG has a "<" in an attribute.')
      if (seen.has(a[0])) throw new SvgSanitizeError('The SVG repeats an attribute.')
      seen.add(a[0])
      // (one written all in capitals is the one a page reads, and there the first of two counts)
      const attribute = /[a-z]/.test(a[0]) ? a[0] : a[0].toLowerCase()
      j = end + 1
      if (named.has(attribute)) {
        counts.attributes += 1
        continue
      }
      named.add(attribute)
      // XML turns white space in a value into spaces.
      attributes.push([attribute, yield* inPieces(yield* decodeAll(raw), plainSpaces)])
    }
    i = j

    if (rootClosed) throw new SvgSanitizeError('The SVG has more than one root.')
    if (!stack.length) {
      if (rootSeen || name !== 'svg') throw new SvgSanitizeError('The file is not an SVG.')
      rootSeen = true
    }
    let mode
    if (dropping() || style) mode = 'drop'
    else if (ELEMENTS.has(name)) mode = stack.length >= MAX_DEEP && !selfClosing && name !== 'style' ? 'unwrap' : 'keep'
    else if (UNWRAP.has(name)) mode = 'unwrap'
    else mode = 'drop'
    if (mode !== 'keep' && !dropping() && !style) counts.elements += 1

    let open = null
    let shape = null
    if (mode === 'keep' && name !== 'style') {
      const parts = [`<${name}`]
      const written = {}
      let own = 0 // where its own style is written: after its other attributes when it has none
      if (!stack.length) parts.push(` xmlns="${SVG_NS}" xmlns:xlink="${XLINK_NS}"`)
      for (const [k, [attribute, value]] of attributes.entries()) {
        if (k % 1000 === 999) yield
        const kept = keptAttribute(name, attribute, value, counts, pictures, yield* inPieces(value, squeezed))
        if (kept === null) continue
        written[attribute] = kept
        if (attribute === 'style') own = parts.length
        parts.push(` ${attribute}="${yield* inPieces(kept, escapeAttribute)}"`)
      }
      open = parts.join('')
      if (shapes) {
        shape = { tag: name, id: written.id, classes: written.class, own: written.style ?? '', wrote: written.style ?? '', parent: stack[stack.length - 1]?.shape, at: out.length, before: parts.slice(0, own || parts.length).join(''), after: own ? parts.slice(own + 1).join('') : '' }
        shapes.push(shape)
        if (shapes.length > MAX_SHAPES) {
          shapes = null
          counts.elements += 1
          if (fontsAt) {
            const rest = out.splice(fontsAt.at + 1)
            join()
            fontsAt = place(done)
            out = rest
          }
        }
      }
    }

    if (selfClosing) {
      if (!stack.length) throw new SvgSanitizeError('The SVG is empty.')
      if (open) {
        out.push(`${open}/>`)
        if (shape) shape.after += '/>'
      }
      continue
    }
    const frame = { name, written: m[0], mode, shape: shape ?? stack[stack.length - 1]?.shape }
    if (mode === 'keep' && name === 'style') {
      frame.style = true
      // (a sheet for print, or in another language, is not for the screen)
      const of = Object.fromEntries(attributes)
      style = { text: '', applies: /^(?:|all|screen)$/i.test((of.media ?? '').trim()) && /^(?:|text\/css)$/i.test((of.type ?? '').trim()) }
    } else if (mode === 'keep') {
      out.push(`${open}>`)
      if (shape) shape.after += '>'
    }
    stack.push(frame)
  }
  if (!rootSeen || stack.length) throw new SvgSanitizeError('The SVG is not complete.')
  if (sheets.length) {
    const { styles, fonts, moves, left, over } = yield* sheetsOntoShapes(sheets, shapes ?? [], { length: n, limits })
    counts.elements += left
    unstyled = Boolean(over || !shapes)
    let k = 0
    for (const shape of shapes ?? []) {
      if ((k += 1) % 1000 === 0) yield
      const { at, before, after, own } = shape
      const css = styles.get(shape) ?? ''
      if (!css && own === shape.wrote) continue
      // (the text as it is written, checked last)
      if (safeStyle(css + own)) out[at] = `${before} style="${escapeAttribute(withoutLinkedProperties(css + own))}"${after}`
      else counts.attributes += 1
    }
    const kept = [fonts, moves].filter((one) => one && safeStyle(one)).join('')
    if (kept) fontsAt.list[fontsAt.at] = `<style>${escapeText(kept)}</style>`
  }
  join()
  return { svg: `<?xml version="1.0" encoding="UTF-8"?>\n${done.join('')}`, removed: counts, unstyled }
}
