// Whose turn it is to have a slate's SVG made into a hosted link (methods/cloudLinks.js): one at a time for each person. And
// a large one holds memory while it is read, so the server reads one of those at a time, whoever sent it, people in turn:
// the next begins when only the writing of it is left. (Lines of their own: no save waits in them.)
//
// One that waits holds its text: each person has one waiting at most, and the large ones here, waiting or being made, come
// to MOST_HELD characters together. The next one is told at once.
//
// MIT, runs without Meteor (scripts/meteor-cloud-link.test.mjs).
import { createTurns } from '../apart/turns.mjs'

/** Characters past which one is large: about five times the largest of 64 real slates. */
export const LARGE = 1_000_000
/** Characters the large ones here may have together. One alone is taken whatever its size. */
export const MOST_HELD = 64_000_000
/** How long a link waits for its turn at most, in both lines together, ms. */
export const MOST_WAIT = 120_000

export const hostedTurns = Object.freeze({
  people: createTurns({ most: Infinity, perPerson: 1 }),
  large: createTurns({ most: 1, perPerson: 1 }),
})

const busy = () => Object.assign(new Error('No link was made: other links are still being made. Nothing was changed. Try again in a minute.'), { code: 'busy' })

let held = 0
/** Room for a large one's text → give back (a function, once). */
function room(size) {
  if (held && held + size > MOST_HELD) throw busy()
  held += size
  let back = false
  return () => {
    if (!back) held -= size
    back = true
  }
}

// Whoever closes the page no longer waits.
function leaving(connection) {
  const gone = new AbortController()
  connection?.onClose?.(() => gone.abort())
  return gone.signal
}

/** What `make(read)` gives, once it is its turn. read: called when only the writing is left. Throws, code 'busy', when it cannot wait, or not that long. */
export async function inHostedTurn({ who, size, connection }, make) {
  const signal = leaving(connection), until = Date.now() + MOST_WAIT
  const turn = (line, queue) => line.take(who, { signal, waitMs: until - Date.now(), queue }).catch(() => { throw busy() })
  const leave = size > LARGE ? room(size) : undefined
  try {
    const done = await turn(hostedTurns.people, { most: Infinity, perPerson: 1 })
    let writing
    try {
      const next = leave && (await turn(hostedTurns.large))
      try {
        return await make(() => {
          next?.()
          // (a writing that never ends keeps neither its room nor its person's turn for good)
          writing = setTimeout(() => { leave?.(); done() }, MOST_WAIT)
          writing.unref()
        })
      } finally {
        next?.()
      }
    } finally {
      clearTimeout(writing)
      done()
    }
  } finally {
    leave?.()
  }
}
