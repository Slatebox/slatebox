// The code in a tip's unsubscribe link: the enrollment's token, the key of the address the tip went to (a keyed hash,
// growth/signup-keys.mjs, never the address) and the server's signature over both. The link works after the enrollment
// is gone, so nothing has to be kept for it. A token alone is a code too.
import { createHmac, hkdfSync, timingSafeEqual } from 'node:crypto'

const TOKEN = /^[a-f0-9]{48}$/
const SEALED = /^([a-f0-9]{48})-([a-f0-9]{32})-([a-f0-9]{32})$/
/** What a code may look like, for the address of the page. */
export const CODE = '[a-f0-9]{48}(?:-[a-f0-9]{32}-[a-f0-9]{32})?'

export function createUnsubscribeCodes(masterKey) {
  const key = masterKey?.length >= 16 && Buffer.from(hkdfSync('sha256', masterKey, Buffer.from('slatebox-tips'), Buffer.from('unsubscribe-link'), 32))
  const sign = (token, address) => createHmac('sha256', key).update(`${token}-${address}`).digest('hex').slice(0, 32)
  return {
    /** The code for a tip to the address with this key. */
    make: (token, address) => (key && address ? `${token}-${address}-${sign(token, address)}` : token),
    /** → { token, address? }, or null for anything this server did not sign. */
    read(code) {
      if (typeof code !== 'string') return null
      if (TOKEN.test(code)) return { token: code }
      const [, token, address, signature] = SEALED.exec(code) || []
      if (!key || !signature || !timingSafeEqual(Buffer.from(signature), Buffer.from(sign(token, address)))) return null
      return { token, address }
    },
  }
}
