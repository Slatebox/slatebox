// Admin › Messages (pages/admin/MessagesView.jsx, server/methods/messages.js): the audience and the sent list.
// Apart from priority-messages.mjs, which every page loads (MessageListener), so only the admin page and the server
// carry these. No Meteor import (unit-tested in scripts/priority-messages.test.mjs).

// An administrator sends one priority message to an audience: everyone with an account here, the members of one
// team, or one person (account id or email). The server writes one message per recipient, all carrying the send's
// id (sendId), and one audit row per send; the sent list counts how many of them are read.

export const AUDIENCES = Object.freeze(['everyone', 'team', 'person'])
export const AUDIENCE_ID_MAX = 200

/** The audience an administrator picked: { kind, id? } checked. Throws an Error that says what is wrong. */
export function audienceOf(input) {
  const kind = input?.kind
  if (!AUDIENCES.includes(kind)) throw new Error('Choose who gets it: everyone, a team, or one person.')
  if (kind === 'everyone') return { kind }
  const id = typeof input?.id === 'string' ? input.id.trim() : ''
  if (!id) throw new Error(kind === 'team' ? 'Enter the team id.' : 'Enter the person\'s account id or email.')
  if (id.length > AUDIENCE_ID_MAX || /\s/.test(id)) throw new Error(kind === 'team' ? 'That is not a team id.' : 'That is not an account id or email.')
  return { kind, id }
}

/** What the confirm step and the sent list say about an audience: "Everyone", "Team Acme", "ada@example.com". */
export function audienceLabel(audience, name = '') {
  if (audience?.kind === 'everyone') return 'Everyone'
  if (audience?.kind === 'team') return `Team ${name || audience.id}`
  return name || audience?.id || 'One person'
}

/** "1 person" / "1,234 people". */
export const peopleCount = (n) => `${Number(n || 0).toLocaleString('en-US')} ${n === 1 ? 'person' : 'people'}`

/** One row of the sent list from its audit row and its counts: what the page shows. */
export function sentRow(audit, { read = 0 } = {}) {
  const recipients = Number(audit?.recipients ?? 1) || 0
  return {
    id: audit?.sendId || audit?.messageId || audit?._id,
    title: audit?.title || '',
    audience: audit?.label || (audit?.to ? audit.to : 'One person'),
    sentAt: Number(audit?.created) || null,
    recipients,
    read: Math.min(Number(read) || 0, recipients),
    stopped: audit?.stopped === true,
  }
}
