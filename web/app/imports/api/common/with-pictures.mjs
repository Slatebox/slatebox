// "Foxes, with pictures", "slides with photos of foxes": the plain wish for pictures in what is about to be made, from its "with"
// to the end. Small, as the chat reads it in the page. The server reads every other wording too (server/methods/deck-pictures-asked.mjs).
const WITH = /\b(?:with|plus)\s+(?:(?:some|a few|lots of|nice|good|great|real|free|museum|beautiful|stunning|striking|lovely|colou?rful|stock|relevant|fitting|matching|high-quality)\s+){0,2}(?:pictures|photos|photographs|images)\b[^.;!?\n]*/i
// about working with pictures, or a wish for none
const ABOUT = /\b(?:work|works|working|deal|deals|dealing|start|begin|end|help|wrong|problems?|issues?|trouble|not|don'?t|never|without)\s+$/i
/** Those words, or ''. */
export function withPictures(words) {
  const text = String(words ?? '').replace(/[’]/g, "'"), found = text.match(WITH)
  return found && !ABOUT.test(text.slice(0, found.index)) ? found[0].trim() : ''
}
