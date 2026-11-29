// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Listen tickets: how the browser proves who it is on /live/ws, as voice tickets do on /voice/ws
// (the core's server/voice/tickets.mjs, with Live's own part). live.open mints one: 32 random bytes,
// stored only as their SHA-256 in liveTickets, alive 60 seconds, good once, bound to the person, the
// call.listen part and the slate. A voice ticket never opens the listen socket, and a listen ticket
// never opens voice (each socket's tickets name only its own parts).
import { TICKET_TTL_MS, createTickets, memoryTicketStore } from '/server/voice/tickets.mjs'

export const LISTEN_SURFACE = 'call.listen'
export { TICKET_TTL_MS, memoryTicketStore }

/**
 * store: { insert(doc), take(id, at) → doc | null } (meteor.js: liveTickets, an atomic find-and-delete
 * of an unexpired ticket; tests: memoryTicketStore()).
 */
export const createListenTickets = ({ store, now, random } = {}) => createTickets({ store, surfaces: [LISTEN_SURFACE], ...(now && { now }), ...(random && { random }) })
