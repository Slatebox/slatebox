// What a feature's check said of an answer it could not use, kept on that call's own aiAudit row (req.js: status
// invalid_response, as `rejected`) so the prompt or the reader can be fixed: which check failed (the check's own words,
// written by Slatebox) and the first REJECT_LIMITS.sample characters of the model's answer, with email addresses, web
// addresses and long numbers masked. Nothing else of the talk is kept: never the person's message, the history or a key.
export const REJECT_LIMITS = Object.freeze({ check: 200, sample: 200, read: 20_000 })

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g
// a web address with a scheme or www., and a bare host with a known-looking suffix (acme.com/pricing, k12.io)
// (a trailing stop, comma or bracket is the sentence's, not the address's)
const URL_LIKE = /\b(?:[a-z][a-z0-9+.-]*:\/\/|www\.)(?:[^\s"'<>\\]*[^\s"'<>\\.,;:!?)\]])?/gi
const HOST = /\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:com|org|net|io|ai|co|app|dev|edu|gov|us|uk|ca|de|me|info|biz|team|xyz)\b(?:\/(?:[^\s"'<>\\]*[^\s"'<>\\.,;:!?)\]])?)?/gi
// phone, card and account numbers: seven or more digits, with spaces or dashes between them
const NUMBER = /\+?\d(?:[\s-]?\d){6,}/g

/** Text with email addresses, web addresses and long numbers masked ([email], [url], [number]). */
export function maskSample(text) {
  if (typeof text !== 'string') return ''
  return text.slice(0, REJECT_LIMITS.read).replace(EMAIL, '[email]').replace(URL_LIKE, '[url]').replace(HOST, '[url]').replace(NUMBER, '[number]')
}

const argsText = (value) => {
  if (typeof value === 'string') return value
  try { return JSON.stringify(value ?? null) } catch { return '' }
}
const textOf = (message) => (typeof message?.content === 'string' ? message.content : message?.content?.find?.((part) => part?.type === 'text')?.text) || ''

/** The model's answer as one line: its tool call (name and arguments) and any words beside it. */
export function answerText({ message = null, toolCall = null } = {}) {
  const words = textOf(message).trim()
  const call = toolCall ? `${String(toolCall.name || '?').slice(0, 60)}(${argsText(toolCall.arguments)})` : ''
  return [call, words].filter(Boolean).join(' ').replace(/\s+/g, ' ')
}

/**
 * The rejection a check returns beside its code and retry: { check, sample }, bounded and masked. Masked before it is
 * cut, so an address the cut would split is never half kept.
 */
export function rejectionOf({ check = '', message = null, toolCall = null } = {}) {
  const said = typeof check === 'string' ? check.replace(/\s+/g, ' ').trim().slice(0, REJECT_LIMITS.check) : ''
  const sample = maskSample(answerText({ message, toolCall })).slice(0, REJECT_LIMITS.sample)
  return { ...(said && { check: said }), sample }
}

/** The `rejected` an aiAudit row keeps, from what a check returned: only its check and sample, bounded again. */
export function auditRejection(validationError) {
  const rejected = validationError?.rejected
  if (!rejected || typeof rejected !== 'object') return null
  const check = typeof rejected.check === 'string' ? rejected.check.slice(0, REJECT_LIMITS.check) : ''
  const sample = typeof rejected.sample === 'string' ? maskSample(rejected.sample).slice(0, REJECT_LIMITS.sample) : ''
  return check || sample ? { ...(check && { check }), ...(sample && { sample }) } : null
}
