// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// A shape said by name in an edit, read as something the canvas draws. The engine has names for 15 outlines; the shape
// menu (ui/components/node/defaultShapes.js) offers 19 under its own keys and names. What the menu calls otherwise
// (rhombus, rect, Trapeze) is the engine's name for it. What only the menu draws (cross, cloud, speech, the two-way
// arrow) is that menu outline as a custom shape: "make it a cloud" was refused or, in Ask Slatebox, changed nothing.
// The menu's Line stays out: a line is connect_nodes, and an outline with no area is no shape of a note.
import { contractLists } from 'slateboxjs/operations'
import menuShapes from '../../imports/ui/components/node/defaultShapes.js'

/** A shape the canvas has, said another way. */
const SHAPE_WORDS = Object.freeze({
  rect: 'rectangle', box: 'rectangle', square: 'rectangle', process: 'rectangle',
  rounded: 'roundedrectangle', roundrect: 'roundedrectangle', roundedrect: 'roundedrectangle', pill: 'roundedrectangle', capsule: 'roundedrectangle',
  oval: 'ellipse', rhombus: 'diamond', decision: 'diamond', note: 'stickynote', sticky: 'stickynote', postit: 'stickynote',
  trapeze: 'trapezium', trapezoid: 'trapezium', rightarrow: 'rarrow', leftarrow: 'larrow',
})
/** The menu's own outlines, by its key and by what people call them. */
const MENU_WORDS = Object.freeze({
  cross: 'cross', plus: 'cross', cloud: 'cloud', speech: 'speech', speechbubble: 'speech', speechballoon: 'speech',
  rlarrow: 'rlarrow', lrarrow: 'rlarrow', doublearrow: 'rlarrow', twowayarrow: 'rlarrow', leftrightarrow: 'rlarrow', rightleftarrow: 'rlarrow', 'right&leftarrow': 'rlarrow',
})

const squash = (word) => String(word).toLowerCase().replace(/[\s_-]+/g, '')

/** The canvas's name for a shape written as a word, or null when it has none. */
export function shapeOf(word, shapes = contractLists().shapes) {
  if (typeof word !== 'string' || !word.trim()) return null
  const key = squash(word)
  const named = shapes.find((shape) => squash(shape) === key)
  return named ?? (Object.hasOwn(SHAPE_WORDS, key) ? SHAPE_WORDS[key] : null)
}

/** The shape an edit may carry for a word: the canvas's name, the menu's outline ({ name, d }), or null. */
export function shapeSaid(word, shapes) {
  const named = shapeOf(word, shapes)
  if (named || typeof word !== 'string') return named
  // (a note reads back as "custom:Cloud": said so, it is that shape again)
  const key = squash(word).replace(/^custom:/, '')
  const menu = Object.hasOwn(MENU_WORDS, key) && menuShapes.find((shape) => shape.key === MENU_WORDS[key])
  return menu ? { name: menu.name, d: menu.path } : null
}

/** Whether a plan's shape is one of the menu's own outlines, as shapeSaid gives them. */
export const isMenuOutline = (shape) => Boolean(shape) && typeof shape === 'object' &&
  menuShapes.some(({ key, path }) => Object.hasOwn(MENU_WORDS, key) && path === shape.d)

/** The plan's declaration as Ask Slatebox's model reads it, the menu's own outlines among the shapes it may name. */
export const withMenuShapes = (dts) => String(dts).replace(/(\bshape\?: \("rectangle"[^)]*)\)/g, '$1 | "cloud" | "cross" | "speechbubble" | "twowayarrow")')
