// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Listen tickets: how the browser proves who it is on /live/ws, as voice tickets do on /voice/ws
// (the core's server/voice/tickets.mjs, with Live's own part). live.open mints one: 32 random bytes,
// stored only as their SHA-256 in liveTickets, alive 60 seconds, good once, bound to the person, the
// call.listen part and the slate. A voice ticket never opens the listen socket, and a listen ticket
// never opens voice (each socket's tickets name only its own parts).
//
// A listen ticket also carries when the person told the room (Tell the room, toldAt: epoch ms), so
// the session records it, and a reconnect ticket carries it on. It rides on the ticket's own row
// (field told), written in the same insert and read back from the same take: the core's tickets
// stay as they are.
import { TICKET_TTL_MS, createTickets, hashTicket, memoryTicketStore } from '/server/voice/tickets.mjs'

export const LISTEN_SURFACE = 'call.listen'
export { TICKET_TTL_MS, memoryTicketStore }

const toldOf = (value) => (Number.isFinite(value) && value > 0 ? Math.round(value) : null)

/**
 * store: { insert(doc), take(id, at) → doc | null } (meteor.js: liveTickets, an atomic find-and-delete
 * of an unexpired ticket; tests: memoryTicketStore()).
 * → { mint({ userId, surface, slateId, resume?, toldAt? }), redeem(ticket) → binding (with toldAt when told) | null }
 */
export function createListenTickets({ store, now, random } = {}) {
  // set only while the core's mint runs up to its insert (synchronously: nothing awaits before it)
  let extra = null
  const taken = new Map()
  const wrapped = {
    insert: (doc) => store.insert(extra ? { ...doc, ...extra } : doc),
    async take(id, at) {
      const doc = await store.take(id, at)
      if (doc) taken.set(id, doc)
      return doc
    },
  }
  const core = createTickets({ store: wrapped, surfaces: [LISTEN_SURFACE], ...(now && { now }), ...(random && { random }) })
  return {
    mint({ toldAt = null, ...rest } = {}) {
      const told = toldOf(toldAt)
      extra = told ? { told } : null
      try {
        return core.mint(rest)
      } finally {
        extra = null
      }
    },
    async redeem(ticket) {
      const id = typeof ticket === 'string' ? hashTicket(ticket) : null
      try {
        const binding = await core.redeem(ticket)
        if (!binding) return null
        const told = toldOf(taken.get(id)?.told)
        return told ? { ...binding, toldAt: told } : binding
      } finally {
        if (id) taken.delete(id)
      }
    },
  }
}
