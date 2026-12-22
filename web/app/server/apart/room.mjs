// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The memory the readers on this server may still take. One that has just started holds little of what it will: the next
// one starts only where there is room for itself and for all that those before it may still grow by.
import { ApartError } from './child.mjs'

export function createRoom() {
  const going = new Set() // { most, held }: MB one may take, and has taken
  return {
    /** MB the readers here may still grow by. */
    owed: () => [...going].reduce((sum, { most, held }) => sum + Math.max(0, most - held), 0),
    /**
     * Waits until needMb is free beside what is owed, for at most waitMs, and counts mostMb for this one from that moment.
     * → { watching(memoryOf) → the same, noting what this one holds; end() }, or an ApartError no_room
     */
    async take({ needMb, mostMb, waitMs, spare, signal = null }) {
      for (let left = waitMs; spare() - this.owed() < needMb; left -= 500) {
        if (left <= 0) throw new ApartError('no_room', 'no memory for a reading')
        await new Promise((resolve) => { setTimeout(resolve, 500) })
        if (signal?.aborted) throw signal.reason
      }
      const one = { most: mostMb, held: 0 }
      going.add(one)
      return { watching: (memoryOf) => (pid) => (one.held = memoryOf(pid)), end: () => { going.delete(one) } }
    },
  }
}

/** The one count for this server: security drawings and maps of repositories alike. */
export const readersRoom = createRoom()
