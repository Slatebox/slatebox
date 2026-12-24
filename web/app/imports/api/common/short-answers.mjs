// A short answer with nothing to answer: "the third one", "yes", "keep it" when no choice and no question waits. Read as words for
// the slate, it became a note saying "the third one", as a preview that held the message box (2026-12-24). Pure.
const NTH = '(?:first|second|third|fourth|fifth|last|other|next|left|right|middle|top|bottom|1st|2nd|3rd|4th|5th)'
const ANSWER = new RegExp(`^(?:(?:ok(?:ay)?|yes|yeah|yep|no|nope|sure|great|please)[,!. ]+)*(?:(?:i(?:’|')?ll take|i (?:want|like|pick|choose|prefer)|use|take|pick|choose|keep|go with|let(?:’|')?s (?:use|take|go with))\\s+)?(?:(?:the|that|this)\\s+)?(?:${NTH}(?:\\s+one)|(?<=(?:the|that|this)\\s+)[a-z]+(?:er|est)?\\s+one|(?:number|option|no\\.?|#)\\s*(?:\\d{1,2}|one|two|three|four|five)|(?:that|this)(?:\\s+one)?|both(?: of them)?|neither(?: of them)?|none of them|either(?: one)?|it|them|one)(?:[,]?\\s+please)?[.! ]*$`, 'i')
const PLAIN = /^(?:(?:ok(?:ay)?|yes|yeah|yep|no|nope|sure)(?:[, ]+(?:please|thanks|thank you))?|do it|just do it|go ahead|go on|another(?: one)?|more like (?:that|this)|never ?mind)[.! ]*$/i
/** Whether a message is only an answer: nothing to make, to change or to write down. */
export function answersOnly(message) {
  const text = String(message ?? '').trim()
  if (!text || text.length > 60) return false
  return PLAIN.test(text) || ANSWER.test(text)
}
export const NOTHING_TO_PICK = 'There is nothing to choose from just now. Say what to make, or what to change.'
