// What making a team says when its invitations could not be sent. The team is made by then, and its own page takes the
// place of the form, so the page says it (scripts/create-team-words.test.mjs). Pure.
/** The refusal in an answer that names refused addresses ({ refused: [sentence] }), or null when nobody was refused. */
export const refusedIn = (delivery) => (Array.isArray(delivery?.refused) && delivery.refused.length ? { reason: delivery.refused.join(' ') } : null)

/** What the team page says once a list of invitations went out: how many, then each refused address in its own sentence. */
export function inviteSentWords(delivery) {
  const sent = delivery?.sent || 0
  const refused = refusedIn(delivery)
  if (sent) return `${sent === 1 ? 'Invitation' : `${sent} invitations`} sent.${refused ? ` Not sent: ${refused.reason}` : ''}`
  return refused ? `Nothing new was sent. ${refused.reason}` : 'These invitations were already sent.'
}

/** One sentence that the team is there, then the server's reason. */
export function teamMadeNotInvited(teamName, error) {
  const why = String(error?.reason || '').trim() || 'Try again from the team page.'
  return `${teamName || 'Your team'} is ready, but not everyone was invited. ${why}`
}
