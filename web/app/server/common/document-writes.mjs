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

// A conflicting revision means a different replica got there first. Retry once
// immediately, then stagger repeated collisions so replicas stop racing in sync.
// With eight total attempts this adds up to about one second, only under contention.
export function waitForWriter(attempt) {
  const delay = 2 ** (attempt + 1)
  return sleep(delay + Math.floor(Math.random() * delay))
}
