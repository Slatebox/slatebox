// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// Whose turn it is to read a repository's files on this server: at most `most` at once, at most `perPerson` of them one
// person's, the others in a queue that goes around the people waiting (one with ten readings asked for never holds up
// one with a single reading). A wait ends with its caller's signal, or after waitMs. One that says how many may wait
// (queue: { most, perPerson }) is told it is busy at once when that many do.

/** → { take(person, { signal, waitMs, queue }) → give back (a function, once), state() } */
export function createTurns({ most, perPerson, waitMs = 60000 }) {
  let taken = 0
  const held = new Map() // person → how many turns they have now
  const waiting = new Map() // person → those waiting, first come first; the people in the order they are next asked

  const give = (person) => {
    taken += 1
    held.set(person, (held.get(person) || 0) + 1)
    let back = false
    return () => {
      if (back) return
      back = true
      taken -= 1
      if (held.get(person) > 1) held.set(person, held.get(person) - 1)
      else held.delete(person)
      next()
    }
  }
  const drop = (person, one) => {
    const list = waiting.get(person)
    if (!list) return
    const at = list.indexOf(one)
    if (at >= 0) list.splice(at, 1)
    if (!list.length) waiting.delete(person)
  }
  const queued = () => [...waiting.values()].reduce((n, list) => n + list.length, 0)
  const free = (person) => taken < most && (held.get(person) || 0) < perPerson
  function next() {
    for (const person of [...waiting.keys()]) {
      if (taken >= most) return
      if (!free(person)) continue
      const list = waiting.get(person)
      const one = list.shift()
      // (to the end of the people waiting, so everyone else is asked first)
      waiting.delete(person)
      if (list.length) waiting.set(person, list)
      one.go()
    }
  }

  return {
    take(person, { signal = null, waitMs: most = waitMs, queue = null } = {}) {
      const key = String(person ?? '')
      if (signal?.aborted) return Promise.reject(Object.assign(new Error('stopped'), { code: 'stopped' }))
      if (free(key) && !waiting.has(key)) return Promise.resolve(give(key))
      if (queue && (queued() >= queue.most || (waiting.get(key)?.length || 0) >= queue.perPerson)) return Promise.reject(Object.assign(new Error('busy'), { code: 'busy' }))
      return new Promise((resolve, reject) => {
        const one = {}
        const done = () => {
          clearTimeout(timer)
          signal?.removeEventListener('abort', stop)
        }
        const leave = (code) => {
          done()
          drop(key, one)
          reject(Object.assign(new Error(code), { code }))
        }
        const stop = () => leave('stopped')
        const timer = setTimeout(() => leave('busy'), most)
        one.go = () => {
          done()
          resolve(give(key))
        }
        signal?.addEventListener('abort', stop, { once: true })
        if (!waiting.has(key)) waiting.set(key, [])
        waiting.get(key).push(one)
      })
    },
    state: () => ({ taken, waiting: queued() }),
  }
}

// One pair for everything on this server that reads a repository's files, whoever asks:
//   working  readers at work now
//   living   readers that exist, those waiting for an answer from the agent or a site included
export const readingTurns = Object.freeze({
  working: createTurns({ most: 2, perPerson: 1 }),
  living: createTurns({ most: 4, perPerson: 2 }),
})
