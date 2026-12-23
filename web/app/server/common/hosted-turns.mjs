// Whose turn it is to have a slate's SVG made into a hosted link (methods/cloudLinks.js): one at a time for each person. And
// a large one holds memory while it is read, so the server reads one of those at a time, whoever sent it, people in turn:
// the next begins when only the writing of it is left. (Lines of their own: no save waits in them.)
//
// MIT, runs without Meteor (scripts/meteor-cloud-link.test.mjs).
import { createTurns } from '../apart/turns.mjs'

/** Characters past which one is large: about five times the largest of 64 real slates. */
export const LARGE = 1_000_000
/** How long a link waits for its turn at most, in both lines together, ms. */
export const MOST_WAIT = 120_000

export const hostedTurns = Object.freeze({
  people: createTurns({ most: Infinity, perPerson: 1 }),
  large: createTurns({ most: 1, perPerson: 1 }),
})

// Whoever closes the page no longer waits.
function leaving(connection) {
  const gone = new AbortController()
  connection?.onClose?.(() => gone.abort())
  return gone.signal
}

/** What `make(read)` gives, once it is its turn. read: called when only the writing is left. Throws, code 'busy', when the wait is too long. */
export async function inHostedTurn({ who, size, connection }, make) {
  const signal = leaving(connection), until = Date.now() + MOST_WAIT
  const turn = (line) => line.take(who, { signal, waitMs: until - Date.now() }).catch(() => {
    throw Object.assign(new Error('No link was made: other links are still being made. Nothing was changed. Try again in a minute.'), { code: 'busy' })
  })
  const done = await turn(hostedTurns.people)
  try {
    const read = size > LARGE ? await turn(hostedTurns.large) : undefined
    try {
      return await make(read)
    } finally {
      read?.()
    }
  } finally {
    done()
  }
}
