// The words of a page as its picture draws them, for its PDF (api/common/pdf-words.mjs): each run's letters and where they
// stand. Read from the very drawing the picture is made of, never from the slate: what a picture leaves out (a note a board
// hides, a suggestion that waits, the words of an empty place) is not in the file's words either. What is in the drawing and
// still cannot be seen (an answer under a card, words cut off by a frame, white on white) is not either: the page is drawn
// once more without its words, and a word that changes nothing where it stands is left out (seenWords).
import { inReadingOrder } from '../../../api/common/design/reading-order.mjs'

const SVG = 'http://www.w3.org/2000/svg'
const KEPT = new Set(['svg', 'g', 'a', 'text', 'tspan', 'textPath'])
const FACTS = ['viewBox', 'preserveAspectRatio', 'transform', 'x', 'y', 'dx', 'dy', 'rotate', 'width', 'height', 'font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch', 'letter-spacing', 'word-spacing', 'text-anchor',
  'dominant-baseline', 'alignment-baseline', 'baseline-shift', 'direction', 'unicode-bidi', 'writing-mode', 'textLength', 'lengthAdjust', 'startOffset', 'xml:space', 'data-node-id']
const LOOKS = ['font', 'font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch', 'font-variant', 'font-feature-settings', 'font-variant-numeric', 'letter-spacing', 'word-spacing', 'text-anchor', 'dominant-baseline',
  'direction', 'unicode-bidi', 'writing-mode', 'white-space', 'transform']
const RIGHT = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}]/u
const ADDRESS = /^(?:https?:\/\/|www\.)[^\s]+\.[^\s]+$/i
const MAIL = /^[^\s@<>()]+@[^\s@<>()]+\.[\p{L}]{2,}$/u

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
  if (from.localName === 'text' && to.wordsLine) { const both = doc.createElementNS(SVG, 'g'); both.append(to.wordsLine, to); return both }
  return to
}

const turned = (matrix, x, y) => ({ x: matrix.a * x + matrix.c * y + matrix.e, y: matrix.b * x + matrix.d * y + matrix.f })

/** The runs of one drawn text (a word, or the space after it), each at its own place: [{ text, x, y, width, height, angle }] in the page's own units. */
function runsOf(text, home) {
  const said = text.textContent, lines = []
  // (the lines of a note are its tspans; a text without any is one line)
  const parts = [...text.querySelectorAll('tspan')].filter((part) => !part.querySelector('tspan') && part.textContent)
  let from = 0
  for (const part of parts.length ? parts : [text]) {
    const words = part.textContent, start = parts.length ? said.indexOf(words, from) : 0
    from = start + words.length
    const runs = []
    for (const { 0: run, index } of words.matchAll(/\s+|\S+/gu)) {
      let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity, first = null, last = null
      for (let i = 0; i < run.length; i += 1) {
        const at = start + index + i
        if (at >= text.getNumberOfChars()) break
        const box = text.getExtentOfChar(at)
        if (!(box.height > 0)) continue
        first ??= at; last = at
        left = Math.min(left, box.x); top = Math.min(top, box.y); right = Math.max(right, box.x + box.width); bottom = Math.max(bottom, box.y + box.height)
      }
      if (first === null || !(right > left)) continue
      const matrix = home.multiply(text.getScreenCTM()), lean = text.getRotationOfChar(first)
      let size = bottom - top, corner = { x: left, y: top }, far = { x: right, y: top }
      if (lean) {
        const a = text.getStartPositionOfChar(first), b = text.getEndPositionOfChar(last), up = { x: Math.sin((lean * Math.PI) / 180), y: -Math.cos((lean * Math.PI) / 180) }
        size = Number.parseFloat(getComputedStyle(text).fontSize) || size
        corner = { x: a.x + up.x * size * 0.8, y: a.y + up.y * size * 0.8 }; far = { x: corner.x + b.x - a.x, y: corner.y + b.y - a.y }
      }
      const one = turned(matrix, corner.x, corner.y), other = turned(matrix, far.x, far.y), width = Math.hypot(other.x - one.x, other.y - one.y)
      if (!(width > 0)) continue
      const k = Math.hypot(matrix.c, matrix.d), set = Number.parseFloat(getComputedStyle(part).fontSize) || size / 1.25
      runs.push({ text: /^\s+$/u.test(run) ? ' ' : run, x: one.x, y: one.y, width, height: size * k, size: set * k, angle: (Math.atan2(other.y - one.y, other.x - one.x) * 180) / Math.PI })
    }
    if (!runs.some((run) => run.text !== ' ')) continue
    // a line with words read from the right lies in the file as it lies on the page, and its reader turns it round
    if (RIGHT.test(words)) { const turn = ((runs[0].angle || 0) * Math.PI) / 180, along = (run) => run.x * Math.cos(turn) + run.y * Math.sin(turn); runs.sort((a, b) => along(a) - along(b)) }
    lines.push(runs)
  }
  return lines
}

const around = (runs) => {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity
  for (const { x, y, width, height, angle } of runs) {
    const turn = (angle * Math.PI) / 180, cos = Math.cos(turn), sin = Math.sin(turn)
    for (const [w, h] of [[0, 0], [width, 0], [0, height], [width, height]]) {
      const px = x + w * cos - h * sin, py = y + w * sin + h * cos
      left = Math.min(left, px); right = Math.max(right, px); top = Math.min(top, py); bottom = Math.max(bottom, py)
    }
  }
  return { x: left, y: top, width: right - left, height: bottom - top }
}

const DRAWS = 6 // at most this many pictures without some of the words
const across = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/** The drawing's dots, small: enough to see whether a word is there. */
async function dotsOf(drawing, wide, tall, scale, background) {
  const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(drawing)], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const image = new Image()
    await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error('The page could not be drawn again.')); image.src = url })
    await image.decode?.().catch(() => {})
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.ceil(wide * scale), height: Math.ceil(tall * scale) })
    const ink = canvas.getContext('2d', { willReadFrequently: true })
    ink.fillStyle = background
    ink.fillRect(0, 0, canvas.width, canvas.height)
    ink.drawImage(image, 0, 0, wide * scale, tall * scale)
    return ink.getImageData(0, 0, canvas.width, canvas.height)
  } finally { URL.revokeObjectURL(url) }
}

/** Whether the picture is another one inside this box without the word: at least 1 dot in 60 of it, and two. */
function differs(a, b, box, scale) {
  const left = Math.max(0, Math.floor(box.x * scale)), top = Math.max(0, Math.floor(box.y * scale))
  const right = Math.min(a.width, Math.ceil((box.x + box.width) * scale)), bottom = Math.min(a.height, Math.ceil((box.y + box.height) * scale))
  const enough = Math.max(2, ((right - left) * (bottom - top)) / 60)
  let other = 0
  for (let y = top; y < bottom; y += 1) for (let x = left; x < right; x += 1) {
    const i = (y * a.width + x) * 4
    if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 18 && (other += 1) >= enough) return true
  }
  return false
}

/**
 * notes: [{ drawnAs, lines }] → the same with only the words that are seen. Texts that lie over one another are left out in
 * turns, so the words of a card never speak for what is under it; past DRAWS turns a text counts as not seen.
 */
async function seenWords(drawing, notes, { wide, tall, background }) {
  if (!notes.length) return notes
  const scale = Math.min(2, 2600 / Math.max(wide, tall)), turns = []
  for (const note of notes) {
    const box = around(note.lines.flat()), turn = turns.find((one) => !one.some((other) => across(other.box, box)))
    if (turn) turn.push({ note, box }); else turns.push([{ note, box }])
  }
  const whole = await dotsOf(drawing, wide, tall, scale, background), seen = new Map()
  for (const turn of turns.slice(0, DRAWS)) {
    const places = turn.map(({ note }) => { const mark = drawing.ownerDocument.createComment(''); note.drawnAs.replaceWith(mark); return mark })
    let without
    try { without = await dotsOf(drawing, wide, tall, scale, background) } finally { places.forEach((mark, i) => mark.replaceWith(turn[i].note.drawnAs)) }
    for (const { note } of turn) {
      const lines = note.lines.map((runs) => {
        // (a word the page's edge cuts through its middle is not one anybody reads)
        const there = runs.map((run) => {
          const box = around([run]), x = box.x + box.width / 2, y = box.y + box.height / 2
          return run.text !== ' ' && x > 0 && y > 0 && x < wide && y < tall && differs(whole, without, box, scale)
        })
        // (a space goes with the words on both its sides)
        return runs.filter((run, i) => (run.text === ' ' ? there[i - 1] && there[i + 1] : there[i]))
      }).filter((runs) => runs.length)
      if (lines.length) seen.set(note, { ...note, lines })
    }
  }
  return notes.filter((note) => seen.has(note)).map((note) => seen.get(note))
}

/** What a run of words opens when it is an address itself, or null. */
export function addressIn(run) {
  const said = run.replace(/^[(<"'“‘]+|[)>"'”’.,;:!?]+$/gu, '')
  return MAIL.test(said) ? `mailto:${said}` : ADDRESS.test(said) ? (/^https?:/i.test(said) ? said : `https://${said}`) : null
}

/**
 * svg: the page's drawing (engine.svg with its frame); size: [width, height] the words are placed on, in points;
 * linkOf(noteId): the address a note opens, or null; background: what the picture is drawn on. → { words, links } for picturesToPdf
 */
export async function pageWords(svg, size, { linkOf = () => null, background = '#ffffff', doc = document } = {}) {
  const drawing = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement
  const [, , wide, tall] = (drawing.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number)
  const root = wide > 0 && tall > 0 ? wordsAlone(drawing, doc, drawing) : null
  if (!root) return { words: [], links: [] }
  root.setAttribute('width', wide); root.setAttribute('height', tall); root.setAttribute('aria-hidden', 'true')
  for (const [name, value] of Object.entries({ position: 'fixed', left: '0px', top: '0px', visibility: 'hidden', 'pointer-events': 'none', overflow: 'hidden' })) root.style.setProperty(name, value)
  let notes = []
  doc.body.appendChild(root)
  try {
    const at = root.getBoundingClientRect(), k = at.width / wide || 1
    const home = root.createSVGMatrix(); home.a = home.d = 1 / k; home.e = -at.left / k; home.f = -at.top / k
    // (measured in one go: nothing of it is on the page when the browser next draws)
    for (const text of root.querySelectorAll('text')) {
      const id = text.closest('[data-node-id]')?.getAttribute('data-node-id') ?? null
      const inside = runsOf(text, home).filter((runs) => across(around(runs), { x: 0, y: 0, width: wide, height: tall }))
      if (inside.length) notes.push({ id, drawnAs: text.drawnAs, lines: inside })
    }
  } finally {
    root.remove()
  }
  notes = await seenWords(drawing, notes, { wide, tall, background })
  const blocks = notes.map((note) => ({ ...around(note.lines.flat()), note, line: Math.min(...note.lines.map((runs) => around(runs).height)), right: RIGHT.test(note.lines.flat().map((run) => run.text).join('')) }))
  const share = [size[0] / wide, size[1] / tall]
  const words = [], links = [], area = ({ x, y, width, height }) => ({ x: x * share[0], y: y * share[1], width: width * share[0], height: height * share[1] })
  for (const { note } of inReadingOrder(blocks, { room: wide / 100 })) {
    const own = note.id === null ? null : linkOf(note.id)
    if (own) links.push({ url: own, ...area(around(note.lines.flat())) })
    for (const runs of note.lines) for (const run of runs) {
      const there = !own && addressIn(run.text)
      if (there) links.push({ url: there, ...area(around([run])) })
      words.push({ text: run.text, angle: run.angle, size: run.size * share[1], ...area(run) })
    }
  }
  return { words, links }
}
