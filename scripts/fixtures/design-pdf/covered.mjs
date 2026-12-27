// Notes some of whose words lie under a card, as a teacher covers the answers: shown and hidden words side by side and in lines
// one above the other, for a file made by the server and by the page's own Download. Every shown word begins with Shown, every
// hidden one with Hidden.
import { pictureWords } from '../../../web/app/server/common/slate-words.mjs'
import { slatePicture } from '../../../web/app/server/common/slate-picture.mjs'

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
  const words = pictureWords(await slatePicture({ shareId: 'C', options: {}, nodes: structuredClone(nodes) }), { x: 0, y: 0, width: 99_999, height: 99_999 })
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
