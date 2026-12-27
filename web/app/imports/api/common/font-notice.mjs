// What the canvas says when a slate's font could not be had: this computer is offline, or this install has no file for it.
// The engine then draws the words in the most similar font every computer has (events.onFontStandIn). The note keeps the
// font it names, so it is drawn in it wherever that font can be had.

const list = (names) => (names.length < 3 ? names.join(' and ') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`)

/** The sentence for fonts drawn in others: [{ family, drawnIn }] → words, or null for none. */
export function fontNotice(standIns) {
  const families = [...new Set(standIns.map((one) => one.family))]
  if (!families.length) return null
  const others = [...new Set(standIns.map((one) => one.drawnIn))]
  const who = families.length > 3 ? `${families.length} fonts` : list(families)
  const where = others.length === 1 ? others[0] : 'similar fonts'
  return `${who} could not be loaded, so ${families.length === 1 ? 'its' : 'their'} words are shown in ${where}.`
}

const saidHere = new Set()

/**
 * Takes the engine's onFontStandIn events and says them in one sentence: a slate's fonts are found missing one after
 * another. Each font is said once a visit (`said`), not at every slate that uses it.
 */
export function createFontNotice(say, { said = saidHere, waitMs = 600 } = {}) {
  let waiting = []
  let timer = null
  return ({ family, drawnIn }) => {
    if (!family || said.has(family)) return
    said.add(family)
    waiting.push({ family, drawnIn })
    timer ??= setTimeout(() => {
      const text = fontNotice(waiting)
      waiting = []
      timer = null
      say(text)
    }, waitMs)
  }
}
