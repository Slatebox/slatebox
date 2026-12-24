// Words of a design that a change would leave hard to read on the color behind them, in the preview's own words.

/** The one line under a preview: { count, words: the first few, as the check calls them }. */
export function wordsLostLine({ count = 0, words = [] } = {}) {
  if (!count || !words.length) return ''
  const more = count - words.length
  const named = more > 0 ? `${words.join(', ')} and ${more} more` : words.length > 1 ? `${words.slice(0, -1).join(', ')} and ${words.at(-1)}` : words[0]
  return `${named} would be hard to read on the color behind ${count === 1 ? 'it' : 'them'}. Ask for another color for ${count === 1 ? 'it' : 'them'}, or for the background.`
}
