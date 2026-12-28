// Which web addresses what is made from a file may open: only one the person wrote themselves, whatever the file says, and what
// this app stored. An address among the words of a note is only written: it opens when somebody presses it. Pure.
const WEB = /\b(?:https?|ftps?|wss?):[^\s<>]*/gi
const SENTENCE_END = /[.,;:!?)\]}"'`]+$/
// the fields that hold an address, with or without its https://
const HOLDS_ONE = /(?:ur[il]|link|href|src|site|page|address|source|host|domain)s?$/i
const BARE = /^(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}(?::\d+)?(?:[/?#].*)?$/u
// In a drawing change the addresses are only written, but for a picture's: every page that shows the slate asks for it.
const DRAWS = 'slates.applyOperations'
const PICTURE = /^(?:picture|image)$/

/** An address in one form, or null when it is none. (A browser and a server read "HTTPS:\\Example.com" as the same place.) */
function formOf(text) {
  try {
    const url = new URL(text)
    url.hash = ''
    return url.href.replace(/\/$/, '')
  } catch {
    return null
  }
}

/** The addresses in what the person wrote ([words]), each also without the mark its sentence ends with. */
export function addressesWritten(words) {
  const own = new Set()
  for (const text of [words].flat()) for (const found of String(text ?? '').match(WEB) ?? []) for (const one of [found, found.replace(SENTENCE_END, '')]) own.add(formOf(one))
  own.delete(null)
  return own
}
/** address → whether it may be opened: one they wrote, whole, or a file of this app's own (storedHere). */
export function addressesTheyGave(words, storedHere = () => false) {
  const own = addressesWritten(words)
  return (address) => own.has(formOf(address)) || storedHere(address) === true
}

// The address a value is once it is opened: spaces at its ends, and tabs and line ends inside, are left out then.
function opened(value) {
  const text = value.replace(/^[\u0000-\u0020]+|[\u0000-\u0020]+$|[\t\r\n]/g, '')
  if (/^(?:https?|ftps?|wss?):/i.test(text)) return text
  if (/^[\\/]{2}/.test(text)) return `https:${text}`
  return BARE.test(text) ? `https://${text}` : null
}

/** Whether a call of this action, with this input, names an address to open that may() says no to (addressesTheyGave). */
export function opensAnother(actionId, input, may) {
  const draws = actionId === DRAWS
  const waiting = [{ key: '', value: input, picture: false }]
  while (waiting.length) {
    const { key, value, picture } = waiting.pop()
    if (value && typeof value === 'object') {
      // (what stands in a list belongs to the list's own name)
      for (const [name, inner] of Object.entries(value)) waiting.push({ key: Array.isArray(value) ? key : name, value: inner, picture: PICTURE.test(Array.isArray(value) ? key : name) || (Array.isArray(value) ? picture : PICTURE.test(key)) })
    } else if (typeof value === 'string' && (draws ? key === 'src' || PICTURE.test(key) || (picture && HOLDS_ONE.test(key)) : HOLDS_ONE.test(key))) {
      const address = opened(value)
      if (address && !may(address)) return true
    }
  }
  return false
}

/** A plan's words with every address but their own written as words ("example.com/x"): read by people, opened by nothing. */
export function onlyTheirAddresses(value, own) {
  if (typeof value === 'string') {
    // (what is left of one may be an address again, "https:https://…": until nothing changes)
    let words = value, was
    do {
      was = words
      words = was.replace(WEB, (found) => (own.has(formOf(found)) || own.has(formOf(found.replace(SENTENCE_END, ''))) ? found : found.replace(/^[a-z]+:[\\/]*/i, '')))
    } while (words !== was)
    return words
  }
  if (Array.isArray(value)) return value.map((one) => onlyTheirAddresses(one, own))
  return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, one]) => [key, onlyTheirAddresses(one, own)])) : value
}
