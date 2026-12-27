// What a drawing's <style> sheets say, written onto its shapes. No sheet is kept: a sheet is for the whole page a drawing
// is put into, and the browser matches its rules again and again. Two things are written into one again, from their
// parts: a font held in the file, and the drawing's own animations (svg-moves.mjs).
//
// One small rule, the same as the canvas has for a shape's own sheet (slateboxjs legacySvg.ts):
//   - a selector is a tag, .class, #id or several of those together, in at most MAX_STEPS_DOWN steps down (g .a rect.b).
//     Anything else (a state, an attribute, > + ~, a bracket) is left out, and so is every @ rule but those two;
//   - it is matched here, with an index of the shapes, up to MAX_MATCHING; what it writes is counted before it is written,
//     up to MAX_WRITTEN. Past either, none of the sheets' rules are used, never half of them;
//   - only drawing properties are written, each value on its own, and the caller checks the text it ends up with.
// The largest real drawing we have asks for 94 and 757 of them, so both are far past any drawing's sheet.
// Pure, runs without Meteor (scripts/svg-sheet.test.mjs).

import { animation, animationsNamed, isMotion, MAX_MOVES, MAX_MOVES_WRITTEN, MAX_STEPS, MOTION, movesAgain, movesNamed } from './svg-moves.mjs'
import { loadsNothing } from './svg-values.mjs'

const MAX_STEPS_DOWN = 4
/** Shapes looked at, steps up and names looked up, for one drawing. */
export const MAX_MATCHING = 3e5
/** Characters written onto a drawing's shapes: three times its own length (and 10,000), and this at most. */
export const MAX_WRITTEN = 2e6
const MAX_VALUE = 2000
const MAX_FACES = 200
const MAX_HEAD = 1e5
const MAX_RULES = 1e5

export const sheetLimits = () => ({ matching: MAX_MATCHING, written: MAX_WRITTEN })

/** A property that says how a shape is drawn, and nothing about where the page puts it. The canvas has the same list. */
const DRAWS = /^(?:fill|stroke|stop|flood|lighting|color|font|text|letter|word|white|writing|direction|unicode|dominant|alignment|baseline|paint|opacity|display|visibility|marker|clip|mask|filter|transform|vector|shape|image|mix|isolation)(?:-[a-z-]+)?$/

// Reading. A comment becomes one mark no drawing can hold (XML does not allow it), and one space in a value.
const COMMENT = '\u0001'
const PIECE = /"[^"\n\r\f]*"|'[^'\n\r\f]*'|\/\*|[^"'/(){}[\];]+|[^]/g

/**
 * A sheet's blocks, { head, lines }: lines are its declarations as written. What is inside a block's own block is left out,
 * but an animation's steps, { head, lines } too, and what stands in the rule our own animations are written in.
 */
function* blocksOf(sheet) {
  const blocks = []
  let block = null
  let inner = 0 // open blocks inside this one
  let around = 0 // open rules around it (isMotion)
  let text = ''
  let begins = '' // the first of text that is no blank, and whether a comment stands in it: text itself is not read again for each mark
  let noted = false
  const put = (piece) => {
    text += piece
    if (piece === COMMENT) noted = true
    else begins ||= /[^\s\u0001]/.exec(piece)?.[0] ?? ''
  }
  const empty = () => {
    text = begins = ''
    noted = false
  }
  let left = 0
  const marks = [] // the brackets open now, by what closes them
  const line = () => {
    const to = inner ? inner === 1 && block.steps?.[block.steps.length - 1] : block
    if (to && text.trim()) to.lines.push(text)
    empty()
  }
  let at = 0
  for (let k = 1; ; k += 1) {
    if (k % 5000 === 0) yield // (another sheet may be read meanwhile: at is this one's place)
    PIECE.lastIndex = at
    const piece = PIECE.exec(sheet)?.[0]
    if (piece === undefined) break
    at = PIECE.lastIndex
    if (piece === '/*') {
      const end = sheet.indexOf('*/', at)
      put(COMMENT)
      if (end === -1) break
      at = end + 2
    } else if (piece === '(' || piece === '[') {
      marks.push(piece === '(' ? ')' : ']')
      put(piece)
    } else if (marks.length) {
      if (piece === marks[marks.length - 1]) marks.pop()
      put(piece)
    } else if (piece === '{') {
      if (block) {
        inner += 1
        if (inner === 1 && block.steps) block.steps.push({ head: text.length > MAX_VALUE ? '' : text.replace(/[\s\u0001]+/g, ' '), lines: [] })
        else left += 1
      } else if (isMotion(text)) around += 1
      else {
        const moves = movesNamed(text)
        block = { head: text, lines: [], ...(moves && { moves, steps: [] }) }
      }
      empty()
    } else if (piece === '}' && block) {
      line()
      if (inner) inner -= 1
      else {
        blocks.push(block)
        block = null
      }
    } else if (piece === '}' && around && !begins && !noted) around -= 1
    else if (piece === ';' && block) line()
    else if (piece === ';' && begins === '@') { // @import and the like
      left += 1
      empty()
    } else put(piece)
  }
  if (block) {
    line()
    blocks.push(block)
  } else if (text.replace(/[\s\u0001]+/g, '')) left += 1
  return { blocks, left }
}

/** A declaration as [name, value, '!important' or ''], its comments as one space each; null when it is not one. */
function declaration(text) {
  if (text.length > MAX_VALUE * 2 && !/^[\s\u0001]*src[\s\u0001]*:/i.test(text)) return null
  const plain = text.replace(/[\s\u0001]+/g, ' ')
  const colon = plain.indexOf(':')
  if (colon === -1) return null
  const value = plain.slice(colon + 1).trim()
  const important = value.endsWith('!important') || value.endsWith('! important')
  return [plain.slice(0, colon).trim().toLowerCase(), important ? value.slice(0, value.lastIndexOf('!')).trim() : value, important ? '!important' : '']
}

/** Whether a value ends where it says it does, and loads nothing: no mark of the sheet, every string and bracket closed. */
function plainValue(value) {
  if (!value || value.length > MAX_VALUE || /[\\{};<>@!]|\/\//.test(value) || !loadsNothing(value)) return false
  const words = value.replace(/"[^"]*"|'[^']*'/g, '')
  if (/["'[\]:]/.test(words)) return false
  let open = 0
  for (const char of words) {
    if (char === '(') open += 1
    else if (char === ')' && --open < 0) return false
  }
  return open === 0
}

const NAME = '-?[A-Za-z_\\u0080-\\uffff][\\w\\u0080-\\uffff-]*'
const STEP = new RegExp(`^(?:${NAME})?(?:[.#]${NAME})*$`)

/** A selector as its steps, each a list of 'tag', '.class' and '#id'; null for any other kind. */
export function selectorSteps(written) {
  if (written.length > 1000) return null
  // (a comment ends a name, and is no space)
  const steps = written.replace(/\u0001+(?=[.#\s]|$)|(^|\s)\u0001+/g, '$1').trim().split(/\s+/)
  if (steps.length > MAX_STEPS_DOWN || !steps.every((step) => step && STEP.test(step))) return null
  return steps.map((step) => step.match(/[.#]?[^.#]+/g))
}

// A comma inside a bracket is not one between selectors: a list with a bracket in it is left out.
// So is one far longer than any drawing's.
const selectorsOf = (head) => (head.length > MAX_HEAD || /[([\\"'@]/.test(head) ? [null] : head.split(',').map(selectorSteps))

const strength = (steps) => steps.flat().reduce((sum, part) => sum + (part[0] === '#' ? 1e8 : part[0] === '.' ? 1e4 : 1), 0)

// ─── Fonts written into the file ───────────────────────────────────────────────────────────────────────────────────

const FONT_DATA = /^url\( ?(["']?)(data:(?:font\/(?:woff2?|ttf|otf|sfnt|collection)|application\/(?:font-woff2?|x-font-(?:woff2?|ttf|otf|truetype|opentype)|font-sfnt|vnd\.ms-fontobject));base64,[A-Za-z0-9+/]+={0,2})\1 ?\)(?: format\( ?(["']?)(woff2?|truetype|opentype|collection|embedded-opentype)(?:-variations)?\3 ?\))?$/i
const FIELDS = {
  'font-weight': /^(?:normal|bold|\d{1,4}(?: \d{1,4})?)$/i,
  'font-style': /^(?:normal|italic|oblique(?: -?\d{1,3}deg){0,2})$/i,
  'unicode-range': /^U\+[0-9A-F?]{1,6}(?:-[0-9A-F]{1,6})?(?: ?, ?U\+[0-9A-F?]{1,6}(?:-[0-9A-F]{1,6})?)*$/i,
}

/** One @font-face written again from its parts, or null: its name, its look, and font data written into the file. */
function fontFace(lines) {
  let family = null
  let source = null
  const more = new Map()
  for (const line of lines) {
    const [name, value] = declaration(line) ?? []
    if (name === 'font-family') {
      family = /^(?:"([^"]*)"|'([^']*)'|([^"']*))$/.exec(value)?.slice(1).find((one) => one !== undefined)?.trim()
      if (!family || family.length > 100 || /[^\p{L}\p{M}\p{N} _.+&-]/u.test(family)) return null
    } else if (name === 'src') {
      // (font data holds no comma but the one after "base64")
      const sources = value.split(/(?<!;base64),/i).map((one) => FONT_DATA.exec(one.trim()))
      if (sources.length > 4 || !sources.every(Boolean)) return null
      source = sources.map(([, , data, , format]) => `url("${data}")${format ? ` format("${format.toLowerCase()}")` : ''}`).join(',')
    } else if (Object.hasOwn(FIELDS, name ?? '') && value.length <= 8000 && FIELDS[name].test(value)) more.set(name, value)
  }
  return family && source ? `@font-face{font-family:"${family}";src:${source}${[...more].map(([name, value]) => `;${name}:${value}`).join('')}}` : null
}

// ─── Onto the shapes ───────────────────────────────────────────────────────────────────────────────────────────────

/**
 * In steps (steps.mjs). sheets: each <style>'s text, decoded. shapes: every element in the order it is drawn, { tag, id, classes, parent }.
 * length: the drawing's. limits: sheetLimits(), the drawing's own. → { styles, fonts, moves, left, over }: styles a
 * Map of a shape to the declarations written before its own ("fill:red;"), fonts and moves the sheet that is kept ('' for
 * none), left how many rules, declarations and faces were left out, over whether a limit was passed. A shape's `own` style names its animations as moves does.
 */
export function* sheetsOntoShapes(sheets, shapes, { length, limits = sheetLimits() }) {
  const rules = []
  const faces = new Set()
  const played = new Map()
  let left = 0
  let animated = false
  for (const [j, sheet] of sheets.entries()) {
    if (j % 200 === 199) yield
    animated ||= /@(?:-webkit-)?keyframes/i.test(sheet)
  }
  for (const [j, sheet] of sheets.entries()) {
    if (j % 200 === 199) yield
    const read = yield* blocksOf(sheet)
    left += read.left
    let k = 0
    for (const { head, lines, moves, steps } of read.blocks) {
      if ((k += 1) % 200 === 0) yield
      if (/^[\s\u0001]*@font-face[\s\u0001]*$/i.test(head)) {
        const face = faces.size < MAX_FACES ? fontFace(lines) : null
        if (face) faces.add(face)
        else left += 1
        continue
      }
      if (moves) {
        const few = steps.length <= MAX_STEPS && steps.every((step) => step.lines.length <= MAX_STEPS)
        const again = few && (played.size < MAX_MOVES || played.has(moves)) ? movesAgain(moves, steps.map((step) => ({ head: step.head, lines: step.lines.map((one) => declaration(one) ?? ['', '', '']) }))) : null
        if (again) played.set(moves, again)
        else left += 1
        continue
      }
      const selectors = selectorsOf(head)
      left += selectors.filter((steps) => !steps).length
      const kept = new Set()
      for (const [at, line] of lines.entries()) {
        if (at % 1000 === 999) yield
        const [name, value, important] = declaration(line) ?? []
        const again = name && animated ? animation(name, value) : null
        const text = again || (name && DRAWS.test(name) && plainValue(value)) ? `${name}:${again ?? value}${important};` : null
        if (!text) left += 1
        else {
          kept.delete(text)
          kept.add(text)
        }
      }
      const css = [...kept].join('')
      if (css) for (const steps of selectors) if (steps) rules.push({ steps, css, strength: strength(steps) })
    }
  }
  const fonts = [...faces].join('')
  let moves = [...played.values()].join('')
  if (moves.length > MAX_MOVES_WRITTEN || moves.length > limits.written) moves = ''
  const none = { styles: new Map(), fonts, moves: '', left: left + rules.length + played.size, over: true }
  if (moves) {
    limits.written -= moves.length
    moves = `${MOTION}{${moves}}`
    for (const [k, shape] of shapes.entries()) {
      if (k % 5000 === 4999) yield
      if (shape.own) shape.own = animationsNamed(shape.own)
    }
  }
  if (!rules.length) return { ...none, moves, left, over: false }
  if (rules.length > MAX_RULES) return none

  // Which shapes have a tag, a class or an id (a Map: a class may be called __proto__).
  const index = new Map()
  const add = (key, shape) => {
    const those = index.get(key)
    if (those) those.add(shape)
    else index.set(key, new Set([shape]))
  }
  // (other requests get their turn by how much was matched)
  let turn = limits.matching
  const due = () => turn - limits.matching > 5e4 && ((turn = limits.matching), true)
  for (const shape of shapes) {
    if (due()) yield
    limits.matching -= 1 + (shape.classes?.length ?? 0) / 8
    if (limits.matching <= 0) return none
    add(shape.tag, shape)
    if (shape.id) add(`#${shape.id}`, shape)
    if (shape.classes) for (const name of new Set(shape.classes.split(/[ \t\n\r\f]+/))) add(`.${name}`, shape)
  }
  const is = (shape, step) => step.every((part) => {
    limits.matching -= 1
    return index.get(part)?.has(shape)
  })
  // The nearest shape above that fits a step is as good as any above it, so one walk up is enough.
  const fits = (shape, steps) => {
    let next = steps.length - 1
    if (!is(shape, steps[next])) return false
    for (let at = shape.parent; next && at && limits.matching > 0; at = at.parent) if (is(at, steps[next - 1])) next -= 1
    return !next
  }
  const matched = new Map()
  let written = Math.min(limits.written, length * 3 + 10000)
  const allowed = written
  yield
  rules.sort((a, b) => a.strength - b.strength)
  for (const [k, { steps, css }] of rules.entries()) {
    if (k % 1000 === 999) yield
    for (const shape of index.get(steps[steps.length - 1][0]) ?? []) {
      if (fits(shape, steps)) {
        written -= css.length
        const those = matched.get(shape)
        if (those) those.push(css)
        else matched.set(shape, [css])
      }
      if (written < 0 || limits.matching <= 0) return none
      if (due()) yield
    }
  }
  limits.written -= allowed - written
  return { styles: new Map([...matched].map(([shape, those]) => [shape, those.join('')])), fonts, moves, left }
}
