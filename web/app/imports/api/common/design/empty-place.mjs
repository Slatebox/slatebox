/**
 * Whether a note is a place a design keeps for a photo that is not there yet. Its words ("Put your photo here") are for whoever
 * edits the design: where a talk is played the place is the note's own fill, and no step says them.
 */
export const waitsForPhoto = (options) => Boolean(options?.slot === 'picture' && !options.image && !options.media)
