// The size most often wanted next beside the pages a slate has: a story, then a post, then nothing to suggest. A line of its own,
// because the first screen of every slate reads it.
/** sizes: [{ unit, w, h }] → 'story' | 'post' | null */
export const nextPage = (sizes) => {
  const px = sizes.filter(({ unit }) => unit === 'px').map(({ w, h }) => w / h)
  if (!px.some((shape) => shape < 0.7)) return 'story'
  return px.some((shape) => shape >= 0.7 && shape <= 1.05) ? null : 'post'
}
