/**
 * Whether a note is a place a design keeps for a photo that is not there yet. Its words ("Put your photo here") are for whoever
 * edits the design: where a presentation is played, in a picture, a print and a file the place is the note's own fill, and no step says them.
 */
export const waitsForPhoto = (options) => Boolean(options?.slot === 'picture' && !options.image && !options.media)
/** A slate about to be a file, its empty places without those words. */
export const withoutPlaceWords = (slate) => (slate?.nodes?.some((node) => node?.options?.text && waitsForPhoto(node.options))
  ? { ...slate, nodes: slate.nodes.map((node) => (waitsForPhoto(node?.options) ? { ...node, options: { ...node.options, text: '' } } : node)) } : slate)
