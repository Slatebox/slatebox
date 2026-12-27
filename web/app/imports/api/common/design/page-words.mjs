// The words of a page's picture for its PDF (api/common/pdf-words.mjs), the same for a PDF made in the browser
// (ui/components/design/pageWords.mjs) and one made on the server (server/common/slate-words.mjs): which of them somebody can
// see, the order they are read in, and what they open. Each brings notes: [{ id, lines: [[run]] }], a run being a word or the
// space after it: { text, x, y, width, height, size, angle }, on a page `wide` by `tall`, and says how the page is drawn.
import { finish } from '../steps.mjs'
import { readingSteps } from './reading-order.mjs'

const RIGHT = /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}]/u
const ADDRESS = /^(?:https?:\/\/|www\.)[^\s]+\.[^\s]+$/i
const MAIL = /^[^\s@<>()]+@[^\s@<>()]+\.[\p{L}]{2,}$/u
export const readsFromRight = (text) => RIGHT.test(text)

/** The box around these runs, each turned about its own corner. */
export const around = (runs) => {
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
export const across = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

const TURNS = 6 // at most this many pictures without some of the words

/** Whether the picture is another one inside this box without the word: at least 1 dot in 60 of it, and two. */
function differs(a, b, box, scale) {
  const left = Math.max(0, Math.floor(box.x * scale)), top = Math.max(0, Math.floor(box.y * scale))
  const right = Math.min(a.width, Math.ceil((box.x + box.width) * scale)), bottom = Math.min(a.height, Math.ceil((box.y + box.height) * scale))
  const enough = Math.max(2, ((right - left) * (bottom - top)) / 60), step = a.data.length / (a.width * a.height)
  let other = 0
  for (let y = top; y < bottom; y += 1) for (let x = left; x < right; x += 1) {
    const i = (y * a.width + x) * step
    if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) > 18 && (other += 1) >= enough) return true
  }
  return false
}

/** The notes by the picture that goes without their words: [[{ note, box }]]. Texts that lie over one another are left out in turns, so the words of a card never speak for what is under it; past TURNS a text counts as not seen. */
export function wordTurns(notes) {
  const turns = []
  for (const note of notes) {
    const box = around(note.lines.flat()), turn = turns.find((one) => !one.some((other) => across(other.box, box)))
    if (turn) turn.push({ note, box }); else turns.push([{ note, box }])
  }
  return turns.slice(0, TURNS)
}
/**
 * The notes of one turn with only the words that are seen, as [note, the same with fewer words]. What hides a word does not
 * matter (an answer under a card, an edge that cuts it off, white on white): the page is drawn once more without its words, and
 * a word that changes nothing where it stands is not in the file. whole, without: the page's dots, `scale` to a unit, with
 * and without the words of this turn: { data, width, height }, 3 or 4 numbers a dot.
 */
export function seenIn(turn, whole, without, { wide, tall, scale }) {
  return turn.map(({ note }) => {
    const lines = note.lines.map((runs) => {
      // (a word the page's edge cuts through its middle is not one anybody reads)
      const there = runs.map((run) => {
        const box = around([run]), x = box.x + box.width / 2, y = box.y + box.height / 2
        return run.text !== ' ' && x > 0 && y > 0 && x < wide && y < tall && differs(whole, without, box, scale)
      })
      // (a space goes with the words on both its sides)
      return runs.filter((run, i) => (run.text === ' ' ? there[i - 1] && there[i + 1] : there[i]))
    }).filter((runs) => runs.length)
    return [note, { ...note, lines }]
  }).filter(([, { lines }]) => lines.length)
}
/** The notes with only the words that are seen, in their order. draw(without): the page's dots without the words of these notes. */
export async function seenWords(notes, { draw, ...page }) {
  if (!notes.length) return notes
  const whole = await draw([]), seen = new Map()
  for (const turn of wordTurns(notes)) for (const [note, left] of seenIn(turn, whole, await draw(turn.map(({ note: one }) => one)), page)) seen.set(note, left)
  return notes.filter((note) => seen.has(note)).map((note) => seen.get(note))
}
/** How large the page is drawn to look for its words: 2 to a unit, or as many as keep its longer side under `most`. */
export const seenScale = (wide, tall, most = 2600) => Math.min(2, most / Math.max(wide, tall))

/** What a run of words opens when it is an address itself, or null. */
export function addressIn(run) {
  const said = run.replace(/^[(<"'“‘]+|[)>"'”’.,;:!?]+$/gu, '')
  return MAIL.test(said) ? `mailto:${said}` : ADDRESS.test(said) ? (/^https?:/i.test(said) ? said : `https://${said}`) : null
}
/** The address a note opens, by its options, or null. */
export const noteAddress = ({ link } = {}) => (link?.show && link.type === 'url' && typeof link.data === 'string' ? link.data.trim() : null)

/** The notes' words and links for picturesToPdf, in the order they are read, as steps (steps.mjs). place: where the picture lies on the sheet, in points. */
export function* wordSteps(notes, { wide, tall, place, linkOf = () => null }) {
  const blocks = notes.map((note) => ({ ...around(note.lines.flat()), note, line: Math.min(...note.lines.map((runs) => around(runs).height)), right: readsFromRight(note.lines.flat().map((run) => run.text).join('')) }))
  const share = [place.width / wide, place.height / tall]
  const words = [], links = [], area = ({ x, y, width, height }) => ({ x: place.x + x * share[0], y: place.y + y * share[1], width: width * share[0], height: height * share[1] })
  for (const { note } of yield* readingSteps(blocks, { room: wide / 100 })) {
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
export const laidWords = (notes, page) => finish(wordSteps(notes, page))
