// Who a comment's mention tells (messages.recreateMessagesForComment): the people it names who are on the
// author's own team, or on the team of the slate it is on, or the slate's owner. Someone commenting on a
// slate shared with them (the comment role) is offered that slate's team after "@" (orgUsersForGuest), so
// naming one of them reaches them; a name from anywhere else reaches no one. Never the author. No Meteor.
export async function mentionRecipients({ authorId, authorOrgId, named, slate, membersOf }) {
  const ids = [...new Set((Array.isArray(named) ? named : []).filter((id) => typeof id === 'string' && id && id !== authorId))]
  if (!ids.length) return []
  const found = new Set()
  if (slate?.userId && ids.includes(slate.userId)) found.add(slate.userId)
  for (const orgId of new Set([authorOrgId, slate?.orgId].filter(Boolean))) {
    for (const id of await membersOf(orgId, ids)) if (ids.includes(id)) found.add(id)
  }
  return ids.filter((id) => found.has(id))
}
