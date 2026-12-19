// Wrong link passwords per network address (MIT, pure): 30 an hour, as before, but a right one no longer counts, so a
// whole class behind one school address enters its teacher's password. In memory, per server; each link's own cap on
// wrong ones (core.mjs LINK_TRIES_PER_HOUR) is kept in the database. Tries sent all at once take turns (guess-turns.mjs).
import { addressBucket } from '../metering/client-address.mjs'
import { createGuessTurns } from '../guess-turns.mjs'
import { createFailureCounter } from '../self-host-setup/guard.mjs'

export const WRONG_PASSWORDS = Object.freeze({ max: 30, windowMs: 3_600_000 })

/** → guarded(address, enter): runs enter(), counting it when the password was wrong; throws tooMany() past the limit. */
export function createWrongPasswords({ tooMany, now = Date.now }) {
  const wrong = createFailureCounter({ ...WRONG_PASSWORDS, now })
  const turn = createGuessTurns()
  return async (address, enter) => {
    const place = addressBucket(address) || 'unknown'
    const out = await turn(place, () => wrong.left(place), async () => {
      try {
        return await enter()
      } catch (error) {
        if (error?.code === 'wrong_password') wrong.record(place)
        throw error
      }
    })
    if (out.refused) throw tooMany()
    return out.value
  }
}
