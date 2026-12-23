// Some addresses can never receive mail: the reserved names (RFC 2606 / RFC 6761). Any address whose
// domain ends in .invalid, .test, .example or .localhost, or is example.com / example.net / example.org
// or a subdomain of one, has no owner and no SPF/DKIM/DMARC, so a real mail server only bounces it. Our
// automated walks sign up such addresses (e.g. qa+123@qa.slatebox.invalid), and handing them to the mail
// service hurts how well real mail arrives.
//
// The screen (installTestAddressScreen, on Email.hookSend, so every Email.sendAsync caller passes it) is
// installed ONLY when the mail service is Mailgun — the host of MAIL_URL is mailgun.org or ends in
// .mailgun.org. A self-hosted instance points MAIL_URL at its own SMTP or a local mail catcher, and
// Meteor prints the mail (with any link) to the log when no server is set; in both of those the screen is
// NOT installed, so those logs and catchers still see every mail. A mail with real recipients too still
// goes to them; one with only reserved recipients is not sent, and the caller sees no error (the token or
// record it made stays, so TEST sign-up and the walks that read a link from the log or database are
// unaffected). A mail that names no to/cc/bcc (its recipients ride in a nodemailer envelope or a raw
// message) passes through untouched.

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

/** Whether mail to this recipient can never be delivered (its domain is a reserved name or a subdomain of one). */
export function undeliverable(recipient) {
  const domain = domainOf(recipient)
  if (!domain) return false
  if (RESERVED_DOMAINS.has(domain)) return true
  // a subdomain of a reserved domain (mail.example.com) is reserved too
  for (const reserved of RESERVED_DOMAINS) if (domain.endsWith(`.${reserved}`)) return true
  return RESERVED_TLDS.has(domain.slice(domain.lastIndexOf('.') + 1))
}

/**
 * Screen one to/cc/bcc field (a string, a comma-separated string, or an array): the same field without its
 * undeliverable recipients. → { value, dropped } where dropped is how many were removed and value is the
 * field in the shape it came in (an array stays an array, a string stays a string). Only string recipients
 * are screened; anything else (e.g. a { name, address } object) is kept untouched.
 */
export function screenField(field) {
  if (field == null) return { value: field, dropped: 0 }
  const wasArray = Array.isArray(field)
  const raw = wasArray ? field : String(field).split(',')
  const tokens = raw.map((t) => (typeof t === 'string' ? t.trim() : t)).filter((t) => t != null && t !== '')
  const kept = tokens.filter((t) => typeof t !== 'string' || !undeliverable(t))
  if (kept.length === tokens.length) return { value: field, dropped: 0 }
  return { value: wasArray ? kept : kept.join(', '), dropped: tokens.length - kept.length }
}

/**
 * Screen an email's recipients in place (to, cc, bcc). → { deliver, dropped }: deliver is false ONLY when
 * something was dropped and no recipient is left to reach; a mail that dropped nothing (including one with
 * no to/cc/bcc, whose recipients ride in an envelope or raw message) always passes through. dropped is how
 * many reserved recipients were removed in all. Never throws and never returns an address.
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
  return { deliver: dropped === 0 || reachable > 0, dropped }
}

/** Whether a mail URL points at Mailgun (host mailgun.org or *.mailgun.org). The URL itself is never logged. */
export function isMailgunHost(mailUrl) {
  if (typeof mailUrl !== 'string' || !mailUrl) return false
  let host
  try { host = new URL(mailUrl).hostname.toLowerCase() } catch { return false }
  return host === 'mailgun.org' || host.endsWith('.mailgun.org')
}

const defaultLog = (msg) => { console.log(msg) } // eslint-disable-line no-console

/**
 * Install the screen on Email.hookSend, but only when the mail service is Mailgun (isMailgunHost(mailUrl)).
 * → true when installed, false when not (no server, a local catcher, or any non-Mailgun host). The hook
 * drops reserved recipients and cancels a send only when nothing deliverable is left.
 */
export function installTestAddressScreen(Email, mailUrl, log = defaultLog) {
  if (!isMailgunHost(mailUrl)) return false
  Email.hookSend((email) => {
    const { deliver, dropped } = screenEmail(email)
    if (dropped) log(`[mail] skipped ${dropped} reserved, undeliverable recipient(s)`)
    if (!deliver) {
      log('[mail] nothing sent: every recipient had a reserved, undeliverable address')
      return false
    }
    return true
  })
  return true
}
