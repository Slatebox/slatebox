/**
 * Whether a note is a place a design keeps for a photo that is not there yet. Its words ("Put your photo here") are for whoever
 * edits the design: where a presentation is played, in a picture, a print and a file the place is the note's own fill, and no step says them.
 */
export const waitsForPhoto = (options) => Boolean(options?.slot === 'picture' && !options.image && !options.media)
/** A slate about to be a file, its empty places without those words. */
export const withoutPlaceWords = (slate) => (slate?.nodes?.some((node) => node?.options?.text && waitsForPhoto(node.options))
  ? { ...slate, nodes: slate.nodes.map((node) => (waitsForPhoto(node?.options) ? { ...node, options: { ...node.options, text: '' } } : node)) } : slate)

/** The places on these pages (readPages) that still wait for a photo: [{ id, page }], page by page. */
export const emptyPlaces = (pages) => pages.flatMap((page) => page.parts.filter(waitsForPhoto).map(({ id }) => ({ id, page })))
const listed = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0])
/** What is said of them where a design is handed on, '' for none. alone: the design has one page, so no page is named. */
export function emptyPlacesWords(places, { alone = false } = {}) {
  if (!places.length) return ''
  const names = [...new Map(places.map(({ page }) => [page.id, /^page \d+$/i.test(page.name) ? page.name.toLowerCase() : `“${page.name}”`])).values()]
  const where = alone ? '' : ` on ${names.length > 3 ? `${names.length} pages` : listed(names)}`
  if (places.length === 1) return `The photo place${where} is still empty.`
  return `${names.length > 1 ? 'The' : places.length} photo places${where} are still empty.`
}
