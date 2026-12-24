// What a note stores for 3D, by the names the engine gives it (slateboxjs operations/keys/solidRules.ts SOLID_OPTIONS; a
// test holds the two equal). Pure.
export const SOLID_NOTE_OPTIONS = Object.freeze(['solidKind', 'solidThickness', 'solidDepth', 'solidBase', 'solidForm'])

/** A note's options as a new note may start from them: what that note is in 3D (a hole, its depth, its body in a talk) is its own. */
export function withoutSolid(options) {
  if (!options || !SOLID_NOTE_OPTIONS.some((key) => key in options)) return options
  return Object.fromEntries(Object.entries(options).filter(([key]) => !SOLID_NOTE_OPTIONS.includes(key)))
}
