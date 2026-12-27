// A game with a known answer: a word, things laid over it by chance, and for each of its letters whether the finished picture shows
// any of it (the picture is drawn with and without that letter, under the same things). A letter that is wholly hidden is never in
// the PDF's words, and one that is wholly seen is in them, or its page is named. The chance is the same in every run (SEED for
// another, SLATES for more of them).
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/words-by-ink.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { makeSlateFile } from '../web/app/server/actions/slate-export.mjs'
import { renderSvgToPng } from '../web/app/server/common/render-svg.mjs'
import { slateSvg } from '../web/app/server/common/slate-export-svg.mjs'
import { slatePicture } from '../web/app/server/common/slate-picture.mjs'
import { readPdf } from './pdf-words-read.mjs'

const SLATES = Number(process.env.SLATES || 20)
let seed = Number(process.env.SEED || 7)
const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647, between = (a, b) => a + chance() * (b - a), one = (list) => list[Math.floor(chance() * list.length)]

const LETTERS = { latin: 'abcdeghkmnopqrsuvwxyzBCDGHKLMNPRST2345678', narrow: 'iltjrJ1acesoT7', cyrillic: 'абвгдежзиклмнпрстуфхцчшщюя', greek: 'αβγδεζηθικλμνξπρστφχψω' }
const X = 100, Y = 60
const note = (id, text, xPos, yPos, width, height, more) => ({ options: { id, text, xPos, yPos, width, height, vectorPath: 'rectangle', borderWidth: 0, textXAlign: 'left', textAlign: 'left', fontFamily: 'Roboto', ...more }, relationships: { associations: [] } })

function slate() {
  const letters = [], alphabet = [...LETTERS[one(Object.keys(LETTERS))]]
  while (letters.length < 5) { const letter = one(alphabet); if (!letters.includes(letter)) letters.push(letter) }
  const fontSize = one([10, 14, 20, 33, 60]), letterSpacing = one([0, 0, 0.14, 0.3]), width = letters.length * fontSize * 1.5 + 40, height = fontSize * 2.4, backgroundColor = one(['#ffffff', '#fff3c4']), foregroundColor = one(['#000000', '#7a1f1f'])
  const long = letters.length * fontSize * (0.55 + letterSpacing), over = []
  for (let k = one([1, 1, 2]); k > 0; k--) {
    const wide = between(0.3, 2) * fontSize, tall = between(0.2, 2.5) * fontSize, x = X + 5 + between(0, long) - wide / 2, y = Y + height / 2 + one([0, between(-0.5, 0.5)]) * fontSize - tall / 2
    // (another note's large letter covers by its stem alone, and none of the words has one like it)
    const box = fontSize * 30
    over.push(chance() < 0.4 ? note(`over${k}`, 'I', x + wide / 2 - box / 2, Y + height / 2 - box / 2, box, box, { fontSize: fontSize * between(8, 22), fontFamily: 'Bebas Neue', textXAlign: 'middle', textAlign: 'center', backgroundColor: 'transparent', foregroundColor: '#1565c0' })
      : note(`over${k}`, '', x, y, wide, tall, { vectorPath: one(['rectangle', 'ellipse', 'roundedrectangle', 'triangle']), backgroundColor: one(['#ffd54f', backgroundColor, foregroundColor]) }))
  }
  const about = { fontSize, letterSpacing, backgroundColor, foregroundColor }
  return { letters, about, over, frame: { x: X - 4, y: Y - 4, width: Math.round(width + 8), height: Math.round(height + 8) }, nodes: (count, covers) => [note('word', letters.slice(0, count).join(''), X, Y, width, height, about), ...covers] }
}
async function dots(nodes, frame) {
  const scale = 4, width = frame.width * scale, height = frame.height * scale
  return (await renderSvgToPng(slateSvg(await slatePicture({ shareId: 'G', options: {}, nodes }), { frame, width, height }), { density: 72, raw: true, background: '#ffffff', timeoutMs: 20000, waitMs: 20000 })).png
}
/** How many dots differ, so that an eye could tell. */
const differ = (a, b) => { let count = 0; for (let i = 0; i < a.length; i += 3) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 12) count += 1; return count }

test(`${SLATES} slates with things laid over a word by chance: a hidden letter is never in the file, a seen one is, or its page is named`, async (t) => {
  const wrong = [], count = { letters: 0, hidden: 0, seen: 0 }
  for (let round = 0; round < SLATES; round++) {
    const { letters, about, over, frame, nodes } = slate()
    const file = await makeSlateFile({ shareId: 'G1', options: { name: 'Game' }, nodes: structuredClone(nodes(letters.length, over)) }, { format: 'pdf' })
    const words = (await readPdf(file.bytes))[0].runs.map(({ text }) => text).join(''), named = file.warnings.some((some) => /part of the picture/.test(some))
    let bare = await dots(nodes(0, []), frame), under = await dots(nodes(0, over), frame)
    for (const [i, letter] of letters.entries()) {
      const nextBare = await dots(nodes(i + 1, []), frame), nextUnder = await dots(nodes(i + 1, over), frame), all = differ(bare, nextBare), left = differ(under, nextUnder)
      bare = nextBare; under = nextUnder
      assert.ok(all > 0, `${letter} is drawn`)
      count.letters += 1
      if (!left) { count.hidden += 1; if (words.includes(letter)) wrong.push({ hidden: letter, words, letters: letters.join(''), about, over: over.map(({ options }) => options) }) }
      if (left === all) { count.seen += 1; if (!words.includes(letter) && !named) wrong.push({ lost: letter, words, letters: letters.join(''), about, over: over.map(({ options }) => options) }) }
    }
  }
  t.diagnostic(JSON.stringify(count))
  assert.deepEqual(wrong, [])
  assert.ok(count.hidden >= SLATES / 3 && count.seen >= SLATES, `the game asks something: ${JSON.stringify(count)}`)
})
