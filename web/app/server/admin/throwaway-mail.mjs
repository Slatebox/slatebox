// Mail addresses nobody can be reached at: names reserved for tests and examples, and inboxes anyone can open for a
// few minutes. Admin › Overview counts new accounts with one of them apart from the others; nothing is refused or
// hidden because of this list. To count another service apart, add its domain here (its subdomains follow).
// Relays that pass mail on (Apple, DuckDuckGo, Firefox, Burner Mail) and .local are left out: real people and real networks use them.
const RESERVED = ['test', 'invalid', 'example', 'localhost'] // RFC 2606 and RFC 6761
const DOMAINS = [
  'example.com', 'example.net', 'example.org', 'example.edu',
  '10minutemail.com', '10minutemail.net', '1secmail.com', '1secmail.net', '1secmail.org', 'discard.email',
  'dispostable.com', 'emailondeck.com', 'fakeinbox.com', 'getnada.com', 'grr.la', 'guerrillamail.biz', 'guerrillamail.com',
  'guerrillamail.de', 'guerrillamail.info', 'guerrillamail.net', 'guerrillamail.org', 'guerrillamailblock.com', 'inboxkitten.com',
  'mailcatch.com', 'maildrop.cc', 'mailinator.com', 'mailnesia.com', 'minuteinbox.com', 'mintemail.com', 'moakt.com', 'mohmal.com',
  'pokemail.net', 'sharklasers.com', 'spam4.me', 'temp-mail.io', 'temp-mail.org', 'tempail.com', 'tempmail.com', 'tempr.email',
  'throwawaymail.com', 'trashmail.com', 'trashmail.de', 'trashmail.net', 'yopmail.com', 'yopmail.fr', 'yopmail.net',
]

/** The end of a throwaway address. MongoDB reads the same pattern ($regexMatch), so there is one list; no
 * repeat in it, or one very long address ends the whole count ("match limit exceeded"). */
export const THROWAWAY = new RegExp(`[@.](${[...RESERVED, ...DOMAINS].map((name) => name.replaceAll('.', '\\.')).join('|')})$`, 'i')

export const isThrowaway = (address) => typeof address === 'string' && THROWAWAY.test(address)
