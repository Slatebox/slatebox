// Notes some of whose words lie under a card, as a teacher covers the answers: shown and hidden words side by side and in lines
// one above the other, for a file made by the server and by the page's own Download. Every shown word begins with Shown, every
// hidden one with Hidden.
import { renderSvgToPng } from '../../../web/app/server/common/render-svg.mjs'
import { pictureWords, wordsPlacedBy } from '../../../web/app/server/common/slate-words.mjs'
import { slatePicture } from '../../../web/app/server/common/slate-picture.mjs'

/** Every word of these notes where the server draws it, letters of its own fonts measured. */
export async function wordsOf(nodes) {
  const picture = await slatePicture({ shareId: 'C', options: {}, nodes: structuredClone(nodes) })
  const how = await wordsPlacedBy(picture, async (svg) => { const { png, width, height } = await renderSvgToPng(svg, { density: 72, raw: true }); return { data: png, width, height } })
  return pictureWords(picture, { x: 0, y: 0, width: 99_999, height: 99_999 }, how)
}

export const SAID = {
  'the last word': (i) => `Shown${i}a Shown${i}gypsy Hidden${i}`,
  'the second line': (i) => `Shown${i}a Shown${i}gypsy\nHidden${i} Hidden${i}b`,
  'the first line': (i) => `Hidden${i} Hidden${i}b\nShown${i}a Shown${i}ÅÉlf`,
}
export const COUNT = 12
const note = (id, text, x, y, more) => ({ options: { id, text, xPos: x, yPos: y, width: 330, height: 110, vectorPath: 'rectangle', fontFamily: 'Roboto', backgroundColor: '#ffffff', foregroundColor: '#000000', borderWidth: 0, ...more } })

/** COUNT notes and the cards over their hidden words, each card just as large as those words. name: what their ids begin with; more: options every note has. */
export async function covered(kind, { fontSize = 14, angle = 0, name = 'q', more = {}, x = 0, y = 0 } = {}) {
  const lean = angle ? { rotate: { rotationAngle: angle } } : {}
  const nodes = Array.from({ length: COUNT }, (_, i) => note(`${name}${i}`, SAID[kind](i), x + (i % 4) * 350 + i * 0.37, y + Math.floor(i / 4) * (angle ? 330 : 150) + i * 0.61, { fontSize, textAlign: 'left', textXAlign: 'left', ...lean, ...more }))
  const words = await wordsOf(nodes)
  const turn = (angle * Math.PI) / 180, cos = Math.cos(turn), sin = Math.sin(turn)
  return [...nodes, ...words.map(({ id, lines }) => {
    const hidden = lines.flat().filter(({ text }) => text.startsWith('Hidden')).map((run) => ({ u: run.x * cos + run.y * sin, v: run.y * cos - run.x * sin, ...run }))
    const left = Math.min(...hidden.map(({ u }) => u)) - 1, right = Math.max(...hidden.map(({ u, width }) => u + width)) + 1, top = Math.min(...hidden.map(({ v }) => v)), bottom = Math.max(...hidden.map(({ v, height }) => v + height))
    const u = (left + right) / 2, v = (top + bottom) / 2, width = right - left, height = bottom - top
    return note(`card-${id}`, '', u * cos - v * sin - width / 2, u * sin + v * cos - height / 2, { width, height, backgroundColor: '#ffd54f', ...lean, ...more })
  })]
}
/** How many of the words read back are shown ones, and which are hidden: [count, [word]]. */
export const told = (pages) => {
  const words = pages.flatMap(({ runs }) => runs.map(({ text }) => text)).filter((text) => text.trim())
  return [words.filter((text) => text.startsWith('Shown')).length, words.filter((text) => text.startsWith('Hidden'))]
}

// Lines written without spaces, and long words: a card over their first, middle or last third.
export const LINES = {
  Chinese: '春天花園計劃由我們全部同學完成', Japanese: '新しい庭のけいかくは来週はじまります', Thai: 'แผนงานสวนใหม่เริ่มสัปดาห์หน้า',
  'Japanese and Latin': '新機能Slatebox公開は来週', 'an address': 'plan.example.com/budget-2027/yours', 'a German word': 'Donaudampfschifffahrtsgesellschaft',
}
const lettersIn = (text) => Array.from(new Intl.Segmenter().segment(text), ({ segment }) => segment)
/**
 * Three notes of a line, a third of it under a card in each: { nodes, seen: [[piece]] (what is seen of each note), under: [text] }.
 * widths: how wide the line's first 1, 2, 3 … letters are at this size, where the page draws them by other fonts than the server.
 */
export async function coveredParts(text, { fontSize = 14, angle = 0, name = 'q', more = {}, x = 0, y = 0, widths = null } = {}) {
  const lean = angle ? { rotate: { rotationAngle: angle } } : {}, letters = lettersIn(text), k = Math.floor(letters.length / 3), all = letters.length
  const nodes = [0, 1, 2].map((i) => note(`${name}${i}`, text, x + i * 520 + i * 0.37, y + i * 0.61, { width: 500, fontSize, textAlign: 'left', textXAlign: 'left', ...lean, ...more }))
  const words = await wordsOf(nodes)
  const cuts = [[0, k], [k, 2 * k], [2 * k, all]], cos = Math.cos((angle * Math.PI) / 180), sin = Math.sin((angle * Math.PI) / 180)
  const cards = words.map(({ id, lines: [[run]] }, i) => {
    const at = (letter) => (widths ? (letter ? widths[letter - 1] : 0) : (letter < all ? run.letters()[letter].from : 1) * run.width)
    const [left, right] = cuts[i].map(at), u = (left + right) / 2, v = run.height / 2, width = right - left, height = run.height
    return note(`card-${id}`, '', run.x + u * cos - v * sin - width / 2, run.y + u * sin + v * cos - height / 2, { width, height, backgroundColor: '#ffd54f', ...lean, ...more })
  })
  return { nodes: [...nodes, ...cards], seen: cuts.map(([from, to]) => [letters.slice(0, from).join(''), letters.slice(to).join('')].filter(Boolean)), under: cuts.map(([from, to]) => letters.slice(from, to).join('')) }
}
