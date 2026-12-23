// Some addresses can never receive mail: the reserved names (RFC 2606 / RFC 6761). Any address whose
// domain ends in .invalid, .test, .example or .localhost, or is example.com / example.net / example.org,
// has no owner and no SPF/DKIM/DMARC, so a real mail server only bounces it. Our automated walks sign up
// such addresses (e.g. qa+123@qa.slatebox.invalid) and the app was handing them to Mailgun; the bounces
// hurt how well real mail arrives. One screen in front of every send (server/email/setup.js, on
// Email.hookSend, so every Email.sendAsync caller passes it) drops those recipients and never records the
// address. A mail with other, real recipients still goes to them; one with only reserved recipients is not
// sent at all, and the caller sees no error (the token or record it made stays, so TEST sign-up and the
// walks that read a link from the log or database are unaffected).

const RESERVED_TLDS = new Set(['invalid', 'test', 'example', 'localhost'])
const RESERVED_DOMAINS = new Set(['example.com', 'example.net', 'example.org'])

/** The domain of one recipient ("a@b.com" or "Name <a@b.com>"), lowercased and without a trailing dot, or '' if none. */
export function domainOf(recipient) {
  if (typeof recipient !== 'string') return ''
  const angled = /<([^>]*)>\s*$/.exec(recipient)
  const address = (angled ? angled[1] : recipient).trim()
  const at = address.lastIndexOf('@')
  if (at === -1) return ''
  return address.slice(at + 1).trim().replace(/\.+$/, '').toLowerCase()
}

/** Whether mail to this recipient can never be delivered (its domain is a reserved name). */
export function undeliverable(recipient) {
  const domain = domainOf(recipient)
  if (!domain) return false
  if (RESERVED_DOMAINS.has(domain)) return true
  return RESERVED_TLDS.has(domain.slice(domain.lastIndexOf('.') + 1))
}

/**
 * Screen one to/cc/bcc field (a string, a comma-separated string, or an array of strings): the same field
 * without its undeliverable recipients. → { value, dropped } where dropped is how many were removed and
 * value is the field in the shape it came in (an array stays an array, a string stays a string).
 */
export function screenField(field) {
  if (field == null) return { value: field, dropped: 0 }
  const wasArray = Array.isArray(field)
  const tokens = (wasArray ? field : String(field).split(',')).map((t) => String(t).trim()).filter(Boolean)
  const kept = tokens.filter((t) => !undeliverable(t))
  if (kept.length === tokens.length) return { value: field, dropped: 0 }
  return { value: wasArray ? kept : kept.join(', '), dropped: tokens.length - kept.length }
}

/**
 * Screen an email's recipients in place (to, cc, bcc). → { deliver, dropped }: deliver is false when no
 * recipient can be reached (send nothing); dropped is how many reserved recipients were removed in all.
 * Never throws and never returns an address.
 */
export function screenEmail(email) {
  let dropped = 0
  let reachable = 0
  for (const field of ['to', 'cc', 'bcc']) {
    if (email[field] == null) continue
    const screened = screenField(email[field])
    dropped += screened.dropped
    email[field] = screened.value
    const left = email[field]
    reachable += Array.isArray(left) ? left.length : (String(left).trim() ? 1 : 0)
  }
  return { deliver: reachable > 0, dropped }
}
