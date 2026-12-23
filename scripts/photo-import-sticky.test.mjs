// A whiteboard photo's notes are always sticky notes (owner, 2026-12-02: "on the snap a photo of a whiteboard -
// let's ensure that sticky note styles are used always"). Every way a picture comes in (Ask Slatebox, the + menu's
// import, /new, the phone, the MCP tool, exec, the API) is slates.importDiagram, which draws what the agent read
// through diagram-import/vision.mjs modelOf, and so through diagram-import/sticky.mjs:
//   - the agent says what each thing is (role: sticky, frame, label, shape) and each sticky's color by name; arrows
//     are lines; the layout code applies the look, so a look never depends on the agent getting it right
//   - a sticky is the + menu's Sticky Note (its own definition, noteStyle.mjs stickyNoteLook: its corner curling up, no border, the
//     post-it shadow, dark Manrope words) in a vivid sticky color (yellow when none is named), one size for the
//     picture (as big as the photo drew them, or their columns have room for), words centered
//   - frames stay frames with their heading at the top, labels are words on the canvas (the title larger than the
//     headings, both sized from the stickies), lines stay lines with their labels, around the notes in their way
// The end-to-end cases use a photo fixture and the agent's answer for it (scripts/fixtures/photo-import).
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import {
  DEFAULT_STICKY_COLOR, LABEL_STYLE, MENU_STICKY, PICTURE_SOURCES, SHAPE_ROLES, STICKY_COLORS, STICKY_COLOR_NAMES, STICKY_SHAPE, STICKY_SIZE,
  headingSize, labelBox, lookOf, stickyColorOf, stickyColorOfHex, stickyFits, stickyFontFor, stickyNoteStyle, stickySide, stickySideFor, titleSize,
} from '../web/app/server/diagram-import/sticky.mjs'
import { DRAW_TOOL, draftOf, modelOf, planOf, readAnswer, readRequest, sourceOf } from '../web/app/server/diagram-import/vision.mjs'
import { importPlans } from '../web/app/server/diagram-import/index.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import { DARK_TEXT, NOTE_FONT } from '../web/app/imports/api/common/note-look.mjs'
import { DEFAULT_SWATCHES } from '../web/app/imports/api/common/note-style.mjs'
import { FRAME_STYLE } from '../web/app/imports/api/common/mermaid/plan.mjs'
import { STICKY_EFFECT, STICKY_NOTE, stickyNoteLook } from '../web/app/imports/ui/common/noteStyle.mjs'
import { capsPlaceholders } from '../web/app/server/ai-control/lint.mjs'
import { promptText } from '../web/app/server/ai-control/prompts/index.mjs'

const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')
import { stickyApply } from '../web/app/imports/api/common/sticky-plan.mjs'
const fixture = (name) => readFileSync(new URL(`./fixtures/photo-import/${name}`, import.meta.url))
const answerOf = (name) => JSON.parse(fixture(`${name}.answer.json`)).response
const PHOTO = fixture('whiteboard-retro.jpg')
const RETRO = answerOf('whiteboard-retro')
const UNLABELLED = answerOf('whiteboard-unlabelled')

/** The plans drawn on an empty slate (or the one given): its notes' options. */
function drawnNotes(drawn, slate = { options: { name: 'x' }, nodes: [] }) {
  for (const plan of drawn.plans) slate = stickyApply(applyPlanToJSON)(slate, plan, { requireMatches: true }).slate
  return slate
}

/** Whether a drawn note is the + menu's Sticky Note (in one of the sticky colors), its words centered. */
function assertSticky(o, what = o.text) {
  // The + menu's Sticky Note as the dock makes it (addNote.js: stickyNoteLook), field for field, but its paper.
  const menu = stickyNoteLook(null)
  assert.ok(Object.values(STICKY_COLORS).includes(o.backgroundColor), `${what}: sticky paper, not ${o.backgroundColor}`)
  assert.equal(o.foregroundColor, menu.foregroundColor, what)
  assert.equal(o.vectorPath, menu.vectorPath, what)
  assert.equal(o.borderWidth, menu.borderWidth, what)
  assert.equal(o.borderOpacity, menu.borderOpacity, what)
  assert.equal(o.filters?.vect, menu.filters.vect, what)
  assert.equal(o.fontFamily, NOTE_FONT, what)
  assert.ok(o.fontSize >= STICKY_SIZE.fontSize && o.fontSize <= STICKY_SIZE.maxFontSize, `${what}: ${o.fontSize}px words`)
  assert.equal(o.textXAlign, 'middle', what)
  assert.equal(o.textYAlign, 'middle', what)
  assert.equal(o.width, o.height, `${what}: square paper`)
}

const overlaps = (a, b) => a.xPos < b.xPos + b.width && b.xPos < a.xPos + a.width && a.yPos < b.yPos + b.height && b.yPos < a.yPos + a.height

// ------------------------------------------------------------------ the mapping

test('a sticky is the + menu\'s Sticky Note, from the definition the + menu uses, in a vivid sticky color', () => {
  assert.deepEqual(STICKY_COLOR_NAMES, ['yellow', 'orange', 'pink', 'purple', 'blue', 'green'])
  assert.equal(DEFAULT_STICKY_COLOR, 'yellow')
  // The dock's own Sticky Note (addNote.js: stickyNoteLook), not a copy of it: shape, no border, its effect, its words.
  const menu = stickyNoteLook(null)
  assert.deepEqual(MENU_STICKY, menu)
  assert.equal(STICKY_SHAPE, menu.shape)
  assert.equal(menu.filters.vect, STICKY_EFFECT)
  for (const name of STICKY_COLOR_NAMES) {
    assert.deepEqual(stickyNoteStyle(name, 24), {
      backgroundColor: STICKY_COLORS[name], foregroundColor: menu.foregroundColor, fontFamily: NOTE_FONT,
      borderWidth: menu.borderWidth, borderOpacity: menu.borderOpacity, effect: menu.filters.vect,
      fontSize: 24, textXAlign: 'middle', textYAlign: 'middle',
    })
    assert.equal(stickyNoteStyle(name).fontSize, STICKY_SIZE.fontSize)
    assert.equal(stickyNoteStyle(name).foregroundColor, STICKY_NOTE.foregroundColor)
  }
  assert.equal(stickyNoteStyle('teal').backgroundColor, STICKY_COLORS.yellow, 'an unknown name is yellow')
})

// CIE Lab distance and WCAG contrast, to hold the sticky colors to being told apart and read.
function lab(hex) {
  const lin = (c) => (c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92)
  const [r, g, b] = hex.slice(1).match(/../g).map((h) => lin(parseInt(h, 16) / 255))
  const f = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116)
  const X = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047)
  const Y = f(r * 0.2126 + g * 0.7152 + b * 0.0722)
  const Z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883)
  return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)]
}
function contrast(a, b) {
  const lum = (hex) => {
    const [r, g, b2] = hex.slice(1).match(/../g).map((h) => parseInt(h, 16) / 255).map((c) => (c > 0.03928 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b2
  }
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

const chroma = (hex) => Math.hypot(lab(hex)[1], lab(hex)[2])

test('the sticky colors are vivid, can be told apart, and their words read on every one (WCAG AAA)', () => {
  const names = STICKY_COLOR_NAMES
  for (let i = 0; i < names.length; i += 1) {
    assert.ok(contrast(STICKY_COLORS[names[i]], DARK_TEXT) >= 7, `${names[i]}: dark words on it`)
    // Vivid as a real sticky pad (CIELAB chroma 40 or more), not the palette's pastels (all under 40).
    assert.ok(chroma(STICKY_COLORS[names[i]]) >= 40, `${names[i]}: chroma ${chroma(STICKY_COLORS[names[i]]).toFixed(1)}`)
    for (let j = i + 1; j < names.length; j += 1) {
      const d = Math.hypot(...lab(STICKY_COLORS[names[i]]).map((v, k) => v - lab(STICKY_COLORS[names[j]])[k]))
      assert.ok(d >= 30, `${names[i]} / ${names[j]}: ${d.toFixed(1)} apart`)
    }
  }
  for (const pastel of ['Lemon', 'Peach', 'Blush', 'Lilac', 'Sky', 'Sage']) assert.ok(chroma(DEFAULT_SWATCHES.find((s) => s.name === pastel).colour) < 40, pastel)
  // Green and blue, the pair a board most often leans on, are well apart.
  assert.ok(Math.hypot(...lab(STICKY_COLORS.green).map((v, k) => v - lab(STICKY_COLORS.blue)[k])) >= 15)
})

test('a sticky\'s color: the name the agent gave, else the nearest to the fill it saw, else yellow', () => {
  assert.equal(stickyColorOf({ color: 'pink' }), 'pink')
  assert.equal(stickyColorOf({ color: ' Blue ' }), 'blue')
  assert.equal(stickyColorOf({ color: 'green', fill: '#ff0000' }), 'green', 'the name wins over the fill')
  assert.equal(stickyColorOf({}), 'yellow')
  assert.equal(stickyColorOf(), 'yellow')
  assert.equal(stickyColorOf({ color: 'chartreuse' }), 'yellow')
  // Real sticky pads, as a photo shows them.
  const seen = { '#fff176': 'yellow', '#ffe066': 'yellow', '#ffeb3b': 'yellow', '#ffcc80': 'orange', '#ff9800': 'orange', '#f8bbd0': 'pink', '#ff4081': 'pink', '#e53935': 'pink',
    '#d1c4e9': 'purple', '#ce93d8': 'purple', '#b3e5fc': 'blue', '#90caf9': 'blue', '#b9f6ca': 'green', '#a5d6a7': 'green', '#c5e1a5': 'green' }
  for (const [hex, name] of Object.entries(seen)) assert.equal(stickyColorOfHex(hex), name, hex)
  // Greys, white, black and anything unreadable name no color.
  for (const hex of ['#ffffff', '#f5f5f5', '#9e9e9e', '#000000', 'red', '', null, 'url(x)']) assert.equal(stickyColorOfHex(hex), 'yellow', String(hex))
})

test('one size for every sticky of a picture: square, from 180 up to fit the wordiest, at most 320', () => {
  assert.equal(stickySide('Ship it'), STICKY_SIZE.min)
  assert.equal(stickySide(''), STICKY_SIZE.min)
  const long = stickySide('Quarantine every flaky end-to-end test by Friday and tell the team in the channel')
  assert.ok(long > STICKY_SIZE.min && long <= STICKY_SIZE.max, String(long))
  assert.equal(stickySide('word '.repeat(200)), STICKY_SIZE.max)
  // A long word needs a line as wide as it is: 'Postmortem' fits the smallest; a 34-letter word takes the largest.
  assert.equal(stickySide('Postmortem'), STICKY_SIZE.min)
  assert.equal(stickySide('Supercalifragilisticexpialidocious'), STICKY_SIZE.max)
  assert.equal(stickySideFor(['a', 'b']), STICKY_SIZE.min)
  assert.equal(stickySideFor(['a', 'Quarantine every flaky end-to-end test by Friday and tell the team in the channel']), long)
  assert.equal(stickySideFor([]), STICKY_SIZE.min)
  // As big as the board gives them (the photo's size, or the room in their columns), to a step, at most the largest.
  assert.equal(stickySideFor(['a'], 220), 220)
  assert.equal(stickySideFor(['a'], 229), 220)
  assert.equal(stickySideFor(['a'], 120), STICKY_SIZE.min, 'never under the smallest')
  assert.equal(stickySideFor(['a'], 900), STICKY_SIZE.max)
  assert.equal(stickySideFor(['word '.repeat(40)], 200), stickySide('word '.repeat(40)), 'the words win when they need more')
})

test('the words on a board\'s stickies: about a sixth of the side as a marker writes them (18 to 48), smaller until every sticky\'s words fit', () => {
  assert.equal(stickyFontFor(['Ship it'], 180), 27)
  assert.equal(stickyFontFor(['Ship it'], 260), 39)
  assert.equal(stickyFontFor(['Ship it'], 320), 48)
  assert.equal(STICKY_SIZE.maxFontSize, 48)
  const long = 'Quarantine every flaky end-to-end test by Friday and tell the team'
  const side = stickySideFor([long])
  const size = stickyFontFor([long], side)
  assert.ok(stickyFits(long, side, size) || size === STICKY_SIZE.fontSize)
  assert.ok(!stickyFits(long, side, size + 1) || size === Math.min(STICKY_SIZE.maxFontSize, Math.round(side * STICKY_SIZE.words)))
  // The heading and the title written on the board, sized from the stickies as a photo shows them (a heading about a
  // quarter of a sticky's side, the title a third): the title clearly the larger, a heading clearly larger than a
  // sticky's words, at every sticky size.
  assert.equal(headingSize(260), 60)
  assert.equal(titleSize(260), 86)
  for (let s = STICKY_SIZE.min; s <= STICKY_SIZE.max; s += STICKY_SIZE.step) {
    assert.ok(titleSize(s) >= headingSize(s) * 1.4, `${s}: title over heading`)
    assert.ok(headingSize(s) >= stickyFontFor(['a'], s) * 1.5, `${s}: heading over a sticky's words`)
  }
  assert.deepEqual(labelBox('Sprint 14 retro', 62), { width: Math.ceil(15 * 62 * 0.62) + 32, height: Math.round(62 * 1.35) + 16 })
})

test('what each shape is drawn as: on a whiteboard every note a sticky; elsewhere only what the agent called one', () => {
  assert.deepEqual(SHAPE_ROLES, ['sticky', 'frame', 'label', 'shape'])
  assert.deepEqual(PICTURE_SOURCES, ['whiteboard', 'diagram', 'document'])
  assert.equal(lookOf({ id: 'a', frame: true }, 'whiteboard'), 'frame')
  assert.equal(lookOf({ id: 'a', role: 'label' }, 'whiteboard'), 'label')
  for (const shape of [{ id: 'a' }, { id: 'a', role: 'shape' }, { id: 'a', role: 'sticky' }, { id: 'a', shape: 'diamond' }]) assert.equal(lookOf(shape, 'whiteboard'), 'sticky', JSON.stringify(shape))
  assert.equal(lookOf({ id: 'a', role: 'sticky' }, 'diagram'), 'sticky')
  assert.equal(lookOf({ id: 'a', role: 'sticky' }, undefined), 'sticky')
  assert.equal(lookOf({ id: 'a', role: 'shape' }, 'diagram'), 'shape')
  assert.equal(lookOf({ id: 'a' }, 'document'), 'shape')
  assert.equal(lookOf({ id: 'a' }, undefined), 'shape')
})

// ------------------------------------------------------------------ what the agent is asked and answers

test('the agent is asked for the picture\'s source, each shape\'s role and each sticky\'s color, from fixed lists', () => {
  const props = DRAW_TOOL.parameters.properties
  assert.deepEqual(props.source.enum, PICTURE_SOURCES)
  assert.ok(DRAW_TOOL.parameters.required.includes('source'))
  assert.deepEqual(props.shapes.items.properties.role.enum, SHAPE_ROLES)
  assert.deepEqual(props.shapes.items.properties.color.enum, STICKY_COLOR_NAMES)
  const system = readRequest({ source: sourceOf('picture', PHOTO) }).system
  assert.equal(system, promptText('vision.diagram.system', { maxShapes: 150, maxLines: 300, maxQuestions: 3 }), 'the versioned prompt (AI control), not a text of its own')
  for (const words of ['source', 'whiteboard', 'role', 'sticky', 'label', 'frame', 'yellow, orange, pink, purple, blue or green', 'Arrows and lines between shapes are lines, never shapes'])
    assert.ok(system.includes(words), words)
  assert.deepEqual(capsPlaceholders(system), [], 'no all-caps placeholder tokens')
  assert.doesNotMatch(system, /\bAI\b/, 'agent, not AI')
})

test('the answer is checked: roles and colors only from their lists; what the picture is, from the answer or else its format', () => {
  const draft = draftOf({
    source: 'whiteboard', layout: 'as drawn',
    shapes: [
      { id: 'f', text: 'Ideas', role: 'frame', x: 0, y: 0, width: 400, height: 400 },
      { id: 'a', text: 'One', role: 'sticky', color: 'Pink', in: 'f', x: 10, y: 50, width: 80, height: 80 },
      { id: 'b', text: 'Two', role: 'villain', color: 'javascript:x', in: 'f', x: 120, y: 50, width: 80, height: 80 },
      { id: 'c', text: 'Heading', role: 'label', x: 0, y: -60 },
    ],
    lines: [],
  })
  assert.equal(draft.source, 'whiteboard')
  const by = new Map(draft.shapes.map((s) => [s.id, s]))
  assert.equal(by.get('f').frame, true, 'role frame is a frame')
  assert.equal(by.get('f').role, undefined)
  assert.deepEqual([by.get('a').role, by.get('a').color], ['sticky', 'pink'])
  assert.deepEqual([by.get('b').role, by.get('b').color], [undefined, undefined], 'nothing off the lists is kept')
  assert.equal(by.get('c').role, 'label')
  // No source in the answer: a picture is a whiteboard, a document a document; an unknown one is left to the format.
  assert.equal(draftOf({ shapes: [{ id: 'a', text: 'A' }], lines: [] }, { format: 'picture' }).source, 'whiteboard')
  assert.equal(draftOf({ shapes: [{ id: 'a', text: 'A' }], lines: [] }, { format: 'document' }).source, 'document')
  assert.equal(draftOf({ source: 'diagram', shapes: [{ id: 'a', text: 'A' }], lines: [] }, { format: 'picture' }).source, 'diagram')
  assert.equal(draftOf({ source: 'poster', shapes: [{ id: 'a', text: 'A' }], lines: [] }, { format: 'picture' }).source, 'whiteboard')
  assert.equal(draftOf({ shapes: [{ id: 'a', text: 'A' }], lines: [] }).source, undefined)
  // A frame holding nothing is a plain shape: on a whiteboard, a sticky.
  const lone = draftOf({ source: 'whiteboard', shapes: [{ id: 'f', text: 'Parking lot', role: 'frame' }, { id: 'a', text: 'A' }], lines: [] })
  assert.equal(lone.shapes[0].frame, undefined)
  assert.equal(lookOf(lone.shapes[0], lone.source), 'sticky')
})

// ------------------------------------------------------------------ end to end: photo fixture -> slate

test('the whiteboard photo fixture: every note a sticky in the photo\'s colors, one size as the photo drew them, none covering another; frames, the headings and the lines kept', () => {
  const draft = draftOf(readAnswer(RETRO), { format: 'picture' })
  const slate = drawnNotes(importPlans(modelOf(draft), { label: 'picture' }))
  const notes = new Map(slate.nodes.map((n) => [n.options.text, n.options]))
  const stickies = draft.shapes.filter((s) => s.role === 'sticky').map((s) => notes.get(s.text))
  assert.equal(stickies.length, 8)
  for (const o of stickies) assertSticky(o)
  assert.equal(new Set(stickies.map((o) => `${o.width}x${o.height}`)).size, 1, 'one size')
  assert.equal(new Set(stickies.map((o) => o.fontSize)).size, 1, 'one size of words')
  // As big as the photo drew them (110 on its 1000 grid, 220 on the slate) or bigger: 260, as the columns have room for.
  const side = stickies[0].width
  assert.equal(side, 260)
  // Its words as big as a marker writes on a sticky (on the photo about a sixth of its side), as the longest allows.
  assert.equal(stickies[0].fontSize, 34)
  assert.ok(stickies[0].fontSize >= side / 8, `${stickies[0].fontSize}px words on a ${side} sticky`)
  for (let i = 0; i < stickies.length; i += 1) for (let j = i + 1; j < stickies.length; j += 1) assert.ok(!overlaps(stickies[i], stickies[j]), `${stickies[i].text} / ${stickies[j].text}`)
  // The photo's colors, mapped to the palette (a2 had only a hex fill: yellow).
  const color = (text) => notes.get(text).backgroundColor
  assert.equal(color('Shipped the new onboarding on time'), STICKY_COLORS.green)
  assert.equal(color('Fewer pages at night'), STICKY_COLORS.yellow)
  assert.equal(color('Flaky end-to-end tests'), STICKY_COLORS.pink)
  assert.equal(color('Too many meetings'), STICKY_COLORS.orange)
  assert.equal(color('Specs late'), STICKY_COLORS.purple)
  assert.equal(color('Quarantine flaky tests by Friday'), STICKY_COLORS.blue)
  assert.equal(color('No-meeting Wednesdays'), STICKY_COLORS.yellow)
  // Where the photo has them: left to right in their columns, each inside its frame.
  assert.ok(notes.get('Pairing on reviews').xPos > notes.get('Shipped the new onboarding on time').xPos)
  assert.ok(notes.get('Fewer pages at night').yPos > notes.get('Shipped the new onboarding on time').yPos)
  for (const [frame, members] of [['Went well', ['Shipped the new onboarding on time', 'Pairing on reviews', 'Fewer pages at night']], ['To improve', ['Flaky end-to-end tests', 'Too many meetings', 'Specs late']], ['Actions', ['Quarantine flaky tests by Friday', 'No-meeting Wednesdays']]]) {
    const f = notes.get(frame)
    assert.equal(f.backgroundColor, FRAME_STYLE.backgroundColor, `${frame} keeps the frame look`)
    assert.equal(f.borderStyle, FRAME_STYLE.borderStyle, frame)
    assert.notEqual(f.filters?.vect, STICKY_EFFECT)
    // Its heading as the board wrote it: at the top of the frame, a heading's size from the stickies, in the note font.
    assert.equal(f.fontSize, headingSize(side), `${frame}: heading size`)
    assert.ok(f.fontSize > stickies[0].fontSize * 1.5, `${frame}: larger than a sticky's words`)
    assert.equal(f.textYAlign, 'top', frame)
    assert.equal(f.fontFamily, NOTE_FONT, frame)
    // Its stickies fill it as on the board: two side by side take most of its width (on the photo, 110 of 300 each).
    assert.ok(side * 2 >= f.width * 0.66, `${frame}: ${side} stickies in ${f.width}`)
    // Room above its stickies for its heading.
    assert.ok(Math.min(...members.map((t) => notes.get(t).yPos)) - f.yPos >= f.fontSize * 1.5, `${frame}: heading clear of its stickies`)
    for (const m of members.map((t) => notes.get(t))) assert.ok(m.xPos >= f.xPos && m.yPos >= f.yPos && m.xPos + m.width <= f.xPos + f.width && m.yPos + m.height <= f.yPos + f.height, `${m.text} in ${frame}`)
  }
  // The board's title written on it is words on the canvas, not a sticky: clearly larger than the column headings,
  // above the columns and over the middle one, where the photo has it.
  const title = notes.get('Sprint 14 retro')
  assert.equal(title.opacity, LABEL_STYLE.opacity)
  assert.equal(title.borderWidth, 0)
  assert.equal(title.fontSize, titleSize(side))
  assert.ok(title.fontSize >= notes.get('Went well').fontSize * 1.4, 'the title clearly larger than the headings')
  assert.notEqual(title.filters?.vect, STICKY_EFFECT)
  assert.ok(title.yPos + title.height <= notes.get('Went well').yPos, 'above the columns')
  const middle = notes.get('To improve')
  assert.ok(Math.abs(title.xPos + title.width / 2 - (middle.xPos + middle.width / 2)) < middle.width / 4, 'over the middle column')
  assert.ok(title.width >= labelBox('Sprint 14 retro', title.fontSize).width, 'room for its words at its size')
  // The arrows are lines between the stickies, with their label.
  const id = (text) => slate.nodes.find((n) => n.options.text === text).options.id
  const lines = slate.nodes.flatMap((n) => (n.relationships?.associations || []).map((a) => ({ from: a.parentId, to: a.childId, label: a.lineLabel ?? a.label, type: a.lineType })))
  const line = (a, b) => lines.find((l) => l.from === id(a) && l.to === id(b))
  assert.ok(line('Flaky end-to-end tests', 'Quarantine flaky tests by Friday'))
  assert.ok(line('Too many meetings', 'No-meeting Wednesdays'))
  // The photo's "fix" stays on its line, and each line goes around the sticky in its straight way (Too many meetings,
  // Quarantine), as the marker curved round them: never read as joining that sticky, its label never under one.
  assert.equal(line('Flaky end-to-end tests', 'Quarantine flaky tests by Friday').label, 'fix')
  assert.equal(line('Flaky end-to-end tests', 'Quarantine flaky tests by Friday').type, 'orthogonal')
  assert.equal(line('Too many meetings', 'No-meeting Wednesdays').type, 'orthogonal')
  assert.equal(slate.nodes.length, 12, '8 stickies, 3 frames, 1 label: no line became a note')
})

test('always, whatever the agent answered: no source, no roles, no color names, diamonds and ellipses still come out as stickies', () => {
  const draft = draftOf(readAnswer(UNLABELLED), { format: 'picture' })
  for (const layout of ['as drawn', 'top to bottom', 'left to right']) {
    const slate = drawnNotes(importPlans(modelOf({ ...draft, layout }), { label: 'picture' }))
    assert.equal(slate.nodes.length, 4, layout)
    for (const n of slate.nodes) assertSticky(n.options, `${layout}: ${n.options.text}`)
    assert.equal(new Set(slate.nodes.map((n) => n.options.width)).size, 1, `${layout}: one size`)
    const color = (text) => slate.nodes.find((n) => n.options.text === text).options.backgroundColor
    assert.equal(color('Flaky end-to-end tests'), STICKY_COLORS.pink, 'from its fill')
    assert.equal(color('Quarantine flaky tests'), STICKY_COLORS.blue)
    assert.equal(color('No-meeting Wednesdays'), STICKY_COLORS.green)
    assert.equal(color('Too many meetings'), STICKY_COLORS.yellow, 'no color seen: yellow')
  }
  // A line with nothing in its straight way keeps the slate's own line (no routing forced on it).
  const asDrawn = drawnNotes(importPlans(modelOf(draft), { label: 'picture' }))
  const types = asDrawn.nodes.flatMap((n) => n.relationships?.associations ?? []).map((a) => a.lineType)
  assert.equal(types.length, 2)
  for (const type of types) assert.notEqual(type, 'orthogonal')
})

test('stickies stacked on the board (drawn on top of one another) are set side by side without blowing the drawing up', () => {
  const draft = draftOf({
    source: 'whiteboard', layout: 'as drawn',
    shapes: [
      { id: 'a', text: 'One', role: 'sticky', x: 100, y: 100, width: 60, height: 60 },
      { id: 'b', text: 'Two', role: 'sticky', x: 100, y: 100, width: 60, height: 60 },
      { id: 'c', text: 'Three', role: 'sticky', x: 102, y: 101, width: 60, height: 60 },
      { id: 'd', text: 'Far', role: 'sticky', x: 800, y: 600, width: 60, height: 60 },
    ],
    lines: [],
  }, { format: 'picture' })
  const nodes = drawnNotes(importPlans(modelOf(draft), { label: 'picture' })).nodes.map((n) => n.options)
  assert.equal(nodes.length, 4)
  for (let i = 0; i < nodes.length; i += 1) for (let j = i + 1; j < nodes.length; j += 1) assert.ok(!overlaps(nodes[i], nodes[j]), `${nodes[i].text} / ${nodes[j].text}`)
  // The far note keeps its distance from the cluster as drawn (700,500 on the grid at twice its scale), not four times it.
  const far = nodes.find((o) => o.text === 'Far')
  const one = nodes.find((o) => o.text === 'One')
  assert.deepEqual([far.xPos - one.xPos, far.yPos - one.yPos], [1400, 1000])
})

test('on a slate that already has notes the stickies keep their look (the slate\'s last note look does not win), and the plan counts them as notes', () => {
  const draft = draftOf(readAnswer(UNLABELLED), { format: 'picture' })
  const existing = { options: { name: 'Board' }, nodes: [] }
  const look = { backgroundColor: '#123456', foregroundColor: '#ffffff', fontFamily: 'Lora', borderWidth: 4, borderColor: '#ff0000' }
  for (const layout of ['as drawn', 'top to bottom']) {
    const drawn = importPlans(modelOf({ ...draft, layout }), { label: 'picture', noteStyle: look, existingIds: ['n1'] })
    for (const n of drawnNotes(drawn, structuredClone(existing)).nodes) assertSticky(n.options, `${layout}: ${n.options.text}`)
  }
  assert.equal(planOf(draft).notes, 4)
})

test('a screenshot of a diagram keeps its shapes; its sticky notes are still stickies; a document is drawn as before', () => {
  const draft = draftOf({
    source: 'diagram', layout: 'as drawn',
    shapes: [
      { id: 'a', text: 'Order placed', role: 'shape', shape: 'roundedrectangle', x: 0, y: 0, width: 160, height: 60, fill: '#E0F2FE' },
      { id: 'b', text: 'In stock?', role: 'shape', shape: 'diamond', x: 250, y: 0, width: 160, height: 80 },
      { id: 'c', text: 'Ask Sam about the supplier', role: 'sticky', color: 'yellow', x: 250, y: 200, width: 120, height: 120 },
    ],
    lines: [{ from: 'a', to: 'b' }],
  }, { format: 'picture' })
  const notes = new Map(drawnNotes(importPlans(modelOf(draft), { label: 'picture' })).nodes.map((n) => [n.options.text, n.options]))
  assert.equal(notes.get('Order placed').backgroundColor, '#e0f2fe')
  assert.notEqual(notes.get('Order placed').filters?.vect, STICKY_EFFECT)
  assert.equal(notes.get('In stock?').vectorPath === 'roundedrectangle', false, 'the diamond stays a diamond')
  assertSticky(notes.get('Ask Sam about the supplier'))
  // A document's steps are cards, as before (no stickies forced on a written plan).
  const doc = draftOf({ layout: 'top to bottom', shapes: [{ id: 'a', text: 'Ask' }, { id: 'b', text: 'Pay' }], lines: [{ from: 'a', to: 'b' }] }, { format: 'document' })
  for (const n of drawnNotes(importPlans(modelOf(doc), { label: 'document' })).nodes) assert.notEqual(n.options.filters?.vect, STICKY_EFFECT, n.options.text)
})

// ------------------------------------------------------------------ end to end: through slates.importDiagram

function world(answer) {
  const made = []
  const saved = []
  const asked = []
  const slate = { _id: 'slate-1', shareId: 'board', userId: 'ana', revision: 3, options: { name: 'Board' }, nodes: [] }
  const deps = {
    loadUser: async (id) => ({ _id: id, orgId: 'org' }),
    applySlateOperationPlanToJSON: stickyApply(applyPlanToJSON),
    generateShareId: async () => 'newshare',
    newId: () => 'slateid',
    appOrigin: () => 'https://app.example',
    saveCore: {
      create: async ({ row, source }) => { made.push({ row, source }); return { revision: 1 } },
      save: async ({ build }) => { saved.push(await build(structuredClone(slate))); return { revision: slate.revision + 1 } },
    },
    resolveSlateForUser: async (shareId, userId) => (shareId === 'board' ? { slate, canEdit: userId === 'ana' } : null),
    operationRuns: { insertAsync: async () => {} },
    pictureReader: {
      read: async (principal, request) => { asked.push(request); return { response: answer, cost: { route: 'allowance', micros: 1000 } } },
      clean: async (bytes) => ({ bytes, type: 'image/jpeg' }),
    },
  }
  return { registry: createAppRegistry({ deps }), made, saved, asked }
}
const ana = { kind: 'person', userId: 'ana', scopes: ['slates:write'] }

test('slates.importDiagram with the photo: a new slate (the + menu, /new, the phone, MCP, exec, API) and onto a slate (Ask Slatebox), stickies both ways', async () => {
  const w = world(RETRO)
  const out = await w.registry.run(ana, 'slates.importDiagram', { fileName: 'whiteboard-retro.jpg', data: PHOTO.toString('base64') })
  assert.equal(out.status, 201)
  assert.equal(out.body.format, 'picture')
  assert.equal(out.body.draft.source, 'whiteboard')
  assert.equal(w.asked[0].prompts[0].content[0].type, 'image')
  const created = w.made[0].row.nodes
  const stickies = created.filter((n) => n.options.filters?.vect === STICKY_EFFECT)
  assert.equal(stickies.length, 8)
  for (const n of stickies) assertSticky(n.options)
  for (const n of created.filter((n) => n.options.filters?.vect !== STICKY_EFFECT)) assert.ok(['Went well', 'To improve', 'Actions', 'Sprint 14 retro'].includes(n.options.text), n.options.text)
  // The plan, then its draft drawn with no second request: the same stickies.
  const plan = await w.registry.run(ana, 'slates.importDiagram', { fileName: 'whiteboard-retro.jpg', data: PHOTO.toString('base64'), planOnly: true })
  assert.equal(plan.body.draft.source, 'whiteboard')
  const again = await w.registry.run(ana, 'slates.importDiagram', { draft: plan.body.draft })
  assert.equal(again.status, 201)
  assert.equal(w.asked.length, 2)
  assert.deepEqual(w.made[1].row.nodes.map((n) => [n.options.text, n.options.backgroundColor, n.options.width]), created.map((n) => [n.options.text, n.options.backgroundColor, n.options.width]))
  // Onto a slate someone is on (saved as an import is where suggestions are not available).
  const onto = await w.registry.run(ana, 'slates.importDiagram', { shareId: 'board', fileName: 'whiteboard-retro.jpg', data: PHOTO.toString('base64') })
  assert.equal(onto.status, 201)
  const drawnOnto = w.saved.at(-1).set.nodes
  assert.equal(drawnOnto.length, 12)
  const ontoStickies = drawnOnto.filter((n) => n.options.filters?.vect === STICKY_EFFECT)
  assert.equal(ontoStickies.length, 8)
  for (const n of ontoStickies) assertSticky(n.options)
})

test('a draft sent back with no source, from a picture, is drawn as a whiteboard: its notes stickies', async () => {
  const w = world(UNLABELLED)
  const out = await w.registry.run(ana, 'slates.importDiagram', { draft: { shapes: [{ id: 'a', text: 'One', shape: 'diamond' }, { id: 'b', text: 'Two' }], lines: [{ from: 'a', to: 'b' }] } })
  assert.equal(out.status, 201)
  for (const n of w.made[0].row.nodes) assertSticky(n.options)
  // A draft that says it is a document keeps its cards.
  const doc = await w.registry.run(ana, 'slates.importDiagram', { draft: { source: 'document', shapes: [{ id: 'a', text: 'One' }, { id: 'b', text: 'Two' }], lines: [] } })
  assert.equal(doc.status, 201)
  for (const n of w.made[1].row.nodes) assert.notEqual(n.options.filters?.vect, STICKY_EFFECT)
  await assert.rejects(w.registry.run(ana, 'slates.importDiagram', { draft: { source: 'poster', shapes: [{ id: 'a', text: 'One' }], lines: [] } }), { status: 400 })
})
