import defaultShapes from './defaultShapes.js'

/**
 * The outline a note gets from one of the default shapes. An icon drawn in one piece is the outline. One with more
 * drawn on it (the sticky note's folded corner) is only a picture: as an outline the fold is a hole over the note's
 * words, so that note is the rounded one, as + > Sticky Note makes it.
 */
export default function noteOutline(shape) {
  const pieces = String(shape?.path ?? '').match(/m/gi)?.length ?? 0
  return pieces > 1 ? defaultShapes.find((d) => d.key === 'roundedRect').path : shape?.path
}
