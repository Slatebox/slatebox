// Who a comment's mention tells (messages.recreateMessagesForComment), of the people it names: on the author's own team
// or, for someone in the slate's team, on that team; and for anyone, the slate's owner and whoever commented on the
// slate (common/slate-people.mjs: the people someone outside the team is offered after "@"). A name from anywhere else
// reaches no one, and the method answers the same either way: a mention never says who is in a team. A student account
// (Slatebox Classes) reaches only the slate's own people. Never the author. No Meteor.
//   teams                      the teams whose people this author may name
//   membersOf(orgId, ids)      → those of ids in that team
//   commentersOf(ids)          → those of ids who commented on the slate
//   apartFrom(id)              → the people this author is kept apart from (server/blocks), or null: never told, and the
//                                author not either (the method answers the same)
// Whether each of them may read the slate's comments is asked after this (messages.js mentionsOf).
export async function mentionRecipients({ authorId, teams, named, slate, membersOf, commentersOf, apartFrom = async () => null }) {
  const ids = [...new Set((Array.isArray(named) ? named : []).filter((id) => typeof id === 'string' && id && id !== authorId))]
  if (!ids.length) return []
  const found = new Set(await commentersOf(ids))
  if (slate?.userId) found.add(slate.userId)
  for (const orgId of new Set((teams || []).filter(Boolean))) {
    for (const id of await membersOf(orgId, ids)) found.add(id)
  }
  const apart = await apartFrom(authorId)
  return ids.filter((id) => found.has(id) && !apart?.has(id))
}
