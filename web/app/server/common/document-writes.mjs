import { setTimeout as sleep } from 'node:timers/promises'

// One writer per document in this process. A room voting at the same instant
// otherwise races against itself and can exhaust the store's retry budget.
// Stores still check the revision on every write to handle other replicas.
export function documentWrites() {
  const tails = new Map()
  return async (id, write) => {
    const previous = tails.get(id)
    const current = previous ? previous.then(write, write) : Promise.resolve().then(write)
    tails.set(id, current)
    try {
      return await current
    } finally {
      if (tails.get(id) === current) tails.delete(id)
    }
  }
}

// A replica may need to outlast a whole burst of votes on another server.
// Retry once immediately. Cap each later wait at 255 ms so no single backoff
// blocks the room, with less than 2.8 s of added delay across all attempts.
export const WRITE_ATTEMPTS = 16
export function waitForWriter(attempt) {
  const delay = Math.min(128, 2 ** (attempt + 1))
  return sleep(delay + Math.floor(Math.random() * delay))
}
