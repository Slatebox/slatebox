// A value the page shares (a jotai atom, a state) draws everything that listens to it again whenever it is set, also to what
// it is already: a new object or Set of the same content is a new value to React. The canvas page listens to several, and
// draws 800 to 1,000 components each time.

const inOrder = (_, value) => {
  if (value instanceof Set) return [...value].sort()
  if (value instanceof Map) return [...value]
  if (value && typeof value === 'object' && !Array.isArray(value)) return Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]))
  return value
}

/** For a setter: `now`, or what is there already where that says the same (the order of an object's names or a Set's ids aside). */
export const keepEqual = (now) => (was) => (JSON.stringify(was, inOrder) === JSON.stringify(now, inOrder) ? was : now)

/** What the page shows of the slate, as its text; null while something of it was drawn that no text was taken of. */
export const slateShown = () => ({ text: null })

/**
 * Draws what others changed (`panels`: a note of theirs came, went or got a picture, so the slate's panels follow too).
 * A room tells a page that joins it the last changes made there, one by one: notes the slate has already. Then its text
 * (`read`) is what `shown` holds, and nothing is drawn. `drawSlate` sets `shown.text` itself, as every draw of the slate does.
 */
export const drawsTheirs = ({ shown, read, drawSlate, drawBar }) => (panels) => {
  const now = panels ? read() : null
  if (now !== null && now === shown.text) return
  if (now === null) shown.text = null
  else drawSlate()
  drawBar()
}
