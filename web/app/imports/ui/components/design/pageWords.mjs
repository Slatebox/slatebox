// The words of a page as its picture draws them, for its PDF (api/common/pdf-words.mjs): each run's letters and where they
// stand. Read from the very drawing the picture is made of, never from the slate: what a picture leaves out (a note a board
// hides, a suggestion that waits, the words of an empty place) is not in the file's words either. What is in the drawing and
// still cannot be seen (an answer under a card, words cut off by a frame, white on white) is not either (seenWords).
import { across, around, barsOf, cutToSheets, lettersIn, markAddresses, markOwnOver, MOST_TILES_WITH_WORDS, noteAddress, pastBox, pictureLine, readsFromRight, seenWords, sheetOf, sheetsUnder, wholeOf, wordSteps } from '../../../api/common/design/page-words.mjs'
import { pdfOfPages } from '../../../api/common/export-pdf.mjs'
import { plainColor } from '../../../api/common/svg-values.mjs'
import { fillGround } from '../../common/slatePicture.mjs'

export { MOST_WORDS, wholeOf } from '../../../api/common/design/page-words.mjs'
// A slate's file waits this long for its words, all its pages together (the drawing of them not counted): those that come too late have their picture alone.
export const WORDS_MS = 10_000
const TURN_MS = 40

const SVG = 'http://www.w3.org/2000/svg'
const KEPT = new Set(['svg', 'g', 'a', 'text', 'tspan', 'textPath'])
const FACTS = ['viewBox', 'preserveAspectRatio', 'transform', 'x', 'y', 'dx', 'dy', 'rotate', 'width', 'height', 'font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch', 'letter-spacing', 'word-spacing', 'text-anchor',
  'dominant-baseline', 'alignment-baseline', 'baseline-shift', 'direction', 'unicode-bidi', 'writing-mode', 'textLength', 'lengthAdjust', 'startOffset', 'xml:space', 'data-node-id']
const LOOKS = ['font', 'font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch', 'font-variant', 'font-feature-settings', 'font-variant-numeric', 'letter-spacing', 'word-spacing', 'text-anchor', 'dominant-baseline',
  'direction', 'unicode-bidi', 'writing-mode', 'white-space', 'transform']

// What places a text's letters, which its bars are not placed by.
const PLACES = new Set(['x', 'y', 'dx', 'dy', 'rotate', 'textLength', 'lengthAdjust', 'id'])

const unseen = (el) => el.getAttribute('display') === 'none' || el.getAttribute('visibility') === 'hidden' || el.getAttribute('opacity') === '0' ||
  el.style?.display === 'none' || el.style?.visibility === 'hidden' || el.style?.opacity === '0'
const inkless = (el) => (el.getAttribute('fill') === 'none' || el.getAttribute('fill') === 'transparent' || el.getAttribute('fill-opacity') === '0') && !(el.getAttribute('stroke') && el.getAttribute('stroke') !== 'none')

/** Only what places words, copied by name: nothing else of the drawing (a script, a picture, a filter) comes onto the page. */
let lineNumber = 0
function wordsAlone(from, doc, root) {
  if (from.nodeType === 3 || from.nodeType === 4) return doc.createTextNode(from.data)
  if (from.nodeType !== 1 || !KEPT.has(from.localName) || unseen(from) || (from.localName === 'text' && inkless(from))) return null
  if (from.localName !== 'text' && from.localName !== 'tspan' && from.localName !== 'textPath' && !from.querySelector('text')) return null
  const to = doc.createElementNS(SVG, from.localName)
  for (const name of FACTS) if (from.hasAttribute(name)) to.setAttribute(name, from.getAttribute(name))
  for (const name of LOOKS) { const value = from.style?.getPropertyValue(name); if (value) to.style.setProperty(name, value) }
  if (from.localName === 'textPath') {
    const id = (from.getAttribute('href') || from.getAttribute('xlink:href') || '').replace(/^#/, '')
    const line = [...root.querySelectorAll('path')].find((path) => path.id === id)
    if (!line?.getAttribute('d')) return null
    const path = doc.createElementNS(SVG, 'path'), own = lineNumber += 1
    path.id = `page-words-line-${own}`; path.setAttribute('d', line.getAttribute('d')); path.setAttribute('fill', 'none')
    to.setAttribute('href', `#page-words-line-${own}`); to.wordsLine = path
  }
  const words = ['text', 'tspan', 'textPath'].includes(from.localName)
  for (const child of from.childNodes) {
    if (!words && child.nodeType !== 1) continue
    const kept = wordsAlone(child, doc, root)
    if (kept?.wordsLine) to.wordsLine = kept.wordsLine
    if (kept) to.appendChild(kept)
  }
  if (from.localName === 'text') to.drawnAs = from
  if (words) to.paint = from.getAttribute('fill') || from.style?.fill || null
  if (from.localName === 'text' && to.wordsLine) { const both = doc.createElementNS(SVG, 'g'); both.append(to.wordsLine, to); return both }
  return to
}

const turned = (matrix, x, y) => ({ x: matrix.a * x + matrix.c * y + matrix.e, y: matrix.b * x + matrix.d * y + matrix.f })

/** Where a word's letters stand in it, as shares of its width. stand: [left, right] of each of its characters. */
const lettersAt = (word, stand, left, right) => () => {
  let at = 0
  return lettersIn(word).map((text) => {
    const boxes = stand.slice(at, at += text.length).filter(Boolean)
    return boxes.length ? { text, from: (Math.min(...boxes.map(([from]) => from)) - left) / (right - left), to: (Math.max(...boxes.map(([, to]) => to)) - left) / (right - left) } : { text, from: 0, to: 0 }
  })
}

/** The color a part of a text is drawn in when it says one itself, or null for the text's own. */
const paintOf = (part) => { for (let at = part; at && at.localName !== 'text'; at = at.parentNode) if (at.paint) return at.paint; return null }

/**
 * How far below the top of its line's box a text's letters stand, as a share of that box, or null where the drawing itself says so: a line that is set by its middle or its top gives that
 * as its place, not its letters' feet, and a dot or a hyphen would be looked for above where it is.
 */
let ruler = null
function feetOf(style, text) {
  if ([style, getComputedStyle(text)].every(({ dominantBaseline }) => !dominantBaseline || dominantBaseline === 'auto' || dominantBaseline === 'alphabetic')) return null
  ruler ??= document.createElement('canvas').getContext('2d')
  ruler.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
  const { fontBoundingBoxAscent: up, fontBoundingBoxDescent: down } = ruler.measureText('x')
  return up > 0 && down >= 0 ? up / (up + down) : null
}

/** How far a word's ink reaches past its box (page-words.mjs pastBox), as the browser would draw it by itself. */
function pastOf(style, word, set) {
  if (!(set > 0)) return null
  ruler ??= document.createElement('canvas').getContext('2d')
  ruler.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
  if ('letterSpacing' in ruler) ruler.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing
  const { width, actualBoundingBoxLeft: left, actualBoundingBoxRight: right, actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = ruler.measureText(word)
  return pastBox({ left: left / set, right: (right - width) / set, up: up / set - 1, down: down / set - 0.25 })
}

/** The runs of one drawn text (a word, or the space after it), each at its own place: [{ text, x, y, width, height, angle }] in the page's own units. */
function runsOf(text, home) {
  const said = text.textContent, lines = []
  // (the lines of a note are its tspans; a text without any is one line)
  const parts = [...text.querySelectorAll('tspan')].filter((part) => !part.querySelector('tspan') && part.textContent)
  let from = 0
  for (const part of parts.length ? parts : [text]) {
    const words = part.textContent, start = parts.length ? said.indexOf(words, from) : 0
    from = start + words.length
    const runs = [], style = getComputedStyle(part), feet = feetOf(style, text)
    for (const { 0: run, index } of words.matchAll(/\s+|\S+/gu)) {
      let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity, first = null, last = null
      const stand = []
      for (let i = 0; i < run.length; i += 1) {
        const at = start + index + i
        if (at >= text.getNumberOfChars()) break
        const box = text.getExtentOfChar(at)
        if (!(box.height > 0)) continue
        first ??= at; last = at
        stand[i] = [box.x, box.x + box.width]
        left = Math.min(left, box.x); top = Math.min(top, box.y); right = Math.max(right, box.x + box.width); bottom = Math.max(bottom, box.y + box.height)
      }
      if (first === null || !(right > left)) continue
      const matrix = home.multiply(text.getScreenCTM()), lean = text.getRotationOfChar(first)
      let size = bottom - top, corner = { x: left, y: top }, far = { x: right, y: top }, base = feet === null ? text.getStartPositionOfChar(first).y - top : feet * size
      if (lean) {
        const a = text.getStartPositionOfChar(first), b = text.getEndPositionOfChar(last), long = Math.hypot(b.x - a.x, b.y - a.y) || 1, along = (p) => ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / long
        for (const i of stand.keys()) if (stand[i]) stand[i] = [along(text.getStartPositionOfChar(start + index + i)), along(text.getEndPositionOfChar(start + index + i))].sort((one, other) => one - other)
        left = 0; right = long
        const up = { x: Math.sin((lean * Math.PI) / 180), y: -Math.cos((lean * Math.PI) / 180) }
        size = Number.parseFloat(getComputedStyle(text).fontSize) || size
        base = size * 0.8
        corner = { x: a.x + up.x * size * 0.8, y: a.y + up.y * size * 0.8 }; far = { x: corner.x + b.x - a.x, y: corner.y + b.y - a.y }
      }
      const one = turned(matrix, corner.x, corner.y), other = turned(matrix, far.x, far.y), width = Math.hypot(other.x - one.x, other.y - one.y)
      if (!(width > 0)) continue
      const k = Math.hypot(matrix.c, matrix.d), set = Number.parseFloat(style.fontSize) || size / 1.25
      runs.push({ text: /^\s+$/u.test(run) ? ' ' : run, x: one.x, y: one.y, width, height: size * k, size: set * k, base: base * k, past: /^\s/u.test(run) ? null : pastOf(style, run, set), fill: paintOf(part), color: paintOf(part) ?? text.paint ?? null, family: style.fontFamily, letters: lettersAt(run, stand, left, right), angle: (Math.atan2(other.y - one.y, other.x - one.x) * 180) / Math.PI })
    }
    if (!runs.some((run) => run.text !== ' ')) continue
    // a line with words read from the right lies in the file as it lies on the page, and its reader turns it round
    if (readsFromRight(words)) { const turn = ((runs[0].angle || 0) * Math.PI) / 180, along = (run) => run.x * Math.cos(turn) + run.y * Math.sin(turn); runs.sort((a, b) => along(a) - along(b)) }
    lines.push(runs)
  }
  return lines
}

/** The dots of a part of the drawing, `scale` to a unit: enough to see whether a word is there. */
async function dotsOf(drawing, { x, y, width, height, scale }, background) {
  const across = Math.max(1, Math.round(width * scale)), down = Math.max(1, Math.round(height * scale)), asked = { width: across, height: down }
  const box = drawing.getAttribute('viewBox'), [left, top] = box.trim().split(/[\s,]+/).map(Number), was = Object.keys(asked).map((name) => [name, drawing.getAttribute(name)])
  drawing.setAttribute('viewBox', [left + x, top + y, width, height].join(' '))
  for (const [name, value] of Object.entries(asked)) drawing.setAttribute(name, value)
  const written = new XMLSerializer().serializeToString(drawing)
  drawing.setAttribute('viewBox', box)
  for (const [name, value] of was) if (value === null) drawing.removeAttribute(name); else drawing.setAttribute(name, value)
  const url = URL.createObjectURL(new Blob([written], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const image = new Image()
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error('The page could not be drawn again.')); image.src = url })
    await image.decode?.().catch(() => {})
    const canvas = Object.assign(document.createElement('canvas'), { width: across, height: down })
    const ink = canvas.getContext('2d', { willReadFrequently: true })
    fillGround(ink, background, across, down)
    ink.drawImage(image, 0, 0, across, down)
    return ink.getImageData(0, 0, across, down)
  } finally { URL.revokeObjectURL(url) }
}

/**
 * The words that are seen on a drawing (engine.svg with its frame): { notes, seen, over, left, wide, tall } (seenWords), or null when nothing is written on it.
 * textOf(noteId): a note's text, to tell an address from a part of one; background: what the picture is drawn on; most: more words than this
 * are refused; pause(): lets the page go on now and then, true when it did.
 */
async function seenOn(svg, { textOf = () => undefined, background = '#ffffff', most = Infinity, pause = async () => false, doc = document } = {}) {
  const drawing = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement
  const [, , wide, tall] = (drawing.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number)
  const root = wide > 0 && tall > 0 ? wordsAlone(drawing, doc, drawing) : null
  if (!root) return null
  root.setAttribute('width', wide); root.setAttribute('height', tall); root.setAttribute('aria-hidden', 'true')
  for (const [name, value] of Object.entries({ position: 'fixed', left: '0px', top: '0px', visibility: 'hidden', 'pointer-events': 'none', overflow: 'hidden' })) root.style.setProperty(name, value)
  const notes = []
  doc.body.appendChild(root)
  try {
    let at, home
    const stand = () => {
      at = root.getBoundingClientRect()
      const k = at.width / wide || 1
      home = root.createSVGMatrix(); home.a = home.d = 1 / k; home.e = -at.left / k; home.f = -at.top / k
    }
    stand()
    // (unseen, and measured a little at a time: a slate of a thousand notes would hold the page for seconds)
    for (const text of root.querySelectorAll('text')) {
      if (await pause()) stand()
      // (a presentation's step shows a part of the slate: what is far from it is not measured letter by letter)
      const near = text.getBoundingClientRect()
      if (near.right < at.left || near.left > at.right || near.bottom < at.top || near.top > at.bottom) continue
      const id = text.closest('[data-node-id]')?.getAttribute('data-node-id') ?? null
      const inside = markOwnOver(markAddresses(runsOf(text, home), id === null ? undefined : textOf(id))).filter((runs) => across(around(runs), { x: 0, y: 0, width: wide, height: tall }))
      const { a, b, c, d, e, f } = home.multiply(text.getScreenCTM()).inverse()
      if (inside.length) notes.push({ id, drawnAs: text.drawnAs, back: [a, b, c, d, e, f], lines: inside })
    }
  } finally {
    root.remove()
  }
  // (the tree the words were measured in holds nothing of the page but them: what covers them, cuts them off or colors them is not in it)
  const byThemselves = (some) => {
    const these = new Set(some.map(({ drawnAs }) => drawnAs)), out = root.cloneNode(true), all = [...root.querySelectorAll('text')]
    out.removeAttribute('style')
    out.querySelectorAll('text').forEach((text, i) => { if (!these.has(all[i].drawnAs)) text.remove() })
    for (const style of drawing.querySelectorAll('style')) out.prepend(style.cloneNode(true))
    return out
  }
  const count = notes.reduce((sum, { lines }) => sum + lines.reduce((all, runs) => all + runs.length, 0), 0)
  if (count > most) throw new Error('More words than one page holds.')
  // (a bar stands where its text stood in the drawing, under the same turns, cuts and fades: only what lies over it can hide it)
  const barred = ({ drawnAs, back, lines }) => {
    const all = drawing.ownerDocument, out = all.createElementNS(SVG, 'g'), inner = all.createElementNS(SVG, 'g')
    for (const { name, value } of drawnAs.attributes) if (!PLACES.has(name) && !name.startsWith('xmlns')) out.setAttribute(name, value)
    inner.setAttribute('transform', `matrix(${back.join(' ')})`)
    for (const { angle, fill, d } of barsOf(lines.flat())) {
      const bar = all.createElementNS(SVG, 'path')
      bar.setAttribute('d', d); if (angle) bar.setAttribute('transform', `rotate(${angle})`)
      const color = plainColor(fill)
      if (color) { bar.setAttribute('fill', color); bar.style.setProperty('fill', color) }
      inner.appendChild(bar)
    }
    out.appendChild(inner)
    return out
  }
  const { notes: seen, over, left } = await seenWords(notes, { wide, tall, draw: async (some, view, how) => {
    await pause()
    if (how === 'alone') return dotsOf(byThemselves(some), view, '#ffffff')
    const these = new Set(some), out = how === 'bars' ? notes : some, places = out.map((note) => { const mark = how === 'bars' && these.has(note) ? barred(note) : drawing.ownerDocument.createComment(''); note.drawnAs.replaceWith(mark); return mark })
    try { return await dotsOf(drawing, view, background) } finally { places.forEach((mark, i) => mark.replaceWith(out[i].drawnAs)) }
  } })
  return { notes, seen, over, left, wide, tall }
}

/** Words put in order and in their places (wordSteps), a long list in many short steps. */
async function laid(notes, page, pause) {
  for (const work = wordSteps(notes, page); ;) { const { done, value } = work.next(); if (done) return value; await pause() }
}
const NOTHING = { words: [], links: [] }

/**
 * svg: the page's drawing; size: [width, height] the words are placed on, in points; linkOf(noteId): the address a note opens, or null; place: where the
 * picture lies on its page, all of it when left out; the rest: seenOn. → { words, links } for picturesToPdf, partly when some of its words may be seen and are not among them
 */
export async function pageWords(svg, size, { linkOf = () => null, pause = async () => false, place = { x: 0, y: 0, width: size[0], height: size[1] }, ...about } = {}) {
  const look = await seenOn(svg, { ...about, pause })
  if (!look) return NOTHING
  const { seen, over, left, wide, tall } = look
  return { ...await laid(seen, { wide, tall, place, linkOf }, pause), ...((over.length || left.length) && { partly: true }) }
}

/** The same of a slate cut into sheets, from the drawing of all of it: a letter a cut goes through stands once, on the sheet that holds more of it (cutToSheets). → for each page as pageWords has it, null for one with more words than `most` */
async function sheetWords(svg, pages, { linkOf = () => null, pause = async () => false, most = Infinity, ...about } = {}) {
  const look = await seenOn(svg, { ...about, pause })
  if (!look) return pages.map(() => NOTHING)
  const from = wholeOf(pages), sheets = pages.map(({ frame }) => ({ x: frame.x - from.x, y: frame.y - from.y, width: frame.width, height: frame.height })), out = []
  const named = new Set([...look.over.flatMap((run) => sheetsUnder(run, sheets)), ...look.left.map((run) => sheetOf(run, sheets))]), cut = cutToSheets(look.seen, sheets)
  for (const [i, sheet] of sheets.entries()) {
    await pause()
    const count = look.notes.reduce((sum, { lines }) => sum + lines.reduce((all, runs) => all + (across(around(runs), sheet) ? runs.length : 0), 0), 0)
    out.push(count > most ? null : { ...await laid(cut[i], { wide: sheet.width, tall: sheet.height, place: pages[i].place, linkOf }, pause), ...(named.has(i) && { partly: true }) })
  }
  return out
}

/**
 * The words of one PDF of this slate, page after page. on(svg, page): a page's words and links, {} for one whose words cannot be read
 * (or that has no drawing of its own, as a step in 3D): it is still a page, with its picture. page: { size }, and { frame, roll }
 * for a presentation's whose camera rolls. onSheets(svg, pages): the same for a slate cut into tiles, svg the drawing of all of it (wholeOf). own(says): one page of words alone. says(): the line about the pages without them, or without some of them, or ''.
 * fileOf(sheets, meta): the file's bytes; where the words cannot be written it has its pictures alone, and says() tells that.
 * tiles: how many pages a slate was cut into, 0 for a design's or a presentation's own. ms: how long the file may take for its words.
 */
export function fileWords(engine, { most = Infinity, tiles = 0, ms = Infinity } = {}) {
  const none = tiles > MOST_TILES_WITH_WORDS
  let without = [], partly = [], pages = 0, since = 0, until = 0, left = ms
  const pause = async () => {
    const now = performance.now()
    if (now > until) throw new Error('No time left for the words.')
    if (now - since < TURN_MS) return false
    await new Promise((go) => setTimeout(go))
    since = performance.now()
    return true
  }
  const about = { background: engine.options?.containerStyle?.backgroundColor || '#ffffff', linkOf: (id) => noteAddress(engine.nodes?.one?.(id)?.options), textOf: (id) => engine.nodes?.one?.(id)?.options?.text }
  // some: the pages it is about; read(how): their words, null for a page that has none
  const given = async (some, read) => {
    const started = since = performance.now(), first = pages + 1
    pages += some.length
    until = started + left
    let found = null
    try {
      if (!none) found = await read({ ...about, most, pause })
    } catch (error) {
      console.warn('The words of this page could not be laid into its PDF.', error)
    } finally {
      left -= performance.now() - started
    }
    return some.map((_, i) => {
      const words = found?.[i]
      if (!words) without.push(first + i); else if (words.partly) partly.push(first + i)
      return words ?? {}
    })
  }
  return {
    async on(svg, page) {
      return (await given([page], async (how) => [svg ? await pageWords(page.roll ? rolledDrawing(svg, page) : svg, page.size, { ...how, ...(page.place && { place: page.place }) }) : null]))[0]
    },
    onSheets: (svg, cut) => given(cut, async (how) => (svg ? await sheetWords(svg, cut, how) : null)),
    /** A page that is nothing but these words. */
    own(says) { pages += 1; return { words: says } },
    none,
    async fileOf(sheets, meta) {
      const { bytes, bare } = await pdfOfPages(sheets, meta)
      if (bare) { without = sheets.flatMap(({ words, partly: some }, i) => (words?.length || some || without.includes(i + 1) ? [i + 1] : [])); partly = [] }
      return bytes
    },
    says: () => pictureLine({ without, partly }, pages),
  }
}

/** The drawing of a level box as a camera that rolls shows it: the slate turned about the frame's middle, cut to the frame. */
function rolledDrawing(svg, { frame, roll }) {
  const from = svg.indexOf('<svg'), open = svg.indexOf('>', from), end = svg.lastIndexOf('</svg>')
  const root = svg.slice(from, open).replace(/\s(?:viewBox|width|height)=(?:"[^"]*"|'[^']*')/g, '')
  return `${root} viewBox="${frame.x} ${frame.y} ${frame.width} ${frame.height}" width="${frame.width}" height="${frame.height}"><g transform="rotate(${roll} ${frame.x + frame.width / 2} ${frame.y + frame.height / 2})">${svg.slice(open + 1, end)}</g></svg>`
}
