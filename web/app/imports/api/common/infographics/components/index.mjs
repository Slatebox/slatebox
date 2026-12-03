// Section kinds (owner AppA, A1): one module per kind in this folder, registered here.
// See docs/infographics-contract.md §3.
//
// @typedef {Object} SectionKind
// @property {string} kind                     SECTION_KINDS
// @property {Object} dataSchema               KIND_DATA_SCHEMAS[kind]
// @property {(data, facts) => Array<{path:string,message:string}>} check
//           kind rules beyond the schema (parts reconcile, at least one value > 0)
// @property {(data, ctx) => { minW:number, minH:number, heightFor:(w:number)=>number }} measure
// @property {(data, box, ctx) => Array<Part>} layout
//           ctx: { theme, facts, frame, scale, measureText(text, typeStyle, maxWidth) }
// @property {(data, part, newText) => Object|null} writeBack
//           a slot's text edited → new data, or null when the slot is not text-bound
// @property {(section, parts) => Array<Object>} present
//           Present steps for the section (A6): layout from presentationCompose LAYOUTS, build order of part refs
//
// @typedef {Object} Part                     one note the section owns
// @property {string} slot                     e.g. 'card', 'value', 'label', 'bar', 'track', 'icon'
// @property {number} [index]                  which item of a repeated slot
// @property {string} role                     NOTE_ROLES
// @property {{ text?:string, shape?:string|Object, x:number, y:number, width:number, height:number, style:Object }} note
//           style: engine note keys only (docs/infographics-engine-contract.md), e.g. fillGradient, elevation, fontWeight

/** kind → SectionKind. Empty until AppA lands the kinds. */
export const KINDS = Object.freeze({})
