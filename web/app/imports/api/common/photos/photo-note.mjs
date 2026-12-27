// What a note's own photo says of itself: the few lines the note bar needs (it loads with the canvas; the rest of the
// photo tools, photos.mjs, load on their own). Pure.
export const ALT_LENGTH = 300

/** The words that say what a note's photo shows, or ''. An earlier picture's words are never this one's. */
export const altOf = (options) => (typeof options?.photo?.alt === 'string' && options.photo.url === options.image ? options.photo.alt : '')

/** Other words for it, as the canvas's own package; the photo, its frame and its credit stay. */
export const altPackage = (options, alt) => ({
  type: 'onNodeImageChanged',
  data: { img: options.image, w: options.imageOrigWidth, h: options.imageOrigHeight, alt: String(alt ?? '').replace(/\s+/g, ' ').trim().slice(0, ALT_LENGTH) },
})

/**
 * What of the old picture's crop another one in the same frame takes over: the mirror, which is the design's own choice. The angle
 * and the part that showed were made for the old picture, so the new one is level and fills the frame from its middle. null: nothing.
 */
export function mirrorKept({ imageCrop, width, height } = {}, { width: W, height: H } = {}) {
  const { flipX, flipY } = imageCrop ?? {}
  if (!flipX && !flipY) return null
  const wide = (W * height) / (H * width), w = wide > 1 ? 1 / wide : 1, h = wide < 1 ? wide : 1
  return { ...(wide > 0 && wide < Infinity ? { x: (1 - w) / 2, y: (1 - h) / 2, w, h } : { x: 0, y: 0, w: 1, h: 1 }), ...(flipX && { flipX: true }), ...(flipY && { flipY: true }) }
}

/** Whether one photo dropped on this note changes its picture: it shows one, or it is a design's place for one. */
export const takesPicture = (options) => Boolean(options && !options.isComment && !options.media && (options.image || options.slot === 'picture' || options.slot === 'logo'))
