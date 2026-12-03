// Infographics compiler (owner AppA, A1): content + theme + frame → engine operations, the same
// "agent gives content, code places it" pattern as architecture-look dressPlan, ported from the
// bake-off generators. Deterministic: the same input and seed give the same operations.
// See docs/infographics-contract.md §3. Stub from the contract commit: signatures only.

/**
 * @typedef {Object} CompileOptions
 * @property {string} themeId       THEME_IDS
 * @property {string} layout        LAYOUTS
 * @property {string} frame         FRAME_IDS
 * @property {{x:number,y:number}} [origin]  where the frame's top left goes on the slate
 * @property {number} [seed]
 * @property {Array<Fix>} [fixes]   from the check loop (AppC)
 *
 * @typedef {Object} Fix
 * @property {string} sectionId
 * @property {'shrinkText'|'reflow'|'swapLayout'|'dropMinor'|'growHero'|'moreSpace'} action
 * @property {number} [amount]
 *
 * @typedef {Object} Compiled
 * @property {Array<Object>} operations   engine plan operations (add_nodes, connect_nodes, update_slate)
 * @property {Object} record              RECORD_SCHEMA (what update_slate stores under `infographic`)
 * @property {Array<{ noteRef: string, role: string, sectionId?: string, box: {x:number,y:number,w:number,h:number}, text?: string, fontSize?: number }>} boxes
 *                                        every placed note's box, for the bbox check
 * @property {Array<{ sectionId?: string, message: string }>} problems   what the compiler could not fit
 */

/** One variant. @returns {Compiled} */
export function compile(_content, _options) {
  throw new Error('infographics: compile is not built yet (AppA)')
}

/** The three variants from one content (DEFAULT_VARIANT_THEMES unless content.variants says). @returns {Array<Compiled & { variantId: string, themeId: string, layout: string }>} */
export function compileVariants(_content, _options) {
  throw new Error('infographics: compileVariants is not built yet (AppA)')
}

/** Recompile one section after a data change, keeping hand-placed notes (manual) where they are. → operations. */
export function recompileSection(_record, _sectionId, _slate) {
  throw new Error('infographics: recompileSection is not built yet (AppA)')
}
