// The one sentence that says a request cost its person nothing, wherever the agent made nothing. Pure.

/**
 * That a request that made nothing charged nobody (context.mjs allOrNothing, when-made.mjs), by who would have paid. inside:
 * an infographic made in an Ask Slatebox request, which counts, and is charged, for itself: then only the infographic is spoken for. '' on an own key,
 * for staff and with no meter: Slatebox charges nothing there, and what the person's provider bills is not ours to say.
 */
export const notCharged = ({ route, inside = false } = {}) => ({
  balance: inside ? 'The infographic was not charged.' : 'Nothing was charged.',
  free: `${inside ? 'The infographic' : 'This'} didn't use any of your included agent use.`,
  allowance: `${inside ? 'The infographic' : 'This'} didn't use any of today's free requests.`,
}[route] || '')
const BILL_WORDS = ['balance', 'free', 'allowance'].flatMap((route) => [{ route, inside: true }, { route }].map(notCharged))
/** The sentence in a refusal's words that says what it cost (notCharged), or ''. */
export const billIn = (words) => BILL_WORDS.find((sentence) => String(words ?? '').includes(sentence)) || ''
