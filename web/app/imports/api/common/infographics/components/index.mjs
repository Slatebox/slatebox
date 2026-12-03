// Section kinds (owner AppA, A1): one module per kind in this folder, registered here.
// See docs/infographics-contract.md §3.
//
// @typedef {Object} SectionKind
// @property {string} kind                     SECTION_KINDS
// @property {Object} dataSchema               KIND_DATA_SCHEMAS[kind]
// @property {(data, ctx) => Array<{path:string,message:string}>} check
//           kind rules beyond the schema (parts reconcile, bars not below zero, a funnel narrows);
//           ctx needs only { facts } (a Map of fact id → fact)
// @property {(data, ctx) => { minW:number, minH:number, heightFor:(w:number)=>number }} measure
// @property {(data, box, ctx) => Array<Part>} layout
//           ctx: { theme, facts, frame, scale, support, measureLine, icons, scenes, cardFill, ink,
//           inkMuted, ... } (compile.mjs sectionContext)
// @property {(data) => Object} bindings      'slot-index' → { path } (a string in data), { fact } (a
//           fact's display) or { content } (a content field): what each text note is bound to
// @property {(data, part, newText) => Object|null} writeBack
//           a slot's text edited → new data, or null when the slot is not a string in data
// @property {(section, parts) => Array<{ layout, parts, build, number? }>} present
//           Present steps for the section (A6): a presentationCompose layout, the section's parts it
//           frames, and the parts it builds in order
//
// @typedef {Object} Part                     one note the section owns
// @property {string} slot                     e.g. 'card', 'value', 'label', 'bar', 'track', 'icon'
// @property {number} [index]                  which item of a repeated slot
// @property {string} role                     NOTE_ROLES
// @property {number} layer                    paint order (parts.mjs LAYER)
// @property {{ text?:string, preset?:string, shape?:string|Object, x:number, y:number, width:number, height:number, style:Object }} note
//           style: engine note keys only (docs/infographics-engine-contract.md), e.g. fillGradient, elevation, fontWeight
// @property {Object} [geom]                   the exact numbers behind a mark (never sent to the engine)
import stat from './stat.mjs'
import bar from './bar.mjs'
import ring from './ring.mjs'
import segmented from './segmented.mjs'
import process from './process.mjs'
import timeline from './timeline.mjs'
import comparison from './comparison.mjs'
import funnel from './funnel.mjs'
import { title, hero, callout, legend, footer } from './chrome.mjs'

/** kind → SectionKind. */
export const KINDS = Object.freeze({ stat, bar, ring, segmented, process, timeline, comparison, funnel, title, callout, legend, footer, hero })
