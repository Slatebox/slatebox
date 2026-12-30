// What a note stores for 3D, by the names the engine gives it (slateboxjs operations/keys/solidRules.ts SOLID_OPTIONS; a
// test holds the two equal). Pure.
export const SOLID_NOTE_OPTIONS = Object.freeze(['solidKind', 'solidThickness', 'solidDepth', 'solidBase', 'solidForm'])

/**
 * Whether a note's width and height are meant, so its words never make it taller, on the canvas (slateboxjs Node.sizeMeant)
 * or here: on a slate with a real size always, and for a note given a kind, a thickness, a depth or a base of its own.
 */
export const sizeMeant = (slateOptions, options) => Boolean(slateOptions?.space3d?.mmPerUnit) || SOLID_NOTE_OPTIONS.some((key) => key !== 'solidForm' && options?.[key] != null)

/** A note's options as a new note may start from them: what that note is in 3D (a hole, its depth, its body in a talk) is its own. */
export function withoutSolid(options) {
  if (!options || !SOLID_NOTE_OPTIONS.some((key) => key in options)) return options
  return Object.fromEntries(Object.entries(options).filter(([key]) => !SOLID_NOTE_OPTIONS.includes(key)))
}
