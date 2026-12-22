// A drawing's own animation (@keyframes, and the animation of its shapes), written again from its parts, as a font is
// (svg-sheet.mjs). The canvas puts a note's animation into the slate's drawing this way (slateboxjs core/Animations.ts),
// and a published deck plays it.
//
// Only what moves or colors a shape is written, and only as numbers and plain colors: no address, no variable, no word
// but those below. An animation's name is written with PREFIX, so a drawing never names one of the page it is put into.
// It stands in a rule for people who have not asked for less motion: for the others the drawing is still.
// Pure, runs without Meteor (scripts/svg-sheet.test.mjs).

import { plainColor } from './svg-values.mjs'

/** Animations in one drawing, steps in one (and lines in a step), and characters written for all of them. Ours have 16, 5 and about 3,500. */
export const MAX_MOVES = 60
export const MAX_STEPS = 60
export const MAX_MOVES_WRITTEN = 30_000
const MAX_VALUE = 300

const PREFIX = 'sbd-'
const N = '-?(?:\\d{1,6}(?:\\.\\d{0,6})?|\\.\\d{1,6})'
const NUMBER = new RegExp(`^${N}(?:px|%)?$`)
const UNIT = `${N}(?:px|%|deg|rad|turn)?`
const LIST = ` ?${UNIT}(?:(?: ?, ?| )${UNIT}){0,15} ?`
const TRANSFORM = new RegExp(`^(?:none|(?:(?:translate|scale|rotate|skew)(?:X|Y|Z|3d)?|matrix(?:3d)?)\\(${LIST}\\)(?: ?(?:(?:translate|scale|rotate|skew)(?:X|Y|Z|3d)?|matrix(?:3d)?)\\(${LIST}\\)){0,9})$`, 'i')
const BLUR = /^(?:none|blur\( ?(?:\d{1,2}(?:\.\d{1,4})?|\.\d{1,4})(?:px)? ?\))$/i
const CORNER = `${UNIT} ${UNIT}`
const POLYGON = new RegExp(`^(?:none|polygon\\( ?${CORNER}(?: ?, ?${CORNER}){2,30} ?\\))$`, 'i')
const DASHES = new RegExp(`^(?:none|${N}(?:px)?(?:(?: ?, ?| )${N}(?:px)?){0,9})$`)
const TIME = '(?:\\d{1,5}(?:\\.\\d{0,4})?|\\.\\d{1,4})m?s'
const PACE = new RegExp(`^(?:linear|ease|ease-in|ease-out|ease-in-out|step-start|step-end|cubic-bezier\\( ?${N}(?: ?, ?${N}){3} ?\\)|steps\\( ?\\d{1,3}(?: ?, ?(?:start|end|jump-(?:start|end|both|none)))? ?\\))$`, 'i')

const number = (value) => NUMBER.test(value)
const color = (value) => Boolean(plainColor(value))
const STEP = new Map([
  ...['opacity', 'fill-opacity', 'stroke-opacity', 'stop-opacity', 'stroke-width', 'stroke-dashoffset'].map((name) => [name, number]),
  ...['fill', 'stroke', 'color', 'stop-color'].map((name) => [name, color]),
  ['stroke-dasharray', (value) => DASHES.test(value)], ['transform', (value) => TRANSFORM.test(value)],
  ['filter', (value) => BLUR.test(value)], ['clip-path', (value) => POLYGON.test(value)], ['animation-timing-function', (value) => PACE.test(value)],
])
const AT = /^(?:from|to|\d{1,3}(?:\.\d{1,4})?%)$/i

const NAME = /^[A-Za-z_][\w-]{0,99}$/
const own = (name) => (name.startsWith(PREFIX) ? name : PREFIX + name)

const KEYFRAMES = /^[\s\u0001]*@(?:-webkit-)?keyframes[\s\u0001]+(?:"([^"]*)"|([\w-]+))[\s\u0001]*$/i
/** The name of the animation a rule's head opens, or null. */
export function movesNamed(head) {
  if (head.length > 200) return null
  const m = KEYFRAMES.exec(head)
  const name = m?.[1] ?? m?.[2]
  return name && NAME.test(name) ? name : null
}

/** One @keyframes written again, or null. steps: { head, lines: [[name, value, important]] }, comments as one space each. */
export function movesAgain(name, steps) {
  const kept = steps.map(({ head, lines }) => {
    const at = head.length <= MAX_VALUE ? head.split(',').map((one) => one.trim()) : []
    const css = lines.filter(([property, value, important]) => !important && value.length <= MAX_VALUE && STEP.get(property)?.(value))
    return at.length && at.every((one) => AT.test(one)) && css.length ? `${at.join(',')}{${css.map(([property, value]) => `${property}:${value}`).join(';')}}` : ''
  }).join('')
  return kept && `@keyframes ${own(name)}{${kept}}`
}

/** The rule all of a drawing's animations stand in. */
export const MOTION = '@media (prefers-reduced-motion:no-preference)'
export const isMotion = (head) => head.length < 200 && /^\s*@media\s*\(\s*prefers-reduced-motion\s*:\s*no-preference\s*\)\s*$/i.test(head)

// The words of an animation's value, a bracket's as one.
const WORDS = /[^\s,()]+(?:\([^()]*\))?|,/g
const WORD = new RegExp(`^(?:${TIME}|\\d{1,4}(?:\\.\\d{1,4})?|infinite|normal|reverse|alternate|alternate-reverse|none|forwards|backwards|both|running|paused)$`, 'i')
const PART = new RegExp(`^(?:-${TIME}|${TIME})$`, 'i')

/** The value of a shape's `animation` (or a part of it, animation-name …) with its names as movesAgain writes them; null for any other. */
export function animation(property, value) {
  if (!/^animation(?:-(?:name|duration|timing-function|delay|iteration-count|direction|fill-mode|play-state))?$/.test(property) || value.length > MAX_VALUE) return null
  const words = value.match(WORDS) ?? []
  if (words.join('').replace(/\s/g, '') !== value.replace(/\s/g, '')) return null // (a bracket left over)
  const written = []
  for (const word of words) {
    if (word === ',' || WORD.test(word) || PART.test(word) || PACE.test(word)) written.push(word)
    else if ((property === 'animation' || property === 'animation-name') && NAME.test(word)) written.push(own(word))
    else return null
  }
  return written.length ? written.join(' ').replace(/ ,/g, ',') : null
}

/** A shape's own style with the animations it names as movesAgain writes them. */
export const animationsNamed = (style) => (style.length > 4000 || !/animation/i.test(style) ? style
  : style.replace(/(^|;)(\s*)(animation(?:-name)?)(\s*:\s*)([^;"']+)/gi, (whole, before, space, property, colon, value) => {
    const again = animation(property.toLowerCase(), value.trim())
    return again ? `${before}${space}${property}${colon}${again}` : whole
  }))
