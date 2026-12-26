// "draw it again", said in words: the bar of that drawing (ThingBar.jsx) opens its Swap panel and starts the three. The bar may
// only come once the drawing is selected, so what was asked waits for it a moment.
export const SWAP_EVENT = 'slatebox:swap'
const FRESH = 5000
let asked = null
export function askForSwap({ noteId, words = '' }) {
  asked = { noteId, words, nonce: Date.now() }
  window.dispatchEvent(new window.Event(SWAP_EVENT))
}
/** What was asked for this drawing, once. */
export function swapAsked(noteId) {
  const mine = asked?.noteId === noteId && Date.now() - asked.nonce < FRESH ? asked : null
  if (mine) asked = null
  return mine
}
